import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** Raw bytes of a fixture, as an ArrayBuffer (what Response.arrayBuffer gives). */
export function fixtureBytes(name: string): ArrayBuffer {
  const b = readFileSync(resolve(__dirname, "fixtures", name));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
}
