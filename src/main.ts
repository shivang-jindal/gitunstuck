import { spawnSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import { HELP, parseArgs, UsageError } from "./args.ts";
import { runGit } from "./git.ts";
import type { GitRunner } from "./git.ts";
import { inspectRepo, NotARepoError } from "./inspect.ts";
import type { RepoState } from "./inspect.ts";
import { diagnose } from "./diagnose.ts";
import { explain } from "./explain.ts";
import { applyFixes } from "./fix.ts";
import { formatExplainJson, formatExplanations, formatFindings, formatFixOutcomes, formatJson } from "./format.ts";
import type { FixOutcome } from "./fix.ts";

export interface MainDeps {
  platform: NodeJS.Platform;
  cwd: string;
  git: GitRunner;
  exists: (file: string) => boolean;
  removeFile: (file: string) => void;
  listProcessNames: () => string[];
  log: (line: string) => void;
  error: (line: string) => void;
}

function defaultListProcessNames(): string[] {
  if (process.platform === "win32") {
    const result = spawnSync("tasklist", ["/FO", "CSV", "/NH"], { encoding: "utf8", windowsHide: true });
    if (result.status !== 0) return [];
    return (result.stdout ?? "")
      .split(/\r?\n/)
      .map((line) => /^"([^"]*)"/.exec(line)?.[1] ?? "")
      .filter(Boolean);
  }
  const result = spawnSync("ps", ["-A", "-o", "comm="], { encoding: "utf8" });
  return result.status === 0 ? (result.stdout ?? "").split(/\r?\n/).filter(Boolean) : [];
}

function defaultDeps(): MainDeps {
  return {
    platform: process.platform,
    cwd: process.cwd(),
    git: runGit,
    exists: existsSync,
    removeFile: (file) => rmSync(file),
    listProcessNames: defaultListProcessNames,
    log: (line) => console.log(line),
    error: (line) => console.error(line),
  };
}

export function main(argv: string[], overrides: Partial<MainDeps> = {}): number {
  const deps: MainDeps = { ...defaultDeps(), ...overrides };

  let options;
  try {
    options = parseArgs(argv, deps.cwd);
  } catch (error) {
    if (error instanceof UsageError) {
      deps.error(`gitunstuck: ${error.message}`);
      deps.error("Try 'gitunstuck --help'.");
      return 2;
    }
    throw error;
  }

  if (options.help) {
    deps.log(HELP);
    return 0;
  }

  if (options.explain) {
    const text = options.explain.join(" ");
    const explanations = explain(text);
    deps.log(options.json ? formatExplainJson(text, explanations) : formatExplanations(explanations));
    return explanations.length > 0 ? 0 : 1;
  }

  let state: RepoState;
  try {
    state = inspectRepo(path.resolve(deps.cwd, options.path), deps);
  } catch (error) {
    if (error instanceof NotARepoError) {
      deps.error(`gitunstuck: ${error.message}`);
      return 2;
    }
    throw error;
  }

  const findings = diagnose(state);

  let remaining = findings.length;
  let outcomes: FixOutcome[] = [];
  if (options.fix && findings.length > 0) {
    outcomes = applyFixes(findings, state, { ...deps, root: state.root, gitDir: state.gitDir });
    remaining = findings.filter((finding) => !outcomes.some((outcome) => outcome.id === finding.id && outcome.status === "fixed")).length;
  }

  if (options.json) {
    deps.log(formatJson(state.root, findings, outcomes));
  } else {
    deps.log(formatFindings(state.root, findings));
    if (options.fix && findings.length > 0) deps.log(formatFixOutcomes(outcomes));
  }

  return remaining === 0 ? 0 : 1;
}
