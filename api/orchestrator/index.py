import os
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
    version="1.1.0",
)

GROQ_MODEL = "openai/gpt-oss-120b"
GEMINI_MODEL = "gemini-3.5-flash-lite"

groq_client = Groq(api_key=os.getenv("GROQ_API_KEY")) if os.getenv("GROQ_API_KEY") else None
gemini_client = genai.Client(api_key=os.getenv("GEMINI_API_KEY")) if os.getenv("GEMINI_API_KEY") else None


# --- Helper LLM & Embedding ---
def call_llm(prompt: str, system: str = "") -> str:
    full_prompt = f"{system}\n\n{prompt}".strip() if system else prompt
    if groq_client is not None:
        res = groq_client.chat.completions.create(
            model=GROQ_MODEL,
            messages=[
                {"role": "system", "content": system or "You are a helpful AI Engineer assistant."},
                {"role": "user", "content": prompt},
            ],
            max_tokens=1024,
        )
        return res.choices[0].message.content or ""
    if gemini_client is not None:
        res = gemini_client.models.generate_content(model=GEMINI_MODEL, contents=full_prompt)
        return res.text or ""
    raise RuntimeError("Tidak ada API key LLM yang aktif (GROQ_API_KEY / GEMINI_API_KEY).")


def embed_text(text: str) -> list[float]:
    if gemini_client is None:
        raise RuntimeError("GEMINI_API_KEY diperlukan untuk embedding RAG.")
    res = gemini_client.models.embed_content(
        model="gemini-embedding-001",
        contents=text,
        config={"output_dimensionality": 768},
    )
    return list(res.embeddings[0].values)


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
        "phase2_routes": ["rag/ingest", "rag/query", "sql/query"],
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