"use client";

import { useState } from "react";

type Mode = "gateway" | "orchestrator";

interface GatewayResult {
  response: string;
  provider: string;
  model: string;
  cached: boolean;
  latency_ms: number;
  fast_path?: boolean;
}

interface OrchestratorResult {
  selected_division: string;
  agent_skill: string;
  result: string;
  quality_gate_passed: boolean;
  latency_ms: number;
}

export default function NuralyfStudio() {
  const [mode, setMode] = useState<Mode>("orchestrator");
  const [input, setInput] = useState("");
  const [taskType, setTaskType] = useState<"fast" | "general" | "reasoning">("fast");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gatewayRes, setGatewayRes] = useState<GatewayResult | null>(null);
  const [orchRes, setOrchRes] = useState<OrchestratorResult | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;

    setLoading(true);
    setError(null);
    setGatewayRes(null);
    setOrchRes(null);

    try {
      if (mode === "gateway") {
        const res = await fetch("/api/gateway/route", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: input, task_type: taskType, use_cache: true }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || "Gateway error");
        setGatewayRes(data);
      } else {
        const res = await fetch("/api/orchestrator/run", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ task: input }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || "Orchestrator error");
        setOrchRes(data);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-6 md:p-10">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Header */}
        <header className="flex flex-col md:flex-row md:items-center md:justify-between border-b border-slate-800 pb-5 gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Nuralyf Studio
            </h1>
            <p className="text-sm text-slate-400">
              05 | Unified Multi-Agent Workspace · Serverless AI Ecosystem
            </p>
          </div>
          <div className="flex bg-slate-900 p-1 rounded-lg border border-slate-800 w-fit">
            <button
              type="button"
              onClick={() => setMode("orchestrator")}
              className={`px-4 py-1.5 text-sm rounded-md transition ${
                mode === "orchestrator"
                  ? "bg-blue-600 text-white font-medium"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              03 | Orchestrator
            </button>
            <button
              type="button"
              onClick={() => setMode("gateway")}
              className={`px-4 py-1.5 text-sm rounded-md transition ${
                mode === "gateway"
                  ? "bg-blue-600 text-white font-medium"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              01 | Gateway
            </button>
          </div>
        </header>

        {/* Form Input */}
        <form onSubmit={handleSubmit} className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <label className="text-sm font-medium text-slate-300">
              {mode === "orchestrator"
                ? "Masukkan Tugas (Supervisor akan memilih divisi otomatis)"
                : "Masukkan Prompt ke Gateway Router"}
            </label>
            {mode === "gateway" && (
              <select
                value={taskType}
                onChange={(e) => setTaskType(e.target.value as "fast" | "general" | "reasoning")}
                className="bg-slate-950 border border-slate-700 text-xs text-slate-200 rounded-md px-2.5 py-1.5"
              >
                <option value="fast">fast (Groq)</option>
                <option value="general">general (Gemini)</option>
                <option value="reasoning">reasoning (Gemini)</option>
              </select>
            )}
          </div>

          <textarea
            rows={4}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              mode === "orchestrator"
                ? "Contoh: Buatkan unit test Pytest untuk fungsi pembagian angka..."
                : "Contoh: Jelaskan apa itu RAG dalam 2 kalimat..."
            }
            className="w-full bg-slate-950 border border-slate-800 rounded-lg p-3 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
          />

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="px-5 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition"
            >
              {loading ? "Memproses..." : mode === "orchestrator" ? "Jalankan Workflow" : "Kirim ke Gateway"}
            </button>
          </div>
        </form>

        {/* Error */}
        {error && (
          <div className="bg-red-950/60 border border-red-800 text-red-200 rounded-xl p-4 text-sm">
            <b>Error:</b> {error}
          </div>
        )}

        {/* Result: Gateway */}
        {gatewayRes && (
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-full bg-slate-800 text-slate-200">
                Provider: <b>{gatewayRes.provider}</b>
              </span>
              <span className="px-2.5 py-1 rounded-full bg-slate-800 text-slate-200">
                Model: <b>{gatewayRes.model}</b>
              </span>
              <span
                className={`px-2.5 py-1 rounded-full ${
                  gatewayRes.cached ? "bg-emerald-900/60 text-emerald-300" : "bg-blue-900/60 text-blue-300"
                }`}
              >
                {gatewayRes.cached ? "Cache Hit (Upstash)" : gatewayRes.fast_path ? "Fast-Path" : "Fresh LLM"}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-slate-800 text-slate-300">
                {gatewayRes.latency_ms} ms
              </span>
            </div>
            <div className="text-sm text-slate-200 whitespace-pre-wrap leading-relaxed border-t border-slate-800 pt-3">
              {gatewayRes.response}
            </div>
          </div>
        )}

        {/* Result: Orchestrator */}
        {orchRes && (
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-full bg-indigo-900/60 text-indigo-300">
                Divisi: <b>{orchRes.selected_division}</b>
              </span>
              <span className="px-2.5 py-1 rounded-full bg-slate-800 text-slate-200">
                Skill: <b>{orchRes.agent_skill}</b>
              </span>
              <span
                className={`px-2.5 py-1 rounded-full ${
                  orchRes.quality_gate_passed
                    ? "bg-emerald-900/60 text-emerald-300"
                    : "bg-red-900/60 text-red-300"
                }`}
              >
                Quality Gate: {orchRes.quality_gate_passed ? "PASSED" : "FAILED"}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-slate-800 text-slate-300">
                {orchRes.latency_ms} ms
              </span>
            </div>
            <div className="text-sm text-slate-200 whitespace-pre-wrap leading-relaxed border-t border-slate-800 pt-3">
              {orchRes.result}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}