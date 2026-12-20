import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseArgs, UsageError } from "../src/args.ts";

describe("parseArgs", () => {
  it("defaults to the current directory without --fix", () => {
    assert.deepEqual(parseArgs([], "/work"), { path: "/work", fix: false, json: false, help: false });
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
});
