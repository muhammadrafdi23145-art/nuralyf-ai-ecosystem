"use client";

import { useState } from "react";

type Mode = "orchestrator" | "gateway" | "rag" | "sql" | "eda" | "web";

export default function NuralyfStudio() {
  const [mode, setMode] = useState<Mode>("orchestrator");
  const [input, setInput] = useState("");
  const [docTitle, setDocTitle] = useState("");
  const [docContent, setDocContent] = useState("");
  const [csvData, setCsvData] = useState(
    "produk,penjualan,harga\nA,120,50000\nB,85,75000\nC,200,30000\nD,60,120000"
  );
  const [gatewayTier, setGatewayTier] = useState("fast");
  const [loading, setLoading] = useState(false);
  const [ingestMsg, setIngestMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);

  async function handleRun() {
    if (!input.trim()) return;
    setLoading(true);
    setError(null);
    setResult(null);

    try {
      let url = "/api/orchestrator/run";
      let body: any = { task: input };

      if (mode === "gateway") {
        url = "/api/gateway/chat";
        body = { prompt: input, tier: gatewayTier };
      } else if (mode === "rag") {
        url = "/api/orchestrator/rag/query";
        body = { question: input, top_k: 3 };
      } else if (mode === "sql") {
        url = "/api/orchestrator/sql/query";
        body = { question: input };
      } else if (mode === "eda") {
        url = "/api/orchestrator/eda/analyze";
        body = { data: csvData, question: input };
      } else if (mode === "web") {
        url = "/api/orchestrator/web/search";
        body = { query: input };
      }

      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Terjadi kesalahan server");
      setResult(data);
    } catch (err: any) {
      setError(err.message || "Gagal memproses permintaan");
    } finally {
      setLoading(false);
    }
  }

  async function handleIngest() {
    if (!docTitle.trim() || !docContent.trim()) return;
    setLoading(true);
    setIngestMsg(null);
    setError(null);

    try {
      const res = await fetch("/api/orchestrator/rag/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: docTitle, content: docContent }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Gagal menyimpan dokumen");
      setIngestMsg(`Dokumen tersimpan ke pgvector (ID: ${data.doc_id})`);
      setDocTitle("");
      setDocContent("");
    } catch (err: any) {
      setError(err.message || "Gagal ingest dokumen");
    } finally {
      setLoading(false);
    }
  }

  const tabs: { id: Mode; label: string }[] = [
    { id: "orchestrator", label: "03 | Orchestrator" },
    { id: "gateway", label: "01 | Gateway" },
    { id: "rag", label: "RAG (pgvector)" },
    { id: "sql", label: "SQL Analyst" },
    { id: "eda", label: "Python EDA" },
    { id: "web", label: "Web Search" },
  ];

  return (
    <main className="min-h-screen bg-[#070b14] text-slate-100 p-6 md:p-10">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Header */}
        <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-800 pb-5">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white">Nuralyf Studio</h1>
            <p className="text-sm text-slate-400">
              05 | Unified Multi-Agent Workspace · Serverless AI Ecosystem
            </p>
          </div>
          <nav className="flex flex-wrap gap-1 bg-slate-900/90 p-1 rounded-xl border border-slate-800">
            {tabs.map((t) => (
              <button
                key={t.id}
                onClick={() => {
                  setMode(t.id);
                  setResult(null);
                  setError(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                  mode === t.id
                    ? "bg-blue-600 text-white shadow"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {t.label}
              </button>
            ))}
          </nav>
        </header>

        {/* Form Ingest khusus mode RAG */}
        {mode === "rag" && (
          <section className="bg-slate-900/60 border border-slate-800 rounded-2xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-200">
              1. Tambah Dokumen ke Knowledge Base (Neon pgvector)
            </h2>
            <input
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
              placeholder="Judul dokumen (misal: Arsitektur Nuralyf AI)"
              className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
            />
            <textarea
              value={docContent}
              onChange={(e) => setDocContent(e.target.value)}
              rows={3}
              placeholder="Tempel isi teks dokumen yang ingin di-embed..."
              className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
            />
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-emerald-400">{ingestMsg}</span>
              <button
                onClick={handleIngest}
                disabled={loading || !docTitle.trim() || !docContent.trim()}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold transition"
              >
                Simpan ke pgvector
              </button>
            </div>
          </section>
        )}

        {/* Form CSV khusus mode Python EDA */}
        {mode === "eda" && (
          <section className="bg-slate-900/60 border border-slate-800 rounded-2xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-200">
              Data CSV untuk Analisis (Python EDA)
            </h2>
            <textarea
              value={csvData}
              onChange={(e) => setCsvData(e.target.value)}
              rows={5}
              placeholder="Tempel data CSV lengkap dengan header di baris pertama..."
              className="w-full rounded-xl bg-slate-950 border border-slate-800 p-3 font-mono text-xs focus:outline-none focus:border-blue-500"
            />
          </section>
        )}

        {/* Input Utama */}
        <section className="bg-slate-900/60 border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <label className="text-sm font-medium text-slate-300">
              {mode === "orchestrator" && "Masukkan Tugas (Supervisor akan memilih divisi otomatis)"}
              {mode === "gateway" && "Masukkan Prompt ke Gateway Router"}
              {mode === "rag" && "2. Tanya Jawab Berbasis Dokumen (RAG Query)"}
              {mode === "sql" && "Tanyakan Data dengan Bahasa Natural (Read-Only SQL)"}
              {mode === "eda" && "Pertanyaan Analisis Data (Python EDA)"}
              {mode === "web" && "Cari Informasi Terkini di Web (Gemini Grounding)"}
            </label>
            {mode === "gateway" && (
              <select
                value={gatewayTier}
                onChange={(e) => setGatewayTier(e.target.value)}
                className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1 text-xs text-slate-200"
              >
                <option value="fast">fast (Groq)</option>
                <option value="reasoning">reasoning (Gemini)</option>
              </select>
            )}
          </div>

          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            rows={4}
            placeholder={
              mode === "orchestrator"
                ? "Contoh: Buatkan unit test Pytest untuk fungsi pembagian angka..."
                : mode === "rag"
                ? "Contoh: Apa saja 6 modul inti dalam arsitektur Nuralyf?"
                : mode === "sql"
                ? "Contoh: Tampilkan 5 log workflow terbaru beserta latensinya"
                : mode === "eda"
                ? "Contoh: Produk mana yang paling menguntungkan dan bagaimana distribusinya?"
                : mode === "web"
                ? "Contoh: Apa perkembangan terbaru Next.js di tahun 2026?"
                : "Tulis prompt Anda di sini..."
            }
            className="w-full rounded-xl bg-slate-950 border border-slate-800 p-3 text-sm focus:outline-none focus:border-blue-500"
          />

          <div className="flex justify-end">
            <button
              onClick={handleRun}
              disabled={loading || !input.trim()}
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-sm font-semibold transition"
            >
              {loading
                ? "Memproses..."
                : mode === "rag"
                ? "Cari & Jawab"
                : mode === "sql"
                ? "Jalankan SQL"
                : mode === "eda"
                ? "Analisis Data"
                : mode === "web"
                ? "Cari di Web"
                : "Jalankan Workflow"}
            </button>
          </div>
        </section>

        {/* Error Box */}
        {error && (
          <div className="bg-red-950/60 border border-red-800/80 text-red-200 rounded-xl p-4 text-sm">
            Error: {error}
          </div>
        )}

        {/* Result Box */}
        {result && (
          <section className="bg-slate-900/60 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap gap-2 text-xs">
              {result.selected_division && (
                <span className="px-2.5 py-1 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                  Divisi: {result.selected_division}
                </span>
              )}
              {result.agent_skill && (
                <span className="px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  Skill: {result.agent_skill}
                </span>
              )}
              {result.quality_gate_passed !== undefined && (
                <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  Quality Gate: {result.quality_gate_passed ? "PASSED" : "FAILED"}
                </span>
              )}
              {result.provider && (
                <span className="px-2.5 py-1 rounded-full bg-slate-800 text-slate-300">
                  Provider: {result.provider}
                </span>
              )}
              {result.latency_ms !== undefined && (
                <span className="px-2.5 py-1 rounded-full bg-slate-800 text-slate-300">
                  {result.latency_ms} ms
                </span>
              )}
            </div>

            {mode === "sql" && result.sql && (
              <pre className="bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-cyan-300 overflow-x-auto">
                {result.sql}
              </pre>
            )}

            {mode === "eda" && result.stats && (
              <pre className="bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-emerald-300 overflow-x-auto">
                {JSON.stringify(result.stats, null, 2)}
              </pre>
            )}

            <div className="whitespace-pre-wrap text-sm text-slate-200 leading-relaxed">
              {result.result || result.response || result.answer || result.summary || result.analysis}
            </div>

            {mode === "rag" && result.sources?.length > 0 && (
              <div className="border-t border-slate-800 pt-3 space-y-2">
                <p className="text-xs font-semibold text-slate-400">Sumber Dokumen:</p>
                {result.sources.map((s: any) => (
                  <div key={s.id} className="text-xs bg-slate-950 border border-slate-800 rounded-lg p-2.5">
                    <span className="font-semibold text-slate-200">{s.title}</span>{" "}
                    <span className="text-slate-500">(similarity: {Number(s.similarity).toFixed(2)})</span>
                  </div>
                ))}
              </div>
            )}

            {mode === "web" && result.sources?.length > 0 && (
              <div className="border-t border-slate-800 pt-3 space-y-1.5">
                <p className="text-xs font-semibold text-slate-400">Sumber Web:</p>
                {result.sources.map((s: any, idx: number) => (
                  <a
                    key={idx}
                    href={s.uri}
                    target="_blank"
                    rel="noreferrer"
                    className="block text-xs text-blue-400 hover:underline truncate"
                  >
                    {s.title || s.uri}
                  </a>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </main>
  );
}