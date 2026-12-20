import type { Finding } from "./diagnose.ts";
import type { FixOutcome } from "./fix.ts";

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
