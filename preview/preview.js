import widget from "../dist/index.js";

const fixtures = {
  "https://news.example.org/world/rss.xml": "../test/fixtures/rss2.xml",
  "https://blog.example.com/feed.atom": "../test/fixtures/atom.xml",
  "https://notes.example.io/feed.json": "../test/fixtures/jsonfeed.json",
  "https://science.example.net/rdf": "../test/fixtures/rdf.xml",
};
const ALL = Object.keys(fixtures).join("\n");
const BROKEN = ALL + "\nhttps://broken.example.com/feed";

// Cell size on a 1360×768 TV with a 24×14 grid, less the gutter.
const px = (w, h) => ({ width: Math.round(w * (1360 / 24)) - 8, height: Math.round(h * (768 / 14)) - 8 });

const cases = [
  { w: 8, h: 6, settings: { feeds: ALL } },
  { w: 6, h: 4, settings: { feeds: ALL } },
  { w: 12, h: 8, settings: { feeds: ALL, showSummary: true } },
  { w: 8, h: 4, settings: { feeds: BROKEN } },
  { w: 8, h: 6, settings: { feeds: ALL, showSummary: true }, keys: ["ArrowDown", "ArrowDown", "ArrowDown", "ArrowDown", "ArrowDown"] },
  { w: 8, h: 6, settings: { feeds: ALL }, keys: ["ArrowDown", "Enter"] },
  { w: 6, h: 4, settings: { feeds: ALL }, keys: ["Enter"] },
  { w: 12, h: 8, settings: { feeds: ALL }, keys: ["ArrowDown", "ArrowDown", "Enter"] },
  { w: 8, h: 6, settings: { feeds: "https://blog.example.com/feed.atom" }, keys: ["ArrowDown", "Enter"] },
  { w: 6, h: 4, settings: { feeds: "https://blog.example.com/feed.atom" }, keys: ["ArrowDown", "Enter"] },
  { w: 6, h: 4, settings: { feeds: "" } },
  { w: 8, h: 4, settings: { feeds: "https://broken.example.com/feed" } },
];

for (const c of cases) {
  const size = { w: c.w, h: c.h, ...px(c.w, c.h) };
  const fig = document.createElement("figure");
  const cap = document.createElement("figcaption");
  cap.textContent = `${c.w}×${c.h}${c.keys ? " " + c.keys.join(",") : ""}`;
  const card = document.createElement("div");
  card.className = "card";
  card.style.width = `${size.width}px`;
  card.style.height = `${size.height}px`;
  const tile = document.createElement("div");
  tile.className = "tile";
  const root = document.createElement("div");
  root.style.cssText = "width:100%;height:100%";
  tile.append(root);
  card.append(tile);
  fig.append(cap, card);
  document.getElementById("wrap").append(fig);
  const ls = {};
  const on = (n) => (cb) => ((ls[n] ??= []).push(cb), () => {});
  const emit = (n, v) => (ls[n] ?? []).forEach((f) => f(v));
  const ctx = {
    settings: c.settings, theme: { accent: "#4f8cff" }, size, interactive: true,
    onSettings: on("s"), onSize: on("z"), onFocus: on("f"), onEnter: on("enter"), onExit: on("exit"),
    onKey: on("key"), onVisibility: on("v"), exit() {}, asset: (p) => p,
    fetch: async (url) => {
      const f = fixtures[url];
      if (!f) return new Response("", { status: 502 });
      return fetch(f);
    },
  };
  await widget.mount(root, ctx);
  if (c.keys) {
    await new Promise((r) => setTimeout(r, 300));
    emit("enter");
    for (const k of c.keys) emit("key", k);
  }
}
