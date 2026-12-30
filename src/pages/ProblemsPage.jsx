import { useState, useEffect, useRef, useMemo } from "react";
import { getProblems, deleteProblem } from "../utils/storage";
import { PROBLEM_TYPES, CF_CATEGORIES, KN_DIFFICULTIES } from "../utils/categories";
import { loadCatalog, pickRandomProblem, createExercise, ANY_CATEGORY } from "../utils/problemService";
import { count } from "../utils/text";
import "./ProblemsPage.css";

const DIFF_ORDER = ["easy", "medium", "hard"];
const CATEGORY_BY_ID = Object.fromEntries(CF_CATEGORIES.map(c => [c.id, c]));
const ANY_OPTION = { id: ANY_CATEGORY, name: "Orice categorie", icon: "🎲", description: "O problemă aleatorie din tot catalogul" };
const CATEGORY_OPTIONS = [ANY_OPTION, ...CF_CATEGORIES];

export default function ProblemsPage({ onDebug, onBack, onSettings, geminiKey }) {
  const [problems, setProblems]                   = useState(getProblems);
  const [generating, setGenerating]               = useState(false);
  const [genError, setGenError]                   = useState("");
  const [genStatus, setGenStatus]                 = useState("");
  const [selectedCategory, setSelectedCategory]   = useState(ANY_CATEGORY);
  const [selectedDifficulty, setSelectedDifficulty] = useState("medium");
  const [selectedType, setSelectedType]           = useState("debug");
  const [selectedProblemId, setSelectedProblemId] = useState("random");
  const [showCategoryPicker, setShowCategoryPicker] = useState(false);

  const dropdownRef = useRef(null);
  const [catalog, setCatalog]           = useState(null);
  const [catalogError, setCatalogError] = useState("");

  useEffect(() => { loadCatalog().then(setCatalog, e => setCatalogError(e.message)); }, []);

  useEffect(() => {
    const handler = e => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target))
        setShowCategoryPicker(false);
    };
    const onKey = e => { if (e.key === "Escape") setShowCategoryPicker(false); };
    document.addEventListener("mousedown", handler);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", handler);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  const refresh = () => setProblems(getProblems());

  const catalogInCategory = useMemo(() => {
    if (!catalog) return [];
    return selectedCategory === ANY_CATEGORY ? catalog : catalog.filter(p => p.category === selectedCategory);
  }, [catalog, selectedCategory]);

  const countFor = id => !catalog ? 0 : id === ANY_CATEGORY ? catalog.length : catalog.filter(p => p.category === id).length;

  // ─── Generate ──────────────────────────────────────────────────────────────
  const handleGenerate = async () => {
    if (!geminiKey) { setGenError("Adaugă token Gemini în Settings — necesar pentru sabotaj."); return; }
    setGenerating(true);
    setGenError("");
    setShowCategoryPicker(false);

    try {
      const catalogProblem = selectedProblemId === "random"
        ? pickRandomProblem(catalog, selectedCategory, problems.map(p => p.sourceId))
        : catalogInCategory.find(p => p.id === selectedProblemId);

      await createExercise(catalogProblem, selectedType, selectedDifficulty, geminiKey, setGenStatus);
      setProblems(getProblems());
      setGenStatus("");
    } catch (e) {
      setGenError(e.name === "QuotaExceededError" ? "Browserul nu mai are spațiu. Șterge câteva probleme vechi." : e.message);
      setGenStatus("");
    }

    setGenerating(false);
  };

  const handleDelete = id => {
    if (window.confirm("Ștergi această problemă?")) { deleteProblem(id); refresh(); }
  };

  const cat = CATEGORY_OPTIONS.find(c => c.id === selectedCategory);
  const amount = PROBLEM_TYPES.find(t => t.id === selectedType).amount;

  return (
    <div className="problems-page">
      <div className="problems-grid-bg" />

      <header className="problems-header">
        <div className="header-left">
          <button className="btn btn-ghost btn-sm" onClick={onBack}>← Înapoi</button>
          <div className="header-title">
            <span className="header-logo">[DBG]</span>
            <span className="header-sep">/</span>
            <span className="header-section">Probleme</span>
          </div>
        </div>
        <div className="header-right">
          <span className="problems-count">{count(problems.length, "problemă", "probleme")}</span>
          <button className="btn btn-ghost btn-sm" onClick={onSettings}>⚙ Settings</button>
        </div>
      </header>

      <div className="problems-content">

        {/* ── Generate Panel ── */}
        <div className="gen-panel">
          <div className="gen-panel-inner">
            <div className="gen-panel-title">
              <span className="gen-icon">⚡</span>
              Problemă reală (arhivă locală)
            </div>
            <p className="gen-desc">
              Alege dificultatea sabotajului și tipul de exercițiu — categoria e opțională. Enunțurile vin de pe{" "}
              <a href="https://infoarena.ro/arhiva" target="_blank" rel="noreferrer"
                 style={{ color: "var(--accent)", textDecoration: "underline" }}>
                infoarena.ro
              </a>{" "}
              (CC BY-NC 2.5), iar soluția corectă e verificată pe compilator real. Gemini doar sabotează sursa corectă.
            </p>

            {catalogError && <div className="gen-error">{catalogError}</div>}
            {catalog && catalog.length === 0 && (
              <div className="gen-error">
                Catalogul local e gol. Rulează <code className="settings-code">python main.py</code> pentru a importa probleme reale de pe infoarena.ro.
              </div>
            )}

            {/* Row 1: Category */}
            <div className="gen-row">
              <div className="gen-row-label">Categorie</div>
              <div className="cat-dropdown-wrapper" ref={dropdownRef}>
                <button type="button" className="category-select" onClick={() => setShowCategoryPicker(!showCategoryPicker)}
                  disabled={generating} aria-expanded={showCategoryPicker}>
                  <span className="cat-icon">{cat?.icon}</span>
                  <span className="cat-name">{cat?.name}</span>
                  <span className="cat-arrow">{showCategoryPicker ? "▲" : "▼"}</span>
                </button>
                {showCategoryPicker && (
                  <div className="category-dropdown">
                    {CATEGORY_OPTIONS.map(c => {
                      const available = countFor(c.id);
                      return (
                        <button
                          key={c.id}
                          className={"cat-option" + (c.id === selectedCategory ? " active" : "")}
                          onClick={() => { setSelectedCategory(c.id); setSelectedProblemId("random"); setShowCategoryPicker(false); }}
                          disabled={available === 0}
                        >
                          <span className="cat-opt-icon">{c.icon}</span>
                          <div>
                            <div className="cat-opt-name">{c.name} <span style={{ color: "var(--text3)", fontWeight: 400 }}>({available})</span></div>
                            <div className="cat-opt-desc">{c.description}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Row 2: specific problem (optional) */}
            <div className="gen-row">
              <label className="gen-row-label" htmlFor="problem">Problemă</label>
              <select
                id="problem"
                className="problem-select"
                value={selectedProblemId}
                onChange={e => setSelectedProblemId(e.target.value)}
                disabled={generating}
              >
                <option value="random">
                  {!catalog && !catalogError ? "Se încarcă catalogul…" : selectedCategory === ANY_CATEGORY ? "🎲 Aleatoriu" : "🎲 Aleatoriu din categorie"}
                </option>
                {catalogInCategory.map(p => (
                  <option key={p.id} value={p.id}>{p.title}</option>
                ))}
              </select>
            </div>

            {/* Row 3: Difficulty */}
            <div className="gen-row">
              <div className="gen-row-label">Dificultate sabotaj</div>
              <div className="diff-pills">
                {DIFF_ORDER.map(id => {
                  const d = KN_DIFFICULTIES[id];
                  return (
                    <button
                      key={id}
                      className={"diff-pill diff-pill--" + id + (selectedDifficulty === id ? " active" : "")}
                      onClick={() => setSelectedDifficulty(id)}
                      disabled={generating}
                    >
                      <span className="diff-pill-icon">{d.icon}</span>
                      <div className="diff-pill-body">
                        <span className="diff-pill-label">{d.label}</span>
                        <span className="diff-pill-desc">{amount[id]}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Row 4: Problem type */}
            <div className="gen-row">
              <div className="gen-row-label">Tip Challenge</div>
              <div className="type-pills">
                {PROBLEM_TYPES.map(pt => (
                  <button
                    key={pt.id}
                    className={"type-pill" + (selectedType === pt.id ? " active" : "")}
                    onClick={() => setSelectedType(pt.id)}
                    disabled={generating}
                  >
                    <span className="type-pill-icon">{pt.icon}</span>
                    <div className="type-pill-body">
                      <span className="type-pill-label">{pt.label}</span>
                      <span className="type-pill-desc">{pt.description}</span>
                    </div>
                    <span className={"type-pill-tag tag-" + pt.tagColor}>{pt.tag}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Footer */}
            <div className="gen-footer-row">
              <div className="gen-summary">
                <span className="gen-summary-item">{cat?.icon} {cat?.name}</span>
                <span className="gen-summary-sep">·</span>
                <span className={"gen-summary-diff diff-" + selectedDifficulty}>
                  {KN_DIFFICULTIES[selectedDifficulty]?.icon} {amount[selectedDifficulty]}
                </span>
                {!geminiKey && (
                  <>
                    <span className="gen-summary-sep">·</span>
                    <span style={{ color: "var(--yellow)", fontFamily: "var(--mono)", fontSize: 11 }}>
                      ⚠ Fără Gemini — sabotajul nu poate rula
                    </span>
                  </>
                )}
              </div>
              <button
                className="btn btn-primary gen-submit"
                onClick={handleGenerate}
                disabled={generating || catalogInCategory.length === 0}
              >
                {generating ? (
                  <><span className="spinner" style={{ width: 14, height: 14, flexShrink: 0 }} /> {genStatus || "Se pregătește"}…</>
                ) : (
                  <><span>⚡</span> Generează</>
                )}
              </button>
            </div>

            {genError && <div className="gen-error">{genError}</div>}
          </div>
        </div>

        {/* ── Problems List ── */}
        {problems.length === 0 ? (
          <div className="problems-empty">
            <div className="empty-icon">{"{ }"}</div>
            <div className="empty-title">Nicio problemă încă</div>
            <div className="empty-desc">Generează prima problemă folosind panoul de sus.</div>
          </div>
        ) : (
          <div className="problems-list">
            {problems.map((p, i) => (
              <div key={p.id} className="problem-card" style={{ animationDelay: `${i * 0.05}s` }}>
                <div className="problem-card-left">
                  <div className="problem-card-num">#{i + 1}</div>
                  <div>
                    <div className="problem-card-title">{p.title}</div>
                    <div className="problem-card-meta">
                      {CATEGORY_BY_ID[p.category] && (
                        <span className="meta-cat">
                          {CATEGORY_BY_ID[p.category].icon} {CATEGORY_BY_ID[p.category].name}
                        </span>
                      )}
                      {p.sourceUrl && (
                        <a
                          href={p.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="meta-cf-link"
                          onClick={e => e.stopPropagation()}
                        >
                          🔗 sursă
                        </a>
                      )}

                      {p.difficulty && (
                        <>
                          <span className="meta-sep">·</span>
                          <span className={"meta-diff diff-" + p.difficulty}>
                            {KN_DIFFICULTIES[p.difficulty]?.icon} {KN_DIFFICULTIES[p.difficulty]?.label}
                          </span>
                        </>
                      )}

                      {p.problemType && (
                        <>
                          <span className="meta-sep">·</span>
                          <span className="meta-type">
                            {{ debug: "🐛", complete: "✏️", rewrite_lib: "📦" }[p.problemType]}{" "}
                            {{ debug: "Debug", complete: "Completează", rewrite_lib: "Lib" }[p.problemType]}
                          </span>
                        </>
                      )}

                      <span className="meta-sep">·</span>
                      <span className="meta-date">
                        {new Date(p.createdAt).toLocaleDateString("ro-RO")}
                      </span>
                      <span className="meta-sep">·</span>
                      <span className={"meta-status " + (p.solved ? "solved" : "unsolved")}>
                        {p.solved ? "✓ Rezolvată" : "○ Nerezolvată"}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="problem-card-right">
                  <button className="btn btn-ghost btn-sm" onClick={() => onDebug(p)}>
                    Debug →
                  </button>
                  <button className="btn btn-danger btn-sm" title="Șterge problema" aria-label={"Șterge " + p.title} onClick={() => handleDelete(p.id)}>
                    ✕
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
