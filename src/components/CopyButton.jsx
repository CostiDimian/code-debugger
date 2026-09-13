import { useState, memo } from "react";
import { copyToClipboard } from "../utils/copy";

const CopyButton = memo(function CopyButton({ text, className = "" }) {
  const [feedback, setFeedback] = useState("");
  return (
    <button
      className={"copy-btn " + className}
      onClick={e => { e.stopPropagation(); copyToClipboard(text, setFeedback); }}
      title="Copiază"
    >
      {feedback ? <span className="copy-ok">✓ {feedback}</span> : <span>⎘ Copiază</span>}
    </button>
  );
});

export default CopyButton;
