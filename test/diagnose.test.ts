import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { diagnose } from "../src/diagnose.ts";
import { state } from "../test-support/state.ts";

function ids(overrides: Parameters<typeof state>[0]) {
  return diagnose(state(overrides)).map((finding) => finding.id);
}

describe("diagnose", () => {
  it("finds nothing in a clean repository", () => {
    assert.deepEqual(diagnose(state()), []);
  });

  it("reports a merge in progress with its conflicted files", () => {
    const findings = diagnose(state({ operations: { merge: true, rebase: null, cherryPick: false, revert: false }, conflicts: ["a.txt", "b.txt"] }));
    assert.equal(findings[0].id, "merge-in-progress");
    assert.match(findings[0].title, /2 conflicted files/);
    assert.ok(findings[0].commands.some((command) => command.text === "git merge --abort"));
    assert.ok(findings[0].commands.some((command) => command.text.includes("merge --continue")));
  });

  it("reports a rebase in progress", () => {
    assert.deepEqual(ids({ operations: { merge: false, rebase: "merge", cherryPick: false, revert: false } }), ["rebase-in-progress"]);
    assert.deepEqual(ids({ operations: { merge: false, rebase: "apply", cherryPick: false, revert: false } }), ["rebase-in-progress"]);
  });

  it("reports a cherry-pick in progress", () => {
    assert.deepEqual(ids({ operations: { merge: false, rebase: null, cherryPick: true, revert: false } }), ["cherry-pick-in-progress"]);
  });

  it("reports a revert in progress", () => {
    assert.deepEqual(ids({ operations: { merge: false, rebase: null, cherryPick: false, revert: true } }), ["revert-in-progress"]);
  });

  it("reports index.lock with the path in the command", () => {
    const findings = diagnose(state({ indexLock: true, gitDir: "C:/repo/.git" }));
    assert.equal(findings[0].id, "index-lock");
    assert.match(findings[0].commands[0].text, /C:\/repo\/\.git\/index\.lock/);
  });

  it("reports standalone conflicts but not ones already covered by a merge", () => {
    assert.deepEqual(ids({ conflicts: ["a.txt"] }), ["conflicts"]);
    assert.deepEqual(ids({ conflicts: ["a.txt"], operations: { merge: true, rebase: null, cherryPick: false, revert: false } }), ["merge-in-progress"]);
  });

  it("offers the containing branch for a detached HEAD", () => {
    const findings = diagnose(state({ detached: true, branch: null, containingBranch: "main" }));
    assert.equal(findings[0].id, "detached-head");
    assert.ok(findings[0].commands.some((command) => command.text === "git switch main"));
    assert.ok(findings[0].commands.some((command) => command.text.startsWith("git switch -c gitunstuck-")));
  });

  it("does not offer a branch switch when HEAD is on no branch", () => {
    const findings = diagnose(state({ detached: true, branch: null, containingBranch: null }));
    const texts = findings[0].commands.map((command) => command.text);
    assert.ok(!texts.some((text) => text === "git switch main"));
    assert.ok(texts.some((text) => text.startsWith("git switch -c")));
  });

  it("suggests stashing uncommitted work before moving a detached HEAD", () => {
    const findings = diagnose(state({ detached: true, branch: null, containingBranch: "main", unstaged: ["x.txt"] }));
    assert.ok(findings[0].commands.some((command) => command.text.startsWith("git stash push")));
  });

  it("reports divergent branches with explicit pull choices", () => {
    const findings = diagnose(state({ upstream: "origin/main", ahead: 2, behind: 3 }));
    assert.equal(findings[0].id, "divergent-branches");
    assert.match(findings[0].title, /2 ahead, 3 behind/);
    const texts = findings[0].commands.map((command) => command.text);
    assert.ok(texts.includes("git pull --rebase"));
    assert.ok(texts.includes("git pull --no-rebase"));
  });

  it("does not report divergence when only one side moved", () => {
    assert.deepEqual(ids({ upstream: "origin/main", ahead: 0, behind: 3 }), []);
    assert.deepEqual(ids({ upstream: "origin/main", ahead: 2, behind: 0 }), []);
  });

  it("reports untracked files that a pull would overwrite", () => {
    const findings = diagnose(state({ upstream: "origin/main", untrackedOverwrites: ["clash.txt"] }));
    assert.equal(findings[0].id, "untracked-overwrite");
    assert.match(findings[0].why, /clash\.txt/);
  });

  it("aggregates uninitialized submodules into one finding", () => {
    const findings = diagnose(state({
      submodules: [
        { path: "vendor/a", sha: "111111", status: "uninitialized" },
        { path: "vendor/b", sha: "222222", status: "uninitialized" },
      ],
    }));
    assert.equal(findings.length, 1);
    assert.equal(findings[0].id, "submodule-uninitialized");
    assert.match(findings[0].why, /vendor\/a, vendor\/b/);
    assert.equal(findings[0].commands[0].text, "git submodule update --init --recursive");
  });

  it("reports modified and conflicted submodules separately", () => {
    const findings = diagnose(state({
      submodules: [
        { path: "sub", sha: "111111", status: "modified" },
        { path: "other", sha: "222222", status: "conflict" },
      ],
    }));
    assert.deepEqual(findings.map((finding) => finding.id), ["submodule-modified", "submodule-conflict"]);
  });

  it("ignores healthy submodules", () => {
    assert.deepEqual(ids({ submodules: [{ path: "sub", sha: "111111", status: "ok" }] }), []);
  });

  it("reports an unborn branch", () => {
    assert.deepEqual(ids({ unborn: true, headSha: null }), ["unborn-branch"]);
  });

  it("reports several independent problems in order", () => {
    const found = ids({ indexLock: true, detached: true, branch: null, upstream: "origin/main", ahead: 1, behind: 1 });
    assert.deepEqual(found, ["index-lock", "detached-head", "divergent-branches"]);
  });
});
