import { describeEntity, describeMessage } from "~/format";
import {
  approveChat,
  chatField,
  clamp,
  json,
  toEntityLike,
  toolOptions,
  type ToolDeps,
  type ToolInfo,
} from "~/tools/shared";

export const messages = (deps: ToolDeps): ToolInfo => ({
  name: "messages",
  description:
    "Messages of one chat in chronological order, the newest `limit` by default. " +
    "Page back with `before` (the oldest id you have), forward with `after`. " +
    "`search` finds text in this chat, `thread` reads the replies or comments under one message. " +
    "Media with `viewable` can be looked at with telegram.media.",
  input: {
    type: "object",
    properties: {
      chat: chatField,
      limit: {
        type: "integer",
        minimum: 1,
        maximum: 100,
        description: "Messages to return (default 30).",
      },
      before: {
        type: "integer",
        description: "Only messages older than this id.",
      },
      after: {
        type: "integer",
        description: "Only messages newer than this id.",
      },
      search: {
        type: "string",
        description: "Only messages containing this text.",
      },
      from: {
        type: "string",
        description: "Only messages sent by this user (username or id).",
      },
      thread: {
        type: "integer",
        description:
          "Id of a message, forum topic or channel post whose replies to read.",
      },
    },
    required: ["chat"],
    additionalProperties: false,
  },
  options: toolOptions,
  execute: async (input, context) => {
    const { chat, limit, before, after, search, from, thread } = input as {
      chat: string;
      limit?: number;
      before?: number;
      after?: number;
      search?: string;
      from?: string;
      thread?: number;
    };
    return deps.connection.withClient(async (client) => {
      const { entity } = await approveChat(deps, client, context, chat);

      const messages = await client.getMessages(entity, {
        limit: clamp(limit, 30, 100),
        ...(before && { offsetId: before }),
        ...(after && { minId: after }),
        ...(search && { search }),
        ...(from && { fromUser: toEntityLike(from) }),
        ...(thread && { replyTo: thread }),
      });

      const rows = [...messages]
        .reverse()
        .map((message) => describeMessage(message));
      return json({
        chat: describeEntity(entity),
        total: messages.total,
        count: rows.length,
        messages: rows,
      });
    });
  },
});
