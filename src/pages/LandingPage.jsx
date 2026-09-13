import { useEffect, useRef, useState } from "react";
import { loadCatalog } from "../utils/problemService";
import "./LandingPage.css";

const GLITCH_CHARS = "!<>-_\\/[]{}—=+*^?#@$%&";

function useGlitchText(text, active) {
  const ref = useRef(null);
  const iter = useRef(0);

  useEffect(() => {
    if (!active || !ref.current) return;
    iter.current = 0;
    const original = text;
    const interval = setInterval(() => {
      ref.current.textContent = original
        .split("")
        .map((char, i) => {
          if (i < iter.current) return original[i];
          if (char === " ") return " ";
          return GLITCH_CHARS[Math.floor(Math.random() * GLITCH_CHARS.length)];
        })
        .join("");
      if (iter.current >= original.length) clearInterval(interval);
      iter.current += 1;
    }, 40);
    return () => clearInterval(interval);
  }, [text, active]);

  return ref;
}

// [className, text] tokens per line; `bug` marks a sabotaged line in the teaser.
const PREVIEW = [
  { parts: [["kw", "#include"], ["str", " <bits/stdc++.h>"]] },
  { parts: [["kw", "using namespace "], ["id", "std"], ["punct", ";"]] },
  { parts: [] },
  { parts: [["kw", "int "], ["id", "main"], ["punct", "() {"]] },
  { parts: [["", "    "], ["kw", "long long "], ["id", "n"], ["punct", ", "], ["id", "s"], ["punct", " = "], ["num bug-text", "1"], ["punct", ";"]], bug: true },
  { parts: [["", "    "], ["id", "cin"], ["punct", " >> "], ["id", "n"], ["punct", ";"]] },
  { parts: [["", "    "], ["kw", "for "], ["punct", "("], ["kw", "int "], ["id", "i"], ["punct", " = "], ["num", "1"], ["punct", "; "], ["id", "i"], ["punct bug-text", " < "], ["id", "n"], ["punct", "; "], ["id", "i"], ["punct", "++)"]], bug: true },
  { parts: [["", "        "], ["id", "s"], ["punct", " += "], ["id", "i"], ["punct", ";"]] },
  { parts: [["", "    "], ["id", "cout"], ["punct", " << "], ["id", "s"], ["punct", ";"]] },
  { parts: [["punct", "}"]] },
];

export default function LandingPage({ onEnter, onSettings }) {
  const titleRef = useGlitchText("CODE DEBUGGER", true);

  const [stats, setStats] = useState(null);
  useEffect(() => {
    loadCatalog().then(
      (catalog) => setStats({
        problems: catalog.length,
        tests: catalog.reduce((n, p) => n + (p.tests?.length || 0), 0),
      }),
      () => {}
    );
  }, []);

  return (
    <div className="landing">
      <div className="landing-grid" />
      <div className="landing-glow" />
      <div className="scanline" />

      <nav className="landing-nav">
        <div className="nav-logo">
          <span className="logo-bracket">[</span>DBG<span className="logo-bracket">]</span>
        </div>
        <button className="btn btn-ghost btn-sm" onClick={onSettings}>
          ⚙ Settings
        </button>
      </nav>

      <main className="landing-main">
        <section className="landing-hero">
          <div className="landing-badge animate-fadeUp" style={{ animationDelay: "0.1s", opacity: 0 }}>
            <span className="badge-dot" />
            Probleme reale · Judge real
          </div>

          <h1 className="landing-title animate-fadeUp" style={{ animationDelay: "0.2s", opacity: 0 }}>
            <span ref={titleRef} className="title-glitch">CODE DEBUGGER</span>
            <span className="title-cursor" />
          </h1>

          <p className="landing-desc animate-fadeUp" style={{ animationDelay: "0.35s", opacity: 0 }}>
            Primești soluții C++ de 100 de puncte la <strong>probleme reale de pe infoarena</strong>,
            sabotate de AI cu bug-uri subtile. Găsește greșelile, repară codul și trece
            testele oficiale pe un <strong>compilator adevărat</strong>.
          </p>

          <div className="landing-actions animate-fadeUp" style={{ animationDelay: "0.5s", opacity: 0 }}>
            <button className="btn btn-primary btn-lg landing-cta" onClick={onEnter}>
              <span>Start Debugging</span>
              <span className="cta-arrow">→</span>
            </button>
            <span className="landing-note">Necesită o cheie Gemini gratuită pentru sabotaj și hint‑uri</span>
          </div>

          <div className="landing-stats animate-fadeUp" style={{ animationDelay: "0.65s", opacity: 0 }}>
            <div className="stat">
              <span className="stat-num">{stats ? stats.problems : "…"}</span>
              <span className="stat-label">probleme reale</span>
            </div>
            <div className="stat-divider" />
            <div className="stat">
              <span className="stat-num">{stats ? stats.tests : "…"}</span>
              <span className="stat-label">teste verificate</span>
            </div>
            <div className="stat-divider" />
            <div className="stat">
              <span className="stat-num">GCC</span>
              <span className="stat-label">evaluare Judge0</span>
            </div>
          </div>
        </section>

        <section className="landing-side animate-fadeUp" style={{ animationDelay: "0.45s", opacity: 0 }}>
          <div className="landing-preview">
            <div className="preview-bar">
              <span className="preview-dot red" />
              <span className="preview-dot yellow" />
              <span className="preview-dot green" />
              <span className="preview-filename">main.cpp</span>
              <span className="preview-status">✗ 0/10 teste</span>
            </div>
            <div className="preview-code">
              {PREVIEW.map((line, i) => (
                <div key={i} className={"code-line" + (line.bug ? " bug-line" : "")}>
                  <span className="ln">{i + 1}</span>
                  <span className="code-text">
                    {line.parts.map(([cls, txt], j) => <span key={j} className={cls || undefined}>{txt}</span>)}
                  </span>
                  {line.bug && <span className="bug-marker">← BUG</span>}
                </div>
              ))}
            </div>
          </div>

          <ol className="landing-steps">
            <li><span className="step-n">01</span>Alegi o problemă reală — sau lași zarul să aleagă — din grafuri, DP, arbori…</li>
            <li><span className="step-n">02</span>AI-ul strică soluția corectă: bug-uri, secțiuni lipsă sau STL de rescris cu pointeri</li>
            <li><span className="step-n">03</span>Repari codul și îl trimiți pe GCC real — verdict, timp și memorie pe fiecare test</li>
          </ol>
        </section>
      </main>

      <footer className="landing-footer">
        <span>Inspirat de AcadNet · Interoperabilitate Software</span>
        <span className="footer-sep">·</span>
        <a href="https://infoarena.ro/arhiva" target="_blank" rel="noreferrer">Probleme: infoarena.ro (CC BY-NC 2.5)</a>
        <span className="footer-sep">·</span>
        <span>Evaluare: Judge0</span>
      </footer>
    </div>
  );
}
