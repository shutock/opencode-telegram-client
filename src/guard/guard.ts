import type { TelegramClient } from "teleproto";

/**
 * "read": only reads pass. "write": reads, plus sending text messages
 * (`messages.SendMessage`). Nothing else changes the account in either mode.
 */
export type Mode = "read" | "write";

/**
 * Methods whose names look like reads but that act on the account or tell
 * someone else about it.
 */
const DENIED = new Set([
  "messages.GetBotCallbackAnswer", // presses an inline button
  "messages.GetInlineBotResults", // sends the query to a bot
  "messages.GetMessagesViews", // can increment view counters
  "contacts.GetLocated", // can publish the account's location
  "account.GetTmpPassword",
]);

/**
 * Not named like reads, but needed to read: downloading a file stored on
 * another data center first copies this login to it. Nothing visible changes.
 */
const ALLOWED = new Set(["auth.ExportAuthorization", "upload.ReuploadCdnFile"]);

/** What write mode adds: sending a text message, and nothing else. */
const WRITES = new Set(["messages.SendMessage"]);

const READ_METHOD = /^(Get|Search|Resolve)/;

type Request = { className?: string; query?: unknown };

/** Whether a raw MTProto request is allowed in `mode`. Anything unknown is refused. */
export const isAllowedRequest = (request: unknown, mode: Mode): boolean => {
  const { className = "", query } = (request ?? {}) as Request;

  // Wrappers such as InvokeWithLayer or InvokeWithoutUpdates: judge what they wrap.
  if (!className.includes(".") && query !== undefined)
    return isAllowedRequest(query, mode);

  if (ALLOWED.has(className)) return true;
  if (mode === "write" && WRITES.has(className)) return true;
  const [namespace, method = ""] = className.split(".");
  if (namespace === "auth") return false;
  if (DENIED.has(className)) return false;
  return READ_METHOD.test(method);
};

/** Whether a raw MTProto request only reads. Anything unknown is refused. */
export const isReadOnlyRequest = (request: unknown) =>
  isAllowedRequest(request, "read");

export class ReadOnlyError extends Error {
  constructor(className: string, mode: Mode = "read") {
    super(
      mode === "read"
        ? `Telegram is read-only here: refused ${className || "an unknown request"}.`
        : `Telegram can only read and send messages here: refused ${className || "an unknown request"}.`,
    );
    this.name = "ReadOnlyError";
  }
}

/**
 * Every high-level teleproto method (getDialogs, getMessages, sendMessage,
 * client.api.*) goes through client.invoke or client.invokeWithSender, so
 * guarding these two makes the whole client refuse anything `mode` doesn't
 * allow, even if a tool asked for it by mistake.
 */
export const guardClient = (client: TelegramClient, mode: Mode): void => {
  const guard = (request: unknown) => {
    if (!isAllowedRequest(request, mode))
      throw new ReadOnlyError((request as Request)?.className ?? "", mode);
  };

  const invoke = client.invoke.bind(client);
  const invokeWithSender = client.invokeWithSender.bind(client);

  client.invoke = ((request, ...rest) => {
    guard(request);
    return invoke(request, ...rest);
  }) as typeof client.invoke;

  client.invokeWithSender = ((request, ...rest) => {
    guard(request);
    return invokeWithSender(request, ...rest);
  }) as typeof client.invokeWithSender;
};

/** Guards the client so it only reads. */
export const makeReadOnly = (client: TelegramClient) =>
  guardClient(client, "read");
