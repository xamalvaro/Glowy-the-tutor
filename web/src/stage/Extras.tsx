import type { CSSProperties } from "react";

const PAPER = ["#ff5a6e", "#33c2bd", "#ffd23f", "#fff"];

/**
 * Confetti for the end screen. It falls once, then rests where it landed.
 * It sits in the top 40% of the screen (the CSS sets the height) so it never covers the win.
 */
export function Confetti() {
  return (
    <svg className="confetti" aria-hidden="true" width="100%" height="100%">
      {Array.from({ length: 44 }, (_, i) => (
        <rect
          key={i}
          x={`${(i * 97) % 100}%`}
          y={`${4 + ((i * 61) % 90)}%`}
          width="10"
          height="6"
          rx="1.5"
          fill={PAPER[i % 4]}
          style={
            {
              "--turn": `${(i * 37) % 180}deg`,
              animationDelay: `${((i * 13) % 20) / 10}s`,
            } as CSSProperties
          }
        />
      ))}
    </svg>
  );
}

/** A puff of confetti from the stage when a new fan lights up. Stays on the stage. */
export function Burst() {
  return (
    <div className="burst" aria-hidden="true">
      {Array.from({ length: 18 }, (_, i) => {
        const a = Math.PI * (0.1 + (0.8 * i) / 17);
        const far = 70 + ((i * 29) % 60);
        return (
          <i
            key={i}
            style={
              {
                background: PAPER[i % 4],
                "--x": `${Math.round(Math.cos(a) * far)}px`,
                "--y": `${Math.round(-Math.sin(a) * far)}px`,
                "--turn": `${(i * 67) % 360}deg`,
              } as CSSProperties
            }
          />
        );
      })}
    </div>
  );
}

export function Sparkler() {
  return (
    <svg className="sparkler" width="44" height="110" viewBox="0 0 44 110" aria-hidden="true">
      <g className="sparks">
        {Array.from({ length: 14 }, (_, i) => {
          const a = -Math.PI / 2 + (i - 6.5) * 0.11;
          const r = 60 + (i % 3) * 18;
          return (
            <line
              key={i}
              x1="22"
              y1="104"
              x2={(22 + r * Math.cos(a)).toFixed(2)}
              y2={(104 + r * Math.sin(a)).toFixed(2)}
              stroke={i % 2 ? "#ffd23f" : "#fff3b0"}
              strokeWidth="2"
              strokeLinecap="round"
            />
          );
        })}
      </g>
      <rect x="14" y="100" width="16" height="10" fill="#0b060d" />
    </svg>
  );
}
