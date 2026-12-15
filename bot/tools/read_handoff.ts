import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";
import { handoffKey, handoffKindSchema, parseHandoff } from "../lib/handoff.js";

export default defineTool({
  description:
    "Read this session's product-spec or backend-plan handoff. Call this before acting on a specialist's earlier work.",
  inputSchema: z.object({
    kind: handoffKindSchema,
  }),
  effect: "read",
  async execute({ kind }, ctx) {
    const stored = parseHandoff(
      await ctx.host.kv.get(handoffKey(ctx.session.id, kind)),
      kind,
    );
    if (stored === undefined) {
      return { found: false, kind };
    }
    return {
      found: true,
      kind: stored.kind,
      title: stored.title,
      body: stored.body,
      updatedAt: stored.updatedAt,
    };
  },
});
