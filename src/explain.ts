import type { Command } from "./diagnose.ts";

export interface Explanation {
  id: string;
  title: string;
  why: string;
  commands: Command[];
}

interface Rule {
  id: string;
  pattern: RegExp;
  title: string;
  why: string;
  commands: Command[];
}

/**
 * Known git error shapes. The first matching rule wins per id, and every rule
 * that matches is reported: a pasted log often contains several problems.
 */
const RULES: Rule[] = [
  {
    id: "not-a-repo",
    pattern: /not a git repository/i,
    title: "not inside a git repository",
    why: "Git walks up from the current directory looking for a .git directory and found none. Either you are in the wrong folder, or GIT_DIR points somewhere that does not exist.",
    commands: [
      { label: "see where git thinks it is", text: "git rev-parse --show-toplevel" },
      { label: "go to the project", text: "cd path/to/your/repo" },
      { label: "or start a new repository here", text: "git init" },
    ],
  },
  {
    id: "index-lock",
    pattern: /index\.lock|Unable to create '.*\.lock'/i,
    title: "a stale index.lock is blocking every write",
    why: "Git creates index.lock while it writes the index. If a git process crashed, the file stays behind and every command that touches the index fails with \"File exists\".",
    commands: [
      { label: "check that no git process is still running (macOS/Linux)", text: "ps aux | grep '[g]it'" },
      { label: "check that no git process is still running (Windows PowerShell)", text: "Get-Process git -ErrorAction SilentlyContinue | Select-Object Id, ProcessName" },
      { label: "remove the lock only when nothing is running", text: "rm -f \"$(git rev-parse --git-dir)/index.lock\"" },
    ],
  },
  {
    id: "merge-conflict",
    pattern: /CONFLICT \(|Automatic merge failed|fix conflicts and then commit/i,
    title: "a merge stopped on a conflict",
    why: "Git paused the merge with conflicted files in the index. It refuses new merges, pulls and checkouts until you resolve them and commit, or abort.",
    commands: [
      { label: "see the conflicted files", text: "git status --short" },
      { label: "resolve a file, then stage it", text: "git add <file>" },
      { label: "finish the merge", text: "git -c core.editor=true merge --continue" },
      { label: "or go back to before the merge", text: "git merge --abort" },
    ],
  },
  {
    id: "rebase-in-progress",
    pattern: /rebase.*in progress|You are currently rebasing/i,
    title: "a rebase is stopped",
    why: "Git is replaying commits and stopped on a conflict or an edit. Other commands refuse until you continue, skip or abort.",
    commands: [
      { label: "see what is left", text: "git status" },
      { label: "continue after staging the resolution", text: "git add -A && git -c core.editor=true rebase --continue" },
      { label: "skip this commit", text: "git rebase --skip" },
      { label: "abort back to where you started", text: "git rebase --abort" },
    ],
  },
  {
    id: "local-changes",
    pattern: /local changes to the following files would be overwritten|Please commit your changes or stash them|Your index contains uncommitted changes|cannot pull with rebase/i,
    title: "uncommitted changes block the operation",
    why: "The checkout, merge or pull wants to write files you have modified. Git will not overwrite your work, so it stops first.",
    commands: [
      { label: "set the work aside", text: "git stash push -u -m wip" },
      { label: "do the pull/merge/checkout", text: "git pull" },
      { label: "bring the work back", text: "git stash pop" },
      { label: "or commit it instead", text: "git add -A && git commit -m wip" },
    ],
  },
  {
    id: "untracked-overwrite",
    pattern: /untracked working tree files would be overwritten/i,
    title: "untracked files would be overwritten",
    why: "Files exist locally but are not tracked, and the incoming branch tracks the same paths. Git refuses to clobber them.",
    commands: [
      { label: "keep them under version control", text: "git add <files> && git commit -m \"keep local files\"" },
      { label: "move them aside", text: "git stash push -u -- <files>" },
      { label: "preview deletion before doing it", text: "git clean -nd" },
    ],
  },
  {
    id: "detached-head",
    pattern: /detached HEAD/i,
    title: "HEAD is detached",
    why: "HEAD points at a commit, not a branch. New commits land on no branch, and pull has no upstream to talk to.",
    commands: [
      { label: "return to a branch", text: "git switch <branch>" },
      { label: "keep this commit on a new branch", text: "git switch -c <new-branch>" },
      { label: "see where you are", text: "git status -sb" },
    ],
  },
  {
    id: "non-fast-forward",
    pattern: /non-fast-forward|Updates were rejected|failed to push some refs|fetch first/i,
    title: "the remote has commits you do not have",
    why: "Someone pushed to the branch after your last fetch, so the push is not a fast-forward. Integrate their commits first.",
    commands: [
      { label: "replay your commits on top of theirs", text: "git pull --rebase" },
      { label: "then push again", text: "git push" },
      { label: "only after reviewing: overwrite the remote", text: "git push --force-with-lease" },
    ],
  },
  {
    id: "divergent-branches",
    pattern: /divergent branches|reconcile divergent branches/i,
    title: "pull does not know how to combine the two sides",
    why: "Your branch and its upstream both have commits the other does not, and pull.rebase is unset, so git asks you to choose.",
    commands: [
      { label: "replay your commits on top", text: "git pull --rebase" },
      { label: "or merge upstream in", text: "git pull --no-rebase" },
      { label: "make one the default", text: "git config pull.rebase true   # or false" },
    ],
  },
  {
    id: "auth",
    pattern: /Permission denied \(publickey\)|Authentication failed|password authentication was removed|Could not read from remote repository/i,
    title: "the remote refused your credentials",
    why: "Git reached the remote but could not authenticate: a missing SSH key, an expired token, or a URL that points at the wrong host.",
    commands: [
      { label: "check which remote is configured", text: "git remote -v" },
      { label: "test the SSH key against GitHub", text: "ssh -T git@github.com" },
      { label: "or log in with the GitHub CLI", text: "gh auth login" },
    ],
  },
  {
    id: "no-remote",
    pattern: /does not appear to be a git repository|No such remote/i,
    title: "the remote does not exist",
    why: "The URL in your git config is wrong, the remote was never added, or the repository was renamed or deleted.",
    commands: [
      { label: "see what is configured", text: "git remote -v" },
      { label: "add or fix it", text: "git remote add origin <url>   # or: git remote set-url origin <url>" },
    ],
  },
  {
    id: "unrelated-histories",
    pattern: /refusing to merge unrelated histories/i,
    title: "the two histories share no commit",
    why: "Usually a fresh local repository meeting an existing remote one. Git refuses to merge because there is no common ancestor.",
    commands: [
      { label: "if both sides are really yours, merge them anyway", text: "git pull --allow-unrelated-histories" },
      { label: "or start over from the remote", text: "git fetch origin && git reset --hard origin/<branch>" },
    ],
  },
  {
    id: "unborn",
    pattern: /does not have any commits yet|ambiguous argument 'HEAD'/i,
    title: "the repository has no commit yet",
    why: "HEAD points at a branch that does not exist until the first commit, so commands that need a commit (log, diff, rebase) fail.",
    commands: [
      { label: "see what is staged", text: "git status" },
      { label: "make the first commit", text: "git add -A && git commit -m \"Initial commit\"" },
    ],
  },
  {
    id: "pathspec",
    pattern: /pathspec .* did not match any file/i,
    title: "git could not find that path",
    why: "A typo, a file outside this repository, or a branch name passed where a path is expected.",
    commands: [
      { label: "see the tracked files", text: "git ls-files" },
      { label: "switch branches with switch, not checkout", text: "git switch <branch>" },
    ],
  },
  {
    id: "hook-declined",
    pattern: /hook declined|pre-commit.*failed|husky/i,
    title: "a git hook rejected the commit or push",
    why: "A pre-commit, commit-msg or pre-push hook exited non-zero. The hook's own output above the error says what it disliked.",
    commands: [
      { label: "read the hook output, fix the cause, then retry", text: "git commit -m \"...\"" },
      { label: "last resort: skip the hooks for one command", text: "git commit --no-verify -m \"...\"" },
    ],
  },
  {
    id: "protected-branch",
    pattern: /protected branch|GH006|remote rejected.*protected/i,
    title: "branch protection rejected the push",
    why: "The server does not allow direct pushes to this branch. Changes have to go through a pull request.",
    commands: [
      { label: "push your work on a new branch", text: "git switch -c <fix-branch> && git push -u origin <fix-branch>" },
      { label: "open the pull request", text: "gh pr create" },
    ],
  },
  {
    id: "no-upstream",
    pattern: /has no upstream branch/i,
    title: "the branch is not linked to a remote branch",
    why: "There is nothing for push and pull to default to until the branch gets an upstream.",
    commands: [{ label: "push and set the upstream in one go", text: "git push -u origin <branch>" }],
  },
  {
    id: "dubious-ownership",
    pattern: /dubious ownership/i,
    title: "git does not trust the directory owner",
    why: "The repository belongs to another user (a mounted drive, a container, an extracted archive), so git refuses to read it as a safety measure.",
    commands: [
      { label: "see the path git complains about", text: "git rev-parse --show-toplevel" },
      { label: "mark it safe", text: "git config --global --add safe.directory <path>" },
    ],
  },
  {
    id: "corrupt-objects",
    pattern: /bad object|object file .* is empty|index file smaller than expected|unable to read tree/i,
    title: "the object database or index is damaged",
    why: "Usually an interrupted write, a full disk or a half-copied .git directory. Do not commit more work until it is checked.",
    commands: [
      { label: "check the repository", text: "git fsck --full" },
      { label: "back up first, then rebuild from the remote", text: "git clone <url> fresh-copy" },
    ],
  },
  {
    id: "lf-crlf",
    pattern: /LF will be replaced by CRLF|CRLF will be replaced by LF/i,
    title: "line-ending warning (not an error)",
    why: "core.autocrlf is converting line endings on checkout or commit. It is a warning; the command still ran.",
    commands: [
      { label: "see the current setting", text: "git config core.autocrlf" },
      { label: "pick one policy, e.g. normalize to LF in the repo", text: "git config core.autocrlf input   # or true on Windows checkouts" },
    ],
  },
];

/** Explain pasted git error text: every known pattern that matches, with the fix. */
export function explain(text: string): Explanation[] {
  const input = text.trim();
  if (!input) return [];
  const seen = new Set<string>();
  const explanations: Explanation[] = [];
  for (const rule of RULES) {
    if (seen.has(rule.id) || !rule.pattern.test(input)) continue;
    seen.add(rule.id);
    explanations.push({ id: rule.id, title: rule.title, why: rule.why, commands: rule.commands });
  }
  return explanations;
}
