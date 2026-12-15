import { defineAgent } from "@grok/agent-sdk";

export default defineAgent({
  description:
    "Backend engineer. Use after a product-spec handoff exists, when the request needs server routes and handlers. Writes backend/ with parameterized SQL and no ORM. Does not redesign the product.",
});
