import { defineEval, includes } from "@grok/agent-sdk/evals";

export default defineEval({
  tags: ["smoke"],
  description: "A product request is designed, then implemented as a backend.",
  async test(t) {
    await t.send(
      "Design a notes product for one person and the backend to create a note. A note has a title and a body.",
    );
    t.succeeded();
    t.calledSubagent("product-architect");
    t.calledSubagent("backend");
    t.calledTool("save_handoff");
    t.check(t.reply, includes(/product/i));
    t.check(t.reply, includes(/backend/i));
  },
});
