import type { ScreenCard } from "@/lesson/messages";
import { dicePatterns } from "@/lesson/dice";
import { numberLineGeometry, NL_WIDTH } from "@/lesson/numberLine";
import "@/app/cards.css";

/** What is on the LED wall: warm paper with big Atkinson Hyperlegible text. */
export function CardView({ card }: { card: ScreenCard | null }) {
  if (!card) {
    return (
      <div className="card card-idle">
        <div className="card-label">Tonight&apos;s show is about to start</div>
      </div>
    );
  }
  switch (card.kind) {
    case "word":
      return <WordCard card={card} />;
    case "sentence":
      return (
        <div className="card">
          <p className="sentence">{card.text}</p>
        </div>
      );
    case "numberLine":
      return <NumberLineCard card={card} />;
    case "groups":
      return <GroupsCard card={card} />;
  }
}

function WordCard({ card }: { card: Extract<ScreenCard, { kind: "word" }> }) {
  const parts = card.sounds.length > 0 ? card.sounds : [card.text];
  return (
    <div className="card">
      <div className="card-label">Tap your fingers for each sound</div>
      <div className="letters" role="img" aria-label={`The word ${card.text}`}>
        {parts.map((s, i) => (
          <span key={i} className={i < card.lit ? "on" : "off"}>
            {s}
          </span>
        ))}
      </div>
    </div>
  );
}

function NumberLineCard({ card }: { card: Extract<ScreenCard, { kind: "numberLine" }> }) {
  const g = numberLineGeometry(card);
  const description = `Number line from ${card.from} to ${card.to}. Start at ${card.start}.`;
  return (
    <div className="card">
      <div className="sum">{card.question}</div>
      <svg viewBox={`0 0 ${NL_WIDTH} 160`} className="numline" role="img" aria-label={description}>
        {g.hops.map((h, i) => {
          const mid = (h.x1 + h.x2) / 2;
          const lift = Math.min(70, 30 + (h.x2 - h.x1) * 0.3);
          const colour = i % 2 ? "#0f8f8b" : "#ff5a6e";
          return (
            <g key={i}>
              <path
                d={`M${h.x1} 86 Q${mid} ${86 - lift * 1.6} ${h.x2} 86`}
                stroke={colour}
                strokeWidth="5"
                fill="none"
              />
              <text
                x={mid}
                y={86 - lift * 0.8 - 8}
                textAnchor="middle"
                fontFamily="var(--font-display)"
                fontWeight="600"
                fontSize="24"
                fill={colour}
              >
                {h.label}
              </text>
            </g>
          );
        })}
        {g.pending && (
          <g>
            <path
              d={`M${g.pending.x1} 86 Q${(g.pending.x1 + g.pending.x2) / 2} 22 ${g.pending.x2} 86`}
              stroke="#7a6a5c"
              strokeWidth="5"
              strokeDasharray="10 8"
              fill="none"
            />
            <text
              x={(g.pending.x1 + g.pending.x2) / 2}
              y="42"
              textAnchor="middle"
              fontFamily="var(--font-display)"
              fontWeight="600"
              fontSize="30"
              fill="#7a6a5c"
            >
              +?
            </text>
          </g>
        )}
        <line x1="20" y1="90" x2="680" y2="90" stroke="#22141c" strokeWidth="4" />
        {g.ticks.map((t) => (
          <g key={t.value}>
            <line
              x1={t.x}
              y1={t.big ? 74 : 82}
              x2={t.x}
              y2={t.big ? 106 : 98}
              stroke={t.big ? "#22141c" : "#b9a998"}
              strokeWidth={t.big ? 6 : 2}
            />
            {t.label && (
              <text
                x={t.x}
                y="146"
                textAnchor="middle"
                fontFamily="var(--font-body)"
                fontWeight="700"
                fontSize={t.mark ? 42 : 34}
                fill="#22141c"
              >
                {t.value}
              </text>
            )}
          </g>
        ))}
        <circle cx={g.startX} cy="90" r="9" fill="#ffd23f" stroke="#22141c" strokeWidth="3" />
      </svg>
    </div>
  );
}

function GroupsCard({ card }: { card: Extract<ScreenCard, { kind: "groups" }> }) {
  return (
    <div className="card">
      <div className="sum">{card.question}</div>
      <div className="groups" role="img" aria-label={`${card.groups} groups of ${card.each}`}>
        {Array.from({ length: card.groups }, (_, g) => (
          <div key={g} className="group">
            {dicePatterns(card.each).map((die, k) => (
              <div key={k} className="die">
                {Array.from({ length: 9 }, (_, cell) => (
                  <i key={cell} className={die.includes(cell) ? "pip" : "gap"} />
                ))}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
