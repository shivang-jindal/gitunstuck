import { existsSync } from "node:fs";
import path from "node:path";
import type { GitRunner } from "./git.ts";

export class NotARepoError extends Error {
  readonly root: string;

  constructor(root: string) {
    super(`not a git repository: ${root}`);
    this.name = "NotARepoError";
    this.root = root;
  }
}

export type SubmoduleStatus = "ok" | "uninitialized" | "modified" | "conflict";

export interface SubmoduleState {
  path: string;
  sha: string;
  status: SubmoduleStatus;
}

export interface RepoState {
  root: string;
  gitDir: string;
  headSha: string | null;
  branch: string | null;
  detached: boolean;
  unborn: boolean;
  operations: {
    merge: boolean;
    rebase: "merge" | "apply" | null;
    cherryPick: boolean;
    revert: boolean;
  };
  indexLock: boolean;
  conflicts: string[];
  staged: string[];
  unstaged: string[];
  untracked: string[];
  upstream: string | null;
  ahead: number;
  behind: number;
  containingBranch: string | null;
  submodules: SubmoduleState[];
  untrackedOverwrites: string[];
}

export interface InspectDeps {
  git: GitRunner;
  exists?: (file: string) => boolean;
}

function lines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

export function inspectRepo(root: string, deps: InspectDeps): RepoState {
  const git = deps.git;
  const exists = deps.exists ?? existsSync;

  const inside = git(root, ["rev-parse", "--is-inside-work-tree"]);
  if (inside.status !== 0 || inside.stdout.trim() !== "true") throw new NotARepoError(root);

  const topLevel = git(root, ["rev-parse", "--show-toplevel"]);
  const workRoot = topLevel.status === 0 && topLevel.stdout.trim() ? path.resolve(topLevel.stdout.trim()) : path.resolve(root);
  const gitDirResult = git(workRoot, ["rev-parse", "--absolute-git-dir"]);
  const gitDir = gitDirResult.status === 0 && gitDirResult.stdout.trim() ? path.resolve(gitDirResult.stdout.trim()) : path.join(workRoot, ".git");

  const head = git(workRoot, ["rev-parse", "--short", "HEAD"]);
  const headSha = head.status === 0 ? head.stdout.trim() : null;
  const symbolic = git(workRoot, ["symbolic-ref", "--short", "-q", "HEAD"]);
  const branch = symbolic.status === 0 ? symbolic.stdout.trim() : null;

  const operations = {
    merge: exists(path.join(gitDir, "MERGE_HEAD")),
    rebase: (exists(path.join(gitDir, "rebase-merge")) ? "merge" : exists(path.join(gitDir, "rebase-apply")) ? "apply" : null) as RepoState["operations"]["rebase"],
    cherryPick: exists(path.join(gitDir, "CHERRY_PICK_HEAD")),
    revert: exists(path.join(gitDir, "REVERT_HEAD")),
  };

  const conflictResult = git(workRoot, ["diff", "--name-only", "--diff-filter=U"]);
  const conflicts = conflictResult.status === 0 ? lines(conflictResult.stdout) : [];

  const statusResult = git(workRoot, ["status", "--porcelain"]);
  const staged: string[] = [];
  const unstaged: string[] = [];
  if (statusResult.status === 0) {
    for (const line of statusResult.stdout.split(/\r?\n/)) {
      if (line.length < 3) continue;
      const x = line[0];
      const y = line[1];
      if (x === "?" || x === "!") continue;
      const file = line.slice(3).trim();
      if (x !== " ") staged.push(file);
      if (y !== " ") unstaged.push(file);
    }
  }

  const untrackedResult = git(workRoot, ["ls-files", "--others", "--exclude-standard"]);
  const untracked = untrackedResult.status === 0 ? lines(untrackedResult.stdout) : [];

  const upstreamResult = git(workRoot, ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]);
  const upstream = upstreamResult.status === 0 ? upstreamResult.stdout.trim() : null;

  let ahead = 0;
  let behind = 0;
  if (upstream) {
    const counts = git(workRoot, ["rev-list", "--left-right", "--count", "HEAD...@{u}"]);
    if (counts.status === 0) {
      const [a, b] = counts.stdout.trim().split(/\s+/).map(Number);
      ahead = Number.isFinite(a) ? a : 0;
      behind = Number.isFinite(b) ? b : 0;
    }
  }

  const containing = git(workRoot, ["branch", "--contains", "HEAD", "--format=%(refname:short)"]);
  // In detached HEAD, git also lists the pseudo-entry "(HEAD detached at ...)".
  const containingBranch = containing.status === 0 ? lines(containing.stdout).find((line) => !line.startsWith("(")) ?? null : null;

  const submoduleResult = git(workRoot, ["submodule", "status"]);
  const submodules: SubmoduleState[] = [];
  if (submoduleResult.status === 0) {
    for (const line of submoduleResult.stdout.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const marker = line[0];
      const rest = line.slice(1).trim().split(/\s+/);
      const sha = rest[0] ?? "";
      const subPath = rest[1] ?? "";
      if (!subPath) continue;
      const status: SubmoduleStatus = marker === "-" ? "uninitialized" : marker === "+" ? "modified" : marker === "U" ? "conflict" : "ok";
      submodules.push({ path: subPath, sha, status });
    }
  }

  const untrackedOverwrites: string[] = [];
  if (upstream && untracked.length > 0) {
    const tree = git(workRoot, ["ls-tree", "-r", "--name-only", "@{u}"]);
    if (tree.status === 0) {
      const inUpstream = new Set(lines(tree.stdout));
      for (const file of untracked) if (inUpstream.has(file)) untrackedOverwrites.push(file);
    }
  }

  return {
    root: workRoot,
    gitDir,
    headSha,
    branch,
    detached: branch === null && headSha !== null,
    unborn: headSha === null,
    operations,
    indexLock: exists(path.join(gitDir, "index.lock")),
    conflicts,
    staged,
    unstaged,
    untracked,
    upstream,
    ahead,
    behind,
    containingBranch,
    submodules,
    untrackedOverwrites,
  };
}
