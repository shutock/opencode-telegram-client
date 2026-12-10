import {
  displayName,
  type Entity,
  entityType,
  isoDate,
  truncate,
} from "~/format";
import {
  clamp,
  json,
  toolOptions,
  type ToolDeps,
  type ToolInfo,
} from "~/tools/shared";

export const dialogs = ({ connection, permissions }: ToolDeps): ToolInfo => ({
  name: "dialogs",
  description:
    "List chats, newest activity first, with unread counts and a preview of the last message. " +
    "Filter by name with `query`, or to chats with unread messages with `unreadOnly`.",
  input: {
    type: "object",
    properties: {
      limit: {
        type: "integer",
        minimum: 1,
        maximum: 200,
        description: "Chats to return (default 30).",
      },
      query: {
        type: "string",
        description: "Only chats whose name or username contains this text.",
      },
      unreadOnly: {
        type: "boolean",
        description: "Only chats with unread messages.",
      },
      archived: {
        type: "boolean",
        description:
          "true: only archived chats; false: only the main list. Omit for both.",
      },
    },
    additionalProperties: false,
  },
  options: toolOptions,
  execute: async (input, context) => {
    const { limit, query, unreadOnly, archived } = input as {
      limit?: number;
      query?: string;
      unreadOnly?: boolean;
      archived?: boolean;
    };
    await permissions.approve(context, {
      resource: "dialogs",
      title: "List your Telegram chats",
    });
    const max = clamp(limit, 30, 200);
    const filtering = Boolean(query || unreadOnly);

    return connection.withClient(async (client) => {
      const dialogs = await client.getDialogs({
        limit: filtering ? 500 : max,
        archived,
      });
      const needle = query?.toLowerCase();
      const rows = dialogs
        .filter((dialog) => !unreadOnly || dialog.unreadCount > 0)
        .filter((dialog) => {
          if (!needle) return true;
          const entity = dialog.entity as Entity | undefined;
          const username =
            entity && "username" in entity ? (entity.username ?? "") : "";
          return `${dialog.title ?? dialog.name ?? ""} ${username}`
            .toLowerCase()
            .includes(needle);
        })
        .slice(0, max)
        .map((dialog) => {
          const entity = dialog.entity as Entity | undefined;
          const last = dialog.message;
          return {
            id: String(dialog.id),
            name: dialog.title ?? dialog.name,
            type: entityType(entity),
            username:
              entity && "username" in entity
                ? (entity.username ?? undefined)
                : undefined,
            unread: dialog.unreadCount,
            ...(dialog.unreadMentionsCount && {
              mentions: dialog.unreadMentionsCount,
            }),
            ...(dialog.pinned && { pinned: true }),
            ...(dialog.archived && { archived: true }),
            ...(last && {
              last: {
                date: isoDate(last.date),
                from: displayName(last.sender),
                text: truncate(last.message, 200),
              },
            }),
          };
        });
      return json({ count: rows.length, dialogs: rows });
    });
  },
});
