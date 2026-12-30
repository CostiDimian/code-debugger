import { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo, memo } from "react";
import { updateProblem } from "../utils/storage";
import { regenerateExercise, generateHint } from "../utils/problemService";
import { runTests } from "../utils/runner";
import { tokenize } from "../utils/cpp";
import { indent } from "../utils/editing";
import { count } from "../utils/text";
import { useCopy } from "../utils/useCopy";
import CopyButton from "../components/CopyButton";
import "./DebugPage.css";

// ─── C++ Syntax Highlighter ───────────────────────────────────────────────────
const Highlighted = memo(function Highlighted({ code }) {
  return tokenize(code).map((t, i) =>
    t.type === "ws" ? t.text : <span key={i} className={"hl-" + t.type}>{t.text}</span>
  );
});

// ─── Verdicts ─────────────────────────────────────────────────────────────────
const VERDICTS = {
  AC:  { short: "AC",  label: "Accepted" },
  WA:  { short: "WA",  label: "Wrong Answer" },
  TLE: { short: "TLE", label: "Time Limit Exceeded" },
  RE:  { short: "RE",  label: "Runtime Error" },
};

const fmtTime = (s) => `${Math.round((s || 0) * 1000)} ms`;
const fmtMem  = (kb) => ((kb || 0) >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb || 0} KB`);

// ─── Sub-components ───────────────────────────────────────────────────────────
const ExampleBlock = memo(function ExampleBlock({ ex }) {
  return (
    <div className="example-block">
      <div className="example-row">
        <div className="example-col">
          <div className="example-col-header">
            <span className="example-col-label">Intrare</span>
            <CopyButton text={ex.input} className="copy-btn-sm" />
          </div>
          <pre className="example-val">{ex.input}</pre>
        </div>
        <div className="example-col">
          <div className="example-col-header">
            <span className="example-col-label">Ieșire</span>
            <CopyButton text={ex.output} className="copy-btn-sm" />
          </div>
          <pre className="example-val">{ex.output}</pre>
        </div>
      </div>
      {ex.explanation && (
        <div className="example-explanation">
          <span className="expl-label">Explicație:</span> {ex.explanation}
        </div>
      )}
    </div>
  );
});

function IoRow({ label, value, wrong }) {
  return (
    <div className="test-io-row">
      <span className="test-io-label">{label}</span>
      <pre className={"test-io-val" + (wrong ? " wrong" : "")}>{value}</pre>
    </div>
  );
}

function ExpectedRow({ value, revealed, onToggle }) {
  return (
    <div className="test-io-row">
      <span className="test-io-label">Așteptat</span>
      <div className="reveal-row">
        {revealed && <pre className="test-io-val">{value}</pre>}
        <button className={"reveal-btn" + (revealed ? " active" : "")} onClick={onToggle}>
          {revealed ? "🙈 ascunde" : "👁 arată"}
        </button>
      </div>
    </div>
  );
}

const TestResultRow = memo(function TestResultRow({ r, i, revealed, onToggle }) {
  const v = VERDICTS[r.verdict] || VERDICTS.WA;
  const actual = r.actual?.trim()
    ? r.actual
    : r.verdict === "TLE" ? "(execuția a depășit limita de timp)" : "(niciun output)";
  return (
    <div className={"test-result " + (r.passed ? "pass" : "fail")}>
      <div className="test-result-header">
        <span className="test-status">
          <span className={"verdict-badge v-" + (r.verdict || "WA").toLowerCase()} title={v.label}>{v.short}</span>
          Test #{i + 1}
        </span>
        <span className="test-metrics">
          {r.time != null && <span title="Timp CPU">⏱ {fmtTime(r.time)}</span>}
          {r.memory != null && <span title="Memorie">▣ {fmtMem(r.memory)}</span>}
          <CopyButton text={r.input} className="copy-btn-sm" />
        </span>
      </div>
      <div className="test-io">
        <IoRow label="Input" value={r.input} />
        <ExpectedRow value={r.expected} revealed={revealed} onToggle={onToggle} />
        {r.error && <IoRow label="Eroare" value={r.error} wrong />}
        <IoRow label="Primit" value={actual} wrong={!r.passed} />
      </div>
    </div>
  );
});

const SavedTestRow = memo(function SavedTestRow({ t, i, revealed, onToggle }) {
  return (
    <div className="test-result neutral">
      <div className="test-result-header">
        <span className="test-status neutral">○ Test #{i + 1}</span>
        <CopyButton text={t.input} className="copy-btn-sm" />
      </div>
      <div className="test-io">
        <IoRow label="Input" value={t.input} />
        <ExpectedRow value={t.expected} revealed={revealed} onToggle={onToggle} />
      </div>
    </div>
  );
});

// ─── Code Editor ──────────────────────────────────────────────────────────────
const CodeEditor = memo(function CodeEditor({ code, onChange, onReset, readOnly }) {
  const textareaRef  = useRef(null);
  const highlightRef = useRef(null);
  const gutterRef    = useRef(null);
  const leaving      = useRef(false); // Escape, then Tab, moves focus out of the editor
  const [copyFeedback, copy] = useCopy();
  const lineCount = useMemo(() => code.split("\n").length, [code]);

  const syncScroll = useCallback(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    highlightRef.current.scrollTop  = ta.scrollTop;
    highlightRef.current.scrollLeft = ta.scrollLeft;
    gutterRef.current.scrollTop     = ta.scrollTop;
  }, []);

  useLayoutEffect(syncScroll, [code, syncScroll]);

  const handleKeyDown = (e) => {
    const wasLeaving = leaving.current;
    leaving.current = e.key === "Escape" || (wasLeaving && e.key === "Shift");
    if (e.key !== "Tab" || wasLeaving || readOnly || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    indent(e.currentTarget, e.shiftKey);
  };

  return (
    <div className="editor-pane">
      <div className="editor-header">
        <div className="editor-header-left">
          <span className="editor-lang">C++</span>
          <span className="editor-filename">main.cpp</span>
          <span className="editor-lines">{count(lineCount, "linie", "linii")}</span>
        </div>
        <div className="editor-header-right">
          <button
            className={"copy-btn" + (copyFeedback ? " copied" : "")}
            onClick={() => copy(code)}
          >
            {copyFeedback || "⎘ Copiază"}
          </button>
          <button className="btn btn-ghost btn-sm" onClick={onReset} disabled={readOnly} title="Revino la codul sabotat inițial">↺ Reset</button>
        </div>
      </div>
      <div className="editor-wrapper">
        <div className="editor-gutter" ref={gutterRef} aria-hidden="true">
          {Array.from({ length: lineCount }, (_, i) => <div key={i}>{i + 1}</div>)}
        </div>
        <div className="editor-code">
          <div className="hl-layer" ref={highlightRef} aria-hidden="true"><Highlighted code={code} />{"\n"}</div>
          <textarea
            ref={textareaRef}
            className="code-editor"
            value={code}
            onChange={e => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            onScroll={syncScroll}
            readOnly={readOnly}
            aria-label="Codul C++. Apasă Escape și apoi Tab ca să ieși din editor."
            autoComplete="off"
            wrap="off"
            spellCheck={false}
            autoCapitalize="none"
            autoCorrect="off"
          />
        </div>
      </div>
    </div>
  );
});

// ─── Main DebugPage ───────────────────────────────────────────────────────────
const TYPE_LABELS = { debug: "🐛 Debug", complete: "✏️ Completează", rewrite_lib: "📦 Reimplementează" };

export default function DebugPage({ problem: initialProblem, onBack, onSettings, geminiKey }) {
  const [problem, setProblem]           = useState(initialProblem);
  const [code, setCode]                 = useState(initialProblem.draft ?? initialProblem.buggyCode ?? "");
  const [results, setResults]           = useState(null);
  const [compileError, setCompileError] = useState("");
  const [running, setRunning]           = useState(false);
  const [runError, setRunError]         = useState("");
  const [activeTab, setActiveTab]       = useState("problem");
  const [mobileView, setMobileView]     = useState("problem"); // phones show one pane: problem | tests | code
  const [hint, setHint]                 = useState("");
  const [hintLoading, setHintLoading]   = useState(false);
  const [hintsShown, setHintsShown]     = useState(0);
  const [regenerating, setRegenerating] = useState(false);
  const [regenError, setRegenError]     = useState("");
  const [regenStatus, setRegenStatus]   = useState("");
  const [revealedTests, setRevealedTests] = useState({});
  const [unsaved, setUnsaved]           = useState(false);
  const busyRef = useRef(false); // a run or a regeneration is in progress
  const testsPanelRef = useRef(null);

  // New verdicts replace the list — start reading from the summary at the top.
  useEffect(() => {
    if (testsPanelRef.current) testsPanelRef.current.scrollTop = 0;
  }, [results, compileError]);

  const toggleReveal = useCallback((key) =>
    setRevealedTests(prev => ({ ...prev, [key]: !prev[key] })), []);

  const showPanel = useCallback((tab) => { setActiveTab(tab); setMobileView(tab); }, []);

  const original = problem.buggyCode || problem.correctCode || "";
  const edited   = code !== original;

  // The draft is saved shortly after typing stops, and at once when the page
  // is closed or left — a phone may never fire anything later than pagehide.
  const pendingDraft = useRef(null);
  const flushDraft = useCallback(() => {
    if (pendingDraft.current === null) return;
    const draft = pendingDraft.current;
    pendingDraft.current = null;
    try {
      updateProblem(initialProblem.id, { draft });
      setUnsaved(false);
    } catch { setUnsaved(true); }
  }, [initialProblem.id]);
  useEffect(() => {
    window.addEventListener("pagehide", flushDraft);
    return () => { window.removeEventListener("pagehide", flushDraft); flushDraft(); };
  }, [flushDraft]);
  useEffect(() => {
    if (pendingDraft.current === null) return;
    const timer = setTimeout(flushDraft, 500);
    return () => clearTimeout(timer);
  }, [code, flushDraft]);

  const handleEdit = useCallback((next) => { pendingDraft.current = next; setCode(next); }, []);

  const handleRegenerate = async () => {
    if (!geminiKey) { setRegenError("Adaugă token Gemini în Settings."); return; }
    if (busyRef.current) return;
    if (edited && !window.confirm("Regenerezi problema? Codul scris de tine se pierde.")) return;
    busyRef.current = true;
    setRegenerating(true); setRegenError("");
    try {
      const updated = await regenerateExercise(problem, geminiKey, setRegenStatus);
      pendingDraft.current = null;
      setProblem(updated);
      setCode(updated.buggyCode);
      setResults(null); setCompileError(""); setRunError("");
      setRevealedTests({}); setHintsShown(0); setHint("");
      showPanel("problem");
    } catch (e) { setRegenError(e.message); }
    setRegenStatus("");
    setRegenerating(false);
    busyRef.current = false;
  };

  const handleSubmit = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setRunning(true); setRunError(""); setCompileError(""); setResults(null);
    try {
      const { tests, results: res } = await runTests(problem, code);
      const changes = { tests };
      if (res.every(r => r.passed)) changes.solved = true;
      setResults(res);
      setProblem(prev => ({ ...prev, ...changes }));
      showPanel("tests");
      if (changes.solved || tests !== problem.tests) updateProblem(problem.id, changes);
    } catch (e) {
      if (e.name === "CompileError") { setCompileError(e.output || "Eroare de compilare."); showPanel("tests"); }
      else setRunError(e.name === "QuotaExceededError" ? "Rezultatul nu s-a putut salva: browserul nu mai are spațiu." : e.message);
    }
    busyRef.current = false;
    setRunning(false);
  }, [problem, code, showPanel]);

  // Ctrl/Cmd + Enter → Submit (except while the Settings modal is open)
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !document.querySelector(".modal-overlay")) {
        e.preventDefault();
        handleSubmit();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleSubmit]);

  const handleHint = useCallback(async () => {
    if (!geminiKey) { setHint("Adaugă token Gemini în Settings."); return; }
    setHintLoading(true); setHint("");
    try {
      setHint(await generateHint(problem, code, geminiKey));
    } catch (e) { setHint("Eroare: " + e.message); }
    setHintLoading(false);
  }, [geminiKey, problem, code]);

  const handleReset = () => {
    if (!edited || !window.confirm("Revii la codul inițial? Codul scris de tine se pierde.")) return;
    handleEdit(original);
  };

  const storedHints = problem.hints || [];
  const isTask      = problem.problemType === "complete" || problem.problemType === "rewrite_lib";
  const typeLabel   = TYPE_LABELS[problem.problemType] || TYPE_LABELS.debug;
  const sourceLabel = problem.sourceUrl?.replace(/^https?:\/\/(www\.)?/, "");
  const license     = problem.sourceLicense?.replace(/\s*—.*$/, "");

  const passed    = results ? results.filter(r => r.passed).length : 0;
  const total     = results?.length || 0;
  const allPassed = !!results && total > 0 && passed === total;
  const score     = total ? Math.round((passed / total) * 100) : 0;
  const maxTime   = results ? Math.max(0, ...results.map(r => r.time ?? 0)) : 0;
  const maxMem    = results ? Math.max(0, ...results.map(r => r.memory ?? 0)) : 0;

  let footerStatus;
  if (running) footerStatus = <span className="footer-hint">Se compilează și rulează pe Judge0…</span>;
  else if (runError) footerStatus = <div className="run-error">{runError}</div>;
  else if (unsaved) footerStatus = <div className="run-error">Codul nu se mai salvează: browserul nu mai are spațiu.</div>;
  else if (compileError) footerStatus = <div className="run-summary fail">✗ Eroare de compilare — detalii în tab-ul Teste</div>;
  else if (results) footerStatus = (
    <div className={"run-summary " + (allPassed ? "pass" : "fail")}>
      {allPassed ? `✓ Accepted · ${score}p` : `✗ ${passed}/${total} teste · ${score}p`}
    </div>
  );
  else footerStatus = <span className="footer-hint footer-shortcut"><kbd>Ctrl</kbd> + <kbd>Enter</kbd> pentru Submit</span>;

  return (
    <div className="debug-page">
      <header className="debug-header">
        <div className="debug-header-left">
          <button className="btn btn-ghost btn-sm" onClick={onBack} title="Înapoi la probleme">←<span className="hdr-label"> Înapoi</span></button>
          <div className="debug-title">
            <span className="debug-logo">[DBG]</span>
            <span className="debug-sep">/</span>
            <span className="debug-problem-name" title={problem.title}>{problem.title}</span>
          </div>
          <span className="debug-type-badge">{typeLabel}</span>
        </div>
        <div className="debug-header-right">
          <div className="debug-regen-area">
            {regenError && <span className="regen-error" title={regenError}>{regenError}</span>}
            <button
              className="btn btn-ghost btn-sm"
              onClick={handleRegenerate}
              disabled={regenerating || running}
              title="Generează alt sabotaj pentru aceeași problemă"
            >
              {regenerating
                ? <><span className="spinner" style={{width:12,height:12,flexShrink:0}}/><span className="hdr-label"> {regenStatus || "Se pregătește"}…</span></>
                : <>↺<span className="hdr-label"> Regenerează</span></>}
            </button>
          </div>
          {problem.solved && <span className="solved-badge">✓<span className="hdr-label"> Rezolvată</span></span>}
          <button className="btn btn-ghost btn-sm" onClick={onSettings} title="Settings" aria-label="Settings">⚙</button>
        </div>
      </header>

      <nav className="mobile-tabs">
        <button className={"mobile-tab" + (mobileView === "problem" ? " active" : "")} onClick={() => showPanel("problem")}>Cerință</button>
        <button className={"mobile-tab" + (mobileView === "tests" ? " active" : "")} onClick={() => showPanel("tests")}>
          Teste
          {results && <span className={"tab-badge " + (allPassed ? "pass" : "fail")}>{passed}/{total}</span>}
          {compileError && <span className="tab-badge fail">CE</span>}
        </button>
        <button className={"mobile-tab" + (mobileView === "code" ? " active" : "")} onClick={() => setMobileView("code")}>Cod</button>
      </nav>

      <div className={"debug-layout " + (mobileView === "code" ? "mv-code" : "mv-panel")}>
        {/* ── Left panel ── */}
        <div className="debug-left">
          <div className="panel-tabs">
            <button className={"panel-tab" + (activeTab === "problem" ? " active" : "")} onClick={() => showPanel("problem")}>Cerință</button>
            <button className={"panel-tab" + (activeTab === "tests" ? " active" : "")} onClick={() => showPanel("tests")}>
              Teste
              {results && <span className={"tab-badge " + (allPassed ? "pass" : "fail")}>{passed}/{total}</span>}
              {compileError && <span className="tab-badge fail">CE</span>}
            </button>
          </div>

          {activeTab === "problem" && (
            <div className="problem-statement">
              <div className="mobile-only statement-type">{typeLabel}</div>
              {sourceLabel && (
                <a className="source-line" href={problem.sourceUrl} target="_blank" rel="noreferrer" title="Enunțul original">
                  🔗 {sourceLabel}{license ? ` · ${license}` : ""}
                </a>
              )}

              {isTask && problem.bugsSummary && (
                <div className="task-box">
                  <div className="statement-label">Ce ai de făcut</div>
                  <div className="statement-text">{problem.bugsSummary}</div>
                </div>
              )}

              {[
                ["Cerința", problem.statement],
                ["Date de intrare", problem.inputSpec],
                ["Date de ieșire", problem.outputSpec],
                ["Restricții", problem.constraints],
              ].filter(([, v]) => v).map(([label, text]) => (
                <div key={label} className="statement-section">
                  <div className="statement-label">{label}</div>
                  <div className="statement-text">{text}</div>
                </div>
              ))}

              {problem.examples?.length > 0 && (
                <div className="statement-section">
                  <div className="statement-label">{problem.examples.length > 1 ? "Exemple" : "Exemplu"}</div>
                  {problem.examples.map((ex, i) => <ExampleBlock key={i} ex={ex} />)}
                </div>
              )}

              <div className="statement-section hint-section">
                <div className="statement-label">Ajutor</div>
                {storedHints.slice(0, hintsShown).map((h, i) => (
                  <div key={i} className="hint-box"><span className="hint-label">Hint {i + 1}</span>{h}</div>
                ))}
                {hint && <div className="hint-box ai"><span className="hint-label">AI</span>{hint}</div>}
                <div className="hint-actions">
                  {hintsShown < storedHints.length && (
                    <button className="btn btn-ghost btn-sm" onClick={() => setHintsShown(n => n + 1)}>
                      💡 Hint {hintsShown + 1}/{storedHints.length}
                    </button>
                  )}
                  <button className="btn btn-ghost btn-sm" onClick={handleHint} disabled={hintLoading}>
                    {hintLoading
                      ? <><span className="spinner" style={{width:12,height:12}}/> Analizez codul…</>
                      : "🤖 Hint AI pe codul tău"}
                  </button>
                </div>
              </div>

              {problem.solved && (
                <div className="statement-section">
                  <div className="statement-label">După rezolvare</div>
                  {!isTask && problem.bugsSummary && <div className="statement-text">{problem.bugsSummary}</div>}
                  {problem.correctCode && (
                    <details className="solution-reveal">
                      <summary>Vezi soluția de referință</summary>
                      <pre>{problem.correctCode}</pre>
                    </details>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === "tests" && (
            <div className="tests-panel" ref={testsPanelRef}>
              {compileError ? (
                <div className="compile-error">
                  <div className="compile-error-title">✗ Compilation Error</div>
                  <pre>{compileError}</pre>
                </div>
              ) : results ? (
                <div className="tests-list">
                  <div className={"tests-summary " + (allPassed ? "all-pass" : "some-fail")}>
                    <div>
                      <div>{allPassed ? "✓ Accepted — toate testele trecute" : `✗ ${passed}/${total} teste trecute`}</div>
                      <div className="tests-summary-meta">max {fmtTime(maxTime)} · max {fmtMem(maxMem)}</div>
                    </div>
                    <span className="tests-score">{score}p</span>
                  </div>
                  {results.map((r, i) => (
                    <TestResultRow key={i} r={r} i={i}
                      revealed={!!revealedTests[i]}
                      onToggle={() => toggleReveal(i)} />
                  ))}
                </div>
              ) : problem.tests?.length > 0 ? (
                <div className="tests-list">
                  <div className="tests-info">
                    {count(problem.tests.length, "test", "teste")}
                    {problem.verification === "examples+bruteforce"
                      ? " (exemplele din enunț + cazuri verificate cu o soluție de control)"
                      : problem.sourceId ? " oficiale" : ""} — apasă Submit pentru evaluare pe Judge0
                  </div>
                  {problem.tests.map((t, i) => (
                    <SavedTestRow key={i} t={t} i={i}
                      revealed={!!revealedTests[`pre_${i}`]}
                      onToggle={() => toggleReveal(`pre_${i}`)} />
                  ))}
                </div>
              ) : (
                <div className="tests-empty">
                  <div className="tests-empty-icon">▶</div>
                  <div>Apasă Submit — testele se vor evalua automat</div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ── Right: editor ── */}
        <div className="debug-right">
          <CodeEditor code={code} onChange={handleEdit} onReset={handleReset} readOnly={regenerating} />
          <div className="editor-footer">
            <div className="editor-footer-left">{footerStatus}</div>
            <div className="editor-footer-actions">
              <button className="btn btn-primary" onClick={handleSubmit} disabled={running || regenerating}>
                {running
                  ? <><span className="spinner" style={{width:14,height:14,flexShrink:0}}/> Evaluare...</>
                  : <><span>▶</span> Submit</>
                }
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
