import { defineWidget, type WidgetContext } from "@richardwooding/tvshell-widget-sdk";
import { formatAge } from "./dates";
import { decodeBody, parseFeed, type Feed } from "./feed";
import { layoutFor, mergeFeeds, parseFeedList, readSettings, scrollWindow, type Headline } from "./model";

const ACCEPT =
  "application/rss+xml, application/atom+xml, application/feed+json, application/json;q=0.9, application/xml;q=0.9, text/xml;q=0.9, */*;q=0.5";

// All sizes are container units: the frame's body is a size container.
// --row is the height of one headline row; --slots the number of rows that
// fit (plus half a row for the footer when one is shown).
const CSS = `
.fw{box-sizing:border-box;height:100%;padding:var(--tv-gap);display:flex;flex-direction:column;overflow:hidden;
  --row:calc((100cqh - 2 * var(--tv-gap)) / var(--slots,4));--side:1.8cqw}
.fw *{box-sizing:border-box}
.list{flex:none;margin:0 calc(-1 * var(--side))}
.row{height:var(--row);display:flex;flex-direction:column;justify-content:center;gap:calc(var(--row) * .03);
  padding:0 var(--side);border-radius:1.4cqmin;min-width:0}
.row.sel{background:rgb(255 255 255 / 14%);box-shadow:inset .9cqw 0 0 var(--tv-accent,#4af)}
.one{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.title{font-size:min(calc(var(--row) * .4),6.5cqw);font-weight:600;line-height:1.15}
.meta{display:flex;gap:1.2cqw;font-size:min(calc(var(--row) * .27),4.6cqw);color:var(--tv-muted);line-height:1.2;min-width:0}
.meta .src{flex:0 1 auto}
.meta .age{flex:none}
.meta .age:not(:empty)::before{content:"·";margin-right:1.2cqw}
.sum{font-size:min(calc(var(--row) * .22),4.4cqw);color:var(--tv-muted);line-height:1.2}
.fw.withsum .title{font-size:min(calc(var(--row) * .3),6.2cqw)}
.fw.withsum .meta{font-size:min(calc(var(--row) * .2),4.2cqw)}
.foot{flex:none;height:calc(var(--row) * .5);display:flex;align-items:flex-end;
  font-size:min(calc(var(--row) * .24),3.8cqw);color:var(--tv-muted);opacity:.85}
.msg{flex:1;display:flex;align-items:center;justify-content:center;text-align:center;
  font-size:min(10cqh,6.5cqw);color:var(--tv-muted);padding:0 4cqw}
.detail{flex:1;min-height:0;display:flex;flex-direction:column;gap:2.5cqh}
.detail .meta{font-size:min(8cqh,4.6cqw);flex:none}
.dtitle{font-size:min(11.5cqh,6.8cqw);font-weight:600;line-height:1.2;
  display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden;flex:none}
.dsum{flex:1;min-height:0;font-size:min(9cqh,5cqw);line-height:1.3;
  display:-webkit-box;-webkit-box-orient:vertical;overflow:hidden}
.dsum.none{color:var(--tv-muted)}
[hidden]{display:none!important}
`;

interface CacheEntry {
  feed?: Feed;
  etag?: string;
  lastModified?: string;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function longTime(d: Date, now: Date): string {
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return time;
  const date = d.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
  return `${date}, ${time}`;
}

export interface MountOptions {
  /** Clock, for tests. */
  now?: () => Date;
}

export function mountFeed(root: HTMLElement, ctx: WidgetContext, opts: MountOptions = {}): () => void {
  const now = opts.now ?? (() => new Date());

  const style = el("style");
  style.textContent = CSS;
  const wrap = el("div", "fw");
  const list = el("div", "list");
  const foot = el("div", "foot one");
  const msg = el("div", "msg");
  const detail = el("div", "detail");
  wrap.append(list, detail, msg, foot);
  root.replaceChildren(style, wrap);

  const cache = new Map<string, CacheEntry>();
  let settings = readSettings(ctx.settings);
  let size = ctx.size;
  let headlines: Headline[] = [];
  let failed = 0;
  let total = parseFeedList(settings.feeds).length;
  let loading = true;
  let badAddresses = false;

  let entered = false;
  let selected = 0;
  let first = 0;
  let open = false;

  let visible = true;
  let gen = 0;
  let refreshTimer = 0;
  let tickTimer = 0;

  async function load(url: string): Promise<Feed> {
    const prev = cache.get(url);
    const headers: Record<string, string> = { Accept: ACCEPT };
    if (prev?.feed && prev.etag) headers["If-None-Match"] = prev.etag;
    if (prev?.feed && prev.lastModified) headers["If-Modified-Since"] = prev.lastModified;
    const r = await ctx.fetch(url, { headers });
    if (r.status === 304 && prev?.feed) return prev.feed;
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const feed = parseFeed(decodeBody(await r.arrayBuffer(), r.headers.get("content-type")));
    cache.set(url, {
      feed,
      etag: r.headers.get("etag") ?? undefined,
      lastModified: r.headers.get("last-modified") ?? undefined,
    });
    return feed;
  }

  async function refresh() {
    const my = ++gen;
    const addresses = parseFeedList(settings.feeds);
    const urls = addresses.flatMap((a) => (a.url ? [a.url] : []));
    total = addresses.length;
    badAddresses = total > 0 && urls.length === 0;
    for (const k of cache.keys()) if (!urls.includes(k)) cache.delete(k);
    if (urls.length === 0) {
      headlines = [];
      failed = total;
      loading = false;
      render();
      return;
    }
    const results = await Promise.allSettled(urls.map(load));
    if (my !== gen) return;
    const ok: { url: string; feed: Feed }[] = [];
    failed = total - urls.length; // addresses that can't be fetched at all
    results.forEach((res, i) => {
      if (res.status === "fulfilled") ok.push({ url: urls[i], feed: res.value });
      else {
        failed++;
        // A feed that worked before keeps showing its last headlines.
        const stale = cache.get(urls[i])?.feed;
        if (stale) ok.push({ url: urls[i], feed: stale });
      }
    });
    const keep = headlines[selected];
    headlines = mergeFeeds(ok, settings.maxItems);
    loading = false;
    // Keep the selection on the same story across refreshes.
    if (keep) {
      const i = headlines.findIndex((h) => h.link === keep.link && h.title === keep.title);
      selected = i >= 0 ? i : Math.min(selected, Math.max(0, headlines.length - 1));
    }
    if (open && !headlines.length) open = false;
    render();
  }

  function layout() {
    const w = size?.width || (size?.w ?? 8) * 52;
    const h = size?.height || (size?.h ?? 6) * 50;
    return layoutFor(w, h, settings.showSummary, failed > 0);
  }

  function showMessage(text: string) {
    list.hidden = true;
    detail.hidden = true;
    foot.hidden = true;
    msg.hidden = false;
    msg.textContent = text;
  }

  function render() {
    const lay = layout();
    const footer = failed > 0 && headlines.length > 0;
    wrap.style.setProperty("--slots", String(lay.rows + (footer ? 0.5 : 0)));
    wrap.classList.toggle("withsum", lay.summary);

    if (headlines.length === 0) {
      const many = total > 1 ? "feeds" : "feed";
      if (total === 0) return showMessage("Add a feed in the editor");
      if (badAddresses) return showMessage("Feed addresses must start with https://");
      if (loading) return showMessage("Loading…");
      if (failed >= total) return showMessage(`Couldn't load ${many}`);
      return showMessage("No headlines yet");
    }
    msg.hidden = true;
    foot.hidden = !footer;
    foot.textContent = footer
      ? failed === 1 && total === 1
        ? "Couldn't refresh the feed"
        : `${failed} of ${total} feeds couldn't load`
      : "";

    const t = now();
    selected = Math.min(selected, headlines.length - 1);
    if (open && entered) {
      list.hidden = true;
      detail.hidden = false;
      renderDetail(headlines[selected], t);
      return;
    }
    detail.hidden = true;
    list.hidden = false;
    first = entered ? scrollWindow(first, selected, lay.rows, headlines.length) : 0;
    const rows = headlines.slice(first, first + lay.rows).map((h, i) => {
      const row = el("div", "row");
      if (entered && first + i === selected) row.classList.add("sel");
      row.append(el("div", "title one", h.title));
      if (lay.summary && h.summary) row.append(el("div", "sum one", h.summary));
      const meta = el("div", "meta");
      meta.append(el("span", "src one", h.source), el("span", "age", formatAge(h.date, t)));
      row.append(meta);
      return row;
    });
    list.replaceChildren(...rows);
  }

  function renderDetail(h: Headline, t: Date) {
    const meta = el("div", "meta");
    const when = h.date ? longTime(h.date, t) : "";
    meta.append(el("span", "src one", h.source), el("span", "age", when));
    const sum = el("div", h.summary ? "dsum" : "dsum none", h.summary || "No summary in this feed.");
    detail.replaceChildren(meta, el("div", "dtitle", h.title), sum);
    // Clamp the summary to whole lines of the space left under the title.
    const fontPx = parseFloat(getComputedStyle(sum).fontSize);
    const lines = sum.clientHeight > 0 && fontPx > 0 ? Math.max(1, Math.floor(sum.clientHeight / (fontPx * 1.3))) : 4;
    sum.style.setProperty("-webkit-line-clamp", String(lines));
    // Cut at the last whole line, so no half line shows under the ellipsis.
    sum.style.flex = "none";
    sum.style.maxHeight = `${lines * 1.3}em`;
  }

  let timerGen = 0;

  function stopTimers() {
    timerGen++;
    clearTimeout(refreshTimer);
    clearInterval(tickTimer);
    refreshTimer = tickTimer = 0;
  }

  function startTimers() {
    stopTimers();
    if (!visible) return;
    const tg = timerGen;
    const loop = () => {
      refreshTimer = window.setTimeout(async () => {
        await refresh();
        if (tg === timerGen) loop();
      }, settings.refreshMinutes * 60_000);
    };
    loop();
    // Ages ("5 min") move on even when the feeds don't.
    tickTimer = window.setInterval(render, 60_000);
  }

  function move(delta: number) {
    if (!headlines.length) return;
    selected = Math.max(0, Math.min(headlines.length - 1, selected + delta));
    render();
  }

  const offs = [
    ctx.onSettings((s) => {
      settings = readSettings(s);
      loading = true;
      void refresh();
      startTimers();
    }),
    ctx.onSize((s) => {
      size = s;
      render();
    }),
    ctx.onVisibility((v) => {
      visible = v;
      if (v) {
        void refresh();
        startTimers();
      } else stopTimers();
    }),
    ctx.onEnter(() => {
      entered = true;
      open = false;
      selected = Math.min(first, Math.max(0, headlines.length - 1));
      render();
    }),
    ctx.onExit(() => {
      entered = false;
      open = false;
      selected = 0;
      first = 0;
      render();
    }),
    // Keys this widget can't use (Left/Right, Up on the first headline, Down
    // on the last, anything while loading) return false: tvshell then leaves
    // the widget and moves on, so the remote never seems dead.
    ctx.onKey((key) => {
      if (!entered || !headlines.length) return false;
      switch (key) {
        case "ArrowDown":
          if (selected >= headlines.length - 1) return false;
          move(1);
          return true;
        case "ArrowUp":
          if (selected <= 0) return false;
          move(-1);
          return true;
        case "Enter":
          open = !open;
          render();
          return true;
        default:
          return false;
      }
    }),
  ];

  render();
  void refresh();
  startTimers();

  return () => {
    gen++;
    stopTimers();
    offs.forEach((off) => off());
  };
}

export default defineWidget({
  mount: (root, ctx) => mountFeed(root, ctx),
});
