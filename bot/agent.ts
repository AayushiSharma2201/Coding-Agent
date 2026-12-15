import os from "node:os";
import path from "node:path";
import { defineAgent } from "@grok/agent-sdk";

export default defineAgent({
  name: "Coding crew",
  description:
    "Coordinates a product architect and a backend engineer. Design comes first, then server code with parameterized SQL and no ORM.",
  model: {
    id: "grok-4.7",
    params: [
      { id: "reasoning_effort", value: "high" },
      { id: "fast", value: "true" },
    ],
  },
  local: {
    cwd: path.join(os.homedir(), ".cache", "coding-crew"),
  },
});
