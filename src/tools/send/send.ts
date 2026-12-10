import { describeEntity, describeMessage, truncate } from "~/format";
import {
  chatField,
  json,
  resolveChat,
  toolOptions,
  type ToolDeps,
  type ToolInfo,
} from "~/tools/shared";

/** Telegram's limit for one text message. */
export const MAX_SEND = 4096;

/** Only registered in write mode. Every call asks the user, showing the text. */
export const send = ({ connection, permissions }: ToolDeps): ToolInfo => ({
  name: "send",
  description:
    "Send a text message as the user. The user sees the chat and the full text and approves each message " +
    "before it is sent; if they decline, nothing is sent. Text is sent as written unless `format` is set. " +
    `At most ${MAX_SEND} characters.`,
  input: {
    type: "object",
    properties: {
      chat: chatField,
      text: {
        type: "string",
        minLength: 1,
        maxLength: MAX_SEND,
        description: "The message.",
      },
      replyTo: {
        type: "integer",
        description: "Id of a message in this chat to reply to.",
      },
      thread: {
        type: "integer",
        description: "Id of the forum topic to post in.",
      },
      silent: {
        type: "boolean",
        description: "Send without a notification.",
      },
      format: {
        type: "string",
        enum: ["plain", "markdown", "html"],
        description:
          "How to read `text`: plain (default), Telegram markdown (**bold**, __italic__, `code`, [link](url)) or HTML.",
      },
    },
    required: ["chat", "text"],
    additionalProperties: false,
  },
  options: toolOptions,
  execute: async (input, context) => {
    const { chat, text, replyTo, thread, silent, format } = input as {
      chat: string;
      text: string;
      replyTo?: number;
      thread?: number;
      silent?: boolean;
      format?: "plain" | "markdown" | "html";
    };
    if (text.length > MAX_SEND)
      throw new Error(
        `The message is ${text.length} characters; Telegram allows ${MAX_SEND}.`,
      );

    return connection.withClient(async (client) => {
      const { entity, id, name } = await resolveChat(client, chat);
      await permissions.approveSend(context, {
        chatId: id,
        chat: name ?? chat,
        text,
        title: `Send to Telegram chat “${name ?? chat}”: ${truncate(text, 300)}`,
      });

      const sent = await client.sendMessage(entity, {
        message: text,
        parseMode: format && format !== "plain" ? format : false,
        ...(replyTo && { replyTo }),
        ...(thread && { topMsgId: thread }),
        ...(silent && { silent }),
      });
      return json({
        chat: describeEntity(entity),
        sent: describeMessage(sent),
      });
    });
  },
});
