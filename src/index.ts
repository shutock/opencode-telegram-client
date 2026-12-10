import { Plugin } from "@opencode/plugin";
import { Api, Logger, TelegramClient, utils } from "teleproto";
import { LogLevel } from "teleproto/extensions/Logger";
import { StringSession } from "teleproto/sessions";
import { makeReadOnly } from "./read-only";
import { DEVICE_MODEL, LOGIN_SCRIPT, loadLogin } from "./store";

/** Disconnect after this long without a call, so the session isn't kept open. */
const IDLE_MS = 10 * 60 * 1000;
const MAX_TEXT = 4000;

type Entity =
  Api.User | Api.Chat | Api.Channel | Api.ChatForbidden | Api.ChannelForbidden;

// ---------------------------------------------------------------- connection

let connecting: Promise<TelegramClient> | undefined;
let active = 0;
let idleTimer: ReturnType<typeof setTimeout> | undefined;

async function connect(): Promise<TelegramClient> {
  const login = await loadLogin();
  if (!login)
    throw new Error(
      `Telegram isn't signed in. Ask the user to run this in a terminal: bun ${LOGIN_SCRIPT}`,
    );

  const client = new TelegramClient(
    new StringSession(login.session),
    login.apiId,
    login.apiHash,
    {
      connectionRetries: 3,
      catchUp: false,
      deviceModel: DEVICE_MODEL,
      baseLogger: new Logger(LogLevel.ERROR),
    },
  );
  makeReadOnly(client);
  await client.connect();

  if (!(await client.checkAuthorization())) {
    await client.destroy();
    throw new Error(
      `The Telegram session was revoked or expired. Ask the user to sign in again: bun ${LOGIN_SCRIPT}`,
    );
  }
  return client;
}

async function disconnect() {
  const pending = connecting;
  connecting = undefined;
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = undefined;
  const client = await pending?.catch(() => undefined);
  await client?.destroy().catch(() => {});
}

/** Runs `work` with a connected client, connecting on first use. */
async function withClient<T>(
  work: (client: TelegramClient) => Promise<T>,
): Promise<T> {
  if (idleTimer) clearTimeout(idleTimer);
  active++;
  try {
    connecting ??= connect().catch((error) => {
      connecting = undefined;
      throw error;
    });
    return await work(await connecting);
  } finally {
    active--;
    if (active === 0) idleTimer = setTimeout(() => void disconnect(), IDLE_MS);
  }
}

// ---------------------------------------------------------------- formatting

const truncate = (text: string | undefined, max = MAX_TEXT) =>
  text && text.length > max
    ? `${text.slice(0, max)}… [${text.length - max} more characters]`
    : text || undefined;

const isoDate = (seconds?: number) =>
  seconds ? new Date(seconds * 1000).toISOString() : undefined;

function entityType(entity?: Entity) {
  if (entity instanceof Api.User) return entity.bot ? "bot" : "user";
  if (entity instanceof Api.Chat || entity instanceof Api.ChatForbidden)
    return "group";
  if (entity instanceof Api.Channel)
    return entity.megagroup ? "supergroup" : "channel";
  if (entity instanceof Api.ChannelForbidden)
    return entity.megagroup ? "supergroup" : "channel";
  return "unknown";
}

const displayName = (entity?: unknown) =>
  entity ? utils.getDisplayName(entity as Entity) || undefined : undefined;

function describeEntity(entity: Entity) {
  return {
    id: utils.getPeerId(entity),
    type: entityType(entity),
    name: displayName(entity),
    username: "username" in entity ? (entity.username ?? undefined) : undefined,
    ...(entity instanceof Api.Channel && {
      members: entity.participantsCount ?? undefined,
    }),
    ...(entity instanceof Api.Chat && { members: entity.participantsCount }),
  };
}

// ---------------------------------------------------------------- images

/** Larger image files are shown through their thumbnail instead. */
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_IMAGES = 10;
const IMAGE_MIME = /^image\/(jpeg|png|gif|webp)$/;

/**
 * How a message's media can be shown as an image: the file itself (photos,
 * image files, link previews) or the preview Telegram keeps for videos, GIFs,
 * stickers and documents.
 */
function imageSource(
  message: Api.Message,
): { thumb?: number; preview: boolean } | undefined {
  const media = message.media;
  if (
    media instanceof Api.MessageMediaPhoto &&
    media.photo instanceof Api.Photo
  )
    return { preview: false };
  if (
    media instanceof Api.MessageMediaWebPage &&
    media.webpage instanceof Api.WebPage &&
    media.webpage.photo instanceof Api.Photo &&
    !media.webpage.document
  ) {
    return { preview: false };
  }

  const document =
    media instanceof Api.MessageMediaDocument &&
    media.document instanceof Api.Document
      ? media.document
      : undefined;
  if (!document) return undefined;
  if (
    IMAGE_MIME.test(document.mimeType) &&
    Number(document.size) <= MAX_IMAGE_BYTES
  )
    return { preview: false };

  // Same order teleproto picks thumbnails in: path outlines don't count.
  const thumbs = (document.thumbs ?? []).filter(
    (thumb) => !(thumb instanceof Api.PhotoPathSize),
  );
  return thumbs.length
    ? { thumb: thumbs.length - 1, preview: true }
    : undefined;
}

/** The image type from the file's first bytes, or undefined for anything a model can't see. */
function sniffImage(bytes: Buffer): string | undefined {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return "image/jpeg";
  if (
    bytes
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  )
    return "image/png";
  if (bytes.subarray(0, 4).toString("latin1") === "GIF8") return "image/gif";
  if (
    bytes.subarray(0, 4).toString("latin1") === "RIFF" &&
    bytes.subarray(8, 12).toString("latin1") === "WEBP"
  ) {
    return "image/webp";
  }
  return undefined;
}

function describeMedia(message: Api.Message) {
  if (!message.media) return undefined;
  const kind = message.media.className
    .replace(/^MessageMedia/, "")
    .toLowerCase();
  const file = message.file;
  const image = imageSource(message);
  return {
    kind,
    ...(file?.name && { name: file.name }),
    ...(file?.mimeType && { mimeType: file.mimeType }),
    ...(file?.size !== undefined && { size: Number(file.size) }),
    ...(image && { viewable: image.preview ? "preview" : "image" }),
  };
}

function describeMessage(
  message: Api.Message | Api.MessageService,
  withChat = false,
) {
  const base = {
    id: message.id,
    date: isoDate(message.date),
    from:
      displayName(message.sender) ??
      (message.senderId ? String(message.senderId) : undefined),
    ...(message.out && { out: true }),
    ...(withChat && {
      chatId: message.chatId ? String(message.chatId) : undefined,
      chat: displayName(message.chat),
    }),
  };

  if (message instanceof Api.MessageService) {
    return {
      ...base,
      service: message.action.className.replace(/^MessageAction/, ""),
    };
  }

  const forward = message.fwdFrom;
  return {
    ...base,
    text: truncate(message.message),
    ...(message.replyTo instanceof Api.MessageReplyHeader &&
      message.replyTo.replyToMsgId && {
        replyTo: message.replyTo.replyToMsgId,
      }),
    ...(forward && {
      forwardedFrom:
        forward.fromName ??
        displayName(message.forward?.sender) ??
        (forward.fromId ? utils.getPeerId(forward.fromId) : "hidden"),
    }),
    ...(message.editDate && { edited: isoDate(message.editDate) }),
    ...(describeMedia(message) && { media: describeMedia(message) }),
  };
}

/** Accepts "me", a username (with or without @), a t.me link or a numeric peer id. */
function toEntityLike(chat: string): string | number {
  const value = chat.trim();
  if (/^-?\d+$/.test(value)) return Number(value);
  const link = value.match(/^(?:https?:\/\/)?t\.me\/([A-Za-z0-9_]+)/);
  if (link) return link[1]!;
  return value.replace(/^@/, "");
}

const json = (value: unknown) => ({ content: JSON.stringify(value, null, 2) });
const clamp = (value: number | undefined, fallback: number, max: number) =>
  Math.max(1, Math.min(max, Math.floor(value ?? fallback)));

// ---------------------------------------------------------------- plugin

export default Plugin.define({
  id: "telegram",
  async setup(ctx) {
    type ToolContext = {
      sessionID: string;
      agent: string;
      messageID: string;
      id: string;
      signal: AbortSignal;
    };

    /**
     * Reading a chat sends its messages to the model, so each chat asks first.
     * This needs `{ "action": "telegram", "resource": "*", "effect": "ask" }` in
     * the config's `permissions`: OpenCode allows unknown actions by default.
     * "Always allow" saves the chat (`chat:<id>`) for the project.
     */
    const approve = (context: ToolContext, resource: string, title?: string) =>
      ctx.permission.assert({
        sessionID: context.sessionID,
        agent: context.agent,
        source: { type: "tool", messageID: context.messageID, id: context.id },
        action: "telegram",
        resources: [resource],
        save: [resource],
        ...(title && { metadata: { title } }),
      } as Parameters<typeof ctx.permission.assert>[0]);

    async function resolveChat(client: TelegramClient, chat: string) {
      const entity = (await client.getEntity(toEntityLike(chat))) as Entity;
      return {
        entity,
        resource: `chat:${utils.getPeerId(entity)}`,
        name: displayName(entity),
      };
    }

    await ctx.tool.transform((editor) => {
      editor.namespace({
        name: "telegram",
        description:
          "Read the user's Telegram account (read-only: nothing can be sent, edited, deleted or marked as read). " +
          'Chats are given as a username, a t.me link, "me" (Saved Messages) or a numeric id from telegram.dialogs. ' +
          "Each chat needs the user's approval before it is read.",
      });

      editor.add({
        name: "me",
        description: "The signed-in Telegram account.",
        input: { type: "object", properties: {}, additionalProperties: false },
        options: { namespace: "telegram", codemode: true },
        execute: async (_input, context) => {
          await approve(context, "me", "Read your Telegram profile");
          return withClient(async (client) => {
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

      editor.add({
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
              description:
                "Only chats whose name or username contains this text.",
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
        options: { namespace: "telegram", codemode: true },
        execute: async (input, context) => {
          const { limit, query, unreadOnly, archived } = input as {
            limit?: number;
            query?: string;
            unreadOnly?: boolean;
            archived?: boolean;
          };
          await approve(context, "dialogs", "List your Telegram chats");
          const max = clamp(limit, 30, 200);
          const filtering = Boolean(query || unreadOnly);

          return withClient(async (client) => {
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

      editor.add({
        name: "chat",
        description: "Details of one chat, user, group or channel.",
        input: {
          type: "object",
          properties: {
            chat: {
              type: "string",
              description: 'Username, t.me link, "me" or numeric id.',
            },
          },
          required: ["chat"],
          additionalProperties: false,
        },
        options: { namespace: "telegram", codemode: true },
        execute: async (input, context) => {
          const { chat } = input as { chat: string };
          return withClient(async (client) => {
            const { entity, resource, name } = await resolveChat(client, chat);
            await approve(
              context,
              resource,
              `Read Telegram chat “${name ?? chat}”`,
            );
            return json(describeEntity(entity));
          });
        },
      });

      editor.add({
        name: "messages",
        description:
          "Messages of one chat in chronological order, the newest `limit` by default. " +
          "Page back with `before` (the oldest id you have), forward with `after`. " +
          "`search` finds text in this chat, `thread` reads the replies or comments under one message. " +
          "Media with `viewable` can be looked at with telegram.media.",
        input: {
          type: "object",
          properties: {
            chat: {
              type: "string",
              description: 'Username, t.me link, "me" or numeric id.',
            },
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
        options: { namespace: "telegram", codemode: true },
        execute: async (input, context) => {
          const { chat, limit, before, after, search, from, thread } =
            input as {
              chat: string;
              limit?: number;
              before?: number;
              after?: number;
              search?: string;
              from?: string;
              thread?: number;
            };
          return withClient(async (client) => {
            const { entity, resource, name } = await resolveChat(client, chat);
            await approve(
              context,
              resource,
              `Read Telegram chat “${name ?? chat}”`,
            );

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

      editor.add({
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
        options: { namespace: "telegram", codemode: true },
        execute: async (input, context) => {
          const { query, limit } = input as { query: string; limit?: number };
          await approve(
            context,
            "search",
            `Search all your Telegram chats for “${query}”`,
          );
          return withClient(async (client) => {
            const messages = await client.getMessages(undefined, {
              search: query,
              limit: clamp(limit, 30, 100),
            });
            const rows = messages.map((message) =>
              describeMessage(message, true),
            );
            return json({
              total: messages.total,
              count: rows.length,
              messages: rows,
            });
          });
        },
      });

      editor.add({
        name: "media",
        description:
          "Look at the images attached to messages: photos and image files as they are; videos, GIFs, stickers and " +
          "documents through their preview. Give the message ids from telegram.messages (each photo of an album is " +
          `its own message). Up to ${MAX_IMAGES} at once.`,
        input: {
          type: "object",
          properties: {
            chat: {
              type: "string",
              description: 'Username, t.me link, "me" or numeric id.',
            },
            ids: {
              type: "array",
              items: { type: "integer" },
              minItems: 1,
              maxItems: MAX_IMAGES,
              description: "Message ids.",
            },
          },
          required: ["chat", "ids"],
          additionalProperties: false,
        },
        options: { namespace: "telegram", codemode: true },
        execute: async (input, context) => {
          const { chat, ids } = input as { chat: string; ids: number[] };
          const wanted = [...new Set(ids)].slice(0, MAX_IMAGES);

          return withClient(async (client) => {
            const { entity, resource, name } = await resolveChat(client, chat);
            await approve(
              context,
              resource,
              `Read Telegram chat “${name ?? chat}”`,
            );

            const found = await client.getMessages(entity, { ids: wanted });
            const byId = new Map(
              found.filter(Boolean).map((message) => [message.id, message]),
            );
            const notes: string[] = [];
            const files: {
              type: "file";
              uri: string;
              mime: string;
              name: string;
            }[] = [];

            for (const id of wanted) {
              const message = byId.get(id);
              if (!(message instanceof Api.Message)) {
                notes.push(`#${id}: not found`);
                continue;
              }
              const source = imageSource(message);
              if (!source) {
                notes.push(
                  `#${id}: no image (${describeMedia(message)?.kind ?? "text only"})`,
                );
                continue;
              }

              await context.progress({ status: `downloading #${id}` });
              const data = await client.downloadMedia(message, {
                thumb: source.thumb,
                signal: context.signal,
              });
              const bytes = Buffer.isBuffer(data) ? data : undefined;
              const mime = bytes && sniffImage(bytes);
              if (!bytes || !mime) {
                notes.push(`#${id}: couldn't be shown as an image`);
                continue;
              }

              const caption = truncate(message.message, 300);
              notes.push(
                `#${id}: ${source.preview ? `preview of ${describeMedia(message)?.kind}` : "image"}` +
                  ` from ${displayName(message.sender) ?? "unknown"}, ${isoDate(message.date)}` +
                  (caption ? ` — “${caption}”` : ""),
              );
              files.push({
                type: "file",
                uri: `data:${mime};base64,${bytes.toString("base64")}`,
                mime,
                name: `telegram-${utils.getPeerId(entity)}-${id}.${mime.split("/")[1]}`,
              });
            }

            return {
              content: [
                { type: "text" as const, text: notes.join("\n") },
                ...files,
              ],
            };
          });
        },
      });
    });

    return () => void disconnect();
  },
});
