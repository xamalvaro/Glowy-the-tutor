import { describe, expect, it } from "vitest";
import { FACES, OUTFITS, glowySvg } from "./glowy";

describe("glowySvg", () => {
  it("draws every face with every outfit, always with one talking mouth", () => {
    for (const face of FACES) {
      for (const outfit of OUTFITS) {
        const svg = glowySvg(face, outfit);
        expect(svg).toContain("<radialGradient");
        expect(svg.match(/class="mouth"/g)).toHaveLength(1);
      }
    }
  });

  it("gives each drawing its own gradient id so two Glowys on one page don't clash", () => {
    const a = glowySvg("happy", "stage").match(/id="(g\d+)"/)?.[1];
    const b = glowySvg("happy", "stage").match(/id="(g\d+)"/)?.[1];
    expect(a).toBeDefined();
    expect(a).not.toEqual(b);
  });

  it("puts the crown on only for encore", () => {
    expect(glowySvg("proud", "encore")).toContain("#e8b51f");
    expect(glowySvg("proud", "stage")).not.toContain("#e8b51f");
  });
});
