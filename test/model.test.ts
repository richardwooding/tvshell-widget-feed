import { describe, expect, it } from "vitest";
import type { Feed } from "../src/feed";
import { layoutFor, mergeFeeds, parseFeedList, readSettings, scrollWindow } from "../src/model";

describe("readSettings", () => {
  it("applies defaults and limits", () => {
    expect(readSettings({})).toEqual({
      feeds: "https://feeds.bbci.co.uk/news/world/rss.xml",
      maxItems: 8,
      refreshMinutes: 30,
      showSummary: false,
    });
    expect(readSettings({ refreshMinutes: 2, maxItems: "12", showSummary: true }).refreshMinutes).toBe(10);
    expect(readSettings({ maxItems: "12" }).maxItems).toBe(12);
    expect(readSettings({ feeds: "" }).feeds).toBe("");
  });
});

describe("parseFeedList", () => {
  it("reads one URL per line, skipping blanks, comments and duplicates", () => {
    const list = parseFeedList(
      "https://a.example/rss\n\n  # comment\nwebcal://b.example/feed\nhttps://a.example/rss\nhttp://c.example/x\nfeed://d.example/f https://e.example:8443/x\nnot a url",
    );
    expect(list.map((a) => a.url)).toEqual([
      "https://a.example/rss",
      "https://b.example/feed",
      null,
      "https://d.example/f",
      null,
      null,
      null,
      null,
    ]);
  });
});

const feed = (title: string, items: [string, string | null][]): Feed => ({
  format: "rss",
  title,
  items: items.map(([t, d]) => ({ id: t, title: t, link: `https://x.example/${t}`, date: d ? new Date(d) : null, summary: "" })),
});

describe("mergeFeeds", () => {
  it("merges newest first, undated last, de-duplicated, capped", () => {
    const out = mergeFeeds(
      [
        { url: "https://a.example/", feed: feed("A", [["a1", "2026-12-29T10:00:00Z"], ["u", null], ["a2", "2026-12-27T10:00:00Z"]]) },
        { url: "https://www.b.example/f", feed: feed("", [["b1", "2026-12-29T11:00:00Z"], ["a1", "2026-12-29T10:00:00Z"]]) },
      ],
      10,
    );
    expect(out.map((h) => `${h.source}:${h.title}`)).toEqual(["b.example:b1", "A:a1", "A:a2", "A:u"]);
    expect(mergeFeeds([{ url: "https://a.example/", feed: feed("A", [["1", null], ["2", null], ["3", null]]) }], 2)).toHaveLength(2);
  });
});

describe("layoutFor", () => {
  it("fits more rows in taller tiles", () => {
    expect(layoutFor(330, 200, false, false).rows).toBe(3);
    expect(layoutFor(440, 300, false, false).rows).toBe(4);
    expect(layoutFor(630, 400, false, false).rows).toBe(6);
    expect(layoutFor(440, 300, true, false)).toEqual({ rows: 3, summary: true });
    expect(layoutFor(330, 200, true, false)).toEqual({ rows: 2, summary: true });
    expect(layoutFor(330, 120, true, false)).toEqual({ rows: 1, summary: false });
    expect(layoutFor(440, 300, false, true).rows).toBe(4);
  });
});

describe("scrollWindow", () => {
  it("keeps the selection visible", () => {
    expect(scrollWindow(0, 0, 4, 8)).toBe(0);
    expect(scrollWindow(0, 4, 4, 8)).toBe(1);
    expect(scrollWindow(3, 2, 4, 8)).toBe(2);
    expect(scrollWindow(0, 7, 4, 8)).toBe(4);
    expect(scrollWindow(5, 7, 4, 3)).toBe(0);
  });
});
