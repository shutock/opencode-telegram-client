import type { TelegramClient } from "teleproto";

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

const READ_METHOD = /^(Get|Search|Resolve)/;

type Request = { className?: string; query?: unknown };

/** Whether a raw MTProto request only reads. Anything unknown is refused. */
export function isReadOnlyRequest(request: unknown): boolean {
  const { className = "", query } = (request ?? {}) as Request;

  // Wrappers such as InvokeWithLayer or InvokeWithoutUpdates: judge what they wrap.
  if (!className.includes(".") && query !== undefined)
    return isReadOnlyRequest(query);

  if (ALLOWED.has(className)) return true;
  const [namespace, method = ""] = className.split(".");
  if (namespace === "auth") return false;
  if (DENIED.has(className)) return false;
  return READ_METHOD.test(method);
}

export class ReadOnlyError extends Error {
  constructor(className: string) {
    super(
      `Telegram is read-only here: refused ${className || "an unknown request"}.`,
    );
    this.name = "ReadOnlyError";
  }
}

/**
 * Every high-level teleproto method (getDialogs, getMessages, client.api.*)
 * goes through client.invoke or client.invokeWithSender, so guarding these two
 * makes the whole client refuse anything that would change the account, even
 * if a tool asked for it by mistake.
 */
export function makeReadOnly(client: TelegramClient): void {
  const guard = (request: unknown) => {
    if (!isReadOnlyRequest(request))
      throw new ReadOnlyError((request as Request)?.className ?? "");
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
}
