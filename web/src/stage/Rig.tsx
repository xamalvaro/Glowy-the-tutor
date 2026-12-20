const CANS = [12, 37, 63, 88];
const COLOURS = ["#ff5a6e", "#33c2bd", "#ffd23f"];

/** The lighting truss with hanging cans, and the coloured beams to the stage. Decoration only. */
export function Rig() {
  return (
    <div className="rig" aria-hidden="true">
      <svg className="beams" viewBox="0 0 100 100" preserveAspectRatio="none">
        <defs>
          {COLOURS.map((c, i) => (
            <linearGradient key={c} id={`beam${i}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={c} stopOpacity=".42" />
              <stop offset="1" stopColor={c} stopOpacity="0" />
            </linearGradient>
          ))}
        </defs>
        {CANS.map((x, i) => {
          const target = 50 + (i - 1.5) * 14;
          return (
            <polygon
              key={x}
              className="beam"
              style={{ animationDelay: `${i * -0.7}s` }}
              points={`${x - 1.2},8 ${x + 1.2},8 ${target + 12},100 ${target - 12},100`}
              fill={`url(#beam${i % 3})`}
            />
          );
        })}
      </svg>
      <svg className="truss" width="100%" height="52">
        <defs>
          <pattern id="lattice" width="20" height="52" patternUnits="userSpaceOnUse">
            <path d="M0 4 L10 20 L20 4" stroke="#463850" strokeWidth="2" fill="none" />
          </pattern>
        </defs>
        <rect width="100%" height="52" fill="url(#lattice)" />
        <rect y="2" width="100%" height="4" fill="#5a4a63" />
        <rect y="18" width="100%" height="4" fill="#5a4a63" />
        {CANS.map((x, i) => (
          <svg key={x} x={`${x}%`} y="0" width="1" height="52" overflow="visible">
            <rect x="-3" y="22" width="6" height="8" fill="#2b2030" />
            <path d="M-11 30 h22 l-4 16 h-14z" fill="#2b2030" />
            <ellipse cx="0" cy="46" rx="7" ry="2.6" fill={COLOURS[i % 3]} />
          </svg>
        ))}
      </svg>
    </div>
  );
}
