// Editing helpers for the code textarea. Text goes in through the browser's
// own command so Ctrl+Z keeps working; setting the value from React would wipe
// the undo history.
const INDENT = "  ";

function insertText(ta, text) {
  if (document.execCommand("insertText", false, text)) return;
  ta.setRangeText(text, ta.selectionStart, ta.selectionEnd, "end");
  ta.dispatchEvent(new Event("input", { bubbles: true }));
}

/** Tab: indents the selected lines, or inserts an indent. Shift+Tab: outdents. */
export function indent(ta, outdent) {
  const { value, selectionStart, selectionEnd } = ta;
  if (!outdent && !value.slice(selectionStart, selectionEnd).includes("\n")) { insertText(ta, INDENT); return; }

  const from = value.lastIndexOf("\n", selectionStart - 1) + 1;
  // A selection ending right after a newline doesn't include the next line.
  const last = selectionEnd > selectionStart && value[selectionEnd - 1] === "\n" ? selectionEnd - 1 : selectionEnd;
  const lineEnd = value.indexOf("\n", last);
  const to = lineEnd === -1 ? value.length : lineEnd;
  const before = value.slice(from, to);
  const after = before.split("\n")
    .map((line) => (outdent ? line.replace(/^(\t| {1,2})/, "") : line && INDENT + line)).join("\n");
  if (after === before) return;
  ta.setSelectionRange(from, to);
  insertText(ta, after);
  if (selectionStart === selectionEnd) {
    const caret = Math.max(from, selectionStart + after.length - before.length);
    ta.setSelectionRange(caret, caret);
  } else {
    ta.setSelectionRange(from, from + after.length);
  }
}
