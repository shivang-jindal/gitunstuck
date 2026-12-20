export interface Options {
  path: string;
  fix: boolean;
  json: boolean;
  help: boolean;
}

export class UsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UsageError";
  }
}

export const HELP = `gitunstuck - explain why git refuses, and the exact way out

Usage:
  gitunstuck [path] [--fix] [--json]

Arguments:
  [path]      Repository (or any directory inside it). Defaults to the current
              directory.

Options:
  --fix       After printing the findings, run only the fixes that cannot lose
              work: removing a stale index.lock when no git process is running,
              initializing submodules, and returning from a clean detached HEAD
              to the branch that already contains it.
  --json      Print one machine-readable report instead of the text output.
  --help, -h  Show this help

What it looks at: detached HEAD, merge / rebase / cherry-pick / revert in
progress, index.lock, unresolved conflicts, branches that diverged from their
upstream, untracked files that a pull would overwrite, and submodule state.

Exit codes: 0 nothing left to fix, 1 problems found, 2 usage error or not a git
repository.`;

export function parseArgs(argv: string[], cwd: string): Options {
  const options: Options = { path: cwd, fix: false, json: false, help: false };
  const positional: string[] = [];

  for (const arg of argv) {
    if (arg === "--fix") options.fix = true;
    else if (arg === "--json") options.json = true;
    else if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg.startsWith("-")) throw new UsageError(`unknown option: ${arg}`);
    else positional.push(arg);
  }

  if (options.help) return options;
  if (positional.length > 1) throw new UsageError(`unexpected argument: ${positional[1]}`);
  if (positional.length === 1) options.path = positional[0];
  return options;
}
