import { useEffect, useState } from "react";
import LandingPage from "./pages/LandingPage";
import ProblemsPage from "./pages/ProblemsPage";
import DebugPage from "./pages/DebugPage";
import SettingsModal from "./components/SettingsModal";
import { getProblem } from "./utils/storage";
import { loadSettings } from "./utils/settings";
import { exerciseHref, parseRoute, problemsHref, useHash } from "./utils/router";
import "./App.css";

const goTo = (href) => { window.location.hash = href; };

function Exercise({ id, ...props }) {
  const [problem] = useState(() => getProblem(id));
  // Deleted, or opened from a link made in another browser: show the list.
  useEffect(() => { if (!problem) window.location.replace(problemsHref()); }, [problem]);
  return problem && <DebugPage problem={problem} {...props} />;
}

export default function App() {
  const route = parseRoute(useHash());
  const [settings, setSettings] = useState(loadSettings);
  const [showSettings, setShowSettings] = useState(false);
  const shared = { geminiKey: settings.geminiKey, onSettings: () => setShowSettings(true) };

  useEffect(() => { window.scrollTo(0, 0); }, [route.page, route.id]);

  return (
    <div className="app">
      {route.page === "landing" && (
        <LandingPage onEnter={() => goTo(problemsHref())} onSettings={shared.onSettings} />
      )}
      {route.page === "problems" && (
        <ProblemsPage onDebug={(problem) => goTo(exerciseHref(problem.id))} onBack={() => goTo("#/")} {...shared} />
      )}
      {route.page === "exercise" && (
        <Exercise key={route.id} id={route.id} onBack={() => goTo(problemsHref())} {...shared} />
      )}
      {showSettings && (
        <SettingsModal settings={settings} onSaved={setSettings} onClose={() => setShowSettings(false)} />
      )}
    </div>
  );
}
