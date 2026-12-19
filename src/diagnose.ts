import type { RepoState } from "./inspect.ts";

export interface Command {
  label: string;
  text: string;
}

export interface Finding {
  id: string;
  title: string;
  why: string;
  commands: Command[];
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

export function diagnose(state: RepoState): Finding[] {
  const findings: Finding[] = [];
  const { operations } = state;
  const operationInProgress = operations.merge || operations.rebase !== null || operations.cherryPick || operations.revert;
  const conflictSuffix = state.conflicts.length > 0 ? ` (${plural(state.conflicts.length, "conflicted file")})` : "";

  if (operations.merge) {
    findings.push({
      id: "merge-in-progress",
      title: `merge in progress${conflictSuffix}`,
      why:
        state.conflicts.length > 0
          ? "Git blocks new merges, rebases, pulls and checkouts until this merge is finished or aborted. Resolve each conflicted file, then stage it with 'git add'."
          : "Git blocks new merges, rebases, pulls and checkouts until this merge is finished or aborted. All conflicts look resolved; finish the merge.",
      commands: [
        { label: "abort (back to before the merge)", text: "git merge --abort" },
        { label: "continue (after git add)", text: "git -c core.editor=true merge --continue" },
      ],
    });
  }

  if (operations.rebase !== null) {
    findings.push({
      id: "rebase-in-progress",
      title: `rebase in progress${conflictSuffix}`,
      why:
        state.conflicts.length > 0
          ? "A rebase is stopped on a conflict. Git refuses other operations until you continue, skip or abort. Resolve the files, 'git add' them, then continue."
          : "A rebase is stopped. Continue it, skip the current commit, or abort back to where you started.",
      commands: [
        { label: "abort (back to where the rebase started)", text: "git rebase --abort" },
        { label: "continue (after git add)", text: "git add -A && git -c core.editor=true rebase --continue" },
        { label: "skip this commit", text: "git rebase --skip" },
      ],
    });
  }

  if (operations.cherryPick) {
    findings.push({
      id: "cherry-pick-in-progress",
      title: `cherry-pick in progress${conflictSuffix}`,
      why: "A cherry-pick is stopped, usually on a conflict. Git refuses new operations until it is finished, skipped or aborted.",
      commands: [
        { label: "abort", text: "git cherry-pick --abort" },
        { label: "continue (after git add)", text: "git add -A && git -c core.editor=true cherry-pick --continue" },
        { label: "skip this commit", text: "git cherry-pick --skip" },
      ],
    });
  }

  if (operations.revert) {
    findings.push({
      id: "revert-in-progress",
      title: `revert in progress${conflictSuffix}`,
      why: "A revert is stopped, usually on a conflict. Finish or abort it before doing anything else.",
      commands: [
        { label: "abort", text: "git revert --abort" },
        { label: "continue (after git add)", text: "git add -A && git -c core.editor=true revert --continue" },
        { label: "skip this commit", text: "git revert --skip" },
      ],
    });
  }

  if (state.indexLock) {
    findings.push({
      id: "index-lock",
      title: "index.lock exists",
      why: `Every git command that writes the index will fail with "Unable to create 'index.lock': File exists" while this file exists. A git process may still be running: only remove the lock when it is not.`,
      commands: [{ label: "delete the lock if no git process is running", text: `rm "${state.gitDir.replace(/\\/g, "/")}/index.lock"` }],
    });
  }

  if (state.conflicts.length > 0 && !operationInProgress) {
    findings.push({
      id: "conflicts",
      title: `${plural(state.conflicts.length, "conflicted file")}`,
      why: "The index has unmerged entries, so commits and pulls will refuse until each file is resolved and staged.",
      commands: [
        { label: "see which files conflict", text: "git status --short" },
        { label: "keep one side of a file", text: "git checkout --ours <file>   # or --theirs" },
        { label: "mark a file resolved", text: "git add <file>" },
      ],
    });
  }

  if (state.detached) {
    const sha = state.headSha ?? "HEAD";
    const commands: Command[] = [];
    if (state.containingBranch) {
      commands.push({ label: `return to the branch that contains this commit (${state.containingBranch})`, text: `git switch ${state.containingBranch}` });
    }
    commands.push({ label: "keep this commit on a new branch", text: `git switch -c gitunstuck-${sha}` });
    if (state.staged.length > 0 || state.unstaged.length > 0 || state.untracked.length > 0) {
      commands.push({ label: "set uncommitted work aside first", text: "git stash push -u -m gitunstuck" });
    }
    findings.push({
      id: "detached-head",
      title: `detached HEAD at ${sha}`,
      why: "HEAD points at a commit, not a branch. New commits are not on any branch, and 'git pull' has no upstream to talk to.",
      commands,
    });
  }

  if (state.upstream && state.ahead > 0 && state.behind > 0) {
    findings.push({
      id: "divergent-branches",
      title: `diverged from ${state.upstream} (${state.ahead} ahead, ${state.behind} behind)`,
      why: "Both sides have commits the other does not. 'git pull' either merges, rebases or refuses depending on your pull.rebase setting, so pick explicitly.",
      commands: [
        { label: "see both sides", text: `git log --oneline --left-right HEAD...@{u}` },
        { label: "replay your commits on top of upstream", text: "git pull --rebase" },
        { label: "merge upstream into your branch", text: "git pull --no-rebase" },
      ],
    });
  }

  if (state.untrackedOverwrites.length > 0) {
    const files = state.untrackedOverwrites;
    const shown = files.slice(0, 5).join(", ") + (files.length > 5 ? `, and ${files.length - 5} more` : "");
    const upstream = state.upstream ?? "upstream";
    findings.push({
      id: "untracked-overwrite",
      title: `${plural(files.length, "untracked file")} would be overwritten by pull/merge`,
      why: `These files are untracked locally but tracked in ${upstream}: ${shown}. Git refuses to overwrite untracked files, so pull, merge and checkout stop with "untracked working tree files would be overwritten".`,
      commands: [
        { label: "keep them under version control", text: "git add <files> && git commit -m \"keep local files\"" },
        { label: "move them aside instead", text: "git stash push -u -- <files>" },
        { label: "or delete them if they are disposable", text: "rm <files>" },
      ],
    });
  }

  const uninitialized = state.submodules.filter((sub) => sub.status === "uninitialized");
  if (uninitialized.length > 0) {
    findings.push({
      id: "submodule-uninitialized",
      title: `${plural(uninitialized.length, "uninitialized submodule")}`,
      why: `Their files are missing (${uninitialized.map((sub) => sub.path).join(", ")}), so builds and tests that need them fail.`,
      commands: [{ label: "clone and check them out", text: "git submodule update --init --recursive" }],
    });
  }

  const modifiedSubs = state.submodules.filter((sub) => sub.status === "modified");
  if (modifiedSubs.length > 0) {
    findings.push({
      id: "submodule-modified",
      title: `${plural(modifiedSubs.length, "submodule")} at a different commit than recorded`,
      why: `${modifiedSubs.map((sub) => sub.path).join(", ")}: someone checked out another commit inside. Decide whether to record it or reset it.`,
      commands: [
        { label: "see what changed inside", text: "git submodule foreach 'git status --short'" },
        { label: "record the checked-out commit", text: "git add <submodule> && git commit -m \"update submodule\"" },
        { label: "reset to the recorded commit", text: "git submodule update --recursive" },
      ],
    });
  }

  const conflictedSubs = state.submodules.filter((sub) => sub.status === "conflict");
  if (conflictedSubs.length > 0) {
    findings.push({
      id: "submodule-conflict",
      title: `${plural(conflictedSubs.length, "conflicted submodule")}`,
      why: `${conflictedSubs.map((sub) => sub.path).join(", ")}: the submodule pointer itself is conflicted. Pick the commit you want.`,
      commands: [
        { label: "inspect both sides", text: "git diff <submodule>" },
        { label: "keep the currently checked-out commit", text: "git add <submodule>" },
      ],
    });
  }

  if (state.unborn) {
    findings.push({
      id: "unborn-branch",
      title: "no commits yet",
      why: `The branch ${state.branch ?? "(detached)"} has no commit, so commands that need a HEAD (log, diff, rebase) fail with "does not have any commits yet".`,
      commands: [{ label: "create the first commit", text: "git add -A && git commit -m \"Initial commit\"" }],
    });
  }

  return findings;
}
