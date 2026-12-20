/**
 * Confetti for the end screen. Fixed positions so it does not move on its own.
 * It sits in the top 40% of the screen (the CSS sets the height) so it never covers the win.
 */
export function Confetti() {
  const colours = ["#ff5a6e", "#33c2bd", "#ffd23f", "#fff"];
  return (
    <svg className="confetti" aria-hidden="true" width="100%" height="100%">
      {Array.from({ length: 34 }, (_, i) => (
        <rect
          key={i}
          x={`${(i * 97) % 100}%`}
          y={`${4 + ((i * 61) % 90)}%`}
          width="9"
          height="5"
          rx="1.5"
          fill={colours[i % 4]}
          style={{
            transformBox: "fill-box",
            transformOrigin: "center",
            transform: `rotate(${(i * 37) % 180}deg)`,
          }}
        />
      ))}
    </svg>
  );
}

export function Sparkler() {
  return (
    <svg className="sparkler" width="44" height="110" viewBox="0 0 44 110" aria-hidden="true">
      {Array.from({ length: 14 }, (_, i) => {
        const a = -Math.PI / 2 + (i - 6.5) * 0.11;
        const r = 60 + (i % 3) * 18;
        return (
          <line
            key={i}
            x1="22"
            y1="104"
            x2={22 + r * Math.cos(a)}
            y2={104 + r * Math.sin(a)}
            stroke={i % 2 ? "#ffd23f" : "#fff3b0"}
            strokeWidth="2"
            strokeLinecap="round"
          />
        );
      })}
      <rect x="14" y="100" width="16" height="10" fill="#0b060d" />
    </svg>
  );
}

/** Wedge floor monitor on the stage edge. */
export function Monitor({ flip = false }: { flip?: boolean }) {
  return (
    <svg
      className="monitor"
      width="56"
      height="30"
      viewBox="0 0 56 30"
      aria-hidden="true"
      style={flip ? { transform: "scaleX(-1)" } : undefined}
    >
      <path d="M2 28 L10 4 L54 10 L54 28Z" fill="#0b060d" stroke="#3b2a44" strokeWidth="2" />
      <circle cx="34" cy="19" r="6" fill="#241628" />
    </svg>
  );
}
