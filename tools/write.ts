import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";
import { WorkspacePathError, resolveWorkspacePath } from "./workspace-path.js";

export const writeDescription =
  "Create or replace a UTF-8 text file in the workspace. Use this to save a PRD or to add a new file. For a change to an existing TypeScript or JavaScript file, use edit_code.";

const MAX_CHARS = 200_000;

const inputSchema = z.object({
  path: z.string().describe("Workspace-relative path to create or replace."),
  content: z.string().describe("Full UTF-8 contents of the file."),
});

export type WriteResult =
  | { written: true; path: string; bytes: number }
  | { written: false; path: string; error: string }
  | { written: false; path: string; dryRun: true };

export default defineTool({
  description: writeDescription,
  inputSchema,
  effect: "write",
  dryRunResult: ({ path: requested }) => ({
    written: false,
    path: requested.trim(),
    dryRun: true,
  }),
  async execute({ path: requested, content }, ctx): Promise<WriteResult> {
    const displayPath = requested.trim();
    if (content.length > MAX_CHARS) {
      return { written: false, path: displayPath, error: `content exceeds ${MAX_CHARS} characters` };
    }

    let absolute: string;
    try {
      absolute = await resolveWorkspacePath(ctx.workspaceDir, requested);
    } catch (error) {
      if (error instanceof WorkspacePathError) return { written: false, path: displayPath, error: error.message };
      throw error;
    }

    await mkdir(path.dirname(absolute), { recursive: true });
    await writeFile(absolute, content, "utf8");
    return { written: true, path: displayPath, bytes: Buffer.byteLength(content, "utf8") };
  },
});
