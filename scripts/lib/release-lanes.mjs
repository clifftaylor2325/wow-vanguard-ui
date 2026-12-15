// The two release lanes (.github/workflows/release.yml, started by hand from the Actions tab). beta: every merge
// wave ships as v<version>-beta<N>, a pre-release on GitHub and a beta file on CurseForge and Wago, which only
// players who chose beta in their app get; it needs no in-game results, because the beta is where the build is
// played. release: v<version>, for everyone, is that beta promoted: it is refused until a beta of this version has
// shipped, the files players get are the same as that beta's, and Test mode results for this version, recorded
// since that beta shipped, are in docs/smoke-results.json with nothing failed. tag: a pushed v<version> tag, the
// route for a fix that cannot wait (and scripts/release-local.mjs's), checked as before the lanes. Everything here
// is pure; scripts/release-lane.mjs reads git and the files.

export const LANES = ["beta", "release", "tag"];

// How many differing files a refusal names before it counts the rest.
const FILES_SHOWN = 5;

// The numbers of the betas of a version among some tags ("v1.3.0-beta2" gives 2), in order.
export function betaNumbers(version, tags) {
  const prefix = `v${version}-beta`;
  const numbers = tags.filter((tag) => tag.startsWith(prefix) && /^\d+$/.test(tag.slice(prefix.length))).map((tag) => Number(tag.slice(prefix.length)));
  return numbers.sort((a, b) => a - b);
}

// The newest beta tag of a version, or null when none has shipped.
export function newestBeta(version, tags) {
  const last = betaNumbers(version, tags).at(-1);
  return last === undefined ? null : `v${version}-beta${last}`;
}

// The tag a lane releases: the next beta of the version, or the version itself.
export function laneTag(version, lane, tags) {
  return lane === "beta" ? `v${version}-beta${(betaNumbers(version, tags).at(-1) ?? 0) + 1}` : `v${version}`;
}

// The files players get that differ between two refs, each a Map of path -> blob id: changed, added or gone, sorted.
export function shippedChanges(was, now) {
  const paths = new Set([...was.keys(), ...now.keys()]);
  return [...paths].filter((file) => was.get(file) !== now.get(file)).sort();
}

// The ledger's entry for each step on one build, the last one written winning: a Map of step -> entry.
function buildResults(ledger, version) {
  return new Map(ledger.filter((entry) => entry.build === version).map((entry) => [entry.step, entry]));
}

// Some names as text: the first FILES_SHOWN, then how many more.
function someOf(names) {
  const more = names.length - FILES_SHOWN;
  return names.slice(0, FILES_SHOWN).join(", ") + (more > 0 ? ` and ${more} more` : "");
}

// Whether a build's Test mode results were recorded since a beta shipped: one of them is not in the ledger as the
// beta's tag has it (`before`), or reads differently there. Every beta of a version plays as that version, so the
// ledger's build alone cannot tell results of this beta from an earlier one's.
function playedSince(results, before) {
  const had = new Set(before.map((entry) => JSON.stringify(entry)));
  return results.some((entry) => String(entry.note).startsWith("Test mode") && !had.has(JSON.stringify(entry)));
}

// Why a version's results do not allow a promotion: no Test mode result recorded since the beta, or a failed step.
function resultProblems(s) {
  const results = [...buildResults(s.ledger, s.version).values()];
  const failed = results.filter((entry) => entry.result === "fail").map((entry) => entry.step);
  const how = "play it with Test mode on, then run node scripts/test-mode-results.mjs";
  const out = [];
  if (!playedSince(results, s.ledgerAtBeta)) out.push(`docs/smoke-results.json has no Test mode result for ${s.version} recorded since ${s.beta} shipped: ${how}`);
  if (failed.length) out.push(`${s.version} has failed steps in docs/smoke-results.json: ${someOf(failed)}; fix them and ship a new beta`);
  return out;
}

// Why the newest beta cannot be promoted to everyone: strings, empty when it can. `s`: { version, beta (its tag or
// null), changed (shippedChanges between the beta and the commit being released), ledger, ledgerAtBeta (the ledger
// as the beta's tag has it) }.
export function promoteProblems(s) {
  if (!s.beta) return [`no beta of ${s.version} has shipped: run the release workflow with the beta lane first`];
  const out = [];
  if (s.changed.length) out.push(`${s.changed.length} file(s) players get differ from ${s.beta}: ${someOf(s.changed)}; ship a new beta of this commit first`);
  return [...out, ...resultProblems(s)];
}

// A lane's refusals: strings, empty when it may run. `content` is the release-content state with its own problems
// worked out by `contentProblems` (releaseContentProblems in scripts/release-local.mjs); `promote` is promoteProblems'
// state. The beta lane asks for the changelog and the What's new entry but no in-game result.
export function laneProblems(lane, content, contentProblems, promote) {
  if (lane !== "tag" && content.tocVersion.includes("-")) return [`${content.tocVersion} is a pre-release version: push its tag instead of choosing a lane`];
  if (lane === "beta") return contentProblems({ ...content, unrecorded: [], coreUnpassed: [] });
  return lane === "release" ? [...contentProblems(content), ...promoteProblems(promote)] : contentProblems(content);
}
