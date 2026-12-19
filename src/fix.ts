import path from "node:path";
import type { GitRunner } from "./git.ts";
import type { RepoState } from "./inspect.ts";
import type { Finding } from "./diagnose.ts";

export interface FixOutcome {
  id: string;
  status: "fixed" | "skipped" | "failed";
  detail: string;
}

export interface FixContext {
  git: GitRunner;
  root: string;
  gitDir: string;
  removeFile: (file: string) => void;
  listProcessNames: () => string[];
}

function isGitProcess(name: string): boolean {
  const base = name.trim().split(/[\\/]/).pop() ?? "";
  return /^git(\.exe)?$/i.test(base);
}

/**
 * Runs only the fixes that cannot lose work. Every other finding is printed
 * for the user to decide.
 */
export function applyFixes(findings: Finding[], state: RepoState, ctx: FixContext): FixOutcome[] {
  const outcomes: FixOutcome[] = [];

  for (const finding of findings) {
    if (finding.id === "index-lock") {
      const running = ctx.listProcessNames().filter(isGitProcess);
      if (running.length > 0) {
        outcomes.push({ id: finding.id, status: "skipped", detail: `a git process is running (${running.slice(0, 3).join(", ")}); not touching the lock` });
      } else {
        const lock = path.join(ctx.gitDir, "index.lock");
        try {
          ctx.removeFile(lock);
          outcomes.push({ id: finding.id, status: "fixed", detail: `removed ${lock}` });
        } catch (error) {
          outcomes.push({ id: finding.id, status: "failed", detail: `could not remove ${lock}: ${(error as Error).message}` });
        }
      }
    } else if (finding.id === "submodule-uninitialized") {
      const result = ctx.git(ctx.root, ["submodule", "update", "--init", "--recursive"]);
      if (result.status === 0) {
        outcomes.push({ id: finding.id, status: "fixed", detail: "ran git submodule update --init --recursive" });
      } else {
        outcomes.push({ id: finding.id, status: "failed", detail: result.stderr.trim() || "git submodule update failed" });
      }
    } else if (finding.id === "detached-head") {
      const clean = state.staged.length === 0 && state.unstaged.length === 0 && state.untracked.length === 0;
      if (!clean) {
        outcomes.push({ id: finding.id, status: "skipped", detail: "the working tree is not clean; commit or stash first" });
      } else if (!state.containingBranch) {
        outcomes.push({ id: finding.id, status: "skipped", detail: "HEAD has commits that are not on any branch; create a branch for them first" });
      } else {
        const result = ctx.git(ctx.root, ["switch", state.containingBranch]);
        if (result.status === 0) {
          outcomes.push({ id: finding.id, status: "fixed", detail: `switched back to ${state.containingBranch}` });
        } else {
          outcomes.push({ id: finding.id, status: "failed", detail: result.stderr.trim() || `git switch ${state.containingBranch} failed` });
        }
      }
    } else {
      outcomes.push({ id: finding.id, status: "skipped", detail: "needs your judgement; run one of the printed commands" });
    }
  }

  return outcomes;
}
