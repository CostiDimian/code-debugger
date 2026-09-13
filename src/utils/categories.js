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
export { CF_CATEGORIES as PBINFO_CATEGORIES, CF_CATEGORIES as KN_CATEGORIES };

// ─── Difficulty levels — controlează intensitatea sabotajului (nu problema aleasă) ─
export const KN_DIFFICULTIES = {
  easy: {
    id: "easy",
    label: "Ușor",
    icon: "🟢",
    description: "2-4 bug-uri simple",
  },
  medium: {
    id: "medium",
    label: "Mediu",
    icon: "🟡",
    description: "4-6 bug-uri, sintaxă + logică",
  },
  hard: {
    id: "hard",
    label: "Greu",
    icon: "🔴",
    description: "8+ bug-uri, logică complexă",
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
    tag: "BUG HUNT",
    tagColor: "red",
  },
  {
    id: "complete",
    label: "Completează",
    icon: "✏️",
    description: "Completează părțile lipsă marcate cu // TODO",
    tag: "FILL IN",
    tagColor: "yellow",
  },
  {
    id: "rewrite_lib",
    label: "Reimplementează",
    icon: "📦",
    description: "Reimplementează funcții de librărie cu pointeri",
    tag: "LIBRARY",
    tagColor: "purple",
  },
];
