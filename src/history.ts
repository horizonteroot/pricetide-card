// A single recorder history call per card load, cached in memory.

import type { HomeAssistant } from './types';
import type { History } from './model';

const cache = new Map<string, Promise<History>>();

interface Compressed {
  s: string;
  lu: number;
}

/** State changes of `ids` since `start` as [timestamp, value] pairs. */
export function loadHistory(hass: HomeAssistant, ids: string[], start: number): Promise<History> {
  const key = ids.join() + start;
  let hit = cache.get(key);
  if (!hit) {
    hit = (
      hass.callWS
        ? hass.callWS<Record<string, Compressed[]>>({
            type: 'history/history_during_period',
            start_time: new Date(start).toISOString(),
            entity_ids: ids,
            minimal_response: true,
            no_attributes: true,
            significant_changes_only: false,
          })
        : Promise.resolve({} as Record<string, Compressed[]>)
    ).then((res) => {
      const out: History = {};
      for (const id in res || {})
        out[id] = (res[id] || [])
          .map((p): [number, number] => [p.lu * 1000, parseFloat(p.s)])
          .filter((p) => !isNaN(p[1]));
      return out;
    });
    hit.catch(() => cache.delete(key));
    if (cache.size > 20) cache.clear();
    cache.set(key, hit);
  }
  return hit;
}

export const clearHistoryCache = (): void => cache.clear();
