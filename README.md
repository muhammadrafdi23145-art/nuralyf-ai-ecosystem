# Nuralyf AI Ecosystem

> **Unified End-to-End Autonomous Multi-Agent, LLMOps & Applied Reinforcement Learning Platform** — Built 100% Serverless on Vercel.

## Overview

**Nuralyf AI Ecosystem** is a modular, production-oriented AI engineering portfolio structured around **6 interconnected core modules**. It demonstrates end-to-end system design: dynamic LLM routing, semantic caching, hierarchical multi-agent orchestration, serverless LLMOps telemetry, hybrid RAG/SQL/EDA workspaces, and applied Deep Reinforcement Learning (DRL).

## Architecture (Vercel Serverless Edition)

[User / Client]
       |
       v
[05 | Nuralyf Studio]  <--- Next.js App Router (Vercel Edge/CDN)
       |
       v  (/api/gateway/*)
[01 | Nuralyf Gateway] ---> Zero-Token Fast-Path | Dynamic LLM Router | Upstash Redis Cache | Security Gate
       |
       v  (/api/orchestrator/*)
[03 | Nuralyf Orchestrator] <---> [02 | Nuralyf AI Workforce]
   (LangGraph Supervisor,            (4 Core Technical Divisions,
    Quality Gates, JSON Schema)       MCP Tools, Dev-Mem, 13 Core Skills)
       |
       +---> [06 | Nuralyf Quant Engine] (Training: Local/Colab | Vercel: Lightweight API & Stored Ledger)
       |
       v (Telemetry & Trace Ingestion)
[04 | Nuralyf Ops Engine] ---> Vercel Cron Jobs + Webhooks (Feedback Loop to Orchestrator)
   (LLM-as-a-Judge 0-10, Real-Time Error Triage, Periodic Health Check)

## Core Modules

| Module | Role | Stack & Highlights |
| :--- | :--- | :--- |
| **01 \| Nuralyf Gateway** | The Backbone | FastAPI router, Zero-Token Fast-Path (<100ms), Upstash Redis semantic cache, EDITH Security Gate |
| **02 \| Nuralyf AI Workforce** | The Talent | 4 Core Technical Divisions (13 Skills), MCP Tools, persistent Dev-Mem |
| **03 \| Nuralyf Orchestrator** | The Manager | LangGraph hierarchical supervisor, Pydantic JSON Schema validation, GitHub webhooks |
| **04 \| Nuralyf Ops Engine** | The Nervous System | Langfuse/OpenTelemetry tracing, LLM-as-a-Judge (0–10), Vercel Cron scheduled health checks |
| **05 \| Nuralyf Studio** | The Flagship Product | Next.js + FastAPI workspace with 4-Route Agentic Pipeline (RAG, SQL, Python EDA, Web Search) |
| **06 \| Nuralyf Quant Engine** | The Decision Core | Hybrid compute: Offline training (SVM Linear + PPO + CVaR), lightweight serving via Neon Postgres |

### 02 | AI Workforce Divisions
1. **Engineering & Architecture:** `code-reviewer`, `api-scaffolder`, `unit-test-generator`
2. **Data & Research Intelligence:** `rag-synthesizer`, `sql-analyst`, `python-eda-agent`, `web-researcher`
3. **Quant & Risk Analytics:** `sentiment-extractor`, `backtest-auditor`, `risk-reporter`
4. **Ops, QA & Governance:** `eval-judge-helper`, `security-auditor`, `tech-doc-writer`

## Tech Stack

- **Frontend:** Next.js (TypeScript), Tailwind CSS
- **Backend / API:** Python 3.12, FastAPI, Pydantic (Vercel Serverless Functions)
- **AI & Orchestration:** LangGraph, MCP, Gemini, Groq
- **Database & Cache:** Neon Postgres (`pgvector`), Upstash Redis (HTTP)
- **LLMOps & Testing:** Langfuse, Vercel Cron Jobs, Pytest
- **Quant / RL (Offline):** PyTorch, Stable-Baselines3 (PPO), Scikit-learn
- **Deployment:** Vercel Platform, Vercel CLI, GitHub CI/CD

## Repository Structure

nuralyf-ai-ecosystem/
├── README.md
├── vercel.json
├── package.json
├── requirements.txt
├── .env.example
├── src/                        # 05 | Nuralyf Studio (Next.js App Router)
├── api/
│   ├── gateway/                # 01 | Nuralyf Gateway
│   ├── orchestrator/           # 03 | Nuralyf Orchestrator
│   ├── ops/                    # 04 | Nuralyf Ops Engine
│   └── quant/                  # 06 | Quant lightweight API & ledger reader
├── packages/
│   ├── workforce/              # 02 | 4 Divisions, MCP tools & 13 Core Skills
│   └── shared-schemas/         # Shared Pydantic & JSON Schemas
├── research/
│   └── quant-training/         # Offline notebooks (PyTorch, PPO, SVM)
└── tests/                      # Unit tests, integration tests & eval datasets

## Quickstart (Local Development)

No Docker required. Run the full stack locally with the **Vercel CLI**:

1. **Clone the repository**
   git clone https://github.com/<your-username>/nuralyf-ai-ecosystem.git
   cd nuralyf-ai-ecosystem

2. **Install dependencies**
   npm install
   pip install -r requirements.txt

3. **Configure environment variables**
   cp .env.example .env.local
   Fill in your `DATABASE_URL` (Neon), `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `GEMINI_API_KEY`, and `GROQ_API_KEY`.

4. **Start the local development server**
   vercel dev
   Open `http://localhost:3000` for Nuralyf Studio and `http://localhost:3000/api/gateway/health` to verify the API Gateway.

## License

MIT License — Nuralyf Group 2026.