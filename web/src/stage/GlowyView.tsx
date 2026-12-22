"use client";

import { useMemo } from "react";
import { glowySvg, type Face, type Outfit } from "@/glowy/glowy";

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
  return (
    <div className={`glowy ${className}`}>
      {/* A new outfit remounts this, so he pops into it. */}
      <span key={outfit} className="glowy-pop">
        <svg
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
