# Nuralyf AI Ecosystem (V3.0 — Vercel Serverless Edition)

> **Unified End-to-End Autonomous Multi-Agent, LLMOps & Portfolio Risk Analytics Platform** — Built 100% Serverless on Vercel.

## Overview

**Nuralyf AI Ecosystem** is a modular, production-ready AI engineering platform structured around **6 interconnected core modules**. It demonstrates end-to-end system design: dynamic LLM routing with multi-key rotation and automatic provider fallback, serverless semantic caching, hierarchical multi-agent orchestration, automated LLMOps telemetry and scoring, hybrid RAG/SQL/EDA/Web workspaces, and real-time quantitative risk analytics.

## Architecture (Vercel Serverless Edition)

```text
[User / Client]
       |
       v
[05 | Nuralyf Studio]  <--- Next.js App Router (8-Tab Workspace, Vercel Edge/CDN)
       |
       v  (/api/gateway/*)
[01 | Nuralyf Gateway] ---> Zero-Token Fast-Path | 3x Gemini / 3x Groq Key Pool | Upstash Redis Cache | EDITH Security Gate
       |
       v  (/api/orchestrator/*)
[03 | Nuralyf Orchestrator] <---> [02 | Nuralyf AI Workforce]
   (LangGraph Supervisor,            (4 Core Technical Divisions,
    Quality Gates, 4-Route Pipeline)  MCP Tools, Dev-Mem, 13 Core Skills)
       |
       +---> [06 | Nuralyf Quant Engine] (Live Pure-Python VaR/CVaR Risk Analyzer & Sentiment Extractor)
       |
       v (Telemetry & Trace Ingestion)
[04 | Nuralyf Ops Engine] ---> Vercel Cron Jobs (/api/ops/cron) + Neon workflow_logs
   (LLM-as-a-Judge 0-10, Real-Time Health Checks, Automated QA)
```

## Core Modules

| Module | Role | Stack & Highlights |
| :--- | :--- | :--- |
| **01 \| Nuralyf Gateway** | The Backbone | FastAPI router, round-robin **3x Gemini + 3x Groq key pool** with `429` auto-fallback, Zero-Token Fast-Path, Upstash Redis semantic cache, EDITH Security Gate |
| **02 \| Nuralyf AI Workforce** | The Talent | 4 Core Technical Divisions (`engineering`, `data_research`, `quant_risk`, `ops_qa`), 13 Core Skills, MCP Tools, persistent Dev-Mem |
| **03 \| Nuralyf Orchestrator** | The Manager | LangGraph hierarchical supervisor, Pydantic JSON Schema validation, Quality Gates, 4-Route Agentic Pipeline (`RAG`, `SQL`, `EDA`, `Web Search`) |
| **04 \| Nuralyf Ops Engine** | The Nervous System | Persistent `workflow_logs` telemetry, **LLM-as-a-Judge (0–10)** auto-scoring, **Vercel Cron** daily health checks (`/api/ops/cron`) |
| **05 \| Nuralyf Studio** | The Flagship Product | Next.js + Tailwind CSS 8-tab workspace (`Orchestrator`, `Gateway`, `RAG`, `SQL`, `EDA`, `Web`, `Ops`, `Quant`) |
| **06 \| Nuralyf Quant Engine** | The Decision Core | Live serverless pure-Python **Portfolio Risk Analyzer** (Annualized Return, Volatility, Sharpe, Max Drawdown, VaR 95%, CVaR 95%: Equally Weighted vs. Inverse Volatility) & **Financial Sentiment Extractor** (`-1.0` to `1.0`) |

### 02 | AI Workforce Divisions
1. **Engineering & Architecture:** `code-reviewer`, `api-scaffolder`, `unit-test-generator`
2. **Data & Research Intelligence:** `rag-synthesizer`, `sql-analyst`, `python-eda-agent`, `web-researcher`
3. **Quant & Risk Analytics:** `sentiment-extractor`, `backtest-auditor`, `risk-reporter`
4. **Ops, QA & Governance:** `eval-judge-helper`, `security-auditor`, `tech-doc-writer`

## Tech Stack

- **Frontend:** Next.js (App Router, TypeScript), Tailwind CSS
- **Backend / API:** Python 3.12, FastAPI, Pydantic (Vercel Serverless Functions)
- **AI & Orchestration:** LangGraph, Google GenAI (`gemini-3.5-flash-lite`), Groq (`openai/gpt-oss-120b`), MCP
- **Database & Cache:** Neon Postgres (`pgvector`), Upstash Redis (REST / HTTP)
- **LLMOps & Testing:** `workflow_logs` Telemetry, LLM-as-a-Judge, Vercel Cron Jobs, Pytest
- **Quant Analytics:** Pure-Python risk engine (VaR/CVaR, Sharpe, MDD) + LLM sentiment extraction
- **Deployment:** Vercel Platform, Vercel CLI, GitHub CI/CD

## Repository Structure

```text
nuralyf-ai-ecosystem/
├── README.md
├── vercel.json                 # API rewrites & Vercel Cron schedule
├── package.json
├── requirements.txt
├── .env.example
├── src/                        # 05 | Nuralyf Studio (Next.js App Router)
│   └── app/page.tsx
├── api/
│   ├── gateway/                # 01 | Nuralyf Gateway
│   ├── orchestrator/           # 03 | Nuralyf Orchestrator (RAG, SQL, EDA, Web)
│   ├── ops/                    # 04 | Nuralyf Ops Engine (Health, Logs, Judge, Cron)
│   ├── quant/                  # 06 | Nuralyf Quant Engine (Live Risk & Sentiment)
│   └── utils/                  # Shared DB & telemetry helpers
├── packages/
│   ├── workforce/              # 02 | 4 Divisions, MCP tools & 13 Core Skills
│   └── shared-schemas/         # Shared Pydantic & JSON Schemas
└── tests/
    └── test_health.py          # Automated E2E health & smoke test suite
```

## Quickstart (Local Development)

No Docker required. Run the full stack locally with the **Vercel CLI**:

1. **Clone the repository**
   ```bash
   git clone [https://github.com/](https://github.com/)<your-username>/nuralyf-ai-ecosystem.git
   cd nuralyf-ai-ecosystem
   ```

2. **Install dependencies**
   ```bash
   npm install
   pip install -r requirements.txt
   ```

3. **Configure environment variables**
   ```bash
   cp .env.example .env.local
   ```
   Fill in your `DATABASE_URL` (Neon Postgres), `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `GEMINI_API_KEYS` (comma-separated pool), `GROQ_API_KEYS` (comma-separated pool), and optional `CRON_SECRET`.

4. **Start the local development server**
   ```bash
   vercel dev
   ```
   Open `http://localhost:3000` for Nuralyf Studio and `http://localhost:3000/api/gateway/health` to verify the API Gateway.

## Verification & Testing

Run the end-to-end health check and smoke test suite against your local or deployed Vercel URL:

```bash
pip install pytest requests
pytest -v tests/test_health.py
```

By default, tests run against the production deployment. Override the target URL with:

```bash
NURALYF_BASE_URL=http://localhost:3000 pytest -v tests/test_health.py
```

Verified endpoints:
- `GET /api/gateway/health`
- `GET /api/orchestrator/health`
- `GET /api/ops/health`
- `GET /api/ops/logs?limit=5`
- `GET /api/quant/health`
- `POST /api/quant/analyze`

## License

MIT License — Nuralyf Group 2026.