import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { inspectRepo, NotARepoError } from "../src/inspect.ts";
import { runGit } from "../src/git.ts";
import { commit, git, gitMayFail, makeRepo, tempDir } from "../test-support/repos.ts";

const deps = { git: runGit };

describe("inspectRepo", () => {
  it("reads a clean repository", () => {
    const repo = makeRepo();
    const state = inspectRepo(repo, deps);
    assert.equal(state.branch, "main");
    assert.equal(state.detached, false);
    assert.equal(state.unborn, false);
    assert.deepEqual(state.operations, { merge: false, rebase: null, cherryPick: false, revert: false });
    assert.equal(state.indexLock, false);
    assert.deepEqual(state.conflicts, []);
    assert.equal(state.upstream, null);
  });

  it("rejects a directory that is not a repository", () => {
    assert.throws(() => inspectRepo(tempDir("not-a-repo-"), deps), NotARepoError);
  });

  it("detects a detached HEAD and the branch that contains it", () => {
    const repo = makeRepo();
    git(repo, "checkout", "--detach");
    const state = inspectRepo(repo, deps);
    assert.equal(state.detached, true);
    assert.equal(state.branch, null);
    assert.ok(state.headSha);
    assert.equal(state.containingBranch, "main");
  });

  it("detects a merge stopped on a conflict", () => {
    const repo = makeRepo();
    commit(repo, "file.txt", "main side\n", "main change");
    git(repo, "checkout", "-b", "side", "HEAD~1");
    commit(repo, "file.txt", "side change\n", "side change");
    gitMayFail(repo, "merge", "main");
    const state = inspectRepo(repo, deps);
    assert.equal(state.operations.merge, true);
    assert.deepEqual(state.conflicts, ["file.txt"]);
  });

  it("detects a rebase in progress", () => {
    const repo = makeRepo();
    commit(repo, "file.txt", "main side\n", "main change");
    git(repo, "checkout", "-b", "side", "HEAD~1");
    commit(repo, "file.txt", "side change\n", "side change");
    gitMayFail(repo, "rebase", "main");
    const state = inspectRepo(repo, deps);
    assert.notEqual(state.operations.rebase, null);
    assert.ok(state.conflicts.includes("file.txt"));
  });

  it("detects a cherry-pick in progress", () => {
    const repo = makeRepo();
    git(repo, "checkout", "-b", "side");
    commit(repo, "file.txt", "side change\n", "side change");
    git(repo, "checkout", "main");
    commit(repo, "file.txt", "main change\n", "main change");
    gitMayFail(repo, "cherry-pick", "side");
    const state = inspectRepo(repo, deps);
    assert.equal(state.operations.cherryPick, true);
    assert.ok(state.conflicts.includes("file.txt"));
  });

  it("detects index.lock", () => {
    const repo = makeRepo();
    writeFileSync(path.join(repo, ".git", "index.lock"), "");
    assert.equal(inspectRepo(repo, deps).indexLock, true);
    assert.ok(existsSync(path.join(repo, ".git", "index.lock")));
  });

  it("detects diverged branches against the upstream", () => {
    const origin = makeRepo();
    const clone = tempDir("gitunstuck-clone-");
    git(clone, "clone", origin, ".");
    git(clone, "config", "user.email", "test@example.com");
    git(clone, "config", "user.name", "Test User");
    commit(origin, "origin.txt", "upstream\n", "upstream commit");
    git(clone, "fetch", "origin");
    commit(clone, "local.txt", "local\n", "local commit");
    const state = inspectRepo(clone, deps);
    assert.equal(state.upstream, "origin/main");
    assert.equal(state.ahead, 1);
    assert.equal(state.behind, 1);
  });

  it("detects untracked files that upstream would overwrite", () => {
    const origin = makeRepo();
    const clone = tempDir("gitunstuck-clone-");
    git(clone, "clone", origin, ".");
    writeFileSync(path.join(clone, "clash.txt"), "local\n");
    commit(origin, "clash.txt", "upstream\n", "add clash");
    git(clone, "fetch", "origin");
    const state = inspectRepo(clone, deps);
    assert.deepEqual(state.untrackedOverwrites, ["clash.txt"]);
  });

  it("detects uninitialized submodules", () => {
    const sub = makeRepo();
    const parent = makeRepo();
    git(parent, "-c", "protocol.file.allow=always", "submodule", "add", sub, "sub");
    git(parent, "commit", "-m", "add submodule");
    git(parent, "submodule", "deinit", "-f", "sub");
    const state = inspectRepo(parent, deps);
    assert.equal(state.submodules.length, 1);
    assert.equal(state.submodules[0].path, "sub");
    assert.equal(state.submodules[0].status, "uninitialized");
  });

  it("collects staged and unstaged changes separately", () => {
    const repo = makeRepo();
    writeFileSync(path.join(repo, "file.txt"), "changed\n");
    writeFileSync(path.join(repo, "staged.txt"), "staged\n");
    git(repo, "add", "staged.txt");
    const state = inspectRepo(repo, deps);
    assert.deepEqual(state.staged, ["staged.txt"]);
    assert.deepEqual(state.unstaged, ["file.txt"]);
    assert.deepEqual(state.untracked, []);
  });
});
