/** Document Intelligence — real parsing for TXT/MD/CSV/JSON/PDF/DOCX/XLSX/images. */

export const MAX_FILE = 10 * 1024 * 1024;
export const SUPPORTED = ["txt", "md", "csv", "json", "pdf", "docx", "xlsx", "xls", "png", "jpg", "jpeg", "webp", "gif"];

export function summarize(text: string, max = 5): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return "No extractable text found in this document.";
  const sentences = clean.split(/(?<=[.!?])\s+/).filter((s) => s.length > 40 && s.length < 400);
  if (sentences.length <= max) return sentences.join(" ") || clean.slice(0, 800);
  const freq = new Map<string, number>();
  for (const w of clean.toLowerCase().split(/\W+/)) if (w.length > 4) freq.set(w, (freq.get(w) || 0) + 1);
  const scored = sentences.map((s, i) => ({
    s, i,
    score: s.toLowerCase().split(/\W+/).reduce((a, w) => a + (freq.get(w) || 0), 0) / Math.max(10, s.length / 10),
  }));
  return scored.sort((a, b) => b.score - a.score).slice(0, max).sort((a, b) => a.i - b.i).map((x) => x.s).join(" ");
}

export function answerFromDoc(text: string, question: string): string {
  const words = question.toLowerCase().split(/\W+/).filter((w) => w.length > 3);
  const sentences = text.replace(/\s+/g, " ").split(/(?<=[.!?])\s+/).filter((s) => s.length > 25);
  const scored = sentences
    .map((s) => ({ s: s.trim(), score: words.filter((w) => s.toLowerCase().includes(w)).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);
  if (!scored.length) return "No passage in this document matches that question. Try different keywords — answers here are extractive and only quote the document itself.";
  return scored.map((x) => `> ${x.s}`).join("\n\n");
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

export interface ParsedDoc { kind: string; text: string; table?: string[][]; meta: Record<string, unknown>; }

export async function parseDocument(name: string, buf: Buffer): Promise<ParsedDoc> {
  const ext = (name.split(".").pop() || "").toLowerCase();
  if (!SUPPORTED.includes(ext)) throw new Error(`Unsupported file type ".${ext}". Supported: ${SUPPORTED.join(", ")}.`);
  if (buf.length > MAX_FILE) throw new Error("File is larger than 10 MB.");

  if (["txt", "md"].includes(ext)) {
    const text = buf.toString("utf8");
    return { kind: ext, text, meta: { words: text.split(/\s+/).length, lines: text.split("\n").length } };
  }
  if (ext === "json") {
    const text = buf.toString("utf8");
    let meta: Record<string, unknown> = {};
    try { const j = JSON.parse(text); meta = { validJson: true, topLevel: Array.isArray(j) ? `array(${j.length})` : typeof j, keys: j && typeof j === "object" ? Object.keys(j).slice(0, 20) : [] }; }
    catch { meta = { validJson: false }; }
    return { kind: "json", text, meta };
  }
  if (ext === "csv") {
    const text = buf.toString("utf8");
    const table = parseCsv(text);
    return { kind: "csv", text, table: table.slice(0, 200), meta: { rows: table.length, columns: table[0]?.length || 0 } };
  }
  if (ext === "pdf") {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(buf));
    const { totalPages, text } = await extractText(pdf, { mergePages: true });
    const joined = Array.isArray(text) ? text.join("\n") : text;
    return { kind: "pdf", text: joined, meta: { pages: totalPages, words: joined.split(/\s+/).length } };
  }
  if (ext === "docx") {
    const mammoth = (await import("mammoth")).default;
    const { value, messages } = await mammoth.extractRawText({ buffer: buf });
    return { kind: "docx", text: value, meta: { words: value.split(/\s+/).length, warnings: messages.length } };
  }
  if (["xlsx", "xls"].includes(ext)) {
    const XLSX = await import("xlsx");
    const wb = XLSX.read(buf, { type: "buffer" });
    const first = wb.SheetNames[0];
    const rows = XLSX.utils.sheet_to_json<string[]>(wb.Sheets[first], { header: 1, raw: false, defval: "" });
    const table = rows.map((r) => r.map((c) => String(c ?? ""))).filter((r) => r.some((c) => c.trim()));
    const text = table.map((r) => r.join(", ")).join("\n");
    return { kind: "xlsx", text, table: table.slice(0, 200), meta: { sheets: wb.SheetNames, rows: table.length, columns: table[0]?.length || 0 } };
  }
  // images: metadata only in Basic mode; vision analysis needs a configured model
  let dims: Record<string, unknown> = {};
  try {
    if (ext === "png" && buf.length > 24) dims = { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
    if (["jpg", "jpeg"].includes(ext)) {
      let i = 2;
      while (i < buf.length - 9) {
        if (buf[i] !== 0xff) break;
        const marker = buf[i + 1];
        const len = buf.readUInt16BE(i + 2);
        if (marker >= 0xc0 && marker <= 0xc3) { dims = { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) }; break; }
        i += 2 + len;
      }
    }
  } catch { /* metadata best-effort */ }
  return {
    kind: "image",
    text: "",
    meta: { ...dims, note: "Image stored as metadata. Visual analysis activates when a vision-capable model is configured via OpenRouter." },
  };
}
