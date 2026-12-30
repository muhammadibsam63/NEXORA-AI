/** Deep Research — real web search + source reading. Never fabricates sources. */

export interface Source { title: string; url: string; snippet: string; accessible: boolean; excerpt?: string; }

const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

export function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .replace(/\s+/g, " ").trim();
}

async function bingSearch(query: string, limit: number): Promise<Source[]> {
  const url = `https://www.bing.com/search?cc=US&setlang=en-US&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`Bing returned ${res.status}`);
  const html = await res.text();
  const out: Source[] = [];
  const seen = new Set<string>();
  for (const b of html.split(/class="b_algo"/).slice(1)) {
    const m = b.match(/<h2[^>]*><a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    if (!m) continue;
    let href = m[1].replace(/&amp;/g, "&");
    try {
      const u = new URL(href).searchParams.get("u");
      if (u && u.startsWith("a1")) href = Buffer.from(u.slice(2).replace(/-/g, "+").replace(/_/g, "/"), "base64").toString();
    } catch { /* keep href */ }
    if (!/^https?:\/\//.test(href) || seen.has(href) || href.includes("bing.com")) continue;
    seen.add(href);
    const snip = b.match(/<p[^>]*>([\s\S]*?)<\/p>/);
    out.push({ title: stripHtml(m[2]) || href, url: href, snippet: snip ? stripHtml(snip[1]) : "", accessible: false });
    if (out.length >= limit) break;
  }
  return out;
}

async function duckLiteSearch(query: string, limit: number): Promise<Source[]> {
  // DDG Lite: cleanest keyword results (Bing returns news homepages for
  // "latest version"-style queries from datacenter IPs).
  const url = `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(query)}`;
  const res = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`DDG Lite returned ${res.status}`);
  const html = await res.text();
  const out: Source[] = [];
  const seen = new Set<string>();
  const linkRe = /<a[^>]*href="([^"]+)"[^>]*class='result-link'[^>]*>([\s\S]*?)<\/a>/g;
  const snipRe = /class='result-snippet'[^>]*>([\s\S]*?)<\/td>/g;
  const snippets = [...html.matchAll(snipRe)].map((m) => stripHtml(m[1]));
  let i = 0;
  for (const m of html.matchAll(linkRe)) {
    let href = m[1].replace(/&amp;/g, "&");
    const uddg = href.match(/uddg=([^&]+)/);
    if (uddg) href = decodeURIComponent(uddg[1]);
    if (href.startsWith("//")) href = "https:" + href;
    if (!/^https?:\/\//.test(href) || seen.has(href) || href.includes("duckduckgo.com")) continue;
    seen.add(href);
    out.push({ title: stripHtml(m[2]) || href, url: href, snippet: snippets[i] || "", accessible: false });
    i++;
    if (out.length >= limit) break;
  }
  return out;
}

async function braveSearch(query: string, limit: number): Promise<Source[]> {
  const url = `https://search.brave.com/search?q=${encodeURIComponent(query)}&source=web`;
  const res = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`Brave returned ${res.status}`);
  const html = await res.text();
  const out: Source[] = [];
  const seen = new Set<string>();
  for (const block of html.split(/class="result-wrapper/).slice(1)) {
    const link = block.match(/<a[^>]*href="(https?:\/\/[^"]+)"[^>]*>/);
    const title = block.match(/class="title search-snippet-title[^"]*"[^>]*>([\s\S]*?)<\/div>/);
    if (!link || !title) continue;
    const href = link[1].replace(/&amp;/g, "&");
    if (seen.has(href) || href.includes("brave.com")) continue;
    seen.add(href);
    const snip = block.match(/class="generic-snippet[\s\S]*?class="content[^"]*"[^>]*>([\s\S]*?)<\/div>/);
    out.push({ title: stripHtml(title[1]) || href, url: href, snippet: snip ? stripHtml(snip[1]) : "", accessible: false });
    if (out.length >= limit) break;
  }
  return out;
}

export async function webSearch(query: string, limit = 8): Promise<Source[]> {
  // DDG Lite first (best relevance), Bing second (serves datacenter IPs),
  // DDG HTML last. Relevance-filtered so junk homepages never ground answers.
  const { searchQueryFor, relevantSources } = await import("./quality");
  const q = searchQueryFor(query);
  for (const provider of [braveSearch, duckLiteSearch, bingSearch, duckSearch]) {
    try {
      const found = await provider(q, limit);
      const relevant = relevantSources(found, q);
      if (relevant.length) return relevant;
    } catch { /* next provider */ }
  }
  throw new Error("Search providers returned no results (rate-limiting). Try again shortly.");
}

async function duckSearch(query: string, limit = 8): Promise<Source[]> {
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const res = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`Search provider returned ${res.status}`);
  const html = await res.text();
  const out: Source[] = [];
  const seen = new Set<string>();
  const blocks = html.split(/class="result[ "]/).slice(1);
  for (const b of blocks) {
    const link = b.match(/class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    if (!link) continue;
    let href = link[1].replace(/&amp;/g, "&");
    const uddg = href.match(/uddg=([^&]+)/);
    if (uddg) href = decodeURIComponent(uddg[1]);
    if (href.startsWith("//")) href = "https:" + href;
    if (!/^https?:\/\//.test(href) || seen.has(href)) continue;
    seen.add(href);
    const snip = b.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>/);
    out.push({ title: stripHtml(link[2]) || href, url: href, snippet: snip ? stripHtml(snip[1]) : "", accessible: false });
    if (out.length >= limit) break;
  }
  return out;
}

export async function readSource(s: Source): Promise<Source> {
  try {
    const res = await fetch(s.url, { headers: { "User-Agent": UA }, redirect: "follow", signal: AbortSignal.timeout(15000) });
    if (!res.ok) return { ...s, accessible: false };
    const ct = res.headers.get("content-type") || "";
    if (!/text|html|json|xml/.test(ct)) return { ...s, accessible: false };
    const text = stripHtml(await res.text());
    return { ...s, accessible: text.length > 200, excerpt: text.slice(0, 6000) };
  } catch { return { ...s, accessible: false }; }
}

function keySentences(sources: Source[], query: string, max = 8): string[] {
  const words = query.toLowerCase().split(/\W+/).filter((w) => w.length > 3);
  const pool: { s: string; score: number; src: number }[] = [];
  sources.forEach((src, i) => {
    const text = src.excerpt || src.snippet;
    for (const s of text.split(/(?<=[.!?])\s+/)) {
      const clean = s.trim();
      if (clean.length < 60 || clean.length > 340) continue;
      const score = words.filter((w) => clean.toLowerCase().includes(w)).length;
      if (score > 0) pool.push({ s: clean, score, src: i });
    }
  });
  pool.sort((a, b) => b.score - a.score);
  const picked: string[] = []; const usedSrc = new Set<number>();
  for (const p of pool) {
    if (picked.length >= max) break;
    if (picked.some((x) => x.slice(0, 60) === p.s.slice(0, 60))) continue;
    picked.push(`${p.s} [${p.src + 1}]`); usedSrc.add(p.src);
  }
  return picked;
}

export async function runResearch(query: string, depth: string) {
  const limit = depth === "deep" ? 10 : depth === "quick" ? 4 : 7;
  const found = await webSearch(query, limit);
  const sources = await Promise.all(found.map(readSource));
  const accessible = sources.filter((s) => s.accessible);
  const findings = keySentences(sources, query);
  const hosts = [...new Set(sources.map((s) => { try { return new URL(s.url).hostname.replace(/^www\./, ""); } catch { return s.url; } }))];
  const comparison = accessible.length > 1
    ? `Sources span ${hosts.length} independent domains (${hosts.slice(0, 6).join(", ")}). ${accessible.length} of ${sources.length} pages were readable in full; findings above are drawn verbatim from those pages with numbered citations so agreements and differences can be checked at the source.`
    : `Only ${accessible.length} of ${sources.length} sources could be read in full, so cross-source comparison is limited. Snippets from the remaining sources are shown on their cards.`;
  const limitations = `Extractive synthesis (Basic mode): findings are quoted passages ranked by relevance, not model-generated analysis. ${sources.length - accessible.length} source(s) could not be accessed and are marked on their cards. Always verify time-sensitive claims at the original source.`;
  const conclusion = findings.length
    ? `The strongest evidence found for "${query}" is summarized in the ${findings.length} cited findings above, drawn from ${accessible.length} readable source(s).`
    : `No readable source contained a directly relevant passage for "${query}". The source cards below are the real search results — open them to verify manually.`;
  return { sources: sources.map(({ excerpt, ...s }) => ({ ...s, excerpt: excerpt?.slice(0, 1200) })), findings, comparison, limitations, conclusion };
}
