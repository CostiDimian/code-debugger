<div align="center">

# Code Debugger

**Real competitive programming problems. Correct C++ solutions, sabotaged by AI. Your job is to fix them.**

![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-5-646CFF?style=flat-square&logo=vite&logoColor=white)
![Gemini](https://img.shields.io/badge/Sabotage-Gemini-8E75B2?style=flat-square&logo=googlegemini&logoColor=white)
![Judge0](https://img.shields.io/badge/Judge-Judge0%20%C2%B7%20GCC-00C46A?style=flat-square)

[Live app](https://code-debugger.costidimian.me) · [Features](#features) · [Screenshots](#screenshots) · [Getting started](#getting-started) · [How it works](#how-it-works) · [Importing problems](#importing-problems)

<img src=".github/assets/landing.png" alt="Code Debugger landing page" width="100%">

</div>

## Overview

Code Debugger is a browser-based training ground for reading, debugging and repairing C++ code. It is inspired by the *Software Interoperability* section of the Romanian AcadNet competition.

Each exercise starts from a real [infoarena](https://infoarena.ro) problem and a reference solution that has been checked on a real compiler. Gemini breaks that solution, you repair it, and Judge0 compiles and runs your code against every test.

The AI only sabotages code and writes hints. It never decides whether your answer is correct: every verdict comes from GCC.

> [!NOTE]
> The interface and the problem statements are in Romanian.

## Features

- **Three challenge modes**, each with three difficulty levels
- **Real evaluation** with a verdict, CPU time and memory usage for each test
- **31 problems and 140 tests** included, covering graphs, trees, dynamic programming, math, strings and more
- **Two kinds of help**: progressive hints for each exercise, and on-demand AI hints based on your current code
- **Built-in C++ editor** with syntax highlighting and `Ctrl`/`Cmd` + `Enter` to submit
- **Automatic drafts**: your code survives reloads and leaving the page
- **No backend**: a static app that keeps your exercises and settings in the browser
- **Responsive layout** with a dedicated tabbed view on phones

### Challenge modes

| Mode | In the app | What you do |
| --- | --- | --- |
| **Debug** | Debug | Find and fix bugs that were added without any comments giving them away |
| **Complete** | Completează | Fill in the sections replaced with `// TODO` |
| **Reimplement** | Reimplementează | Replace STL containers with your own pointer-based structures |

## Screenshots

### Pick a challenge

Choose a category, a specific problem or a random one, then set the difficulty and mode.

<img src=".github/assets/problems.png" alt="Challenge generator and list of saved exercises" width="100%">

### Debug the code

The statement, examples and hints sit next to the editor.

<img src=".github/assets/debug.png" alt="Problem statement beside the C++ editor" width="100%">

### Settings and mobile

<table>
  <tr>
    <td width="74%"><img src=".github/assets/settings.png" alt="Gemini model and API key settings"></td>
    <td width="26%"><img src=".github/assets/mobile.png" alt="Code editor on a phone"></td>
  </tr>
</table>

## Getting started

You need [Node.js](https://nodejs.org) 20 or newer and a free Gemini API key from [Google AI Studio](https://aistudio.google.com/app/apikey).

```bash
git clone https://github.com/CostiDimian/code-debugger.git
cd code-debugger
npm install
npm run dev
```

1. Open <http://localhost:5173/>.
2. Open **Settings**, paste your Gemini API key and save.
3. Select **Start Debugging**, configure a challenge and press **Generează** (Generate).

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Build for production into `docs/` |
| `npm run preview` | Serve the production build locally |
| `npm test` | Run the unit tests |
| `npm run lint` | Check the code with ESLint |
| `npm run import-problems` | Import problems from infoarena |
| `python main.py` | Run the importer through interactive prompts (in Romanian) |

> [!WARNING]
> `npm run build` empties `docs/` first. Put static files that must survive a build in `public/`.

### Judge0

The app uses the public Judge0 CE instance by default. It needs no key, but it is rate limited. In **Settings → Judge0** you can switch to a self-hosted instance or add a RapidAPI key.

### Where your data goes

API keys are stored unencrypted in your browser's `localStorage`, so avoid saving them on a shared computer. Requests go directly from your browser to Gemini (reference solutions, and your code when you ask for an AI hint) and to Judge0 (submitted code and test input).

## How it works

```mermaid
flowchart LR
    A[infoarena] -->|import and verify| B[(problems.json)]
    B -->|reference solution| C[Gemini sabotage]
    C --> D[Your editor]
    D -->|submit| E[Judge0 / GCC]
    B -->|tests| E
    E -->|verdict, time, memory| D
```

1. **Select.** A problem is taken from the local catalog.
2. **Sabotage.** Gemini rewrites the reference solution for the chosen mode and difficulty. If a model is rate limited, the app falls back to another one.
3. **Check.** The result is run on the problem's tests. If it still passes them all, or a `// TODO` exercise has no TODOs, Gemini tries again, up to three times in total. If Judge0 is unavailable, the run check is skipped.
4. **Judge.** Your submission runs on each test, and its output is compared with the expected output. Problems that allow any order use an order-independent comparison.

| Verdict | Meaning |
| --- | --- |
| `AC` | Accepted |
| `WA` | Wrong answer |
| `TLE` | Time limit exceeded |
| `RE` | Runtime error |
| `CE` | Compilation error |

### Project structure

```text
├── main.py                    Interactive wrapper for the importer
├── scripts/fetchProblems.js   infoarena importer with Judge0 verification
├── docs/                      Production build
└── src/
    ├── components/            Settings modal, copy button
    ├── data/problems.json     Problem catalog
    ├── pages/                 Landing, problem list, debugger
    └── utils/
        ├── problemService.js  Problem selection, sabotage, hints
        ├── gemini.js          Gemini client with retries and model fallback
        ├── judge0.js          Judge0 client and output comparison
        ├── runner.js          Runs a program on a problem's tests
        ├── cpp.js             C++ tokenizer and source clean-up
        ├── storage.js         Saved exercises (latest 40) and drafts
        ├── settings.js        API keys, model and judge server
        ├── router.js          Hash routes
        └── categories.js      Categories, difficulties and modes
```

## Importing problems

The importer reads its configuration from environment variables:

```bash
export GEMINI_API_KEY=your_key

npm run import-problems                                  # educational archive
npm run import-problems -- --category=graphs             # one category
npm run import-problems -- --slug=bfs --force            # re-import one problem
npm run import-problems -- --source=arhiva --limit=20    # full archive
```

In PowerShell, set the key with `$env:GEMINI_API_KEY = "your_key"`. To use a file instead, copy `.env.example` to `.env` and run `python main.py`, which loads it for you.

Gemini drafts each reference solution, which is saved only after it passes verification on Judge0:

| Source | Verification | In the catalog |
| --- | --- | --- |
| Educational archive (`edu`, default) | Official infoarena grader tests, small ones only | 23 problems, 88 tests |
| Full archive (`arhiva`) | Statement examples, plus agreement with an independent brute-force solution | 8 problems, 52 tests |

<details>
<summary><strong>Environment variables</strong></summary>

| Variable | Required | Default |
| --- | --- | --- |
| `GEMINI_API_KEY` | Yes | None |
| `GEMINI_MODEL` | No | `gemini-3.1-flash-lite` |
| `JUDGE0_HOST` | No | `https://ce.judge0.com` |
| `JUDGE0_KEY` | No | None |

</details>

## Credits

- Problems and official tests: [infoarena](https://infoarena.ro), licensed under [CC BY-NC 2.5](https://creativecommons.org/licenses/by-nc/2.5/). Attribution is required and commercial use is not permitted.
- Code execution: [Judge0](https://judge0.com)
- Sabotage and hints: [Google Gemini](https://ai.google.dev)
