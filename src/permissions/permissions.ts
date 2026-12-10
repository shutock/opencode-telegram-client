import type { Plugin } from "@opencode/plugin";

import type { ToolContext } from "~/tools/shared";

type AssertInput = Parameters<Plugin.Context["permission"]["assert"]>[0];

/** Resources of sends start with this; see requireSendApproval. */
export const SEND = "send: ";

export interface Permissions {
  /**
   * Asks before reading. This needs `{ "action": "telegram", "resource": "*",
   * "effect": "ask" }` in the config's `permissions`: OpenCode allows unknown
   * actions by default. The prompt shows `resource`; "Always allow" saves
   * `save` (default: the resource itself) for the project.
   */
  approve: (
    context: ToolContext,
    request: { resource: string; save?: string; title?: string },
  ) => Promise<void>;
  /** Asks before sending `text` to a chat. Never saved: every send asks. */
  approveSend: (
    context: ToolContext,
    send: { label: string; text: string; title: string },
  ) => Promise<void>;
}

export const createPermissions = (ctx: Plugin.Context): Permissions => {
  const assert = (
    context: ToolContext,
    resource: string,
    save: string[],
    metadata?: Record<string, unknown>,
  ) =>
    ctx.permission.assert({
      sessionID: context.sessionID,
      agent: context.agent,
      source: { type: "tool", messageID: context.messageID, id: context.id },
      action: "telegram",
      resources: [resource],
      save,
      ...(metadata && { metadata }),
    } as AssertInput);

  return {
    approve: (context, { resource, save = resource, title }) =>
      assert(context, resource, [save], title ? { title } : undefined),
    approveSend: (context, { label, text, title }) =>
      assert(context, `${SEND}${label}`, [], { title, chat: label, text }),
  };
};

/**
 * Makes every send ask, whatever the rules say: OpenCode allows actions it has
 * no rule for, and a saved "always allow" (for reading a chat, say) could
 * otherwise match a send. A configured `deny` still wins (it never reaches the
 * hook).
 */
export const requireSendApproval = (ctx: Plugin.Context) =>
  ctx.permission.hook("evaluate", (event) => {
    if (
      event.action === "telegram" &&
      event.resources.some((resource) => resource.startsWith(SEND)) &&
      event.effect === "allow"
    )
      event.effect = "ask";
  });
