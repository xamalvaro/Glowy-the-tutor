import type { CSSProperties, ReactNode } from "react";

const HAIR = "var(--hair)";
const EXTRA = "var(--extra)";

type Fan = { hair: string; extra: string; top: string; skin: string; behind: ReactNode };

/** Ten fans seen from behind, so no two neighbours match. Hair sits over a head at (50, 84), r 21. */
const FANS: Fan[] = [
  {
    // space buns
    hair: "#5b2a4e",
    extra: "#ff5a6e",
    top: "#33c2bd",
    skin: "#c98d66",
    behind: (
      <>
        <circle cx="32" cy="62" r="11" fill={HAIR} />
        <circle cx="68" cy="62" r="11" fill={HAIR} />
        <circle cx="50" cy="83" r="23" fill={HAIR} />
        <path d="M27 70 h10 M63 70 h10" stroke={EXTRA} strokeWidth="4" strokeLinecap="round" />
      </>
    ),
  },
  {
    // cap worn backwards
    hair: "#3a2430",
    extra: "#ffd23f",
    top: "#ff5a6e",
    skin: "#8a5a44",
    behind: (
      <>
        <circle cx="50" cy="86" r="22" fill={HAIR} />
        <path d="M27 82 Q28 58 50 58 Q72 58 73 82Z" fill={EXTRA} />
        <path d="M34 82 Q50 96 66 82Z" fill={EXTRA} />
        <circle cx="50" cy="59" r="3" fill="#22141c" />
      </>
    ),
  },
  {
    // long hair with a bow
    hair: "#a5573a",
    extra: "#fff8ec",
    top: "#6b4a75",
    skin: "#f0c29b",
    behind: (
      <>
        <path d="M27 84 Q26 60 50 60 Q74 60 73 84 L76 122 Q50 130 24 122Z" fill={HAIR} />
        <path d="M50 74 L36 66 V82Z M50 74 L64 66 V82Z" fill={EXTRA} />
        <circle cx="50" cy="74" r="4" fill="#ff5a6e" />
      </>
    ),
  },
  {
    // big round curls
    hair: "#3f2432",
    extra: "#33c2bd",
    top: "#ffd23f",
    skin: "#7a4a37",
    behind: (
      <>
        <circle cx="50" cy="76" r="32" fill={HAIR} />
        <path d="M20 68 Q50 44 80 68" stroke={EXTRA} strokeWidth="6" fill="none" />
      </>
    ),
  },
  {
    // cat ear headband
    hair: "#d9a441",
    extra: "#ff5a6e",
    top: "#0f8f8b",
    skin: "#f0c29b",
    behind: (
      <>
        <path d="M30 70 L32 48 L46 62Z M70 70 L68 48 L54 62Z" fill={EXTRA} />
        <path d="M27 86 Q26 60 50 60 Q74 60 73 86 L72 104 Q50 110 28 104Z" fill={HAIR} />
        <path d="M29 72 Q50 52 71 72" stroke={EXTRA} strokeWidth="4" fill="none" />
      </>
    ),
  },
  {
    // beanie with a pompom
    hair: "#3a2430",
    extra: "#33c2bd",
    top: "#e8d6df",
    skin: "#c98d66",
    behind: (
      <>
        <circle cx="50" cy="87" r="22" fill={HAIR} />
        <path d="M27 80 Q28 54 50 54 Q72 54 73 80Z" fill={EXTRA} />
        <rect x="25" y="76" width="50" height="10" rx="5" fill="#fff8ec" />
        <circle cx="50" cy="52" r="7" fill="#fff8ec" />
      </>
    ),
  },
  {
    // high ponytail
    hair: "#33222e",
    extra: "#ffd23f",
    top: "#ff5a6e",
    skin: "#e0a57e",
    behind: (
      <>
        <circle cx="50" cy="83" r="23" fill={HAIR} />
        <path d="M44 62 Q30 74 42 104 Q50 118 56 102 Q64 76 56 62Z" fill={HAIR} />
        <path d="M43 64 h14" stroke={EXTRA} strokeWidth="6" strokeLinecap="round" />
      </>
    ),
  },
  {
    // headphones
    hair: "#7b3f63",
    extra: "#fbeff4",
    top: "#33c2bd",
    skin: "#8a5a44",
    behind: (
      <>
        <circle cx="50" cy="83" r="23" fill={HAIR} />
        <path d="M26 82 Q26 54 50 54 Q74 54 74 82" stroke={EXTRA} strokeWidth="5" fill="none" />
        <rect x="19" y="76" width="11" height="20" rx="5" fill={EXTRA} />
        <rect x="70" y="76" width="11" height="20" rx="5" fill={EXTRA} />
      </>
    ),
  },
  {
    // headscarf
    hair: "#7fb0e8",
    extra: "#fbeff4",
    top: "#6b4a75",
    skin: "#c98d66",
    behind: (
      <>
        <path d="M26 86 Q26 59 50 59 Q74 59 74 86 L82 120 Q50 132 18 120Z" fill={HAIR} />
        <path d="M31 92 Q50 104 69 92" stroke={EXTRA} strokeWidth="3" fill="none" opacity=".6" />
      </>
    ),
  },
  {
    // two braids
    hair: "#5e3a2c",
    extra: "#ff5a6e",
    top: "#ffd23f",
    skin: "#7a4a37",
    behind: (
      <>
        <circle cx="50" cy="83" r="23" fill={HAIR} />
        <path
          d="M32 94 Q26 108 31 122 M68 94 Q74 108 69 122"
          stroke={HAIR}
          strokeWidth="11"
          strokeLinecap="round"
          fill="none"
        />
        <circle cx="31" cy="124" r="5" fill={EXTRA} />
        <circle cx="69" cy="124" r="5" fill={EXTRA} />
      </>
    ),
  },
];

/** One fan. In the dark until lit; then the colours come up and a tiny Glowy shines on the stick. */
function FanView({ index, on, newest }: { index: number; on: boolean; newest: boolean }) {
  const fan = FANS[index % FANS.length]!;
  const colours = {
    "--hair": fan.hair,
    "--extra": fan.extra,
    "--top": fan.top,
    "--skin": fan.skin,
    "--beat": `${(index * -0.37).toFixed(2)}s`,
  } as CSSProperties;
  return (
    <svg
      className={`fan${on ? " on" : ""}${newest ? " newest" : ""}`}
      viewBox="0 0 100 150"
      style={colours}
    >
      <g className="fanbody">
        <g className="fanarm">
          {on && <circle cx="82" cy="24" r="24" fill="#ffd23f" opacity=".24" />}
          <path
            d="M74 122 Q90 98 82 64"
            stroke="var(--skin)"
            strokeWidth="11"
            strokeLinecap="round"
            fill="none"
          />
          <rect x="78" y="34" width="8" height="32" rx="4" fill={on ? "#fff8ec" : "#5a4a63"} />
          <circle cx="82" cy="24" r="13" fill={on ? "#ffd23f" : "#463850"} />
          {on ? (
            <path
              d="M77 22v1 M87 22v1 M77 28 Q82 33 87 28"
              stroke="#2a2030"
              strokeWidth="2.6"
              strokeLinecap="round"
              fill="none"
            />
          ) : (
            <circle cx="82" cy="24" r="13" fill="none" stroke="#6b4a75" strokeWidth="2" />
          )}
        </g>
        <rect x="42" y="98" width="16" height="16" fill="var(--skin)" />
        <path d="M10 152 Q12 112 42 110 H58 Q88 112 90 152Z" fill="var(--top)" />
        {fan.behind}
      </g>
    </svg>
  );
}

/** The packed rows behind the fans she can light up. */
function BackRow() {
  return (
    <svg className="backrow" width="100%" height="100%" aria-hidden="true">
      <defs>
        <pattern id="heads" width="92" height="600" patternUnits="userSpaceOnUse">
          <rect y="108" width="92" height="492" fill="#241628" />
          <g fill="#2b1c33">
            <circle cx="23" cy="30" r="15" />
            <path d="M-6 110 Q0 48 23 46 Q46 48 52 110Z" />
          </g>
          <g fill="#241628">
            <circle cx="69" cy="42" r="16" />
            <path d="M40 110 Q46 60 69 58 Q92 60 98 110Z" />
            <path d="M-52 110 Q-46 60 -23 58 Q0 60 6 110Z" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#heads)" />
    </svg>
  );
}

/**
 * The crowd in front of the stage. `lit` of `total` fans hold a glowing lightstick.
 * Without a `label` it is only decoration.
 */
export function Crowd({ lit, total, label }: { lit: number; total: number; label?: string }) {
  return (
    <div
      className="crowd"
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      <BackRow />
      <div className="fans">
        {Array.from({ length: total }, (_, i) => (
          <FanView key={i} index={i} on={i < lit} newest={i === lit - 1} />
        ))}
      </div>
    </div>
  );
}
