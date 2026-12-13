// performance_mode: auto resolves to "lite" on modest hardware, when the user
// prefers reduced motion or data saving, or when the page proves to be slow.

type Listener = () => void;

const listeners = new Set<Listener>();
let slow = false;
let watching = false;

/** True when the device hints say we should not animate. */
export function modestDevice(): boolean {
  const nav = navigator as any;
  return (
    (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) ||
    nav.hardwareConcurrency <= 4 ||
    nav.deviceMemory <= 2 ||
    !!(nav.connection && nav.connection.saveData)
  );
}

function watch(): void {
  if (watching) return;
  watching = true;
  try {
    let count = 0;
    const since = performance.now();
    const po = new PerformanceObserver((list) => {
      // Only the first minute counts. No timer: the observer retires itself.
      for (const e of list.getEntries()) if (e.startTime - since < 60000) count++;
      if (count > 3) {
        slow = true;
        listeners.forEach((fn) => fn());
      }
      if (slow || performance.now() - since > 60000) po.disconnect();
    });
    po.observe({ entryTypes: ['longtask'] });
  } catch {
    // Long task timing is not available everywhere.
  }
}

/** Resolve the configured mode. `onChange` fires if auto later degrades to lite. */
export function liteMode(mode: string, onChange?: Listener): boolean {
  if (mode !== 'auto') return mode === 'lite';
  if (onChange) {
    listeners.add(onChange);
    watch();
  }
  return slow || modestDevice();
}

export const unwatch = (fn: Listener): void => {
  listeners.delete(fn);
};

/** Test hook. */
export const resetPerf = (): void => {
  slow = false;
};
