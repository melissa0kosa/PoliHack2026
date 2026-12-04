import { describe, expect, it } from "vitest";
import { pingHandler } from "../src/ping";

describe("pingHandler", () => {
  it("returns ok with the caller's uid", () => {
    const res = pingHandler("user-1");
    expect(res.ok).toBe(true);
    expect(res.uid).toBe("user-1");
    expect(Number.isNaN(Date.parse(res.time))).toBe(false);
  });

  it("returns a null uid for unauthenticated callers", () => {
    expect(pingHandler(undefined).uid).toBeNull();
  });
});
