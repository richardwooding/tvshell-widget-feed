import { describe, expect, it } from "vitest";
import { decodeBody, parseFeed, stripHtml } from "../src/feed";

import { fixtureBytes } from "./helpers";

const text = (name: string) => decodeBody(fixtureBytes(name));

describe("RSS 2.0", () => {
  const feed = parseFeed(text("rss2.xml"));
  it("reads the channel and items", () => {
    expect(feed.format).toBe("rss");
    expect(feed.title).toBe("World News & Analysis");
    expect(feed.items).toHaveLength(5);
  });
  it("strips HTML from CDATA descriptions, dropping scripts", () => {
    const [first] = feed.items;
    expect(first.title).toBe("Leaders meet for late-night climate talks");
    expect(first.summary).toBe("Negotiators worked through the night as the deadline\u00a0passed. Read more here.".replace("\u00a0", " "));
    expect(first.summary).not.toContain("alert");
    expect(first.link).toBe("https://news.example.org/world/climate-talks-123");
    expect(first.date?.toISOString()).toBe("2026-12-29T11:30:00.000Z");
  });
  it("decodes entity-escaped HTML", () => {
    const item = feed.items[1];
    expect(item.title).toBe("Markets rally & bonds slip");
    expect(item.summary).toBe("Shares rose sharply on Tuesday & analysts said more gains could follow.");
    expect(item.date?.toISOString()).toBe("2026-12-29T11:15:00.000Z");
  });
  it("uses the RSS link, not atom:link, and handles zones", () => {
    expect(feed.items[2].date?.toISOString()).toBe("2026-12-29T11:05:00.000Z");
    expect(feed.items[3].date?.toISOString()).toBe("2026-12-29T03:00:00.000Z");
    expect(feed.items[4].date).toBeNull();
    expect(feed.items[4].summary).toBe("");
  });
});

describe("Atom", () => {
  const feed = parseFeed(text("atom.xml"));
  it("reads entries", () => {
    expect(feed.format).toBe("atom");
    expect(feed.title).toBe("Example Engineering Blog");
    const [a, b] = feed.items;
    expect(a.title).toBe("Shipping v2.0 of the parser");
    expect(a.link).toBe("https://blog.example.com/2026/12/parser-v2");
    expect(a.date?.toISOString()).toBe("2026-12-29T07:45:00.000Z"); // published wins over updated
    expect(a.summary).toBe("Faster, smaller and stricter.");
    expect(b.link).toBe("https://blog.example.com/2026/12/container-queries");
    expect(b.summary).toMatch(/^Sizing text with cqh units keeps tiles readable\. Before the change, .* from the sofa\.$/);
    expect(b.date?.toISOString()).toBe("2026-12-27T21:20:30.500Z");
  });
  it("handles prefixed Atom", () => {
    const f = parseFeed(`<a:feed xmlns:a="http://www.w3.org/2005/Atom"><a:title>P</a:title>
      <a:entry><a:title>One</a:title><a:link href="https://x.example/1"/><a:updated>2026-01-01T00:00:00Z</a:updated></a:entry></a:feed>`);
    expect(f.title).toBe("P");
    expect(f.items[0].link).toBe("https://x.example/1");
  });
});

describe("RSS 1.0 / RDF", () => {
  it("reads items outside the channel and decodes ISO-8859-1", () => {
    const feed = parseFeed(text("rdf.xml"));
    expect(feed.format).toBe("rdf");
    expect(feed.title).toBe("Science Daily Digest");
    expect(feed.items.map((i) => i.title)).toEqual(["Café chemistry: why foam lasts", "New comet spotted"]);
    expect(feed.items[0].summary).toBe("Researchers measured bubbles (étude) in espresso.");
    expect(feed.items[0].date?.toISOString()).toBe("2026-12-29T05:00:00.000Z");
  });
});

describe("JSON Feed", () => {
  const feed = parseFeed(text("jsonfeed.json"));
  it("reads items", () => {
    expect(feed.format).toBe("json");
    expect(feed.title).toBe("Micro Notes");
    expect(feed.items[0].summary).toBe("The 08:12 was forty minutes late.");
    expect(feed.items[1].title).toBe("Just a short note without a title, written on the train home.");
    expect(feed.items[2].summary).toBe("Highlights from 2026.");
    expect(feed.items[2].date?.toISOString()).toBe("2026-12-20T09:00:00.000Z");
  });
  it("accepts version 1.0", () => {
    const f = parseFeed(JSON.stringify({ version: "https://jsonfeed.org/version/1", title: "T", items: [{ id: 1, title: "x" }] }));
    expect(f.items[0].id).toBe("1");
  });
  it("rejects other JSON", () => {
    expect(() => parseFeed('{"hello": 1}')).toThrow(/JSON Feed/);
  });
});

describe("detection and robustness", () => {
  it("detects by content, not by type, including a BOM and leading space", () => {
    expect(parseFeed("\uFEFF  \n" + text("atom.xml")).format).toBe("atom");
  });
  it("rejects HTML pages and garbage", () => {
    expect(() => parseFeed("<!doctype html><html><body>hi</body></html>")).toThrow();
    expect(() => parseFeed("hello")).toThrow(/Not a feed/);
    expect(() => parseFeed("<rss><channel><title>x</title>")).toThrow();
  });
  it("repairs HTML entities and bare ampersands", () => {
    const f = parseFeed(`<rss version="2.0"><channel><title>A & B&nbsp;News</title>
      <item><title>Q&amp;A &mdash; part 1 &unknown;</title><link>https://x.example/?a=1&b=2</link></item></channel></rss>`);
    expect(f.title).toBe("A & B News");
    expect(f.items[0].title).toBe("Q&A — part 1 &unknown;");
    expect(f.items[0].link).toBe("https://x.example/?a=1&b=2");
  });
});

describe("stripHtml", () => {
  it("returns text only", () => {
    expect(stripHtml('<img src=x onerror="alert(1)"><p>Hi <b>there</b></p><style>p{}</style>')).toBe("Hi there");
    expect(stripHtml("a &lt; b")).toBe("a < b");
    expect(stripHtml("plain   text\n")).toBe("plain text");
  });
});
