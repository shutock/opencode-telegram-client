import { Plugin } from "@opencode/plugin";

import { createConnection } from "~/client";
import type { Mode } from "~/guard";
import { createPermissions, requireSendApproval } from "~/permissions";
import { createTools, namespace } from "~/tools";

export default Plugin.define({
  id: "telegram",
  setup: async (ctx) => {
    // `{ "write": true }` in the plugin's options allows sending messages.
    const mode: Mode = ctx.options.write === true ? "write" : "read";
    if (mode === "write") await requireSendApproval(ctx);

    const connection = createConnection(mode);
    const tools = createTools(mode, {
      connection,
      permissions: createPermissions(ctx),
    });

    await ctx.tool.transform((editor) => {
      editor.namespace(namespace(mode));
      for (const tool of tools) editor.add(tool);
    });

    return () => void connection.disconnect();
  },
});
