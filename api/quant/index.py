import csv
import io
import json
import math
import os
import statistics
import sys
import time
from pathlib import Path
from typing import Optional
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from dotenv import load_dotenv
from groq import Groq
from google import genai

ROOT_DIR = Path(__file__).resolve().parents[2]
if str(ROOT_DIR) not in sys.path:
    sys.path.append(str(ROOT_DIR))

from api.utils.db import log_workflow

load_dotenv()

app = FastAPI(
    title="Nuralyf Quant Engine",
    description="06 | Live Portfolio Risk Analyzer (VaR/CVaR, Sharpe, MDD) & Sentiment Extractor",
    version="2.0.0",
)

GROQ_MODEL = "openai/gpt-oss-120b"
GEMINI_MODEL = "gemini-3.5-flash-lite"


# --- API Key Pool (3 Gemini & 3 Groq) ---
def _load_keys(plural_env: str, single_env: str, limit: int = 3) -> list[str]:
    raw = os.getenv(plural_env, "")
    keys = [k.strip() for k in raw.split(",") if k.strip()]
    single = os.getenv(single_env, "").strip()
    if single and single not in keys:
        keys.append(single)
    return keys[:limit]


GROQ_KEYS = _load_keys("GROQ_API_KEYS", "GROQ_API_KEY", limit=3)
GEMINI_KEYS = _load_keys("GEMINI_API_KEYS", "GEMINI_API_KEY", limit=3)

groq_clients = [Groq(api_key=k) for k in GROQ_KEYS]
gemini_clients = [genai.Client(api_key=k) for k in GEMINI_KEYS]

_groq_cursor = 0
_gemini_cursor = 0


def _is_quota_error(exc: Exception) -> bool:
    msg = str(exc).upper()
    return any(code in msg for code in ("429", "RESOURCE_EXHAUSTED", "QUOTA", "RATE_LIMIT"))


def call_quant_llm(prompt: str, system: str = "Kamu adalah Quant & Risk Analytics Agent yang ringkas dan objektif.") -> str:
    global _groq_cursor, _gemini_cursor
    if groq_clients:
        total = len(groq_clients)
        start_idx = _groq_cursor % total
        for offset in range(total):
            idx = (start_idx + offset) % total
            try:
                res = groq_clients[idx].chat.completions.create(
                    model=GROQ_MODEL,
                    messages=[
                        {"role": "system", "content": system},
                        {"role": "user", "content": prompt},
                    ],
                    max_tokens=800,
                )
                _groq_cursor = (idx + 1) % total
                return res.choices[0].message.content or ""
            except Exception as exc:
                if _is_quota_error(exc) and offset < total - 1:
                    continue
                break

    if gemini_clients:
        total = len(gemini_clients)
        start_idx = _gemini_cursor % total
        for offset in range(total):
            idx = (start_idx + offset) % total
            try:
                res = gemini_clients[idx].models.generate_content(
                    model=GEMINI_MODEL,
                    contents=f"{system}\n\n{prompt}",
                )
                _gemini_cursor = (idx + 1) % total
                return res.text or ""
            except Exception as exc:
                if _is_quota_error(exc) and offset < total - 1:
                    continue
                raise

    return ""


# --- Fungsi Matematika Risiko (Pure Python, Ringan untuk Serverless) ---
def _compute_metrics(returns: list[float], confidence: float = 0.95, risk_free_daily: float = 0.0) -> dict:
    if not returns:
        return {
            "annualized_return_pct": 0.0,
            "annualized_volatility_pct": 0.0,
            "sharpe_ratio": 0.0,
            "max_drawdown_pct": 0.0,
            "var_95_pct": 0.0,
            "cvar_95_pct": 0.0,
        }

    n = len(returns)
    equity = 1.0
    peak = 1.0
    max_dd = 0.0
    for r in returns:
        equity *= max(1e-6, 1.0 + r)
        if equity > peak:
            peak = equity
        dd = (peak - equity) / peak
        if dd > max_dd:
            max_dd = dd

    ann_return = (equity ** (252.0 / n)) - 1.0
    mean_r = statistics.mean(returns)
    std_r = statistics.stdev(returns) if n > 1 else 0.0
    ann_vol = std_r * math.sqrt(252.0)
    sharpe = ((mean_r - risk_free_daily) / std_r * math.sqrt(252.0)) if std_r > 0 else 0.0

    # VaR & CVaR berbasis distribusi kerugian (loss = -return)
    losses = sorted([-r for r in returns])
    var_idx = min(n - 1, max(0, int(math.ceil(confidence * n)) - 1))
    var_val = losses[var_idx]
    tail_losses = [l for l in losses if l >= var_val]
    cvar_val = statistics.mean(tail_losses) if tail_losses else var_val

    return {
        "annualized_return_pct": round(ann_return * 100, 2),
        "annualized_volatility_pct": round(ann_vol * 100, 2),
        "sharpe_ratio": round(sharpe, 3),
        "max_drawdown_pct": round(max_dd * 100, 2),
        "var_95_pct": round(var_val * 100, 2),
        "cvar_95_pct": round(cvar_val * 100, 2),
    }


def _parse_returns_csv(csv_text: str) -> tuple[list[str], dict[str, list[float]]]:
    reader = csv.DictReader(io.StringIO(csv_text.strip()))
    fieldnames = [f.strip() for f in (reader.fieldnames or []) if f and f.strip()]
    if not fieldnames:
        raise ValueError("Header CSV tidak ditemukan.")

    # Abaikan kolom tanggal bila ada
    asset_cols = [c for c in fieldnames if c.lower() not in ("date", "tanggal", "time", "timestamp")]
    if not asset_cols:
        raise ValueError("Tidak ada kolom aset numerik pada CSV.")

    series: dict[str, list[float]] = {c: [] for c in asset_cols}
    for row in reader:
        for c in asset_cols:
            raw_val = (row.get(c) or "").strip()
            if raw_val == "":
                continue
            try:
                series[c].append(float(raw_val))
            except ValueError:
                continue

    # Deteksi otomatis: jika nilai rata-rata > 1.0, anggap sebagai HARGA lalu konversi ke return harian
    returns: dict[str, list[float]] = {}
    for c, vals in series.items():
        if len(vals) < 3:
            continue
        is_price = any(v > 1.0 or v < -1.0 for v in vals)
        if is_price:
            r_list = []
            for i in range(1, len(vals)):
                if vals[i - 1] != 0:
                    r_list.append((vals[i] - vals[i - 1]) / vals[i - 1])
            returns[c] = r_list
        else:
            returns[c] = vals

    if not returns:
        raise ValueError("Data numerik terlalu sedikit (minimal 3 baris).")

    min_len = min(len(v) for v in returns.values())
    aligned = {c: v[-min_len:] for c, v in returns.items()}
    return list(aligned.keys()), aligned


# --- Skema Request ---
class AnalyzeRequest(BaseModel):
    data: str = Field(..., min_length=10, max_length=30000)
    confidence_level: float = Field(default=0.95, ge=0.80, le=0.99)
    risk_free_rate_annual: float = Field(default=0.04, ge=0.0, le=0.20)
    include_ai_commentary: bool = True


class SentimentRequest(BaseModel):
    headlines: str = Field(..., min_length=5, max_length=8000)


# --- Endpoints ---
@app.get("/api/quant/health")
async def quant_health():
    return {
        "status": "ok",
        "module": "06 | Nuralyf Quant Engine",
        "mode": "live-portfolio-risk-analyzer",
        "strategies": ["equally_weighted", "inverse_volatility"],
        "key_pool": {
            "groq_keys_loaded": len(groq_clients),
            "gemini_keys_loaded": len(gemini_clients),
        },
    }


@app.post("/api/quant/analyze")
async def analyze_portfolio(payload: AnalyzeRequest):
    start = time.perf_counter()
    try:
        assets, asset_returns = _parse_returns_csv(payload.data)
        n_obs = len(asset_returns[assets[0]])
        rf_daily = payload.risk_free_rate_annual / 252.0

        # 1. Bobot Equally Weighted (1/N)
        eq_weights = {a: 1.0 / len(assets) for a in assets}
        eq_port_returns = [
            sum(eq_weights[a] * asset_returns[a][t] for a in assets)
            for t in range(n_obs)
        ]

        # 2. Bobot Inverse Volatility (risk-adjusted sederhana)
        vols = {}
        for a in assets:
            sd = statistics.stdev(asset_returns[a]) if n_obs > 1 else 0.0
            vols[a] = sd if sd > 1e-8 else 1e-8
        inv_sum = sum(1.0 / v for v in vols.values())
        inv_weights = {a: (1.0 / vols[a]) / inv_sum for a in assets}
        inv_port_returns = [
            sum(inv_weights[a] * asset_returns[a][t] for a in assets)
            for t in range(n_obs)
        ]

        eq_metrics = _compute_metrics(eq_port_returns, payload.confidence_level, rf_daily)
        inv_metrics = _compute_metrics(inv_port_returns, payload.confidence_level, rf_daily)

        # AI Risk Commentary (opsional)
        commentary = ""
        if payload.include_ai_commentary and (groq_clients or gemini_clients):
            prompt = (
                f"Analisis singkat risiko portofolio berikut dalam bahasa Indonesia (maksimal 4 kalimat):\n"
                f"Aset: {assets} ({n_obs} observasi)\n"
                f"Equally Weighted (1/N): {eq_metrics}\n"
                f"Inverse Volatility: {inv_metrics}\n"
                f"Bobot Inverse Volatility: { {k: round(v*100, 1) for k, v in inv_weights.items()} }\n"
                "Jelaskan strategi mana yang lebih tahan tail-risk (CVaR/Max Drawdown) dan sarankan satu langkah diversifikasi."
            )
            commentary = call_quant_llm(prompt)

        elapsed = round((time.perf_counter() - start) * 1000, 2)
        log_workflow(
            module="06 | Quant Engine (Analyze)",
            input_text=f"Portfolio risk analysis: {', '.join(assets)} ({n_obs} obs)",
            output_text=commentary or f"EQ Sharpe={eq_metrics['sharpe_ratio']} | IV Sharpe={inv_metrics['sharpe_ratio']}",
            latency_ms=elapsed,
            division="quant_risk",
            quality_passed=True,
        )

        return {
            "assets": assets,
            "observations": n_obs,
            "confidence_level": payload.confidence_level,
            "strategies": {
                "equally_weighted": {
                    "weights_pct": {k: round(v * 100, 2) for k, v in eq_weights.items()},
                    "metrics": eq_metrics,
                },
                "inverse_volatility": {
                    "weights_pct": {k: round(v * 100, 2) for k, v in inv_weights.items()},
                    "metrics": inv_metrics,
                },
            },
            "commentary": commentary,
            "latency_ms": elapsed,
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Quant analyze error: {str(exc)}")


@app.post("/api/quant/sentiment")
async def extract_sentiment(payload: SentimentRequest):
    start = time.perf_counter()
    try:
        prompt = (
            "Analisis sentimen berita keuangan berikut dan kembalikan HANYA JSON valid dengan format persis ini:\n"
            '{"overall_score": 0.45, "label": "POSITIF", "summary": "Ringkasan singkat dalam bahasa Indonesia.", '
            '"items": [{"headline": "...", "score": 0.5, "label": "POSITIF"}]}\n\n'
            "Skor harus berada di rentang -1.0 (sangat negatif) sampai 1.0 (sangat positif).\n"
            f"Daftar berita:\n{payload.headlines}"
        )
        raw = call_quant_llm(
            prompt,
            system="Kamu adalah Financial Sentiment Extractor. Jawab HANYA dengan JSON valid tanpa markdown.",
        ).replace("```json", "").replace("```", "").strip()

        data = json.loads(raw)
        elapsed = round((time.perf_counter() - start) * 1000, 2)

        log_workflow(
            module="06 | Quant Engine (Sentiment)",
            input_text=payload.headlines[:150],
            output_text=f"Score: {data.get('overall_score')} ({data.get('label')})",
            latency_ms=elapsed,
            division="quant_risk",
            quality_passed=True,
        )
        return {**data, "latency_ms": elapsed}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Sentiment extractor error: {str(exc)}")