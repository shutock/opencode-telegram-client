import { describeMessage } from "~/format";
import {
  clamp,
  json,
  toolOptions,
  type ToolDeps,
  type ToolInfo,
} from "~/tools/shared";

export const search = ({ connection, permissions }: ToolDeps): ToolInfo => ({
  name: "search",
  description:
    "Search messages across all chats. Results come from chats you haven't approved yet too, " +
    "so this asks for approval once for global search.",
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1 },
      limit: {
        type: "integer",
        minimum: 1,
        maximum: 100,
        description: "Messages to return (default 30).",
      },
    },
    required: ["query"],
    additionalProperties: false,
  },
  options: toolOptions,
  execute: async (input, context) => {
    const { query, limit } = input as { query: string; limit?: number };
    await permissions.approve(context, {
      resource: "search",
      title: `Search all your Telegram chats for “${query}”`,
    });
    return connection.withClient(async (client) => {
      const messages = await client.getMessages(undefined, {
        search: query,
        limit: clamp(limit, 30, 100),
      });
      const rows = messages.map((message) => describeMessage(message, true));
      return json({
        total: messages.total,
        count: rows.length,
        messages: rows,
      });
    });
  },
});
