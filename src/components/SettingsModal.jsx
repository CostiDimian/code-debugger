import { useEffect, useState } from "react";
import { testJudge0 } from "../utils/runner";
import { DEFAULT_JUDGE0_HOST } from "../utils/judge0";
import { saveSettings } from "../utils/settings";
import "./SettingsModal.css";

const GEMINI_MODELS = [
  { id:"gemini-3.1-flash-lite",  label:"Gemini 3.1 Flash Lite",    badge:"RECOMANDAT", color:"green",  quota:"15 RPM · 250K TPM · 500 RPD" },
  { id:"gemini-2.5-flash",       label:"Gemini 2.5 Flash",         badge:"FREE",       color:"green",  quota:"5 RPM · 250K TPM · 20 RPD" },
  { id:"gemini-2.5-flash-lite",  label:"Gemini 2.5 Flash Lite",    badge:"FREE",       color:"green",  quota:"10 RPM · 250K TPM · 20 RPD" },
  { id:"gemini-3-flash-preview", label:"Gemini 3 Flash (preview)", badge:"FREE",       color:"green",  quota:"5 RPM · 250K TPM · 20 RPD" },
  { id:"gemini-2.5-pro",         label:"Gemini 2.5 Pro",           badge:"PAID",       color:"yellow", quota:"0 RPD pe free tier" },
];

const URL_RE = /^https?:\/\/[^\s/]+/i;

export default function SettingsModal({ settings, onSaved, onClose }) {
  const [key,     setKey]     = useState(settings.geminiKey);
  const [showKey, setShowKey] = useState(false);
  const [model,   setModel]   = useState(settings.geminiModel);
  const [j0host,  setJ0host]  = useState(settings.judge0Host);
  const [j0key,   setJ0key]   = useState(settings.judge0Key);
  const [showJ0,  setShowJ0]  = useState(false);
  const [j0status,setJ0status]= useState(null);
  const [tab,     setTab]     = useState("gemini");
  const [error,   setError]   = useState("");

  useEffect(() => {
    const onEsc = e => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [onClose]);

  const save = () => {
    if (j0host.trim() && !URL_RE.test(j0host.trim())) {
      setTab("judge0");
      setError("Adresa Judge0 trebuie să înceapă cu http:// sau https://.");
      return;
    }
    try {
      onSaved(saveSettings({ geminiKey: key, geminiModel: model, judge0Host: j0host, judge0Key: j0key }));
      onClose();
    } catch {
      setError("Setările nu s-au putut salva: browserul blochează stocarea sau nu mai are spațiu.");
    }
  };

  // Tests what is in the form, saved or not.
  const testJ0 = async () => {
    setJ0status("testing");
    try {
      await testJudge0({ host: j0host.trim() || DEFAULT_JUDGE0_HOST, key: j0key.trim() });
      setJ0status("ok");
    } catch (e) {
      setJ0status(e.message);
    }
  };

  // Only a press that starts on the backdrop closes the window, so selecting
  // text and releasing outside it doesn't throw the form away.
  return (
    <div className="modal-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Settings">

        <div className="modal-header">
          <div className="modal-title">⚙ Settings</div>
          <button className="modal-close" onClick={onClose} title="Închide" aria-label="Închide">✕</button>
        </div>

        <div className="modal-tabs">
          <button className={"modal-tab" + (tab === "gemini"   ? " active" : "")} onClick={() => setTab("gemini")}>🤖 Gemini AI</button>
          <button className={"modal-tab" + (tab === "judge0"   ? " active" : "")} onClick={() => setTab("judge0")}>⚡ Judge0</button>
        </div>

        <div className="modal-body">

          {/* ── Gemini ── */}
          {tab === "gemini" && <>
            <div className="settings-section">
              <div className="settings-label">API Key</div>
              <div className="settings-desc">
                Token gratuit de pe{" "}
                <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer" className="settings-link">
                  Google AI Studio
                </a>. Folosit doar pentru sabotarea soluției corecte și pentru hint-uri — codul tău e evaluat pe Judge0.
              </div>
              <div className="settings-input-row">
                <input aria-label="API Key" type={showKey ? "text" : "password"} className="settings-input"
                  value={key} onChange={e => setKey(e.target.value)}
                  placeholder="AIzaSy..." autoComplete="off" spellCheck={false} />
                <button className="btn btn-ghost btn-sm" onClick={() => setShowKey(!showKey)} title={showKey ? "Ascunde cheia" : "Arată cheia"}>
                  {showKey ? "🙈" : "👁"}
                </button>
              </div>
            </div>
            <div className="settings-section">
              <div className="settings-label">Model</div>
              <div className="settings-desc">
                La <code className="settings-code">429</code> (rate limit) aplicația trece automat pe alt model.
                Pe free tier, <strong>Gemini 3.1 Flash Lite</strong> are cea mai mare cotă (500 req/zi).
              </div>
              <div className="model-list">
                {GEMINI_MODELS.map(m => (
                  <button key={m.id} className={"model-option" + (model === m.id ? " active" : "")} onClick={() => setModel(m.id)}>
                    <div className="model-option-top">
                      <span className="model-option-name">{m.label}</span>
                      <span className={"model-badge model-badge--" + m.color}>{m.badge}</span>
                    </div>
                    <div className="model-option-id">{m.id}</div>
                    <div className="model-option-quota">{m.quota}</div>
                  </button>
                ))}
              </div>
              <input type="text" aria-label="Model" className="settings-input" style={{ marginTop: 6 }}
                value={model} onChange={e => setModel(e.target.value)}
                placeholder="model custom..." spellCheck={false} />
            </div>
          </>}

          {/* ── Judge0 ── */}
          {tab === "judge0" && <>
            <div className="settings-section">
              <div className="settings-label">Host Judge0</div>
              <input type="text" aria-label="Host Judge0" className="settings-input" value={j0host}
                onChange={e => { setJ0host(e.target.value); setJ0status(null); }} placeholder="https://ce.judge0.com" spellCheck={false} />
            </div>
            <div className="settings-section">
              <div className="settings-label">RapidAPI Key (opțional)</div>
              <div className="settings-input-row">
                <input aria-label="RapidAPI Key" type={showJ0 ? "text" : "password"} className="settings-input" value={j0key}
                  onChange={e => { setJ0key(e.target.value); setJ0status(null); }} placeholder="Cheie RapidAPI..." autoComplete="off" />
                <button className="btn btn-ghost btn-sm" onClick={() => setShowJ0(!showJ0)} title={showJ0 ? "Ascunde cheia" : "Arată cheia"}>
                  {showJ0 ? "🙈" : "👁"}
                </button>
              </div>
            </div>
            <div className="settings-section">
              <div className="settings-label">Test conexiune</div>
              <button className="btn btn-ghost btn-sm" onClick={testJ0} disabled={j0status === "testing"}>
                {j0status === "testing" ? <><span className="spinner" style={{ width: 12, height: 12 }} /> Testare...</> : "▶ Testează Judge0"}
              </button>
              {j0status && j0status !== "testing" && (
                <div className={"j0-status " + (j0status === "ok" ? "j0-ok" : "j0-err")}>
                  {j0status === "ok" ? "✓ Judge0 funcționează! GCC real activ." : "✗ " + j0status}
                </div>
              )}
            </div>
            <div className="settings-section">
              <div className="settings-label">Self-hosted</div>
              <pre className="settings-pre">{`git clone https://github.com/judge0/judge0\ncd judge0 && cp judge0.conf.example judge0.conf\ndocker-compose up -d\n# Host: http://localhost:2358`}</pre>
            </div>
          </>}

          {error && <div className="j0-status j0-err" role="alert">✗ {error}</div>}
        </div>

        <div className="modal-footer">
          <div className="modal-footer-model">
            <code className="settings-code" style={{ color: "var(--accent)" }}>{model}</code>
          </div>
          <div className="modal-footer-btns">
            <button className="btn btn-ghost" onClick={onClose}>Anulează</button>
            <button className="btn btn-primary" onClick={save}>Salvează</button>
          </div>
        </div>

      </div>
    </div>
  );
}
