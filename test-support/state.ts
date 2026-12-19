import type { RepoState } from "../src/inspect.ts";

export function state(overrides: Partial<RepoState> = {}): RepoState {
  return {
    root: "/repo",
    gitDir: "/repo/.git",
    headSha: "abc1234",
    branch: "main",
    detached: false,
    unborn: false,
    operations: { merge: false, rebase: null, cherryPick: false, revert: false },
    indexLock: false,
    conflicts: [],
    staged: [],
    unstaged: [],
    untracked: [],
    upstream: null,
    ahead: 0,
    behind: 0,
    containingBranch: null,
    submodules: [],
    untrackedOverwrites: [],
    ...overrides,
  };
}
