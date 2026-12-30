// Settings, merging and layout maths. No DOM here.

import type { Feed, FeedItem } from "./feed";

export interface Settings {
  feeds: string;
  maxItems: number;
  refreshMinutes: number;
  showSummary: boolean;
}

export const DEFAULT_FEED = "https://feeds.bbci.co.uk/news/world/rss.xml";

const int = (v: unknown, def: number, min: number, max: number): number => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : def;
};

/** Settings with defaults applied; ctx.settings may lack keys. */
export function readSettings(raw: Readonly<Record<string, unknown>>): Settings {
  return {
    feeds: typeof raw.feeds === "string" ? raw.feeds : DEFAULT_FEED,
    maxItems: int(raw.maxItems, 8, 1, 50),
    refreshMinutes: int(raw.refreshMinutes, 30, 10, 24 * 60),
    showSummary: raw.showSummary === true || raw.showSummary === "true",
  };
}

export interface FeedAddress {
  /** As the user typed it. */
  raw: string;
  /** The URL to fetch, or null when it can't be fetched. */
  url: string | null;
}

/**
 * Feed addresses from the textarea: one per line (spaces also separate),
 * "#" starts a comment line. webcal:// and feed:// become https://. The
 * TV's proxy only allows https URLs on the default port.
 */
export function parseFeedList(text: string): FeedAddress[] {
  const out: FeedAddress[] = [];
  const seen = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    if (line.trim().startsWith("#")) continue;
    for (const raw of line.split(/\s+/).filter(Boolean)) {
      let s = raw.replace(/^(webcal|feed):\/\//i, "https://").replace(/^feed:(?=https:)/i, "");
      let url: string | null = null;
      try {
        const u = new URL(s);
        if (u.protocol === "https:" && !u.port) url = u.href;
      } catch {
        /* not a URL */
      }
      s = url ?? raw;
      if (seen.has(s)) continue;
      seen.add(s);
      out.push({ raw, url });
    }
  }
  return out;
}

export interface Headline extends FeedItem {
  source: string;
}

export function sourceName(feed: Feed | undefined, url: string): string {
  if (feed?.title) return feed.title;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/**
 * Merge feeds newest first. Undated items go after dated ones, in feed
 * order. Duplicates (same link or id, e.g. one story in two feeds) are
 * dropped.
 */
export function mergeFeeds(feeds: { url: string; feed: Feed }[], max: number): Headline[] {
  const all: (Headline & { order: number })[] = [];
  let order = 0;
  for (const { url, feed } of feeds) {
    const source = sourceName(feed, url);
    for (const item of feed.items) all.push({ ...item, source, order: order++ });
  }
  all.sort((a, b) => {
    const ta = a.date?.getTime() ?? -Infinity;
    const tb = b.date?.getTime() ?? -Infinity;
    return tb === ta ? a.order - b.order : tb - ta;
  });
  const seen = new Set<string>();
  const out: Headline[] = [];
  for (const { order: _, ...h } of all) {
    const key = h.link || h.id || `${h.source}\n${h.title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(h);
    if (out.length >= max) break;
  }
  return out;
}

/** Row heights in CSS pixels that keep text readable from across the room. */
export const ROW_PX = 56;
export const ROW_SUMMARY_PX = 84;

export interface Layout {
  /** Rows that fit the tile. */
  rows: number;
  /** Whether rows include a one-line summary. */
  summary: boolean;
}

/**
 * How many rows fit a tile of the given pixel height. The footer, when
 * shown, takes about half a row. Summaries are shown only when at least
 * two rows with a summary fit.
 */
export function layoutFor(widthPx: number, heightPx: number, wantSummary: boolean, footer: boolean): Layout {
  const gap = Math.min(widthPx, heightPx) * 0.04 * 2; // --tv-gap is 4cqmin, top and bottom
  const avail = Math.max(0, heightPx - gap);
  const fit = (row: number) => Math.floor(avail / row - (footer ? 0.5 : 0));
  if (wantSummary && fit(ROW_SUMMARY_PX) >= 2) return { rows: fit(ROW_SUMMARY_PX), summary: true };
  return { rows: Math.max(1, fit(ROW_PX)), summary: false };
}

/** First visible index so that `selected` is inside a window of `rows`. */
export function scrollWindow(first: number, selected: number, rows: number, count: number): number {
  if (selected < first) first = selected;
  if (selected >= first + rows) first = selected - rows + 1;
  return Math.max(0, Math.min(first, Math.max(0, count - rows)));
}
