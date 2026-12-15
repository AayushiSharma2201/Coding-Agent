import { realpath } from "node:fs/promises";
import path from "node:path";

export class WorkspacePathError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WorkspacePathError";
  }
}

export async function resolveWorkspacePath(workspaceDir: string, requested: string): Promise<string> {
  const trimmed = requested.trim();
  if (trimmed.length === 0) throw new WorkspacePathError("path is empty");
  if (path.isAbsolute(trimmed)) throw new WorkspacePathError("path must stay inside the workspace");

  const root = await realpath(workspaceDir);
  const resolved = path.resolve(root, trimmed);
  if (!isInside(root, resolved)) throw new WorkspacePathError("path is outside the workspace");

  const { base, suffix } = await nearestExisting(resolved);
  const realTarget = suffix.length === 0 ? base : path.resolve(base, ...suffix);
  if (!isInside(root, realTarget)) throw new WorkspacePathError("path is outside the workspace");
  return realTarget;
}

function isInside(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return relative.length > 0 && !relative.startsWith("..") && !path.isAbsolute(relative);
}

async function nearestExisting(target: string): Promise<{ base: string; suffix: string[] }> {
  const suffix: string[] = [];
  let cursor = target;
  for (;;) {
    try {
      return { base: await realpath(cursor), suffix };
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== "ENOENT") throw error;
      const parent = path.dirname(cursor);
      if (parent === cursor) throw new WorkspacePathError("path is outside the workspace");
      suffix.unshift(path.basename(cursor));
      cursor = parent;
    }
  }
}
