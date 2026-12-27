import csv
import io
import os
import statistics
import sys
import time
from pathlib import Path
from typing import Literal, Optional, TypedDict
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from dotenv import load_dotenv
from langgraph.graph import StateGraph, END
from groq import Groq
from google import genai
from google.genai import types

# Amankan import path untuk lingkungan Serverless Vercel
ROOT_DIR = Path(__file__).resolve().parents[2]
if str(ROOT_DIR) not in sys.path:
    sys.path.append(str(ROOT_DIR))

from api.utils.db import (
    log_workflow,
    insert_knowledge_doc,
    search_knowledge_docs,
    run_readonly_sql,
)

load_dotenv()

app = FastAPI(
    title="Nuralyf Orchestrator",
    description="03 | LangGraph Hierarchical Supervisor & Quality Gate Controller",
    version="1.4.0",
)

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


# --- Helper LLM & Embedding ---
def call_llm(prompt: str, system: str = "") -> str:
    full_prompt = f"{system}\n\n{prompt}".strip() if system else prompt
    if groq_clients:
        try:
            res = run_with_groq_pool(
                lambda client: client.chat.completions.create(
                    model=GROQ_MODEL,
                    messages=[
                        {"role": "system", "content": system or "You are a helpful AI Engineer assistant."},
                        {"role": "user", "content": prompt},
                    ],
                    max_tokens=1024,
                )
            )
            return res.choices[0].message.content or ""
        except Exception as groq_exc:
            if not gemini_clients:
                raise
            print(f"[LLM Fallback] Semua Groq key gagal ({groq_exc}), beralih ke Gemini...")

    if gemini_clients:
        res = run_with_gemini_pool(
            lambda client: client.models.generate_content(
                model=GEMINI_MODEL,
                contents=full_prompt,
            )
        )
        return res.text or ""

    raise RuntimeError("Tidak ada API key LLM yang aktif (GROQ_API_KEYS / GEMINI_API_KEYS).")


def embed_text(text: str) -> list[float]:
    return run_with_gemini_pool(
        lambda client: list(
            client.models.embed_content(
                model="gemini-embedding-001",
                contents=text,
                config={"output_dimensionality": 768},
            ).embeddings[0].values
        )
    )


# --- Skema Request & Response (Pydantic) ---
DivisionType = Literal["engineering", "data_research", "quant_risk", "ops_qa"]

class OrchestratorRequest(BaseModel):
    task: str = Field(..., min_length=3, max_length=4000)
    preferred_division: Optional[DivisionType] = None

class OrchestratorResponse(BaseModel):
    selected_division: DivisionType
    agent_skill: str
    result: str
    quality_gate_passed: bool
    latency_ms: float

class IngestRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=200)
    content: str = Field(..., min_length=5, max_length=10000)

class RagRequest(BaseModel):
    question: str = Field(..., min_length=3, max_length=2000)
    top_k: int = Field(default=3, ge=1, le=10)

class SqlRequest(BaseModel):
    question: str = Field(..., min_length=3, max_length=2000)

class EdaRequest(BaseModel):
    data: str = Field(..., min_length=3, max_length=20000)
    question: str = Field(
        default="Berikan ringkasan statistik dan insight utama dari data ini.",
        max_length=1000,
    )

class WebSearchRequest(BaseModel):
    query: str = Field(..., min_length=3, max_length=2000)


# --- LangGraph State ---
class WorkflowState(TypedDict):
    task: str
    division: str
    skill: str
    result: str
    passed: bool


# --- Node 1: Supervisor ---
def supervisor_node(state: WorkflowState) -> WorkflowState:
    if state.get("division") in {"engineering", "data_research", "quant_risk", "ops_qa"}:
        return state

    routing_prompt = (
        "Klasifikasikan tugas berikut ke SATU kata kunci divisi saja:\n"
        "- engineering (coding, API, bugfix, unit test)\n"
        "- data_research (RAG, SQL, EDA, riset web, analisis dokumen)\n"
        "- quant_risk (saham, sentimen, backtest, PPO, CVaR, risiko)\n"
        "- ops_qa (evaluasi LLM, keamanan, dokumentasi, monitoring)\n\n"
        f"Tugas: {state['task']}\n"
        "Jawab HANYA dengan salah satu kata: engineering, data_research, quant_risk, atau ops_qa."
    )
    raw = call_llm(routing_prompt).strip().lower()

    selected = "data_research"
    for div in ("engineering", "data_research", "quant_risk", "ops_qa"):
        if div in raw:
            selected = div
            break

    return {**state, "division": selected}


# --- Node 2: Worker ---
SKILL_MAP = {
    "engineering": ("code-reviewer", "Kamu adalah Senior AI/Software Engineer. Berikan solusi kode yang bersih dan terstruktur."),
    "data_research": ("rag-synthesizer", "Kamu adalah Data & Research Intelligence Agent. Berikan analisis berbasis data yang ringkas dan akurat."),
    "quant_risk": ("risk-reporter", "Kamu adalah Quant & Risk Analytics Agent. Fokus pada metrik kuantitatif, sentimen, dan kontrol risiko (CVaR)."),
    "ops_qa": ("eval-judge-helper", "Kamu adalah Ops, QA & Governance Agent. Fokus pada reliabilitas, keamanan, dan evaluasi kualitas."),
}

def worker_node(state: WorkflowState) -> WorkflowState:
    skill_name, sys_prompt = SKILL_MAP[state["division"]]
    output = call_llm(state["task"], system=sys_prompt)
    return {**state, "skill": skill_name, "result": output}


# --- Node 3: Automated Quality Gate ---
def quality_gate_node(state: WorkflowState) -> WorkflowState:
    is_valid = bool(state.get("result") and len(state["result"].strip()) >= 10)
    return {**state, "passed": is_valid}


# --- Bangun LangGraph Workflow ---
builder = StateGraph(WorkflowState)
builder.add_node("supervisor", supervisor_node)
builder.add_node("worker", worker_node)
builder.add_node("quality_gate", quality_gate_node)

builder.set_entry_point("supervisor")
builder.add_edge("supervisor", "worker")
builder.add_edge("worker", "quality_gate")
builder.add_edge("quality_gate", END)

orchestrator_graph = builder.compile()


# --- Endpoints ---
@app.get("/api/orchestrator/health")
async def health_check():
    return {
        "status": "ok",
        "module": "03 | Nuralyf Orchestrator",
        "engine": "LangGraph",
        "divisions": list(SKILL_MAP.keys()),
        "phase2_routes": ["rag/ingest", "rag/query", "sql/query", "eda/analyze", "web/search"],
        "key_pool": {
            "groq_keys_loaded": len(groq_clients),
            "gemini_keys_loaded": len(gemini_clients),
        },
    }


@app.post("/api/orchestrator/run", response_model=OrchestratorResponse)
async def run_workflow(payload: OrchestratorRequest):
    start_time = time.perf_counter()
    try:
        initial_state: WorkflowState = {
            "task": payload.task,
            "division": payload.preferred_division or "",
            "skill": "",
            "result": "",
            "passed": False,
        }
        final_state = orchestrator_graph.invoke(initial_state)
        elapsed = (time.perf_counter() - start_time) * 1000

        log_workflow(
            module="03 | Orchestrator",
            input_text=payload.task,
            output_text=final_state["result"],
            latency_ms=round(elapsed, 2),
            division=final_state["division"],
            quality_passed=final_state["passed"],
        )

        return OrchestratorResponse(
            selected_division=final_state["division"],  # type: ignore
            agent_skill=final_state["skill"],
            result=final_state["result"],
            quality_gate_passed=final_state["passed"],
            latency_ms=round(elapsed, 2),
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Orchestrator error: {str(exc)}")


# --- Fase 2: RAG (pgvector) ---
@app.post("/api/orchestrator/rag/ingest")
async def rag_ingest(payload: IngestRequest):
    try:
        emb = embed_text(f"{payload.title}\n\n{payload.content}")
        doc_id = insert_knowledge_doc(payload.title, payload.content, emb)
        return {"status": "ok", "doc_id": doc_id, "title": payload.title}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"RAG ingest error: {str(exc)}")


@app.post("/api/orchestrator/rag/query")
async def rag_query(payload: RagRequest):
    start = time.perf_counter()
    try:
        q_emb = embed_text(payload.question)
        docs = search_knowledge_docs(q_emb, top_k=payload.top_k)

        context = "\n\n".join(
            f"[Doc #{d['id']} | {d['title']} | sim={d['similarity']:.2f}]\n{d['content']}"
            for d in docs
        ) or "Tidak ada dokumen relevan ditemukan."

        prompt = (
            f"Jawab pertanyaan berikut HANYA berdasarkan konteks dokumen di bawah ini.\n\n"
            f"Konteks:\n{context}\n\nPertanyaan: {payload.question}"
        )
        answer = call_llm(prompt, system="Kamu adalah RAG Synthesizer Agent yang akurat dan ringkas.")
        elapsed = round((time.perf_counter() - start) * 1000, 2)

        log_workflow(
            module="03 | Orchestrator (RAG)",
            input_text=payload.question,
            output_text=answer,
            latency_ms=elapsed,
            division="data_research",
            quality_passed=bool(answer),
        )
        return {"answer": answer, "sources": docs, "latency_ms": elapsed}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"RAG query error: {str(exc)}")


# --- Fase 2: SQL Analyst (Read-Only) ---
@app.post("/api/orchestrator/sql/query")
async def sql_query(payload: SqlRequest):
    start = time.perf_counter()
    try:
        schema_hint = (
            "Tabel tersedia di Neon Postgres:\n"
            "1. workflow_logs (id, module, input_text, output_text, latency_ms, division, quality_passed, created_at)\n"
            "2. knowledge_docs (id, title, content, metadata, created_at)\n"
        )
        sql_prompt = (
            f"{schema_hint}\n"
            f"Buat SATU query PostgreSQL SELECT yang aman (tanpa markdown/backtick, tanpa penjelasan) "
            f"untuk menjawab: {payload.question}"
        )
        generated_sql = call_llm(sql_prompt).replace("```sql", "").replace("```", "").strip()
        rows = run_readonly_sql(generated_sql)

        summary = call_llm(
            f"Pertanyaan: {payload.question}\nQuery SQL: {generated_sql}\nHasil JSON: {rows[:10]}\n"
            "Jelaskan hasilnya secara singkat dalam bahasa Indonesia.",
            system="Kamu adalah SQL Analyst Agent.",
        )
        elapsed = round((time.perf_counter() - start) * 1000, 2)

        log_workflow(
            module="03 | Orchestrator (SQL)",
            input_text=payload.question,
            output_text=summary,
            latency_ms=elapsed,
            division="data_research",
            quality_passed=True,
        )
        return {
            "sql": generated_sql,
            "rows": rows,
            "summary": summary,
            "latency_ms": elapsed,
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"SQL Analyst error: {str(exc)}")


# --- Fase 2: Python EDA Agent (Ringan, tanpa pandas/numpy) ---
@app.post("/api/orchestrator/eda/analyze")
async def eda_analyze(payload: EdaRequest):
    start = time.perf_counter()
    try:
        reader = csv.DictReader(io.StringIO(payload.data.strip()))
        rows = list(reader)
        if not rows:
            raise ValueError("Format data CSV tidak valid atau kosong. Sertakan header kolom di baris pertama.")

        numeric_stats = {}
        for col in reader.fieldnames or []:
            values = []
            for row in rows:
                raw_val = (row.get(col) or "").strip()
                try:
                    values.append(float(raw_val))
                except ValueError:
                    continue
            if values:
                numeric_stats[col] = {
                    "count": len(values),
                    "mean": round(statistics.mean(values), 4),
                    "median": round(statistics.median(values), 4),
                    "min": round(min(values), 4),
                    "max": round(max(values), 4),
                    "stdev": round(statistics.stdev(values), 4) if len(values) > 1 else 0.0,
                }

        prompt = (
            f"Data CSV memiliki {len(rows)} baris dan kolom: {reader.fieldnames}.\n"
            f"Statistik deskriptif numerik: {numeric_stats}\n"
            f"Sampel 3 baris pertama: {rows[:3]}\n\n"
            f"Permintaan pengguna: {payload.question}\n"
            "Berikan analisis EDA yang ringkas, terstruktur, dan mudah dibaca dalam bahasa Indonesia."
        )
        analysis = call_llm(prompt, system="Kamu adalah Python EDA Agent yang teliti dan ringkas.")
        elapsed = round((time.perf_counter() - start) * 1000, 2)

        log_workflow(
            module="03 | Orchestrator (EDA)",
            input_text=payload.question,
            output_text=analysis,
            latency_ms=elapsed,
            division="data_research",
            quality_passed=bool(analysis),
        )
        return {
            "row_count": len(rows),
            "columns": reader.fieldnames,
            "stats": numeric_stats,
            "analysis": analysis,
            "latency_ms": elapsed,
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Python EDA error: {str(exc)}")


# --- Fase 2: Web Researcher Agent (Gemini Key Pool + Fallback Groq) ---
@app.post("/api/orchestrator/web/search")
async def web_search(payload: WebSearchRequest):
    start = time.perf_counter()
    try:
        answer = ""
        sources = []

        if gemini_clients:
            try:
                res = run_with_gemini_pool(
                    lambda client: client.models.generate_content(
                        model=GEMINI_MODEL,
                        contents=f"Cari informasi terbaru dan jawab secara ringkas dalam bahasa Indonesia: {payload.query}",
                        config=types.GenerateContentConfig(
                            tools=[types.Tool(google_search=types.GoogleSearch())]
                        ),
                    )
                )
                answer = res.text or ""
                candidates = getattr(res, "candidates", None) or []
                if candidates:
                    gm = getattr(candidates[0], "grounding_metadata", None)
                    chunks = getattr(gm, "grounding_chunks", None) or []
                    for ch in chunks[:5]:
                        web = getattr(ch, "web", None)
                        if web and getattr(web, "uri", None):
                            sources.append({"title": getattr(web, "title", web.uri), "uri": web.uri})
            except Exception as gem_exc:
                print(f"[Web Search Gemini Fallback] {gem_exc}")

        if not answer:
            answer = call_llm(
                f"Jawab pertanyaan berikut secara ringkas dan jelas dalam bahasa Indonesia "
                f"(catatan: pencarian web live sedang fallback karena kuota Gemini Grounding habis): {payload.query}",
                system="Kamu adalah Web Researcher Agent.",
            )

        elapsed = round((time.perf_counter() - start) * 1000, 2)
        log_workflow(
            module="03 | Orchestrator (Web)",
            input_text=payload.query,
            output_text=answer,
            latency_ms=elapsed,
            division="data_research",
            quality_passed=bool(answer),
        )
        return {
            "answer": answer,
            "sources": sources,
            "latency_ms": elapsed,
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Web Search error: {str(exc)}")