import { describe, expect, test } from "bun:test";

import { clamp, toEntityLike } from "./shared.ts";

describe("toEntityLike", () => {
  test.each([
    ["me", "me"],
    ["durov", "durov"],
    ["@durov", "durov"],
    ["  @durov ", "durov"],
    ["t.me/durov", "durov"],
    ["https://t.me/durov", "durov"],
    ["https://t.me/durov/123", "durov"],
  ])("%p → %p", (input, expected) => {
    expect(toEntityLike(input)).toBe(expected);
  });

  test("numeric ids become numbers, negative ones too", () => {
    expect(toEntityLike("12345")).toBe(12345);
    expect(toEntityLike("-1001234567890")).toBe(-1001234567890);
  });
});

describe("clamp", () => {
  test("uses the fallback when no value is given", () => {
    expect(clamp(undefined, 30, 100)).toBe(30);
  });

  test("keeps values between 1 and max, rounded down", () => {
    expect(clamp(0, 30, 100)).toBe(1);
    expect(clamp(500, 30, 100)).toBe(100);
    expect(clamp(12.9, 30, 100)).toBe(12);
  });
});
