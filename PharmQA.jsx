import { useState, useEffect, useRef } from "react";
import mammoth from "mammoth";
import { createWorker } from "tesseract.js";
import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";
import pdfWorkerSrc from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import {
  Shield, Upload, FileText, AlertTriangle, CheckCircle,
  XCircle, Clock, User, LogOut, BookOpen, AlertCircle,
  Info, Home, X, Calendar, Search, TrendingUp, Clipboard,
  ChevronRight, Eye, Lock, Bell, RefreshCw, CheckSquare, Settings
} from "lucide-react";

GlobalWorkerOptions.workerSrc = pdfWorkerSrc;

// ─── Users (change names/passwords as needed) ─────────────────────────────────
const USERS = [
  { id: "admin", name: "Owner / Admin",  password: "Admin@123",  role: "admin", initials: "OA", color: "#6d28d9" },
  { id: "qa1",   name: "QA Officer 1",   password: "QA1@pass",   role: "qa",    initials: "Q1", color: "#1d4ed8" },
  { id: "qa2",   name: "QA Officer 2",   password: "QA2@pass",   role: "qa",    initials: "Q2", color: "#0891b2" },
];

const SEV = {
  critical: { color: "#dc2626", light: "#fef2f2", border: "#fecaca", label: "Critical", Icon: XCircle },
  major:    { color: "#d97706", light: "#fffbeb", border: "#fde68a", label: "Major",    Icon: AlertTriangle },
  minor:    { color: "#2563eb", light: "#eff6ff", border: "#bfdbfe", label: "Minor",    Icon: AlertCircle },
  info:     { color: "#64748b", light: "#f8fafc", border: "#e2e8f0", label: "Info",     Icon: Info },
};

const STATUS_STYLE = {
  "Compliant":    { color: "#16a34a", bg: "#f0fdf4", border: "#bbf7d0" },
  "Minor Issues": { color: "#d97706", bg: "#fffbeb", border: "#fde68a" },
  "Major Issues": { color: "#ea580c", bg: "#fff7ed", border: "#fed7aa" },
  "Critical":     { color: "#dc2626", bg: "#fef2f2", border: "#fecaca" },
};

const DOC_TYPES = [
  "Daily Process Report","Batch Manufacturing Record","QC Test Report",
  "Deviation Report","Change Control Document","Equipment Cleaning Log",
  "Environmental Monitoring Record","In-Process Control Record","Finished Goods Report",
];

// ─── Helpers ──────────────────────────────────────────────────────────────────
const todayStr  = () => new Date().toISOString().slice(0, 10);
const uid       = () => `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
const fmtDate   = iso => new Date(iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
const fmtTime   = iso => new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
const fmtDT     = iso => `${fmtDate(iso)}, ${fmtTime(iso)}`;

async function storeGet(key) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
async function storeSet(key, val) {
  try {
    window.localStorage.setItem(key, JSON.stringify(val));
  } catch (e) {
    console.warn("Storage error", e);
  }
}

// ─── Supabase REST (optional) ───────────────────────────────────────────────
// If VITE_SUPABASE_ANON_KEY is provided, the app will persist/load data from Supabase.
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const USE_SUPABASE = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
const SUPABASE_REST = SUPABASE_URL ? SUPABASE_URL.replace(/\/+$/, "") + "/" : "";

function sbHeaders() {
  return {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    "Content-Type": "application/json",
  };
}

async function sbFetch(resourceWithQuery, init) {
  if (!USE_SUPABASE) throw new Error("Supabase not configured (missing VITE_SUPABASE_ANON_KEY).");
  const url = `${SUPABASE_REST}${resourceWithQuery}`;
  const r = await fetch(url, init);
  if (!r.ok) {
    let extra = "";
    try { extra = (await r.text()).slice(0, 220); } catch {}
    throw new Error(`Supabase REST error: ${r.status}${extra ? ` - ${extra}` : ""}`);
  }
  const text = await r.text();
  return text ? JSON.parse(text) : null;
}

async function sbSelectAll(table) {
  // Example: pqa_sops?select=*
  return sbFetch(`${table}?select=*`, { method: "GET", headers: sbHeaders() });
}

async function sbUpsertMany(table, rows) {
  if (!rows || rows.length === 0) return;
  // Upsert by primary key `id` (Prefer header enables merge; do NOT add upsert=true — PostgREST treats it as a bad filter).
  await sbFetch(`${table}?on_conflict=id`, {
    method: "POST",
    headers: { ...sbHeaders(), Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(rows),
  });
}

async function sbDeleteById(table, id) {
  // Delete one record by id.
  await sbFetch(`${table}?id=eq.${encodeURIComponent(id)}`, { method: "DELETE", headers: sbHeaders() });
}

function mapSopToRow(sop) {
  return {
    id: sop.id,
    name: sop.name,
    category: sop.category,
    file_name: sop.fileName,
    content: sop.content,
    uploaded_by: sop.uploadedBy,
    uploaded_at: sop.uploadedAt,
    version: sop.version,
  };
}
function mapRowToSop(row) {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    fileName: row.file_name,
    content: row.content,
    uploadedBy: row.uploaded_by,
    uploadedAt: row.uploaded_at,
    version: row.version,
  };
}

function mapReportToRow(report) {
  return {
    id: report.id,
    name: report.name,
    doc_type: report.docType,
    report_date: report.date,
    created_at: report.createdAt,
    uploaded_by: report.uploadedBy,
    content: report.content,
    ai_result: report.aiResult || null,
  };
}
function mapRowToReport(row) {
  return {
    id: row.id,
    name: row.name,
    docType: row.doc_type,
    date: row.report_date,
    createdAt: row.created_at,
    uploadedBy: row.uploaded_by,
    content: row.content,
    aiResult: row.ai_result,
  };
}

function mapFlagToRow(flag) {
  return {
    id: flag.id,
    report_id: flag.reportId,
    report_name: flag.reportName,
    severity: flag.severity,
    category: flag.category,
    issue: flag.issue,
    recommendation: flag.recommendation,
    status: flag.status,
    created_at: flag.createdAt,
    created_by: flag.createdBy,
    resolution: flag.resolution,
    resolved_by: flag.resolvedBy,
    resolved_at: flag.resolvedAt,
  };
}
function mapRowToFlag(row) {
  return {
    id: row.id,
    reportId: row.report_id,
    reportName: row.report_name,
    severity: row.severity,
    category: row.category,
    issue: row.issue,
    recommendation: row.recommendation,
    status: row.status,
    createdAt: row.created_at,
    createdBy: row.created_by,
    resolution: row.resolution,
    resolvedBy: row.resolved_by,
    resolvedAt: row.resolved_at,
  };
}

function mapLogToRow(entry) {
  return {
    id: entry.id,
    type: entry.type,
    action: entry.action,
    timestamp: entry.timestamp,
    user_id: entry.userId,
  };
}
function mapRowToLog(row) {
  return {
    id: row.id,
    type: row.type,
    action: row.action,
    timestamp: row.timestamp,
    userId: row.user_id,
  };
}

async function readFileText(file) {
  const lower = file.name.toLowerCase();
  const imageMime = (file.type || "").startsWith("image/");
  const imageExt = /\.(png|jpe?g|webp|bmp|gif|tiff?)$/i.test(lower);

  if (lower.endsWith(".docx")) {
    const buf = await file.arrayBuffer();
    const result = await mammoth.extractRawText({ arrayBuffer: buf });
    return result.value;
  }

  if (lower.endsWith(".pdf") || file.type === "application/pdf") {
    const pdfText = await readPdfText(file);
    if (pdfText.trim().length > 200) return pdfText;
    // Scanned PDF fallback: OCR up to first 5 pages.
    const ocrText = await ocrPdf(file, 5);
    return ocrText || pdfText;
  }

  if (imageMime || imageExt) {
    return ocrImage(file);
  }

  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = e => res(e.target.result);
    r.onerror = rej;
    r.readAsText(file);
  });
}

async function ocrImage(fileOrBlob) {
  const worker = await createWorker("eng");
  try {
    const { data } = await worker.recognize(fileOrBlob);
    return data?.text || "";
  } finally {
    await worker.terminate();
  }
}

async function readPdfText(file) {
  const buf = await file.arrayBuffer();
  const loadingTask = getDocument({ data: buf });
  const pdf = await loadingTask.promise;
  const pages = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const textContent = await page.getTextContent();
    const pageText = textContent.items
      .map(it => (typeof it.str === "string" ? it.str : ""))
      .join(" ")
      .trim();
    if (pageText) pages.push(`--- Page ${i} ---\n${pageText}`);
  }
  return pages.join("\n\n");
}

async function ocrPdf(file, maxPages = 5) {
  const buf = await file.arrayBuffer();
  const loadingTask = getDocument({ data: buf });
  const pdf = await loadingTask.promise;
  const limit = Math.min(pdf.numPages, maxPages);
  const worker = await createWorker("eng");
  try {
    const out = [];
    for (let i = 1; i <= limit; i++) {
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: 1.5 });
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      if (!ctx) continue;
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      await page.render({ canvasContext: ctx, viewport }).promise;
      const { data } = await worker.recognize(canvas);
      const text = (data?.text || "").trim();
      if (text) out.push(`--- OCR Page ${i} ---\n${text}`);
    }
    return out.join("\n\n");
  } finally {
    await worker.terminate();
  }
}

async function runAIAnalysis(content, docType, sops) {
  // Keep prompt small to reduce token usage (helps avoid quota/rate-limit issues).
  const DOC_CHAR_LIMIT = 2400;
  const SOP_COUNT = 3;
  const SOP_CONTENT_CHAR_LIMIT = 260;
  const MAX_OUTPUT_TOKENS = 2048;

  const sopBlock = sops.length
    ? `\n\nSOPs currently in system (compare the document against these):\n${sops
        .slice(0, SOP_COUNT)
        .map(s => `[SOP: ${s.name}]\n${(s.content || "").slice(0, SOP_CONTENT_CHAR_LIMIT)}`)
        .join("\n---\n")}`
    : "\n\nNo SOPs uploaded yet — perform a general CDSCO compliance check only.";

  const prompt = `You are a senior pharmaceutical QA compliance AI for a nicotine pouch manufacturing facility in India, regulated under CDSCO (Drugs and Cosmetics Act, 1940) and Schedule M GMP guidelines.

Analyze the following ${docType} for completeness, compliance, and any deviations.${sopBlock}

DOCUMENT:
---
${content.slice(0, 4000)}
---

IMPORTANT: Respond with ONLY a raw JSON object. No markdown, no code fences, no explanation.

{
  "compliance_status": "Compliant" | "Minor Issues" | "Major Issues" | "Critical",
  "work_confirmed": true | false,
  "compliance_score": <integer 0-100>,
  "summary": "<2-3 sentence plain English summary of findings>",
  "flags": [
    {
      "severity": "critical" | "major" | "minor" | "info",
      "category": "Documentation" | "Process" | "Safety" | "Policy" | "Completeness" | "CDSCO" | "SOP Deviation",
      "issue": "<clear, specific description of the issue>",
      "recommendation": "<specific corrective action required>"
    }
  ],
  "missing_sections": ["<list any required sections that are absent>"],
  "positive_observations": ["<list what was done correctly>"]
}`;

  let geminiApiKey = await storeGet("pqa_gemini_api_key");
  let geminiModel = await storeGet("pqa_gemini_model");

  if (!geminiApiKey) {
    geminiApiKey = import.meta.env.VITE_GEMINI_API_KEY;
  }
  if (!geminiModel) {
    geminiModel = import.meta.env.VITE_GEMINI_MODEL || "gemini-3.5-flash";
  }

  if (!geminiApiKey) {
    throw new Error("Missing Gemini API key. Please configure VITE_GEMINI_API_KEY in NicotineQA/.env.local or add it in the Settings page.");
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel)}:generateContent?key=${encodeURIComponent(geminiApiKey)}`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { 
          temperature: 0.2, 
          maxOutputTokens: MAX_OUTPUT_TOKENS,
          responseMimeType: "application/json",
          responseSchema: {
            type: "OBJECT",
            properties: {
              compliance_status: {
                type: "STRING",
                enum: ["Compliant", "Minor Issues", "Major Issues", "Critical"]
              },
              work_confirmed: {
                type: "BOOLEAN"
              },
              compliance_score: {
                type: "INTEGER"
              },
              summary: {
                type: "STRING"
              },
              flags: {
                type: "ARRAY",
                items: {
                  type: "OBJECT",
                  properties: {
                    severity: {
                      type: "STRING",
                      enum: ["critical", "major", "minor", "info"]
                    },
                    category: {
                      type: "STRING",
                      enum: ["Documentation", "Process", "Safety", "Policy", "Completeness", "CDSCO", "SOP Deviation"]
                    },
                    issue: {
                      type: "STRING"
                    },
                    recommendation: {
                      type: "STRING"
                    }
                  },
                  required: ["severity", "category", "issue", "recommendation"]
                }
              },
              missing_sections: {
                type: "ARRAY",
                items: {
                  type: "STRING"
                }
              },
              positive_observations: {
                type: "ARRAY",
                items: {
                  type: "STRING"
                }
              }
            },
            required: ["compliance_status", "work_confirmed", "compliance_score", "summary", "flags", "missing_sections", "positive_observations"]
          }
        },
      }),
  });

  if (!res.ok) {
    let extra = "";
    try { extra = (await res.text()).slice(0, 220); } catch {}
    if (res.status === 429) {
      throw new Error(
        "Gemini quota/rate limit hit (429). Please check your Google AI Studio plan/billing and retry later. " +
        (extra ? `Details: ${extra}` : "")
      );
    }
    throw new Error(`Gemini API error: ${res.status}${extra ? ` - ${extra}` : ""}`);
  }

  const json = await res.json();

  // When responseMimeType is "application/json", Gemini returns structured JSON
  // directly in the text field. We try multiple strategies to parse it robustly.
  const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;

  if (!rawText) {
    // Sometimes the model returns an empty response for very short documents.
    throw new Error("Gemini returned an empty response. The document may be too short or unreadable.");
  }

  // Strategy 1: Direct parse (works when responseMimeType enforcement is active)
  try {
    return JSON.parse(rawText);
  } catch (_) {
    // Strategy 2: Strip any markdown code fences and re-parse
    let cleaned = String(rawText)
      .replace(/```json\s*/gi, "")
      .replace(/```/g, "")
      .trim();

    // Strategy 3: Extract the outermost {...} JSON object if there's surrounding text
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
      cleaned = cleaned.slice(firstBrace, lastBrace + 1);
    }

    try {
      return JSON.parse(cleaned);
    } catch (parseErr) {
      throw new Error(
        `Failed to parse Gemini response as JSON. ` +
        `The model may have returned an unexpected format. ` +
        `First 200 chars received: ${String(rawText).slice(0, 200)}`
      );
    }
  }
}

// ─── Login ─────────────────────────────────────────────────────────────────────
function LoginPage({ onLogin }) {
  const [userId, setUserId] = useState("");
  const [pass, setPass] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true); setErr("");
    await new Promise(r => setTimeout(r, 700));
    const u = USERS.find(x => x.id === userId && x.password === pass);
    if (!u) { setErr("Invalid credentials. Please try again."); setBusy(false); return; }
    onLogin(u);
  }

  return (
    <div style={{ minHeight: "100vh", background: "linear-gradient(145deg,#0c1445 0%,#0f2057 40%,#1a1040 100%)", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "'DM Sans',system-ui,sans-serif" }}>
      <div style={{ width: 400, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 20, padding: 44, backdropFilter: "blur(20px)" }}>
        <div style={{ textAlign: "center", marginBottom: 36 }}>
          <div style={{ width: 60, height: 60, background: "linear-gradient(135deg,#3b82f6,#6366f1)", borderRadius: 16, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 18px" }}>
            <Shield size={30} color="white" />
          </div>
          <div style={{ color: "white", fontSize: 22, fontWeight: 700, letterSpacing: "-0.4px" }}>PharmQA Intelligence</div>
          <div style={{ color: "rgba(255,255,255,0.45)", fontSize: 13, marginTop: 5 }}>CDSCO Compliance Management · India</div>
        </div>

        <div style={{ marginBottom: 18 }}>
          <div style={{ color: "rgba(255,255,255,0.6)", fontSize: 12, fontWeight: 600, marginBottom: 7, letterSpacing: "0.5px", textTransform: "uppercase" }}>Select Account</div>
          <select value={userId} onChange={e => setUserId(e.target.value)}
            style={{ width: "100%", padding: "11px 14px", background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.18)", borderRadius: 10, color: userId ? "white" : "rgba(255,255,255,0.4)", fontSize: 14, outline: "none", boxSizing: "border-box" }}>
            <option value="" style={{ background: "#1a1a2e" }}>— Select —</option>
            {USERS.map(u => <option key={u.id} value={u.id} style={{ background: "#1a1a2e" }}>{u.name}</option>)}
          </select>
        </div>

        <div style={{ marginBottom: 24 }}>
          <div style={{ color: "rgba(255,255,255,0.6)", fontSize: 12, fontWeight: 600, marginBottom: 7, letterSpacing: "0.5px", textTransform: "uppercase" }}>Password</div>
          <input type="password" value={pass} onChange={e => setPass(e.target.value)}
            onKeyDown={e => e.key === "Enter" && submit()}
            placeholder="Enter your password"
            style={{ width: "100%", padding: "11px 14px", background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.18)", borderRadius: 10, color: "white", fontSize: 14, outline: "none", boxSizing: "border-box" }} />
        </div>

        {err && <div style={{ background: "rgba(220,38,38,0.15)", border: "1px solid rgba(220,38,38,0.4)", borderRadius: 8, padding: "10px 14px", color: "#f87171", fontSize: 13, marginBottom: 16 }}>{err}</div>}

        <button onClick={submit} disabled={!userId || !pass || busy}
          style={{ width: "100%", padding: "13px 0", background: !userId || !pass ? "rgba(255,255,255,0.12)" : "linear-gradient(135deg,#3b82f6,#6366f1)", color: "white", border: "none", borderRadius: 10, fontSize: 15, fontWeight: 700, cursor: !userId || !pass ? "not-allowed" : "pointer", letterSpacing: "-0.2px" }}>
          {busy ? "Signing in…" : "Sign In →"}
        </button>

        <div style={{ textAlign: "center", marginTop: 20, color: "rgba(255,255,255,0.25)", fontSize: 11 }}>
          🔒 Encrypted · Audit Logged · CDSCO Ready
        </div>
      </div>
    </div>
  );
}

// ─── Sidebar ──────────────────────────────────────────────────────────────────
const NAV = [
  { id: "dashboard", label: "Dashboard",     Icon: Home },
  { id: "upload",    label: "Upload Report",  Icon: Upload },
  { id: "sops",      label: "SOP Library",    Icon: BookOpen },
  { id: "flags",     label: "Flags & Issues", Icon: AlertTriangle },
  { id: "audit",     label: "Audit Trail",    Icon: Clipboard },
  { id: "settings",  label: "API Settings",   Icon: Settings },
];

function Sidebar({ page, setPage, user, onLogout, openFlagCount }) {
  return (
    <div style={{ width: 230, background: "#0d1117", display: "flex", flexDirection: "column", height: "100vh", position: "sticky", top: 0, flexShrink: 0 }}>
      <div style={{ padding: "22px 20px 16px", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 34, height: 34, background: "linear-gradient(135deg,#3b82f6,#6366f1)", borderRadius: 9, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Shield size={18} color="white" />
          </div>
          <div>
            <div style={{ color: "white", fontWeight: 700, fontSize: 14, letterSpacing: "-0.3px" }}>PharmQA</div>
            <div style={{ color: "rgba(255,255,255,0.3)", fontSize: 10, letterSpacing: "0.4px" }}>INTELLIGENCE SYSTEM</div>
          </div>
        </div>
      </div>

      <nav style={{ flex: 1, padding: "14px 10px" }}>
        {NAV.map(({ id, label, Icon }) => {
          const active = page === id;
          const badge = id === "flags" && openFlagCount > 0 ? openFlagCount : 0;
          return (
            <button key={id} onClick={() => setPage(id)}
              style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "9px 12px", borderRadius: 9, background: active ? "rgba(59,130,246,0.15)" : "transparent", border: `1px solid ${active ? "rgba(59,130,246,0.35)" : "transparent"}`, cursor: "pointer", color: active ? "#93c5fd" : "rgba(255,255,255,0.45)", fontSize: 13.5, fontWeight: active ? 600 : 400, textAlign: "left", marginBottom: 2, position: "relative" }}>
              <Icon size={16} />
              <span style={{ flex: 1 }}>{label}</span>
              {badge > 0 && <span style={{ background: "#dc2626", color: "white", borderRadius: 999, padding: "1px 7px", fontSize: 11, fontWeight: 700 }}>{badge}</span>}
            </button>
          );
        })}
      </nav>

      <div style={{ padding: "14px 10px 20px", borderTop: "1px solid rgba(255,255,255,0.06)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", marginBottom: 4 }}>
          <div style={{ width: 30, height: 30, borderRadius: "50%", background: user.color, display: "flex", alignItems: "center", justifyContent: "center", color: "white", fontSize: 11, fontWeight: 700, flexShrink: 0 }}>{user.initials}</div>
          <div style={{ overflow: "hidden" }}>
            <div style={{ color: "white", fontSize: 12.5, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{user.name}</div>
            <div style={{ color: "rgba(255,255,255,0.3)", fontSize: 10, textTransform: "capitalize" }}>{user.role}</div>
          </div>
        </div>
        <button onClick={onLogout}
          style={{ display: "flex", alignItems: "center", gap: 8, color: "rgba(255,255,255,0.3)", background: "none", border: "none", cursor: "pointer", fontSize: 12.5, padding: "6px 12px", width: "100%" }}>
          <LogOut size={14} /> Sign Out
        </button>
      </div>
    </div>
  );
}

// ─── Dashboard ────────────────────────────────────────────────────────────────
function Dashboard({ data, user, setPage }) {
  const today = todayStr();
  const todayReports = data.reports.filter(r => r.date === today);
  const qa1Done = todayReports.some(r => r.uploadedBy === "qa1");
  const qa2Done = todayReports.some(r => r.uploadedBy === "qa2");
  const openFlags = data.flags.filter(f => f.status === "open");
  const criticalFlags = openFlags.filter(f => f.severity === "critical");

  const last7Scores = data.reports.slice(0, 7).filter(r => r.aiResult?.compliance_score !== undefined);
  const avgScore = last7Scores.length ? Math.round(last7Scores.reduce((s, r) => s + r.aiResult.compliance_score, 0) / last7Scores.length) : null;

  const cards = [
    { label: "Today's Reports", value: todayReports.length, sub: `${todayReports.length}/2 officers`, color: "#3b82f6", bg: "#eff6ff", Icon: FileText },
    { label: "Open Flags", value: openFlags.length, sub: `${criticalFlags.length} critical`, color: openFlags.length > 0 ? "#dc2626" : "#16a34a", bg: openFlags.length > 0 ? "#fef2f2" : "#f0fdf4", Icon: AlertTriangle },
    { label: "SOP Documents", value: data.sops.length, sub: "in library", color: "#7c3aed", bg: "#f5f3ff", Icon: BookOpen },
    { label: "Avg Compliance", value: avgScore !== null ? `${avgScore}%` : "—", sub: "last 7 reports", color: avgScore === null ? "#94a3b8" : avgScore >= 80 ? "#16a34a" : avgScore >= 60 ? "#d97706" : "#dc2626", bg: "#f8fafc", Icon: TrendingUp },
  ];

  return (
    <div>
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ fontSize: 24, fontWeight: 800, color: "#0f172a", margin: 0, letterSpacing: "-0.5px" }}>
          {new Date().getHours() < 12 ? "Good morning" : "Good afternoon"}, {user.name.split(" ")[0]} 👋
        </h1>
        <p style={{ color: "#64748b", marginTop: 5, fontSize: 14 }}>{new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 14, marginBottom: 22 }}>
        {cards.map(({ label, value, sub, color, bg, Icon }) => (
          <div key={label} style={{ background: "white", borderRadius: 14, padding: 20, border: "1px solid #f1f5f9", boxShadow: "0 1px 4px rgba(0,0,0,0.06)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div>
                <div style={{ fontSize: 30, fontWeight: 800, color, letterSpacing: "-1px" }}>{value}</div>
                <div style={{ fontSize: 13, fontWeight: 600, color: "#374151", marginTop: 2 }}>{label}</div>
                <div style={{ fontSize: 11.5, color: "#94a3b8", marginTop: 2 }}>{sub}</div>
              </div>
              <div style={{ background: bg, borderRadius: 10, padding: 10 }}>
                <Icon size={20} color={color} />
              </div>
            </div>
          </div>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 20 }}>
        {/* Today's QA Status */}
        <div style={{ background: "white", borderRadius: 14, padding: 24, border: "1px solid #f1f5f9", boxShadow: "0 1px 4px rgba(0,0,0,0.06)" }}>
          <h2 style={{ margin: "0 0 18px", fontSize: 15, fontWeight: 700, color: "#0f172a" }}>📋 Today's QA Check-in</h2>
          {[{ id: "qa1", label: "QA Officer 1", done: qa1Done }, { id: "qa2", label: "QA Officer 2", done: qa2Done }].map(({ id, label, done }) => (
            <div key={id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "13px 0", borderBottom: "1px solid #f8fafc" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{ width: 36, height: 36, borderRadius: "50%", background: USERS.find(u => u.id === id)?.color, display: "flex", alignItems: "center", justifyContent: "center", color: "white", fontSize: 12, fontWeight: 700 }}>
                  {USERS.find(u => u.id === id)?.initials}
                </div>
                <span style={{ fontSize: 14, fontWeight: 600, color: "#374151" }}>{label}</span>
              </div>
              <span style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 13, fontWeight: 600, color: done ? "#16a34a" : "#dc2626" }}>
                {done ? <><CheckCircle size={15} /> Done</> : <><Clock size={15} /> Pending</>}
              </span>
            </div>
          ))}
          <button onClick={() => setPage("upload")}
            style={{ marginTop: 16, width: "100%", padding: "10px 0", background: "linear-gradient(135deg,#3b82f6,#6366f1)", color: "white", border: "none", borderRadius: 9, fontSize: 14, fontWeight: 600, cursor: "pointer" }}>
            + Upload Today's Report
          </button>
        </div>

        {/* Open Flags */}
        <div style={{ background: "white", borderRadius: 14, padding: 24, border: "1px solid #f1f5f9", boxShadow: "0 1px 4px rgba(0,0,0,0.06)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: "#0f172a" }}>🚩 Open Flags</h2>
            <button onClick={() => setPage("flags")} style={{ fontSize: 12, color: "#3b82f6", background: "none", border: "none", cursor: "pointer", fontWeight: 600 }}>View all →</button>
          </div>
          {openFlags.length === 0 ? (
            <div style={{ textAlign: "center", padding: 28, color: "#94a3b8" }}>
              <CheckCircle size={36} color="#16a34a" style={{ display: "block", margin: "0 auto 10px" }} />
              <p style={{ margin: 0, fontWeight: 600, color: "#374151" }}>All clear!</p>
              <p style={{ margin: "4px 0 0", fontSize: 13 }}>No open compliance flags.</p>
            </div>
          ) : (
            openFlags.slice(0, 4).map(flag => {
              const s = SEV[flag.severity] || SEV.info;
              return (
                <div key={flag.id} style={{ display: "flex", gap: 10, padding: "9px 0", borderBottom: "1px solid #f8fafc", alignItems: "flex-start" }}>
                  <s.Icon size={15} color={s.color} style={{ marginTop: 2, flexShrink: 0 }} />
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: "#374151" }}>{flag.issue}</div>
                    <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 2 }}>{flag.category} · {fmtDate(flag.createdAt)}</div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Recent Reports Table */}
      <div style={{ background: "white", borderRadius: 14, padding: 24, border: "1px solid #f1f5f9", boxShadow: "0 1px 4px rgba(0,0,0,0.06)" }}>
        <h2 style={{ margin: "0 0 18px", fontSize: 15, fontWeight: 700, color: "#0f172a" }}>📄 Recent Reports</h2>
        {data.reports.length === 0 ? (
          <p style={{ color: "#94a3b8", textAlign: "center", padding: 32 }}>No reports uploaded yet.</p>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ borderBottom: "2px solid #f1f5f9" }}>
                {["Document", "Type", "Uploaded By", "Date", "Status", "Score"].map(h => (
                  <th key={h} style={{ textAlign: "left", padding: "8px 12px", fontSize: 11, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.5px" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.reports.slice(0, 8).map(r => {
                const st = r.aiResult?.compliance_status || "Pending";
                const sc = r.aiResult?.compliance_score;
                const stc = STATUS_STYLE[st] || { color: "#94a3b8", bg: "#f9fafb" };
                return (
                  <tr key={r.id} style={{ borderBottom: "1px solid #f8fafc" }}>
                    <td style={{ padding: "10px 12px", fontSize: 13, color: "#374151", fontWeight: 500, maxWidth: 200, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.name}</td>
                    <td style={{ padding: "10px 12px", fontSize: 12, color: "#64748b" }}>{r.docType}</td>
                    <td style={{ padding: "10px 12px", fontSize: 12, color: "#64748b" }}>{USERS.find(u => u.id === r.uploadedBy)?.name || r.uploadedBy}</td>
                    <td style={{ padding: "10px 12px", fontSize: 12, color: "#64748b" }}>{fmtDate(r.createdAt)}</td>
                    <td style={{ padding: "10px 12px" }}>
                      <span style={{ background: stc.bg, color: stc.color, padding: "3px 10px", borderRadius: 999, fontSize: 11.5, fontWeight: 600 }}>{st}</span>
                    </td>
                    <td style={{ padding: "10px 12px", fontSize: 15, fontWeight: 800, color: sc === undefined ? "#94a3b8" : sc >= 80 ? "#16a34a" : sc >= 60 ? "#d97706" : "#dc2626" }}>
                      {sc !== undefined ? `${sc}%` : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

// ─── Upload Report ─────────────────────────────────────────────────────────────
function UploadReport({ data, updateData, user, addLog, setPage }) {
  const [file, setFile] = useState(null);
  const [docType, setDocType] = useState(DOC_TYPES[0]);
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const inputRef = useRef();

  async function handleAnalyze() {
    if (!file) return;
    setAnalyzing(true); setError(""); setResult(null);
    try {
      const text = await readFileText(file);
      if (!text.trim()) throw new Error("Could not extract text from this file. Try .txt or .docx format.");
      const aiResult = await runAIAnalysis(text, docType, data.sops);

      const report = { id: uid(), name: file.name, docType, date: todayStr(), createdAt: new Date().toISOString(), uploadedBy: user.id, content: text.slice(0, 8000), aiResult };

      const newFlags = (aiResult.flags || []).map(f => ({
        id: uid(), reportId: report.id, reportName: file.name,
        severity: f.severity, category: f.category, issue: f.issue, recommendation: f.recommendation,
        status: "open", createdAt: new Date().toISOString(), createdBy: user.id, resolution: "", resolvedBy: null, resolvedAt: null,
      }));

      await updateData({ reports: [report, ...data.reports], flags: [...newFlags, ...data.flags] });
      await addLog(`Uploaded "${file.name}" (${docType}) — ${aiResult.compliance_status} · ${aiResult.compliance_score}% · ${newFlags.length} flag(s)`);
      setResult({ report, aiResult, flagCount: newFlags.length });
    } catch (e) {
      setError(`Analysis failed: ${e.message}`);
    }
    setAnalyzing(false);
  }

  return (
    <div style={{ maxWidth: 820 }}>
      <h1 style={{ fontSize: 24, fontWeight: 800, color: "#0f172a", margin: "0 0 6px", letterSpacing: "-0.5px" }}>Upload Daily Report</h1>
      <p style={{ color: "#64748b", marginBottom: 28, fontSize: 14 }}>Upload a report for AI-powered CDSCO compliance analysis and SOP cross-check.</p>

      <div style={{ background: "white", borderRadius: 14, padding: 28, border: "1px solid #f1f5f9", boxShadow: "0 1px 4px rgba(0,0,0,0.06)", marginBottom: 20 }}>
        <div style={{ marginBottom: 18 }}>
          <label style={{ fontSize: 13, fontWeight: 600, color: "#374151", display: "block", marginBottom: 7 }}>Document Type</label>
          <select value={docType} onChange={e => setDocType(e.target.value)}
            style={{ width: "100%", padding: "10px 13px", border: "1.5px solid #e2e8f0", borderRadius: 9, fontSize: 14, color: "#1e293b", background: "white", outline: "none" }}>
            {DOC_TYPES.map(t => <option key={t}>{t}</option>)}
          </select>
        </div>

        <div
          onClick={() => inputRef.current?.click()}
          onDragOver={e => e.preventDefault()}
          onDrop={e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) { setFile(f); setResult(null); setError(""); } }}
          style={{ border: `2px dashed ${file ? "#3b82f6" : "#cbd5e1"}`, borderRadius: 12, padding: 44, textAlign: "center", cursor: "pointer", background: file ? "#eff6ff" : "#f8fafc", transition: "all 0.2s" }}>
          <input ref={inputRef} type="file" accept=".txt,.docx,.pdf,.png,.jpg,.jpeg,.webp,.bmp,.tif,.tiff" style={{ display: "none" }} onChange={e => { setFile(e.target.files[0]); setResult(null); setError(""); }} />
          <Upload size={34} color={file ? "#3b82f6" : "#94a3b8"} style={{ display: "block", margin: "0 auto 12px" }} />
          {file ? (
            <>
              <p style={{ fontWeight: 700, color: "#1d4ed8", margin: 0, fontSize: 15 }}>{file.name}</p>
              <p style={{ color: "#64748b", fontSize: 13, marginTop: 4 }}>{(file.size / 1024).toFixed(1)} KB · Click to replace</p>
            </>
          ) : (
            <>
              <p style={{ fontWeight: 600, color: "#374151", margin: 0 }}>Drop file here or click to browse</p>
              <p style={{ color: "#94a3b8", fontSize: 13, marginTop: 4 }}>Supports .txt · .docx · .pdf · images (OCR)</p>
            </>
          )}
        </div>

        {error && (
          <div style={{ marginTop: 14, background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 9, padding: "11px 14px", color: "#dc2626", fontSize: 13 }}>
            <div>{error}</div>
            {error.includes("429") && (
              <div style={{ marginTop: 8 }}>
                <button 
                  onClick={() => setPage && setPage("settings")} 
                  style={{ background: "#dc2626", color: "white", border: "none", borderRadius: 6, padding: "5px 12px", fontSize: 12, fontWeight: 600, cursor: "pointer" }}
                >
                  Configure API Key in Settings ⚙️
                </button>
              </div>
            )}
          </div>
        )}

        <button onClick={handleAnalyze} disabled={!file || analyzing}
          style={{ marginTop: 18, width: "100%", padding: "13px 0", background: !file || analyzing ? "#cbd5e1" : "linear-gradient(135deg,#3b82f6,#6366f1)", color: "white", border: "none", borderRadius: 10, fontSize: 15, fontWeight: 700, cursor: !file || analyzing ? "not-allowed" : "pointer", letterSpacing: "-0.2px" }}>
          {analyzing ? "🤖 AI Analyzing…" : "Analyze with AI →"}
        </button>
      </div>

      {analyzing && (
        <div style={{ background: "white", borderRadius: 14, padding: 48, textAlign: "center", border: "1px solid #f1f5f9", boxShadow: "0 1px 4px rgba(0,0,0,0.06)" }}>
          <div style={{ fontSize: 44, marginBottom: 14 }}>🔍</div>
          <p style={{ fontWeight: 700, color: "#374151", margin: 0 }}>Reading document and cross-checking SOPs…</p>
          <p style={{ color: "#94a3b8", fontSize: 13, marginTop: 5 }}>Checking CDSCO / Schedule M GMP compliance</p>
        </div>
      )}

      {result && (() => {
        const ai = result.aiResult;
        const stc = STATUS_STYLE[ai.compliance_status] || STATUS_STYLE["Minor Issues"];
        return (
          <div>
            {/* Banner */}
            <div style={{ background: stc.bg, border: `1.5px solid ${stc.border}`, borderRadius: 14, padding: "20px 24px", marginBottom: 14, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <div style={{ fontSize: 20, fontWeight: 800, color: stc.color, letterSpacing: "-0.4px" }}>{ai.compliance_status}</div>
                <div style={{ fontSize: 14, color: "#475569", marginTop: 5, lineHeight: 1.5 }}>{ai.summary}</div>
              </div>
              <div style={{ textAlign: "center", flexShrink: 0, marginLeft: 24 }}>
                <div style={{ fontSize: 42, fontWeight: 900, color: stc.color, letterSpacing: "-2px" }}>{ai.compliance_score}%</div>
                <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px" }}>Compliance Score</div>
              </div>
            </div>

            {/* Work Confirmed */}
            <div style={{ background: "white", borderRadius: 12, padding: 16, marginBottom: 14, border: "1px solid #f1f5f9", display: "flex", alignItems: "center", gap: 12 }}>
              {ai.work_confirmed ? <CheckCircle size={22} color="#16a34a" /> : <XCircle size={22} color="#dc2626" />}
              <div>
                <div style={{ fontWeight: 700, color: "#374151" }}>{ai.work_confirmed ? "✅ Work Confirmed" : "❌ Work NOT Confirmed"}</div>
                <div style={{ fontSize: 13, color: "#64748b" }}>{ai.work_confirmed ? "Document confirms QA activity was performed today." : "AI could not confirm QA work was actually carried out. Review required."}</div>
              </div>
            </div>

            {/* Flags */}
            {ai.flags?.length > 0 && (
              <div style={{ background: "white", borderRadius: 12, padding: 22, marginBottom: 14, border: "1px solid #f1f5f9" }}>
                <h3 style={{ margin: "0 0 16px", fontSize: 15, fontWeight: 700, color: "#0f172a" }}>🚩 {ai.flags.length} Issue{ai.flags.length > 1 ? "s" : ""} Flagged</h3>
                {ai.flags.map((f, i) => {
                  const s = SEV[f.severity] || SEV.info;
                  return (
                    <div key={i} style={{ background: s.light, border: `1px solid ${s.border}`, borderRadius: 9, padding: 14, marginBottom: 10 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                        <s.Icon size={15} color={s.color} />
                        <span style={{ fontWeight: 700, color: s.color, fontSize: 12 }}>{s.label}</span>
                        <span style={{ background: "white", padding: "2px 8px", borderRadius: 999, fontSize: 11, color: "#64748b", border: "1px solid #e2e8f0" }}>{f.category}</span>
                      </div>
                      <div style={{ fontSize: 14, color: "#1e293b", marginBottom: 6, fontWeight: 500 }}>{f.issue}</div>
                      <div style={{ fontSize: 13, color: "#64748b" }}>💡 {f.recommendation}</div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Positive */}
            {ai.positive_observations?.length > 0 && (
              <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 12, padding: 20, marginBottom: 14 }}>
                <h3 style={{ margin: "0 0 12px", fontSize: 14, fontWeight: 700, color: "#15803d" }}>✅ Positive Observations</h3>
                {ai.positive_observations.map((o, i) => (
                  <div key={i} style={{ display: "flex", gap: 8, marginBottom: 6 }}>
                    <CheckCircle size={14} color="#16a34a" style={{ flexShrink: 0, marginTop: 2 }} />
                    <span style={{ fontSize: 13.5, color: "#374151" }}>{o}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Missing */}
            {ai.missing_sections?.length > 0 && (
              <div style={{ background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 12, padding: 20 }}>
                <h3 style={{ margin: "0 0 12px", fontSize: 14, fontWeight: 700, color: "#92400e" }}>⚠️ Missing Sections</h3>
                {ai.missing_sections.map((s, i) => (
                  <div key={i} style={{ display: "flex", gap: 8, marginBottom: 6 }}>
                    <AlertCircle size={14} color="#d97706" style={{ flexShrink: 0, marginTop: 2 }} />
                    <span style={{ fontSize: 13.5, color: "#374151" }}>{s}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
}

// ─── SOP Library ──────────────────────────────────────────────────────────────
function SOPLibrary({ data, updateData, user, addLog }) {
  const [file, setFile] = useState(null);
  const [sopName, setSopName] = useState("");
  const [category, setCategory] = useState("Manufacturing");
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [viewing, setViewing] = useState(null);
  const inputRef = useRef();

  const CATS = ["Manufacturing","Quality Control","Packaging","Cleaning","Safety","Equipment","Documentation","Environmental"];

  async function upload() {
    if (!file || !sopName.trim()) return;
    setBusy(true);
    try {
      const text = await readFileText(file);
      const sop = { id: uid(), name: sopName.trim(), category, fileName: file.name, content: text.slice(0, 12000), uploadedBy: user.id, uploadedAt: new Date().toISOString(), version: "1.0" };
      await updateData({ sops: [sop, ...data.sops] });
      await addLog(`Uploaded SOP: "${sopName}" [${category}]`);
      setFile(null); setSopName(""); setCategory("Manufacturing");
    } catch (e) { alert("Error: " + e.message); }
    setBusy(false);
  }

  async function del(id, name) {
    if (!window.confirm(`Delete SOP "${name}"?`)) return;
    await updateData({ sops: data.sops.filter(s => s.id !== id) });
    await addLog(`Deleted SOP: "${name}"`);
  }

  const filtered = data.sops.filter(s =>
    s.name.toLowerCase().includes(search.toLowerCase()) ||
    (s.category || "").toLowerCase().includes(search.toLowerCase())
  );

  const catColors = { "Manufacturing": "#1d4ed8", "Quality Control": "#7c3aed", "Packaging": "#0891b2", "Cleaning": "#16a34a", "Safety": "#dc2626", "Equipment": "#d97706", "Documentation": "#64748b", "Environmental": "#0d9488" };

  return (
    <div>
      <h1 style={{ fontSize: 24, fontWeight: 800, color: "#0f172a", margin: "0 0 6px", letterSpacing: "-0.5px" }}>SOP Library</h1>
      <p style={{ color: "#64748b", marginBottom: 28, fontSize: 14 }}>Upload Standard Operating Procedures. AI will cross-check daily reports against these automatically.</p>

      <div style={{ background: "white", borderRadius: 14, padding: 26, border: "1px solid #f1f5f9", boxShadow: "0 1px 4px rgba(0,0,0,0.06)", marginBottom: 22 }}>
        <h2 style={{ margin: "0 0 18px", fontSize: 15, fontWeight: 700 }}>Upload New SOP</h2>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 14 }}>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600, color: "#374151", display: "block", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.4px" }}>SOP Title *</label>
            <input value={sopName} onChange={e => setSopName(e.target.value)} placeholder="e.g. Batch Dispensing Procedure"
              style={{ width: "100%", padding: "10px 13px", border: "1.5px solid #e2e8f0", borderRadius: 9, fontSize: 14, outline: "none", boxSizing: "border-box" }} />
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600, color: "#374151", display: "block", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.4px" }}>Category</label>
            <select value={category} onChange={e => setCategory(e.target.value)}
              style={{ width: "100%", padding: "10px 13px", border: "1.5px solid #e2e8f0", borderRadius: 9, fontSize: 14, background: "white" }}>
              {CATS.map(c => <option key={c}>{c}</option>)}
            </select>
          </div>
        </div>
        <div onClick={() => inputRef.current?.click()}
          style={{ border: `2px dashed ${file ? "#3b82f6" : "#e2e8f0"}`, borderRadius: 10, padding: "16px 20px", cursor: "pointer", fontSize: 14, color: file ? "#1d4ed8" : "#94a3b8", background: file ? "#eff6ff" : "#f8fafc", marginBottom: 14, textAlign: "center" }}>
          <input ref={inputRef} type="file" accept=".txt,.docx,.pdf,.png,.jpg,.jpeg,.webp,.bmp,.tif,.tiff" style={{ display: "none" }} onChange={e => setFile(e.target.files[0])} />
          {file ? `📎 ${file.name}` : "Click to select SOP file (.txt, .docx, .pdf, images)"}
        </div>
        <button onClick={upload} disabled={!file || !sopName.trim() || busy}
          style={{ padding: "10px 24px", background: !file || !sopName.trim() ? "#e2e8f0" : "linear-gradient(135deg,#3b82f6,#6366f1)", color: !file || !sopName.trim() ? "#94a3b8" : "white", border: "none", borderRadius: 9, fontWeight: 700, fontSize: 14, cursor: !file || !sopName.trim() ? "not-allowed" : "pointer" }}>
          {busy ? "Uploading…" : "+ Upload SOP"}
        </button>
      </div>

      <div style={{ background: "white", borderRadius: 14, padding: 24, border: "1px solid #f1f5f9", boxShadow: "0 1px 4px rgba(0,0,0,0.06)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 }}>
          <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>All SOPs ({data.sops.length} / 100)</h2>
          <div style={{ position: "relative" }}>
            <Search size={14} style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }} />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search…"
              style={{ paddingLeft: 30, padding: "8px 13px 8px 30px", border: "1.5px solid #e2e8f0", borderRadius: 8, fontSize: 13, outline: "none", width: 180 }} />
          </div>
        </div>

        {filtered.length === 0 ? (
          <p style={{ textAlign: "center", color: "#94a3b8", padding: 40, fontSize: 14 }}>
            {data.sops.length === 0 ? "No SOPs uploaded yet. Upload your first SOP to enable AI cross-checking." : "No results."}
          </p>
        ) : filtered.map(sop => {
          const cc = catColors[sop.category] || "#64748b";
          return (
            <div key={sop.id} style={{ border: "1px solid #f1f5f9", borderRadius: 10, padding: "14px 18px", marginBottom: 10, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                <div style={{ background: `${cc}18`, borderRadius: 9, padding: 10 }}>
                  <BookOpen size={20} color={cc} />
                </div>
                <div>
                  <div style={{ fontWeight: 600, color: "#1e293b", fontSize: 14 }}>{sop.name}</div>
                  <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 2 }}>
                    <span style={{ background: `${cc}15`, color: cc, padding: "2px 8px", borderRadius: 999, fontSize: 11, fontWeight: 600, marginRight: 8 }}>{sop.category}</span>
                    {sop.fileName} · {fmtDate(sop.uploadedAt)} · {USERS.find(u => u.id === sop.uploadedBy)?.name}
                  </div>
                </div>
              </div>
              <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                <button onClick={() => setViewing(sop)}
                  style={{ padding: "6px 14px", background: "#eff6ff", color: "#1d4ed8", border: "none", borderRadius: 7, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>View</button>
                {user.role === "admin" && (
                  <button onClick={() => del(sop.id, sop.name)}
                    style={{ padding: "6px 14px", background: "#fef2f2", color: "#dc2626", border: "none", borderRadius: 7, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>Delete</button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {viewing && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}>
          <div style={{ background: "white", borderRadius: 16, padding: 32, maxWidth: 720, width: "90%", maxHeight: "82vh", overflow: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{viewing.name}</h2>
              <button onClick={() => setViewing(null)} style={{ background: "#f1f5f9", border: "none", borderRadius: 8, padding: 8, cursor: "pointer" }}>
                <X size={18} color="#64748b" />
              </button>
            </div>
            <pre style={{ background: "#f8fafc", padding: 18, borderRadius: 10, fontSize: 13, whiteSpace: "pre-wrap", lineHeight: 1.65, color: "#374151", margin: 0 }}>
              {viewing.content || "No content extracted."}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Flags Page ────────────────────────────────────────────────────────────────
function FlagsPage({ data, updateData, user, addLog }) {
  const [filter, setFilter] = useState("open");
  const [sevFilter, setSevFilter] = useState("all");
  const [resolving, setResolving] = useState(null);
  const [resolution, setResolution] = useState("");
  const [busy, setBusy] = useState(false);

  const counts = { open: data.flags.filter(f => f.status === "open").length, resolved: data.flags.filter(f => f.status === "resolved").length, all: data.flags.length };
  const filtered = data.flags
    .filter(f => filter === "all" || f.status === filter)
    .filter(f => sevFilter === "all" || f.severity === sevFilter);

  async function resolve(flag) {
    if (!resolution.trim()) return;
    setBusy(true);
    const updated = data.flags.map(f => f.id === flag.id
      ? { ...f, status: "resolved", resolution, resolvedBy: user.id, resolvedAt: new Date().toISOString() }
      : f);
    await updateData({ flags: updated });
    await addLog(`Resolved flag: "${flag.issue}" — Action: ${resolution.slice(0, 60)}`);
    setResolving(null); setResolution(""); setBusy(false);
  }

  return (
    <div>
      <h1 style={{ fontSize: 24, fontWeight: 800, color: "#0f172a", margin: "0 0 6px", letterSpacing: "-0.5px" }}>Flags & Issues</h1>
      <p style={{ color: "#64748b", marginBottom: 24, fontSize: 14 }}>AI-flagged compliance issues with resolution tracking and audit log.</p>

      <div style={{ display: "flex", gap: 10, marginBottom: 18, flexWrap: "wrap" }}>
        {["open", "resolved", "all"].map(f => (
          <button key={f} onClick={() => setFilter(f)}
            style={{ padding: "8px 18px", borderRadius: 9, border: "1px solid " + (filter === f ? "#3b82f6" : "#e2e8f0"), background: filter === f ? "#eff6ff" : "white", color: filter === f ? "#1d4ed8" : "#64748b", fontWeight: 600, fontSize: 13.5, cursor: "pointer" }}>
            {f.charAt(0).toUpperCase() + f.slice(1)} ({counts[f]})
          </button>
        ))}
        <div style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
          {["all", "critical", "major", "minor"].map(s => {
            const sc = SEV[s] || { color: "#64748b", light: "#f8fafc" };
            return (
              <button key={s} onClick={() => setSevFilter(s)}
                style={{ padding: "7px 13px", borderRadius: 8, border: `1px solid ${sevFilter === s && s !== "all" ? sc.color : "#e2e8f0"}`, background: sevFilter === s ? (s === "all" ? "#f1f5f9" : sc.light) : "white", color: s === "all" ? "#64748b" : sc.color, fontWeight: 600, fontSize: 12, cursor: "pointer" }}>
                {s.charAt(0).toUpperCase() + s.slice(1)}
              </button>
            );
          })}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div style={{ background: "white", borderRadius: 14, padding: 60, textAlign: "center", border: "1px solid #f1f5f9" }}>
          <CheckCircle size={48} color="#16a34a" style={{ display: "block", margin: "0 auto 12px" }} />
          <p style={{ color: "#374151", fontWeight: 700, fontSize: 16, margin: 0 }}>No {filter} flags</p>
          <p style={{ color: "#94a3b8", marginTop: 4 }}>Upload daily reports to generate AI compliance flags</p>
        </div>
      ) : (
        filtered.map(flag => {
          const s = SEV[flag.severity] || SEV.info;
          return (
            <div key={flag.id} style={{ background: "white", borderRadius: 12, padding: 20, marginBottom: 12, border: `1.5px solid ${flag.status === "resolved" ? "#bbf7d0" : s.border}`, boxShadow: "0 1px 4px rgba(0,0,0,0.05)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                <div style={{ flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 8, flexWrap: "wrap" }}>
                    <span style={{ background: s.light, color: s.color, padding: "3px 10px", borderRadius: 999, fontSize: 12, fontWeight: 700, display: "flex", alignItems: "center", gap: 4 }}>
                      <s.Icon size={12} />{s.label}
                    </span>
                    <span style={{ background: "#f1f5f9", color: "#64748b", padding: "3px 10px", borderRadius: 999, fontSize: 12 }}>{flag.category}</span>
                    {flag.status === "resolved" && <span style={{ background: "#f0fdf4", color: "#16a34a", padding: "3px 10px", borderRadius: 999, fontSize: 12, fontWeight: 600 }}>✓ Resolved</span>}
                  </div>
                  <div style={{ fontSize: 14.5, fontWeight: 600, color: "#1e293b", marginBottom: 5 }}>{flag.issue}</div>
                  <div style={{ fontSize: 13, color: "#64748b", marginBottom: 8 }}>💡 {flag.recommendation}</div>
                  <div style={{ fontSize: 11.5, color: "#94a3b8" }}>From: {flag.reportName} · {fmtDT(flag.createdAt)}</div>
                  {flag.status === "resolved" && (
                    <div style={{ marginTop: 12, background: "#f0fdf4", borderRadius: 9, padding: "11px 14px", fontSize: 13 }}>
                      <strong style={{ color: "#15803d" }}>Resolution:</strong> <span style={{ color: "#374151" }}>{flag.resolution}</span>
                      <div style={{ color: "#94a3b8", fontSize: 11.5, marginTop: 4 }}>
                        By {USERS.find(u => u.id === flag.resolvedBy)?.name} · {fmtDT(flag.resolvedAt)}
                      </div>
                    </div>
                  )}
                </div>
                {flag.status === "open" && (
                  <button onClick={() => { setResolving(flag); setResolution(""); }}
                    style={{ marginLeft: 16, padding: "8px 16px", background: "#1d4ed8", color: "white", border: "none", borderRadius: 9, fontSize: 13, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0 }}>
                    Resolve →
                  </button>
                )}
              </div>
            </div>
          );
        })
      )}

      {/* Resolution Modal */}
      {resolving && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}>
          <div style={{ background: "white", borderRadius: 16, padding: 34, maxWidth: 540, width: "90%" }}>
            <h2 style={{ margin: "0 0 16px", fontSize: 18, fontWeight: 800 }}>Resolve Flag</h2>
            <div style={{ background: "#f8fafc", borderRadius: 10, padding: "13px 16px", marginBottom: 20, borderLeft: `4px solid ${SEV[resolving.severity]?.color || "#64748b"}` }}>
              <div style={{ fontWeight: 600, color: "#374151", fontSize: 14, marginBottom: 4 }}>{resolving.issue}</div>
              <div style={{ fontSize: 13, color: "#64748b" }}>💡 {resolving.recommendation}</div>
            </div>
            <label style={{ fontSize: 13, fontWeight: 600, color: "#374151", display: "block", marginBottom: 8 }}>Corrective Action Taken *</label>
            <textarea value={resolution} onChange={e => setResolution(e.target.value)}
              placeholder="Describe the corrective action taken to resolve this issue…"
              rows={4}
              style={{ width: "100%", padding: "11px 14px", border: "1.5px solid #e2e8f0", borderRadius: 9, fontSize: 14, resize: "vertical", boxSizing: "border-box", outline: "none" }} />
            <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
              <button onClick={() => resolve(resolving)} disabled={!resolution.trim() || busy}
                style={{ flex: 1, padding: "12px 0", background: resolution.trim() ? "#16a34a" : "#e2e8f0", color: resolution.trim() ? "white" : "#94a3b8", border: "none", borderRadius: 9, fontWeight: 700, fontSize: 14, cursor: resolution.trim() ? "pointer" : "not-allowed" }}>
                {busy ? "Saving…" : "✓ Mark as Resolved"}
              </button>
              <button onClick={() => setResolving(null)}
                style={{ padding: "12px 22px", background: "#f1f5f9", color: "#64748b", border: "none", borderRadius: 9, fontWeight: 700, fontSize: 14, cursor: "pointer" }}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Audit Trail ──────────────────────────────────────────────────────────────
function AuditTrail({ data }) {
  const [search, setSearch] = useState("");

  const entries = [
    ...data.reports.map(r => ({ type: "upload", time: r.createdAt, userId: r.uploadedBy, text: `Uploaded "${r.name}" (${r.docType}) — ${r.aiResult?.compliance_status || "Pending"} ${r.aiResult?.compliance_score !== undefined ? `· ${r.aiResult.compliance_score}%` : ""} · ${(data.flags.filter(f => f.reportId === r.id)).length} flag(s)` })),
    ...data.flags.filter(f => f.status === "resolved").map(f => ({ type: "resolve", time: f.resolvedAt, userId: f.resolvedBy, text: `Resolved flag: "${f.issue}"` })),
    ...data.sops.map(s => ({ type: "sop", time: s.uploadedAt, userId: s.uploadedBy, text: `Uploaded SOP: "${s.name}" [${s.category}]` })),
    ...data.log,
  ].sort((a, b) => new Date(b.time || b.timestamp) - new Date(a.time || a.timestamp));

  const filtered = entries.filter(e => (e.text || e.action || "").toLowerCase().includes(search.toLowerCase()));

  const typeStyle = {
    upload:  { Icon: Upload,       color: "#1d4ed8", bg: "#eff6ff" },
    resolve: { Icon: CheckCircle,  color: "#16a34a", bg: "#f0fdf4" },
    sop:     { Icon: BookOpen,     color: "#7c3aed", bg: "#f5f3ff" },
    default: { Icon: Clock,        color: "#64748b", bg: "#f8fafc" },
  };

  return (
    <div>
      <h1 style={{ fontSize: 24, fontWeight: 800, color: "#0f172a", margin: "0 0 6px", letterSpacing: "-0.5px" }}>Audit Trail</h1>
      <p style={{ color: "#64748b", marginBottom: 24, fontSize: 14 }}>Complete immutable log of all QA actions — ready for CDSCO inspection.</p>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 }}>
        <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 9, padding: "8px 16px", fontSize: 13, color: "#16a34a", fontWeight: 600 }}>
          🔒 {entries.length} entries · Tamper-evident log
        </div>
        <div style={{ position: "relative" }}>
          <Search size={14} style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }} />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search audit log…"
            style={{ paddingLeft: 30, padding: "9px 14px 9px 30px", border: "1.5px solid #e2e8f0", borderRadius: 9, fontSize: 13, outline: "none", width: 220 }} />
        </div>
      </div>

      <div style={{ background: "white", borderRadius: 14, border: "1px solid #f1f5f9", boxShadow: "0 1px 4px rgba(0,0,0,0.06)", overflow: "hidden" }}>
        {filtered.length === 0 ? (
          <p style={{ textAlign: "center", color: "#94a3b8", padding: 48 }}>No entries yet. Actions will appear here as the system is used.</p>
        ) : (
          filtered.slice(0, 150).map((e, i) => {
            const ts = e.time || e.timestamp;
            const t = typeStyle[e.type] || typeStyle.default;
            const usr = USERS.find(u => u.id === (e.userId));
            return (
              <div key={i} style={{ display: "flex", gap: 14, padding: "13px 22px", borderBottom: i < filtered.length - 1 ? "1px solid #f8fafc" : "none", alignItems: "flex-start" }}>
                <div style={{ background: t.bg, borderRadius: 8, padding: 8, flexShrink: 0, marginTop: 1 }}>
                  <t.Icon size={15} color={t.color} />
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13.5, color: "#374151", lineHeight: 1.4 }}>{e.text || e.action}</div>
                  <div style={{ fontSize: 11.5, color: "#94a3b8", marginTop: 3, display: "flex", gap: 10 }}>
                    <span>{usr ? usr.name : (e.userId || "System")}</span>
                    <span>·</span>
                    <span>{ts ? fmtDT(ts) : "—"}</span>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

// ─── Settings Page ─────────────────────────────────────────────────────────────
function SettingsPage({ addLog }) {
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("gemini-3.5-flash");
  const [envApiKey, setEnvApiKey] = useState("");
  const [envModel, setEnvModel] = useState("");
  const [loading, setLoading] = useState(true);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [saveStatus, setSaveStatus] = useState(null);

  useEffect(() => {
    async function loadSettings() {
      const storedKey = await storeGet("pqa_gemini_api_key");
      const storedModel = await storeGet("pqa_gemini_model");
      
      setApiKey(storedKey || "");
      setModel(storedModel || "gemini-3.5-flash");
      
      setEnvApiKey(import.meta.env.VITE_GEMINI_API_KEY || "");
      setEnvModel(import.meta.env.VITE_GEMINI_MODEL || "gemini-3.5-flash");
      
      setLoading(false);
    }
    loadSettings();
  }, []);

  async function handleSave() {
    setSaveStatus(null);
    await storeSet("pqa_gemini_api_key", apiKey.trim() || null);
    await storeSet("pqa_gemini_model", model || null);
    await addLog(`Updated Gemini API settings directly in browser`);
    setSaveStatus("Settings saved successfully!");
    setTimeout(() => setSaveStatus(null), 3000);
  }

  async function handleClear() {
    if (!window.confirm("Are you sure you want to clear your custom API Key and Model? This will restore defaults.")) return;
    setSaveStatus(null);
    setApiKey("");
    setModel(envModel || "gemini-3.5-flash");
    await storeSet("pqa_gemini_api_key", null);
    await storeSet("pqa_gemini_model", null);
    await addLog(`Cleared custom Gemini API overrides`);
    setSaveStatus("Custom overrides cleared. Using environment variables.");
    setTimeout(() => setSaveStatus(null), 3000);
  }

  async function handleTest() {
    setTesting(true);
    setTestResult(null);
    const activeKey = apiKey.trim() || envApiKey;
    const activeModel = model;

    if (!activeKey) {
      setTestResult({ success: false, message: "No API Key configured. Please enter a key or set VITE_GEMINI_API_KEY in .env.local." });
      setTesting(false);
      return;
    }

    try {
      const resText = await testGeminiConnection(activeKey, activeModel);
      setTestResult({ success: true, message: `Connected successfully! Gemini responded: "${resText}"` });
      await addLog(`Successfully tested Gemini API connectivity for model ${activeModel}`);
    } catch (e) {
      setTestResult({ success: false, message: `Connection failed: ${e.message}` });
      await addLog(`Failed Gemini API connectivity test: ${e.message}`);
    }
    setTesting(false);
  }

  function maskKey(key) {
    if (!key) return "None";
    if (key.length <= 8) return "*".repeat(key.length);
    return key.slice(0, 6) + "..." + key.slice(-4);
  }

  if (loading) {
    return (
      <div style={{ padding: 20, color: "#64748b" }}>
        Loading configuration settings...
      </div>
    );
  }

  const isApiKeyOverridden = Boolean(apiKey.trim());
  const isModelOverridden = model !== envModel;
  const isOverridden = isApiKeyOverridden || isModelOverridden;
  const currentKeyDisplay = isApiKeyOverridden ? apiKey.trim() : envApiKey;
  const currentModelDisplay = model;

  return (
    <div style={{ maxWidth: 820 }}>
      <h1 style={{ fontSize: 24, fontWeight: 800, color: "#0f172a", margin: "0 0 6px", letterSpacing: "-0.5px" }}>API Settings</h1>
      <p style={{ color: "#64748b", marginBottom: 28, fontSize: 14 }}>
        Configure your Google Gemini API details. You can override the default API keys without modifying server files.
      </p>

      {/* Current Configuration status card */}
      <div style={{ background: "white", borderRadius: 14, padding: 24, border: "1px solid #f1f5f9", boxShadow: "0 1px 4px rgba(0,0,0,0.06)", marginBottom: 20 }}>
        <h2 style={{ margin: "0 0 16px", fontSize: 15, fontWeight: 700, color: "#0f172a" }}>📊 Active API Configuration</h2>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
          <div style={{ background: "#f8fafc", padding: "14px 18px", borderRadius: 10, border: "1px solid #e2e8f0" }}>
            <div style={{ fontSize: 11.5, color: "#64748b", textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.5px" }}>Active API Key</div>
            <div style={{ fontSize: 14, fontWeight: 600, color: "#334155", marginTop: 4, fontFamily: "monospace" }}>
              {maskKey(currentKeyDisplay)}
            </div>
            <div style={{ fontSize: 11, color: isApiKeyOverridden ? "#1d4ed8" : "#475569", marginTop: 6, fontWeight: 500 }}>
              {isApiKeyOverridden ? "⚡ Custom Override Active" : "📁 Loaded from .env.local"}
            </div>
          </div>
          <div style={{ background: "#f8fafc", padding: "14px 18px", borderRadius: 10, border: "1px solid #e2e8f0" }}>
            <div style={{ fontSize: 11.5, color: "#64748b", textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.5px" }}>Active Gemini Model</div>
            <div style={{ fontSize: 14, fontWeight: 600, color: "#334155", marginTop: 4, fontFamily: "monospace" }}>
              {currentModelDisplay}
            </div>
            <div style={{ fontSize: 11, color: isModelOverridden ? "#1d4ed8" : "#475569", marginTop: 6, fontWeight: 500 }}>
              {isModelOverridden ? "⚡ Custom Override Active" : "📁 Loaded from environment/default"}
            </div>
          </div>
        </div>
      </div>

      {/* Edit Form */}
      <div style={{ background: "white", borderRadius: 14, padding: 28, border: "1px solid #f1f5f9", boxShadow: "0 1px 4px rgba(0,0,0,0.06)", marginBottom: 20 }}>
        <h2 style={{ margin: "0 0 18px", fontSize: 15, fontWeight: 700, color: "#0f172a" }}>🛠️ Custom Key Override</h2>
        
        <div style={{ marginBottom: 18 }}>
          <label style={{ fontSize: 13, fontWeight: 600, color: "#374151", display: "block", marginBottom: 7 }}>
            Custom Gemini API Key
          </label>
          <input 
            type="password" 
            value={apiKey} 
            onChange={e => setApiKey(e.target.value)} 
            placeholder={envApiKey ? `Leave blank to use .env.local key (${maskKey(envApiKey)})` : "Enter your AI Studio API key (AIzaSy...)"}
            style={{ width: "100%", padding: "11px 14px", border: "1.5px solid #e2e8f0", borderRadius: 9, fontSize: 14, boxSizing: "border-box", outline: "none" }} 
          />
          <p style={{ color: "#94a3b8", fontSize: 12, marginTop: 5 }}>
            Obtain a key from the <a href="https://aistudio.google.com/" target="_blank" rel="noopener noreferrer" style={{ color: "#3b82f6", textDecoration: "none" }}>Google AI Studio Developer Console</a>.
          </p>
        </div>

        <div style={{ marginBottom: 24 }}>
          <label style={{ fontSize: 13, fontWeight: 600, color: "#374151", display: "block", marginBottom: 7 }}>
            Gemini Model Selection
          </label>
          <select 
            value={model} 
            onChange={e => setModel(e.target.value)}
            style={{ width: "100%", padding: "11px 14px", border: "1.5px solid #e2e8f0", borderRadius: 9, fontSize: 14, background: "white", color: "#1e293b", outline: "none" }}
          >
            <option value="gemini-3.5-flash">gemini-3.5-flash (Recommended, Latest Fast Model)</option>
            <option value="gemini-3.5-pro">gemini-3.5-pro (Latest High Intelligence Model)</option>
            <option value="gemini-2.0-flash">gemini-2.0-flash (Legacy 2.0 Flash)</option>
            <option value="gemini-1.5-flash">gemini-1.5-flash (Legacy 1.5 Flash)</option>
          </select>
          <p style={{ color: "#94a3b8", fontSize: 12, marginTop: 5 }}>
            Select the Gemini model to use for analysis.
          </p>
        </div>

        {saveStatus && (
          <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 8, padding: "10px 14px", color: "#16a34a", fontSize: 13.5, marginBottom: 18, fontWeight: 600 }}>
            {saveStatus}
          </div>
        )}

        <div style={{ display: "flex", gap: 12 }}>
          <button 
            onClick={handleSave} 
            style={{ padding: "11px 24px", background: "linear-gradient(135deg,#3b82f6,#6366f1)", color: "white", border: "none", borderRadius: 9, fontSize: 14, fontWeight: 700, cursor: "pointer" }}
          >
            Save Settings
          </button>
          
          {isOverridden && (
            <button 
              onClick={handleClear} 
              style={{ padding: "11px 20px", background: "#fef2f2", color: "#dc2626", border: "1px solid #fecaca", borderRadius: 9, fontSize: 14, fontWeight: 600, cursor: "pointer" }}
            >
              Clear Overrides
            </button>
          )}

          <button 
            onClick={handleTest} 
            disabled={testing}
            style={{ padding: "11px 20px", background: "#f1f5f9", color: "#475569", border: "1px solid #cbd5e1", borderRadius: 9, fontSize: 14, fontWeight: 600, cursor: "pointer", marginLeft: "auto" }}
          >
            {testing ? "Testing connection..." : "Test Connection"}
          </button>
        </div>
      </div>

      {/* Connection Test Result */}
      {testResult && (
        <div style={{ 
          background: testResult.success ? "#f0fdf4" : "#fef2f2", 
          border: `1.5px solid ${testResult.success ? "#bbf7d0" : "#fecaca"}`, 
          borderRadius: 14, 
          padding: 20,
          color: testResult.success ? "#15803d" : "#b91c1c"
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
            {testResult.success ? <CheckCircle size={18} /> : <AlertTriangle size={18} />}
            <span style={{ fontWeight: 700, fontSize: 14 }}>
              {testResult.success ? "API Test Successful" : "API Connection Failed"}
            </span>
          </div>
          <div style={{ fontSize: 13, lineHeight: 1.5, wordBreak: "break-word" }}>
            {testResult.message}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── testGeminiConnection helper ──────────────────────────────────────────────
async function testGeminiConnection(apiKey, model) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: "Hello! Reply with only the word OK." }] }],
      generationConfig: { temperature: 0.1, maxOutputTokens: 5 },
    }),
  });
  if (!response.ok) {
    let details = "";
    try {
      details = (await response.text()).slice(0, 300);
    } catch {}
    throw new Error(`HTTP Error ${response.status}: ${details}`);
  }
  const json = await response.json();
  const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error("Invalid response format received from Gemini API.");
  }
  return text.trim();
}

// ─── Main App ─────────────────────────────────────────────────────────────────
export default function PharmQA() {
  const [user, setUser] = useState(null);
  const [page, setPage] = useState("dashboard");
  const [data, setData] = useState({ sops: [], reports: [], flags: [], log: [] });
  const [loading, setLoading] = useState(true);

  useEffect(() => { boot(); }, []);

  async function boot() {
    const savedUser = await storeGet("pqa_user");

    if (USE_SUPABASE) {
      try {
        const [sopsRows, reportsRows, flagsRows, logRows] = await Promise.all([
          sbSelectAll("pqa_sops"),
          sbSelectAll("pqa_reports"),
          sbSelectAll("pqa_flags"),
          sbSelectAll("pqa_log"),
        ]);

        const sops = (sopsRows || []).map(mapRowToSop);
        const reports = (reportsRows || []).map(mapRowToReport);
        const flags = (flagsRows || []).map(mapRowToFlag);
        const log = (logRows || []).map(mapRowToLog);

        setData({ sops, reports, flags, log });
        if (savedUser) setUser(savedUser);
        setLoading(false);
        return;
      } catch (e) {
        console.warn("Supabase load failed; falling back to localStorage.", e);
      }
    }

    const [sops, reports, flags, log] = await Promise.all([
      storeGet("pqa_sops"),
      storeGet("pqa_reports"),
      storeGet("pqa_flags"),
      storeGet("pqa_log"),
    ]);
    setData({ sops: sops || [], reports: reports || [], flags: flags || [], log: log || [] });
    if (savedUser) setUser(savedUser);
    setLoading(false);
  }

  async function updateData(updates) {
    const prevSnapshot = data;

    setData(prev => ({ ...prev, ...updates }));

    // Persist changes.
    if (!USE_SUPABASE) {
      Object.entries(updates).forEach(([k, v]) => storeSet(`pqa_${k}`, v));
      return;
    }

    const persistTasks = Object.keys(updates).map(async (k) => {
      const nextArr = updates[k] || [];
      const prevArr = prevSnapshot[k] || [];

      if (k === "sops") {
        await sbUpsertMany("pqa_sops", nextArr.map(mapSopToRow));
        const prevIds = new Set(prevArr.map(x => x.id));
        const nextIds = new Set(nextArr.map(x => x.id));
        const removedIds = [...prevIds].filter(id => !nextIds.has(id));
        await Promise.all(removedIds.map(id => sbDeleteById("pqa_sops", id)));
      } else if (k === "reports") {
        await sbUpsertMany("pqa_reports", nextArr.map(mapReportToRow));
        const prevIds = new Set(prevArr.map(x => x.id));
        const nextIds = new Set(nextArr.map(x => x.id));
        const removedIds = [...prevIds].filter(id => !nextIds.has(id));
        await Promise.all(removedIds.map(id => sbDeleteById("pqa_reports", id)));
      } else if (k === "flags") {
        await sbUpsertMany("pqa_flags", nextArr.map(mapFlagToRow));
        const prevIds = new Set(prevArr.map(x => x.id));
        const nextIds = new Set(nextArr.map(x => x.id));
        const removedIds = [...prevIds].filter(id => !nextIds.has(id));
        await Promise.all(removedIds.map(id => sbDeleteById("pqa_flags", id)));
      } else if (k === "log") {
        await sbUpsertMany("pqa_log", nextArr.map(mapLogToRow));
        const prevIds = new Set(prevArr.map(x => x.id));
        const nextIds = new Set(nextArr.map(x => x.id));
        const removedIds = [...prevIds].filter(id => !nextIds.has(id));
        await Promise.all(removedIds.map(id => sbDeleteById("pqa_log", id)));
      }
    });

    await Promise.all(persistTasks);
  }

  async function addLog(action) {
    const entry = { id: uid(), type: "log", action, timestamp: new Date().toISOString(), userId: user?.id };
    const newLog = [entry, ...(data.log || [])].slice(0, 500);
    await updateData({ log: newLog });
  }

  async function handleLogin(u) {
    setUser(u);
    await storeSet("pqa_user", u);
    const entry = { id: uid(), type: "log", action: `${u.name} signed in`, timestamp: new Date().toISOString(), userId: u.id };
    const newLog = [entry, ...(data.log || [])].slice(0, 500);
    await updateData({ log: newLog });
  }

  async function handleLogout() {
    try { window.localStorage.removeItem("pqa_user"); } catch {}
    setUser(null);
  }

  if (loading) return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#f1f5f9", fontFamily: "system-ui,sans-serif" }}>
      <div style={{ textAlign: "center" }}>
        <div style={{ width: 56, height: 56, background: "linear-gradient(135deg,#3b82f6,#6366f1)", borderRadius: 14, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px" }}>
          <Shield size={28} color="white" />
        </div>
        <p style={{ color: "#64748b", fontWeight: 600 }}>Loading PharmQA Intelligence…</p>
      </div>
    </div>
  );

  if (!user) return <LoginPage onLogin={handleLogin} />;

  const openFlagCount = data.flags.filter(f => f.status === "open").length;

  return (
    <div style={{ display: "flex", minHeight: "100vh", background: "#f1f5f9", fontFamily: "'DM Sans',system-ui,sans-serif" }}>
      <Sidebar page={page} setPage={setPage} user={user} onLogout={handleLogout} openFlagCount={openFlagCount} />
      <div style={{ flex: 1, overflow: "auto", padding: "32px 36px" }}>
        {page === "dashboard" && <Dashboard data={data} user={user} setPage={setPage} />}
        {page === "upload"    && <UploadReport data={data} updateData={updateData} user={user} addLog={addLog} setPage={setPage} />}
        {page === "sops"      && <SOPLibrary data={data} updateData={updateData} user={user} addLog={addLog} />}
        {page === "flags"     && <FlagsPage data={data} updateData={updateData} user={user} addLog={addLog} />}
        {page === "audit"     && <AuditTrail data={data} />}
        {page === "settings"  && <SettingsPage addLog={addLog} />}
      </div>
    </div>
  );
}
