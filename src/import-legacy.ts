// Converts the YAML of danimart1991's pvpc-hourly-pricing-card into PriceTide
// configurations. Pure and dependency free: it only understands the flat
// "key: value" options of that card, wherever they sit in a larger YAML.

const LEGACY = 'custom:pvpc-hourly-pricing-card';

export type LegacyResult = Record<string, any>[];

function scalar(raw: string): string | number | boolean {
  const v = raw
    .replace(/\s+#.*$/, '')
    .trim()
    .replace(/^(['"])(.*)\1$/, '$2');
  if (v === 'true' || v === 'false') return v === 'true';
  return v !== '' && !isNaN(+v) ? +v : v;
}

/** Options of every legacy card found in the text, in order. */
export function findLegacyCards(text: string): Record<string, any>[] {
  const lines = text.replace(/\t/g, '  ').split(/\r?\n/);
  const cards: Record<string, any>[] = [];
  // Column where the keys of a mapping start ("- key:" counts the dash).
  const col = (line: string): number => (/^(\s*(?:-\s+)?)/.exec(line) || ['', ''])[1].length;
  lines.forEach((line, at) => {
    const m = /^(\s*(?:-\s+)?)type:\s*(.+)$/.exec(line);
    if (!m || scalar(m[2]) !== LEGACY) return;
    const indent = m[1].length;
    const card: Record<string, any> = {};
    const read = (i: number): boolean => {
      const l = lines[i];
      if (l === undefined) return false;
      if (!l.trim() || /^\s*#/.test(l)) return true;
      if (col(l) !== indent) return false;
      const kv = /^\s*(?:-\s+)?([\w-]+):\s*(.*)$/.exec(l);
      if (kv && kv[2] !== '') card[kv[1]] = scalar(kv[2]);
      return true;
    };
    // The mapping can continue above and below the "type" line; a line that
    // starts a list item ("- ") is the first key of its mapping.
    for (let i = at; i >= 0 && read(i); i--) if (/^\s*-\s/.test(lines[i])) break;
    for (let i = at + 1; i < lines.length && !/^\s*-\s/.test(lines[i]) && read(i); i++);
    cards.push(card);
  });
  return cards;
}

const isSurplus = (entity: unknown): boolean =>
  /inje|inyec|exced|surplus|export/i.test(String(entity || ''));

/**
 * PriceTide configuration(s) for the pasted YAML. One legacy card gives one
 * card. A pair (consumption and surplus) gives two small cards meant to sit
 * side by side, replacing the usual swipe of two price cards.
 */
export function convertLegacy(text: string): LegacyResult {
  const cards = findLegacyCards(text).filter((c) => c.entity);
  if (!cards.length) return [];
  const surplus = cards.find((c) => isSurplus(c.entity));
  const price = cards.find((c) => !isSurplus(c.entity)) || cards[0];
  const base: Record<string, any> = {
    type: 'custom:pricetide-card',
    entity: price.entity,
    adapter: 'pvpc',
  };
  if (surplus && surplus !== price) {
    base.entity_injection = surplus.entity;
    return [
      { ...base, layout: 'small', kind: 'price' },
      { ...base, layout: 'small', kind: 'injection' },
    ];
  }
  if (price.title) base.title = price.title;
  // The legacy card can hide its chart or its details; pick the closest layout.
  if (price.graph === false) base.layout = price.details === false ? 'small' : 'medium';
  if (price.info === false) base.legend = false;
  return [base];
}

/** Minimal YAML for a list of flat card configurations. */
export function toYaml(cards: LegacyResult): string {
  return cards
    .map((c) =>
      Object.keys(c)
        .map((k, i) => (i ? '  ' : '- ') + k + ': ' + c[k])
        .join('\n'),
    )
    .join('\n');
}
