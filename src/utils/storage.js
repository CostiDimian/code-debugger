// ─── localStorage — user's generated (sabotaged) problem instances ─────────
// Problem generation itself lives in problemService.js (real problems from
// src/data/problems.json + Gemini sabotage). This file only persists the
// instances a user has created between sessions.

const KEY = "debugger_problems";

// Each instance carries its own statement, examples, up to ~10 real tests,
// correctCode and buggyCode — an unbounded history can exceed the browser's
// localStorage quota (~5-10MB/origin) and make every future save throw.
// Cap how many instances we keep; oldest ones fall off first.
const MAX_PROBLEMS = 40;

function isQuotaError(e) {
  return e?.name === "QuotaExceededError" || e?.name === "NS_ERROR_DOM_QUOTA_REACHED" || e?.code === 22;
}

// Writes the array, pruning the oldest entries and retrying if the browser's
// storage quota is exceeded, instead of letting the error bubble up and
// block the user from generating/updating a problem.
function writeProblems(arr) {
  let a = arr;
  for (let i = 0; i < 6; i++) {
    try {
      localStorage.setItem(KEY, JSON.stringify(a));
      return;
    } catch (e) {
      if (!isQuotaError(e) || a.length <= 1) throw e;
      a = a.slice(0, Math.max(1, Math.floor(a.length / 2)));
    }
  }
}

export const getProblems = () => {
  try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; }
};

export const saveProblem = (p) => {
  const a = getProblems();
  a.unshift(p);
  if (a.length > MAX_PROBLEMS) a.length = MAX_PROBLEMS;
  writeProblems(a);
  return p;
};

export const deleteProblem = (id) => writeProblems(getProblems().filter((p) => p.id !== id));

export function updateProblem(id, upd) {
  const a = getProblems();
  const i = a.findIndex((p) => p.id === id);
  if (i !== -1) {
    a[i] = { ...a[i], ...upd };
    writeProblems(a);
  }
}

// Single export — re-exported from categories so the whole app uses one source of truth
export { KN_DIFFICULTIES as DIFFICULTIES } from "./categories.js";
