# Code Debugger 🐛

Aplicație React inspirată de secțiunea **Interoperabilitate Software** de pe AcadNet: primești soluția C++ corectă a unei probleme reale, sabotată de AI, și trebuie s-o repari până trece testele oficiale pe un compilator real.

## Cum funcționează

1. **Probleme reale** — `src/data/problems.json` conține probleme din [arhiva educațională infoarena](https://infoarena.ro/arhiva-educationala) (conținut CC BY-NC 2.5): enunț, exemplu, teste oficiale de grader și o soluție de referință verificată pe Judge0.
2. **Sabotaj AI** — Gemini primește soluția corectă și o transformă, după modul ales:
   - **Debug** — bug-uri reale, fără comentarii care să le trădeze (verificat pe Judge0 că pică testele);
   - **Completează** — secțiuni înlocuite cu `// TODO`;
   - **Reimplementează** — containere STL înlocuite cu structuri proprii pe pointeri, cu funcții stub de completat.
3. **Evaluare reală** — Submit (sau `Ctrl+Enter`) compilează codul pe [Judge0](https://judge0.com) (GCC) și îl rulează pe fiecare test: verdict (AC / WA / TLE / RE / CE), timp și memorie.
4. **Ajutor** — hint-uri progresive generate odată cu sabotajul, plus un hint AI la cerere pe codul tău.

Gemini e folosit strict pentru sabotaj și hint-uri: nu inventează probleme, soluții sau rezultate de execuție.

## Setup

```bash
npm install
npm run dev
```

Deschide `http://localhost:5173/code-debugger/` și adaugă în **Settings** o cheie Gemini gratuită de pe [Google AI Studio](https://aistudio.google.com/app/apikey).

## Importul problemelor

```bash
GEMINI_API_KEY=xxxx npm run import-problems                        # toate categoriile
GEMINI_API_KEY=xxxx npm run import-problems -- --category=graphs
GEMINI_API_KEY=xxxx npm run import-problems -- --slug=bfs --force
```

`scripts/fetchProblems.js`:
- descarcă enunțul și testele oficiale (`grader_testN.in/.ok`) de pe infoarena, păstrând doar testele de corectitudine (sub 4000 de caractere — cele mari sunt teste de performanță);
- cere lui Gemini o soluție C++ (stdin/stdout) și o acceptă doar dacă trece **toate** testele reale pe Judge0, reîncercând cu feedback;
- sare peste problemele deja importate (`--force` le refă) și peste cele care acceptă mai multe răspunsuri corecte (ar necesita un checker special).

Variabile opționale: `GEMINI_MODEL` (implicit `gemini-3.1-flash-lite`), `JUDGE0_HOST`, `JUDGE0_KEY`.

## Structura

```
scripts/fetchProblems.js   # importer infoarena → problems.json, cu verificare pe Judge0
src/
├── data/problems.json     # catalogul de probleme reale
├── pages/                 # LandingPage, ProblemsPage, DebugPage
├── components/            # SettingsModal, CopyButton
└── utils/
    ├── problemService.js  # alegerea problemei, sabotaj Gemini, hint-uri
    ├── runner.js          # evaluare pe Judge0 (verdict, timp, memorie)
    ├── gemini.js          # client Gemini (retry + fallback între modele)
    ├── storage.js         # problemele generate, în localStorage (ultimele 40)
    └── categories.js      # categorii, dificultăți, tipuri de exercițiu
```

## Note

- Judge0 CE public (`ce.judge0.com`) nu cere cheie, dar are limită de cereri; în Settings poți seta alt host sau o cheie RapidAPI.
