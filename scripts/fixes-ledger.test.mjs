// The fixes ledger (scripts/lib/fixes-ledger.mjs): which merged pull requests fixed which bug reports, the hours it
// took and the first beta and release that carried each fix, from TEST-ONLY GitHub data.

import { expect, it } from "vitest";
import { closedIssues, fixesLedger, hoursBetween, ledgerSummary, shippedIn } from "./lib/fixes-ledger.mjs";

// TEST-ONLY releases: a beta and the release it was promoted to, and a draft.
const RELEASES = [
  { tag_name: "v1.3.0", prerelease: false, draft: false, published_at: "2026-12-18T12:00:00Z" },
  { tag_name: "v1.3.0-beta1", prerelease: true, draft: false, published_at: "2026-12-17T06:00:00Z" },
  { tag_name: "v1.4.0", prerelease: false, draft: true, published_at: "2026-12-17T07:00:00Z" },
];

// TEST-ONLY issues by number: a bug from the site's form, a bug from the bug log, and an idea.
const ISSUES = {
  10: { number: 10, title: "Bars vanish", labels: [{ name: "bug" }, { name: "from-site" }], created_at: "2026-12-16T20:00:00Z" },
  11: { number: 11, title: "Error at the mailbox", labels: ["bug"], created_at: "2026-12-16T22:00:00Z" },
  12: { number: 12, title: "More bars", labels: [{ name: "enhancement" }], created_at: "2026-12-16T22:00:00Z" },
};

it("fixes ledger: the issues a pull request's body closes, by GitHub's closing words", () => {
  expect(closedIssues("Fixes #10. Also closes #11, resolved: #12, fix #10 again; see #13")).toEqual([10, 11, 12]);
  expect(closedIssues(null)).toEqual([]);
});

it("fixes ledger: hours to fix and the first beta and release after a merge (drafts never count)", () => {
  expect(hoursBetween("2026-12-16T20:00:00Z", "2026-12-17T03:30:00Z")).toBe(7.5);
  expect(shippedIn(RELEASES, "2026-12-17T03:30:00Z")).toEqual({ beta: "v1.3.0-beta1", release: "v1.3.0" });
  expect(shippedIn(RELEASES, "2026-12-19T00:00:00Z")).toEqual({ beta: null, release: null });
});

it("fixes ledger: one line per bug a merged pull request closed, newest fix first, the first merge kept", () => {
  const pulls = [
    { number: 2, body: "Fixes #10 and #12", merged_at: "2026-12-17T03:30:00Z" },
    { number: 3, body: "Closes #11. Fixes #12. Fixes #10", merged_at: "2026-12-17T05:00:00Z" },
    { number: 4, body: "Fixes #11", merged_at: null },
  ];
  const ledger = fixesLedger({ pulls, issues: ISSUES, releases: RELEASES });
  expect(ledger.map((l) => [l.issue, l.pull, l.hours, l.fromSite, l.beta])).toEqual([[11, 3, 7, false, "v1.3.0-beta1"], [10, 2, 7.5, true, "v1.3.0-beta1"]]);
  expect(ledgerSummary(ledger)).toEqual({ fixes: 2, fromSite: 1, medianHours: 7.25, shipped: 2 });
  expect(ledgerSummary([])).toEqual({ fixes: 0, fromSite: 0, medianHours: null, shipped: 0 });
});
