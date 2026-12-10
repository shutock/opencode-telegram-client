import { describe, expect, test } from "bun:test";

import bigInt from "big-integer";
import { Api } from "teleproto";

import { chatLabel, chatPattern, isoDate, truncate } from "./format.ts";

describe("truncate", () => {
  test("keeps short text", () => {
    expect(truncate("hello", 10)).toBe("hello");
  });

  test("cuts long text and says how much is left", () => {
    expect(truncate("abcdefghij", 4)).toBe("abcd… [6 more characters]");
  });

  test("turns empty text into undefined", () => {
    expect(truncate("")).toBeUndefined();
    expect(truncate(undefined)).toBeUndefined();
  });
});

describe("isoDate", () => {
  test("converts Telegram's seconds", () => {
    expect(isoDate(1_700_000_000)).toBe("2023-11-14T22:13:20.000Z");
  });

  test("leaves a missing date out", () => {
    expect(isoDate(undefined)).toBeUndefined();
    expect(isoDate(0)).toBeUndefined();
  });
});

describe("chatLabel", () => {
  const user = (fields: Partial<Api.User>) =>
    new Api.User({ id: bigInt(1234567890), ...fields } as Api.User);

  test("name, username and id", () => {
    expect(
      chatLabel(
        user({ firstName: "Name", lastName: "Surname", username: "user" }),
      ),
    ).toBe("Name Surname @user (id: 1234567890)");
  });

  test("leaves out what the chat doesn't have", () => {
    expect(chatLabel(user({ firstName: "Name" }))).toBe(
      "Name (id: 1234567890)",
    );
    expect(chatLabel(user({ username: "user" }))).toBe(
      "@user (id: 1234567890)",
    );
    expect(chatLabel(user({}))).toBe("Unknown chat (id: 1234567890)");
  });

  test("groups and channels use their peer id", () => {
    const channel = new Api.Channel({
      id: bigInt(987),
      title: "News",
      username: "news",
    } as Api.Channel);
    expect(chatLabel(channel)).toBe("News @news (id: -100987)");
    const group = new Api.Chat({ id: bigInt(55), title: "Family" } as Api.Chat);
    expect(chatLabel(group)).toBe("Family (id: -55)");
  });

  test("the pattern matches the label, whatever the name", () => {
    const pattern = chatPattern(user({ firstName: "Old name" }));
    expect(pattern).toBe("* (id: 1234567890)");
    const matches = (label: string) =>
      new RegExp(
        `^${pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace("*", ".*")}$`,
      ).test(label);
    expect(matches(chatLabel(user({ firstName: "New name" })))).toBe(true);
    expect(matches("Someone (id: 1234567890) (id: 42)")).toBe(false);
  });
});
