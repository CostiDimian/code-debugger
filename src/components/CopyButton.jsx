import { memo } from "react";
import { useCopy } from "../utils/useCopy";

const CopyButton = memo(function CopyButton({ text, className = "" }) {
  const [feedback, copy] = useCopy();
  return (
    <button
      type="button"
      className={"copy-btn " + className}
      onClick={() => copy(text)}
      title="Copiază"
    >
      {feedback ? <span className="copy-ok">{feedback}</span> : <span>⎘ Copiază</span>}
    </button>
  );
});

export default CopyButton;
