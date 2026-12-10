import { describe, expect, test } from "bun:test";

import { sniffImage } from "./media.ts";

describe("sniffImage", () => {
  const bytes = (...values: (number | string)[]) =>
    Buffer.concat(
      values.map((value) =>
        typeof value === "string"
          ? Buffer.from(value, "latin1")
          : Buffer.from([value]),
      ),
    );

  test("recognises the image types a model can see", () => {
    expect(sniffImage(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(sniffImage(bytes(0x89, "PNG", 0x0d, 0x0a, 0x1a, 0x0a, 0x00))).toBe(
      "image/png",
    );
    expect(sniffImage(bytes("GIF89a"))).toBe("image/gif");
    expect(sniffImage(bytes("RIFF", 0, 0, 0, 0, "WEBPVP8 "))).toBe(
      "image/webp",
    );
  });

  test("returns undefined for anything else", () => {
    expect(sniffImage(Buffer.alloc(0))).toBeUndefined();
    expect(sniffImage(bytes("%PDF-1.7"))).toBeUndefined();
    expect(sniffImage(bytes("RIFF", 0, 0, 0, 0, "WAVE"))).toBeUndefined();
  });
});
