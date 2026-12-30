// ─── User settings, in localStorage ─────────────────────────────────────────
import { DEFAULT_JUDGE0_HOST } from "./judge0.js";

export const DEFAULT_MODEL = "gemini-3.1-flash-lite";

const FIELDS = {
  geminiKey:   ["gemini_key", ""],
  geminiModel: ["gemini_model", DEFAULT_MODEL],
  judge0Host:  ["judge0_host", DEFAULT_JUDGE0_HOST],
  judge0Key:   ["judge0_key", ""],
};

// Storage access itself can throw (blocked cookies, some private modes).
const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };

export function loadSettings() {
  return Object.fromEntries(
    Object.entries(FIELDS).map(([name, [key, fallback]]) => [name, read(key)?.trim() || fallback])
  );
}

export function saveSettings(settings) {
  for (const [name, [key]] of Object.entries(FIELDS)) {
    localStorage.setItem(key, (settings[name] || "").trim());
  }
  return loadSettings();
}

export const judgeConfig = () => {
  const { judge0Host, judge0Key } = loadSettings();
  return { host: judge0Host, key: judge0Key };
};
