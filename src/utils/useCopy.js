import { useEffect, useRef, useState } from "react";
import { copyToClipboard } from "./copy";

/** Returns [feedback, copy]; feedback is shown for a moment after copying. */
export function useCopy() {
  const [feedback, setFeedback] = useState("");
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async (text) => {
    const ok = await copyToClipboard(text);
    clearTimeout(timer.current);
    setFeedback(ok ? "✓ Copiat" : "✗ Nu s-a copiat");
    timer.current = setTimeout(() => setFeedback(""), 1800);
  };
  return [feedback, copy];
}
