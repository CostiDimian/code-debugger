// ─── Judge0 client (GCC) — shared by the app and scripts/fetchProblems.js ───

export const DEFAULT_JUDGE0_HOST = "https://ce.judge0.com";
const RAPID_HOST = "judge0-ce.p.rapidapi.com";
const LANGUAGE_ID = 54; // C++ (GCC 9.2.0)
const TIMEOUT_MS = 45000;

/** The judge itself could not evaluate — says nothing about the submitted code. */
export class JudgeError extends Error {
  name = "JudgeError";
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Base64 both ways: with plain text, Judge0 answers HTTP 400 as soon as a
// program prints bytes that aren't valid UTF-8 — which buggy C++ does a lot.
export function toBase64(text) {
  let bin = "";
  for (const byte of new TextEncoder().encode(text)) bin += String.fromCharCode(byte);
  return btoa(bin);
}
export function fromBase64(b64) {
  if (!b64) return "";
  return new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, "")), (c) => c.charCodeAt(0)));
}

/**
 * A key together with the default host means RapidAPI. With any other host the
 * key is that server's own token, so a self-hosted Judge0 is never bypassed.
 */
export function judgeEndpoint({ host, key } = {}) {
  const base = (host || "").trim().replace(/\/+$/, "") || DEFAULT_JUDGE0_HOST;
  const token = (key || "").trim();
  const rapid = base.includes("rapidapi.com") || (token && base === DEFAULT_JUDGE0_HOST);
  const root = rapid && base === DEFAULT_JUDGE0_HOST ? `https://${RAPID_HOST}` : base;
  const auth = !token ? {} : rapid
    ? { "X-RapidAPI-Key": token, "X-RapidAPI-Host": new URL(root).host }
    : { "X-Auth-Token": token };
  return {
    url: `${root}/submissions?base64_encoded=true&wait=true`,
    headers: { "Content-Type": "application/json", ...auth },
  };
}

async function submit(config, code, input) {
  const { url, headers } = judgeEndpoint(config);
  const body = JSON.stringify({
    language_id: LANGUAGE_ID,
    source_code: toBase64(code),
    stdin: toBase64(input ?? ""),
    cpu_time_limit: 5,
    memory_limit: 262144,
  });

  for (let attempt = 0; ; attempt++) {
    let resp = null;
    try {
      resp = await fetch(url, { method: "POST", headers, body, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      // Offline, DNS, timeout — or a gateway error page without CORS headers.
    }
    if (resp?.ok) return resp.json();
    const status = resp?.status;
    if (status === 401 || status === 403) {
      throw new JudgeError("Judge0 a refuzat cheia. Verific-o în Settings.");
    }
    if (status && status !== 429 && status < 500) {
      const text = await resp.text().catch(() => "");
      throw new JudgeError(`Judge0 a respins cererea (HTTP ${status}). ${text.slice(0, 120)}`.trim());
    }
    if (attempt === 0) { await sleep(1500); continue; }
    throw new JudgeError(status === 429
      ? "Prea multe cereri către Judge0. Încearcă din nou peste câteva secunde."
      : "Judge0 nu răspunde acum. Încearcă din nou peste câteva minute sau alege alt server în Settings.");
  }
}

/**
 * Compiles and runs one program on one input.
 * Returns { verdict: "OK" | "CE" | "TLE" | "RE", output, error, time (s), memory (KB) }.
 * Throws JudgeError when the judge couldn't do its job.
 */
export async function runProgram(config, code, input) {
  const d = await submit(config, code, input);
  const status = d.status?.id;
  const result = {
    output: fromBase64(d.stdout),
    error: "",
    time: d.time != null ? Number(d.time) : null,
    memory: d.memory != null ? Number(d.memory) : null,
  };
  // 3 Accepted, 5 TLE, 6 compile error, 7-12 runtime errors, 13-14 judge faults.
  // (4 Wrong Answer can't happen: expected_output is never sent.)
  if (status === 3) return { ...result, verdict: "OK" };
  if (status === 5) return { ...result, verdict: "TLE" };
  if (status === 6) return { ...result, verdict: "CE", error: fromBase64(d.compile_output).trim() };
  if (status >= 7 && status <= 12) {
    return { ...result, verdict: "RE", error: fromBase64(d.stderr).trim() || d.status.description || "" };
  }
  throw new JudgeError(`Judge0 a avut o eroare internă (${d.status?.description || "stare necunoscută"}).`);
}

export const normalizeOutput = (s) =>
  (s || "").split("\n").map((line) => line.trimEnd()).join("\n").trim();

const unordered = (s) =>
  normalizeOutput(s).split("\n").map((line) => line.trim().split(/\s+/).sort().join(" ")).sort().join("\n");

/** checker "unordered": the lines, and the values on a line, may come in any order. */
export function outputsMatch(actual, expected, checker) {
  return checker === "unordered"
    ? unordered(actual) === unordered(expected)
    : normalizeOutput(actual) === normalizeOutput(expected);
}
