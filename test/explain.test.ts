import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { explain } from "../src/explain.ts";

function ids(text: string): string[] {
  return explain(text).map((explanation) => explanation.id);
}

describe("explain", () => {
  it("returns nothing for empty or unmatched text", () => {
    assert.deepEqual(explain(""), []);
    assert.deepEqual(explain("everything is fine"), []);
  });

  it("recognizes a non-repository error", () => {
    const [match] = explain("fatal: not a git repository (or any of the parent directories): .git");
    assert.equal(match.id, "not-a-repo");
    assert.ok(match.commands.some((command) => command.text === "git init"));
  });

  it("recognizes index.lock and points at the lock file", () => {
    const [match] = explain("fatal: Unable to create 'C:/work/demo/.git/index.lock': File exists.");
    assert.equal(match.id, "index-lock");
    assert.ok(match.commands.some((command) => command.text.includes("index.lock")));
  });

  it("recognizes a merge conflict", () => {
    assert.deepEqual(ids("CONFLICT (content): Merge conflict in src/app.ts\nAutomatic merge failed; fix conflicts and then commit the result."), ["merge-conflict"]);
  });

  it("recognizes a stopped rebase", () => {
    assert.deepEqual(ids("You are currently rebasing branch 'main' on 'origin/main'."), ["rebase-in-progress"]);
  });

  it("recognizes blocked local changes", () => {
    assert.deepEqual(ids("error: Your local changes to the following files would be overwritten by merge:\n  src/app.ts\nPlease commit your changes or stash them before you merge."), ["local-changes"]);
  });

  it("recognizes a rejected push", () => {
    assert.deepEqual(ids("! [rejected]        main -> main (non-fast-forward)\nerror: failed to push some refs to 'https://github.com/x/y.git'"), ["non-fast-forward"]);
  });

  it("recognizes a divergent-branch complaint", () => {
    assert.deepEqual(ids("fatal: Need to specify how to reconcile divergent branches."), ["divergent-branches"]);
  });

  it("recognizes SSH authentication failures", () => {
    assert.deepEqual(ids("git@github.com: Permission denied (publickey).\nfatal: Could not read from remote repository."), ["auth"]);
  });

  it("recognizes unrelated histories", () => {
    assert.deepEqual(ids("fatal: refusing to merge unrelated histories"), ["unrelated-histories"]);
  });

  it("recognizes an unborn branch", () => {
    assert.deepEqual(ids("fatal: your current branch 'main' does not have any commits yet"), ["unborn"]);
  });

  it("recognizes a pathspec typo", () => {
    assert.deepEqual(ids("error: pathspec 'src/old.ts' did not match any file(s) known to git"), ["pathspec"]);
  });

  it("recognizes protected branches and missing upstreams", () => {
    assert.deepEqual(ids("remote: error: GH006: Protected branch update failed"), ["protected-branch"]);
    assert.deepEqual(ids("fatal: The current branch feature has no upstream branch."), ["no-upstream"]);
  });

  it("reports several matches for one pasted log", () => {
    const text = [
      "error: Your local changes to the following files would be overwritten by merge:",
      "  src/app.ts",
      "CONFLICT (content): Merge conflict in src/app.ts",
      "Automatic merge failed; fix conflicts and then commit the result.",
    ].join("\n");
    assert.deepEqual(ids(text), ["merge-conflict", "local-changes"]);
  });

  it("matches case-insensitively across a multi-line paste", () => {
    assert.deepEqual(ids("FATAL: INDEX.LOCK EXISTS"), ["index-lock"]);
  });

  it("carries a why and at least one command for every match", () => {
    for (const explanation of explain("fatal: not a git repository")) {
      assert.ok(explanation.why.length > 0);
      assert.ok(explanation.commands.length > 0);
      for (const command of explanation.commands) {
        assert.ok(command.label.length > 0);
        assert.ok(command.text.length > 0);
      }
    }
  });
});
