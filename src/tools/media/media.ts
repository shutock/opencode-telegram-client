import { Api, utils } from "teleproto";

import { displayName, isoDate, truncate } from "~/format";
import { describeMedia, imageSource, MAX_IMAGES, sniffImage } from "~/media";
import {
  approveChat,
  chatField,
  toolOptions,
  type ToolDeps,
  type ToolInfo,
} from "~/tools/shared";

export const media = (deps: ToolDeps): ToolInfo => ({
  name: "media",
  description:
    "Look at the images attached to messages: photos and image files as they are; videos, GIFs, stickers and " +
    "documents through their preview. Give the message ids from telegram.messages (each photo of an album is " +
    `its own message). Up to ${MAX_IMAGES} at once.`,
  input: {
    type: "object",
    properties: {
      chat: chatField,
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
  options: toolOptions,
  execute: async (input, context) => {
    const { chat, ids } = input as { chat: string; ids: number[] };
    const wanted = [...new Set(ids)].slice(0, MAX_IMAGES);

    return deps.connection.withClient(async (client) => {
      const { entity } = await approveChat(deps, client, context, chat);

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
        content: [{ type: "text" as const, text: notes.join("\n") }, ...files],
      };
    });
  },
});
