export interface Options {
  path: string;
  fix: boolean;
  json: boolean;
  help: boolean;
  /** Everything after `explain`, joined back into the pasted error text. */
  explain: string[] | null;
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
  gitunstuck explain <text...> [--json]

Arguments:
  [path]      Repository (or any directory inside it). Defaults to the current
              directory.
  <text...>   A pasted git error message or command output. Quote it, or let
              the shell split it - the words are joined again.

Options:
  --fix       After printing the findings, run only the fixes that cannot lose
              work: removing a stale index.lock when no git process is running,
              initializing submodules, and returning from a clean detached HEAD
              to the branch that already contains it.
  --json      Print one machine-readable report instead of the text output.
  --help, -h  Show this help

Two modes:
  inspect (default)  Look at the repository and report what is stuck.
  explain            Do not touch the repository: match the pasted error
                     against known git failures and print the fix. Works
                     outside a repository, too.

What it looks at: detached HEAD, merge / rebase / cherry-pick / revert in
progress, index.lock, unresolved conflicts, branches that diverged from their
upstream, untracked files that a pull would overwrite, and submodule state.

Exit codes: 0 nothing left to fix (explain: a pattern matched), 1 problems
found (explain: nothing matched), 2 usage error or not a git repository.`;

export function parseArgs(argv: string[], cwd: string): Options {
  const options: Options = { path: cwd, fix: false, json: false, help: false, explain: null };
  const positional: string[] = [];
  let explainMode = false;

  for (const arg of argv) {
    if (arg === "--fix") options.fix = true;
    else if (arg === "--json") options.json = true;
    else if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg.startsWith("-") && !explainMode) throw new UsageError(`unknown option: ${arg}`);
    else {
      positional.push(arg);
      if (positional[0] === "explain") explainMode = true;
    }
  }

  if (options.help) return options;

  if (positional[0] === "explain") {
    const text = positional.slice(1);
    if (text.length === 0) throw new UsageError('explain needs the error text, e.g.: gitunstuck explain "fatal: not a git repository"');
    if (options.fix) throw new UsageError("--fix does not apply to explain (nothing is changed)");
    options.explain = text;
    return options;
  }

  if (positional.length > 1) throw new UsageError(`unexpected argument: ${positional[1]}`);
  if (positional.length === 1) options.path = positional[0];
  return options;
}
