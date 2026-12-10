import { describe, expect, test } from "bun:test";

import { isoDate, truncate } from "./format.ts";

describe("truncate", () => {
  test("keeps short text", () => {
    expect(truncate("hello", 10)).toBe("hello");
  });

  test("cuts long text and says how much is left", () => {
    expect(truncate("abcdefghij", 4)).toBe("abcd… [6 more characters]");
  });

  test("turns empty text into undefined", () => {
    expect(truncate("")).toBeUndefined();
    expect(truncate(undefined)).toBeUndefined();
  });
});

describe("isoDate", () => {
  test("converts Telegram's seconds", () => {
    expect(isoDate(1_700_000_000)).toBe("2023-11-14T22:13:20.000Z");
  });

  test("leaves a missing date out", () => {
    expect(isoDate(undefined)).toBeUndefined();
    expect(isoDate(0)).toBeUndefined();
  });
});
