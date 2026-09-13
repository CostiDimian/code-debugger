// ─── Runner: evaluare pe Judge0 (compilator GCC real) ────────────────────────
//
// Judge0 CE public: https://ce.judge0.com (gratuit, fără cheie)
// RapidAPI Judge0:  https://judge0-ce.p.rapidapi.com (cheie RapidAPI)
//
// Evaluarea se face DOAR pe un compilator real. Dacă Judge0 nu răspunde,
// raportăm eroarea — nu „simulăm” execuția cu un LLM.

const J0_LANG = 54; // C++ (GCC 9.2.0)

function j0Config() {
  const key  = localStorage.getItem("judge0_key")  || "";
  const host = (localStorage.getItem("judge0_host") || "https://ce.judge0.com").replace(/\/+$/, "");
  const useRapid = !!key;
  return {
    url: useRapid
      ? "https://judge0-ce.p.rapidapi.com/submissions?base64_encoded=false&wait=true"
      : `${host}/submissions?base64_encoded=false&wait=true`,
    headers: {
      "Content-Type": "application/json",
      ...(useRapid ? { "X-RapidAPI-Key": key, "X-RapidAPI-Host": "judge0-ce.p.rapidapi.com" } : {}),
    },
  };
}

export class CompileError extends Error {
  constructor(output) {
    super("Eroare de compilare");
    this.name = "CompileError";
    this.output = output;
  }
}

// Judge0 status ids: 3 Accepted, 5 Time Limit Exceeded, 6 Compilation Error,
// 7-12 runtime errors (SIGSEGV, SIGXFSZ, SIGFPE, SIGABRT, NZEC, other),
// 13 Internal Error, 14 Exec Format Error. We don't send expected_output, so
// Judge0 never returns 4 (Wrong Answer) — we compare outputs ourselves.
async function j0Run(code, input) {
  const cfg = j0Config();
  let resp;
  try {
    resp = await fetch(cfg.url, {
      method: "POST",
      headers: cfg.headers,
      body: JSON.stringify({
        language_id: J0_LANG,
        source_code: code,
        stdin: input ?? "",
        cpu_time_limit: 5,
        memory_limit: 262144,
      }),
    });
  } catch (e) {
    throw new Error("Nu pot contacta Judge0: " + e.message);
  }

  if (resp.status === 429) {
    throw new Error("Judge0: prea multe cereri (rate limit). Încearcă din nou în câteva secunde sau adaugă o cheie RapidAPI în Settings.");
  }
  if (!resp.ok) {
    const txt = await resp.text().catch(() => "");
    throw new Error(`Judge0 HTTP ${resp.status}: ${txt.slice(0, 120)}`);
  }

  const d = await resp.json();
  const sid = d.status?.id;
  const time = d.time != null ? Number(d.time) : null;       // secunde
  const memory = d.memory != null ? Number(d.memory) : null; // KB

  if (sid === 6) return { verdict: "CE", error: (d.compile_output || "").trim(), time, memory };
  if (sid === 5) return { verdict: "TLE", output: d.stdout || "", time, memory };
  if (sid >= 7 && sid <= 12) {
    return { verdict: "RE", output: d.stdout || "", error: (d.stderr || d.status?.description || "").trim(), time, memory };
  }
  if (sid !== 3) throw new Error(`Judge0: ${d.status?.description || "stare necunoscută " + sid}.`);
  return { verdict: "OK", output: d.stdout || "", time, memory };
}

function norm(s) {
  return (s || "").split("\n").map((l) => l.trimEnd()).join("\n").trim();
}

// Legacy problems (created before the real-test catalog) may carry
// Gemini-invented expected outputs — recompute them from the reference
// solution on the real compiler.
async function recomputeExpected(correctCode, tests) {
  const out = [];
  for (const t of tests) {
    const r = await j0Run(correctCode, t.input);
    out.push(r.verdict === "OK" ? { ...t, expected: r.output.trim(), verifiedByCompiler: true } : t);
  }
  return out;
}

/**
 * Runs the user's code on every test on Judge0.
 * Returns one entry per test: { input, expected, actual, error, verdict, passed, time, memory }
 * where verdict is "AC" | "WA" | "TLE" | "RE". Throws CompileError on a compile failure.
 */
export async function runTests(problem, userCode, onSaveTests) {
  if (!userCode?.trim()) throw new Error("Codul este gol.");

  let tests = problem.tests || [];
  if (!tests.length) throw new Error("Niciun test disponibil. Regenerează problema.");

  if (tests.some((t) => !t.verifiedByCompiler) && problem.correctCode) {
    tests = await recomputeExpected(problem.correctCode, tests);
    onSaveTests?.(tests);
  }

  const results = [];
  for (const t of tests) {
    const r = await j0Run(userCode, t.input);
    if (r.verdict === "CE") throw new CompileError(r.error);
    const verdict = r.verdict === "OK" ? (norm(r.output) === norm(t.expected) ? "AC" : "WA") : r.verdict;
    results.push({
      input: t.input,
      expected: t.expected,
      actual: r.output ?? "",
      error: r.error || "",
      verdict,
      passed: verdict === "AC",
      time: r.time,
      memory: r.memory,
    });
  }
  return results;
}

// Test conexiune Judge0
export async function testJudge0() {
  try {
    const r = await j0Run(`#include<iostream>\nusing namespace std;\nint main(){cout<<42;}`, "");
    if (r.verdict === "OK" && r.output.trim() === "42") return "ok";
    return r.error || "Output neașteptat: " + r.output;
  } catch (e) {
    return "eroare: " + e.message;
  }
}
