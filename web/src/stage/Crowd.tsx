const W = 390;
const H = 130;

/** Back row of heads, front row of fans with lightsticks. `lit` of `total` fans are glowing. */
export function Crowd({ lit, total, label }: { lit: number; total: number; label: string }) {
  const back = Array.from({ length: Math.round(W / 34) }, (_, i) => ({
    x: 14 + i * 34 + (i % 2) * 6,
  }));
  const span = W * 0.92;
  const off = (W - span) / 2;
  return (
    <svg className="crowd" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      {back.map(({ x }) => (
        <g key={x} fill="#1c1120">
          <circle cx={x} cy={H - 46} r="12" />
          <path d={`M${x - 20} ${H} Q${x} ${H - 36} ${x + 20} ${H}Z`} />
        </g>
      ))}
      {Array.from({ length: total }, (_, i) => {
        const x = off + (span * (i + 0.5)) / total;
        const on = i < lit;
        const hx = x + 16;
        const hy = H - 80 + (on ? 0 : 14);
        return (
          <g key={i} className={on ? "fan on" : "fan"}>
            {on && <circle cx={hx} cy={hy - 22} r="24" fill="#ffd23f" opacity=".22" />}
            <path
              d={`M${x + 8} ${H - 30} L${hx} ${hy + 8}`}
              stroke="#0b060d"
              strokeWidth="9"
              strokeLinecap="round"
            />
            <rect
              x={hx - 3}
              y={hy - 12}
              width="6"
              height="22"
              rx="3"
              fill={on ? "#6b4a75" : "#2b2030"}
            />
            <circle cx={hx} cy={hy - 20} r="10" fill={on ? "#ffd23f" : "#3b2a44"} />
            {on && <circle cx={hx - 3} cy={hy - 23} r="3" fill="#fff8d6" />}
            <circle cx={x} cy={H - 36} r="15" fill="#0b060d" />
            <path d={`M${x - 26} ${H} Q${x} ${H - 44} ${x + 26} ${H}Z`} fill="#0b060d" />
          </g>
        );
      })}
    </svg>
  );
}
