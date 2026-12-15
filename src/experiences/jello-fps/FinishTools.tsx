import { useState } from "react";
import { Button } from "@base-ui/react/button";
import { Check, Clapperboard, Link2 } from "lucide-react";
import { challengeLink } from "./challenge";
import type { Run } from "./game";
import css from "./game.module.css";

export function FinishTools({ result, watch }: { result: Run; watch(): void }) {
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState("");
  async function copy() {
    const link = challengeLink(result);
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setManual(link);
    }
  }
  return (
    <div className={css.finishTools}>
      {result.canReplay && (
        <Button title="Replay shot (V)" onClick={watch}>
          <Clapperboard size={18} />
          Replay shot
        </Button>
      )}
      <Button onClick={copy} title="Copy a link with this board and your score" aria-live="polite">
        {copied ? <Check size={18} /> : <Link2 size={18} />}
        {copied ? "Link copied" : "Copy challenge"}
      </Button>
      {manual && (
        <input
          aria-label="Challenge link"
          value={manual}
          readOnly
          onFocus={(e) => e.target.select()}
          onClick={(e) => e.currentTarget.select()}
        />
      )}
    </div>
  );
}
