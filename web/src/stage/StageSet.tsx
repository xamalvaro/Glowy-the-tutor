export type Night = "reading" | "math";

const ARCHES = [
  { r: 140, colour: "#ff5a6e" },
  { r: 122, colour: "#ffd23f" },
  { r: 104, colour: "#33c2bd" },
];
const BULBS = 15;

/** Neon arches behind Glowy, with bulbs that take turns. */
function Arches() {
  return (
    <svg className="arches" viewBox="0 0 320 240" preserveAspectRatio="xMidYMax meet">
      <path d="M8 240 V160 A152 152 0 0 1 312 160 V240Z" fill="#1c0f21" />
      {ARCHES.map(({ r, colour }) => (
        <g key={r} fill="none" stroke={colour}>
          <path
            d={`M${160 - r} 240 V160 A${r} ${r} 0 0 1 ${160 + r} 160 V240`}
            strokeWidth="12"
            strokeOpacity=".2"
          />
          <path d={`M${160 - r} 240 V160 A${r} ${r} 0 0 1 ${160 + r} 160 V240`} strokeWidth="4.5" />
        </g>
      ))}
      {[0, 1].map((turn) => (
        <g key={turn} className={`bulbs bulbs-${turn}`} fill="#fff8d6">
          {Array.from({ length: BULBS }, (_, i) => {
            if (i % 2 !== turn) return null;
            const a = Math.PI * (1 - i / (BULBS - 1));
            return (
              <circle
                key={i}
                cx={(160 + 152 * Math.cos(a)).toFixed(1)}
                cy={(160 - 152 * Math.sin(a)).toFixed(1)}
                r="4.5"
              />
            );
          })}
        </g>
      ))}
    </svg>
  );
}

/** A big book and pencil for reading night; an abacus and blocks for math. No letters or numbers. */
function Prop({ night, side }: { night: Night; side: "left" | "right" }) {
  if (night === "reading") {
    return side === "left" ? (
      <g>
        <rect x="8" y="72" width="78" height="18" rx="4" fill="#33c2bd" />
        <rect x="14" y="76" width="72" height="10" fill="#fff8ec" />
        <rect x="14" y="54" width="70" height="18" rx="4" fill="#ff5a6e" />
        <rect x="14" y="58" width="64" height="10" fill="#fff8ec" />
        <path d="M48 48 Q30 34 8 42 V14 Q30 6 48 20 Q66 6 88 14 V42 Q66 34 48 48Z" fill="#fff8ec" />
        <path d="M48 20 V48" stroke="#b9a998" strokeWidth="3" />
        <path
          d="M16 22 Q30 18 40 25 M16 31 Q30 27 40 34 M80 22 Q66 18 56 25 M80 31 Q66 27 56 34"
          stroke="#b9a998"
          strokeWidth="2.5"
          fill="none"
        />
        <path d="M48 48 L44 54 H52Z" fill="#ffd23f" />
      </g>
    ) : (
      <g>
        <rect x="26" y="50" width="44" height="40" rx="6" fill="#33c2bd" />
        <path d="M26 64 h44" stroke="#0f8f8b" strokeWidth="5" />
        <g transform="rotate(-10 40 50)">
          <path d="M32 50 V16 L39 4 L46 16 V50Z" fill="#ffd23f" />
          <path d="M32 16 L39 4 L46 16Z" fill="#f3c7a8" />
          <path d="M36.6 8 L39 4 L41.4 8Z" fill="#2a2030" />
        </g>
        <g transform="rotate(12 58 50)">
          <path d="M52 50 V22 L58 12 L64 22 V50Z" fill="#ff5a6e" />
          <path d="M52 22 L58 12 L64 22Z" fill="#f3c7a8" />
        </g>
      </g>
    );
  }
  return side === "left" ? (
    <g>
      <rect x="10" y="50" width="38" height="40" rx="5" fill="#33c2bd" />
      <rect x="50" y="50" width="38" height="40" rx="5" fill="#ff5a6e" />
      <path d="M30 48 L49 12 L68 48Z" fill="#ffd23f" strokeLinejoin="round" />
      <circle cx="29" cy="70" r="9" fill="#fff8ec" />
      <rect x="61" y="62" width="16" height="16" rx="2" fill="#fff8ec" />
    </g>
  ) : (
    <g>
      <path d="M12 90 V16 H84 V90" stroke="#fff8ec" strokeWidth="7" fill="none" />
      <path d="M12 36 H84 M12 56 H84 M12 76 H84" stroke="#b9a998" strokeWidth="3" />
      {["#ff5a6e", "#ffd23f", "#33c2bd"].map((colour, row) => (
        <g key={colour} className={`beads beads-${row}`} fill={colour}>
          <circle cx="26" cy={36 + row * 20} r="8" />
          <circle cx="43" cy={36 + row * 20} r="8" />
        </g>
      ))}
    </g>
  );
}

/** Speaker with tonight's prop on top. Its cones follow Glowy's voice through `--mouth`. */
function Speaker({ night, side }: { night: Night; side: "left" | "right" }) {
  return (
    <svg className={`speaker speaker-${side}`} viewBox="0 0 96 210">
      <g key={night} className="prop">
        <Prop night={night} side={side} />
      </g>
      <rect x="4" y="90" width="88" height="118" rx="8" fill="#2b2030" />
      <rect
        x="4"
        y="90"
        width="88"
        height="118"
        rx="8"
        fill="none"
        stroke="#5a4a63"
        strokeWidth="3"
      />
      <circle cx="48" cy="112" r="13" fill="#0b060d" />
      <circle className="cone" cx="48" cy="112" r="8" fill="#6b4a75" />
      <circle cx="48" cy="164" r="32" fill="#0b060d" />
      <g className="cone">
        <circle cx="48" cy="164" r="25" fill="#463850" stroke="#33c2bd" strokeWidth="3" />
        <circle cx="48" cy="164" r="9" fill="#33c2bd" />
      </g>
    </svg>
  );
}

/** Everything on stage around Glowy. Decoration only. Without a `night`, no speakers or props. */
export function StageSet({ night }: { night?: Night }) {
  return (
    <div className="set" aria-hidden="true">
      <Arches />
      <svg className="floor" viewBox="0 0 400 100" preserveAspectRatio="none">
        <path d="M34 0 H366 L400 88 H0Z" fill="#3a2343" />
        <path
          d="M100 0 L68 88 M167 0 L156 88 M233 0 L244 88 M300 0 L332 88 M24 26 H376 M13 54 H387"
          stroke="#6b4a75"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        />
        <path d="M0 88 H400 V100 H0Z" fill="#0b060d" />
        <path d="M0 88 H400" stroke="#ff5a6e" strokeWidth="3" vectorEffect="non-scaling-stroke" />
      </svg>
      {night && <Speaker night={night} side="left" />}
      {night && <Speaker night={night} side="right" />}
      <svg className="riser" viewBox="0 0 240 64">
        <path d="M6 24 V38 A114 24 0 0 0 234 38 V24Z" fill="#241628" />
        <path
          d="M6 38 A114 24 0 0 0 234 38"
          stroke="#ffd23f"
          strokeWidth="4"
          strokeDasharray="1 11"
          strokeLinecap="round"
          fill="none"
        />
        <ellipse cx="120" cy="24" rx="114" ry="22" fill="#6b4a75" />
        <ellipse cx="120" cy="24" rx="84" ry="15" fill="#ffd23f" opacity=".28" />
      </svg>
    </div>
  );
}
