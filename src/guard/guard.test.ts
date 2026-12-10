import { describe, expect, test } from "bun:test";
import type { TelegramClient } from "teleproto";

import {
  guardClient,
  isAllowedRequest,
  isReadOnlyRequest,
  makeReadOnly,
  ReadOnlyError,
} from "./guard.ts";

describe("isReadOnlyRequest", () => {
  test.each([
    "messages.GetHistory",
    "messages.GetDialogs",
    "messages.Search",
    "contacts.ResolveUsername",
    "users.GetFullUser",
    "upload.GetFile",
    "auth.ExportAuthorization",
    "upload.ReuploadCdnFile",
  ])("allows %s", (className) => {
    expect(isReadOnlyRequest({ className })).toBe(true);
  });

  test.each([
    "messages.SendMessage",
    "messages.ReadHistory",
    "messages.DeleteMessages",
    "account.UpdateStatus",
    "auth.SignIn",
    "auth.GetPassword",
    "messages.GetBotCallbackAnswer",
    "messages.GetInlineBotResults",
    "messages.GetMessagesViews",
    "contacts.GetLocated",
    "account.GetTmpPassword",
  ])("refuses %s", (className) => {
    expect(isReadOnlyRequest({ className })).toBe(false);
  });

  test("refuses unknown requests", () => {
    expect(isReadOnlyRequest(undefined)).toBe(false);
    expect(isReadOnlyRequest(null)).toBe(false);
    expect(isReadOnlyRequest({})).toBe(false);
    expect(isReadOnlyRequest({ className: "Get" })).toBe(false);
  });

  test("judges what a wrapper wraps", () => {
    const wrap = (className: string) => ({
      className: "InvokeWithLayer",
      query: { className: "InvokeWithoutUpdates", query: { className } },
    });
    expect(isReadOnlyRequest(wrap("messages.GetHistory"))).toBe(true);
    expect(isReadOnlyRequest(wrap("messages.SendMessage"))).toBe(false);
  });
});

describe("makeReadOnly", () => {
  const fakeClient = () => {
    const calls: unknown[] = [];
    const client = {
      invoke: async (request: unknown) => (calls.push(request), "invoked"),
      invokeWithSender: async (request: unknown) => (
        calls.push(request),
        "sent"
      ),
    };
    makeReadOnly(client as unknown as TelegramClient);
    return { client, calls };
  };

  test("passes reads through", async () => {
    const { client, calls } = fakeClient();
    const request = { className: "messages.GetHistory" };
    expect(await client.invoke(request)).toBe("invoked");
    expect(await client.invokeWithSender(request)).toBe("sent");
    expect(calls).toEqual([request, request]);
  });

  test("throws on writes before reaching the client", () => {
    const { client, calls } = fakeClient();
    const request = { className: "messages.SendMessage" };
    expect(() => client.invoke(request)).toThrow(ReadOnlyError);
    expect(() => client.invokeWithSender(request)).toThrow(
      "refused messages.SendMessage",
    );
    expect(calls).toEqual([]);
  });
});

describe("write mode", () => {
  test("allows sending messages, and still every read", () => {
    expect(
      isAllowedRequest({ className: "messages.SendMessage" }, "write"),
    ).toBe(true);
    expect(
      isAllowedRequest({ className: "messages.GetHistory" }, "write"),
    ).toBe(true);
    expect(
      isAllowedRequest(
        {
          className: "InvokeWithLayer",
          query: { className: "messages.SendMessage" },
        },
        "write",
      ),
    ).toBe(true);
  });

  test.each([
    "messages.EditMessage",
    "messages.DeleteMessages",
    "messages.ForwardMessages",
    "messages.SendMedia",
    "messages.ReadHistory",
    "messages.SendReaction",
    "account.UpdateProfile",
    "auth.SignIn",
    "messages.GetBotCallbackAnswer",
  ])("still refuses %s", (className) => {
    expect(isAllowedRequest({ className }, "write")).toBe(false);
  });

  test("read mode refuses sending", () => {
    expect(
      isAllowedRequest({ className: "messages.SendMessage" }, "read"),
    ).toBe(false);
  });

  test("guardClient lets sends through only in write mode", async () => {
    const guarded = (mode: "read" | "write") => {
      const client = {
        invoke: async (_request: unknown) => "ok",
        invokeWithSender: async (_request: unknown) => "ok",
      };
      guardClient(client as unknown as TelegramClient, mode);
      return client;
    };
    const send = { className: "messages.SendMessage" };
    const edit = { className: "messages.EditMessage" };

    expect(await guarded("write").invoke(send)).toBe("ok");
    expect(() => guarded("read").invoke(send)).toThrow(ReadOnlyError);
    expect(() => guarded("write").invokeWithSender(edit)).toThrow(
      "can only read and send messages",
    );
  });
});
