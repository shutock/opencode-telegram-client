import { describeEntity } from "~/format";
import {
  approveChat,
  chatField,
  json,
  toolOptions,
  type ToolDeps,
  type ToolInfo,
} from "~/tools/shared";

export const chat = (deps: ToolDeps): ToolInfo => ({
  name: "chat",
  description: "Details of one chat, user, group or channel.",
  input: {
    type: "object",
    properties: { chat: chatField },
    required: ["chat"],
    additionalProperties: false,
  },
  options: toolOptions,
  execute: async (input, context) => {
    const { chat } = input as { chat: string };
    return deps.connection.withClient(async (client) => {
      const { entity } = await approveChat(deps, client, context, chat);
      return json(describeEntity(entity));
    });
  },
});
