import type { Plugin } from "@opencode/plugin";
import type { TelegramClient } from "teleproto";

import type { Connection } from "~/client";
import { chatLabel, chatPattern, displayName, type Entity } from "~/format";
import type { Permissions } from "~/permissions";

type ToolEditor = Parameters<
  Parameters<Plugin.Context["tool"]["transform"]>[0]
>[0];
export type ToolInfo = Parameters<ToolEditor["add"]>[0];
export type ToolContext = Parameters<ToolInfo["execute"]>[1];

/** What every tool gets: the connection and the permission prompts. */
export interface ToolDeps {
  connection: Connection;
  permissions: Permissions;
}

export const NAMESPACE = "telegram";
export const toolOptions = { namespace: NAMESPACE, codemode: true } as const;

/** The `chat` input every chat tool takes. */
export const chatField = {
  type: "string",
  description: 'Username, t.me link, "me" or numeric id.',
} as const;

export const json = (value: unknown) => ({
  content: JSON.stringify(value, null, 2),
});

export const clamp = (
  value: number | undefined,
  fallback: number,
  max: number,
) => Math.max(1, Math.min(max, Math.floor(value ?? fallback)));

/** Accepts "me", a username (with or without @), a t.me link or a numeric peer id. */
export const toEntityLike = (chat: string): string | number => {
  const value = chat.trim();
  if (/^-?\d+$/.test(value)) return Number(value);
  const link = value.match(/^(?:https?:\/\/)?t\.me\/([A-Za-z0-9_]+)/);
  if (link) return link[1]!;
  return value.replace(/^@/, "");
};

export const resolveChat = async (client: TelegramClient, chat: string) => {
  const entity = (await client.getEntity(toEntityLike(chat))) as Entity;
  return {
    entity,
    name: displayName(entity),
    /** "Name Surname @username (id: 123)", what permission prompts show. */
    label: chatLabel(entity),
  };
};

/** Resolves the chat, then asks to read it. */
export const approveChat = async (
  { permissions }: ToolDeps,
  client: TelegramClient,
  context: ToolContext,
  chat: string,
) => {
  const resolved = await resolveChat(client, chat);
  await permissions.approve(context, {
    resource: resolved.label,
    save: chatPattern(resolved.entity),
    title: `Read Telegram chat ${resolved.label}`,
  });
  return resolved;
};
