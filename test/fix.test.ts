import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyFixes } from "../src/fix.ts";
import type { FixContext } from "../src/fix.ts";
import { diagnose } from "../src/diagnose.ts";
import type { GitResult } from "../src/git.ts";
import { state } from "../test-support/state.ts";

function context(overrides: Partial<FixContext> = {}): FixContext & { removed: string[]; gitCalls: string[][] } {
  const removed: string[] = [];
  const gitCalls: string[][] = [];
  return {
    git: (_root, args): GitResult => {
      gitCalls.push(args);
      return { status: 0, stdout: "", stderr: "" };
    },
    root: "R",
    gitDir: "R/.git",
    removeFile: (file) => removed.push(file),
    listProcessNames: () => [],
    removed,
    gitCalls,
    ...overrides,
  } as FixContext & { removed: string[]; gitCalls: string[][] };
}

describe("applyFixes", () => {
  it("removes a stale index.lock when no git process is running", () => {
    const repo = state({ indexLock: true });
    const ctx = context();
    const outcomes = applyFixes(diagnose(repo), repo, ctx);
    assert.equal(outcomes[0].status, "fixed");
    assert.equal(ctx.removed.length, 1);
    assert.match(ctx.removed[0], /index\.lock$/);
  });

  it("leaves the lock alone while a git process is running", () => {
    const repo = state({ indexLock: true });
    const ctx = context({ listProcessNames: () => ["git.exe", "node.exe"] });
    const outcomes = applyFixes(diagnose(repo), repo, ctx);
    assert.equal(outcomes[0].status, "skipped");
    assert.equal(ctx.removed.length, 0);
  });

  it("reports a failed lock removal instead of throwing", () => {
    const repo = state({ indexLock: true });
    const ctx = context({ removeFile: () => { throw new Error("EPERM"); } });
    const outcomes = applyFixes(diagnose(repo), repo, ctx);
    assert.equal(outcomes[0].status, "failed");
    assert.match(outcomes[0].detail, /EPERM/);
  });

  it("initializes uninitialized submodules", () => {
    const repo = state({ submodules: [{ path: "sub", sha: "111111", status: "uninitialized" }] });
    const ctx = context();
    const outcomes = applyFixes(diagnose(repo), repo, ctx);
    assert.equal(outcomes[0].status, "fixed");
    assert.deepEqual(ctx.gitCalls, [["submodule", "update", "--init", "--recursive"]]);
  });

  it("reports a failed submodule init", () => {
    const repo = state({ submodules: [{ path: "sub", sha: "111111", status: "uninitialized" }] });
    const ctx = context({ git: () => ({ status: 1, stdout: "", stderr: "fatal: could not clone" }) });
    const outcomes = applyFixes(diagnose(repo), repo, ctx);
    assert.equal(outcomes[0].status, "failed");
    assert.match(outcomes[0].detail, /could not clone/);
  });

  it("switches a clean detached HEAD back to its containing branch", () => {
    const repo = state({ detached: true, branch: null, containingBranch: "main" });
    const ctx = context();
    const outcomes = applyFixes(diagnose(repo), repo, ctx);
    assert.equal(outcomes[0].status, "fixed");
    assert.deepEqual(ctx.gitCalls, [["switch", "main"]]);
  });

  it("skips a detached HEAD when the tree is dirty", () => {
    const repo = state({ detached: true, branch: null, containingBranch: "main", unstaged: ["x.txt"] });
    const ctx = context();
    const outcomes = applyFixes(diagnose(repo), repo, ctx);
    assert.equal(outcomes[0].status, "skipped");
    assert.equal(ctx.gitCalls.length, 0);
  });

  it("skips a detached HEAD whose commits are on no branch", () => {
    const repo = state({ detached: true, branch: null, containingBranch: null });
    const outcomes = applyFixes(diagnose(repo), repo, context());
    assert.equal(outcomes[0].status, "skipped");
    assert.match(outcomes[0].detail, /not on any branch/);
  });

  it("never auto-runs aborts or continues", () => {
    const repo = state({ operations: { merge: true, rebase: null, cherryPick: false, revert: false } });
    const outcomes = applyFixes(diagnose(repo), repo, context());
    assert.equal(outcomes[0].status, "skipped");
    assert.match(outcomes[0].detail, /judgement/);
  });
});
