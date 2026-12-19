import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/** Run git in a directory and return trimmed stdout. Throws on failure. */
export function git(dir: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

/** Run git and swallow the expected failure (conflicted merge, rebase...). */
export function gitMayFail(dir: string, ...args: string[]): void {
  try {
    git(dir, ...args);
  } catch {
    // Expected: the command left the repository in a stopped state.
  }
}

export function tempDir(prefix = "gitunstuck-"): string {
  return mkdtempSync(path.join(tmpdir(), prefix));
}

/** A repository on branch main with one commit and a local test identity. */
export function makeRepo(): string {
  const dir = tempDir();
  git(dir, "init", "-b", "main");
  git(dir, "config", "user.email", "test@example.com");
  git(dir, "config", "user.name", "Test User");
  git(dir, "config", "commit.gpgsign", "false");
  writeFileSync(path.join(dir, "file.txt"), "one\n");
  git(dir, "add", "-A");
  git(dir, "commit", "-m", "first");
  return dir;
}

export function commit(dir: string, file: string, content: string, message: string): string {
  writeFileSync(path.join(dir, file), content);
  git(dir, "add", "-A");
  git(dir, "commit", "-m", message);
  return git(dir, "rev-parse", "HEAD");
}
