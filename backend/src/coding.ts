import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { dataDir } from "./store";

/** Coding Agent sandbox — isolated workspace, traversal-proof, allowlisted terminal. */

export function sandboxRoot(userId: string) {
  return path.join(dataDir(), "coding-workspace", userId.replace(/[^a-zA-Z0-9-]/g, ""));
}

const SEED: Record<string, string> = {
  "README.md": "# NEXORA Coding Sandbox\n\nThis is your isolated workspace. Edit files, preview diffs before applying,\nand run allowlisted commands in the terminal below.\n\nTry: `node hello.js` or `npm test`.\n",
  "hello.js": "// NEXORA sandbox sample\nfunction greet(name) {\n  return `Hello, ${name} — Intelligence Beyond Boundaries.`;\n}\nconsole.log(greet('Explorer'));\nmodule.exports = { greet };\n",
  "hello.test.js": "const assert = require('node:assert');\nconst { greet } = require('./hello.js');\nassert.ok(greet('NEXORA').includes('NEXORA'));\nconsole.log('1 test passed');\n",
  "package.json": JSON.stringify({ name: "nexora-sandbox", private: true, scripts: { test: "node hello.test.js", start: "node hello.js" } }, null, 2) + "\n",
  "src/utils.js": "// Small utilities\nconst sum = (a, b) => a + b;\nconst slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');\nmodule.exports = { sum, slug };\n",
};

export function ensureSandbox(userId: string) {
  const root = sandboxRoot(userId);
  if (!fs.existsSync(path.join(root, "hello.js"))) {
    for (const [rel, content] of Object.entries(SEED)) {
      const abs = path.join(root, rel);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      if (!fs.existsSync(abs)) fs.writeFileSync(abs, content);
    }
  }
  return root;
}

export function safeResolve(userId: string, rel: string): string {
  const root = ensureSandbox(userId);
  const clean = rel.replace(/\\/g, "/").replace(/^\/+/, "");
  if (clean.includes("\0")) throw new Error("Invalid path");
  const abs = path.resolve(root, clean);
  if (abs !== root && !abs.startsWith(root + path.sep)) throw new Error("Path escapes the coding sandbox — blocked.");
  return abs;
}

export function listTree(userId: string): { path: string; size: number }[] {
  const root = ensureSandbox(userId);
  const out: { path: string; size: number }[] = [];
  const walk = (dir: string, prefix: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === "node_modules" || e.name.startsWith(".")) continue;
      const rel = prefix ? `${prefix}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(dir, e.name), rel);
      else out.push({ path: rel, size: fs.statSync(path.join(dir, e.name)).size });
      if (out.length > 300) return;
    }
  };
  walk(root, "");
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

export function readFile(userId: string, rel: string) {
  const abs = safeResolve(userId, rel);
  if (!fs.existsSync(abs) || fs.statSync(abs).isDirectory()) throw new Error("File not found in sandbox.");
  if (fs.statSync(abs).size > 512 * 1024) throw new Error("File too large to open (512 KB limit).");
  return fs.readFileSync(abs, "utf8");
}

export function writeFile(userId: string, rel: string, content: string) {
  if (content.length > 512 * 1024) throw new Error("Content too large (512 KB limit).");
  const abs = safeResolve(userId, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content);
  return { path: rel, bytes: Buffer.byteLength(content) };
}

export function deleteFile(userId: string, rel: string) {
  const abs = safeResolve(userId, rel);
  if (fs.existsSync(abs) && !fs.statSync(abs).isDirectory()) fs.unlinkSync(abs);
  return { deleted: rel };
}

const ALLOWED: { re: RegExp; bin: string; args: (m: RegExpMatchArray) => string[] }[] = [
  { re: /^node\s+([\w./-]+\.m?js)$/, bin: "node", args: (m) => [m[1]] },
  { re: /^npm\s+(test|start)$/, bin: "npm", args: (m) => [m[1], "--silent"] },
  { re: /^ls(?:\s+([\w./-]+))?$/, bin: "ls", args: (m) => ["-la", m[1] || "."] },
  { re: /^cat\s+([\w./-]+)$/, bin: "cat", args: (m) => [m[1]] },
  { re: /^pwd$/, bin: "pwd", args: () => [] },
];

export function runCommand(userId: string, command: string): Promise<{ output: string; exitCode: number }> {
  const root = ensureSandbox(userId);
  const cmd = command.trim();
  const rule = ALLOWED.find((r) => r.re.test(cmd));
  if (!rule) {
    return Promise.resolve({
      output: `Blocked: "${cmd}" is not on the sandbox allowlist.\nAllowed: node <file.js> · npm test · npm start · ls [path] · cat <file> · pwd\nArbitrary host commands are never executed.`,
      exitCode: 126,
    });
  }
  const m = cmd.match(rule.re)!;
  // any path argument must stay inside the sandbox
  for (const a of rule.args(m)) {
    if (a.includes("..") || path.isAbsolute(a)) return Promise.resolve({ output: "Blocked: path escapes the sandbox.", exitCode: 126 });
  }
  return new Promise((resolve) => {
    execFile(rule.bin, rule.args(m), { cwd: root, timeout: 15000, maxBuffer: 256 * 1024, env: { PATH: process.env.PATH || "", HOME: root, NODE_ENV: "test" } },
      (err, stdout, stderr) => {
        const output = [stdout, stderr].filter(Boolean).join("\n").trim() || (err ? err.message : "(no output)");
        resolve({ output: output.slice(0, 8000), exitCode: err && typeof (err as { code?: unknown }).code === "number" ? (err as { code: number }).code : err ? 1 : 0 });
      });
  });
}

/** Tiny unified-style diff for review-before-apply. */
export function diffLines(before: string, after: string): { type: "same" | "add" | "del"; text: string }[] {
  const a = before.split("\n"), b = after.split("\n");
  const out: { type: "same" | "add" | "del"; text: string }[] = [];
  const max = Math.max(a.length, b.length);
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (a[i] === b[j]) { out.push({ type: "same", text: a[i] ?? "" }); i++; j++; }
    else if (j < b.length && !a.slice(i, i + 8).includes(b[j])) { out.push({ type: "add", text: b[j] }); j++; }
    else if (i < a.length) { out.push({ type: "del", text: a[i] }); i++; }
    if (out.length > max + 200) break;
  }
  return out;
}
