export const step = 1 / 30;

/** Keep simulation results independent of the display refresh rate. */
export function startLoop(tick: (dt: number) => void, draw: (now: number) => void) {
  let last = performance.now();
  let remainder = 0;
  let frameId: number;
  function frame(now: number) {
    remainder += Math.min(.25, Math.max(0, (now - last) / 1000));
    last = now;
    while (remainder + Number.EPSILON >= step) {
      tick(step);
      remainder = Math.max(0, remainder - step);
    }
    draw(now);
    frameId = requestAnimationFrame(frame);
  }
  frameId = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(frameId);
}
