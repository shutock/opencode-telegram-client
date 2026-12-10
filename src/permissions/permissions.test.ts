import type { Plugin } from "@opencode/plugin";
import { describe, expect, test } from "bun:test";

import type { ToolContext } from "~/tools/shared";
import { createPermissions, requireSendApproval } from "./permissions.ts";

type Evaluation = { action: string; resources: string[]; effect: string };

/** A plugin context that records permission requests and the evaluate hook. */
const fakeContext = () => {
  const asserted: Record<string, unknown>[] = [];
  let hook: ((event: Evaluation) => void) | undefined;
  const ctx = {
    permission: {
      assert: async (input: Record<string, unknown>) => {
        asserted.push(input);
      },
      hook: async (_name: string, callback: (event: Evaluation) => void) => {
        hook = callback;
        return { dispose: async () => {} };
      },
    },
  } as unknown as Plugin.Context;
  return { ctx, asserted, evaluate: (event: Evaluation) => hook?.(event) };
};

const toolContext = {
  sessionID: "ses_1",
  agent: "build",
  messageID: "msg_1",
  id: "call_1",
} as unknown as ToolContext;

describe("createPermissions", () => {
  test("reads can be saved as always allowed", async () => {
    const { ctx, asserted } = fakeContext();
    await createPermissions(ctx).approve(toolContext, {
      resource: "Alice @alice (id: 42)",
      save: "* (id: 42)",
      title: "Read it",
    });
    expect(asserted[0]).toMatchObject({
      action: "telegram",
      resources: ["Alice @alice (id: 42)"],
      save: ["* (id: 42)"],
      metadata: { title: "Read it" },
    });
  });

  test("without a save pattern, saves the resource itself", async () => {
    const { ctx, asserted } = fakeContext();
    await createPermissions(ctx).approve(toolContext, { resource: "dialogs" });
    expect(asserted[0]).toMatchObject({
      resources: ["dialogs"],
      save: ["dialogs"],
    });
  });

  test("sends show the text and are never saved", async () => {
    const { ctx, asserted } = fakeContext();
    await createPermissions(ctx).approveSend(toolContext, {
      label: "Alice @alice (id: 42)",
      text: "hi",
      title: "Send to Alice: hi",
    });
    expect(asserted[0]).toMatchObject({
      action: "telegram",
      resources: ["send: Alice @alice (id: 42)"],
      save: [],
      metadata: { chat: "Alice @alice (id: 42)", text: "hi" },
    });
  });
});

describe("requireSendApproval", () => {
  const run = async (event: Evaluation) => {
    const { ctx, evaluate } = fakeContext();
    await requireSendApproval(ctx);
    evaluate(event);
    return event.effect;
  };

  test("turns an allowed send into a question", async () => {
    expect(
      await run({
        action: "telegram",
        resources: ["send: Alice (id: 42)"],
        effect: "allow",
      }),
    ).toBe("ask");
  });

  test("leaves reads and other actions alone", async () => {
    expect(
      await run({
        action: "telegram",
        resources: ["chat:42"],
        effect: "allow",
      }),
    ).toBe("allow");
    expect(
      await run({ action: "edit", resources: ["send: x"], effect: "allow" }),
    ).toBe("allow");
  });
});
