import { describe, expect, it } from "vitest";
import type { Stored } from "../src/domain/persist.ts";
import {
  EMPTY_STORED,
  parseStored,
  serializeStored,
  THEME_VERSION,
} from "../src/domain/persist.ts";

const knownIds = new Set(["casa-a", "casa-b"]);

describe("parseStored", () => {
  it("returns an empty store for null and broken JSON", () => {
    expect(parseStored(null, knownIds)).toEqual(EMPTY_STORED);
    expect(parseStored("{not-json", knownIds)).toEqual(EMPTY_STORED);
  });

  it.each(["[]", "{}", "42", '"stored"', "null"])(
    "returns an empty store for the wrong top-level shape: %s",
    (raw) => {
      expect(parseStored(raw, knownIds)).toEqual(EMPTY_STORED);
    },
  );

  it("drops unknown ids and removes duplicates while preserving order", () => {
    const raw = JSON.stringify({
      saved: ["casa-a", "removed-place", "casa-a", "casa-b"],
      visited: ["casa-b", "casa-b", "removed-place"],
      route: ["removed-place", "casa-a", "removed-place"],
      theme: "dark",
      themeV: THEME_VERSION,
    });

    expect(parseStored(raw, knownIds)).toEqual({
      saved: ["casa-a", "casa-b"],
      visited: ["casa-b"],
      route: ["casa-a"],
      theme: "dark",
    });
  });

  it("falls back to the light theme without discarding valid ids", () => {
    const raw = JSON.stringify({
      saved: ["casa-a"],
      visited: [],
      route: ["casa-b"],
      theme: "sepia",
    });

    expect(parseStored(raw, knownIds)).toEqual({
      saved: ["casa-a"],
      visited: [],
      route: ["casa-b"],
      theme: "light",
    });
  });

  it("resets a pre-migration stored dark theme to light once without discarding lists", () => {
    const raw = JSON.stringify({
      saved: ["casa-a"],
      visited: ["casa-b"],
      route: ["casa-a"],
      theme: "dark",
    });

    expect(parseStored(raw, knownIds)).toEqual({
      saved: ["casa-a"],
      visited: ["casa-b"],
      route: ["casa-a"],
      theme: "light",
    });
  });

  it("reads the old automatic theme as light", () => {
    const raw = JSON.stringify({ saved: ["casa-a"], visited: [], route: [], theme: "auto" });

    expect(parseStored(raw, knownIds)).toEqual({
      saved: ["casa-a"],
      visited: [],
      route: [],
      theme: "light",
    });
  });

  it("safely falls back to empty lists for malformed list fields", () => {
    const raw = JSON.stringify({ saved: {}, visited: [42], route: "casa-a", theme: "light" });

    expect(parseStored(raw, knownIds)).toEqual({
      saved: [],
      visited: [],
      route: [],
      theme: "light",
    });
  });
});

describe("serializeStored", () => {
  it("round-trips a valid stored value", () => {
    const stored: Stored = {
      saved: ["casa-a", "casa-b"],
      visited: ["casa-b"],
      route: ["casa-b", "casa-a"],
      theme: "light",
    };

    expect(parseStored(serializeStored(stored), knownIds)).toEqual(stored);
  });
});
