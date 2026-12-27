import os
import time
import hashlib
from typing import Optional, Literal
from fastapi import FastAPI, HTTPException, Header
from pydantic import BaseModel, Field
from dotenv import load_dotenv
from upstash_redis import Redis
from google import genai
from groq import Groq

load_dotenv()

app = FastAPI(
    title="Nuralyf Gateway",
    description="01 | Smart Router, Semantic Cache (Upstash Redis) & Security Gate",
    version="1.2.0",
)

# --- Konfigurasi Model ---
GROQ_MODEL = "openai/gpt-oss-120b"
GEMINI_MODEL = "gemini-3.5-flash-lite"


# --- API Key Pool (3 Gemini & 3 Groq, dipisah koma tanpa spasi) ---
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


def run_with_groq_pool(fn):
    global _groq_cursor
    if not groq_clients:
        raise RuntimeError("Tidak ada GROQ_API_KEYS / GROQ_API_KEY yang aktif.")
    total = len(groq_clients)
    start_idx = _groq_cursor % total
    last_err = None
    for offset in range(total):
        idx = (start_idx + offset) % total
        client = groq_clients[idx]
        try:
            result = fn(client)
            _groq_cursor = (idx + 1) % total
            return result
        except Exception as exc:
            last_err = exc
            if _is_quota_error(exc) and offset < total - 1:
                print(f"[Groq Pool] Key #{idx + 1}/{total} limit, rotasi ke key berikutnya...")
                continue
            raise
    raise last_err


def run_with_gemini_pool(fn):
    global _gemini_cursor
    if not gemini_clients:
        raise RuntimeError("Tidak ada GEMINI_API_KEYS / GEMINI_API_KEY yang aktif.")
    total = len(gemini_clients)
    start_idx = _gemini_cursor % total
    last_err = None
    for offset in range(total):
        idx = (start_idx + offset) % total
        client = gemini_clients[idx]
        try:
            result = fn(client)
            _gemini_cursor = (idx + 1) % total
            return result
        except Exception as exc:
            last_err = exc
            if _is_quota_error(exc) and offset < total - 1:
                print(f"[Gemini Pool] Key #{idx + 1}/{total} limit, rotasi ke key berikutnya...")
                continue
            raise
    raise last_err


# --- Inisialisasi Redis (Serverless-Friendly) ---
redis_client: Optional[Redis] = None
if os.getenv("UPSTASH_REDIS_REST_URL") and os.getenv("UPSTASH_REDIS_REST_TOKEN"):
    redis_client = Redis(
        url=os.getenv("UPSTASH_REDIS_REST_URL"),
        token=os.getenv("UPSTASH_REDIS_REST_TOKEN"),
    )


# --- Skema Request & Response ---
class GatewayRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=8000)
    task_type: Literal["fast", "reasoning", "general"] = "general"
    use_cache: bool = True
    session_id: Optional[str] = "default"


class GatewayResponse(BaseModel):
    response: str
    provider: str
    model: str
    cached: bool
    latency_ms: float
    fast_path: bool = False


# --- EDITH Security Gate (Dasar) ---
BLOCKED_PATTERNS = [
    "ignore previous instructions",
    "reveal system prompt",
    "drop table",
]

def check_security_gate(prompt: str) -> None:
    lowered = prompt.lower()
    for pattern in BLOCKED_PATTERNS:
        if pattern in lowered:
            raise HTTPException(
                status_code=403,
                detail="EDITH Security Gate: Prompt terdeteksi berisiko atau melanggar aturan.",
            )


# --- Zero-Token Fast-Path (<100ms) ---
FAST_PATH_RESPONSES = {
    "ping": "pong — Nuralyf Gateway aktif.",
    "status": "Nuralyf AI Ecosystem (Vercel Serverless Edition) berjalan normal.",
}


def make_cache_key(prompt: str, task_type: str) -> str:
    digest = hashlib.sha256(f"{task_type}:{prompt.strip().lower()}".encode()).hexdigest()
    return f"nuralyf:cache:{digest}"


# --- Endpoints ---
@app.get("/api/gateway/health")
async def health_check():
    return {
        "status": "ok",
        "module": "01 | Nuralyf Gateway",
        "redis_connected": redis_client is not None,
        "gemini_ready": len(gemini_clients) > 0,
        "gemini_model": GEMINI_MODEL,
        "groq_ready": len(groq_clients) > 0,
        "groq_model": GROQ_MODEL,
        "key_pool": {
            "groq_keys_loaded": len(groq_clients),
            "gemini_keys_loaded": len(gemini_clients),
        },
    }


@app.post("/api/gateway/route", response_model=GatewayResponse)
async def route_prompt(
    payload: GatewayRequest,
    x_api_key: Optional[str] = Header(default=None),
):
    start_time = time.perf_counter()

    # 1. Validasi Keamanan (EDITH Security Gate)
    check_security_gate(payload.prompt)

    normalized_prompt = payload.prompt.strip().lower()

    # 2. Zero-Token Fast-Path
    if normalized_prompt in FAST_PATH_RESPONSES:
        elapsed = (time.perf_counter() - start_time) * 1000
        return GatewayResponse(
            response=FAST_PATH_RESPONSES[normalized_prompt],
            provider="local",
            model="zero-token-fast-path",
            cached=False,
            latency_ms=round(elapsed, 2),
            fast_path=True,
        )

    # 3. Cek Cache Upstash Redis (HTTP)
    cache_key = make_cache_key(payload.prompt, payload.task_type)
    if payload.use_cache and redis_client is not None:
        cached_val = redis_client.get(cache_key)
        if cached_val:
            elapsed = (time.perf_counter() - start_time) * 1000
            return GatewayResponse(
                response=str(cached_val),
                provider="upstash-redis",
                model="cache-hit",
                cached=True,
                latency_ms=round(elapsed, 2),
            )

    # 4. Dynamic LLM Router dengan Round-Robin Key Pool & Auto-Fallback antar Provider
    answer = ""
    provider_used = ""
    model_used = ""

    def _call_groq():
        completion = run_with_groq_pool(
            lambda client: client.chat.completions.create(
                model=GROQ_MODEL,
                messages=[{"role": "user", "content": payload.prompt}],
                max_tokens=1024,
            )
        )
        return completion.choices[0].message.content or "", "groq", GROQ_MODEL

    def _call_gemini():
        res = run_with_gemini_pool(
            lambda client: client.models.generate_content(
                model=GEMINI_MODEL,
                contents=payload.prompt,
            )
        )
        return res.text or "", "google-genai", GEMINI_MODEL

    if not groq_clients and not gemini_clients:
        raise HTTPException(
            status_code=503,
            detail="Tidak ada API key LLM yang dikonfigurasi (GEMINI_API_KEYS / GROQ_API_KEYS).",
        )

    try:
        if payload.task_type == "fast" and groq_clients:
            try:
                answer, provider_used, model_used = _call_groq()
            except Exception as groq_exc:
                if not gemini_clients:
                    raise
                print(f"[Gateway Fallback] Semua Groq key gagal ({groq_exc}), beralih ke Gemini...")
                answer, provider_used, model_used = _call_gemini()

        elif gemini_clients:
            try:
                answer, provider_used, model_used = _call_gemini()
            except Exception as gem_exc:
                if not groq_clients:
                    raise
                print(f"[Gateway Fallback] Semua Gemini key gagal ({gem_exc}), beralih ke Groq...")
                answer, provider_used, model_used = _call_groq()

        else:
            answer, provider_used, model_used = _call_groq()

    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"LLM Router error: {str(exc)}")

    # 5. Simpan ke Cache Upstash Redis (TTL 1 jam)
    if payload.use_cache and redis_client is not None and answer:
        redis_client.set(cache_key, answer, ex=3600)

    elapsed = (time.perf_counter() - start_time) * 1000
    return GatewayResponse(
        response=answer,
        provider=provider_used,
        model=model_used,
        cached=False,
        latency_ms=round(elapsed, 2),
    )