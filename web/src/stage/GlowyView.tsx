"use client";

import { useMemo, type Ref } from "react";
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
 * Glowy on screen. The mouth carries the CSS variable `--mouth`; the lesson screen
 * sets it from the voice loudness through `mouthRef`.
 */
export function GlowyView({
  face,
  outfit,
  mouthRef,
  className = "",
}: {
  face: Face;
  outfit: Outfit;
  mouthRef?: Ref<HTMLDivElement>;
  className?: string;
}) {
  const markup = useMemo(() => glowySvg(face, outfit), [face, outfit]);
  return (
    <div ref={mouthRef} className={`glowy ${className}`}>
      <svg
        viewBox="0 0 240 300"
        role="img"
        aria-label={FACE_LABEL[face]}
        // The drawing numbers its gradients as it is made, so server and browser differ.
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: markup }}
      />
    </div>
  );
}
