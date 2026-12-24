import type { Page } from "@playwright/test";

/** Call before opening the page: taps whatever the page sends to the speakers from a gain node. */
export async function listenToMusic(page: Page) {
  await page.addInitScript(() => {
    const taps: AnalyserNode[] = [];
    const connect = AudioNode.prototype.connect as (...args: unknown[]) => AudioNode;
    AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
      if (this instanceof GainNode && args[0] instanceof AudioDestinationNode) {
        const tap = this.context.createAnalyser();
        tap.fftSize = 16384;
        connect.call(this, tap);
        taps.push(tap);
      }
      return connect.apply(this, args);
    } as typeof AudioNode.prototype.connect;
    Object.assign(window, { __taps: taps });
  });
}

/** How loud the music is right now (RMS over about a third of a second); 0 is silence. */
export function musicLevel(page: Page): Promise<number> {
  return page.evaluate(() => {
    const { __taps } = window as unknown as { __taps: AnalyserNode[] };
    return Math.max(
      0,
      ...__taps.map((tap) => {
        const samples = new Float32Array(tap.fftSize);
        tap.getFloatTimeDomainData(samples);
        return Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length);
      }),
    );
  });
}
