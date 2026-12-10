import { Logger, TelegramClient } from "teleproto";
import { LogLevel } from "teleproto/extensions/Logger";
import { StringSession } from "teleproto/sessions";

import { guardClient, type Mode } from "~/guard";
import { DEVICE_MODEL, LOGIN_SCRIPT, loadLogin } from "~/store";

/** Disconnect after this long without a call, so the session isn't kept open. */
const IDLE_MS = 10 * 60 * 1000;

export interface Connection {
  /** Runs `work` with a connected client, connecting on first use. */
  withClient: <T>(work: (client: TelegramClient) => Promise<T>) => Promise<T>;
  disconnect: () => Promise<void>;
}

const connect = async (mode: Mode): Promise<TelegramClient> => {
  const login = await loadLogin();
  if (!login)
    throw new Error(
      `Telegram isn't signed in. Ask the user to run this in a terminal: bun ${LOGIN_SCRIPT}`,
    );

  const client = new TelegramClient(
    new StringSession(login.session),
    login.apiId,
    login.apiHash,
    {
      connectionRetries: 3,
      catchUp: false,
      deviceModel: DEVICE_MODEL,
      baseLogger: new Logger(LogLevel.ERROR),
    },
  );
  guardClient(client, mode);
  await client.connect();

  if (!(await client.checkAuthorization())) {
    await client.destroy();
    throw new Error(
      `The Telegram session was revoked or expired. Ask the user to sign in again: bun ${LOGIN_SCRIPT}`,
    );
  }
  return client;
};

/**
 * One lazily opened Telegram connection, guarded to `mode`, that closes itself
 * after IDLE_MS without a call.
 */
export const createConnection = (mode: Mode): Connection => {
  let connecting: Promise<TelegramClient> | undefined;
  let active = 0;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;

  const disconnect = async () => {
    const pending = connecting;
    connecting = undefined;
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = undefined;
    const client = await pending?.catch(() => undefined);
    await client?.destroy().catch(() => {});
  };

  const withClient = async <T>(
    work: (client: TelegramClient) => Promise<T>,
  ): Promise<T> => {
    if (idleTimer) clearTimeout(idleTimer);
    active++;
    try {
      connecting ??= connect(mode).catch((error) => {
        connecting = undefined;
        throw error;
      });
      return await work(await connecting);
    } finally {
      active--;
      if (active === 0)
        idleTimer = setTimeout(() => void disconnect(), IDLE_MS);
    }
  };

  return { withClient, disconnect };
};
