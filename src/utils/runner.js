// ─── Runner: evaluates code on a problem's tests, on a real compiler ────────
// If Judge0 is unavailable we say so; execution is never simulated by an LLM.
import { runProgram, outputsMatch } from "./judge0.js";
import { judgeConfig } from "./settings.js";

export class CompileError extends Error {
  name = "CompileError";
  constructor(output) {
    super("Eroare de compilare");
    this.output = output;
  }
}

// Exercises saved before the real-test catalog may carry expected outputs
// invented by Gemini — recompute them from the reference solution.
async function recomputeExpected(correctCode, tests, config) {
  const out = [];
  for (const t of tests) {
    if (t.verifiedByCompiler) { out.push(t); continue; }
    const r = await runProgram(config, correctCode, t.input);
    out.push(r.verdict === "OK" ? { ...t, expected: r.output.trim(), verifiedByCompiler: true } : t);
  }
  return out;
}

/**
 * Runs the code on every test, one at a time (the public judge is shared).
 * Resolves to { tests, results }; each result has
 * { input, expected, actual, error, verdict: "AC"|"WA"|"TLE"|"RE", passed, time, memory }.
 * Throws CompileError or JudgeError.
 */
export async function runTests(problem, code, onProgress = () => {}) {
  if (!code?.trim()) throw new Error("Editorul e gol.");
  let tests = problem.tests || [];
  if (!tests.length) throw new Error("Problema nu are teste.");

  const config = judgeConfig();
  if (problem.correctCode && tests.some((t) => !t.verifiedByCompiler)) {
    tests = await recomputeExpected(problem.correctCode, tests, config);
  }

  const results = [];
  for (const t of tests) {
    onProgress(results.length + 1, tests.length);
    const r = await runProgram(config, code, t.input);
    if (r.verdict === "CE") throw new CompileError(r.error);
    const verdict = r.verdict !== "OK" ? r.verdict : outputsMatch(r.output, t.expected, problem.checker) ? "AC" : "WA";
    results.push({
      input: t.input, expected: t.expected, actual: r.output, error: r.error,
      verdict, passed: verdict === "AC", time: r.time, memory: r.memory,
    });
  }
  return { tests, results };
}

/** True when the code passes every test. Stops at the first failure. */
export async function passesAllTests(code, tests, checker) {
  const config = judgeConfig();
  for (const t of tests) {
    const r = await runProgram(config, code, t.input);
    if (r.verdict !== "OK" || !outputsMatch(r.output, t.expected, checker)) return false;
  }
  return true;
}

/** Checks a Judge0 configuration that may not be saved yet. Throws if it doesn't work. */
export async function testJudge0(config) {
  const r = await runProgram(config, "#include <iostream>\nint main() { std::cout << 42; }", "");
  if (r.output.trim() !== "42") throw new Error(r.error || `Răspuns neașteptat: ${r.output}`);
}
