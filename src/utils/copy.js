// Shared copy-to-clipboard utility with visual feedback
export async function copyToClipboard(text, setFeedback) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // Fallback for older browsers
    const ta = document.createElement("textarea");
    ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    document.execCommand("copy"); document.body.removeChild(ta);
  }
  setFeedback("Copied!");
  setTimeout(() => setFeedback(""), 1800);
}
