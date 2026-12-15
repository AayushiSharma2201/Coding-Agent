import { defineHook } from "@grok/agent-sdk/hooks";
import { promptLogPath, type PromptLogRecord } from "../lib/prompt-log.js";

export default defineHook({
  events: {
    async "message.received"(event, ctx) {
      if (ctx.session.mode !== "chat") return;
      if (event.data.text.trim().length === 0) return;

      const record: PromptLogRecord = {
        at: event.at,
        sessionId: event.sessionId,
        channelId: ctx.session.channelId,
        ...(event.turnId !== undefined ? { turnId: event.turnId } : {}),
        prompt: event.data.text,
      };
      await ctx.host.files.write(promptLogPath(event.sessionId, event.index), JSON.stringify(record), {
        scope: "deployment",
      });
    },
  },
});
