// Feed parsing: RSS 2.0, RSS 1.0 (RDF), Atom and JSON Feed 1.0/1.1. The
// format is detected from the content. Everything here treats the feed as
// untrusted: text is only ever extracted, never inserted as HTML.

import { parseDate } from "./dates";

export interface FeedItem {
  id: string;
  title: string;
  link: string;
  date: Date | null;
  /** Plain text, whitespace collapsed. */
  summary: string;
}

export interface Feed {
  format: "rss" | "rdf" | "atom" | "json";
  title: string;
  items: FeedItem[];
}

const BLOCKS = new Set(["br", "p", "div", "li", "h1", "h2", "h3", "h4", "h5", "h6", "tr", "blockquote", "pre"]);

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

/** Strip HTML to plain text by parsing it in an inert document. */
export function stripHtml(html: string): string {
  if (!html) return "";
  if (!/[<&]/.test(html)) return collapse(html);
  const doc = new DOMParser().parseFromString(`<!doctype html><body>${html}`, "text/html");
  doc.querySelectorAll("script,style,noscript,template,iframe,object").forEach((e) => e.remove());
  // Keep words in separate blocks apart.
  doc.querySelectorAll([...BLOCKS].join(",")).forEach((e) => e.append(" "));
  return collapse(doc.body?.textContent ?? "");
}

/** Decode a response body, honouring a charset in the header or XML declaration. */
export function decodeBody(buf: ArrayBuffer, contentType?: string | null): string {
  const bytes = new Uint8Array(buf);
  let charset = /charset\s*=\s*"?([\w.:-]+)/i.exec(contentType ?? "")?.[1];
  if (!charset) {
    const head = new TextDecoder("latin1").decode(bytes.subarray(0, 200));
    charset = /^\s*<\?xml[^>]*encoding\s*=\s*["']([\w.:-]+)["']/i.exec(head.replace(/^\uFEFF|^ï»¿/, ""))?.[1];
  }
  try {
    return new TextDecoder(charset || "utf-8").decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

// --- XML helpers ---------------------------------------------------------

const kids = (el: Element | null | undefined, name: string): Element[] =>
  el ? Array.from(el.children).filter((c) => c.localName === name) : [];

const kid = (el: Element | null | undefined, name: string, ns?: string | null): Element | undefined =>
  el
    ? Array.from(el.children).find(
        (c) => c.localName === name && (ns === undefined || (c.namespaceURI ?? null) === ns),
      )
    : undefined;

const text = (el: Element | undefined): string => (el?.textContent ?? "").trim();

const NS_CONTENT = "http://purl.org/rss/1.0/modules/content/";
const NS_DC = "http://purl.org/dc/elements/1.1/";
const NS_RDF = "http://www.w3.org/1999/02/22-rdf-syntax-ns#";

// Named HTML entities that appear in sloppy feeds; XML parsers reject them.
const HTML_ENTITIES: Record<string, number> = {
  nbsp: 160, copy: 169, reg: 174, deg: 176, middot: 183, laquo: 171, raquo: 187,
  ndash: 8211, mdash: 8212, lsquo: 8216, rsquo: 8217, sbquo: 8218, ldquo: 8220,
  rdquo: 8221, bdquo: 8222, bull: 8226, hellip: 8230, trade: 8482, euro: 8364,
  pound: 163, yen: 165, cent: 162, times: 215, eacute: 233, egrave: 232,
  aacute: 225, agrave: 224, oacute: 243, uacute: 250, iacute: 237, ntilde: 241,
  ccedil: 231, uuml: 252, ouml: 246, auml: 228, szlig: 223, Eacute: 201,
};

/** Repair the most common well-formedness errors: HTML entities and bare ampersands. */
function repairXml(xml: string): string {
  return xml.replace(/&(#\d+;|#x[0-9a-fA-F]+;|(\w+);)?/g, (all, ref: string | undefined, name: string | undefined) => {
    if (!ref) return "&amp;";
    if (!name || ["amp", "lt", "gt", "quot", "apos"].includes(name)) return all;
    const cp = HTML_ENTITIES[name];
    return cp ? `&#${cp};` : `&amp;${name};`;
  });
}

function parseXml(xml: string): Document {
  const parse = (s: string) => new DOMParser().parseFromString(s, "application/xml");
  const failed = (d: Document) => !d.documentElement || d.getElementsByTagName("parsererror").length > 0;
  let doc = parse(xml);
  if (failed(doc)) {
    doc = parse(repairXml(xml));
    if (failed(doc)) throw new Error("Not valid XML");
  }
  return doc;
}

/** Text of inline XHTML, keeping words in separate blocks apart. */
function xhtmlText(node: Node): string {
  let out = "";
  node.childNodes.forEach((c) => {
    if (c.nodeType === 3 || c.nodeType === 4) out += c.nodeValue ?? "";
    else if (c.nodeType === 1) {
      const name = (c as Element).localName;
      if (name === "script" || name === "style") return;
      out += xhtmlText(c);
      if (BLOCKS.has(name)) out += " ";
    }
  });
  return out;
}

/** Text of an Atom text construct (type text, html or xhtml). */
function atomText(el: Element | undefined): string {
  if (!el) return "";
  const type = el.getAttribute("type") ?? "text";
  if (type === "xhtml") return collapse(xhtmlText(el));
  if (type === "html" || type === "text/html") return stripHtml(el.textContent ?? "");
  return collapse(el.textContent ?? "");
}

function atomLink(entry: Element): string {
  const links = kids(entry, "link");
  const alt = links.find((l) => (l.getAttribute("rel") ?? "alternate") === "alternate") ?? links[0];
  return alt?.getAttribute("href")?.trim() ?? "";
}

function rssItem(item: Element): FeedItem {
  const link = text(kid(item, "link", null)) || text(kid(item, "link"));
  const guid = text(kid(item, "guid"));
  const encoded = text(kid(item, "encoded", NS_CONTENT));
  const description = text(kid(item, "description"));
  const date =
    parseDate(text(kid(item, "pubDate"))) ??
    parseDate(text(kid(item, "date", NS_DC))) ??
    parseDate(text(kid(item, "updated")));
  return {
    id: guid || link || item.getAttributeNS(NS_RDF, "about") || "",
    title: stripHtml(text(kid(item, "title"))),
    link: link || item.getAttributeNS(NS_RDF, "about") || "",
    date,
    summary: stripHtml(description || encoded),
  };
}

function parseRss(root: Element): Feed {
  const channel = kid(root, "channel");
  return {
    format: "rss",
    title: stripHtml(text(kid(channel, "title"))),
    items: kids(channel, "item").map(rssItem),
  };
}

function parseRdf(root: Element): Feed {
  // RSS 1.0: items are siblings of the channel, not children.
  const channel = kid(root, "channel");
  return {
    format: "rdf",
    title: stripHtml(text(kid(channel, "title"))),
    items: kids(root, "item").map(rssItem),
  };
}

function parseAtom(root: Element): Feed {
  return {
    format: "atom",
    title: atomText(kid(root, "title")),
    items: kids(root, "entry").map((e) => {
      const link = atomLink(e);
      return {
        id: text(kid(e, "id")) || link,
        title: atomText(kid(e, "title")),
        link,
        date: parseDate(text(kid(e, "published"))) ?? parseDate(text(kid(e, "updated"))),
        summary: atomText(kid(e, "summary")) || atomText(kid(e, "content")),
      };
    }),
  };
}

// --- JSON Feed -----------------------------------------------------------

const str = (v: unknown): string => (typeof v === "string" ? v : "");

function parseJsonFeed(src: string): Feed {
  let data: unknown;
  try {
    data = JSON.parse(src);
  } catch {
    throw new Error("Not valid JSON");
  }
  const d = data as Record<string, unknown>;
  if (!d || typeof d !== "object" || !str(d.version).startsWith("https://jsonfeed.org/version/") || !Array.isArray(d.items)) {
    throw new Error("Not a JSON Feed");
  }
  return {
    format: "json",
    title: collapse(str(d.title)),
    items: (d.items as unknown[])
      .filter((i): i is Record<string, unknown> => !!i && typeof i === "object")
      .map((i) => {
        const summary =
          collapse(str(i.summary)) || collapse(str(i.content_text)) || stripHtml(str(i.content_html));
        const link = str(i.url) || str(i.external_url);
        return {
          id: str(i.id) || (typeof i.id === "number" ? String(i.id) : "") || link,
          // Title-less posts (microblogs) use the start of their text.
          title: collapse(str(i.title)) || summary.slice(0, 140),
          link,
          date: parseDate(str(i.date_published)) ?? parseDate(str(i.date_modified)),
          summary,
        };
      }),
  };
}

/** Parse a feed of any supported format. Throws when it isn't a feed. */
export function parseFeed(src: string): Feed {
  const s = src.replace(/^\uFEFF/, "").trimStart();
  if (s.startsWith("{")) return parseJsonFeed(s);
  if (!s.startsWith("<")) throw new Error("Not a feed");
  const root = parseXml(s).documentElement;
  let feed: Feed;
  switch (root.localName) {
    case "rss":
      feed = parseRss(root);
      break;
    case "RDF":
      feed = parseRdf(root);
      break;
    case "feed":
      feed = parseAtom(root);
      break;
    default:
      throw new Error("Not a feed");
  }
  feed.items = feed.items
    .filter((i) => i.title || i.summary)
    .map((i) => (i.title ? i : { ...i, title: i.summary.slice(0, 140) }));
  return feed;
}
