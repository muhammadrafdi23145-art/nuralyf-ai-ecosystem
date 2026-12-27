"use client";

import { useState, useEffect, useRef } from "react";

type Mode = "orchestrator" | "gateway" | "rag" | "sql" | "eda" | "web" | "ops" | "quant";

interface AttachedFile {
  name: string;
  size: number;
  type: string;
  previewText?: string;
}

interface HistoryItem {
  id: string;
  title: string;
  mode: Mode;
  input: string;
  result: any;
  timestamp: string;
  pinned?: boolean;
  unread?: boolean;
}

const HISTORY_KEY = "nuralyf_chat_history_v1";

export default function NuralyfStudio() {
  const [mode, setMode] = useState<Mode>("orchestrator");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [toolsSubmenuOpen, setToolsSubmenuOpen] = useState(false);

  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);

  // State aksi menu titik tiga (⋮) histori
  const [openHistoryMenuId, setOpenHistoryMenuId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const historyMenuRef = useRef<HTMLDivElement>(null);

  const [input, setInput] = useState("");
  const [attachedFile, setAttachedFile] = useState<AttachedFile | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const quantFileRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const [docTitle, setDocTitle] = useState("");
  const [docContent, setDocContent] = useState("");
  const [showRagIngest, setShowRagIngest] = useState(false);
  const [csvData, setCsvData] = useState(
    "produk,penjualan,harga\nA,120,50000\nB,85,75000\nC,200,30000\nD,60,120000"
  );
  const [showEdaCsv, setShowEdaCsv] = useState(false);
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

  // State Quant Engine
  const [quantCsv, setQuantCsv] = useState(
    "date,ALPHA,BETA,GAMMA\n2026-01-01,100,50,200\n2026-01-02,102,49,202\n2026-01-03,101,51,198\n2026-01-04,105,52,204\n2026-01-05,103,50,207\n2026-01-06,107,53,205\n2026-01-07,104,51,210\n2026-01-08,108,52,212\n2026-01-09,106,54,209\n2026-01-10,111,55,215"
  );
  const [quantHeadlines, setQuantHeadlines] = useState(
    "Emiten teknologi mencatat lonjakan laba kuartal IV di atas ekspektasi pasar.\nTekanan inflasi global menahan sentimen sektor manufaktur bulan ini.\nDiversifikasi energi terbarukan dinilai memperkuat arus kas jangka panjang."
  );
  const [quantResult, setQuantResult] = useState<any>(null);
  const [sentimentResult, setSentimentResult] = useState<any>(null);

  function showToast(msg: string) {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 2200);
  }

  // Muat histori dari localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem(HISTORY_KEY);
      if (saved) setHistory(JSON.parse(saved));
    } catch {}
  }, []);

  function saveHistory(items: HistoryItem[]) {
    setHistory(items);
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(items));
    } catch {}
  }

  function handleNewChat() {
    setMode("orchestrator");
    setInput("");
    setAttachedFile(null);
    setResult(null);
    setError(null);
    setActiveHistoryId(null);
    setShowRagIngest(false);
    setShowEdaCsv(false);
    setOpenHistoryMenuId(null);
  }

  function handleOpenHistory(item: HistoryItem) {
    if (renamingId === item.id) return;
    setMode(item.mode);
    setInput(item.input);
    setResult(item.result);
    setError(null);
    setActiveHistoryId(item.id);
    setMenuOpen(false);
    setToolsSubmenuOpen(false);
    setOpenHistoryMenuId(null);
    if (item.unread) {
      saveHistory(history.map((h) => (h.id === item.id ? { ...h, unread: false } : h)));
    }
  }

  function handleDeleteHistory(id: string) {
    const updated = history.filter((h) => h.id !== id);
    saveHistory(updated);
    if (activeHistoryId === id) {
      setActiveHistoryId(null);
      setResult(null);
    }
    setOpenHistoryMenuId(null);
    showToast("Percakapan dihapus");
  }

  function handleTogglePin(id: string) {
    const updated = history.map((h) => (h.id === id ? { ...h, pinned: !h.pinned } : h));
    saveHistory(updated);
    setOpenHistoryMenuId(null);
  }

  function handleToggleUnread(id: string) {
    const updated = history.map((h) => (h.id === id ? { ...h, unread: !h.unread } : h));
    saveHistory(updated);
    setOpenHistoryMenuId(null);
  }

  function handleStartRename(item: HistoryItem) {
    setRenamingId(item.id);
    setRenameText(item.title);
    setOpenHistoryMenuId(null);
  }

  function handleConfirmRename(id: string) {
    const trimmed = renameText.trim();
    if (trimmed) {
      saveHistory(history.map((h) => (h.id === id ? { ...h, title: trimmed } : h)));
    }
    setRenamingId(null);
  }

  async function handleShareHistory(item: HistoryItem) {
    const answerText =
      item.result?.result ||
      item.result?.response ||
      item.result?.answer ||
      item.result?.summary ||
      item.result?.analysis ||
      "";
    const payload = `${item.title}\n\nPertanyaan:\n${item.input}\n\nJawaban:\n${answerText}`;
    try {
      await navigator.clipboard.writeText(payload);
      showToast("Percakapan disalin ke clipboard");
    } catch {
      showToast("Gagal menyalin percakapan");
    }
    setOpenHistoryMenuId(null);
  }

  function handleSendToRag(item: HistoryItem) {
    const answerText =
      item.result?.result ||
      item.result?.response ||
      item.result?.answer ||
      item.result?.summary ||
      item.result?.analysis ||
      "";
    setMode("rag");
    setDocTitle(item.title);
    setDocContent(`Pertanyaan: ${item.input}\n\nJawaban: ${answerText}`);
    setShowRagIngest(true);
    setOpenHistoryMenuId(null);
    showToast("Dimuat ke form Tambah Dokumen RAG");
  }

  // Tutup dropdown saat klik di luar
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
        setToolsSubmenuOpen(false);
      }
      if (historyMenuRef.current && !historyMenuRef.current.contains(e.target as Node)) {
        setOpenHistoryMenuId(null);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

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

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>, target: "chat" | "quant") {
    const file = e.target.files?.[0];
    if (!file) return;

    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    const isTextLike = ["csv", "txt", "md", "json", "log"].includes(ext);

    let textContent = "";
    if (isTextLike) {
      textContent = await file.text();
    }

    if (target === "quant") {
      if (isTextLike && textContent.trim()) {
        setQuantCsv(textContent.trim());
        setError(null);
      } else {
        setError(`File ${file.name} dipilih. Untuk kalkulasi risiko langsung di Quant Engine, gunakan format .csv.`);
      }
      e.target.value = "";
      return;
    }

    setAttachedFile({
      name: file.name,
      size: file.size,
      type: ext.toUpperCase() || "FILE",
      previewText: isTextLike ? textContent : undefined,
    });

    if (mode === "eda" && ext === "csv" && textContent.trim()) {
      setCsvData(textContent.trim());
    }
    if (mode === "rag" && isTextLike && textContent.trim()) {
      setDocTitle(file.name.replace(/\.[^/.]+$/, ""));
      setDocContent(textContent.trim());
      setShowRagIngest(true);
    }
    setMenuOpen(false);
    setToolsSubmenuOpen(false);
    e.target.value = "";
  }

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

  async function handleRun(customInput?: string) {
    const rawQuery = (customInput ?? input).trim();
    if (!rawQuery && !attachedFile) return;

    const query = attachedFile?.previewText
      ? `${rawQuery || "Analisis file berikut:"}\n\n[File: ${attachedFile.name}]\n${attachedFile.previewText.slice(0, 6000)}`
      : attachedFile
      ? `${rawQuery || "Proses lampiran berikut:"}\n\n[Lampiran: ${attachedFile.name} (${attachedFile.type})]`
      : rawQuery;

    if (customInput) setInput(customInput);
    setLoading(true);
    setError(null);
    setResult(null);
    setMenuOpen(false);
    setToolsSubmenuOpen(false);

    try {
      let url = "/api/orchestrator/run";
      let body: any = { task: query };

      if (mode === "gateway") {
        url = "/api/gateway/route";
        body = { prompt: query, task_type: gatewayTier };
      } else if (mode === "rag") {
        url = "/api/orchestrator/rag/query";
        body = { question: query, top_k: 3 };
      } else if (mode === "sql") {
        url = "/api/orchestrator/sql/query";
        body = { question: query };
      } else if (mode === "eda") {
        url = "/api/orchestrator/eda/analyze";
        body = { data: csvData, question: rawQuery || "Analisis dataset CSV ini." };
      } else if (mode === "web") {
        url = "/api/orchestrator/web/search";
        body = { query: rawQuery || query };
      }

      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Terjadi kesalahan server");
      setResult(data);

      const titleSource = rawQuery || attachedFile?.name || "Percakapan baru";
      const newItem: HistoryItem = {
        id: `${Date.now()}`,
        title: titleSource.length > 36 ? titleSource.slice(0, 36) + "…" : titleSource,
        mode,
        input: rawQuery,
        result: data,
        timestamp: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
        pinned: false,
        unread: false,
      };
      setActiveHistoryId(newItem.id);
      saveHistory([newItem, ...history].slice(0, 30));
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

  const navItems: { id: Mode; label: string; desc: string; icon: string }[] = [
    { id: "orchestrator", label: "Orchestrator", desc: "Auto Multi-Agent", icon: "◈" },
    { id: "gateway", label: "Gateway", desc: "Smart LLM Router", icon: "⇄" },
    { id: "rag", label: "RAG Knowledge", desc: "Neon pgvector", icon: "▤" },
    { id: "sql", label: "SQL Analyst", desc: "Read-Only Query", icon: "⌘" },
    { id: "eda", label: "Python EDA", desc: "CSV Analytics", icon: "◫" },
    { id: "web", label: "Web Search", desc: "Live Grounding", icon: "◎" },
    { id: "ops", label: "Ops Engine", desc: "Logs & Judge", icon: "◬" },
    { id: "quant", label: "Quant Engine", desc: "VaR/CVaR & News", icon: "∿" },
  ];

  const modeMeta: Record<Mode, { heading: string; placeholder: string }> = {
    orchestrator: {
      heading: "Sebaiknya kita mulai dari mana?",
      placeholder: "Tulis tugas untuk Nuralyf...",
    },
    gateway: {
      heading: "Uji Router Gateway",
      placeholder: "Ketik prompt untuk Gateway Router...",
    },
    rag: {
      heading: "Tanya basis pengetahuan RAG",
      placeholder: "Tanyakan sesuatu berdasarkan dokumen di pgvector...",
    },
    sql: {
      heading: "Analisis data dengan SQL",
      placeholder: "Contoh: Tampilkan 5 log workflow terbaru beserta latensinya",
    },
    eda: {
      heading: "Eksplorasi data Python EDA",
      placeholder: "Contoh: Produk mana yang paling menguntungkan?",
    },
    web: {
      heading: "Cari informasi terkini di Web",
      placeholder: "Contoh: Apa perkembangan terbaru Next.js di tahun 2026?",
    },
    ops: { heading: "04 | Ops Engine", placeholder: "" },
    quant: { heading: "06 | Quant Engine", placeholder: "" },
  };

  function selectToolMode(newMode: Mode) {
    setMode(newMode);
    setResult(null);
    setError(null);
    setMenuOpen(false);
    setToolsSubmenuOpen(false);
  }

  // Urutkan: yang di-pin di atas
  const sortedHistory = [...history].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));

  return (
    <div className="min-h-screen flex bg-[#05080f] text-slate-100 relative overflow-x-hidden">
      {/* Toast notifikasi ringan */}
      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2 rounded-full bg-[#141c2c] border border-cyan-400/30 text-xs text-cyan-200 shadow-xl">
          {toastMsg}
        </div>
      )}

      {/* Input file tersembunyi (Universal) */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.csv,.doc,.docx,.xls,.xlsx,.txt,.md,.json"
        className="hidden"
        onChange={(e) => handleFileUpload(e, "chat")}
      />
      <input
        ref={quantFileRef}
        type="file"
        accept=".csv,.txt,.xlsx,.xls"
        className="hidden"
        onChange={(e) => handleFileUpload(e, "quant")}
      />

      {/* Ambient Glow menyatu dengan Logo Nuralyf */}
      <div
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          background:
            "radial-gradient(circle at 52% 45%, rgba(14, 116, 144, 0.26) 0%, rgba(15, 23, 42, 0.16) 35%, rgba(5, 8, 15, 0) 70%)",
        }}
      />

      {/* Sidebar Kiri Collapsible: Percakapan Baru + Histori dengan Menu Titik Tiga (⋮) */}
      <aside
        className={`fixed left-0 top-0 bottom-0 z-30 flex flex-col justify-between py-3 bg-[#080d17]/92 backdrop-blur-xl border-r border-white/[0.07] transition-all duration-300 ease-in-out ${
          sidebarOpen ? "w-64 px-3" : "w-16 items-center px-2"
        }`}
      >
        <div className="flex flex-col gap-3 w-full min-h-0 flex-1">
          {/* Header Sidebar */}
          <div className={`flex items-center ${sidebarOpen ? "justify-between px-1" : "justify-center"} h-10 shrink-0`}>
            <button
              onClick={handleNewChat}
              className="flex items-center gap-2.5 overflow-hidden"
              title="Nuralyf Studio"
            >
              <img
                src="/logo.png"
                alt="Nuralyf Logo"
                className="w-8 h-8 rounded-lg object-cover border border-cyan-400/25 shrink-0"
              />
              {sidebarOpen && (
                <span className="text-sm font-semibold tracking-tight bg-gradient-to-r from-sky-300 via-cyan-300 to-teal-300 bg-clip-text text-transparent whitespace-nowrap">
                  Nuralyf Studio
                </span>
              )}
            </button>

            {sidebarOpen && (
              <button
                onClick={() => setSidebarOpen(false)}
                title="Tutup Sidebar"
                className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 transition text-xs"
              >
                ⟨
              </button>
            )}
          </div>

          {!sidebarOpen && (
            <button
              onClick={() => setSidebarOpen(true)}
              title="Buka Sidebar"
              className="mx-auto w-9 h-9 rounded-full flex items-center justify-center text-slate-400 hover:text-cyan-300 hover:bg-white/10 transition text-xs shrink-0"
            >
              ⟩
            </button>
          )}

          {/* Tombol Percakapan Baru */}
          <button
            onClick={handleNewChat}
            title="Percakapan baru"
            className={`flex items-center gap-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-slate-100 transition shrink-0 ${
              sidebarOpen ? "w-full px-3 py-2.5 text-xs font-medium" : "w-10 h-10 mx-auto justify-center text-base"
            }`}
          >
            <span className="text-cyan-300">✎</span>
            {sidebarOpen && <span>Percakapan baru</span>}
          </button>

          {/* Daftar Histori */}
          {sidebarOpen && (
            <div ref={historyMenuRef} className="flex flex-col min-h-0 flex-1 pt-2">
              <div className="flex items-center justify-between px-2 pb-2">
                <span className="text-[11px] font-medium text-slate-400">Semua</span>
                {history.length > 0 && (
                  <button
                    onClick={() => {
                      saveHistory([]);
                      setActiveHistoryId(null);
                      setOpenHistoryMenuId(null);
                    }}
                    className="text-[10px] text-slate-500 hover:text-rose-300 transition"
                    title="Hapus semua histori"
                  >
                    Bersihkan
                  </button>
                )}
              </div>

              <div className="flex-1 overflow-y-auto space-y-1 pr-0.5">
                {sortedHistory.length === 0 ? (
                  <p className="px-2 py-4 text-[11px] text-slate-500 text-center">
                    Belum ada percakapan.
                  </p>
                ) : (
                  sortedHistory.map((item) => {
                    const active = activeHistoryId === item.id;
                    const menuIsOpen = openHistoryMenuId === item.id;
                    return (
                      <div key={item.id} className="relative">
                        <div
                          onClick={() => handleOpenHistory(item)}
                          className={`group flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-xl cursor-pointer transition ${
                            active || menuIsOpen
                              ? "bg-sky-500/15 border border-cyan-400/25 text-white"
                              : "hover:bg-white/[0.07] border border-transparent text-slate-300"
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            {renamingId === item.id ? (
                              <input
                                autoFocus
                                value={renameText}
                                onChange={(e) => setRenameText(e.target.value)}
                                onClick={(e) => e.stopPropagation()}
                                onBlur={() => handleConfirmRename(item.id)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") handleConfirmRename(item.id);
                                  if (e.key === "Escape") setRenamingId(null);
                                }}
                                className="w-full bg-[#060a12] border border-cyan-400/50 rounded px-1.5 py-0.5 text-xs text-white focus:outline-none"
                              />
                            ) : (
                              <>
                                <div className="flex items-center gap-1.5">
                                  {item.unread && (
                                    <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 shrink-0" />
                                  )}
                                  {item.pinned && (
                                    <span className="text-[10px] text-cyan-300 shrink-0" title="Disematkan">
                                      📌
                                    </span>
                                  )}
                                  <p className="text-xs truncate">{item.title}</p>
                                </div>
                                <p className="text-[10px] text-slate-500 capitalize">
                                  {item.mode} · {item.timestamp}
                                </p>
                              </>
                            )}
                          </div>

                          {/* Tombol Titik Tiga (⋮) */}
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenHistoryMenuId(menuIsOpen ? null : item.id);
                            }}
                            title="Aksi lainnya"
                            className={`w-6 h-6 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 transition shrink-0 ${
                              menuIsOpen ? "opacity-100 bg-white/10 text-white" : "opacity-0 group-hover:opacity-100"
                            }`}
                          >
                            ⋮
                          </button>
                        </div>

                        {/* Popover Menu Aksi Titik Tiga (⋮) */}
                        {menuIsOpen && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="absolute right-1 top-full mt-1 z-50 w-52 bg-[#161c28]/98 backdrop-blur-xl border border-white/10 rounded-2xl p-1.5 shadow-2xl shadow-black/70 text-xs text-slate-200"
                          >
                            <button
                              onClick={() => handleShareHistory(item)}
                              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-white/10 transition text-left"
                            >
                              <span className="text-sm text-slate-300">🔗</span>
                              <span>Salin / Bagikan</span>
                            </button>

                            <button
                              onClick={() => handleTogglePin(item.id)}
                              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-white/10 transition text-left"
                            >
                              <span className="text-sm text-slate-300">📌</span>
                              <span>{item.pinned ? "Lepas sematan" : "Sematkan"}</span>
                            </button>

                            <button
                              onClick={() => handleStartRename(item)}
                              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-white/10 transition text-left"
                            >
                              <span className="text-sm text-slate-300">✎</span>
                              <span>Ganti nama</span>
                            </button>

                            <button
                              onClick={() => handleToggleUnread(item.id)}
                              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-white/10 transition text-left"
                            >
                              <span className="text-sm text-slate-300">●</span>
                              <span>{item.unread ? "Tandai sudah dibaca" : "Tandai belum dibaca"}</span>
                            </button>

                            <button
                              onClick={() => handleSendToRag(item)}
                              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-white/10 transition text-left"
                            >
                              <span className="text-sm text-slate-300">▤</span>
                              <span>Simpan ke RAG</span>
                            </button>

                            <div className="my-1 border-t border-white/10" />

                            <button
                              onClick={() => handleDeleteHistory(item.id)}
                              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-rose-500/15 text-rose-300 transition text-left"
                            >
                              <span className="text-sm">🗑</span>
                              <span>Hapus</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer Sidebar */}
        <div className={`flex items-center gap-2.5 pt-3 border-t border-white/[0.06] w-full shrink-0 ${sidebarOpen ? "px-1" : "justify-center"}`}>
          <img
            src="/logo.png"
            alt="Nuralyf"
            className="w-7 h-7 rounded-full object-cover border border-white/15 shrink-0"
          />
          {sidebarOpen && (
            <div className="overflow-hidden">
              <p className="text-xs font-medium text-slate-200 truncate">Nuralyf V3.0</p>
              <p className="text-[10px] text-cyan-400 truncate">● Serverless Live</p>
            </div>
          )}
        </div>
      </aside>

      {/* Top Bar Kanan Tipis */}
      <div className="fixed top-4 right-5 z-20 flex items-center gap-2">
        <span className="px-3 py-1.5 rounded-full bg-[#0d1422]/85 border border-white/10 text-[11px] text-slate-300 backdrop-blur-md">
          Nuralyf Studio · {navItems.find((n) => n.id === mode)?.label}
        </span>
      </div>

      {/* Konten Utama */}
      <main
        className={`relative z-10 flex-1 min-h-screen flex flex-col transition-all duration-300 ease-in-out ${
          sidebarOpen ? "pl-64" : "pl-16"
        }`}
      >
        {mode === "ops" ? (
          <div className="w-full max-w-5xl mx-auto px-6 py-16 space-y-6">
            <h1 className="text-2xl font-semibold tracking-tight text-white">04 | Ops Engine</h1>

            <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-[#0b111e]/85 backdrop-blur border border-white/[0.08] rounded-2xl p-5">
                <p className="text-xs text-slate-400">Total Eksekusi</p>
                <p className="text-2xl font-semibold text-white mt-1">
                  {opsData?.summary?.total_runs ?? "—"}
                </p>
              </div>
              <div className="bg-[#0b111e]/85 backdrop-blur border border-white/[0.08] rounded-2xl p-5">
                <p className="text-xs text-slate-400">Rata-rata Latensi</p>
                <p className="text-2xl font-semibold text-cyan-300 mt-1">
                  {opsData?.summary?.avg_latency_ms
                    ? `${opsData.summary.avg_latency_ms} ms`
                    : "—"}
                </p>
              </div>
              <div className="bg-[#0b111e]/85 backdrop-blur border border-white/[0.08] rounded-2xl p-5">
                <p className="text-xs text-slate-400">Quality Gate Lulus</p>
                <p className="text-2xl font-semibold text-teal-300 mt-1">
                  {opsData?.summary?.passed_count ?? "—"} / {opsData?.summary?.total_runs ?? "—"}
                </p>
              </div>
            </section>

            <section className="bg-[#0b111e]/85 backdrop-blur border border-white/[0.08] rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-medium text-slate-200">
                  LLM-as-a-Judge (Auto Scoring 0–10)
                </h2>
                <button
                  onClick={fetchOpsLogs}
                  disabled={loading}
                  className="px-3.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs text-slate-200 transition"
                >
                  Refresh Logs
                </button>
              </div>
              <input
                value={evalInput}
                onChange={(e) => setEvalInput(e.target.value)}
                placeholder="Pertanyaan / Input awal..."
                className="w-full rounded-xl bg-[#060a12] border border-white/[0.08] px-4 py-2.5 text-sm focus:outline-none focus:border-cyan-400/60"
              />
              <textarea
                value={evalOutput}
                onChange={(e) => setEvalOutput(e.target.value)}
                rows={3}
                placeholder="Tempel jawaban AI yang ingin dievaluasi..."
                className="w-full rounded-xl bg-[#060a12] border border-white/[0.08] p-4 text-sm focus:outline-none focus:border-cyan-400/60"
              />
              <div className="flex justify-end">
                <button
                  onClick={handleEvaluate}
                  disabled={loading || !evalInput.trim() || !evalOutput.trim()}
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-sky-500 to-teal-400 hover:opacity-90 disabled:opacity-40 text-xs font-semibold text-slate-950 transition"
                >
                  {loading ? "Menilai..." : "Evaluasi Jawaban"}
                </button>
              </div>
              {evalResult && (
                <div className="bg-[#060a12] border border-white/[0.08] rounded-xl p-4 space-y-2 text-sm">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="px-2.5 py-1 rounded-full bg-cyan-500/20 text-cyan-300">
                      Skor: {evalResult.score} / 10
                    </span>
                    <span
                      className={`px-2.5 py-1 rounded-full ${
                        evalResult.verdict === "PASS"
                          ? "bg-teal-500/20 text-teal-300"
                          : "bg-amber-500/20 text-amber-300"
                      }`}
                    >
                      {evalResult.verdict}
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-white/10 text-slate-300">
                      {evalResult.latency_ms} ms
                    </span>
                  </div>
                  <p className="text-slate-200">{evalResult.reasoning}</p>
                </div>
              )}
            </section>

            <section className="bg-[#0b111e]/85 backdrop-blur border border-white/[0.08] rounded-2xl p-5 space-y-3 overflow-x-auto">
              <h2 className="text-sm font-medium text-slate-200">
                Riwayat Telemetri Terbaru (workflow_logs)
              </h2>
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.08] text-slate-400">
                    <th className="py-2 pr-3">ID</th>
                    <th className="py-2 pr-3">Modul</th>
                    <th className="py-2 pr-3">Input</th>
                    <th className="py-2 pr-3">Divisi</th>
                    <th className="py-2 pr-3">Latensi</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {opsData?.logs?.map((log) => (
                    <tr key={log.id} className="text-slate-200">
                      <td className="py-2.5 pr-3 text-slate-400">#{log.id}</td>
                      <td className="py-2.5 pr-3 whitespace-nowrap">{log.module}</td>
                      <td className="py-2.5 pr-3 max-w-xs truncate">{log.input_text}</td>
                      <td className="py-2.5 pr-3 whitespace-nowrap text-slate-400">{log.division}</td>
                      <td className="py-2.5 pr-3 whitespace-nowrap font-mono text-cyan-300">
                        {log.latency_ms} ms
                      </td>
                      <td className="py-2.5 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] ${
                            log.quality_passed
                              ? "bg-teal-500/20 text-teal-300"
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
        ) : mode === "quant" ? (
          <div className="w-full max-w-5xl mx-auto px-6 py-16 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <h1 className="text-2xl font-semibold tracking-tight text-white">06 | Quant Engine</h1>
              <button
                onClick={() => quantFileRef.current?.click()}
                className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-xs text-slate-200 transition self-start"
              >
                ↑ Upload File CSV / Excel
              </button>
            </div>

            <section className="bg-[#0b111e]/85 backdrop-blur border border-white/[0.08] rounded-2xl p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <h2 className="text-sm font-medium text-slate-200">
                    Live Portfolio Risk Analyzer (VaR / CVaR 95%)
                  </h2>
                  <p className="text-xs text-slate-400">
                    Upload CSV atau tempel data harga/return harian bebas (header di baris pertama).
                  </p>
                </div>
                <button
                  onClick={handleQuantAnalyze}
                  disabled={loading || !quantCsv.trim()}
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-sky-500 to-teal-400 hover:opacity-90 disabled:opacity-40 text-xs font-semibold text-slate-950 transition shrink-0"
                >
                  {loading ? "Menghitung..." : "Analisis Risiko"}
                </button>
              </div>
              <textarea
                value={quantCsv}
                onChange={(e) => setQuantCsv(e.target.value)}
                rows={6}
                className="w-full rounded-xl bg-[#060a12] border border-white/[0.08] p-4 font-mono text-xs focus:outline-none focus:border-cyan-400/60"
              />

              {quantResult && (
                <div className="space-y-4 pt-2">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-white/[0.08] text-slate-400">
                          <th className="py-2 pr-3">Strategi</th>
                          <th className="py-2 pr-3">Ann. Return</th>
                          <th className="py-2 pr-3">Volatility</th>
                          <th className="py-2 pr-3">Sharpe</th>
                          <th className="py-2 pr-3">Max DD</th>
                          <th className="py-2 pr-3">VaR 95%</th>
                          <th className="py-2">CVaR 95%</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.05]">
                        {Object.entries(quantResult.strategies).map(([key, s]: any) => (
                          <tr key={key} className="text-slate-200">
                            <td className="py-2.5 pr-3 font-medium capitalize">
                              {key.replace("_", " ")}
                            </td>
                            <td className="py-2.5 pr-3 font-mono">{s.metrics.annualized_return_pct}%</td>
                            <td className="py-2.5 pr-3 font-mono">{s.metrics.annualized_volatility_pct}%</td>
                            <td className="py-2.5 pr-3 font-mono text-cyan-300">{s.metrics.sharpe_ratio}</td>
                            <td className="py-2.5 pr-3 font-mono text-amber-300">{s.metrics.max_drawdown_pct}%</td>
                            <td className="py-2.5 pr-3 font-mono">{s.metrics.var_95_pct}%</td>
                            <td className="py-2.5 font-mono text-rose-300">{s.metrics.cvar_95_pct}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {quantResult.commentary && (
                    <div className="bg-[#060a12] border border-white/[0.08] rounded-xl p-4 text-sm text-slate-200 leading-relaxed">
                      {quantResult.commentary}
                    </div>
                  )}
                </div>
              )}
            </section>

            <section className="bg-[#0b111e]/85 backdrop-blur border border-white/[0.08] rounded-2xl p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <h2 className="text-sm font-medium text-slate-200">
                  Financial Sentiment Extractor (-1.0 s/d 1.0)
                </h2>
                <button
                  onClick={handleQuantSentiment}
                  disabled={loading || !quantHeadlines.trim()}
                  className="px-5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-xs font-semibold text-slate-950 transition shrink-0"
                >
                  {loading ? "Menganalisis..." : "Ekstrak Sentimen"}
                </button>
              </div>
              <textarea
                value={quantHeadlines}
                onChange={(e) => setQuantHeadlines(e.target.value)}
                rows={3}
                placeholder="Tempel 1 atau beberapa headline berita keuangan..."
                className="w-full rounded-xl bg-[#060a12] border border-white/[0.08] p-4 text-xs focus:outline-none focus:border-cyan-400/60"
              />
              {sentimentResult && (
                <div className="bg-[#060a12] border border-white/[0.08] rounded-xl p-4 space-y-2 text-sm">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="px-2.5 py-1 rounded-full bg-cyan-500/20 text-cyan-300">
                      Skor Gabungan: {sentimentResult.overall_score}
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-teal-500/20 text-teal-300">
                      {sentimentResult.label}
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-white/10 text-slate-300">
                      {sentimentResult.latency_ms} ms
                    </span>
                  </div>
                  <p className="text-slate-200">{sentimentResult.summary}</p>
                </div>
              )}
            </section>
          </div>
        ) : (
          /* --- TAMPILAN UTAMA --- */
          <div className="flex-1 flex flex-col items-center justify-center px-6 py-16">
            <div className="w-full max-w-2xl space-y-6">
              <div className="flex flex-col items-center gap-3 text-center">
                <img
                  src="/logo.png"
                  alt="Nuralyf Logo"
                  className="w-14 h-14 rounded-2xl object-cover border border-cyan-400/30 shadow-lg shadow-cyan-500/15"
                />
                <h1 className="text-3xl md:text-4xl font-normal tracking-tight text-white/95">
                  {modeMeta[mode].heading}
                </h1>
              </div>

              {mode === "rag" && showRagIngest && (
                <div className="bg-[#0d1422]/90 backdrop-blur border border-white/10 rounded-3xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-300">
                      Tambah Dokumen ke Knowledge Base (pgvector)
                    </span>
                    <button
                      onClick={() => setShowRagIngest(false)}
                      className="text-xs text-slate-400 hover:text-white"
                    >
                      Tutup
                    </button>
                  </div>
                  <input
                    value={docTitle}
                    onChange={(e) => setDocTitle(e.target.value)}
                    placeholder="Judul dokumen..."
                    className="w-full rounded-xl bg-[#070b14] border border-white/10 px-3 py-2 text-xs focus:outline-none focus:border-cyan-400/60"
                  />
                  <textarea
                    value={docContent}
                    onChange={(e) => setDocContent(e.target.value)}
                    rows={3}
                    placeholder="Isi teks dokumen..."
                    className="w-full rounded-xl bg-[#070b14] border border-white/10 p-3 text-xs focus:outline-none focus:border-cyan-400/60"
                  />
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-teal-300">{ingestMsg}</span>
                    <button
                      onClick={handleIngest}
                      disabled={loading || !docTitle.trim() || !docContent.trim()}
                      className="px-4 py-1.5 rounded-full bg-gradient-to-r from-sky-500 to-teal-400 hover:opacity-90 disabled:opacity-40 text-xs font-semibold text-slate-950 transition"
                    >
                      Simpan ke pgvector
                    </button>
                  </div>
                </div>
              )}

              {mode === "eda" && showEdaCsv && (
                <div className="bg-[#0d1422]/90 backdrop-blur border border-white/10 rounded-3xl p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-300">
                      Data CSV (Python EDA)
                    </span>
                    <button
                      onClick={() => setShowEdaCsv(false)}
                      className="text-xs text-slate-400 hover:text-white"
                    >
                      Tutup
                    </button>
                  </div>
                  <textarea
                    value={csvData}
                    onChange={(e) => setCsvData(e.target.value)}
                    rows={5}
                    className="w-full rounded-xl bg-[#070b14] border border-white/10 p-3 font-mono text-xs focus:outline-none focus:border-cyan-400/60"
                  />
                </div>
              )}

              {attachedFile && (
                <div className="flex items-center justify-between gap-2 px-4 py-2 rounded-2xl bg-sky-500/10 border border-sky-400/25 text-xs">
                  <div className="flex items-center gap-2 truncate">
                    <span className="px-1.5 py-0.5 rounded bg-sky-500/25 text-sky-200 text-[10px] font-semibold">
                      {attachedFile.type}
                    </span>
                    <span className="text-slate-200 truncate">{attachedFile.name}</span>
                    <span className="text-slate-400 text-[10px]">
                      {(attachedFile.size / 1024).toFixed(1)} KB
                    </span>
                  </div>
                  <button
                    onClick={() => setAttachedFile(null)}
                    className="text-slate-400 hover:text-white text-xs px-1"
                    title="Hapus lampiran"
                  >
                    ✕
                  </button>
                </div>
              )}

              {/* Kotak Prompt Pil + Popover Menu [+] */}
              <div ref={menuRef} className="relative">
                <div className="flex items-center gap-2 bg-[#111827]/95 border border-white/12 rounded-full px-3 py-2 shadow-2xl shadow-black/50 backdrop-blur-md focus-within:border-cyan-400/50 transition">
                  <button
                    onClick={() => {
                      setMenuOpen((v) => !v);
                      setToolsSubmenuOpen(false);
                    }}
                    title="Tambah & Alat lainnya"
                    className={`w-9 h-9 rounded-full flex items-center justify-center transition shrink-0 text-lg leading-none ${
                      menuOpen
                        ? "bg-white/15 text-white"
                        : "text-slate-300 hover:bg-white/10 hover:text-cyan-300"
                    }`}
                  >
                    {menuOpen ? "✕" : "+"}
                  </button>

                  <input
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        handleRun();
                      }
                    }}
                    placeholder={modeMeta[mode].placeholder}
                    className="flex-1 min-w-0 bg-transparent text-sm text-white placeholder:text-slate-400 focus:outline-none px-1"
                  />

                  <select
                    value={gatewayTier}
                    onChange={(e) => setGatewayTier(e.target.value)}
                    title="Pilih model"
                    className="bg-transparent hover:bg-white/[0.06] rounded-full px-2.5 py-1.5 text-xs text-slate-300 hover:text-white focus:outline-none cursor-pointer shrink-0"
                  >
                    <option value="fast" className="bg-[#111827]">Fast (Groq)</option>
                    <option value="general" className="bg-[#111827]">Gemini</option>
                  </select>

                  <button
                    onClick={() => handleRun()}
                    disabled={loading || (!input.trim() && !attachedFile)}
                    title="Kirim"
                    className="w-9 h-9 rounded-full bg-gradient-to-r from-sky-500 to-teal-400 hover:opacity-90 disabled:opacity-30 flex items-center justify-center text-slate-950 font-bold text-sm transition shrink-0"
                  >
                    {loading ? "…" : "↑"}
                  </button>
                </div>

                {menuOpen && (
                  <div className="absolute left-0 top-full mt-2 z-40 flex items-start gap-2">
                    <div className="w-60 bg-[#141a26]/98 backdrop-blur-xl border border-white/10 rounded-2xl p-1.5 shadow-2xl shadow-black/60 text-xs text-slate-200">
                      <button
                        onClick={() => fileInputRef.current?.click()}
                        className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/10 transition text-left"
                      >
                        <span className="text-sm text-cyan-300">📎</span>
                        <span>Upload file</span>
                      </button>

                      <button
                        onClick={() => {
                          setMode("rag");
                          setShowRagIngest(true);
                          setMenuOpen(false);
                        }}
                        className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/10 transition text-left"
                      >
                        <span className="text-sm text-sky-300">▤</span>
                        <span>Tambah Dokumen RAG</span>
                      </button>

                      <button
                        onClick={() => {
                          setMode("eda");
                          setShowEdaCsv(true);
                          setMenuOpen(false);
                        }}
                        className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/10 transition text-left"
                      >
                        <span className="text-sm text-teal-300">◫</span>
                        <span>Edit Data CSV</span>
                      </button>

                      <div className="my-1.5 border-t border-white/10" />

                      <button
                        onClick={() => selectToolMode("web")}
                        className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/10 transition text-left"
                      >
                        <span className="text-sm text-slate-300">◎</span>
                        <span>Telusuri Web</span>
                      </button>

                      <button
                        onMouseEnter={() => setToolsSubmenuOpen(true)}
                        onClick={() => setToolsSubmenuOpen((v) => !v)}
                        className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl transition text-left ${
                          toolsSubmenuOpen ? "bg-white/10 text-white" : "hover:bg-white/10"
                        }`}
                      >
                        <span className="flex items-center gap-3">
                          <span className="text-sm text-slate-300">•••</span>
                          <span>Alat lainnya</span>
                        </span>
                        <span className="text-slate-400">›</span>
                      </button>
                    </div>

                    {toolsSubmenuOpen && (
                      <div className="w-56 bg-[#141a26]/98 backdrop-blur-xl border border-white/10 rounded-2xl p-1.5 shadow-2xl shadow-black/60 text-xs text-slate-200 mt-28">
                        {navItems.map((item) => (
                          <button
                            key={item.id}
                            onClick={() => selectToolMode(item.id)}
                            className={`w-full flex items-center justify-between px-3 py-2 rounded-xl transition text-left ${
                              mode === item.id
                                ? "bg-sky-500/20 text-cyan-200"
                                : "hover:bg-white/10 text-slate-200"
                            }`}
                          >
                            <span className="flex items-center gap-2.5">
                              <span>{item.icon}</span>
                              <span>{item.label}</span>
                            </span>
                            {mode === item.id && <span className="text-cyan-300 text-[10px]">●</span>}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {error && (
                <div className="bg-red-950/60 border border-red-800/70 text-red-200 rounded-2xl p-4 text-xs">
                  Error: {error}
                </div>
              )}

              {result && (
                <section className="bg-[#0b111e]/90 backdrop-blur border border-white/[0.08] rounded-3xl p-6 space-y-4">
                  <div className="flex flex-wrap gap-2 text-[11px]">
                    {result.selected_division && (
                      <span className="px-2.5 py-1 rounded-full bg-sky-500/15 text-sky-300 border border-sky-400/25">
                        Divisi: {result.selected_division}
                      </span>
                    )}
                    {result.agent_skill && (
                      <span className="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/25">
                        Skill: {result.agent_skill}
                      </span>
                    )}
                    {result.quality_gate_passed !== undefined && (
                      <span className="px-2.5 py-1 rounded-full bg-teal-500/15 text-teal-300 border border-teal-400/25">
                        Quality Gate: {result.quality_gate_passed ? "PASSED" : "FAILED"}
                      </span>
                    )}
                    {result.provider && (
                      <span className="px-2.5 py-1 rounded-full bg-white/[0.08] text-slate-300">
                        {result.provider}
                      </span>
                    )}
                    {result.latency_ms !== undefined && (
                      <span className="px-2.5 py-1 rounded-full bg-white/[0.08] text-slate-300">
                        {result.latency_ms} ms
                      </span>
                    )}
                  </div>

                  {mode === "sql" && result.sql && (
                    <pre className="bg-[#060a12] border border-white/[0.08] rounded-xl p-3 text-xs text-cyan-300 overflow-x-auto">
                      {result.sql}
                    </pre>
                  )}

                  {mode === "eda" && result.stats && (
                    <pre className="bg-[#060a12] border border-white/[0.08] rounded-xl p-3 text-xs text-teal-300 overflow-x-auto">
                      {JSON.stringify(result.stats, null, 2)}
                    </pre>
                  )}

                  <div className="whitespace-pre-wrap text-sm text-slate-200 leading-relaxed">
                    {result.result || result.response || result.answer || result.summary || result.analysis}
                  </div>

                  {mode === "rag" && result.sources?.length > 0 && (
                    <div className="border-t border-white/[0.08] pt-3 space-y-2">
                      <p className="text-xs font-medium text-slate-400">Sumber Dokumen:</p>
                      {result.sources.map((s: any) => (
                        <div key={s.id} className="text-xs bg-[#060a12] border border-white/[0.08] rounded-xl p-2.5">
                          <span className="font-medium text-slate-200">{s.title}</span>{" "}
                          <span className="text-slate-500">(similarity: {Number(s.similarity).toFixed(2)})</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {mode === "web" && result.sources?.length > 0 && (
                    <div className="border-t border-white/[0.08] pt-3 space-y-1.5">
                      <p className="text-xs font-medium text-slate-400">Sumber Web:</p>
                      {result.sources.map((s: any, idx: number) => (
                        <a
                          key={idx}
                          href={s.uri}
                          target="_blank"
                          rel="noreferrer"
                          className="block text-xs text-cyan-400 hover:underline truncate"
                        >
                          {s.title || s.uri}
                        </a>
                      ))}
                    </div>
                  )}
                </section>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}