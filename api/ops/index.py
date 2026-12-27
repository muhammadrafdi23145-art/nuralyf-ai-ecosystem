import json
import os
import sys
import time
from pathlib import Path
from typing import Optional
from fastapi import FastAPI, HTTPException, Header
from pydantic import BaseModel, Field
from dotenv import load_dotenv
from upstash_redis import Redis
from groq import Groq
from google import genai

ROOT_DIR = Path(__file__).resolve().parents[2]
if str(ROOT_DIR) not in sys.path:
    sys.path.append(str(ROOT_DIR))

from api.utils.db import run_readonly_sql, log_workflow

load_dotenv()

app = FastAPI(
    title="Nuralyf Ops Engine",
    description="04 | LLMOps, Telemetry, Vercel Cron Health Check & LLM-as-a-Judge",
    version="1.0.0",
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

redis_client: Optional[Redis] = None
if os.getenv("UPSTASH_REDIS_REST_URL") and os.getenv("UPSTASH_REDIS_REST_TOKEN"):
    redis_client = Redis(
        url=os.getenv("UPSTASH_REDIS_REST_URL"),
        token=os.getenv("UPSTASH_REDIS_REST_TOKEN"),
    )


def _is_quota_error(exc: Exception) -> bool:
    msg = str(exc).upper()
    return any(code in msg for code in ("429", "RESOURCE_EXHAUSTED", "QUOTA", "RATE_LIMIT"))


def call_judge_llm(prompt: str) -> str:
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
                        {"role": "system", "content": "Kamu adalah LLM-as-a-Judge yang objektif. Jawab HANYA dalam format JSON valid."},
                        {"role": "user", "content": prompt},
                    ],
                    max_tokens=512,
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
                    contents=prompt,
                )
                _gemini_cursor = (idx + 1) % total
                return res.text or ""
            except Exception as exc:
                if _is_quota_error(exc) and offset < total - 1:
                    continue
                raise

    raise RuntimeError("Tidak ada API key LLM yang aktif untuk LLM-as-a-Judge.")


# --- Skema Request & Response ---
class EvalRequest(BaseModel):
    input_text: str = Field(..., min_length=3, max_length=4000)
    output_text: str = Field(..., min_length=3, max_length=8000)
    criteria: str = Field(
        default="relevansi, akurasi, kelengkapan, dan risiko halusinasi",
        max_length=500,
    )


class EvalResponse(BaseModel):
    score: float
    verdict: str
    reasoning: str
    latency_ms: float


# --- Endpoints ---
@app.get("/api/ops/health")
async def ops_health():
    db_ok = False
    try:
        run_readonly_sql("SELECT 1 AS ok")
        db_ok = True
    except Exception:
        db_ok = False

    return {
        "status": "ok" if db_ok else "degraded",
        "module": "04 | Nuralyf Ops Engine",
        "postgres_connected": db_ok,
        "redis_connected": redis_client is not None,
        "key_pool": {
            "groq_keys_loaded": len(groq_clients),
            "gemini_keys_loaded": len(gemini_clients),
        },
    }


@app.get("/api/ops/logs")
async def get_telemetry_logs(limit: int = 15):
    safe_limit = max(1, min(limit, 50))
    try:
        rows = run_readonly_sql(
            f"SELECT id, module, input_text, latency_ms, division, quality_passed, created_at "
            f"FROM workflow_logs ORDER BY created_at DESC LIMIT {safe_limit}"
        )
        summary_rows = run_readonly_sql(
            "SELECT COUNT(*) AS total_runs, "
            "ROUND(AVG(latency_ms)::numeric, 2) AS avg_latency_ms, "
            "SUM(CASE WHEN quality_passed THEN 1 ELSE 0 END) AS passed_count "
            "FROM workflow_logs"
        )
        summary = summary_rows[0] if summary_rows else {"total_runs": 0, "avg_latency_ms": 0, "passed_count": 0}
        return {"summary": summary, "logs": rows}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Telemetry error: {str(exc)}")


@app.post("/api/ops/evaluate", response_model=EvalResponse)
async def evaluate_response(payload: EvalRequest):
    start = time.perf_counter()
    try:
        judge_prompt = (
            "Evaluasi jawaban AI di bawah ini dengan skala skor 0 sampai 10.\n"
            f"Kriteria penilaian: {payload.criteria}.\n\n"
            f"Pertanyaan/Input:\n{payload.input_text}\n\n"
            f"Jawaban AI:\n{payload.output_text}\n\n"
            'Kembalikan HANYA JSON valid dengan format persis seperti ini:\n'
            '{"score": 8.5, "verdict": "PASS", "reasoning": "Penjelasan singkat dalam bahasa Indonesia."}'
        )
        raw = call_judge_llm(judge_prompt).replace("```json", "").replace("```", "").strip()
        data = json.loads(raw)

        score = float(data.get("score", 0))
        score = max(0.0, min(10.0, round(score, 1)))
        verdict = "PASS" if score >= 7.0 else "REVIEW"
        reasoning = str(data.get("reasoning", "Evaluasi selesai."))
        elapsed = round((time.perf_counter() - start) * 1000, 2)

        log_workflow(
            module="04 | Ops Engine (Judge)",
            input_text=payload.input_text,
            output_text=f"Score: {score}/10 ({verdict}) — {reasoning}",
            latency_ms=elapsed,
            division="ops_qa",
            quality_passed=score >= 7.0,
        )
        return EvalResponse(
            score=score,
            verdict=verdict,
            reasoning=reasoning,
            latency_ms=elapsed,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"LLM-as-a-Judge error: {str(exc)}")


@app.get("/api/ops/cron")
async def cron_health_check(authorization: Optional[str] = Header(default=None)):
    # Opsional: verifikasi CRON_SECRET jika diset di Vercel Env Vars
    expected = os.getenv("CRON_SECRET")
    if expected and authorization != f"Bearer {expected}":
        raise HTTPException(status_code=401, detail="Unauthorized cron request")

    health = await ops_health()
    return {
        "cron": "executed",
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "health": health,
    }