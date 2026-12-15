import { Button } from "@base-ui/react/button";
import { boards, medal, number, remix, type RecordBook } from "./boards";
import css from "./game.module.css";

// A tiny overhead diagram for each board, in the same order as the simulation.
const marks = [
  <g key="domino">
    <path d="M6 18 17 9 28 18 39 9 50 18" />
    <circle cx="28" cy="18" r="6" />
    <circle cx="17" cy="9" r="3" />
    <circle cx="39" cy="9" r="3" />
  </g>,
  <g key="wheel">
    {Array.from({ length: 8 }, (_, i) => (
      <circle key={i} cx="28" cy="4" r="2.25" transform={`rotate(${i * 45} 28 15)`} />
    ))}
    <path d="M25 15h6M28 12v6" />
  </g>,
  <g key="links">
    <path d="M10 6l36 18M10 24 46 6M28 5v20" />
    {[10, 28, 46].map((x) => (
      <g key={x}>
        <circle cx={x} cy="6" r="3" />
        <circle cx={x} cy="24" r="3" />
      </g>
    ))}
  </g>,
  <g key="portal">
    <ellipse cx="15" cy="15" rx="7" ry="12" />
    <ellipse cx="41" cy="15" rx="7" ry="12" />
    <path d="M2 15h24m4 0h24l-5-4m5 4-5 4" />
  </g>,
  <g key="snake">
    <path strokeDasharray="1 5" strokeWidth="4" d="M4 16C13-11 23 37 35 22L46 9" />
    <circle cx="46" cy="9" r="5" />
  </g>,
  <g key="pinball">
    <circle cx="13" cy="9" r="6" />
    <circle cx="43" cy="9" r="6" />
    <circle cx="28" cy="21" r="6" />
    <path d="M8 6l10 6M23 18l10 6M38 6l10 6" />
  </g>,
  <g key="bloom">
    {[0, 60, 120].map((a) => (
      <ellipse key={a} cx="28" cy="15" rx="5" ry="13" fill="none" transform={`rotate(${a} 28 15)`} />
    ))}
  </g>,
  <g key="eclipse" transform="rotate(-16 28 15)">
    <circle cx="28" cy="15" r="10" />
    <ellipse cx="28" cy="15" rx="25" ry="4" fill="none" />
    <circle cx="48" cy="17" r="2.5" />
  </g>,
  <g key="remix">
    <path d="M8 6h7c12 0 13 18 25 18h8l-5-5m5 5-5 4M8 24h7c12 0 13-18 25-18h8l-5 5m5-5-5-4" />
  </g>,
];

export function BoardPicker({
  selected,
  select,
  play,
  records,
  progress,
  pad,
}: {
  selected: number;
  select(id: number): void;
  play(id: number): void;
  records: RecordBook;
  progress: number;
  pad: boolean;
}) {
  return (
    <div className={css.boards}>
      <div className={css.kicker}>
        <span /> {progress} / {remix} cleared
      </div>
      <h2>Choose a board</h2>
      <div className={css.tiles}>
        {boards.map((entry, i) => {
          const best = records[i];
          const award = best && medal(best.shots, best.par);
          return (
            <Button
              key={entry.name}
              data-board={i}
              data-selected={selected === i}
              onFocus={() => select(i)}
              onPointerMove={(event) => {
                if (event.pointerType === "mouse" && (event.movementX || event.movementY) && selected !== i)
                  select(i);
              }}
              onClick={() => play(i)}
              aria-label={entry.name}
              aria-describedby={`board-${i}-description`}
            >
              <span>
                {i === remix ? "∞" : number(i)}
                <svg
                  aria-hidden="true"
                  viewBox="0 0 56 30"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                >
                  {marks[i]}
                </svg>
              </span>
              <strong>{entry.name}</strong>
              <small id={`board-${i}-description`} data-award={award}>
                {best ? `${award} · ${best.shots}` : entry.theme}
              </small>
            </Button>
          );
        })}
      </div>
      <p>{boards[selected].tip}</p>
      {pad && <small>D-pad to choose · A to play · B to return</small>}
    </div>
  );
}
