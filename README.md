# gitunstuck

Explain why git refuses, and the exact way out.

## What it solves

Git gets stuck in states it does not explain well:

- a merge stopped on a conflict three commands ago
- `fatal: Unable to create '.../.git/index.lock': File exists` after a crashed process
- a detached HEAD where `git pull` quietly stops working
- a rebase that has been "in progress" since yesterday
- `! [rejected] main -> main (non-fast-forward)` on push

`gitunstuck` inspects the repository, says what state it is in, why git
refuses to move, and prints the exact commands to abort or continue - for your
repository, not for a tutorial. And when you only have an error message (from a
log, a CI run, a teammate), `gitunstuck explain` matches it against known git
failures and prints the fix.

## Before / after

Before - git says no, and the message hides the cause:

```
$ git pull
error: Your local changes to the following files would be overwritten by merge:
        src/app.ts
Please commit your changes or stash them before you merge.
Aborting
```

After - the state is named and the way out is spelled out:

```
$ gitunstuck
gitunstuck: C:\work\demo
1 problem found

[1] detached HEAD at 1a2b3c4
    why: HEAD points at a commit, not a branch. New commits are not on any branch, and 'git pull' has no upstream to talk to.
    return to the branch that contains this commit (main):
      git switch main
    keep this commit on a new branch:
      git switch -c gitunstuck-1a2b3c4
```

Or explain the message you already have:

```
$ gitunstuck explain "fatal: Unable to create '.git/index.lock': File exists."
[1] a stale index.lock is blocking every write
    why: Git creates index.lock while it writes the index. If a git process crashed, the file stays behind and every command that touches the index fails with "File exists".
    remove the lock only when nothing is running:
      rm -f "$(git rev-parse --git-dir)/index.lock"
```

## When to use it

- A merge, rebase, cherry-pick or revert is stopped and you are not sure
  whether to continue, skip or abort.
- Every git command fails with `index.lock` / `File exists`.
- You are on a detached HEAD and `pull` or `push` stopped working.
- `git pull` refuses because branches diverged or untracked files would be
  overwritten.
- You have an error message but no idea what caused it: `gitunstuck explain`.
- Before running `git reset --hard` or `git clean -fd` - it tells you what
  state you are actually in.

## Install

```sh
npm install -g gitunstuck
# or run it from the repo
node src/cli.ts /path/to/repo
```

Requires Node 24 or newer and `git` on PATH.

## Usage

```
gitunstuck [path] [--fix] [--json]
gitunstuck explain <text...> [--json]
```

| Option | Meaning |
| --- | --- |
| `[path]` | Repository or any directory inside it. Defaults to the current directory. |
| `--fix` | Run only the fixes that cannot lose work (see below). |
| `--json` | Print one machine-readable report (`root`, `problemCount`, `findings`, `fixes`) instead of the text output. With `explain`: `input`, `matchCount`, `explanations`. |
| `--help`, `-h` | Show help. |

Exit codes: `0` nothing left to fix (`explain`: a pattern matched), `1`
problems found (`explain`: nothing matched), `2` usage error or not a git
repository.

## What it detects

- **Detached HEAD** - HEAD is on a commit, not a branch.
- **Merge, rebase, cherry-pick or revert in progress** - including how many
  files are still conflicted, with abort / continue / skip commands.
- **`index.lock`** - every command that writes the index fails while it
  exists.
- **Unresolved conflicts** outside of a stopped operation.
- **Divergent branches** - your branch and its upstream both moved, with
  explicit `--rebase` and `--no-rebase` choices instead of whatever your
  `pull.rebase` setting does.
- **Untracked files a pull would overwrite** - files that are untracked
  locally but tracked upstream, the classic "untracked working tree files
  would be overwritten".
- **Submodules** - not initialized, checked out at a different commit, or
  conflicted.
- **Unborn branch** - a repository with no commits yet.

## `explain`: the error message, decoded

`gitunstuck explain <text...>` does not touch the repository, so it works in a
CI log or any directory. It matches the pasted text against known failures and
prints every hit with a why and the commands that fix it:

- not a git repository
- stale `index.lock`
- merge conflict / stopped rebase
- local changes blocking checkout, merge or pull
- untracked files a pull would overwrite
- detached HEAD
- rejected push (`non-fast-forward`)
- divergent branches
- SSH key / token / remote authentication failures
- wrong or missing remote
- unrelated histories
- unborn branch
- pathspec typos
- hooks that declined a commit
- protected branches
- a branch without an upstream
- dubious ownership
- damaged object database
- CRLF/LF line-ending warnings

Quote the message, or just paste it - the words are joined back together.
`--json` gives `{ input, matchCount, explanations }` for editors and scripts.

## `--fix` runs only what cannot lose work

After printing every finding, `--fix` runs these and only these:

1. delete a stale `index.lock` **only when no git process is running**;
2. `git submodule update --init --recursive` for uninitialized submodules;
3. `git switch <branch>` for a detached HEAD whose working tree is clean and
   whose commit is already contained in that branch.

It never aborts a merge, rebase or cherry-pick, never discards changes and
never resolves a conflict for you - those need your judgement, so the exact
commands are printed instead.

## Example

```
$ gitunstuck

gitunstuck: C:\work\demo
2 problems found

[1] rebase in progress (1 conflicted file)
    why: A rebase is stopped on a conflict...
    abort (back to where the rebase started):
      git rebase --abort
    continue (after git add):
      git add -A && git -c core.editor=true rebase --continue
    skip this commit:
      git rebase --skip

[2] index.lock exists
    why: Every git command that writes the index will fail...
    delete the lock if no git process is running:
      rm "C:/work/demo/.git/index.lock"
```

Machine-readable, for scripts and editors:

```sh
gitunstuck --json --fix
```

```json
{
  "root": "C:/work/demo",
  "problemCount": 1,
  "findings": [
    {
      "id": "detached-head",
      "title": "detached HEAD at 1a2b3c4",
      "why": "HEAD points at a commit, not a branch...",
      "commands": [{ "label": "return to the branch that contains this commit (main)", "text": "git switch main" }]
    }
  ],
  "fixes": [{ "id": "detached-head", "status": "fixed", "detail": "switched back to main" }]
}
```

## Limits (honest ones)

- It reports the state of one repository; nested submodule repositories are
  only summarized through `git submodule status`.
- Untracked-overwrite detection compares untracked files with the upstream
  tree. It cannot predict overwrites from a merge of a branch that is not your
  upstream.
- `index.lock` may belong to a git process that is still running. `--fix`
  checks for a running `git` process first, but there is a small race between
  that check and the delete.
- The conflict list comes from the index (`git diff --diff-filter=U`), not
  from reading files, so a file you resolved but did not `git add` still
  counts as conflicted.
- `explain` is a pattern matcher over known messages, not a language model:
  a rewritten or localized git message may not match, and it may report
  several explanations for one paste when the text contains several symptoms.

## Layout

```
src/
  args.ts     argument parsing and --help
  git.ts      git runner (injectable)
  inspect.ts  reads the repository state
  diagnose.ts state -> findings with exact commands (pure)
  explain.ts  pasted git error -> known causes and fixes (pure)
  fix.ts      the conservative --fix set
  format.ts   human-readable output
  main.ts     orchestration
  cli.ts      entry point
test/         node:test suites, incl. real temporary repositories
test-support/ helpers that build throwaway git repos
```

## Development

```sh
npm test          # node --test (uses real git in temporary directories)
node src/cli.ts --help
```

## License

MIT
