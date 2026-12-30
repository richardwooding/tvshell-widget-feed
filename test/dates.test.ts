import { describe, expect, it } from "vitest";
import { formatAge, parseDate, parseISO8601, parseRFC822 } from "../src/dates";

const iso = (d: Date | null) => d?.toISOString();

describe("parseRFC822", () => {
  it.each([
    ["Tue, 29 Dec 2026 11:30:00 GMT", "2026-12-29T11:30:00.000Z"],
    ["Tue, 29 Dec 2026 11:30:00 UT", "2026-12-29T11:30:00.000Z"],
    ["Tue, 29 Dec 2026 11:30:00 Z", "2026-12-29T11:30:00.000Z"],
    ["Tue, 29 Dec 2026 08:15:00 -0500", "2026-12-29T13:15:00.000Z"],
    ["Tue, 29 Dec 2026 21:05:00 +0900", "2026-12-29T12:05:00.000Z"],
    ["Tue, 29 Dec 2026 17:00:00 +0530", "2026-12-29T11:30:00.000Z"],
    ["Tue, 29 Dec 2026 17:00:00 +05:30", "2026-12-29T11:30:00.000Z"],
    ["Mon, 28 Dec 2026 19:00:00 PST", "2026-12-29T03:00:00.000Z"],
    ["Mon, 06 Jul 2026 19:00:00 PDT", "2026-07-07T02:00:00.000Z"],
    ["Mon, 28 Dec 2026 07:00:00 EST", "2026-12-28T12:00:00.000Z"],
    ["Mon, 06 Jul 2026 08:00:00 EDT", "2026-07-06T12:00:00.000Z"],
    ["Mon, 28 Dec 2026 06:00:00 CST", "2026-12-28T12:00:00.000Z"],
    ["Mon, 28 Dec 2026 05:00:00 MST", "2026-12-28T12:00:00.000Z"],
    ["Mon, 06 Jul 2026 13:00:00 BST", "2026-07-06T12:00:00.000Z"],
    ["Mon, 06 Jul 2026 14:00:00 CEST", "2026-07-06T12:00:00.000Z"],
    ["Mon, 28 Dec 2026 23:00:00 AEDT", "2026-12-28T12:00:00.000Z"],
    ["28 Dec 2026 12:00 +0000", "2026-12-28T12:00:00.000Z"],
    ["Mon, 28 Dec 26 12:00:00 GMT", "2026-12-28T12:00:00.000Z"],
    ["Monday, 28 December 2026 12:00:00 GMT", "2026-12-28T12:00:00.000Z"],
    ["Mon, 8 Dec 2026 12:00:00", "2026-12-08T12:00:00.000Z"],
  ])("%s", (input, want) => {
    expect(iso(parseRFC822(input))).toBe(want);
  });

  it("rejects nonsense", () => {
    expect(parseRFC822("yesterday")).toBeNull();
    expect(parseRFC822("Mon, 28 Foo 2026 12:00:00 GMT")).toBeNull();
    expect(parseRFC822("Mon, 28 Dec 2026 12:00:00 XYZT")).toBeNull();
  });
});

describe("parseISO8601", () => {
  it.each([
    ["2026-12-29T10:00:00Z", "2026-12-29T10:00:00.000Z"],
    ["2026-12-29T09:45:00+02:00", "2026-12-29T07:45:00.000Z"],
    ["2026-12-27T16:20:30.500-05:00", "2026-12-27T21:20:30.500Z"],
    ["2026-12-29T10:00:00.123456Z", "2026-12-29T10:00:00.123Z"],
    ["2026-12-29T10:00Z", "2026-12-29T10:00:00.000Z"],
    ["2026-12-29T10:00:00+0530", "2026-12-29T04:30:00.000Z"],
    ["2026-12-29 10:00:00", "2026-12-29T10:00:00.000Z"],
    ["2026-12-29", "2026-12-29T00:00:00.000Z"],
  ])("%s", (input, want) => {
    expect(iso(parseISO8601(input))).toBe(want);
  });
});

describe("parseDate", () => {
  it("tries both formats and returns null for empty input", () => {
    expect(iso(parseDate(" 2026-12-29T10:00:00Z "))).toBe("2026-12-29T10:00:00.000Z");
    expect(iso(parseDate("Tue, 29 Dec 2026 10:00:00 GMT"))).toBe("2026-12-29T10:00:00.000Z");
    expect(parseDate("")).toBeNull();
    expect(parseDate(undefined)).toBeNull();
    expect(parseDate("not a date")).toBeNull();
  });
});

describe("formatAge", () => {
  const now = new Date("2026-12-29T12:00:00Z");
  const ago = (ms: number) => new Date(now.getTime() - ms);
  it("is compact", () => {
    expect(formatAge(ago(20_000), now)).toBe("now");
    expect(formatAge(ago(-60_000), now)).toBe("now"); // clock skew
    expect(formatAge(ago(5 * 60_000), now)).toBe("5 min");
    expect(formatAge(ago(2 * 3600_000 + 59 * 60_000), now)).toBe("2 h");
    expect(formatAge(ago(3 * 86400_000), now)).toBe("3 d");
    expect(formatAge(new Date("2026-11-12T12:00:00Z"), now)).toBe("12 Nov");
    expect(formatAge(new Date("2025-11-12T12:00:00Z"), now)).toBe("12 Nov 2025");
    expect(formatAge(null, now)).toBe("");
  });
});
