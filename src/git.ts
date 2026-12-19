import { spawnSync } from "node:child_process";

export interface GitResult {
  status: number | null;
  stdout: string;
  stderr: string;
}

/** Runs git against a repository root. Injectable so tests can fake git. */
export type GitRunner = (root: string, args: string[]) => GitResult;

export function runGit(root: string, args: string[]): GitResult {
  const result = spawnSync("git", ["-C", root, ...args], { encoding: "utf8", windowsHide: true, timeout: 30000, maxBuffer: 16 * 1024 * 1024 });
  return { status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}
