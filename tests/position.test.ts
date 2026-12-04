import { describe, expect, it } from "vitest";
import { POSITION_FRESH_MS, POSITION_KEEP_MS, positionAge } from "../src/domain/position.ts";

describe("positionAge", () => {
  const t0 = 1_700_000_000_000;

  it("reuses a fix taken a moment ago", () => {
    expect(positionAge(t0, t0)).toBe("fresh");
    expect(positionAge(t0, t0 + POSITION_FRESH_MS)).toBe("fresh");
  });

  it("asks again after a few minutes, but may keep the fix if asking fails", () => {
    expect(positionAge(t0, t0 + POSITION_FRESH_MS + 1)).toBe("keep");
    expect(positionAge(t0, t0 + POSITION_KEEP_MS)).toBe("keep");
  });

  it("forgets a fix from long ago", () => {
    expect(positionAge(t0, t0 + POSITION_KEEP_MS + 1)).toBe("stale");
    expect(positionAge(t0, t0 + 2 * 60 * 60_000)).toBe("stale");
  });

  it("does not trust a fix from the future", () => {
    expect(positionAge(t0 + 1000, t0)).toBe("stale");
  });
});
