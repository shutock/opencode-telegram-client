#!/usr/bin/env bun
/**
 * Signs in to Telegram once and saves the session for the OpenCode plugin.
 *
 *   bun run login        (from this repository)
 *
 * Get api_id and api_hash at https://my.telegram.org → API development tools.
 * Sign out of the plugin by removing the session under Telegram → Settings →
 * Devices ("OpenCode (read-only)") and deleting the saved file.
 */
import { createInterface } from "node:readline/promises";
import { Logger, TelegramClient } from "teleproto";
import { LogLevel } from "teleproto/extensions/Logger";
import { StringSession } from "teleproto/sessions";
import { DEVICE_MODEL, FILE, loadLogin, saveLogin } from "~/store";

const rl = createInterface({ input: process.stdin, output: process.stdout });
const ask = async (question: string) => (await rl.question(question)).trim();

/** Reads a line without echoing it, for the 2FA password. */
const askHidden = async (question: string): Promise<string> => {
  const { stdin, stdout } = process;
  if (!stdin.isTTY) return ask(question);
  rl.pause();
  stdout.write(question);
  stdin.setRawMode(true);
  stdin.resume();
  let value = "";
  return new Promise((resolve, reject) => {
    const onData = (chunk: Buffer) => {
      for (const char of chunk.toString("utf8")) {
        if (char === "\r" || char === "\n") {
          stdin.setRawMode(false);
          stdin.off("data", onData);
          stdout.write("\n");
          rl.resume();
          return resolve(value);
        }
        if (char === "\u0003") {
          stdin.setRawMode(false);
          return reject(new Error("Cancelled"));
        }
        if (char === "\u007f") value = value.slice(0, -1);
        else value += char;
      }
    };
    stdin.on("data", onData);
  });
};

const existing = await loadLogin();
const apiId = Number(existing?.apiId ?? (await ask("api_id: ")));
const apiHash = existing?.apiHash ?? (await ask("api_hash: "));
if (!Number.isInteger(apiId) || !apiHash)
  throw new Error("api_id must be a number and api_hash can't be empty.");

const client = new TelegramClient(
  new StringSession(existing?.session ?? ""),
  apiId,
  apiHash,
  {
    connectionRetries: 3,
    deviceModel: DEVICE_MODEL,
    catchUp: false,
    baseLogger: new Logger(LogLevel.ERROR),
  },
);

await client.start({
  phoneNumber: () => ask("Phone number (international format): "),
  phoneCode: (_, info) =>
    ask(`Code${info?.type === "app" ? " (sent to your Telegram app)" : ""}: `),
  password: (hint) =>
    askHidden(`2FA password${hint ? ` (hint: ${hint})` : ""}: `),
  emailAddress: () => ask("Login email: "),
  emailVerification: () => ask("Email code: "),
  onError: (error) => {
    console.error(error.message);
  },
});

const me = await client.getMe();
await saveLogin({ apiId, apiHash, session: String(client.session.save()) });
console.log(
  `Signed in as ${me.firstName ?? ""} ${me.lastName ?? ""}`.trim() +
    (me.username ? ` (@${me.username})` : ""),
);
console.log(`Saved to ${FILE} (readable only by you).`);

rl.close();
await client.destroy();
process.exit(0);
