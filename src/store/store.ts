import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * The login lives outside the plugin folder, so that writing it doesn't reload
 * the plugin, and only the current user can read it: the session string gives
 * full access to the Telegram account.
 */
export const DIR =
  process.env.OPENCODE_TELEGRAM_DIR ??
  join(homedir(), ".local", "share", "opencode-telegram");
export const FILE = join(DIR, "session.json");
export const LOGIN_SCRIPT = join(import.meta.dir, "..", "login.ts");

/** Shown in Telegram → Settings → Devices, where the session can be revoked. */
export const DEVICE_MODEL = "OpenCode (read-only)";

export interface SavedLogin {
  apiId: number;
  apiHash: string;
  session: string;
}

export const loadLogin = async (): Promise<SavedLogin | undefined> => {
  try {
    return JSON.parse(await readFile(FILE, "utf8")) as SavedLogin;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
};

export const saveLogin = async (login: SavedLogin): Promise<void> => {
  await mkdir(DIR, { recursive: true, mode: 0o700 });
  await chmod(DIR, 0o700);
  await writeFile(FILE, JSON.stringify(login, null, 2), { mode: 0o600 });
  await chmod(FILE, 0o600);
};
