"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { faceChange, glowySvg, type Face, type Outfit } from "@/glowy/glowy";

const FACE_LABEL: Record<Face, string> = {
  happy: "Glowy is happy",
  excited: "Glowy is excited",
  proud: "Glowy is proud",
  thinking: "Glowy is thinking",
  listening: "Glowy is listening",
  surprised: "Glowy is surprised",
  oops: "Glowy says oops",
  gentle: "Glowy is being gentle",
  sleepy: "Glowy is sleepy",
  wink: "Glowy is winking",
};

// "backwards" holds the old pose until the blend is really running. On a busy device Chrome can draw
// a frame just before its start, and without it his arms flashed to the new pose for that frame.
const BLEND: KeyframeAnimationOptions = {
  duration: 600,
  easing: "cubic-bezier(0.4, 0, 0.2, 1)",
  fill: "backwards",
};

/**
 * A new face is a new drawing, so its movements would start again from zero and its arms would be
 * somewhere else at once. Pick the movements up where the body is, and swing and fade over.
 */
function blendIn(svg: SVGSVGElement, from: Face, to: Face): void {
  const running = svg.getAnimations({ subtree: true });
  // The breathing sits on the svg itself, which stays, so it is the clock for the rest.
  const clock = running.find((a) => a instanceof CSSAnimation && a.animationName === "breathe");
  if (!clock) return; // motion is off
  for (const a of running) {
    if (a === clock) continue;
    // Sharing the start time keeps them together; a copied current time waits for the next frame.
    if (clock.startTime !== null) a.startTime = clock.startTime;
    else a.currentTime = clock.currentTime;
  }
  if (from === to) return;

  const { arms, was } = faceChange(from, to);
  svg.querySelectorAll<SVGElement>(".swing").forEach((el) => {
    const { turn, stretch } = arms[el.closest(".arm-l") ? 0 : 1];
    el.animate(
      [
        { rotate: `${turn}deg`, scale: stretch },
        { rotate: "0deg", scale: 1 },
      ],
      BLEND,
    );
  });
  svg.querySelectorAll<SVGElement>(".tint, .tint-light").forEach((el) => {
    const old = was[el.classList.contains("tint-light") ? 0 : 1];
    const paint = el.tagName === "stop" ? "stopColor" : el.tagName === "path" ? "stroke" : "fill";
    el.animate([{ [paint]: old }, {}], BLEND);
  });
}

/**
 * Glowy on screen. His mouth and body follow the CSS variable `--mouth`, which the lesson
 * screen sets on the stage around him from the loudness of his voice.
 */
export function GlowyView({
  face,
  outfit,
  className = "",
}: {
  face: Face;
  outfit: Outfit;
  className?: string;
}) {
  const markup = useMemo(() => glowySvg(face, outfit), [face, outfit]);
  const svgRef = useRef<SVGSVGElement>(null);
  const shown = useRef(face);
  useLayoutEffect(() => {
    if (svgRef.current) blendIn(svgRef.current, shown.current, face);
    shown.current = face;
  }, [markup, face]);
  return (
    <div className={`glowy ${className}`}>
      {/* A new outfit remounts this, so he pops into it. */}
      <span key={outfit} className="glowy-pop">
        <svg
          ref={svgRef}
          viewBox="0 0 240 300"
          role="img"
          aria-label={FACE_LABEL[face]}
          // The drawing numbers its gradients as it is made, so server and browser differ.
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: markup }}
        />
      </span>
    </div>
  );
}
