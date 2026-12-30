// ─── Categories — match the `category` field in src/data/problems.json ──────
// Populated by scripts/fetchProblems.js from infoarena.ro (CC BY-NC 2.5):
// hand-assigned for the educational archive (CATEGORY_SLUGS), picked by
// Gemini from exactly this list for the full archive (--source=arhiva) —
// so every id here is also a valid answer Gemini can give.

export const CF_CATEGORIES = [
  {
    id: "graphs",
    name: "Grafuri",
    icon: "🕸",
    description: "BFS, DFS, Dijkstra, componente conexe, flux maxim",
  },
  {
    id: "trees",
    name: "Arbori & Structuri avansate",
    icon: "🌳",
    description: "Arbori de intervale, Fenwick, LCA, păduri de mulțimi disjuncte",
  },
  {
    id: "dp",
    name: "Programare Dinamică",
    icon: "⚡",
    description: "LCS, subșir crescător maximal, parantezare optimă, DP clasic",
  },
  {
    id: "binary_search",
    name: "Căutare Binară",
    icon: "🔍",
    description: "Căutare binară pe răspuns și pe monotonie",
  },
  {
    id: "data_structures",
    name: "Structuri de Date",
    icon: "📚",
    description: "Deque, heap, statistici de ordine",
  },
  {
    id: "strings",
    name: "Șiruri de Caractere",
    icon: "🔤",
    description: "Potrivirea șirurilor, hashuri, trie",
  },
  {
    id: "math",
    name: "Matematică",
    icon: "🔢",
    description: "Euclid, ciur, ridicare la putere, invers modular, combinatorică",
  },
  {
    id: "sortare",
    name: "Sortare",
    icon: "📋",
    description: "Sortare prin comparare, radix sort",
  },
  {
    id: "backtracking",
    name: "Backtracking",
    icon: "🔄",
    description: "Permutări, combinări, submulțimi",
  },
  {
    id: "diverse",
    name: "Diverse",
    icon: "🧩",
    description: "Greedy, simulare, ad-hoc, geometrie, teoria jocurilor",
  },
];

// Alias so old imports (PBINFO_CATEGORIES) don't break
export { CF_CATEGORIES as PBINFO_CATEGORIES, CF_CATEGORIES as KN_CATEGORIES, CF_CATEGORIES as CATEGORIES };

// ─── Difficulty levels — controlează intensitatea sabotajului (nu problema aleasă) ─
export const KN_DIFFICULTIES = {
  easy: {
    id: "easy",
    label: "Ușor",
    icon: "🟢",
  },
  medium: {
    id: "medium",
    label: "Mediu",
    icon: "🟡",
  },
  hard: {
    id: "hard",
    label: "Greu",
    icon: "🔴",
  },
};

// Backward-compat alias
export { KN_DIFFICULTIES as DIFFICULTIES };

// ─── Problem types (challenge modes — unchanged) ──────────────────────────────
export const PROBLEM_TYPES = [
  {
    id: "debug",
    label: "Debug",
    icon: "🐛",
    description: "Găsește și repară bug-urile din sursă",
    amount: { easy: "2-4 bug-uri simple", medium: "4-6 bug-uri, sintaxă + logică", hard: "8+ bug-uri, logică complexă" },
    tag: "BUG HUNT",
    tagColor: "red",
  },
  {
    id: "complete",
    label: "Completează",
    icon: "✏️",
    description: "Completează părțile lipsă marcate cu // TODO",
    amount: { easy: "2-3 secțiuni scurte lipsă", medium: "4-5 secțiuni cheie lipsă", hard: "5+ secțiuni, inclusiv nucleul" },
    tag: "FILL IN",
    tagColor: "yellow",
  },
  {
    id: "rewrite_lib",
    label: "Reimplementează",
    icon: "📦",
    description: "Reimplementează structuri STL cu pointeri",
    amount: { easy: "1-2 funcții de rescris", medium: "2-3 funcții de rescris", hard: "3-4 funcții, cu structuri" },
    tag: "LIBRARY",
    tagColor: "purple",
  },
];
