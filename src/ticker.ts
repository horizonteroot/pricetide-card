// One minute timer and one animation frame loop shared by every card on the
// page. Both stop completely when nothing needs them.

type MinuteFn = (now: number) => void;
type FrameFn = (now: number) => boolean | void;

const minuteSubs = new Set<MinuteFn>();
let minuteTimer: ReturnType<typeof setTimeout> | undefined;

function schedule(): void {
  const now = Date.now();
  minuteTimer = setTimeout(
    () => {
      minuteTimer = undefined;
      const t = Date.now();
      minuteSubs.forEach((fn) => fn(t));
      if (minuteSubs.size) schedule();
    },
    60000 - (now % 60000) + 20,
  );
}

/** Call `fn` at the start of every minute until the returned function is called. */
export function everyMinute(fn: MinuteFn): () => void {
  minuteSubs.add(fn);
  if (!minuteTimer) schedule();
  return () => {
    minuteSubs.delete(fn);
    if (!minuteSubs.size && minuteTimer) {
      clearTimeout(minuteTimer);
      minuteTimer = undefined;
    }
  };
}

const frameSubs = new Set<FrameFn>();
let frame = 0;

function loop(now: number): void {
  frame = 0;
  frameSubs.forEach((fn) => {
    if (fn(now) === false) frameSubs.delete(fn);
  });
  if (frameSubs.size) frame = requestAnimationFrame(loop);
}

/** Run `fn` on every frame until it returns false. Returns a cancel function. */
export function onFrame(fn: FrameFn): () => void {
  frameSubs.add(fn);
  if (!frame) frame = requestAnimationFrame(loop);
  return () => {
    frameSubs.delete(fn);
    if (!frameSubs.size && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  };
}

/** Number of active timers and frame callbacks (used by tests). */
export const activity = (): { minute: number; frame: number; timer: boolean; raf: boolean } => ({
  minute: minuteSubs.size,
  frame: frameSubs.size,
  timer: !!minuteTimer,
  raf: !!frame,
});
