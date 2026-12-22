import type { CSSProperties } from "react";

/** Lighting cans: place on the truss (%), the angle their beam points, and its colour. */
const CANS = [
  { x: 9, angle: -24, colour: "#ff5a6e" },
  { x: 30, angle: -9, colour: "#33c2bd" },
  { x: 70, angle: 9, colour: "#ffd23f" },
  { x: 91, angle: 24, colour: "#ff5a6e" },
];
/** Phone lights in the far seats. Never yellow, so they can't be mistaken for her Glowsticks. */
const SEAT_LIGHTS = ["#fbeff4", "#33c2bd", "#ff5a6e"];
const ROWS = 6;
const SEATS = 34;

/** One third of the far seats' lights. Three layers twinkle out of step, using opacity only. */
function SeatLights({ layer }: { layer: number }) {
  const lights = [];
  for (let row = 0; row < ROWS; row++) {
    for (let seat = 0; seat < SEATS; seat++) {
      const n = row * SEATS + seat;
      if ((n * 7 + row * 5) % 9 !== layer * 2) continue;
      const across = (seat + 0.5 + (row % 2) * 0.5) / SEATS;
      // Rows curve like a bowl: lower in the middle, higher at the sides.
      const bowl = 1 - (across * 2 - 1) ** 2;
      lights.push(
        <circle
          key={n}
          cx={across * 1200}
          cy={26 + row * 46 + bowl * 60}
          r={2 + row * 0.35}
          fill={SEAT_LIGHTS[(n * 5 + layer) % 3]}
        />,
      );
    }
  }
  return (
    <svg
      className={`seatlights seatlights-${layer}`}
      viewBox="0 0 1200 380"
      preserveAspectRatio="xMidYMid slice"
    >
      {lights}
    </svg>
  );
}

/** The arena around the show: far seats, coloured beams and the lighting truss. Decoration only. */
export function Rig() {
  return (
    <div className="rig" aria-hidden="true">
      <div className="seats">
        <svg viewBox="0 0 1200 380" preserveAspectRatio="xMidYMid slice">
          {Array.from({ length: ROWS }, (_, row) => (
            <path
              key={row}
              d={`M0 ${40 + row * 46} Q600 ${160 + row * 46} 1200 ${40 + row * 46}`}
              stroke="#463850"
              strokeWidth="2"
              strokeOpacity={0.25 + row * 0.07}
              fill="none"
            />
          ))}
        </svg>
        {[0, 1, 2].map((layer) => (
          <SeatLights key={layer} layer={layer} />
        ))}
      </div>
      <div className="beams">
        {CANS.map((can, i) => (
          <i
            key={can.x}
            className="beam"
            style={
              {
                left: `${can.x}%`,
                "--angle": `${can.angle * -1}deg`,
                "--beam": can.colour,
                animationDelay: `${i * -2.3}s`,
              } as CSSProperties
            }
          />
        ))}
      </div>
      <svg className="truss" width="100%" height="52">
        <defs>
          <pattern id="lattice" width="20" height="52" patternUnits="userSpaceOnUse">
            <path d="M0 4 L10 20 L20 4" stroke="#463850" strokeWidth="2" fill="none" />
          </pattern>
        </defs>
        <rect width="100%" height="52" fill="url(#lattice)" />
        <rect y="2" width="100%" height="4" fill="#5a4a63" />
        <rect y="18" width="100%" height="4" fill="#5a4a63" />
        {CANS.map((can) => (
          <svg key={can.x} x={`${can.x}%`} y="0" width="1" height="52" overflow="visible">
            <rect x="-3" y="22" width="6" height="8" fill="#2b2030" />
            <path d="M-11 30 h22 l-4 16 h-14z" fill="#2b2030" />
            <ellipse cx="0" cy="46" rx="7" ry="2.6" fill={can.colour} />
          </svg>
        ))}
      </svg>
    </div>
  );
}
