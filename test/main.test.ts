import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { main } from "../src/main.ts";
import type { MainDeps } from "../src/main.ts";
import { git, makeRepo, tempDir } from "../test-support/repos.ts";

function harness(overrides: Partial<MainDeps> = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const deps: Partial<MainDeps> = {
    log: (line) => out.push(line),
    error: (line) => err.push(line),
    ...overrides,
  };
  return { deps, out: () => out.join("\n"), err: () => err.join("\n") };
}

describe("main", () => {
  it("exits 0 on a clean repository", () => {
    const repo = makeRepo();
    const h = harness();
    assert.equal(main([repo], h.deps), 0);
    assert.match(h.out(), /No problems found/);
  });

  it("exits 1 and explains a detached HEAD", () => {
    const repo = makeRepo();
    git(repo, "checkout", "--detach");
    const h = harness();
    assert.equal(main([repo], h.deps), 1);
    assert.match(h.out(), /detached HEAD/);
    assert.match(h.out(), /git switch main/);
  });

  it("reports index.lock without removing it when --fix is absent", () => {
    const repo = makeRepo();
    const lock = path.join(repo, ".git", "index.lock");
    writeFileSync(lock, "");
    const h = harness();
    assert.equal(main([repo], h.deps), 1);
    assert.ok(existsSync(lock));
  });

  it("removes a stale index.lock with --fix", () => {
    const repo = makeRepo();
    const lock = path.join(repo, ".git", "index.lock");
    writeFileSync(lock, "");
    const h = harness({ listProcessNames: () => [] });
    assert.equal(main([repo, "--fix"], h.deps), 0);
    assert.equal(existsSync(lock), false);
    assert.match(h.out(), /removed/);
  });

  it("keeps index.lock when a git process is running", () => {
    const repo = makeRepo();
    const lock = path.join(repo, ".git", "index.lock");
    writeFileSync(lock, "");
    const h = harness({ listProcessNames: () => ["git.exe"] });
    assert.equal(main([repo, "--fix"], h.deps), 1);
    assert.ok(existsSync(lock));
    assert.match(h.out(), /skipped/);
  });

  it("returns a clean detached HEAD to its branch with --fix", () => {
    const repo = makeRepo();
    git(repo, "checkout", "--detach");
    const h = harness();
    assert.equal(main([repo, "--fix"], h.deps), 0);
    assert.equal(git(repo, "symbolic-ref", "--short", "HEAD"), "main");
  });

  it("exits 2 outside a repository", () => {
    const h = harness();
    assert.equal(main([tempDir("not-a-repo-")], h.deps), 2);
    assert.match(h.err(), /not a git repository/);
  });

  it("exits 2 on usage errors", () => {
    const h = harness();
    assert.equal(main(["--nope"], h.deps), 2);
    assert.match(h.err(), /unknown option/);
  });

  it("prints help and exits 0", () => {
    const h = harness();
    assert.equal(main(["--help"], h.deps), 0);
    assert.match(h.out(), /Usage:/);
  });
});
