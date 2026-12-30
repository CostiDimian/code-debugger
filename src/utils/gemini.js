// ─── Gemini client: retries, then falls back to other models ────────────────
import { loadSettings } from "./settings.js";

const FALLBACK_MODELS = ["gemini-3.1-flash-lite", "gemini-2.5-flash-lite", "gemini-flash-lite-latest"];
const ATTEMPTS = 3;
const TIMEOUT_MS = 90000;

export class GeminiError extends Error {
  name = "GeminiError";
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// One model. Resolves to the text, or throws; `fatal` errors (a bad key) would
// repeat on every model, so the caller doesn't try the next one.
async function callModel(model, apiKey, contents, baseConfig) {
  const generationConfig = { ...baseConfig };
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  let error;

  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    if (attempt) await sleep(1000 * attempt);
    let resp;
    try {
      resp = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({ contents, generationConfig }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      error = new GeminiError("Nu pot contacta Gemini. Verifică conexiunea la internet.");
      continue;
    }

    const data = await resp.json().catch(() => ({}));
    if (resp.ok) {
      const candidate = data.candidates?.[0];
      const text = (candidate?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || "").join("");
      if (candidate?.finishReason === "MAX_TOKENS") throw new GeminiError("Răspunsul Gemini a fost prea lung și s-a trunchiat.");
      if (text) return text;
      error = new GeminiError("Gemini a trimis un răspuns gol.");
      continue;
    }

    const message = data.error?.message || `HTTP ${resp.status}`;
    if (resp.status === 401 || resp.status === 403 || /api key/i.test(message)) {
      throw Object.assign(new GeminiError("Gemini a refuzat cheia. Verific-o în Settings."), { fatal: true });
    }
    if (resp.status === 400 && generationConfig.thinkingConfig && /thinking/i.test(message)) {
      delete generationConfig.thinkingConfig; // this model can't turn thinking off
      error = new GeminiError(`Gemini: ${message}`);
      continue;
    }
    if (resp.status === 429) throw new GeminiError("Ai atins limita de cereri Gemini. Încearcă mai târziu sau alege alt model în Settings.");
    error = new GeminiError(`Gemini: ${message}`);
    if (resp.status < 500) throw error;
  }
  throw error;
}

/** Asks for JSON matching `schema` (a Gemini responseSchema) and returns it parsed. */
export async function geminiJson(apiKey, prompt, { schema, temp = 0.5, maxTokens = 2048 }) {
  const key = apiKey?.trim();
  if (!key) throw new GeminiError("Adaugă o cheie Gemini în Settings.");

  const config = {
    temperature: temp, maxOutputTokens: maxTokens, topP: 0.95,
    responseMimeType: "application/json", responseSchema: schema,
    // Thinking tokens count against maxOutputTokens and can use up the whole
    // budget before the visible JSON is written.
    thinkingConfig: { thinkingBudget: 0 },
  };
  const contents = [{ role: "user", parts: [{ text: prompt }] }];
  let firstError;
  for (const model of new Set([loadSettings().geminiModel, ...FALLBACK_MODELS])) {
    try {
      const text = await callModel(model, key, contents, config);
      try { return JSON.parse(text); } catch { throw new GeminiError("Gemini a trimis un răspuns invalid."); }
    } catch (e) {
      if (e.fatal) throw e;
      firstError ??= e; // the chosen model's own problem is the useful one to show
    }
  }
  throw firstError;
}
