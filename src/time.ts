// Time helpers that work in the Home Assistant time zone, not the browser one.

export const MIN = 60000;
export const HOUR = 3600000;
export const DAY = 86400000;

const formatters = new Map<string, Intl.DateTimeFormat>();
const offsets = new Map<string, number>();

/** Offset in ms to add to a UTC timestamp to get local wall time in `tz`. */
export function tzOffset(ts: number, tz?: string): number {
  const bucket = Math.floor(ts / (15 * MIN));
  const key = (tz || '') + bucket;
  let off = offsets.get(key);
  if (off === undefined) {
    const zone = tz || '';
    let fmt = formatters.get(zone);
    if (!fmt) {
      fmt = new Intl.DateTimeFormat('en-US', {
        timeZone: tz || undefined,
        hourCycle: 'h23',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
      });
      formatters.set(zone, fmt);
    }
    const p: Record<string, number> = {};
    for (const part of fmt.formatToParts(bucket * 15 * MIN)) p[part.type] = +part.value;
    off = Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute) - bucket * 15 * MIN;
    if (offsets.size > 2000) offsets.clear();
    offsets.set(key, off);
  }
  return off;
}

/** A Date whose UTC getters return the local wall time of `ts` in `tz`. */
export const wall = (ts: number, tz?: string): Date => new Date(ts + tzOffset(ts, tz));

/** Start of the local day that contains `ts`. */
export function dayStart(ts: number, tz?: string): number {
  const local = ts + tzOffset(ts, tz);
  const midnight = Math.floor(local / DAY) * DAY;
  const guess = midnight - tzOffset(ts, tz);
  return midnight - tzOffset(guess, tz);
}

/** Start of the local day after the one that starts at `start`. */
export const nextDay = (start: number, tz?: string): number => dayStart(start + 30 * HOUR, tz);

const two = (n: number): string => (n < 10 ? '0' : '') + n;

/** "HH:MM" local time. */
export function hhmm(ts: number, tz?: string): string {
  const d = wall(ts, tz);
  return two(d.getUTCHours()) + ':' + two(d.getUTCMinutes());
}

/** Minutes after local midnight for "HH:MM" (or undefined). */
export function parseHm(value: string | undefined): number | undefined {
  const m = /^(\d{1,2}):(\d{2})/.exec(value || '');
  return m ? +m[1] * 60 + +m[2] : undefined;
}

/** Local minutes after midnight for a timestamp. */
export function minuteOfDay(ts: number, tz?: string): number {
  const d = wall(ts, tz);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}
