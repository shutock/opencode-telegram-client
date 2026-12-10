import { describe, expect, test } from "bun:test";

import type { ToolDeps } from "~/tools/shared";
import { createTools, namespace } from "./tools.ts";

// The tools only touch these when they run, which these tests don't do.
const deps = {} as ToolDeps;
const names = (mode: "read" | "write") =>
  createTools(mode, deps).map((tool) => tool.name);

describe("createTools", () => {
  test("read mode has no way to send", () => {
    expect(names("read")).toEqual([
      "me",
      "dialogs",
      "chat",
      "messages",
      "search",
      "media",
    ]);
  });

  test("write mode adds send", () => {
    expect(names("write")).toEqual([...names("read"), "send"]);
  });

  test("every tool is in the telegram Code Mode namespace", () => {
    for (const tool of createTools("write", deps))
      expect(tool.options).toMatchObject({
        namespace: "telegram",
        codemode: true,
      });
  });
});

describe("namespace", () => {
  test("describes what each mode can do", () => {
    expect(namespace("read").description).toContain("read-only");
    expect(namespace("write").description).toContain("telegram.send");
  });
});
