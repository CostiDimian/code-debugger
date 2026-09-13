// ─── Low-level Gemini caller — retry + model fallback ─────────────────────
// Shared by problemService.js (bug injection, hints). The scraper
// (scripts/fetchProblems.js) has its own Node-side copy since it can't use
// localStorage.

// gemini-3.1-flash-lite: 500 requests/day on the free tier (gemini-2.5-flash: 20).
const DEFAULT_MODEL = "gemini-3.1-flash-lite";

const getModel = () => {
  const s = localStorage.getItem("gemini_model") || DEFAULT_MODEL;
  return s.startsWith("gemini-") ? s : DEFAULT_MODEL;
};

const FALLBACK_MODELS = ["gemini-3.1-flash-lite", "gemini-2.5-flash-lite", "gemini-flash-lite-latest"];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Call Gemini's generateContent endpoint, with retry-with-backoff per model
 * and automatic fallback to the next model on rate limit / persistent error.
 *
 * @param {string} apiKey
 * @param {string} userPrompt
 * @param {object} opts
 * @param {string} [opts.systemPrompt]
 * @param {number} [opts.temp=0.4]
 * @param {number} [opts.maxTokens=2048]
 * @param {object} [opts.schema] - Gemini responseSchema; when set, the call
 *   uses responseMimeType "application/json" and the returned text is the
 *   raw JSON string (caller should JSON.parse it).
 * @returns {Promise<string>}
 */
export async function gemini(apiKey, userPrompt, opts = {}) {
  const { systemPrompt, temp = 0.4, maxTokens = 2048, schema } = opts;
  const primaryModel = getModel();
  const modelsToTry = [primaryModel, ...FALLBACK_MODELS.filter((m) => m !== primaryModel)];
  let lastError = null;

  const generationConfig = { temperature: temp, maxOutputTokens: maxTokens, topP: 0.95 };
  if (schema) {
    generationConfig.responseMimeType = "application/json";
    generationConfig.responseSchema = schema;
    // Thinking tokens count against maxOutputTokens and can silently eat the
    // whole budget before the visible JSON is written, truncating it mid-
    // string (finishReason MAX_TOKENS). We need the full JSON, not reasoning.
    generationConfig.thinkingConfig = { thinkingBudget: 0 };
  }

  for (let mi = 0; mi < modelsToTry.length; mi++) {
    const model = modelsToTry[mi];
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
    const isLastModel = mi === modelsToTry.length - 1;

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const body = { contents: [{ role: "user", parts: [{ text: userPrompt }] }], generationConfig };
        if (systemPrompt) body.system_instruction = { parts: [{ text: systemPrompt }] };

        const r = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });

        if (!r.ok) {
          let b = {};
          try { b = await r.json(); } catch { /* ignore */ }
          const m = b?.error?.message || `HTTP ${r.status}`;
          if (r.status === 429) {
            const s = m.match(/(\d+)s/)?.[1];
            lastError = new Error(`Rate limit${model !== primaryModel ? ` (${model})` : ""}.${s ? ` Retry în ${s}s.` : ""} Încearcă alt model Gemini în Settings.`);
            if (!isLastModel) break;
            throw lastError;
          }
          if (r.status === 403) throw new Error("Token fără permisiuni. Activează Generative Language API.");
          if (r.status >= 500 && attempt < 2) { await sleep(1000 * (attempt + 1)); continue; }
          lastError = new Error(`Gemini error ${r.status}: ${m}`);
          if (!isLastModel) break;
          throw lastError;
        }

        const d = await r.json();
        const t = d.candidates?.[0]?.content?.parts?.[0]?.text || "";
        if (!t) {
          if (attempt < 2) { await sleep(800); continue; }
          lastError = new Error("Răspuns gol Gemini.");
          if (!isLastModel) break;
          throw lastError;
        }
        return t;
      } catch (e) {
        if (e.message.includes("permisiuni")) throw e;
        lastError = e;
        if (attempt === 2) break;
        await sleep(800 * (attempt + 1));
      }
    }
  }
  throw lastError || new Error("Toate modelele au eșuat. Verifică tokenul în Settings.");
}
