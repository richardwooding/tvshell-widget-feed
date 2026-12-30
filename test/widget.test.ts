import { afterEach, describe, expect, it, vi } from "vitest";
import type { Size, WidgetContext } from "@richardwooding/tvshell-widget-sdk";
import { mountFeed } from "../src/index";
import { fixtureBytes } from "./helpers";

type Handler = (v?: unknown) => void;

function fakeCtx(settings: Record<string, unknown>, routes: Record<string, string | number>, size?: Partial<Size>) {
  const subs: Record<string, Handler[]> = {};
  const on = (name: string) => (cb: Handler) => {
    (subs[name] ??= []).push(cb);
    return () => (subs[name] = subs[name].filter((f) => f !== cb));
  };
  const fetched: { url: string; headers?: Record<string, string> }[] = [];
  const ctx = {
    id: "io.github.richardwooding.feed",
    instanceId: "t1",
    settings,
    theme: { accent: "#4af" },
    size: { w: 8, h: 6, width: 440, height: 300, ...size },
    interactive: true,
    onSettings: on("settings"),
    onSize: on("size"),
    onFocus: on("focus"),
    onEnter: on("enter"),
    onExit: on("exit"),
    onKey: on("key"),
    onVisibility: on("visibility"),
    exit: () => {},
    asset: (p: string) => p,
    fetch: vi.fn(async (url: string, init?: { headers?: Record<string, string> }) => {
      fetched.push({ url, headers: init?.headers });
      const r = routes[url];
      if (r === undefined) return new Response("nope", { status: 404 });
      if (typeof r === "number") return new Response("", { status: r });
      return new Response(fixtureBytes(r), { status: 200, headers: { "content-type": "text/plain" } });
    }),
  } as unknown as WidgetContext;
  const emit = (name: string, v?: unknown) => (subs[name] ?? []).forEach((f) => f(v));
  return { ctx, emit, fetched };
}

const NOW = new Date("2026-12-29T12:00:00Z");
const settle = () => new Promise((r) => setTimeout(r, 0));
const titles = (root: HTMLElement) => [...root.querySelectorAll(".list .title")].map((e) => e.textContent);
const visibleText = (root: HTMLElement, sel: string) => {
  const e = root.querySelector<HTMLElement>(sel)!;
  return e.hidden ? null : e.textContent;
};

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  document.body.replaceChildren();
});

function mount(settings: Record<string, unknown>, routes: Record<string, string | number>, size?: Partial<Size>) {
  const root = document.createElement("div");
  document.body.append(root);
  const f = fakeCtx(settings, routes, size);
  cleanup = mountFeed(root, f.ctx, { now: () => NOW });
  return { root, ...f };
}

const A = "https://news.example.org/world/rss.xml";
const B = "https://blog.example.com/feed.atom";
const C = "https://notes.example.io/feed.json";
const D = "https://science.example.net/rdf";

describe("feed widget", () => {
  it("shows merged headlines, newest first, with source and age", async () => {
    const { root, fetched } = mount({ feeds: [A, B, C, D].join("\n") }, { [A]: "rss2.xml", [B]: "atom.xml", [C]: "jsonfeed.json", [D]: "rdf.xml" });
    expect(visibleText(root, ".msg")).toBe("Loading…");
    await settle();
    expect(fetched.map((f) => f.url).sort()).toEqual([A, B, C, D].sort());
    expect(fetched[0].headers?.Accept).toContain("application/rss+xml");
    // 440×300 fits 4 rows.
    expect(titles(root)).toEqual([
      "Trains are running late again", // JSON Feed, 12:00Z
      "Leaders meet for late-night climate talks", // RSS, 11:30 GMT
      "Markets rally & bonds slip", // RSS, 06:15 -0500
      "Quake strikes off coast; no tsunami warning", // RSS, 20:05 +0900
    ]);
    const metas = [...root.querySelectorAll(".list .meta")].map((m) => m.textContent);
    expect(metas.length).toBe(4);
    expect(root.querySelector(".msg")!.hasAttribute("hidden")).toBe(true);
    expect(root.querySelector(".foot")!.hasAttribute("hidden")).toBe(true);
  });

  it("orders by date across formats", async () => {
    const { root } = mount({ feeds: [A, C].join("\n"), maxItems: 3 }, { [A]: "rss2.xml", [C]: "jsonfeed.json" }, { w: 12, h: 8, width: 630, height: 400 });
    await settle();
    expect(titles(root)).toEqual([
      "Trains are running late again",
      "Leaders meet for late-night climate talks",
      "Markets rally & bonds slip",
    ]);
    const meta = root.querySelectorAll(".list .meta")[1];
    expect(meta.querySelector(".src")!.textContent).toBe("World News & Analysis");
    expect(meta.querySelector(".age")!.textContent).toBe("30 min");
  });

  it("keeps working when one feed is broken, and says so quietly", async () => {
    const bad = "https://broken.example.com/feed";
    const { root } = mount({ feeds: `${A}\n${bad}\nhttp://insecure.example.com/rss` }, { [A]: "rss2.xml", [bad]: 500 });
    await settle();
    expect(titles(root).length).toBeGreaterThan(0);
    expect(visibleText(root, ".foot")).toBe("2 of 3 feeds couldn't load");
  });

  it("shows readable messages instead of a blank card", async () => {
    let m = mount({ feeds: "" }, {});
    await settle();
    expect(visibleText(m.root, ".msg")).toBe("Add a feed in the editor");
    cleanup!();

    m = mount({ feeds: "http://a.example/rss" }, {});
    await settle();
    expect(visibleText(m.root, ".msg")).toBe("Feed addresses must start with https://");
    cleanup!();

    m = mount({ feeds: `${A}\n${B}` }, { [A]: 404, [B]: 500 });
    await settle();
    expect(visibleText(m.root, ".msg")).toBe("Couldn't load feeds");
    cleanup!();

    // A web page, not a feed.
    m = mount({ feeds: "https://example.com/page" }, { "https://example.com/page": "page.html" });
    await settle();
    expect(visibleText(m.root, ".msg")).toBe("Couldn't load feed");
  });

  it("uses the default feed when settings are empty", async () => {
    const def = "https://feeds.bbci.co.uk/news/world/rss.xml";
    const { root, fetched } = mount({}, { [def]: "rss2.xml" });
    await settle();
    expect(fetched[0].url).toBe(def);
    expect(titles(root)[0]).toBe("Leaders meet for late-night climate talks");
  });

  it("navigates with keys and opens a detail view", async () => {
    const { root, emit } = mount({ feeds: A }, { [A]: "rss2.xml" }, { w: 6, h: 4, width: 330, height: 200 });
    await settle();
    expect(root.querySelector(".sel")).toBeNull(); // no highlight until entered
    emit("enter");
    expect(root.querySelector(".sel .title")!.textContent).toBe("Leaders meet for late-night climate talks");
    emit("key", "ArrowDown");
    emit("key", "ArrowDown");
    emit("key", "ArrowDown"); // 4th item scrolls into a 3-row window
    expect(titles(root)).toHaveLength(3);
    expect(root.querySelector(".sel .title")!.textContent).toBe("Festival lights up the old town");
    expect(titles(root)[2]).toBe("Festival lights up the old town");
    expect(titles(root)[0]).toBe("Markets rally & bonds slip");
    emit("key", "ArrowUp");
    emit("key", "ArrowUp");
    expect(root.querySelector(".sel .title")!.textContent).toBe("Markets rally & bonds slip");

    emit("key", "Enter");
    expect(visibleText(root, ".dtitle")).toBe("Markets rally & bonds slip");
    expect(visibleText(root, ".dsum")).toBe("Shares rose sharply on Tuesday & analysts said more gains could follow.");
    expect(root.querySelector(".detail .src")!.textContent).toBe("World News & Analysis");
    expect(root.querySelector<HTMLElement>(".list")!.hidden).toBe(true);
    emit("key", "Enter"); // OK again closes
    expect(root.querySelector<HTMLElement>(".detail")!.hidden).toBe(true);
    emit("key", "Enter");
    emit("exit"); // Back resets
    expect(root.querySelector<HTMLElement>(".detail")!.hidden).toBe(true);
    expect(root.querySelector(".sel")).toBeNull();
    expect(titles(root)[0]).toBe("Leaders meet for late-night climate talks");
  });

  it("never renders feed HTML", async () => {
    const { root, emit } = mount({ feeds: A }, { [A]: "rss2.xml" });
    await settle();
    emit("enter");
    emit("key", "Enter");
    expect(root.querySelector("script,img,a,b,p")).toBeNull();
    expect(visibleText(root, ".dsum")).toBe("Negotiators worked through the night as the deadline passed. Read more here.");
  });

  it("shows summaries only when asked and when there's room", async () => {
    let m = mount({ feeds: A, showSummary: true }, { [A]: "rss2.xml" });
    await settle();
    expect(m.root.querySelectorAll(".list .sum").length).toBeGreaterThan(0);
    cleanup!();
    m = mount({ feeds: A, showSummary: true }, { [A]: "rss2.xml" }, { w: 8, h: 2, width: 440, height: 100 });
    await settle();
    expect(m.root.querySelectorAll(".list .sum").length).toBe(0);
  });

  it("re-renders on resize and refetches after settings change", async () => {
    const { root, emit, ctx } = mount({ feeds: A }, { [A]: "rss2.xml", [C]: "jsonfeed.json" });
    await settle();
    expect(titles(root)).toHaveLength(4);
    emit("size", { w: 12, h: 8, width: 630, height: 400 });
    expect(titles(root)).toHaveLength(5);
    emit("settings", { feeds: C });
    await settle();
    expect(titles(root)[0]).toBe("Trains are running late again");
    expect((ctx.fetch as ReturnType<typeof vi.fn>).mock.calls.at(-1)![0]).toBe(C);
  });

  it("stops polling while hidden and refreshes when shown", async () => {
    vi.useFakeTimers();
    try {
      const { ctx, emit } = mount({ feeds: A, refreshMinutes: 10 }, { [A]: "rss2.xml" });
      const calls = () => (ctx.fetch as ReturnType<typeof vi.fn>).mock.calls.length;
      await vi.advanceTimersByTimeAsync(0);
      expect(calls()).toBe(1);
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      expect(calls()).toBe(2);
      emit("visibility", false);
      await vi.advanceTimersByTimeAsync(60 * 60_000);
      expect(calls()).toBe(2);
      emit("visibility", true);
      await vi.advanceTimersByTimeAsync(0);
      expect(calls()).toBe(3);
      cleanup!();
      cleanup = undefined;
      await vi.advanceTimersByTimeAsync(60 * 60_000);
      expect(calls()).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });
});
