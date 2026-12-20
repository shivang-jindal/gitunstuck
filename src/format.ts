import type { Finding } from "./diagnose.ts";
import type { FixOutcome } from "./fix.ts";
import type { Explanation } from "./explain.ts";

export interface JsonReport {
  root: string;
  problemCount: number;
  findings: Finding[];
  fixes: FixOutcome[];
}

export function formatJson(root: string, findings: Finding[], fixes: FixOutcome[]): string {
  const report: JsonReport = { root, problemCount: findings.length, findings, fixes };
  return JSON.stringify(report, null, 2);
}

export function formatFindings(root: string, findings: Finding[]): string {
  if (findings.length === 0) return `gitunstuck: ${root}\nNo problems found. Git is not stuck here.`;

  const lines: string[] = [`gitunstuck: ${root}`, `${findings.length} problem${findings.length === 1 ? "" : "s"} found`, ""];
  findings.forEach((finding, index) => {
    lines.push(`[${index + 1}] ${finding.title}`);
    lines.push(`    why: ${finding.why}`);
    for (const command of finding.commands) {
      lines.push(`    ${command.label}:`);
      lines.push(`      ${command.text}`);
    }
    if (index < findings.length - 1) lines.push("");
  });
  lines.push("");
  lines.push("--fix only runs fixes that cannot lose work (stale index.lock, submodule init, clean detached HEAD).");
  lines.push("Everything else above is printed for you to choose.");
  return lines.join("\n");
}

export function formatFixOutcomes(outcomes: FixOutcome[]): string {
  if (outcomes.length === 0) return "Nothing to fix.";
  const lines = ["Fix results:"];
  for (const outcome of outcomes) {
    lines.push(`  ${outcome.status.padEnd(7)} ${outcome.id}: ${outcome.detail}`);
  }
  return lines.join("\n");
}

export interface ExplainReport {
  input: string;
  matchCount: number;
  explanations: Explanation[];
}

export function formatExplainJson(input: string, explanations: Explanation[]): string {
  const report: ExplainReport = { input, matchCount: explanations.length, explanations };
  return JSON.stringify(report, null, 2);
}

export function formatExplanations(explanations: Explanation[]): string {
  if (explanations.length === 0) {
    return [
      "No known pattern matched that text.",
      "Paste the full error, not just the last line: git usually says why above the \"fatal:\" line.",
      "Then check the repository itself:",
      "  git status",
      "  gitunstuck",
    ].join("\n");
  }

  const lines: string[] = [];
  explanations.forEach((explanation, index) => {
    lines.push(`[${index + 1}] ${explanation.title}`);
    lines.push(`    why: ${explanation.why}`);
    for (const command of explanation.commands) {
      lines.push(`    ${command.label}:`);
      lines.push(`      ${command.text}`);
    }
    if (index < explanations.length - 1) lines.push("");
  });
  return lines.join("\n");
}
