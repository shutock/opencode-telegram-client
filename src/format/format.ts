import { Api, utils } from "teleproto";

import { describeMedia } from "~/media";

const MAX_TEXT = 4000;

export type Entity =
  Api.User | Api.Chat | Api.Channel | Api.ChatForbidden | Api.ChannelForbidden;

export const truncate = (text: string | undefined, max = MAX_TEXT) =>
  text && text.length > max
    ? `${text.slice(0, max)}… [${text.length - max} more characters]`
    : text || undefined;

export const isoDate = (seconds?: number) =>
  seconds ? new Date(seconds * 1000).toISOString() : undefined;

export const entityType = (entity?: Entity) => {
  if (entity instanceof Api.User) return entity.bot ? "bot" : "user";
  if (entity instanceof Api.Chat || entity instanceof Api.ChatForbidden)
    return "group";
  if (entity instanceof Api.Channel)
    return entity.megagroup ? "supergroup" : "channel";
  if (entity instanceof Api.ChannelForbidden)
    return entity.megagroup ? "supergroup" : "channel";
  return "unknown";
};

export const displayName = (entity?: unknown) =>
  entity ? utils.getDisplayName(entity as Entity) || undefined : undefined;

/**
 * How a chat is named in permission prompts: "Name Surname @username (id: 123)".
 * The id always comes last, so `* (id: 123)` matches the chat whatever its
 * name is now.
 */
export const chatLabel = (entity: Entity) => {
  const username =
    "username" in entity && entity.username ? `@${entity.username}` : "";
  const name = [displayName(entity), username].filter(Boolean).join(" ");
  return `${name || "Unknown chat"} (id: ${utils.getPeerId(entity)})`;
};

/** The pattern that matches one chat's label, whatever the chat is called. */
export const chatPattern = (entity: Entity) =>
  `* (id: ${utils.getPeerId(entity)})`;

export const describeEntity = (entity: Entity) => {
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
};

export const describeMessage = (
  message: Api.Message | Api.MessageService,
  withChat = false,
) => {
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
  const media = describeMedia(message);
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
    ...(media && { media }),
  };
};
