// Glowy, drawn as SVG. Ported from the "Glowy character sheet" artifact.
// Deep module: callers only use glowySvg(face, outfit) and the FACES / OUTFITS lists.

export const FACES = [
  "happy",
  "excited",
  "proud",
  "thinking",
  "listening",
  "surprised",
  "oops",
  "gentle",
  "sleepy",
  "wink",
] as const;
export type Face = (typeof FACES)[number];
export const OUTFITS = ["stage", "lyric", "story", "dance", "producer", "encore"] as const;
export type Outfit = (typeof OUTFITS)[number];

type Pose = "up" | "down" | "wave" | "chin";
type Point = [number, number];
/** An arm turns at the shoulder; what the hand holds is drawn later but turns with it. */
const armPart = (side: "l" | "r", inner: string): string =>
  inner && `<g class="arm arm-${side}"><g class="swing">${inner}</g></g>`;
type EyeKind = "oval" | "star" | "arc" | "closed" | "round" | "up" | "soft";
type MouthKind = "smile" | "grin" | "o" | "flat" | "small" | "wobble" | "smirk";
interface FaceStyle {
  g: [string, string];
  eyes: EyeKind | "wink";
  brow: string;
  mouth: MouthKind;
  pose: Pose;
  x: string;
}

const D = "#2a2030",
  M = "#7a2034";
const EX: Record<Face, FaceStyle> = {
  happy: { g: ["#ffe98a", "#ff7d6e"], eyes: "oval", brow: "", mouth: "smile", pose: "up", x: "" },
  excited: {
    g: ["#fff3a6", "#ffb52e"],
    eyes: "star",
    brow: "raised",
    mouth: "grin",
    pose: "up",
    x: "spark",
  },
  proud: { g: ["#ffe98a", "#ff7d6e"], eyes: "arc", brow: "", mouth: "smile", pose: "wave", x: "" },
  thinking: {
    g: ["#d2fbf6", "#33c2bd"],
    eyes: "up",
    brow: "think",
    mouth: "flat",
    pose: "chin",
    x: "q",
  },
  listening: {
    g: ["#dcfff9", "#5fcfc4"],
    eyes: "soft",
    brow: "",
    mouth: "small",
    pose: "down",
    x: "",
  },
  surprised: {
    g: ["#fff0b3", "#ff9a5c"],
    eyes: "round",
    brow: "raised",
    mouth: "o",
    pose: "up",
    x: "",
  },
  oops: {
    g: ["#ffe0c2", "#ff8f7a"],
    eyes: "oval",
    brow: "worried",
    mouth: "wobble",
    pose: "down",
    x: "sweat",
  },
  gentle: {
    g: ["#e3f1ff", "#7fb0e8"],
    eyes: "soft",
    brow: "worried",
    mouth: "small",
    pose: "down",
    x: "",
  },
  sleepy: { g: ["#f2eef8", "#b4a8cf"], eyes: "closed", brow: "", mouth: "o", pose: "down", x: "z" },
  wink: { g: ["#ffe98a", "#ff7d6e"], eyes: "wink", brow: "", mouth: "smirk", pose: "wave", x: "" },
};
const HANDS: Record<Pose, [Point, Point]> = {
  up: [
    [34, 150],
    [210, 140],
  ],
  down: [
    [40, 214],
    [200, 214],
  ],
  wave: [
    [40, 214],
    [210, 140],
  ],
  chin: [
    [40, 214],
    [164, 196],
  ],
};
const ARMS: Record<Pose, [string, string]> = {
  up: ["M60 172 Q38 170 34 150", "M180 172 Q206 166 210 140"],
  down: ["M58 176 Q40 190 40 214", "M182 176 Q200 190 200 214"],
  wave: ["M58 176 Q40 190 40 214", "M180 172 Q206 166 210 140"],
  chin: ["M58 176 Q40 190 40 214", "M182 172 Q204 200 164 196"],
};
const star = (x: number, y: number, r: number, f: string): string => {
  const p: string[] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5,
      k = i % 2 ? r * 0.45 : r;
    p.push((x + k * Math.cos(a)).toFixed(1) + "," + (y + k * Math.sin(a)).toFixed(1));
  }
  return `<polygon points="${p.join(" ")}" fill="${f}"/>`;
};
const eye = (x: number, t: EyeKind): string =>
  (
    ({
      oval: `<ellipse cx="${x}" cy="128" rx="9" ry="12" fill="${D}"/><circle cx="${x + 3}" cy="124" r="3.5" fill="#fff"/>`,
      star: star(x, 128, 13, D) + `<circle cx="${x + 3}" cy="124" r="2.5" fill="#fff"/>`,
      arc: `<path d="M${x - 10} 132 Q${x} 116 ${x + 10} 132" stroke="${D}" stroke-width="5" fill="none" stroke-linecap="round"/>`,
      closed: `<path d="M${x - 10} 128 Q${x} 137 ${x + 10} 128" stroke="${D}" stroke-width="4" fill="none" stroke-linecap="round"/>`,
      round: `<circle cx="${x}" cy="127" r="12" fill="#fff" stroke="${D}" stroke-width="3"/><circle cx="${x}" cy="127" r="5" fill="${D}"/>`,
      up: `<ellipse cx="${x + 2}" cy="125" rx="8" ry="11" fill="${D}"/><circle cx="${x + 5}" cy="119" r="3.5" fill="#fff"/>`,
      soft: `<ellipse cx="${x}" cy="131" rx="8" ry="9" fill="${D}"/><circle cx="${x + 3}" cy="128" r="3" fill="#fff"/><path d="M${x - 10} 124 Q${x} 119 ${x + 10} 124" stroke="${D}" stroke-width="3" fill="none" stroke-linecap="round"/>`,
    }) satisfies Record<EyeKind, string>
  )[t];
const eyes = (t: EyeKind | "wink"): string =>
  t === "wink" ? eye(96, "oval") + eye(144, "arc") : eye(96, t) + eye(144, t);
const brows = (t: string): string =>
  (
    ({
      raised: `<path d="M86 108 Q96 101 106 108 M134 108 Q144 101 154 108" stroke="${D}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`,
      worried: `<path d="M86 112 L104 105 M136 105 L154 112" stroke="${D}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`,
      think: `<path d="M86 110 L105 110 M134 104 Q145 96 156 104" stroke="${D}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`,
    }) as Record<string, string>
  )[t] ?? "";
const mouth = (t: MouthKind): string =>
  (
    ({
      smile: `<path class="mouth" d="M104 152 Q120 170 136 152 Q120 160 104 152Z" fill="${M}"/>`,
      grin: `<g class="mouth"><ellipse cx="120" cy="158" rx="15" ry="11" fill="${M}"/><ellipse cx="120" cy="164" rx="8" ry="4" fill="#ff7d8f"/></g>`,
      o: `<ellipse class="mouth" cx="120" cy="160" rx="7" ry="8" fill="${M}"/>`,
      flat: `<ellipse class="mouth" cx="122" cy="160" rx="9" ry="3" fill="${M}"/>`,
      small: `<path class="mouth" d="M110 155 Q120 163 130 155" stroke="${M}" stroke-width="4" fill="none" stroke-linecap="round"/>`,
      wobble: `<path class="mouth" d="M104 160 q4 -5 8 0 t8 0 t8 0 t8 0" stroke="${M}" stroke-width="4" fill="none" stroke-linecap="round"/>`,
      smirk: `<path class="mouth" d="M106 155 Q124 166 136 150" stroke="${M}" stroke-width="4" fill="none" stroke-linecap="round"/>`,
    }) satisfies Record<MouthKind, string>
  )[t];
const extra = (t: string): string =>
  (
    ({
      spark: star(200, 62, 11, "#ffd23f") + star(38, 88, 7, "#33c2bd") + star(214, 104, 5, "#fff"),
      q: `<text x="186" y="74" font-family="Fredoka,sans-serif" font-weight="600" font-size="38" fill="#33c2bd">?</text>`,
      sweat: `<path d="M178 84 Q168 100 178 106 Q188 100 178 84Z" fill="#8fd8ff"/>`,
      z: `<text x="178" y="72" font-family="Fredoka,sans-serif" font-weight="600" font-size="26" fill="#b4a8cf">z</text><text x="198" y="50" font-family="Fredoka,sans-serif" font-weight="600" font-size="18" fill="#b4a8cf">z</text>`,
    }) as Record<string, string>
  )[t] ?? "";
/** Open eyes blink. Stars, smiles and closed eyes would look wrong squashed. */
const BLINKS = new Set<FaceStyle["eyes"]>(["oval", "round", "up", "soft"]);
const SHOULDERS: [Point, Point] = [
  [58, 174],
  [182, 174],
];
/** How an arm in its new pose has to be turned (degrees) and stretched to look like the old pose. */
type ArmChange = { turn: number; stretch: number };
/** What it takes to blend from one face to the next: both arms, and the old face's two colours. */
export function faceChange(
  from: Face,
  to: Face,
): { arms: [ArmChange, ArmChange]; was: [string, string] } {
  const arm = (i: 0 | 1): ArmChange => {
    const reach = (f: Face): { angle: number; length: number } => {
      const x = HANDS[EX[f].pose][i][0] - SHOULDERS[i][0];
      const y = HANDS[EX[f].pose][i][1] - SHOULDERS[i][1];
      return { angle: (Math.atan2(y, x) * 180) / Math.PI, length: Math.hypot(x, y) };
    };
    const [old, next] = [reach(from), reach(to)];
    return {
      // The short way round, so an arm never swings through his face.
      turn: ((((old.angle - next.angle + 180) % 360) + 360) % 360) - 180,
      stretch: old.length / next.length,
    };
  };
  return { arms: [arm(0), arm(1)], was: EX[from].g };
}
let uid = 0;
/** Inner SVG markup for Glowy in a 240x300 viewBox. The mouth carries class="mouth" so callers can stretch it. */
export function glowySvg(ek: Face, o: Outfit): string {
  const e = EX[ek],
    id = "g" + ++uid,
    [L, R] = HANDS[e.pose],
    arm = ARMS[e.pose];
  const stripe = o === "dance" ? "#fff" : "#33c2bd";
  let back = "",
    head = "",
    front = "",
    handL = "",
    handR = "";
  if (o === "story") {
    back = `<path d="M96 196 Q120 210 144 196 L146 216 Q120 228 94 216Z" fill="#ff5a6e"/><path d="M128 214 L134 254 L150 250 L142 212Z" fill="#ff5a6e"/><path d="M131 230 L146 228 M133 242 L148 240" stroke="#ffd23f" stroke-width="4"/>`;
    head = `<path d="M56 106 Q58 40 120 38 Q182 40 184 106Z" fill="#0f8f8b"/><path d="M52 100 Q120 82 188 100 L186 118 Q120 100 54 118Z" fill="#0b6f6c"/><circle cx="120" cy="34" r="13" fill="#ffd23f"/>`;
  }
  if (o === "lyric") {
    front =
      `<circle cx="96" cy="128" r="17" fill="#fff" fill-opacity=".18" stroke="${D}" stroke-width="3.5"/><circle cx="144" cy="128" r="17" fill="#fff" fill-opacity=".18" stroke="${D}" stroke-width="3.5"/><path d="M113 126 Q120 120 127 126" stroke="${D}" stroke-width="3.5" fill="none"/>` +
      `<g transform="rotate(-35 182 72)"><rect x="160" y="68" width="40" height="9" fill="#ffd23f"/><path d="M200 68 L212 72.5 L200 77Z" fill="#f3c7a8"/><rect x="154" y="68" width="7" height="9" fill="#ff8fa3"/></g>`;
    handL = `<g transform="translate(${L[0]} ${L[1]}) rotate(-10)"><rect x="-16" y="-24" width="30" height="36" rx="3" fill="#0f8f8b"/><rect x="-12" y="-20" width="22" height="28" fill="#fff"/><path d="M-8 -14h14M-8 -8h14M-8 -2h9" stroke="#9aa5ad" stroke-width="2"/></g>`;
  }
  if (o === "dance") {
    head = `<clipPath id="${id}c"><circle cx="120" cy="128" r="76"/></clipPath><g clip-path="url(#${id}c)"><rect x="40" y="80" width="160" height="18" fill="#fff"/><text x="120" y="94" text-anchor="middle" font-family="Fredoka,sans-serif" font-weight="600" font-size="15" fill="#ff5a6e">+  −  ×  +  −</text></g>`;
    [handL, handR] = [L, R].map(
      (h) =>
        `<circle cx="${h[0]}" cy="${h[1]}" r="7" fill="#fff" stroke="#ff5a6e" stroke-width="3"/>`,
    ) as [string, string];
  }
  if (o === "producer") {
    head = `<path d="M50 124 Q50 38 120 38 Q190 38 190 124" stroke="${D}" stroke-width="9" fill="none"/>`;
    front = `<rect x="36" y="108" width="24" height="40" rx="11" fill="${D}"/><rect x="180" y="108" width="24" height="40" rx="11" fill="${D}"/><rect x="40" y="116" width="6" height="24" rx="3" fill="#33c2bd"/><rect x="194" y="116" width="6" height="24" rx="3" fill="#33c2bd"/>`;
    handR = `<g transform="translate(${R[0]} ${R[1]}) rotate(8)"><rect x="-20" y="-16" width="40" height="32" rx="5" fill="${D}"/><rect x="-15" y="-11" width="13" height="10" rx="2" fill="#ff5a6e"/><rect x="2" y="-11" width="13" height="10" rx="2" fill="#ffd23f"/><rect x="-15" y="2" width="13" height="10" rx="2" fill="#33c2bd"/><rect x="2" y="2" width="13" height="10" rx="2" fill="#fff"/></g>`;
  }
  if (o === "encore") {
    head =
      `<path d="M106 198 L120 230 L134 198" stroke="#ff5a6e" stroke-width="8" fill="none" stroke-linejoin="round"/><circle cx="120" cy="236" r="13" fill="#ffd23f" stroke="#e8b51f" stroke-width="3"/>` +
      star(120, 236, 7, "#fff8d6") +
      `<g transform="rotate(-12 120 52)"><path d="M92 64 L95 32 L109 48 L120 24 L131 48 L145 32 L148 64Z" fill="#ffd23f" stroke="#e8b51f" stroke-width="2" stroke-linejoin="round"/><circle cx="120" cy="54" r="5" fill="#33c2bd"/></g>`;
    back = [
      [30, 40, "#ff5a6e", 20],
      [210, 30, "#33c2bd", -25],
      [24, 230, "#ffd23f", 35],
      [214, 220, "#ff5a6e", -15],
      [60, 20, "#ffd23f", 50],
      [190, 260, "#33c2bd", 10],
    ]
      .map(
        ([x, y, c, r]) =>
          `<rect x="${x}" y="${y}" width="10" height="5" rx="1.5" fill="${c}" transform="rotate(${r} ${x} ${y})"/>`,
      )
      .join("");
  }
  return (
    `<defs><radialGradient id="${id}" cx=".38" cy=".32" r=".8"><stop class="tint-light" offset="0" stop-color="${e.g[0]}"/><stop class="tint" offset="1" stop-color="${e.g[1]}"/></radialGradient></defs>` +
    `<circle class="tint" cx="120" cy="128" r="108" fill="${e.g[1]}" opacity=".16"/>` +
    back +
    `<rect x="104" y="196" width="32" height="96" rx="12" fill="${D}"/><rect x="104" y="214" width="32" height="10" fill="${stripe}"/><rect x="104" y="240" width="32" height="10" fill="${stripe}"/><rect x="126" y="196" width="10" height="96" rx="5" fill="#000" opacity=".25"/>` +
    (o === "story" ? back.split("</path>")[0] + "</path>" : "") +
    // The head tips at the top of the handle; `puff` swells with his voice.
    `<g class="head pose-${e.pose}"><g class="puff">` +
    arm
      .map((d, i) =>
        armPart(
          i ? "r" : "l",
          `<path class="tint" d="${d}" stroke="${e.g[1]}" stroke-width="10" fill="none" stroke-linecap="round"/>`,
        ),
      )
      .join("") +
    `<circle cx="120" cy="128" r="76" fill="url(#${id})"/><path d="M170 76 Q206 128 170 186 Q150 204 120 204 Q190 168 170 76Z" fill="#000" opacity=".1"/><ellipse cx="92" cy="88" rx="20" ry="11" fill="#fff" opacity=".6" transform="rotate(-25 92 88)"/>` +
    `<ellipse cx="80" cy="150" rx="10" ry="6" fill="#ff5a6e" opacity="${ek === "gentle" || ek === "sleepy" ? ".25" : ".5"}"/><ellipse cx="160" cy="150" rx="10" ry="6" fill="#ff5a6e" opacity="${ek === "gentle" || ek === "sleepy" ? ".25" : ".5"}"/>` +
    `<g class="look"><g class="${BLINKS.has(e.eyes) ? "blink" : "noblink"}">${eyes(e.eyes)}</g></g>` +
    brows(e.brow) +
    mouth(e.mouth) +
    head +
    front +
    armPart("l", handL) +
    armPart("r", handR) +
    extra(e.x) +
    `</g></g>`
  );
}
