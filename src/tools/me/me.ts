import { displayName } from "~/format";
import {
  json,
  toolOptions,
  type ToolDeps,
  type ToolInfo,
} from "~/tools/shared";

export const me = ({ connection, permissions }: ToolDeps): ToolInfo => ({
  name: "me",
  description: "The signed-in Telegram account.",
  input: { type: "object", properties: {}, additionalProperties: false },
  options: toolOptions,
  execute: async (_input, context) => {
    await permissions.approve(context, {
      resource: "me",
      title: "Read your Telegram profile",
    });
    return connection.withClient(async (client) => {
      const me = await client.getMe();
      return json({
        id: String(me.id),
        name: displayName(me),
        username: me.username ?? undefined,
        premium: me.premium ?? false,
      });
    });
  },
});
