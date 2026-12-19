import type { Customer, Item } from '../types/models';

export type ParsedVoiceItem = {
  item_id: string | null;
  item_name: string;
  qty: string;
  rate: string;
  matchedFromCatalog: boolean;
};

export type ParsedVoiceBill = {
  customerName: string | null;
  matchedCustomer: Customer | null;
  discountPct: string | null;
  tableNo: string | null;
  items: ParsedVoiceItem[];
};

const WORD_NUMBERS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  hundred: 100,
  half: 0.5,
  quarter: 0.25,
  ek: 1,
  do: 2,
  teen: 3,
  char: 4,
  paanch: 5,
  panch: 5,
  chhe: 6,
  che: 6,
  saat: 7,
  aath: 8,
  nau: 9,
  das: 10,
  aadha: 0.5,
  dedh: 1.5,
  dhai: 2.5,
};

const UNIT_PATTERN =
  'kg|kgs|kilo|kilos|kilogram|kilograms|g|gm|gms|gram|grams|l|ltr|ltrs|liter|liters|litre|litres|ml|pc|pcs|piece|pieces|pkt|pkts|packet|packets|pack|packs|box|boxes|bottle|bottles|dozen|dz|bag|bags|strip|strips|tab|tablet|tablets|plate|plates|cup|cups|nos|unit|units';

const UNIT_WORDS = new Set(UNIT_PATTERN.split('|'));

function toAsciiDigits(text: string): string {
  const offsets = [0x0966, 0x0ae6, 0x0c66];
  let out = '';
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    let replaced = ch;
    for (const base of offsets) {
      if (code >= base && code <= base + 9) {
        replaced = String(code - base);
        break;
      }
    }
    out += replaced;
  }
  return out;
}

function normalizeSpokenNumbers(text: string): string {
  const ascii = toAsciiDigits(text)
    .replace(/₹/g, ' ')
    .replace(/\b(?:rs\.?|rupees?|rupaye)\b/gi, ' rs ');

  return ascii
    .split(/(\s+|,)/)
    .map(tok => {
      const lower = tok.toLowerCase();
      if (Object.prototype.hasOwnProperty.call(WORD_NUMBERS, lower)) {
        return String(WORD_NUMBERS[lower]);
      }
      return tok;
    })
    .join('');
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = tmp;
    }
  }
  return dp[n];
}

function similarity(a: string, b: string): number {
  const x = a.toLowerCase().replace(/[^a-z0-9\u0900-\u0cff]/g, '');
  const y = b.toLowerCase().replace(/[^a-z0-9\u0900-\u0cff]/g, '');
  if (!x || !y) return 0;
  if (x === y) return 1;
  if (y.includes(x) || x.includes(y)) {
    const ratio = Math.min(x.length, y.length) / Math.max(x.length, y.length);
    return Math.max(0.75, ratio);
  }
  const dist = levenshtein(x, y);
  return 1 - dist / Math.max(x.length, y.length);
}

function matchCatalogItem(rawName: string, catalog: Item[]): Item | null {
  const q = rawName.trim().toLowerCase();
  if (!q) return null;

  const exact = catalog.find(it => it.item_name.trim().toLowerCase() === q);
  if (exact) return exact;

  const prefix = catalog.find(it => it.item_name.trim().toLowerCase().startsWith(q));
  if (prefix) return prefix;

  let best: Item | null = null;
  let bestScore = 0;
  for (const it of catalog) {
    const score = similarity(q, it.item_name);
    if (score > bestScore) {
      bestScore = score;
      best = it;
    }
  }
  return bestScore >= 0.65 ? best : null;
}

function matchCatalogCustomer(rawName: string, customers: Customer[]): Customer | null {
  const q = rawName.trim().toLowerCase();
  if (!q) return null;

  const exact = customers.find(c => c.customer_name.trim().toLowerCase() === q);
  if (exact) return exact;

  let best: Customer | null = null;
  let bestScore = 0;
  for (const c of customers) {
    const score = similarity(q, c.customer_name);
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return bestScore >= 0.72 ? best : null;
}

function titleCase(str: string): string {
  return str
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase());
}

function cleanItemWords(raw: string): string {
  const tokens = raw
    .trim()
    .split(/\s+/)
    .filter(tok => {
      const lower = tok.toLowerCase();
      return (
        lower !== 'of' &&
        lower !== 'at' &&
        lower !== 'rate' &&
        lower !== 'each' &&
        lower !== 'per' &&
        lower !== 'rs' &&
        lower !== 'ka' &&
        lower !== 'ki' &&
        lower !== 'ke' &&
        lower !== 'only' &&
        !UNIT_WORDS.has(lower)
      );
    });
  return tokens.join(' ').trim();
}

function splitSegments(normalized: string): string[] {
  const withCurrencyBreaks = normalized.replace(
    /(\d+(?:\.\d+)?)\s*rs\s+(?=\d+(?:\.\d+)?\b|[a-z])/gi,
    '$1 , ',
  );
  return withCurrencyBreaks
    .split(/[\n,;]+|\s+(?:and|aur|plus|then|और|અને|आणि|మరియు)\s+/i)
    .map(s => s.trim())
    .filter(Boolean);
}

const NAME_QTY_UNIT_RATE_RE = new RegExp(
  `^(.+?)\\s+(\\d+(?:\\.\\d+)?)\\s+(?:${UNIT_PATTERN})(?:\\s+(?:(total)\\s+)?(?:at|@|rate|each|for|rs)?\\s*(\\d+(?:\\.\\d+)?)\\s*(?:rs)?)?$`,
  'i',
);

export function parseVoiceBill(
  transcript: string,
  catalog: Item[] = [],
  customers: Customer[] = [],
): ParsedVoiceBill {
  const normalized = normalizeSpokenNumbers(transcript);
  const segments = splitSegments(normalized);

  let customerName: string | null = null;
  let matchedCustomer: Customer | null = null;
  let discountPct: string | null = null;
  let tableNo: string | null = null;
  const items: ParsedVoiceItem[] = [];

  for (const rawSeg of segments) {
    const seg = rawSeg
      .replace(/^(?:add|give\s+me|bill|put)\s+/i, '')
      .trim();
    if (!seg) continue;

    const custMatch = seg.match(
      /^(?:customer|client|party|patient|name(?:\s+is)?|bill\s+(?:for|to)|for)\s+(.+)$/i,
    );
    if (custMatch) {
      const spokenCustomer = custMatch[1].trim();
      const matched = matchCatalogCustomer(spokenCustomer, customers);
      matchedCustomer = matched;
      customerName = matched ? matched.customer_name : titleCase(spokenCustomer);
      continue;
    }

    const discMatch = seg.match(
      /^(?:discount|disc)\s+(?:of\s+)?(\d+(?:\.\d+)?)\s*(?:%|percent|pct)?$/i,
    );
    if (discMatch) {
      discountPct = discMatch[1];
      continue;
    }

    const tableMatch = seg.match(/^(?:table(?:\s+no\.?|\s+number)?)\s+([a-z0-9-]+)$/i);
    if (tableMatch) {
      tableNo = tableMatch[1].toUpperCase();
      continue;
    }

    let qty = '1';
    let namePart = '';
    let spokenRate = '';
    let isTotalPrice = false;

    const qtyFirstMatch = seg.match(
      /^(\d+(?:\.\d+)?)\s+(.+?)(?:\s+(?:(total)\s+)?(?:at|@|rate|each|for|rs)?\s*(\d+(?:\.\d+)?)\s*(?:rs)?)?$/i,
    );

    const nameQtyUnitMatch = seg.match(NAME_QTY_UNIT_RATE_RE);

    const nameTwoNumsMatch = seg.match(
      /^(.+?)\s+(\d+(?:\.\d+)?)\s+(?:(total)\s+)?(?:at|@|rate|each|for|rs)?\s*(\d+(?:\.\d+)?)\s*(?:rs)?$/i,
    );

    const nameSingleRateMatch = seg.match(
      /^(.+?)\s+(?:(total)\s+)?(?:at|@|rate|each|for|rs)?\s*(\d+(?:\.\d+)?)\s*(?:rs)?$/i,
    );

    if (qtyFirstMatch) {
      qty = qtyFirstMatch[1];
      namePart = qtyFirstMatch[2];
      isTotalPrice = !!qtyFirstMatch[3];
      spokenRate = qtyFirstMatch[4] ?? '';
    } else if (nameQtyUnitMatch) {
      namePart = nameQtyUnitMatch[1];
      qty = nameQtyUnitMatch[2];
      isTotalPrice = !!nameQtyUnitMatch[3];
      spokenRate = nameQtyUnitMatch[4] ?? '';
    } else if (nameTwoNumsMatch) {
      namePart = nameTwoNumsMatch[1];
      qty = nameTwoNumsMatch[2];
      isTotalPrice = !!nameTwoNumsMatch[3];
      spokenRate = nameTwoNumsMatch[4];
    } else if (nameSingleRateMatch) {
      namePart = nameSingleRateMatch[1];
      isTotalPrice = !!nameSingleRateMatch[2];
      spokenRate = nameSingleRateMatch[3];
    } else {
      namePart = seg;
    }

    const cleanedName = cleanItemWords(namePart);
    if (!cleanedName) continue;

    if (isTotalPrice && spokenRate) {
      const qNum = parseFloat(qty);
      const tNum = parseFloat(spokenRate);
      if (qNum > 0 && Number.isFinite(tNum)) {
        spokenRate = String(Math.round((tNum / qNum) * 100) / 100);
      }
    }

    const matched = matchCatalogItem(cleanedName, catalog);
    const rate =
      spokenRate ||
      (matched && matched.default_rate != null ? String(matched.default_rate) : '');

    items.push({
      item_id: matched?.id ?? null,
      item_name: matched ? matched.item_name : titleCase(cleanedName),
      qty,
      rate,
      matchedFromCatalog: !!matched,
    });
  }

  return {
    customerName,
    matchedCustomer,
    discountPct,
    tableNo,
    items,
  };
}
