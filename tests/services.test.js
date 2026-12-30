import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { fromBase64, judgeEndpoint, outputsMatch, runProgram, toBase64 } from "../src/utils/judge0.js";
import { CompileError, passesAllTests, runTests } from "../src/utils/runner.js";
import { createExercise, pickRandomProblem, regenerateExercise } from "../src/utils/problemService.js";
import { getProblem, getProblems, saveProblem, updateProblem } from "../src/utils/storage.js";
import { geminiJson } from "../src/utils/gemini.js";
import { count } from "../src/utils/text.js";

let quota;
beforeEach(() => {
  const data = new Map();
  quota = Infinity;
  globalThis.localStorage = {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      if (v.length > quota) throw Object.assign(new Error("full"), { name: "QuotaExceededError" });
      data.set(k, v);
    },
  };
});

const reply = (status, body) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });
const judged = (id, stdout = "", extra = {}) => reply(201, { status: { id, description: "x" }, stdout: toBase64(stdout), time: "0.01", memory: 900, ...extra });
const said = (value) => reply(200, { candidates: [{ content: { parts: [{ text: JSON.stringify(value) }] } }] });

// `judge(source, stdin)` and `gemini(url, options)` answer their own requests.
function mockFetch({ judge = () => judged(3), gemini = () => said({}) }) {
  const calls = { judge: 0, gemini: 0 };
  globalThis.fetch = async (url, options) => {
    if (String(url).includes("googleapis")) { calls.gemini++; return gemini(String(url), options, calls.gemini); }
    calls.judge++;
    const body = JSON.parse(options.body);
    return judge(fromBase64(body.source_code), fromBase64(body.stdin), calls.judge);
  };
  return calls;
}

const T = (input, expected) => ({ input, expected, verifiedByCompiler: true });
const CORRECT = "#include <iostream>\nint main() { good(); }";
const problem = { id: "p", title: "P", correct_code: CORRECT, tests: [T("1", "1"), T("2", "2")], category: "math" };
const echoIfGood = (source, stdin) => judged(3, source.includes("good()") ? stdin : "nope");

test("base64 keeps Romanian text and survives invalid UTF-8", () => {
  assert.equal(fromBase64(toBase64("ăîșț ≤")), "ăîșț ≤");
  assert.equal(fromBase64("/w=="), "\uFFFD");
});

test("a custom Judge0 host is never bypassed by a key", () => {
  assert.match(judgeEndpoint({ key: "k" }).url, /^https:\/\/judge0-ce\.p\.rapidapi\.com\//);
  const own = judgeEndpoint({ host: "http://localhost:2358/", key: "k" });
  assert.match(own.url, /^http:\/\/localhost:2358\/submissions/);
  assert.equal(own.headers["X-Auth-Token"], "k");
  assert.equal(own.headers["X-RapidAPI-Key"], undefined);
});

test("outputsMatch ignores trailing space, and order only when told to", () => {
  assert.ok(outputsMatch("1 2 \n3\n\n", "1 2\n3"));
  assert.ok(!outputsMatch("2\n3 1\n2 3", "2\n3 2\n1 3"));
  assert.ok(outputsMatch("2\n3 1\n2 3", "2\n3 2\n1 3", "unordered"));
  assert.ok(!outputsMatch("2\n3 1\n2 4", "2\n3 2\n1 3", "unordered"));
});

test("runTests maps verdicts and reports progress", async () => {
  mockFetch({ judge: (_, __, n) => [judged(3, "1\n"), judged(3, "9"), judged(5), judged(11, "", { stderr: toBase64("boom") })][n - 1] });
  const seen = [];
  const { results } = await runTests({ tests: ["1", "2", "3", "4"].map((x) => T(x, x)) }, "x", (i, n) => seen.push(`${i}/${n}`));
  assert.deepEqual(results.map((r) => r.verdict), ["AC", "WA", "TLE", "RE"]);
  assert.equal(results[3].error, "boom");
  assert.deepEqual(seen, ["1/4", "2/4", "3/4", "4/4"]);
});

test("compile errors carry the compiler's message", async () => {
  mockFetch({ judge: () => judged(6, "", { compile_output: toBase64("error: expected ‘;’") }) });
  await assert.rejects(runTests(problem, "x"), (e) => e instanceof CompileError && e.output === "error: expected ‘;’");
});

test("a judge outage is an error, not a verdict", async () => {
  const calls = mockFetch({ judge: () => reply(502, {}) });
  await assert.rejects(runProgram({}, "x", ""), { name: "JudgeError" });
  assert.equal(calls.judge, 2);
});

test("passesAllTests stops at the first failure", async () => {
  const calls = mockFetch({ judge: () => judged(3, "nope") });
  assert.equal(await passesAllTests("x", problem.tests), false);
  assert.equal(calls.judge, 1);
});

test("createExercise strips telltale comments and rejects a sabotage that still passes", async () => {
  const codes = ["#include <iostream>\nint main() { good(); int x; }", "#include <iostream>\nint main() { bad(); } // BUG here"];
  const calls = mockFetch({ judge: echoIfGood, gemini: (_, __, n) => said({ sabotaged_code: codes[n - 1], hints: ["h"] }) });
  const ex = await createExercise(problem, "debug", "easy", "key");
  assert.equal(calls.gemini, 2);
  assert.equal(ex.buggyCode, "#include <iostream>\nint main() { bad(); }");
  assert.equal(getProblem(ex.id).correctCode, CORRECT);
});

test("createExercise gives up instead of saving an unbroken exercise", async () => {
  mockFetch({ judge: echoIfGood, gemini: () => said({ sabotaged_code: CORRECT }) });
  await assert.rejects(createExercise(problem, "debug", "easy", "key"), /nu a reușit/);
  assert.equal(getProblems().length, 0);
});

test("completion exercises keep their TODO comments, and need them", async () => {
  const codes = ["#include <iostream>\nint main() { }", "#include <iostream>\nint main() { // TODO: afișează }"];
  mockFetch({ judge: echoIfGood, gemini: (_, __, n) => said({ sabotaged_code: codes[n - 1] }) });
  const ex = await createExercise(problem, "complete", "easy", "key");
  assert.equal(ex.buggyCode, "#include <iostream>\nint main() { // TODO: afișează\n}");
});

test("an unreachable judge doesn't block creating exercises", async () => {
  mockFetch({ judge: () => reply(503, {}), gemini: () => said({ sabotaged_code: "#include <x>\nbad();" }) });
  assert.ok((await createExercise(problem, "debug", "easy", "key")).id);
});

test("regenerating clears the draft and the solved state", async () => {
  saveProblem({ id: "e", correctCode: CORRECT, tests: problem.tests, problemType: "debug", difficulty: "easy", draft: "old", solved: true });
  mockFetch({ judge: echoIfGood, gemini: () => said({ sabotaged_code: "#include <x>\nbad();" }) });
  const ex = await regenerateExercise(getProblem("e"), "key");
  assert.deepEqual([ex.draft, ex.solved, ex.buggyCode], [null, false, "#include <x>\nbad();"]);
});

test("gemini sends the key in a header, falls back on 429, stops on a bad key", async () => {
  const urls = [];
  mockFetch({ gemini: (url, o, n) => { urls.push(url); assert.equal(o.headers["x-goog-api-key"], "k"); return n === 1 ? reply(429, {}) : said({ ok: 1 }); } });
  assert.deepEqual(await geminiJson(" k ", "p", {}), { ok: 1 });
  assert.ok(urls.every((u) => !u.includes("key=")));
  assert.notEqual(urls[0], urls[1]);
  const calls = mockFetch({ gemini: () => reply(400, { error: { message: "API key not valid." } }) });
  await assert.rejects(geminiJson("k", "p", {}), /refuzat cheia/);
  assert.equal(calls.gemini, 1);
});

test("gemini drops thinkingConfig for models that can't disable thinking", async () => {
  mockFetch({ gemini: (_, o) => JSON.parse(o.body).generationConfig.thinkingConfig
    ? reply(400, { error: { message: "Budget 0 is invalid. This model only works in thinking mode." } }) : said({ ok: 1 }) });
  assert.deepEqual(await geminiJson("k", "p", {}), { ok: 1 });
});

test("storage drops the oldest exercises when full, never the one being written", () => {
  for (const id of ["a", "b", "c"]) saveProblem({ id, text: "x".repeat(100) });
  quota = 350;
  updateProblem("a", { draft: "y".repeat(100) });
  assert.deepEqual(getProblems().map((p) => p.id), ["a"]);
  quota = 10;
  assert.throws(() => updateProblem("a", { draft: "z" }), { name: "QuotaExceededError" });
});

test("pickRandomProblem prefers problems not seen yet", () => {
  const catalog = [{ id: "a", category: "x" }, { id: "b", category: "x" }];
  for (let i = 0; i < 20; i++) assert.equal(pickRandomProblem(catalog, "x", ["a"]).id, "b");
  assert.ok(pickRandomProblem(catalog, "any", ["a", "b"]));
});

test("Romanian plurals", () => {
  assert.deepEqual([0, 1, 5, 19, 20, 31, 101, 120].map((n) => count(n, "test", "teste")),
    ["0 teste", "1 test", "5 teste", "19 teste", "20 de teste", "31 de teste", "101 teste", "120 de teste"]);
});
