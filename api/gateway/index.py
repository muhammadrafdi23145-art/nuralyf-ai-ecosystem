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
    version="1.0.0",
)

# --- Konfigurasi Model ---
GROQ_MODEL = "openai/gpt-oss-120b"
GEMINI_MODEL = "gemini-3.5-flash-lite"

# --- Inisialisasi Klien (Serverless-Friendly) ---
redis_client: Optional[Redis] = None
if os.getenv("UPSTASH_REDIS_REST_URL") and os.getenv("UPSTASH_REDIS_REST_TOKEN"):
    redis_client = Redis(
        url=os.getenv("UPSTASH_REDIS_REST_URL"),
        token=os.getenv("UPSTASH_REDIS_REST_TOKEN"),
    )

gemini_client: Optional[genai.Client] = None
if os.getenv("GEMINI_API_KEY"):
    gemini_client = genai.Client(api_key=os.getenv("GEMINI_API_KEY"))

groq_client: Optional[Groq] = None
if os.getenv("GROQ_API_KEY"):
    groq_client = Groq(api_key=os.getenv("GROQ_API_KEY"))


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
        "gemini_ready": gemini_client is not None,
        "gemini_model": GEMINI_MODEL,
        "groq_ready": groq_client is not None,
        "groq_model": GROQ_MODEL,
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

    # 4. Dynamic LLM Router (Groq untuk cepat/reasoning, Gemini untuk umum)
    answer = ""
    provider_used = ""
    model_used = ""

    try:
        if payload.task_type == "fast" and groq_client is not None:
            completion = groq_client.chat.completions.create(
                model=GROQ_MODEL,
                messages=[{"role": "user", "content": payload.prompt}],
                max_tokens=1024,
            )
            answer = completion.choices[0].message.content or ""
            provider_used = "groq"
            model_used = GROQ_MODEL

        elif gemini_client is not None:
            res = gemini_client.models.generate_content(
                model=GEMINI_MODEL,
                contents=payload.prompt,
            )
            answer = res.text or ""
            provider_used = "google-genai"
            model_used = GEMINI_MODEL

        elif groq_client is not None:
            # Fallback otomatis ke Groq jika Gemini belum dikonfigurasi
            completion = groq_client.chat.completions.create(
                model=GROQ_MODEL,
                messages=[{"role": "user", "content": payload.prompt}],
                max_tokens=1024,
            )
            answer = completion.choices[0].message.content or ""
            provider_used = "groq"
            model_used = GROQ_MODEL
        else:
            raise HTTPException(
                status_code=503,
                detail="Tidak ada API key LLM yang dikonfigurasi (GEMINI_API_KEY / GROQ_API_KEY).",
            )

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