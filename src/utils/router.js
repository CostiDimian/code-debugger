// ─── Hash routes, so Back, reload and shared links work on a static host ────
//   #/                       landing
//   #/probleme               generator and saved exercises
//   #/probleme/<id>          one exercise
import { useSyncExternalStore } from "react";

const subscribe = (callback) => {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
};

const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

export function parseRoute(hash) {
  const [section, id] = hash.replace(/^#\/?/, "").split("/");
  if (section !== "probleme") return { page: "landing" };
  if (id) return { page: "exercise", id: decode(id) };
  return { page: "problems" };
}

export const problemsHref = () => "#/probleme";
export const exerciseHref = (id) => `#/probleme/${encodeURIComponent(id)}`;

export const useHash = () => useSyncExternalStore(subscribe, () => window.location.hash);
