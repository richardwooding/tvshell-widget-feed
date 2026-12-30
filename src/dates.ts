// Date parsing for feeds: RFC 822 / RFC 2822 (RSS 2.0) and ISO 8601 / RFC
// 3339 (Atom, RDF dc:date, JSON Feed). Date.parse is not reliable for the
// zone names found in the wild, so both formats are parsed by hand.

const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

// Offsets in minutes east of UTC. RFC 822 names plus common ones seen in feeds.
const ZONES: Record<string, number> = {
  UT: 0, UTC: 0, GMT: 0, Z: 0, WET: 0,
  EST: -300, EDT: -240, CST: -360, CDT: -300,
  MST: -420, MDT: -360, PST: -480, PDT: -420,
  AKST: -540, AKDT: -480, HST: -600,
  BST: 60, IST: 330, CET: 60, CEST: 120, MET: 60, MEST: 120, WEST: 60,
  EET: 120, EEST: 180, MSK: 180, SAST: 120,
  JST: 540, KST: 540, HKT: 480, SGT: 480, AWST: 480,
  ACST: 570, ACDT: 630, AEST: 600, AEDT: 660, NZST: 720, NZDT: 780,
};

function zoneOffset(z: string | undefined): number | null {
  if (!z) return 0; // no zone: assume UTC
  const m = /^([+-])(\d{2}):?(\d{2})?$/.exec(z);
  if (m) {
    const mins = Number(m[2]) * 60 + Number(m[3] ?? 0);
    return m[1] === "-" ? -mins : mins;
  }
  const name = z.toUpperCase().replace(/[()]/g, "");
  if (name in ZONES) return ZONES[name];
  // RFC 822 military zones are ambiguous in practice; treat as UTC.
  if (/^[A-IK-Z]$/.test(name)) return 0;
  return null;
}

function utc(y: number, mo: number, d: number, h: number, mi: number, s: number, ms: number, offsetMin: number): Date | null {
  if (mo < 0 || mo > 11 || d < 1 || d > 31 || h > 24 || mi > 59 || s > 60) return null;
  const t = Date.UTC(y, mo, d, h, mi, s, ms) - offsetMin * 60_000;
  return Number.isFinite(t) ? new Date(t) : null;
}

/** RFC 822 / 2822: "Tue, 29 Dec 2026 14:05:00 +0200", "29 Dec 26 14:05 EST". */
export function parseRFC822(input: string): Date | null {
  const m =
    /^\s*(?:[A-Za-z]{2,9},?\s*)?(\d{1,2})[\s-]+([A-Za-z]{3,9})\.?[\s-]+(\d{2,4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?\s*([A-Za-z]{1,5}|\(?[A-Za-z]{1,5}\)?|[+-]\d{2}:?\d{2})?/.exec(input);
  if (!m) return null;
  const mo = MONTHS[m[2].slice(0, 3).toLowerCase()];
  if (mo === undefined) return null;
  let y = Number(m[3]);
  if (m[3].length === 2) y += y < 50 ? 2000 : 1900;
  const off = zoneOffset(m[7]);
  if (off === null) return null;
  return utc(y, mo, Number(m[1]), Number(m[4]), Number(m[5]), Number(m[6] ?? 0), 0, off);
}

/** ISO 8601 / RFC 3339: "2026-12-29T14:05:00Z", "2026-12-29T14:05:00.123+02:00", "2026-12-29". */
export function parseISO8601(input: string): Date | null {
  const m =
    /^\s*(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2})(?:[.,](\d+))?)?\s*(Z|[+-]\d{2}(?::?\d{2})?)?)?\s*$/i.exec(input);
  if (!m) return null;
  const off = zoneOffset(m[8]?.toUpperCase());
  if (off === null) return null;
  const ms = m[7] ? Math.round(Number(`0.${m[7]}`) * 1000) : 0;
  return utc(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] ?? 0), Number(m[5] ?? 0), Number(m[6] ?? 0), ms, off);
}

/** Parse any feed date; null when it can't be understood. */
export function parseDate(input: string | null | undefined): Date | null {
  if (!input) return null;
  const s = input.trim();
  if (!s) return null;
  const d = parseISO8601(s) ?? parseRFC822(s);
  if (d) return d;
  const t = Date.parse(s);
  return Number.isFinite(t) ? new Date(t) : null;
}

/** Compact age for a TV: "now", "5 min", "2 h", "3 d", then "12 Nov". */
export function formatAge(date: Date | null, now: Date): string {
  if (!date) return "";
  const mins = Math.floor((now.getTime() - date.getTime()) / 60_000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} d`;
  const sameYear = date.getFullYear() === now.getFullYear();
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}
