# opencode-telegram-client

An [OpenCode](https://opencode.ai) plugin that gives agents access to your
Telegram account: read chats, search messages and look at images, and, if you
turn it on, send messages you approve one by one. It signs in as you (not as a
bot) through [teleproto](https://www.npmjs.com/package/teleproto).

- **Read-only by default.** Every request to Telegram is checked, and anything
  that would change your account is refused.
- **You approve what the model sees.** Each chat asks before it is read.
- **Optional sending.** With [write mode](#write-mode) on, agents can send text
  messages, and you see and approve every one before it goes out.

## Requirements

- [OpenCode](https://opencode.ai) 2
- [Bun](https://bun.com) 1.4.5 or later
- A Telegram `api_id` and `api_hash`: sign in at
  [my.telegram.org](https://my.telegram.org) → **API development tools** and
  create an app (any name works).

## Install

### Ask your agent

Paste this into OpenCode. The agent installs the plugin and sets up the
permission rule; you only run the sign-in yourself, since it needs the code
Telegram sends you.

```text
Install the OpenCode plugin github:shutock/opencode-telegram-client
(https://github.com/shutock/opencode-telegram-client). Read its README first.

1. Run `opencode plugin add github:shutock/opencode-telegram-client`.
2. In my global ~/.config/opencode/opencode.json, add this rule to
   "permissions", keeping every other setting as it is:
   { "action": "telegram", "resource": "*", "effect": "ask" }
3. Ask me whether agents should be able to send Telegram messages as me. Only
   if I say yes, change the plugin's entry to
   { "package": "github:shutock/opencode-telegram-client", "options": { "write": true } }.
4. Don't sign in to Telegram yourself: it needs my phone code and 2FA password.
   Tell me to get an api_id and api_hash at https://my.telegram.org → API
   development tools, then to run this in my own terminal:
   bunx -p github:shutock/opencode-telegram-client opencode-telegram-login
5. When I say I've signed in, call telegram.me to check that it works.
```

### Manual

**1. Sign in to Telegram.** This asks for your `api_id`, `api_hash`, phone
number, the code Telegram sends you and your 2FA password, if you have one:

```sh
bunx -p github:shutock/opencode-telegram-client opencode-telegram-login
```

**2. Add the plugin to OpenCode:**

```sh
opencode plugin add github:shutock/opencode-telegram-client
```

This adds it to your global `~/.config/opencode/opencode.json`. You can also
add it there yourself:

```jsonc
{
  "plugins": ["github:shutock/opencode-telegram-client"],
}
```

**3. Make OpenCode ask before each chat is read.** Add this rule to the same
file. Everything a tool reads goes to the model, and OpenCode allows actions it
has no rule for, so without the rule nothing asks:

```jsonc
{
  "permissions": [{ "action": "telegram", "resource": "*", "effect": "ask" }],
}
```

OpenCode reloads its config when you save it, so the `telegram` tools are
available right away. Try asking an agent: _"What are my unread Telegram
chats?"_

### Updating

`github:shutock/opencode-telegram-client` stays on the version it installed.
Run `opencode plugin update` to get the latest, or add `#main` to the entry to
follow the `main` branch automatically.

### From a clone

```sh
git clone https://github.com/shutock/opencode-telegram-client
cd opencode-telegram-client
bun install
bun run login
```

Then use the clone's absolute path in `plugins` instead of
`github:shutock/opencode-telegram-client`.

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
| `send({ chat, text, replyTo?, thread?, silent?, format? })`            | Sends a text message as you, after you approve it. [Write mode](#write-mode) only   |

A chat is `me` (Saved Messages), a username, a `t.me/…` link or an id from
`dialogs`.

## Permissions

With the rule from [Install](#install), OpenCode asks before:

| Resource (what the prompt shows)          | When                                                            |
| ----------------------------------------- | --------------------------------------------------------------- |
| `Name Surname @username (id: 1234567890)` | a chat is read by `chat`, `messages` or `media`                 |
| `dialogs`                                 | your chat list is read                                          |
| `me`                                      | your profile is read                                            |
| `search`                                  | all chats are searched                                          |
| `send: Name Surname @username (id: …)`    | a message is sent ([write mode](#write-mode)); this always asks |

Groups and channels show their title, and the parts a chat doesn't have are
left out.

**Allow always** on a chat saves `* (id: 1234567890)` for the project, so that
chat isn't asked about again, even after it's renamed. Sends can't be saved.

The same patterns work in your own rules, for example to keep agents out of
one chat entirely (no reading, no sending):

```jsonc
{ "action": "telegram", "resource": "* (id: 1234567890)", "effect": "deny" }
```

## Read-only

- Every request the client makes is checked: only `Get*`, `Search*` and
  `Resolve*` methods pass, minus a few that act on the account (pressing inline
  buttons, inline bot queries, view counters, location). Every other request,
  `auth.*` included, is refused. The exceptions are the two requests that
  downloading a file from another data center needs (`auth.ExportAuthorization`,
  `upload.ReuploadCdnFile`). See [`src/guard/guard.ts`](src/guard/guard.ts).
- Nothing is marked as read and the account isn't set online.

## Write mode

Off by default. To let agents send text messages as you, replace the plugin's
entry with the object form and set the `write` option:

```jsonc
{
  "plugins": [
    {
      "package": "github:shutock/opencode-telegram-client",
      "options": { "write": true },
    },
  ],
}
```

- It adds `telegram.send`, and the client lets exactly one more request through:
  `messages.SendMessage`. Editing, deleting, forwarding, reactions, files and
  marking as read are still refused, and so is everything else.
- Every message asks first, showing the chat and the full text, even without a
  permission rule and even for chats you've allowed to be read. A `deny` rule
  for `send:*` turns sending off again.
- Text is sent as written. `format: "markdown"` or `"html"` applies Telegram
  formatting.

## Your session

The login is saved to `~/.local/share/opencode-telegram/session.json`, readable
only by you. Set `OPENCODE_TELEGRAM_DIR` to keep it elsewhere. **It gives full
access to your account: treat it like a password.**

The plugin connects on first use and disconnects after 10 minutes without a
call. It shows up as "OpenCode (read-only)" in Telegram → Settings → Devices.

To sign out, end that session in Telegram and delete the session file. If the
session is missing or revoked, the tools say so and give the command to sign in
again.

## Development

```sh
bun install
bun run login   # sign in from the clone
```

Formatting, linting, type checking and tests use Bun's built-in tools
(`bun lint` needs Bun 1.4.6 or later):

```sh
bun fmt     # format (bun fmt --check to only check)
bun lint    # lint (bun lint --fix to fix)
bun check   # type check
bun test    # run the tests
bun run ci  # all four, without writing
```

Each module is a folder under `src/` whose `index.ts` re-exports it, imported
through the `~` alias (`import { guardClient } from "~/guard"`):

```
src/
  index.ts        plugin entry: reads options, registers the tools
  login.ts        the sign-in command
  client/         connects on first use, disconnects when idle
  guard/          which Telegram requests are allowed
  permissions/    approval prompts
  format/         how chats and messages are shown to the model
  media/          image detection and previews
  store/          the saved session
  tools/          one folder per tool
```

## License

[MIT](LICENSE) © Shutock
