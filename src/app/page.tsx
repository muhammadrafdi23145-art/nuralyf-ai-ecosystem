"use client";

import { useState, useEffect } from "react";

type Mode = "orchestrator" | "gateway" | "rag" | "sql" | "eda" | "web" | "ops" | "quant";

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

  // State Ops Engine
  const [opsData, setOpsData] = useState<{ summary: any; logs: any[] } | null>(null);
  const [evalInput, setEvalInput] = useState("");
  const [evalOutput, setEvalOutput] = useState("");
  const [evalResult, setEvalResult] = useState<any>(null);

  // State Quant Engine (Live Portfolio & Risk Analyzer)
  const [quantCsv, setQuantCsv] = useState(
    "date,ALPHA,BETA,GAMMA\n2026-01-01,100,50,200\n2026-01-02,102,49,202\n2026-01-03,101,51,198\n2026-01-04,105,52,204\n2026-01-05,103,50,207\n2026-01-06,107,53,205\n2026-01-07,104,51,210\n2026-01-08,108,52,212\n2026-01-09,106,54,209\n2026-01-10,111,55,215"
  );
  const [quantHeadlines, setQuantHeadlines] = useState(
    "Emiten teknologi mencatat lonjakan laba kuartal IV di atas ekspektasi pasar.\nTekanan inflasi global menahan sentimen sektor manufaktur bulan ini.\nDiversifikasi energi terbarukan dinilai memperkuat arus kas jangka panjang."
  );
  const [quantResult, setQuantResult] = useState<any>(null);
  const [sentimentResult, setSentimentResult] = useState<any>(null);

  async function fetchOpsLogs() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/ops/logs?limit=15");
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Gagal memuat log telemetri");
      setOpsData(data);
    } catch (err: any) {
      setError(err.message || "Gagal mengambil data Ops Engine");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (mode === "ops") fetchOpsLogs();
  }, [mode]);

  async function handleEvaluate() {
    if (!evalInput.trim() || !evalOutput.trim()) return;
    setLoading(true);
    setError(null);
    setEvalResult(null);
    try {
      const res = await fetch("/api/ops/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input_text: evalInput, output_text: evalOutput }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Gagal menjalankan LLM-as-a-Judge");
      setEvalResult(data);
      fetchOpsLogs();
    } catch (err: any) {
      setError(err.message || "Gagal evaluasi jawaban");
    } finally {
      setLoading(false);
    }
  }

  async function handleQuantAnalyze() {
    if (!quantCsv.trim()) return;
    setLoading(true);
    setError(null);
    setQuantResult(null);
    try {
      const res = await fetch("/api/quant/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: quantCsv, confidence_level: 0.95 }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Gagal menganalisis portofolio");
      setQuantResult(data);
    } catch (err: any) {
      setError(err.message || "Gagal menjalankan Quant Engine");
    } finally {
      setLoading(false);
    }
  }

  async function handleQuantSentiment() {
    if (!quantHeadlines.trim()) return;
    setLoading(true);
    setError(null);
    setSentimentResult(null);
    try {
      const res = await fetch("/api/quant/sentiment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ headlines: quantHeadlines }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Gagal mengekstrak sentimen");
      setSentimentResult(data);
    } catch (err: any) {
      setError(err.message || "Gagal menjalankan Sentiment Extractor");
    } finally {
      setLoading(false);
    }
  }

  async function handleRun() {
    if (!input.trim()) return;
    setLoading(true);
    setError(null);
    setResult(null);

    try {
      let url = "/api/orchestrator/run";
      let body: any = { task: input };

      if (mode === "gateway") {
        url = "/api/gateway/route";
        body = { prompt: input, task_type: gatewayTier };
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
    { id: "orchestrator", label: "Orchestrator" },
    { id: "gateway", label: "Gateway" },
    { id: "rag", label: "RAG" },
    { id: "sql", label: "SQL" },
    { id: "eda", label: "EDA" },
    { id: "web", label: "Web" },
    { id: "ops", label: "Ops" },
    { id: "quant", label: "Quant" },
  ];

  return (
    <main className="min-h-screen bg-[#070b14] text-slate-100 p-6 md:p-10">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header Rapi Tanpa Scrollbar */}
        <header className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-800 pb-5">
          <div className="shrink-0">
            <h1 className="text-2xl font-bold tracking-tight text-white">Nuralyf Studio</h1>
            <p className="text-sm text-slate-400">
              05 | Unified Multi-Agent Workspace · Serverless AI Ecosystem
            </p>
          </div>
          <nav className="flex flex-wrap items-center gap-1 bg-slate-900/90 p-1 rounded-xl border border-slate-800">
            {tabs.map((t) => (
              <button
                key={t.id}
                onClick={() => {
                  setMode(t.id);
                  setResult(null);
                  setError(null);
                }}
                className={`whitespace-nowrap px-3 py-1.5 rounded-lg text-xs font-medium transition ${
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

        {/* --- MODE QUANT ENGINE (FASE 4 — LIVE) --- */}
        {mode === "quant" ? (
          <div className="space-y-6">
            <section className="bg-slate-900/60 border border-slate-800 rounded-2xl p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-200">
                    06 | Live Portfolio Risk Analyzer (VaR / CVaR 95%)
                  </h2>
                  <p className="text-xs text-slate-400">
                    Tempel CSV harga atau return harian bebas (header kolom di baris pertama).
                  </p>
                </div>
                <button
                  onClick={handleQuantAnalyze}
                  disabled={loading || !quantCsv.trim()}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-semibold transition shrink-0"
                >
                  {loading ? "Menghitung..." : "Analisis Risiko"}
                </button>
              </div>
              <textarea
                value={quantCsv}
                onChange={(e) => setQuantCsv(e.target.value)}
                rows={6}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 p-3 font-mono text-xs focus:outline-none focus:border-blue-500"
              />

              {quantResult && (
                <div className="space-y-4 pt-2">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-800 text-slate-400">
                          <th className="py-2 pr-3">Strategi</th>
                          <th className="py-2 pr-3">Ann. Return</th>
                          <th className="py-2 pr-3">Volatility</th>
                          <th className="py-2 pr-3">Sharpe</th>
                          <th className="py-2 pr-3">Max DD</th>
                          <th className="py-2 pr-3">VaR 95%</th>
                          <th className="py-2">CVaR 95%</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {Object.entries(quantResult.strategies).map(([key, s]: any) => (
                          <tr key={key} className="text-slate-200">
                            <td className="py-2 pr-3 font-semibold capitalize">
                              {key.replace("_", " ")}
                            </td>
                            <td className="py-2 pr-3 font-mono">{s.metrics.annualized_return_pct}%</td>
                            <td className="py-2 pr-3 font-mono">{s.metrics.annualized_volatility_pct}%</td>
                            <td className="py-2 pr-3 font-mono text-cyan-300">{s.metrics.sharpe_ratio}</td>
                            <td className="py-2 pr-3 font-mono text-amber-300">{s.metrics.max_drawdown_pct}%</td>
                            <td className="py-2 pr-3 font-mono">{s.metrics.var_95_pct}%</td>
                            <td className="py-2 font-mono text-rose-300">{s.metrics.cvar_95_pct}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {quantResult.commentary && (
                    <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 text-sm text-slate-200 leading-relaxed">
                      {quantResult.commentary}
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Financial Sentiment Extractor */}
            <section className="bg-slate-900/60 border border-slate-800 rounded-2xl p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-200">
                  Financial Sentiment Extractor (-1.0 s/d 1.0)
                </h2>
                <button
                  onClick={handleQuantSentiment}
                  disabled={loading || !quantHeadlines.trim()}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold transition shrink-0"
                >
                  {loading ? "Menganalisis..." : "Ekstrak Sentimen"}
                </button>
              </div>
              <textarea
                value={quantHeadlines}
                onChange={(e) => setQuantHeadlines(e.target.value)}
                rows={3}
                placeholder="Tempel 1 atau beberapa headline berita keuangan..."
                className="w-full rounded-xl bg-slate-950 border border-slate-800 p-3 text-xs focus:outline-none focus:border-blue-500"
              />
              {sentimentResult && (
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2 text-sm">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="px-2.5 py-1 rounded-full bg-indigo-500/20 text-indigo-300 font-semibold">
                      Skor Gabungan: {sentimentResult.overall_score}
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 font-semibold">
                      {sentimentResult.label}
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-slate-800 text-slate-300">
                      {sentimentResult.latency_ms} ms
                    </span>
                  </div>
                  <p className="text-slate-200">{sentimentResult.summary}</p>
                </div>
              )}
            </section>
          </div>
        ) : mode === "ops" ? (
          <div className="space-y-6">
            <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-4">
                <p className="text-xs text-slate-400">Total Eksekusi</p>
                <p className="text-2xl font-bold text-white mt-1">
                  {opsData?.summary?.total_runs ?? "—"}
                </p>
              </div>
              <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-4">
                <p className="text-xs text-slate-400">Rata-rata Latensi</p>
                <p className="text-2xl font-bold text-cyan-400 mt-1">
                  {opsData?.summary?.avg_latency_ms
                    ? `${opsData.summary.avg_latency_ms} ms`
                    : "—"}
                </p>
              </div>
              <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-4">
                <p className="text-xs text-slate-400">Quality Gate Lulus</p>
                <p className="text-2xl font-bold text-emerald-400 mt-1">
                  {opsData?.summary?.passed_count ?? "—"} / {opsData?.summary?.total_runs ?? "—"}
                </p>
              </div>
            </section>

            <section className="bg-slate-900/60 border border-slate-800 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-200">
                  LLM-as-a-Judge (Auto Scoring 0–10)
                </h2>
                <button
                  onClick={fetchOpsLogs}
                  disabled={loading}
                  className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 transition"
                >
                  Refresh Logs
                </button>
              </div>
              <input
                value={evalInput}
                onChange={(e) => setEvalInput(e.target.value)}
                placeholder="Pertanyaan / Input awal..."
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
              />
              <textarea
                value={evalOutput}
                onChange={(e) => setEvalOutput(e.target.value)}
                rows={3}
                placeholder="Tempel jawaban AI yang ingin dievaluasi..."
                className="w-full rounded-xl bg-slate-950 border border-slate-800 p-3 text-sm focus:outline-none focus:border-blue-500"
              />
              <div className="flex justify-end">
                <button
                  onClick={handleEvaluate}
                  disabled={loading || !evalInput.trim() || !evalOutput.trim()}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-semibold transition"
                >
                  {loading ? "Menilai..." : "Evaluasi Jawaban"}
                </button>
              </div>
              {evalResult && (
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2 text-sm">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="px-2.5 py-1 rounded-full bg-indigo-500/20 text-indigo-300 font-semibold">
                      Skor: {evalResult.score} / 10
                    </span>
                    <span
                      className={`px-2.5 py-1 rounded-full font-semibold ${
                        evalResult.verdict === "PASS"
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "bg-amber-500/20 text-amber-300"
                      }`}
                    >
                      {evalResult.verdict}
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-slate-800 text-slate-300">
                      {evalResult.latency_ms} ms
                    </span>
                  </div>
                  <p className="text-slate-200">{evalResult.reasoning}</p>
                </div>
              )}
            </section>

            <section className="bg-slate-900/60 border border-slate-800 rounded-2xl p-5 space-y-3 overflow-x-auto">
              <h2 className="text-sm font-semibold text-slate-200">
                Riwayat Telemetri Terbaru (workflow_logs)
              </h2>
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2 pr-3">ID</th>
                    <th className="py-2 pr-3">Modul</th>
                    <th className="py-2 pr-3">Input</th>
                    <th className="py-2 pr-3">Divisi</th>
                    <th className="py-2 pr-3">Latensi</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {opsData?.logs?.map((log) => (
                    <tr key={log.id} className="text-slate-200">
                      <td className="py-2 pr-3 text-slate-400">#{log.id}</td>
                      <td className="py-2 pr-3 whitespace-nowrap">{log.module}</td>
                      <td className="py-2 pr-3 max-w-xs truncate">{log.input_text}</td>
                      <td className="py-2 pr-3 whitespace-nowrap text-slate-400">{log.division}</td>
                      <td className="py-2 pr-3 whitespace-nowrap font-mono text-cyan-300">
                        {log.latency_ms} ms
                      </td>
                      <td className="py-2 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            log.quality_passed
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-red-500/20 text-red-300"
                          }`}
                        >
                          {log.quality_passed ? "PASS" : "FAIL"}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {!opsData?.logs?.length && (
                    <tr>
                      <td colSpan={6} className="py-4 text-center text-slate-500">
                        {loading ? "Memuat log..." : "Belum ada data log."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </section>
          </div>
        ) : (
          <>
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
                    <option value="general">general (Gemini)</option>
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
          </>
        )}

        {error && (
          <div className="bg-red-950/60 border border-red-800/80 text-red-200 rounded-xl p-4 text-sm">
            Error: {error}
          </div>
        )}

        {mode !== "ops" && mode !== "quant" && result && (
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