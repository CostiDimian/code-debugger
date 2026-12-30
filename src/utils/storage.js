// ─── The user's exercises (sabotaged problem instances), in localStorage ────

const KEY = "debugger_problems";

// Every exercise carries its statement, tests, both sources and a draft, so an
// unbounded list would hit the browser's ~5 MB quota. The oldest go first.
const MAX_PROBLEMS = 40;

const isQuotaError = (e) =>
  e?.name === "QuotaExceededError" || e?.name === "NS_ERROR_DOM_QUOTA_REACHED" || e?.code === 22;

export function getProblems() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(list) ? list.filter((p) => p && p.id) : [];
  } catch {
    return [];
  }
}

export const getProblem = (id) => getProblems().find((p) => p.id === id) || null;

// Drops the oldest exercises until the list fits, but never `keepId` — the one
// being written. Throws if even that one alone can't be stored.
function writeProblems(list, keepId) {
  const items = [...list];
  for (;;) {
    try {
      localStorage.setItem(KEY, JSON.stringify(items));
      return;
    } catch (e) {
      const victim = items.findLastIndex((p) => p.id !== keepId);
      if (!isQuotaError(e) || victim === -1) throw e;
      items.splice(victim, 1);
    }
  }
}

export function saveProblem(problem) {
  writeProblems([problem, ...getProblems()].slice(0, MAX_PROBLEMS), problem.id);
  return problem;
}

export function deleteProblem(id) {
  writeProblems(getProblems().filter((p) => p.id !== id));
}

/** Merges changes into an exercise. Returns it, or null if it no longer exists. */
export function updateProblem(id, changes) {
  const list = getProblems();
  const i = list.findIndex((p) => p.id === id);
  if (i === -1) return null;
  list[i] = { ...list[i], ...changes };
  writeProblems(list, id);
  return list[i];
}
