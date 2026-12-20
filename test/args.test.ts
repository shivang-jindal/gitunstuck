import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseArgs, UsageError } from "../src/args.ts";

describe("parseArgs", () => {
  it("defaults to the current directory without --fix", () => {
    assert.deepEqual(parseArgs([], "/work"), { path: "/work", fix: false, json: false, help: false, explain: null });
  });

  it("takes --json", () => {
    assert.equal(parseArgs(["--json"], "/work").json, true);
    assert.equal(parseArgs(["", "--json"], "/work").json, true);
  });

  it("takes a path", () => {
    assert.equal(parseArgs(["/repo"], "/work").path, "/repo");
  });

  it("takes --fix", () => {
    assert.equal(parseArgs(["--fix"], "/work").fix, true);
    assert.equal(parseArgs(["/repo", "--fix"], "/work").fix, true);
  });

  it("rejects unknown options", () => {
    assert.throws(() => parseArgs(["--yolo"], "/work"), UsageError);
  });

  it("rejects extra positionals", () => {
    assert.throws(() => parseArgs(["a", "b"], "/work"), /unexpected argument: b/);
  });

  it("lets --help through", () => {
    assert.equal(parseArgs(["--help"], "/work").help, true);
    assert.equal(parseArgs(["-h"], "/work").help, true);
  });

  it("collects the text after explain, including dash tokens", () => {
    assert.deepEqual(parseArgs(["explain", "fatal:", "not", "a", "git", "repository"], "/work").explain, ["fatal:", "not", "a", "git", "repository"]);
    assert.deepEqual(parseArgs(["explain", "error: unknown option '--foo'"], "/work").explain, ["error: unknown option '--foo'"]);
    assert.deepEqual(parseArgs(["explain", "--", "-x"], "/work").explain, ["--", "-x"]);
  });

  it("keeps --json working with explain", () => {
    const options = parseArgs(["explain", "--json", "fatal: index.lock exists"], "/work");
    assert.equal(options.json, true);
    assert.deepEqual(options.explain, ["fatal: index.lock exists"]);
  });

  it("requires text after explain and rejects --fix there", () => {
    assert.throws(() => parseArgs(["explain"], "/work"), /explain needs the error text/);
    assert.throws(() => parseArgs(["explain", "--fix", "fatal: nope"], "/work"), /--fix does not apply to explain/);
  });
});
