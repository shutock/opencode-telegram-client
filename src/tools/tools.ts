import type { Mode } from "~/guard";
import { chat } from "~/tools/chat";
import { dialogs } from "~/tools/dialogs";
import { me } from "~/tools/me";
import { media } from "~/tools/media";
import { messages } from "~/tools/messages";
import { search } from "~/tools/search";
import { send } from "~/tools/send";
import { NAMESPACE, type ToolDeps, type ToolInfo } from "~/tools/shared";

const READ_TOOLS = [me, dialogs, chat, messages, search, media];
const WRITE_TOOLS = [send];

/** The tools for `mode`: read tools always, `send` only in write mode. */
export const createTools = (mode: Mode, deps: ToolDeps): ToolInfo[] =>
  [...READ_TOOLS, ...(mode === "write" ? WRITE_TOOLS : [])].map((tool) =>
    tool(deps),
  );

export const namespace = (mode: Mode) => ({
  name: NAMESPACE,
  description:
    (mode === "write"
      ? "Read the user's Telegram account and send text messages as them with telegram.send " +
        "(nothing can be edited, deleted, forwarded or marked as read). "
      : "Read the user's Telegram account (read-only: nothing can be sent, edited, deleted or marked as read). ") +
    'Chats are given as a username, a t.me link, "me" (Saved Messages) or a numeric id from telegram.dialogs. ' +
    "Each chat needs the user's approval before it is read" +
    (mode === "write"
      ? ", and the user sees and approves every message before it is sent."
      : "."),
});
