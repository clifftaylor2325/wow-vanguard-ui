// The fixes ledger (Fixed by morning, round six): each bug a player or the author reported and the merged pull request
// that fixed it, with how many hours that took and the first build that carried the fix (a beta, then the release).
// Pure: scripts/fixes-ledger.mjs fetches the issues, pull requests and releases with gh and passes them here, and the
// daily run's skill (.claude/skills/fixed-by-morning) reads the result. A fix is a merged pull request whose body closes
// an issue labelled bug ("Fixes #12", "Closes #12", "Resolves #12").

// The labels that make an issue a bug report, and the one the site's form adds.
export const BUG_LABEL = "bug";
export const SITE_LABEL = "from-site";

// The issue numbers a pull request's body closes, by GitHub's own closing words, in order and once each.
export function closedIssues(body) {
  const found = [...String(body ?? "").matchAll(/\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s+#(\d+)\b/gi)].map((m) => Number(m[1]));
  return [...new Set(found)];
}

// Hours between two ISO times, to one decimal.
export const hoursBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 360000) / 10;

// The first release published at or after a time: { beta, release } (tag names, null while none has shipped).
export function shippedIn(releases, at) {
  const after = releases.filter((r) => !r.draft && Date.parse(r.published_at) >= Date.parse(at));
  after.sort((a, b) => Date.parse(a.published_at) - Date.parse(b.published_at));
  return { beta: after.find((r) => r.prerelease)?.tag_name ?? null, release: after.find((r) => !r.prerelease)?.tag_name ?? null };
}

// One ledger line for an issue a pull request fixed.
function line(issue, pull, releases) {
  const labels = issue.labels.map((l) => (typeof l === "string" ? l : l.name));
  return {
    issue: issue.number, title: issue.title, fromSite: labels.includes(SITE_LABEL), reported: issue.created_at,
    pull: pull.number, merged: pull.merged_at, hours: hoursBetween(issue.created_at, pull.merged_at), ...shippedIn(releases, pull.merged_at),
  };
}

// The ledger from what GitHub gave: pulls (closed pull requests), issues (by number: { number, title, labels,
// created_at }) and releases. One line for each bug a merged pull request closed, newest fix first; an issue two pull
// requests name counts the first merge.
export function fixesLedger({ pulls, issues, releases }) {
  const merged = pulls.filter((p) => p.merged_at).sort((a, b) => Date.parse(a.merged_at) - Date.parse(b.merged_at));
  const seen = new Map();
  for (const pull of merged) {
    for (const n of closedIssues(pull.body)) {
      const issue = issues[n];
      const bug = issue && issue.labels.some((l) => (typeof l === "string" ? l : l.name) === BUG_LABEL);
      if (bug && !seen.has(n)) seen.set(n, line(issue, pull, releases));
    }
  }
  return [...seen.values()].sort((a, b) => Date.parse(b.merged) - Date.parse(a.merged));
}

// The ledger's sums: how many fixes, how many came from the site's form, the median hours to fix, and how many
// shipped in a beta or a release so far.
export function ledgerSummary(ledger) {
  const hours = ledger.map((l) => l.hours).sort((a, b) => a - b);
  const mid = hours.length ? (hours[Math.floor((hours.length - 1) / 2)] + hours[Math.ceil((hours.length - 1) / 2)]) / 2 : null;
  const shipped = ledger.filter((l) => l.beta || l.release).length;
  return { fixes: ledger.length, fromSite: ledger.filter((l) => l.fromSite).length, medianHours: mid, shipped };
}
