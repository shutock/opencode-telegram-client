# opencode-telegram-client

An [OpenCode](https://opencode.ai) plugin that lets agents read your Telegram
account, and nothing else. It signs in as you (not as a bot) through
[teleproto](https://www.npmjs.com/package/teleproto).

## Tools

All in the `telegram` Code Mode namespace:

| Tool                                                                   | What it does                                                                        |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `me()`                                                                 | The signed-in account                                                               |
| `dialogs({ limit?, query?, unreadOnly?, archived? })`                  | Chats with unread counts and the last message                                       |
| `chat({ chat })`                                                       | Details of a user, group or channel                                                 |
| `messages({ chat, limit?, before?, after?, search?, from?, thread? })` | A chat's history, oldest first, with paging and search                              |
| `search({ query, limit? })`                                            | Search across all chats                                                             |
| `media({ chat, ids })`                                                 | The images attached to messages (previews for videos, GIFs, stickers and documents) |

A chat is `me`, a username, a `t.me/…` link or an id from `dialogs`.

## Read-only

- The tools only read.
- Every request the client makes is checked: only `Get*`, `Search*` and
  `Resolve*` methods pass, minus a few that act on the account (pressing inline
  buttons, inline bot queries, view counters, location). Every other request,
  `auth.*` included, is refused. The exceptions are the two requests that
  downloading a file from another data center needs (`auth.ExportAuthorization`,
  `upload.ReuploadCdnFile`). See `src/read-only.ts`.
- Nothing is marked as read and the account isn't set online.

## Setup

```sh
bun install
bun run login
```

`login` asks for an `api_id` and `api_hash` (from https://my.telegram.org →
API development tools), your phone number, the code and your 2FA password. The
session is saved to `~/.local/share/opencode-telegram/session.json`, readable
only by you (set `OPENCODE_TELEGRAM_DIR` to keep it elsewhere). It gives full
access to the account: treat it like a password.

Then load the plugin in `~/.config/opencode/opencode.json`, and make OpenCode
ask before each chat is read, since everything read goes to the model:

```jsonc
{
  "plugins": ["/absolute/path/to/opencode-telegram-client"],
  "permissions": [{ "action": "telegram", "resource": "*", "effect": "ask" }],
}
```

OpenCode allows actions it has no rule for, so without the rule nothing asks.
"Allow always" saves one chat (`chat:<id>`) for the project; the dialog list,
profile and global search are `dialogs`, `me` and `search`.

The client connects on first use and disconnects after 10 minutes without a
call. To sign out, end "OpenCode (read-only)" in Telegram → Settings → Devices
and delete the session file.

## Development

Formatting, linting, type checking and tests all use Bun's built-in tools
(`bun lint` needs Bun 1.4.6 or later):

```sh
bun fmt     # format (bun fmt --check to only check)
bun lint    # lint (bun lint --fix to fix)
bun check   # type check
bun test    # run the tests
bun run ci  # all four, without writing
```
