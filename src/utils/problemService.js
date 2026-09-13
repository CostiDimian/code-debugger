// ─── Problem service — real problems (offline catalog) + Gemini sabotage ────
//
// Gemini is used STRICTLY to sabotage an already-verified-correct solution
// (bug injection / TODO removal / pointer rewrite) and for hints. It never
// invents the problem, the "correct" solution, or the test cases — those
// come from src/data/problems.json, built by scripts/fetchProblems.js from
// real infoarena.ro problems + real grader tests, with the correct_code
// verified on Judge0 before being saved.

import { gemini } from "./gemini.js";
import { saveProblem, updateProblem } from "./storage.js";

export const ANY_CATEGORY = "any";

// The catalog can reach several MB once the full infoarena archive is
// imported — loaded as its own chunk on first use instead of being baked into
// the main bundle that every page load (and every phone) has to download.
let catalogPromise = null;
export function loadCatalog() {
  catalogPromise ??= import("../data/problems.json").then((m) => m.default);
  return catalogPromise;
}

export function pickRandomProblem(catalog, categoryId, excludeIds = []) {
  const inCategory = categoryId === ANY_CATEGORY ? catalog : catalog.filter((p) => p.category === categoryId);
  const pool = inCategory.filter((p) => !excludeIds.includes(p.id));
  const fallbackPool = pool.length ? pool : inCategory;
  if (!fallbackPool.length) {
    throw new Error(`Nicio problemă offline pentru categoria "${categoryId}". Rulează scripts/fetchProblems.js.`);
  }
  return fallbackPool[Math.floor(Math.random() * fallbackPool.length)];
}

// ─── Sabotage rules per (type × difficulty) ─────────────────────────────────
const SABOTAGE_RULES = {
  debug: {
    easy: "Introdu 2-4 bug-uri: mai ales sintaxă (operatori greșiți, typo-uri) + 1-2 bug-uri mici de logică (inițializare greșită, sensul greșit al buclei).",
    medium: "Introdu 4-6 bug-uri: mix sintaxă+logică — off-by-one, condiții greșite, limite de buclă greșite, index greșit în array.",
    hard: "Introdu 8+ bug-uri: logică complexă — algoritm greșit, tranziții de stare greșite, recurență DP greșită, parcurgere de graf greșită, int vs long long, invarianți de buclă greșiți. Răspândește bug-urile în tot codul.",
  },
  complete: {
    easy: "Elimină 2-3 secțiuni scurte (bucle/condiții simple) și înlocuiește-le cu comentarii // TODO care descriu CE trebuie făcut, fără indicii de implementare.",
    medium: "Elimină 4-5 secțiuni cheie (bucle, condiții, o funcție auxiliară) — înlocuiește cu // TODO.",
    hard: "Elimină 5+ secțiuni, inclusiv nucleul algoritmului — înlocuiește cu // TODO.",
  },
  rewrite_lib: {
    easy: "Înlocuiește 1-2 apeluri de funcții din STL/biblioteca standard cu // TODO: reimplementează cu pointeri (fără <string.h>/<cstring>/<algorithm>).",
    medium: "Înlocuiește 2-3 apeluri STL cu // TODO: reimplementează cu pointeri; păstrează restul funcțional.",
    hard: "Înlocuiește 3-4 apeluri STL/funcții cu // TODO: reimplementează cu pointeri (inclusiv structuri, pointeri dubli, new/delete).",
  },
};

// Short real excerpts from ACADNET-style exercises (the competition this app
// mimics) used as few-shot style anchors so Gemini's sabotage reads like an
// authentic ACADNET problem — terse, technical, narrative-flavored — instead
// of a generic algorithmic exercise. Kept short to control prompt cost; not
// meant to be copied verbatim, only to calibrate tone/specificity.
const ACADNET_STYLE = {
  todoComments: [
    "// BFS cu vizitare [row][col][mask_regi_capturati]",
    "// Verificare semnatura: (long long)pow(sig, exp) % pub == hash",
    "// Regula: (user_pcs + 1) * 2 <= (total_pcs + 1)",
    "// Detectare sectiuni si extragere text intre ```",
  ],
  bugNarratives: [
    "Codul intră în buclă infinită — condiția de oprire din recursivitate e greșită.",
    "Rezultatul e mereu greșit cu un element în plus/lipsă — limita buclei nu e cea corectă.",
  ],
};

const SABOTAGE_SCHEMA = {
  type: "OBJECT",
  properties: {
    sabotaged_code: { type: "STRING" },
    bugs_summary: { type: "STRING" },
    hints: { type: "ARRAY", items: { type: "STRING" } },
  },
  required: ["sabotaged_code"],
};

function buildSabotagePrompt(correctCode, problemType, difficulty, feedback) {
  const rule = SABOTAGE_RULES[problemType]?.[difficulty] || SABOTAGE_RULES.debug.medium;

  const typeInstructions = {
    debug: `Sabotează codul introducând bug-uri REALE (nu doar cosmetice) care schimbă comportamentul.
${rule}
HARD REQUIREMENT: codul sabotat TREBUIE să producă rezultate greșite pe orice test valid — dacă bug-urile ar putea trece testele din greșeală, adaugă mai multe.
ZERO comentarii care dezvăluie bug-urile (fără //, fără /* */ lângă liniile modificate). Codul trebuie să arate ca o soluție de concurs greșită, reală.
Pentru "bugs_summary": ton narativ, concis, în stilul ACADNET — descrie TIPUL greșelii ca un scenariu, nu locația exactă din cod (ex: "${ACADNET_STYLE.bugNarratives[0]}" / "${ACADNET_STYLE.bugNarratives[1]}").`,
    complete: `Transformă codul într-un exercițiu de completare, în stilul ACADNET.
${rule}
Comentariile // TODO sunt TEHNICE și SPECIFICE, ca la ACADNET — pot numi algoritmul, structura de date sau formula cheie pe scurt (exemple de TON, nu de copiat: "${ACADNET_STYLE.todoComments[0]}", "${ACADNET_STYLE.todoComments[1]}", "${ACADNET_STYLE.todoComments[2]}"), dar NU includ cod sau pași detaliați. Fiecare TODO înlocuiește COMPLET codul funcțional din acea secțiune — nu lăsa codul original pe lângă comentariul TODO.`,
    rewrite_lib: `Transformă codul într-un exercițiu de reimplementare cu pointeri, în stilul ACADNET (structuri minimale, clare, fără supra-inginerie — vezi cum arată un Stack pe pointeri: struct Node cu push/pop simple, nu wrappere complicate).
${rule}
OBLIGATORIU: alege 1-2 containere STL (queue, vector, stack, list) folosite în cod și ÎNLOCUIEȘTE-LE COMPLET cu o structură proprie pe pointeri (ex: struct Node { int val; Node* next; }; și pointeri head/tail, NU un wrapper peste std::queue/vector). Semnăturile funcțiilor stub NU au voie să conțină tipuri STL (queue<>, vector<> etc.) — doar Node*, int, structuri proprii.
Funcțiile care operează pe această structură (ex: push, pop) rămân STUB: doar semnătura + // TODO: reimplementează cu pointeri, corp gol/return implicit — ȘTERGE complet implementarea originală, nu o lăsa alături de TODO.
Actualizează în main() declarația variabilei (ex: Node* head = nullptr; Node* tail = nullptr; în loc de queue<int> q;) și toate apelurile, ca restul codului să folosească noua structură prin funcțiile stub.`,
  };

  return `Ai acest cod C++ COMPLET CORECT (verificat pe compilator real, trece toate testele):

\`\`\`cpp
${correctCode}
\`\`\`

${typeInstructions[problemType] || typeInstructions.debug}
${feedback ? `\nATENȚIE: o încercare anterioară a eșuat: ${feedback}\nCorectează asta.` : ""}

FORMATARE OBLIGATORIE: cod normal, indentat, cu instrucțiuni pe linii separate — NU pune tot codul pe o singură linie. #include-ul TREBUIE să fie singur pe prima linie, urmat de o linie nouă reală, altfel codul nu compilează.
Răspunde STRICT în JSON: { "sabotaged_code": "...", "bugs_summary": "scurt rezumat în română, fără să dezvălui exact unde sunt bug-urile", "hints": ["hint 1 vag", "hint 2 mai specific"] }.
sabotaged_code trebuie să fie cod C++ complet, compilabil (cu excepția // TODO pentru complete/rewrite_lib).`;
}

// Defensive repair: the preprocessor requires each #include directive to end
// at a real newline. Some models occasionally emit "#include <x> using namespace..."
// on one line, which GCC rejects outright ("extra tokens at end of #include
// directive" + "undefined reference to main"). Same issue for a same-line
// "// comment }" — the // swallows everything to end of line, including the
// closing brace, leaving the block unclosed. Both are always safe to fix:
// a real newline is never wrong in either spot.
function fixIncludeLineBreaks(code) {
  let fixed = code.replace(/(#include\s*[<"][^>"\n]+[>"])[ \t]*(?=\S)/g, "$1\n");
  fixed = fixed.replace(/(\/\/[^\n]*?)\}/g, "$1\n}");
  return fixed;
}

async function callSabotage(correctCode, problemType, difficulty, apiKey, feedback) {
  const maxTokens = { easy: 3072, medium: 4096, hard: 6144 }[difficulty] || 4096;
  const prompt = buildSabotagePrompt(correctCode, problemType, difficulty, feedback);
  const raw = await gemini(apiKey, prompt, { schema: SABOTAGE_SCHEMA, temp: 0.5, maxTokens });
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Gemini a returnat un JSON invalid la sabotaj.");
  }
  if (!parsed.sabotaged_code || !parsed.sabotaged_code.includes("#include")) {
    throw new Error("Gemini nu a returnat cod C++ valid la sabotaj.");
  }
  parsed.sabotaged_code = fixIncludeLineBreaks(parsed.sabotaged_code);
  return parsed;
}

// Best-effort: for "debug" mode, confirm the sabotaged code actually fails
// at least one real test on a real compiler, and retry once with feedback
// if it doesn't. If Judge0 is unreachable, we skip verification rather than
// block problem generation on it.
async function verifySabotageFails(sabotagedCode, tests) {
  try {
    const { runTests } = await import("./runner.js");
    const fakeProblem = { tests: tests.slice(0, 3), correctCode: sabotagedCode };
    const results = await runTests(fakeProblem, sabotagedCode);
    return results.some((r) => !r.passed) ? { ok: true } : { ok: false, reason: "codul sabotat a trecut toate testele — nu e stricat suficient." };
  } catch {
    // Compile error (fine for a sabotage) or Judge0 unreachable — accept as is.
    return { ok: true };
  }
}

export async function sabotageProblem(catalogProblem, problemType, difficulty, apiKey, onStatus = () => {}) {
  if (!apiKey?.trim()) throw new Error("Token Gemini lipsă. Adaugă-l în Settings.");

  onStatus("Se sabotează soluția cu AI...");
  let result = await callSabotage(catalogProblem.correct_code, problemType, difficulty, apiKey);

  if (problemType === "debug") {
    onStatus("Se verifică sabotajul pe compilator...");
    const verdict = await verifySabotageFails(result.sabotaged_code, catalogProblem.tests);
    if (!verdict.ok) {
      onStatus("Sabotaj insuficient — reîncerc...");
      result = await callSabotage(catalogProblem.correct_code, problemType, difficulty, apiKey, verdict.reason);
    }
  }

  const problem = {
    id: `${catalogProblem.id}-${Date.now()}`,
    sourceId: catalogProblem.id,
    sourceUrl: catalogProblem.sourceUrl,
    sourceLicense: catalogProblem.sourceLicense,
    title: catalogProblem.title,
    statement: catalogProblem.statement,
    inputSpec: catalogProblem.inputSpec,
    outputSpec: catalogProblem.outputSpec,
    constraints: catalogProblem.constraints,
    examples: catalogProblem.examples,
    tests: catalogProblem.tests,
    verification: catalogProblem.verification,
    correctCode: catalogProblem.correct_code,
    buggyCode: result.sabotaged_code,
    bugsSummary: result.bugs_summary || "",
    hints: result.hints || [],
    category: catalogProblem.category,
    difficulty,
    problemType,
    solved: false,
    createdAt: new Date().toISOString(),
  };
  saveProblem(problem);
  return problem;
}

export async function regenerateSabotage(apiKey, problem, onStatus = () => {}) {
  if (!apiKey?.trim()) throw new Error("Token Gemini lipsă. Adaugă-l în Settings.");
  if (!problem.correctCode) throw new Error("Lipsește soluția corectă originală — nu pot regenera.");

  onStatus("Se regenerează sabotajul...");
  let result = await callSabotage(problem.correctCode, problem.problemType, problem.difficulty, apiKey);

  if (problem.problemType === "debug") {
    onStatus("Se verifică sabotajul pe compilator...");
    const verdict = await verifySabotageFails(result.sabotaged_code, problem.tests);
    if (!verdict.ok) {
      result = await callSabotage(problem.correctCode, problem.problemType, problem.difficulty, apiKey, verdict.reason);
    }
  }

  const updated = { ...problem, buggyCode: result.sabotaged_code, bugsSummary: result.bugs_summary || "", hints: result.hints || [], solved: false };
  updateProblem(problem.id, { buggyCode: updated.buggyCode, bugsSummary: updated.bugsSummary, hints: updated.hints, solved: false });
  return updated;
}

// ─── Hints ──────────────────────────────────────────────────────────────────
const HINT_SCHEMA = { type: "OBJECT", properties: { hint: { type: "STRING" } }, required: ["hint"] };

export async function generateHint(problem, userCode, apiKey) {
  if (!apiKey?.trim()) throw new Error("Token Gemini lipsă. Adaugă-l în Settings.");
  const prompt = `Analizezi codul C++ al unui student pentru problema "${problem.title}".
Cerință: ${(problem.statement || "").slice(0, 250)}
Cod student:\n${(userCode || "").slice(0, 600)}

Dă un HINT scurt (1-2 propoziții) care orientează studentul fără să dezvăluie direct bug-ul. Răspunde în română.`;
  const raw = await gemini(apiKey, prompt, { schema: HINT_SCHEMA, temp: 0.5, maxTokens: 200 });
  const parsed = JSON.parse(raw);
  return parsed.hint || "Nu s-a putut genera un hint.";
}
