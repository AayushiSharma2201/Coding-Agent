import { spawn } from "node:child_process";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";
import { SKIP_DIRECTORIES, isSourceFile, planGraphAction, type GraphAction } from "./graph-plan.js";

export const findDescription =
  "Find code by querying the Graphify knowledge graph. Use this instead of a text search. The graph is built or updated first when it is missing or older than the code.";

const inputSchema = z.object({
  question: z.string().describe("What to find. For explain, the symbol name. For path, a short label."),
  mode: z.enum(["query", "explain", "path"]).optional().describe("query is the default. explain is one symbol. path is the link between two symbols."),
  from: z.string().optional().describe("Start symbol for mode path."),
  to: z.string().optional().describe("End symbol for mode path."),
  budget: z.number().int().min(200).max(4000).optional().describe("Token cap for a query. Default 1500."),
});

export type FindResult =
  | {
      ok: true;
      action: GraphAction;
      mode: "query" | "explain" | "path";
      matched: boolean;
      output: string;
    }
  | { ok: false; error: string };

type FindInput = z.infer<typeof inputSchema>;

export default defineTool({
  description: findDescription,
  inputSchema,
  effect: "read",
  async execute(input, ctx): Promise<FindResult> {
    const mode = input.mode ?? "query";
    const question = input.question.trim();
    if (mode !== "path" && question.length === 0) return { ok: false, error: "question is empty" };
    if (mode === "path" && (input.from === undefined || input.to === undefined || input.from.trim() === "" || input.to.trim() === "")) {
      return { ok: false, error: "path requires from and to" };
    }

    const workspace = ctx.workspaceDir;
    const graphPath = path.join(workspace, "graphify-out", "graph.json");
    const graphStat = await stat(graphPath).catch(() => undefined);
    const newestSourceMtimeMs = await newestSourceMtime(workspace);
    const action = planGraphAction({
      graphExists: graphStat !== undefined,
      graphMtimeMs: graphStat?.mtimeMs ?? 0,
      newestSourceMtimeMs,
    });

    if (action === "extract") {
      const built = await runGraphify(workspace, ["extract", ".", "--code-only"]);
      if (!built.ok) return built;
    } else if (action === "update") {
      const updated = await runGraphify(workspace, ["update", "."]);
      if (!updated.ok) return updated;
    }

    const asked = await runGraphify(workspace, queryArgs(input, mode, graphPath));
    if (!asked.ok) return asked;
    const matched = asked.exitCode !== 3 && asked.exitCode !== 4;
    return { ok: true, action, mode, matched, output: asked.output };
  },
});

function queryArgs(input: FindInput, mode: "query" | "explain" | "path", graphPath: string): string[] {
  if (mode === "explain") return ["explain", input.question.trim(), "--graph", graphPath];
  if (mode === "path") return ["path", input.from!.trim(), input.to!.trim(), "--graph", graphPath];
  return ["query", input.question.trim(), "--budget", String(input.budget ?? 1500), "--graph", graphPath];
}

async function newestSourceMtime(root: string): Promise<number> {
  let newest = 0;
  const pending = [root];
  while (pending.length > 0) {
    const directory = pending.pop();
    if (directory === undefined) break;
    const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (SKIP_DIRECTORIES.has(entry.name)) continue;
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        pending.push(full);
        continue;
      }
      if (!entry.isFile() || !isSourceFile(entry.name)) continue;
      const info = await stat(full).catch(() => undefined);
      if (info !== undefined && info.mtimeMs > newest) newest = info.mtimeMs;
    }
  }
  return newest;
}

type CommandResult = { ok: true; exitCode: number; output: string } | { ok: false; error: string };

function runGraphify(cwd: string, args: string[]): Promise<CommandResult> {
  return new Promise((resolve) => {
    const child = spawn("graphify", args, { cwd, shell: false, windowsHide: true });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill();
      resolve({ ok: false, error: "graphify timed out" });
    }, 120_000);
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      const missing = (error as NodeJS.ErrnoException).code === "ENOENT";
      resolve({
        ok: false,
        error: missing
          ? "graphify is not installed. Install it with: uv tool install graphifyy"
          : error.message,
      });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      const exitCode = code ?? 1;
      const output = [stdout, stderr].filter((part) => part.trim().length > 0).join("\n").trim();
      if (exitCode === 0 || exitCode === 3 || exitCode === 4) {
        resolve({ ok: true, exitCode, output });
        return;
      }
      resolve({ ok: false, error: output.length > 0 ? output : `graphify exited ${exitCode}` });
    });
  });
}
