// ─── Importer: real problems from infoarena.ro → src/data/problems.json ─────
//
// infoarena.ro publishes its site content under CC BY-NC 2.5 (attribution,
// non-commercial reuse permitted) and, for every "arhiva educationala"
// problem, the real grader test files (grader_testN.in / grader_testN.ok)
// are downloadable without login. This script:
//
//   1. Scrapes the real statement + input/output spec + constraints + the
//      public example, and downloads the real grader tests, for every
//      problem in CATEGORY_SLUGS — infoarena's whole "arhiva educationala"
//      section (~63 problems), hand-categorized since infoarena tags them
//      only with a generic "Arhiva Educationala" label and rates all of
//      them "N/A" (no topic, no difficulty — verified by hand; infoarena's
//      topical tag search covers its full ~2300-problem archive instead,
//      with real ratings, but none of THOSE problems' tests are downloadable
//      without login, so that search can't be used to grow this list).
//   2. Asks Gemini to write a correct C++ (stdin/stdout) solution.
//   3. Compiles + runs that solution on Judge0 against every downloaded
//      test. If any test fails, it retries generation with feedback about
//      what went wrong, up to MAX_GEN_ATTEMPTS times.
//   4. Only once a solution passes ALL real tests does the problem get
//      saved — so `correct_code` in the output is verified by a real C++
//      compiler, not just Gemini's say-so.
//
// The React app never calls Gemini to invent a "correct" solution at
// runtime any more — Gemini is only used at runtime to sabotage this
// pre-verified code (bug injection / TODOs / pointer rewrite) and for
// hints. This script is the one place a "correct" solution is authored.
//
// Usage:
//   GEMINI_API_KEY=xxxx node scripts/fetchProblems.js
//   GEMINI_API_KEY=xxxx node scripts/fetchProblems.js --category=graphs
//   GEMINI_API_KEY=xxxx node scripts/fetchProblems.js --difficulty=easy --limit=5
//   GEMINI_API_KEY=xxxx node scripts/fetchProblems.js --category=graphs --slug=bfs --force
//   GEMINI_API_KEY=xxxx node scripts/fetchProblems.js --source=arhiva --limit=20
//   GEMINI_API_KEY=xxxx node scripts/fetchProblems.js --source=arhiva --slug=flip
//
// --source=arhiva walks infoarena's full archive (~2350 problems) instead.
// Those problems' grader tests can't be downloaded, so Gemini writes both the
// solution and an independent brute force; the solution must reproduce every
// public example from the statement AND agree with the brute force on a few
// extra small inputs before it's saved (weaker than real grader tests — saved
// as verification: "examples+bruteforce"). Gemini also picks the category,
// since the archive listing carries none. Problems that can't be verified are
// remembered in scripts/import-skipped.json so later runs don't re-spend
// Gemini quota on them (--retry-skipped ignores that list).
//
// Optional env vars: GEMINI_MODEL (default gemini-3.1-flash-lite),
// JUDGE0_HOST (default https://ce.judge0.com), JUDGE0_KEY (RapidAPI key).

import * as cheerio from "cheerio";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CATEGORIES } from "../src/utils/categories.js";
import { repairLineBreaks } from "../src/utils/cpp.js";
import { JudgeError, normalizeOutput, outputsMatch, runProgram } from "../src/utils/judge0.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_FILE = path.join(__dirname, "..", "src", "data", "problems.json");
const SKIP_FILE = path.join(__dirname, "import-skipped.json");

const BASE = "https://infoarena.ro";
const UA = { "User-Agent": "problem-importer/1.0 (educational, non-commercial)" };

// .env is optional; variables already set in the shell win.
const ENV_FILE = path.join(__dirname, "..", ".env");
if (fs.existsSync(ENV_FILE)) process.loadEnvFile?.(ENV_FILE);

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
// gemini-2.5-flash is capped at 20 requests/day on the free tier — far too
// low for a batch import of dozens of problems (each needing 1+ calls, plus
// retries). gemini-3.1-flash-lite has a 500 RPD free-tier quota instead.
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.1-flash-lite";
const JUDGE0 = { host: process.env.JUDGE0_HOST, key: process.env.JUDGE0_KEY };

const MAX_TESTS_PER_PROBLEM = 10; // how many grader_test*.in files to look at
const MAX_TEST_CHARS = 4000;      // skip tests bigger than this (performance/stress tests, not for this app)
const MAX_KEPT_TESTS = 6;         // stop once we have this many usable small tests
const MAX_GEN_ATTEMPTS = 4;
const ARCHIVE_DEFAULT_LIMIT = 10; // --source=arhiva without --limit: don't burn a day's Gemini quota by accident
const MAX_EXTRA_INPUTS = 5;       // brute-force cross-check inputs per archive problem

// Every infoarena.ro problem with grader tests downloadable without login —
// verified by hand: infoarena carries a general topical tag search
// (/cauta-probleme?tag_id[]=N, e.g. 58="Programare dinamica", 46="Grafuri")
// covering its whole ~2300-problem archive with real 1-5 star ratings, BUT
// those problems' ?action=download redirects instead of serving the file
// (tested 5/5 general-archive problems, e.g. tag 58 alone lists 259 "dp"
// problems — none downloadable). The ONLY problems whose tests download are
// the ~63 in the curated "arhiva educationala" section — and those carry
// exactly one tag, the generic "Arhiva Educationala" (id 824), never a
// topical one, and their own rating is "N/A" for all 63 (verified by hand
// too). So infoarena gives us neither a bigger searchable pool nor a real
// per-problem difficulty for the problems we can actually use — topic and
// difficulty below are still our own judgment, now covering the full real
// list instead of a partial hand-picked one. Cross-checked at runtime
// against the live /arhiva-educationala listing (see fetchArhivaEducationalaSlugs)
// so a slug infoarena removes gets skipped and one it adds gets a warning
// instead of either silently breaking or being silently invisible.
const CATEGORY_SLUGS = {
  graphs: {
    bfs: "easy", dfs: "easy",
    dijkstra: "medium", royfloyd: "medium", sortaret: "medium", apm: "medium", bellmanford: "medium",
    ctc: "hard", biconex: "hard", maxflow: "hard", cuplaj: "hard", ciclueuler: "hard", "2sat": "hard", cmcm: "hard", fmcm: "hard",
  },
  trees: {
    disjoint: "easy",
    arbint: "medium", aib: "medium", rmq: "medium", darb: "medium",
    lca: "hard", heavypath: "hard", abce: "hard",
  },
  dp: {
    ssm: "easy", rucsac: "medium",
    cmlsc: "medium", scmax: "medium", kfib: "medium",
    podm: "hard", hamilton: "hard", stirling: "hard",
  },
  math: {
    euclid2: "easy", ciur: "easy", lgput: "easy", nim: "easy", elmaj: "easy",
    euclid3: "medium", inversmodular: "medium", ssnd: "medium", aria: "medium",
    pinex: "hard", gauss: "hard", cmap: "hard", infasuratoare: "hard",
  },
  strings: {
    strmatch: "medium", hashuri: "medium", trie: "medium",
    ahocorasick: "hard",
  },
  data_structures: {
    deque: "easy",
    heapuri: "medium", sdo: "medium", evaluare: "medium", huffman: "medium",
    mergeheap: "hard",
  },
  sortare: {
    algsort: "easy", interclas: "easy",
    radixsort: "medium",
  },
  backtracking: {
    permutari: "easy", combinari: "easy", submultimi: "easy",
    damesah: "medium",
  },
  binary_search: {
    cautbin: "easy", cbinteractiv: "medium",
  },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ─── infoarena.ro scraping ────────────────────────────────────────────────

// infoarena mixes ş/ţ (cedilla, U+015F/U+0163) with ș/ț (comma, U+0219/U+021B),
// and many pages have no diacritics at all — compare headers diacritic-blind.
const foldRo = (s) =>
  s.toLowerCase()
    .replace(/[șş]/g, "s").replace(/[țţ]/g, "t")
    .replace(/[ăâ]/g, "a").replace(/î/g, "i")
    .replace(/\s+/g, " ").trim();

const cleanLines = (s) =>
  s.split("\n").map((l) => l.replace(/[ \t ]+/g, " ").trim()).filter(Boolean).join("\n");

const LATEX_SYMBOLS = {
  le: "≤", leq: "≤", ge: "≥", geq: "≥", ne: "≠", neq: "≠", lt: "<", gt: ">",
  cap: "∩", cup: "∪", bigcap: "⋂", bigcup: "⋃", in: "∈", notin: "∉", subset: "⊂", subseteq: "⊆",
  cdot: "·", times: "×", div: "÷", pm: "±", ldots: "…", dots: "…", cdots: "⋯", vdots: "⋮",
  sum: "Σ", prod: "Π", infty: "∞", equiv: "≡", approx: "≈", to: "→", rightarrow: "→", leftarrow: "←",
  Rightarrow: "⇒", Leftrightarrow: "⇔", forall: "∀", exists: "∃", lfloor: "⌊", rfloor: "⌋", lceil: "⌈", rceil: "⌉",
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", lambda: "λ", mu: "μ", pi: "π",
  sigma: "σ", phi: "φ", omega: "ω", Delta: "Δ", Sigma: "Σ", Pi: "Π", Omega: "Ω", bmod: "mod",
};

// infoarena renders formulas as <img src=".../latex/..." alt="<LaTeX source>">.
// Dropping them loses the core of some statements (e.g. "N^P mod 1999999973"),
// so turn the LaTeX into readable plain text with Unicode math symbols.
function latexToText(src) {
  let s = src.replace(/\\\{/g, "").replace(/\\\}/g, "");
  s = s.replace(/\\[[\]()]/g, " "); // \[ \] \( \) math delimiters
  s = s.replace(/\\begin\{[a-zA-Z]*matrix\}/g, "[").replace(/\\end\{[a-zA-Z]*matrix\}/g, "]");
  s = s.replace(/\\begin\{array\}\s*\{[^{}]*\}/g, "[").replace(/\\end\{array\}/g, "]");
  s = s.replace(/\\(?:begin|end)\{[a-zA-Z*]+\}/g, " ");
  s = s.replace(/\\\\/g, "; ").replace(/&/g, " ");
  s = s.replace(/\\(?:displaystyle|textstyle|left|right|limits|nolimits|big|Big|bigg|Bigg|quad|qquad)(?![a-zA-Z])/g, " ");
  s = s.replace(/\\[,;:! ]/g, " ");
  s = s.replace(/\\(?:text|mathrm|textrm|mbox|mathbf|textbf|mathit|emph|operatorname)\s*\{([^{}]*)\}/g, "$1");
  for (let i = 0; i < 6; i++) {
    const before = s;
    s = s.replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, "($1)/($2)");
    s = s.replace(/\\sqrt\s*\{([^{}]*)\}/g, "√($1)");
    s = s.replace(/\\pmod\s*\{([^{}]*)\}/g, " (mod $1)");
    s = s.replace(/([_^])\s*\{([^{}]*)\}/g, (_, op, g) => (/^\w+$/.test(g.trim()) ? op + g.trim() : `${op}(${g.trim()})`));
    if (s === before) break;
  }
  s = s.replace(/\\([a-zA-Z]+)/g, (_, name) => LATEX_SYMBOLS[name] ?? name);
  s = s.replace(/[{}]/g, "").replace(//g, "{").replace(//g, "}");
  return s.replace(/\s+/g, " ").trim();
}

// cheerio's .text() flattens "10<sup>9</sup>" into "109", silently turning a
// 10^9 constraint into 109. Keep exponents/indices, formulas, line breaks and
// list items.
function richText($, node) {
  // Wrap the clone so find() also reaches the node itself: display formulas
  // are often a bare <img> between paragraphs, not nested inside one.
  const c = $("<div>").append($(node).clone());
  const asText = (s) => $("<span>").text(s);
  c.find("img").each((_, el) => {
    const alt = ($(el).attr("alt") || "").trim();
    if (alt && /\/latex\//.test($(el).attr("src") || "")) $(el).replaceWith(asText(latexToText(alt)));
    else $(el).remove();
  });
  c.find("sup").each((_, el) => { $(el).replaceWith(asText(`^${$(el).text()}`)); });
  c.find("sub").each((_, el) => { $(el).replaceWith(asText(`_${$(el).text()}`)); });
  c.find("br").each((_, el) => { $(el).replaceWith("\n"); });
  c.find("li").each((_, el) => { $(el).prepend("• ").append("\n"); });
  return cleanLines(c.text());
}

const headerMatches = ($, el, prefixes) => {
  const t = foldRo($(el).text());
  return prefixes.some((p) => t.startsWith(p));
};

function sectionText($, prefixes) {
  const h2 = $("#main h2").filter((_, el) => headerMatches($, el, prefixes)).first();
  if (!h2.length) return "";
  const parts = [];
  let node = h2.next();
  while (node.length && !node.is("h2")) {
    if (node.is("table")) break;
    const t = richText($, node);
    if (t) parts.push(t);
    node = node.next();
  }
  return parts.join("\n");
}

// Paragraphs between the title and the first <h2>. On some problems this is
// the whole statement (no "Cerinta" section); on others it's the setup that
// defines the variables ("Se considera un graf orientat cu N varfuri...")
// which the "Cerinta" section alone doesn't repeat.
function leadingParagraphs($) {
  const h1 = $("#main h1").first();
  if (!h1.length) return "";
  const parts = [];
  let node = h1.next();
  while (node.length && !node.is("h2")) {
    if (!node.is("table") && !node.is(".macroMessage, .banner, #comentarii")) {
      const t = richText($, node);
      if (t) parts.push(t);
    }
    node = node.next();
  }
  return parts.join("\n");
}

function parseExamples($) {
  const h2 = $("#main h2").filter((_, el) => headerMatches($, el, ["exempl"])).first();
  if (!h2.length) return [];
  const examples = [];
  let node = h2.next();
  while (node.length && !node.is("h2")) {
    if (node.is("table")) {
      node.find("tr").each((_, tr) => {
        const tds = $(tr).find("td");
        if (tds.length >= 2) {
          const input = richText($, tds[0]);
          const output = richText($, tds[1]);
          if (input && output) examples.push({ input, output });
        }
      });
    }
    node = node.next();
  }
  return examples;
}

// infoarena problems use file I/O (x.in / x.out). This app's Judge0 runner
// uses stdin/stdout, and Gemini is instructed to always write stdin/stdout
// code — so we reword statement mentions of the specific filenames to avoid
// confusing students with file names that don't exist in the sandbox.
function normalizeIOMentions(text, inFile, outFile) {
  if (!text) return text;
  let t = text;
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const S = "[sșş]";
  const IN = "(?:(?<![\\wăâîșşțţ])[IÎiî]n\\s+)?"; // optional leading "In"/"În", not mid-word
  const reword = (base) => (m) => {
    const r = /^[IÎiî]n\s/.test(m) ? `la ${base}` : base;
    return /^[A-ZÎ]/.test(m) ? r[0].toUpperCase() + r.slice(1) : r;
  };
  if (inFile) {
    t = t.replace(new RegExp(`${IN}[Ff]i${S}ierul(?:\\s+de\\s+intrare)?\\s+${esc(inFile)}`, "g"), reword("intrarea standard (stdin)"));
    t = t.replace(new RegExp(esc(inFile), "g"), "stdin");
  }
  if (outFile) {
    t = t.replace(new RegExp(`${IN}[Ff]i${S}ierul(?:\\s+de\\s+ie${S}ire)?\\s+${esc(outFile)}`, "g"), reword("ieșirea standard (stdout)"));
    t = t.replace(new RegExp(esc(outFile), "g"), "stdout");
  }
  // Genitive ("a fişierului de ieşire stdout") and mentions without a filename
  // ("...din fisierul de intrare").
  t = t.replace(new RegExp(`[Ff]i${S}ierului\\s+de\\s+intrare(?:\\s+stdin)?`, "g"), "intrării standard");
  t = t.replace(new RegExp(`[Ff]i${S}ierului\\s+de\\s+ie${S}ire(?:\\s+stdout)?`, "g"), "ieșirii standard");
  t = t.replace(new RegExp(`${IN}[Ff]i${S}ierul\\s+de\\s+intrare`, "g"), reword("intrarea standard"));
  t = t.replace(new RegExp(`${IN}[Ff]i${S}ierul\\s+de\\s+ie${S}ire`, "g"), reword("ieșirea standard"));
  return t;
}

// The info table is <td>Fişierul intrare/ieşire:</td><td>bfs.in, bfs.out</td>...;
// cheerio's table .text() glues cells together ("bfs.outSursă"), so read the
// cell after the label instead of regex-matching the flattened text.
function ioFileNames($) {
  const tds = $(".wiki_text_block table").first().find("td").toArray();
  const i = tds.findIndex((td) => foldRo($(td).text()).startsWith("fisierul intrare/iesire"));
  if (i === -1 || !tds[i + 1]) return [];
  return $(tds[i + 1]).text().split(",").map((s) => s.trim()).filter(Boolean);
}

async function fetchProblemStatement(slug) {
  const url = `${BASE}/problema/${slug}`;
  const resp = await fetch(url, { headers: UA });
  if (!resp.ok) throw new Error(`HTTP ${resp.status} la ${url}`);
  const html = await resp.text();
  const $ = cheerio.load(html);

  const title = $("#main h1").first().text().trim().replace(/\s+/g, " ") || $("title").first().text().trim();
  const [inFile, outFile] = ioFileNames($);

  const rawStatement = [leadingParagraphs($), sectionText($, ["cerint"])].filter(Boolean).join("\n\n");
  const statement = normalizeIOMentions(rawStatement, inFile, outFile);
  const inputSpec = normalizeIOMentions(sectionText($, ["date de intrare"]), inFile, outFile);
  const outputSpec = normalizeIOMentions(sectionText($, ["date de iesire"]), inFile, outFile);
  const constraints = normalizeIOMentions(sectionText($, ["restrictii"]), inFile, outFile);
  const examples = parseExamples($);

  if (!title || !statement) throw new Error(`Nu am putut extrage enunțul pentru "${slug}"`);
  return { title, statement, inputSpec, outputSpec, constraints, examples, sourceUrl: url };
}

async function fetchRealTests(slug) {
  const listUrl = `${BASE}/problema/${slug}?action=attach-list`;
  const resp = await fetch(listUrl, { headers: UA });
  if (!resp.ok) return [];
  const html = await resp.text();
  const inFiles = [...new Set([...html.matchAll(/file=([\w.]+\.in)\b/g)].map((m) => m[1]))].slice(0, MAX_TESTS_PER_PROBLEM);

  const tests = [];
  for (const inFile of inFiles) {
    if (tests.length >= MAX_KEPT_TESTS) break; // enough small tests already — stop downloading
    const okFile = inFile.replace(/\.in$/, ".ok");
    const inUrl = `${BASE}/problema/${slug}?action=download&file=${inFile}&safe_only=false`;
    const okUrl = `${BASE}/problema/${slug}?action=download&file=${okFile}&safe_only=false`;
    try {
      const [inR, okR] = await Promise.all([fetch(inUrl, { headers: UA }), fetch(okUrl, { headers: UA })]);
      if (inR.ok && okR.ok) {
        const input = (await inR.text()).trim();
        const expected = (await okR.text()).trim();
        // Later grader tests on infoarena are usually large performance/stress
        // tests (N up to 100k+) meant for a real judge, not for a student to
        // read in a browser UI or for us to ship inside the JS bundle — some
        // reach 10+ MB. Keep only reasonably-sized correctness tests.
        if (input && expected && input.length <= MAX_TEST_CHARS && expected.length <= MAX_TEST_CHARS) {
          tests.push({ input, expected });
        }
      }
    } catch {
      // skip this pair, keep going
    }
    await sleep(250); // good citizen — infoarena is a small free community judge
  }
  return tests;
}

// Live cross-check against infoarena's own "arhiva educationala" listing —
// the ~63 problems there are the only ones whose grader tests download
// without login (everything else's ?action=download redirects back to the
// problem page instead of serving the file — verified by hand). We still
// hand-pick category/difficulty in CATEGORY_SLUGS above since infoarena
// tags these with only a generic "Arhiva Educationala" label (never a
// topical one) and rates every single one "N/A" — but this fetch means a
// slug infoarena quietly removes gets skipped instead of failing loudly,
// and one it adds shows up as a warning instead of staying invisible.
let arhivaEducationalaSlugsCache = null;
async function fetchArhivaEducationalaSlugs() {
  if (arhivaEducationalaSlugsCache) return arhivaEducationalaSlugsCache;
  const slugs = new Set();
  for (let page = 0; page < 10; page++) {
    const url = `${BASE}/arhiva-educationala?display_entries=50&first_entry=${page * 50}`;
    let html;
    try {
      const resp = await fetch(url, { headers: UA });
      if (!resp.ok) break;
      html = await resp.text();
    } catch {
      break;
    }
    const $ = cheerio.load(html);
    const links = $('a[href^="/problema/"]');
    if (!links.length) break;
    let added = 0;
    links.each((_, el) => {
      const slug = ($(el).attr("href") || "").replace("/problema/", "").trim().toLowerCase();
      if (slug && !slugs.has(slug)) {
        slugs.add(slug);
        added++;
      }
    });
    if (added === 0) break; // last page (or empty) — links repeat, nothing new
    await sleep(300);
  }
  arhivaEducationalaSlugsCache = slugs;
  return slugs;
}

// One-time heads-up (not per-category, to avoid repeating it 9x in a full
// run) about arhiva-educationala slugs that aren't in CATEGORY_SLUGS yet —
// infoarena occasionally adds problems to the section.
let warnedUncategorized = false;
function warnUncategorizedSlugs(downloadable) {
  if (warnedUncategorized) return;
  warnedUncategorized = true;
  const known = new Set(Object.values(CATEGORY_SLUGS).flatMap((s) => Object.keys(s)));
  const unknown = [...downloadable].filter((slug) => !known.has(slug));
  if (unknown.length) {
    console.warn(`Sluguri noi în arhiva educațională, necategorizate încă (adaugă-le manual în CATEGORY_SLUGS): ${unknown.join(", ")}\n`);
  }
}

// Candidates for `category`: every CATEGORY_SLUGS entry not already imported
// and still actually listed on infoarena's arhiva-educationala page (a slug
// infoarena has since removed/renamed would otherwise scrape/download-fail
// noisily for no reason).
async function getCategoryPool(category, alreadyImported) {
  const known = CATEGORY_SLUGS[category] || {};
  const downloadable = await fetchArhivaEducationalaSlugs();
  warnUncategorizedSlugs(downloadable);
  const pool = [];
  for (const [slug, difficulty] of Object.entries(known)) {
    if (alreadyImported.has(slug)) continue;
    if (!downloadable.has(slug)) {
      console.warn(`[${category}/${slug}] nu mai apare în arhiva educațională infoarena — sărit.`);
      continue;
    }
    pool.push({ category, slug, difficulty });
  }
  return pool;
}

// ─── Gemini (Node-side; standalone, no localStorage/browser APIs here) ────

const CODE_SCHEMA = { type: "OBJECT", properties: { code: { type: "STRING" } }, required: ["code"] };

// Thrown when Gemini keeps answering 429 — usually the free-tier daily quota.
// Every later problem would fail the same way, so callers stop the run
// instead of counting it as one problem's generation failure.
class QuotaError extends Error {}

async function callGemini(prompt, { schema, temp = 0.3, maxTokens = 4096 } = {}) {
  if (!GEMINI_API_KEY) throw new Error("Setează GEMINI_API_KEY în mediu.");
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
  const generationConfig = { temperature: temp, maxOutputTokens: maxTokens };
  if (schema) {
    generationConfig.responseMimeType = "application/json";
    generationConfig.responseSchema = schema;
    // Thinking tokens count against maxOutputTokens and can eat the whole
    // budget before the visible JSON is written, truncating it mid-string.
    generationConfig.thinkingConfig = { thinkingBudget: 0 };
  }

  let rateLimited = false;
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_API_KEY },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig }),
    });
    if (r.ok) {
      rateLimited = false;
      const d = await r.json();
      const t = (d.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || "").join("");
      if (t) return t;
    } else if (r.status === 429) {
      rateLimited = true;
      const wait = 3000 * (attempt + 1);
      console.warn(`  Gemini rate limit, reîncerc în ${wait}ms...`);
      await sleep(wait);
      continue;
    } else {
      const body = await r.text().catch(() => "");
      throw new Error(`Gemini HTTP ${r.status}: ${body.slice(0, 200)}`);
    }
    await sleep(1000);
  }
  if (rateLimited) throw new QuotaError("Gemini a răspuns 429 (rate limit / cotă epuizată) de 3 ori la rând");
  throw new Error("Gemini a returnat un răspuns gol de 3 ori.");
}

async function generateCorrectCode(problem, feedback) {
  const ex = problem.examples[0];
  const prompt = `Ești un programator expert în concursuri de informatică. Ai enunțul complet al unei probleme reale (arhiva educațională infoarena.ro).

Titlu: ${problem.title}
Cerință: ${problem.statement}
Date de intrare: ${problem.inputSpec}
Date de ieșire: ${problem.outputSpec}
Restricții: ${problem.constraints}
${ex ? `Exemplu — Input:\n${ex.input}\nOutput:\n${ex.output}` : ""}
${feedback ? `\nATENȚIE: o încercare anterioară a eșuat: ${feedback}\nVerifică ÎNTÂI dacă e o problemă de FORMAT DE IEȘIRE (ai afișat altceva/mai mult decât exemplul de mai sus, chiar dacă rezultatul calculat intern e corect) înainte să suspectezi algoritmul. Corectează greșeala.` : ""}

Scrie o soluție C++ COMPLET CORECTĂ și eficientă (respectă restricțiile de timp/memorie din enunț).
OBLIGATORIU: citește de la stdin (cin) și scrie la stdout (cout) — NU folosi fopen/ifstream/ofstream/fișiere, chiar dacă enunțul menționează fișiere.
FORMAT DE IEȘIRE STRICT: reproduce EXACT structura exemplului de mai sus — același număr de linii, aceleași valori (nu doar valori "echivalente"). Dacă enunțul/exemplul cere doar un număr sau un flag (ex: "există sau nu", "câte sunt"), afișează STRICT acel număr/flag — NU afișa în plus lista, structura sau elementele găsite, chiar dacă le-ai calculat ca pas intermediar.
Stil de concurs: #include <bits/stdc++.h>, using namespace std;. Fără comentarii inutile.
FORMATARE OBLIGATORIE: cod normal, indentat, cu instrucțiuni pe linii separate — NU pune tot codul pe o singură linie. #include-ul TREBUIE să fie singur pe prima linie, urmat de o linie nouă reală, altfel codul nu compilează.
Răspunde STRICT în formatul JSON cerut.`;

  const raw = await callGemini(prompt, { schema: CODE_SCHEMA, temp: 0.2, maxTokens: 8192 });
  const parsed = JSON.parse(raw);
  if (!parsed.code || !parsed.code.includes("#include")) throw new Error("Gemini nu a returnat cod C++ valid.");
  return repairLineBreaks(parsed.code);
}

// ─── Judge0 (Node-side) ─────────────────────────────────────────────────────

// JudgeError (outage, rate limit, judge fault) propagates: it says nothing
// about the solution, so it must not count as a failed attempt.
async function judge0Run(code, input) {
  const r = await runProgram(JUDGE0, code, input);
  if (r.verdict === "OK") return { ok: true, output: r.output };
  const label = { CE: "eroare compilare", TLE: "time limit exceeded", RE: "runtime error" }[r.verdict];
  return { ok: false, error: r.error ? `${label}: ${r.error}` : label };
}

async function verifyOnJudge0(code, tests, checker) {
  for (const t of tests) {
    const res = await judge0Run(code, t.input);
    if (!res.ok) return { ok: false, reason: `test "${t.input.slice(0, 40).replace(/\n/g, " ")}" → ${res.error}` };
    if (!outputsMatch(res.output, t.expected, checker)) {
      return {
        ok: false,
        reason: `test "${t.input.slice(0, 40).replace(/\n/g, " ")}" → aștept "${normalizeOutput(t.expected).slice(0, 60)}", primit "${normalizeOutput(res.output).slice(0, 60)}"`,
      };
    }
    await sleep(300); // public Judge0 instance — be gentle
  }
  return { ok: true };
}

// ─── Pipeline ────────────────────────────────────────────────────────────────

// Problems that accept any of several valid outputs ("Daca exista mai multe
// solutii se poate afisa oricare") need a custom checker; an exact-diff judge
// would mark a correct but different answer as wrong.
const MULTI_ANSWER_RE = /mai multe solu[tțţ]ii|oricare dintre solu[tțţ]ii/i;

// "Pot fi afișate în orice ordine": one answer, listed in any order. The app's
// "unordered" checker handles that.
const ANY_ORDER_RE = /(?:orice|oricare)\s+ordine/i;
const checkerFor = (meta) => (ANY_ORDER_RE.test(meta.outputSpec) ? { checker: "unordered" } : {});

async function buildProblem(category, slug, difficulty) {
  console.log(`[${category}/${slug}] scraping infoarena...`);
  const meta = await fetchProblemStatement(slug);
  if (MULTI_ANSWER_RE.test([meta.statement, meta.outputSpec, meta.constraints].join(" "))) {
    console.warn(`[${category}/${slug}] acceptă mai multe răspunsuri corecte (ar necesita checker) — SKIP.`);
    return null;
  }
  const tests = await fetchRealTests(slug);
  if (tests.length < 2) {
    console.warn(`[${category}/${slug}] doar ${tests.length} teste reale găsite — SKIP.`);
    return null;
  }
  console.log(`[${category}/${slug}] ${tests.length} teste reale descărcate. Generez soluția corectă...`);

  let feedback = null;
  for (let attempt = 1; attempt <= MAX_GEN_ATTEMPTS; attempt++) {
    let code;
    try {
      code = await generateCorrectCode(meta, feedback);
    } catch (e) {
      if (e instanceof QuotaError) throw e;
      feedback = e.message;
      console.warn(`[${category}/${slug}] generare eșuată (${attempt}/${MAX_GEN_ATTEMPTS}): ${e.message}`);
      continue;
    }

    console.log(`[${category}/${slug}] verific soluția pe Judge0 (încercarea ${attempt}/${MAX_GEN_ATTEMPTS})...`);
    const verdict = await verifyOnJudge0(code, tests, checkerFor(meta).checker);
    if (verdict.ok) {
      console.log(`[${category}/${slug}] ✓ verificată pe toate cele ${tests.length} teste reale.`);
      return {
        id: slug,
        title: meta.title,
        category,
        difficulty,
        statement: meta.statement,
        inputSpec: meta.inputSpec,
        outputSpec: meta.outputSpec,
        constraints: meta.constraints,
        examples: meta.examples,
        tests: tests.map((t) => ({ ...t, verifiedByCompiler: true })),
        correct_code: code,
        ...checkerFor(meta),
        verification: "grader",
        sourceUrl: meta.sourceUrl,
        sourceLicense: "CC BY-NC 2.5 — infoarena.ro",
        importedAt: new Date().toISOString(),
      };
    }
    feedback = verdict.reason;
    console.warn(`[${category}/${slug}] eșuat: ${verdict.reason}`);
  }

  console.warn(`[${category}/${slug}] nu am obținut o soluție corectă în ${MAX_GEN_ATTEMPTS} încercări — SKIP.`);
  return null;
}

// ─── Full archive (--source=arhiva) ─────────────────────────────────────────

const ARCHIVE_CATEGORY_IDS = CATEGORIES.map((c) => c.id);
const CATEGORY_GUIDE = CATEGORIES.map((c) => `- ${c.id}: ${c.name} (${c.description})`).join("\n");

// A missing file is an empty start. An unreadable one stops the run: treating
// it as empty would overwrite the whole catalog with this run's few problems.
function readJson(file, fallback) {
  if (!fs.existsSync(file)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    throw new Error(`${path.relative(process.cwd(), file)} nu e JSON valid (${e.message}). Repară-l sau restaurează-l din git înainte de import.`);
  }
}

const loadSkipped = () => readJson(SKIP_FILE, {});

function saveSkipped(skipped) {
  fs.writeFileSync(SKIP_FILE, JSON.stringify(skipped, null, 2), "utf8");
}

function writeCatalog(byId) {
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify([...byId.values()], null, 2), "utf8");
}

// Walks /arhiva page by page (50 per page, ~48 pages) only as far as needed to
// collect `limit` slugs not in `exclude`. Stops when a page brings nothing
// unseen (past the last page infoarena may repeat or return an empty table).
async function collectArchiveCandidates(limit, exclude) {
  const out = [];
  const seen = new Set();
  for (let page = 0; page < 100 && out.length < limit; page++) {
    const url = `${BASE}/arhiva?display_entries=50&first_entry=${page * 50}`;
    const resp = await fetch(url, { headers: UA });
    if (!resp.ok) throw new Error(`HTTP ${resp.status} la ${url}`);
    const $ = cheerio.load(await resp.text());
    let fresh = 0;
    $('td.task a[href^="/problema/"]').each((_, el) => {
      const slug = ($(el).attr("href") || "").replace("/problema/", "").trim().toLowerCase();
      if (!slug || seen.has(slug)) return;
      seen.add(slug);
      fresh++;
      if (!exclude.has(slug) && out.length < limit) {
        exclude.add(slug);
        out.push(slug);
      }
    });
    if (fresh === 0) break;
    await sleep(300);
  }
  return out;
}

const ARCHIVE_SCHEMA = {
  type: "OBJECT",
  properties: {
    category: { type: "STRING", enum: ARCHIVE_CATEGORY_IDS },
    difficulty: { type: "STRING", enum: ["easy", "medium", "hard"] },
    code: { type: "STRING" },
    brute_code: { type: "STRING" },
    extra_inputs: { type: "ARRAY", items: { type: "STRING" } },
  },
  required: ["category", "difficulty", "code", "brute_code", "extra_inputs"],
};

// One Gemini call per attempt does everything (classify + solve + brute force
// + extra inputs) — the free tier's daily request quota is the bottleneck.
async function generateArchiveSolution(problem, feedback) {
  const examples = problem.examples
    .map((ex, i) => `Exemplul ${i + 1} — Input:\n${ex.input}\nOutput:\n${ex.output}`)
    .join("\n\n");
  const prompt = `Ești un programator expert în concursuri de informatică. Ai enunțul complet al unei probleme reale de pe infoarena.ro.

Titlu: ${problem.title}
Cerință: ${problem.statement}
Date de intrare: ${problem.inputSpec}
Date de ieșire: ${problem.outputSpec}
Restricții: ${problem.constraints}

${examples}
${feedback ? `\nATENȚIE: o încercare anterioară a eșuat: ${feedback}\nVerifică ÎNTÂI formatul de ieșire, apoi algoritmul. Corectează greșeala.` : ""}

Răspunde cu un obiect JSON cu:
1. "category" — categoria care descrie cel mai bine TEHNICA principală de rezolvare (exact unul dintre id-uri):
${CATEGORY_GUIDE}
2. "difficulty" — cât de grea e problema pentru un elev de liceu: "easy" (implementare directă, bucle/condiții simple), "medium" (un algoritm standard cunoscut), "hard" (algoritmi avansați sau observații netriviale).
3. "code" — soluția C++ COMPLET CORECTĂ și eficientă (respectă restricțiile de timp/memorie).
4. "brute_code" — o a doua soluție C++, SEPARATĂ și cât mai simplă (forță brută / căutare exhaustivă), scrisă independent de "code": corectitudine înaintea vitezei, trebuie să meargă doar pe input-uri mici.
5. "extra_inputs" — ${MAX_EXTRA_INPUTS} input-uri NOI și MICI (ex: N ≤ 8, valori mici), perfect valide conform "Date de intrare" și restricțiilor, incluzând cazuri limită. Doar input-ul, fără output.

OBLIGATORIU pentru ambele programe: citește de la stdin (cin) și scrie la stdout (cout) — NU folosi fișiere, chiar dacă enunțul menționează fișiere.
FORMAT DE IEȘIRE STRICT: reproduce EXACT structura exemplelor — afișează doar ce cere enunțul, nimic în plus.
Stil de concurs: #include <bits/stdc++.h>, using namespace std;. Cod indentat, instrucțiuni pe linii separate, fiecare #include singur pe linia lui.`;

  const raw = await callGemini(prompt, { schema: ARCHIVE_SCHEMA, temp: 0.2, maxTokens: 12288 });
  const parsed = JSON.parse(raw);
  if (!parsed.code?.includes("#include") || !parsed.brute_code?.includes("#include")) {
    throw new Error("Gemini nu a returnat ambele programe C++.");
  }
  return {
    category: ARCHIVE_CATEGORY_IDS.includes(parsed.category) ? parsed.category : "diverse",
    difficulty: ["easy", "medium", "hard"].includes(parsed.difficulty) ? parsed.difficulty : "medium",
    code: repairLineBreaks(parsed.code),
    bruteCode: repairLineBreaks(parsed.brute_code),
    extraInputs: (parsed.extra_inputs || []).map((s) => String(s).trim()).filter(Boolean),
  };
}

// Runs both programs on each extra input. The brute force failing (TLE, crash,
// no output) just drops that input — it only has to handle small cases — but
// the real solution crashing or disagreeing with it fails the attempt.
async function crossCheck(code, bruteCode, inputs, checker) {
  const agreed = [];
  const unique = [...new Set(inputs)].filter((s) => s.length <= MAX_TEST_CHARS).slice(0, MAX_EXTRA_INPUTS);
  for (const input of unique) {
    const brute = await judge0Run(bruteCode, input);
    await sleep(300);
    const expected = brute.ok ? normalizeOutput(brute.output) : "";
    if (!expected) continue;
    const main = await judge0Run(code, input);
    await sleep(300);
    const shown = input.slice(0, 40).replace(/\n/g, " ");
    if (!main.ok) return { ok: false, reason: `input suplimentar "${shown}" → soluția: ${main.error}` };
    const got = normalizeOutput(main.output);
    if (!outputsMatch(got, expected, checker)) {
      return { ok: false, reason: `input suplimentar "${shown}" → soluția dă "${got.slice(0, 60)}", forța brută dă "${expected.slice(0, 60)}"` };
    }
    if (got.length <= MAX_TEST_CHARS) agreed.push({ input, expected: got });
  }
  return { ok: true, agreed };
}

// { problem } on success; { skip: reason } for a deterministic failure worth
// remembering so later runs don't retry it. Gemini/Judge0 transport errors are
// thrown instead — those may well succeed next time.
async function buildArchiveProblem(slug) {
  const tag = `[arhiva/${slug}]`;
  console.log(`${tag} scraping infoarena...`);
  let meta;
  try {
    meta = await fetchProblemStatement(slug);
  } catch (e) {
    return { skip: `enunț: ${e.message}` };
  }
  if (MULTI_ANSWER_RE.test([meta.statement, meta.outputSpec, meta.constraints].join(" "))) {
    return { skip: "acceptă mai multe răspunsuri corecte (ar necesita checker)" };
  }
  const examples = meta.examples.filter((ex) => ex.input.length <= MAX_TEST_CHARS && ex.output.length <= MAX_TEST_CHARS);
  if (!examples.length) return { skip: "niciun exemplu utilizabil în enunț" };
  const exampleTests = examples.map((ex) => ({ input: ex.input, expected: ex.output }));
  console.log(`${tag} "${meta.title}" — ${examples.length} exemple. Generez soluție + forță brută...`);

  let feedback = null;
  let reachedVerification = false;
  for (let attempt = 1; attempt <= MAX_GEN_ATTEMPTS; attempt++) {
    let gen;
    try {
      gen = await generateArchiveSolution({ ...meta, examples }, feedback);
    } catch (e) {
      if (e instanceof QuotaError) throw e;
      feedback = e.message;
      console.warn(`${tag} generare eșuată (${attempt}/${MAX_GEN_ATTEMPTS}): ${e.message}`);
      continue;
    }
    reachedVerification = true;
    console.log(`${tag} verific pe Judge0 (încercarea ${attempt}/${MAX_GEN_ATTEMPTS}, Gemini zice: ${gen.category}/${gen.difficulty})...`);

    let verdict = await verifyOnJudge0(gen.code, exampleTests, checkerFor(meta).checker);
    if (!verdict.ok) {
      feedback = `soluția principală, pe exemplele din enunț: ${verdict.reason}`;
      console.warn(`${tag} eșuat: ${feedback}`);
      continue;
    }
    verdict = await verifyOnJudge0(gen.bruteCode, exampleTests, checkerFor(meta).checker);
    if (!verdict.ok) {
      feedback = `forța brută, pe exemplele din enunț: ${verdict.reason}`;
      console.warn(`${tag} eșuat: ${feedback}`);
      continue;
    }
    const cross = await crossCheck(gen.code, gen.bruteCode, gen.extraInputs, checkerFor(meta).checker);
    if (!cross.ok) {
      feedback = cross.reason;
      console.warn(`${tag} eșuat: ${feedback}`);
      continue;
    }
    if (!cross.agreed.length) {
      feedback = "niciun input suplimentar n-a putut fi verificat (forța brută a eșuat pe toate) — dă input-uri mai mici și perfect valide";
      console.warn(`${tag} eșuat: ${feedback}`);
      continue;
    }

    console.log(`${tag} ✓ ${examples.length} exemple + ${cross.agreed.length} input-uri verificate încrucișat → ${gen.category}/${gen.difficulty}`);
    return {
      problem: {
        id: slug,
        title: meta.title,
        category: gen.category,
        difficulty: gen.difficulty,
        statement: meta.statement,
        inputSpec: meta.inputSpec,
        outputSpec: meta.outputSpec,
        constraints: meta.constraints,
        examples: meta.examples,
        tests: [
          ...exampleTests.map((t) => ({ ...t, verifiedByCompiler: true, source: "example" })),
          ...cross.agreed.map((t) => ({ ...t, verifiedByCompiler: true, source: "crosscheck" })),
        ],
        correct_code: gen.code,
        ...checkerFor(meta),
        verification: "examples+bruteforce",
        sourceUrl: meta.sourceUrl,
        sourceLicense: "CC BY-NC 2.5 — infoarena.ro",
        importedAt: new Date().toISOString(),
      },
    };
  }
  if (!reachedVerification) throw new Error(`generarea Gemini a eșuat de ${MAX_GEN_ATTEMPTS} ori: ${feedback}`);
  return { skip: `nicio soluție verificată în ${MAX_GEN_ATTEMPTS} încercări (ultima: ${feedback})` };
}

async function importArchive(args, byId) {
  const force = !!args.force;
  const skipped = loadSkipped();
  const limit = parseLimit(args.limit, ARCHIVE_DEFAULT_LIMIT);
  if (args.category || args.difficulty) {
    console.warn("--category/--difficulty sunt ignorate cu --source=arhiva: Gemini alege categoria și dificultatea fiecărei probleme.\n");
  }

  let slugs;
  if (args.slug) {
    if (!force && byId.has(args.slug)) {
      console.log(`"${args.slug}" e deja importat — folosește --force ca să-l reimporți.`);
      return;
    }
    slugs = [args.slug];
  } else {
    // Arhiva educațională has its own, stronger pipeline (real grader tests).
    const exclude = new Set(Object.values(CATEGORY_SLUGS).flatMap((s) => Object.keys(s)));
    if (!force) for (const id of byId.keys()) exclude.add(id);
    if (!args["retry-skipped"]) for (const slug of Object.keys(skipped)) exclude.add(slug);
    console.log(`Caut ${limit} probleme noi în arhiva infoarena (${byId.size} deja importate, ${Object.keys(skipped).length} sărite anterior)...\n`);
    slugs = await collectArchiveCandidates(limit, exclude);
  }

  let added = 0, skippedNow = 0, failed = 0;
  for (const slug of slugs) {
    try {
      const res = await buildArchiveProblem(slug);
      if (res.problem) {
        byId.set(slug, res.problem);
        delete skipped[slug];
        added++;
        writeCatalog(byId);
      } else {
        console.warn(`[arhiva/${slug}] SKIP: ${res.skip}`);
        skipped[slug] = res.skip;
        skippedNow++;
      }
      saveSkipped(skipped);
    } catch (e) {
      if (e instanceof QuotaError) {
        console.error(`\n${e.message} — probabil ai atins cota zilnică Gemini. Mă opresc aici; reia mai târziu.`);
        break;
      }
      if (e instanceof JudgeError) {
        console.error(`\n${e.message} Mă opresc aici; reia mai târziu.`);
        break;
      }
      console.error(`[arhiva/${slug}] EROARE: ${e.message}`);
      failed++;
    }
    await sleep(2000); // pace requests — gemini-3.1-flash-lite free tier is 15 RPM
  }

  console.log(`\nGata. Adăugate: ${added}, sărite: ${skippedNow}, erori: ${failed}.`);
  console.log(`Total probleme în ${path.relative(process.cwd(), OUT_FILE)}: ${byId.size}`);
}

function parseLimit(value, fallback) {
  if (value === undefined) return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) throw new Error(`--limit trebuie să fie un număr întreg pozitiv, nu "${value}".`);
  return n;
}

function parseArgs() {
  return Object.fromEntries(
    process.argv.slice(2).map((a) => {
      const [k, v] = a.replace(/^--/, "").split("=");
      return [k, v ?? true];
    })
  );
}

async function main() {
  if (!GEMINI_API_KEY) {
    console.error("Lipsește GEMINI_API_KEY. Rulează: GEMINI_API_KEY=xxxx node scripts/fetchProblems.js");
    process.exit(1);
  }
  const args = parseArgs();
  const onlyCategory = args.category;
  const onlySlug = args.slug;
  const onlyDifficulty = args.difficulty;
  const force = !!args.force;
  const limit = parseLimit(args.limit, Infinity);

  const existing = readJson(OUT_FILE, []);
  const byId = new Map(existing.map((p) => [p.id, p]));

  const source = args.source || "edu";
  if (source === "arhiva") return importArchive(args, byId);
  if (source !== "edu") {
    console.error(`--source necunoscut: "${source}" (valide: edu, arhiva)`);
    process.exit(1);
  }

  let jobs = [];
  if (onlySlug) {
    // Known slugs carry their own category and difficulty; flags override them.
    const known = Object.keys(CATEGORY_SLUGS).find((c) => CATEGORY_SLUGS[c][onlySlug]);
    const category = onlyCategory || known || byId.get(onlySlug)?.category;
    if (!CATEGORIES.some((c) => c.id === category)) {
      console.error(category
        ? `Categorie necunoscută: "${category}".`
        : `Nu știu categoria pentru "${onlySlug}". Adaug-o, de exemplu: --category=graphs --slug=${onlySlug}`);
      process.exit(1);
    }
    if (!force && byId.has(onlySlug)) {
      console.log(`"${onlySlug}" e deja importat — folosește --force ca să-l reimporți.`);
      return;
    }
    jobs.push({ category, slug: onlySlug, difficulty: onlyDifficulty || CATEGORY_SLUGS[known]?.[onlySlug] || "medium" });
  } else {
    const categories = onlyCategory ? [onlyCategory] : Object.keys(CATEGORY_SLUGS);
    for (const category of categories) {
      if (!CATEGORY_SLUGS[category]) {
        console.warn(`Categorie necunoscută: "${category}" (valide: ${Object.keys(CATEGORY_SLUGS).join(", ")})`);
        continue;
      }
      console.log(`[${category}] verific arhiva educațională infoarena...`);
      const pool = force
        ? await getCategoryPool(category, new Set())
        : await getCategoryPool(category, new Set(byId.keys()));
      const filtered = onlyDifficulty ? pool.filter((p) => p.difficulty === onlyDifficulty) : pool;
      jobs.push(...filtered);
      console.log(`[${category}] ${pool.length} probleme noi disponibile${onlyDifficulty ? `, ${filtered.length} de dificultate "${onlyDifficulty}"` : ""}.\n`);
    }
  }

  const toRun = jobs.slice(0, limit);
  console.log(`Import ${toRun.length} probleme din infoarena.ro (${jobs.length} candidate găsite, ${byId.size} deja importate)...\n`);

  let added = 0, skipped = 0, failed = 0;
  for (const { category, slug, difficulty } of toRun) {
    try {
      const problem = await buildProblem(category, slug, difficulty);
      if (problem) {
        byId.set(slug, problem);
        added++;
      } else {
        skipped++;
      }
    } catch (e) {
      if (e instanceof QuotaError) {
        console.error(`\n${e.message} — probabil ai atins cota zilnică Gemini. Mă opresc aici; reia mai târziu.`);
        break;
      }
      if (e instanceof JudgeError) {
        console.error(`\n${e.message} Mă opresc aici; reia mai târziu.`);
        break;
      }
      console.error(`[${category}/${slug}] EROARE: ${e.message}`);
      failed++;
    }
    writeCatalog(byId);
    await sleep(2000); // pace requests — gemini-3.1-flash-lite free tier is 15 RPM
  }

  console.log(`\nGata. Adăugate/actualizate: ${added}, sărite: ${skipped}, erori: ${failed}.`);
  console.log(`Total probleme în ${path.relative(process.cwd(), OUT_FILE)}: ${byId.size}`);
}

export {
  fetchProblemStatement, fetchRealTests, buildProblem, CATEGORY_SLUGS, getCategoryPool, MULTI_ANSWER_RE,
  collectArchiveCandidates, buildArchiveProblem,
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
