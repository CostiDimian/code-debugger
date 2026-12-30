// ─── Problem service — real problems (offline catalog) + Gemini sabotage ────
//
// Gemini is used STRICTLY to sabotage an already-verified-correct solution
// (bug injection / TODO removal / pointer rewrite) and for hints. It never
// invents the problem, the "correct" solution, or the test cases — those
// come from src/data/problems.json, built by scripts/fetchProblems.js from
// real infoarena.ro problems + real grader tests, with the correct_code
// verified on Judge0 before being saved.

import { geminiJson } from "./gemini.js";
import { repairLineBreaks, stripComments } from "./cpp.js";
import { JudgeError } from "./judge0.js";
import { passesAllTests } from "./runner.js";
import { saveProblem, updateProblem } from "./storage.js";

export const ANY_CATEGORY = "any";

// The catalog can reach several MB once the full infoarena archive is
// imported — loaded as its own chunk on first use instead of being baked into
// the main bundle that every page load (and every phone) has to download.
let catalogPromise = null;
export function loadCatalog() {
  catalogPromise ??= import("../data/problems.json").then(
    (m) => m.default,
    () => {
      catalogPromise = null; // don't cache a failed download — let the next call retry
      throw new Error("Catalogul nu s-a putut încărca. Verifică conexiunea și reîncarcă pagina.");
    }
  );
  return catalogPromise;
}

/** Random problem in the category, preferring ones not in `seenIds`. */
export function pickRandomProblem(catalog, categoryId, seenIds = []) {
  const inCategory = categoryId === ANY_CATEGORY ? catalog : catalog.filter((p) => p.category === categoryId);
  if (!inCategory.length) throw new Error("Categoria asta nu are încă probleme.");
  const unseen = inCategory.filter((p) => !seenIds.includes(p.id));
  const pool = unseen.length ? unseen : inCategory;
  return pool[Math.floor(Math.random() * pool.length)];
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

const MAX_ATTEMPTS = 3;

// Why a generated exercise can't be used, or null if it's fine.
async function findProblemWith(code, { correctCode, problemType, tests, checker }) {
  if (!code.includes("#include")) return "codul nu e un program C++ complet.";
  if (problemType !== "debug" && !code.includes("TODO")) return "lipsesc comentariile // TODO.";
  try {
    if (code.trim() === correctCode.trim() || (await passesAllTests(code, tests, checker))) {
      return "codul trece în continuare toate testele — nu e stricat suficient.";
    }
  } catch (e) {
    if (!(e instanceof JudgeError)) throw e;
    // Judge unreachable: don't block the exercise on a check we can't make.
  }
  return null;
}

// Sabotages the reference solution, retrying with feedback until the result is
// a real exercise. Returns the fields that change from one sabotage to another.
async function sabotage(source, apiKey, onStatus) {
  const { correctCode, problemType, difficulty } = source;
  let feedback = "";
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    onStatus(attempt === 1 ? "Se generează" : `Se generează din nou (${attempt}/${MAX_ATTEMPTS})`);
    const reply = await geminiJson(apiKey, buildSabotagePrompt(correctCode, problemType, difficulty, feedback), {
      schema: SABOTAGE_SCHEMA, maxTokens: 8192,
    });
    let code = repairLineBreaks(reply.sabotaged_code || "");
    if (problemType === "debug") code = stripComments(code);

    onStatus("Se verifică pe compilator");
    feedback = await findProblemWith(code, source);
    if (!feedback) {
      return { buggyCode: code, bugsSummary: reply.bugs_summary || "", hints: (reply.hints || []).filter(Boolean) };
    }
  }
  throw new Error("Generarea nu a reușit. Încearcă din nou sau alege altă dificultate.");
}

export async function createExercise(catalogProblem, problemType, difficulty, apiKey, onStatus = () => {}) {
  const { id, correct_code: correctCode, title, statement, inputSpec, outputSpec, constraints, examples,
    tests, checker, verification, category, sourceUrl, sourceLicense } = catalogProblem;
  const generated = await sabotage({ correctCode, problemType, difficulty, tests, checker }, apiKey, onStatus);
  return saveProblem({
    id: `${id}-${Date.now()}`, sourceId: id, sourceUrl, sourceLicense,
    title, statement, inputSpec, outputSpec, constraints, examples, tests, checker, verification,
    category, correctCode, ...generated, difficulty, problemType,
    solved: false, createdAt: new Date().toISOString(),
  });
}

/** Replaces an exercise's sabotage with a new one. Returns the updated exercise. */
export async function regenerateExercise(problem, apiKey, onStatus = () => {}) {
  if (!problem.correctCode) throw new Error("Exercițiul nu are soluția de referință, deci nu poate fi regenerat.");
  const changes = { ...(await sabotage(problem, apiKey, onStatus)), draft: null, solved: false };
  return updateProblem(problem.id, changes) || { ...problem, ...changes };
}

// ─── Hints ──────────────────────────────────────────────────────────────────
const HINT_SCHEMA = { type: "OBJECT", properties: { hint: { type: "STRING" } }, required: ["hint"] };

export async function generateHint(problem, userCode, apiKey) {
  const prompt = `Analizezi codul C++ al unui student pentru problema "${problem.title}".
Cerință: ${(problem.statement || "").slice(0, 2000)}
Date de ieșire: ${(problem.outputSpec || "").slice(0, 600)}

Codul studentului:
\`\`\`cpp
${(userCode || "").slice(0, 12000)}
\`\`\`

O soluție corectă, doar ca să compari (NU o cita și NU o menționa):
\`\`\`cpp
${(problem.correctCode || "").slice(0, 12000)}
\`\`\`

Dă un INDICIU scurt (1-2 propoziții) despre următorul lucru de reparat, care orientează studentul fără să-i dezvăluie direct greșeala sau corectura. Răspunde în română.`;
  const { hint } = await geminiJson(apiKey, prompt, { schema: HINT_SCHEMA, maxTokens: 1024 });
  if (!hint) throw new Error("Nu am primit niciun indiciu. Încearcă din nou.");
  return hint;
}
