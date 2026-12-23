import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

// core/ is a deliberate copy of the web demo's shared files. This fails when the two drift apart.
it.each(["schema/check-in.ts", "schema/labels.ts", "dates.ts", "cycles.ts", "demo.ts"])(
  "core/%s is identical to src/lib",
  (file) => {
    const read = (root: string) => readFileSync(new URL(`${root}/${file}`, import.meta.url), "utf8");
    expect(read("../core")).toBe(read("../../src/lib"));
  },
);
