import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";
import {
  bodyError,
  handoffKey,
  handoffKindSchema,
  titleError,
} from "../lib/handoff.js";

export default defineTool({
  description:
    "Store this session's product-spec or backend-plan handoff. Replaces the previous handoff of the same kind.",
  inputSchema: z.object({
    kind: handoffKindSchema,
    title: z.string(),
    body: z.string(),
  }),
  effect: "write",
  dryRunResult: ({ kind, title }) => ({
    saved: false,
    kind,
    title,
    dryRun: true,
  }),
  async execute({ kind, title, body }, ctx) {
    const invalid = titleError(title) ?? bodyError(body);
    if (invalid !== undefined) {
      return { saved: false, kind, error: invalid };
    }

    const record = {
      kind,
      title: title.trim(),
      body,
      updatedAt: ctx.now().toISOString(),
    };
    await ctx.host.kv.put(handoffKey(ctx.session.id, kind), record);
    return { saved: true, kind, title: record.title, updatedAt: record.updatedAt };
  },
});
