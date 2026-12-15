// Tests for the two release lanes: the rules in scripts/lib/release-lanes.mjs (the beta numbering, which files a
// promotion compares, what refuses one) and scripts/release-lane.mjs, the command the release workflow asks.
// Nothing here tags, uploads or reaches a store.

import { execFileSync } from "node:child_process";
import { afterEach, expect, it, vi } from "vitest";
import { LANES, betaNumbers, laneProblems, laneTag, newestBeta, promoteProblems, shippedChanges } from "./lib/release-lanes.mjs";
import { ledgerAt, main, parseLaneArgs, promoteState, shippedBlobs } from "./release-lane.mjs";
import { contentState, releaseContentProblems, root } from "./release-local.mjs";

afterEach(() => vi.restoreAllMocks());

const TAGS = ["v1.2.1", "v1.3.0-beta1", "v1.3.0-beta10", "v1.3.0-beta9", "v1.3.0-rc1", "v1.3.0-beta", "v1.3.0-beta2x", "v1.3.1-beta4", "v11.3.0-beta7"];

// A ledger entry for a step on a build; Test mode writes notes that start "Test mode".
const entry = (step, build, result, note = "Test mode, played on a client") => ({ step, build, date: "2026-12-15", result, note });

// A promotion state that nothing refuses: the beta shipped, then a Test mode result for the version was recorded.
const CLEAN = { version: "1.3.0", beta: "v1.3.0-beta2", changed: [], ledger: [entry("2.1", "1.3.0", "pass")], ledgerAtBeta: [] };

// The release-content state of a version that nothing refuses, with one in-game result still missing.
const CONTENT = { tocVersion: "1.3.0", changelog: { version: "1.3.0", rest: "" }, whatsNew: true, unrecorded: ["33.1260"], coreUnpassed: [] };

// What the command wrote to one of the console's streams, as one text, after running it quietly.
function quietly(stream, argv) {
  const spy = vi.spyOn(console, stream).mockImplementation(() => {});
  const out = { code: main(argv), text: spy.mock.calls.flat().join("\n") };
  spy.mockRestore();
  return out;
}

it("a version's betas are the tags v<version>-beta<number>, read in number order", () => {
  expect(betaNumbers("1.3.0", TAGS)).toEqual([1, 9, 10]);
  expect(betaNumbers("1.2.1", TAGS)).toEqual([]);
  expect(newestBeta("1.3.0", TAGS)).toBe("v1.3.0-beta10");
  expect(newestBeta("1.3.1", TAGS)).toBe("v1.3.1-beta4");
  expect(newestBeta("1.4.0", TAGS)).toBeNull();
});

it("the beta lane tags the next beta of the version; the release and tag lanes tag the version", () => {
  expect(laneTag("1.3.0", "beta", TAGS)).toBe("v1.3.0-beta11");
  expect(laneTag("1.4.0", "beta", TAGS)).toBe("v1.4.0-beta1");
  expect(laneTag("1.3.0", "release", TAGS)).toBe("v1.3.0");
  expect(laneTag("1.3.0", "tag", TAGS)).toBe("v1.3.0");
  expect(LANES).toEqual(["beta", "release", "tag"]);
});

it("the files that differ between two refs are the changed, the added and the gone, sorted", () => {
  const was = new Map([["Core/A.lua", "1"], ["Core/B.lua", "2"], ["Modules/Gone.lua", "3"]]);
  const now = new Map([["Core/A.lua", "1"], ["Core/B.lua", "9"], ["Modules/Added.lua", "4"]]);
  expect(shippedChanges(was, now)).toEqual(["Core/B.lua", "Modules/Added.lua", "Modules/Gone.lua"]);
  expect(shippedChanges(was, new Map(was))).toEqual([]);
});

it("a beta that was played with nothing failed, on the same files, is promoted", () => {
  expect(promoteProblems(CLEAN)).toEqual([]);
  expect(promoteProblems({ ...CLEAN, ledger: [...CLEAN.ledger, entry("3.1", "1.3.0", "partial"), entry("4.1", "1.2.1", "fail")] })).toEqual([]);
});

it("no beta of the version refuses the promotion, and says nothing else", () => {
  const problems = promoteProblems({ ...CLEAN, beta: null, ledger: [] });
  expect(problems).toHaveLength(1);
  expect(problems[0]).toContain("no beta of 1.3.0 has shipped");
});

it("files that differ from the beta refuse the promotion, the first five named and the rest counted", () => {
  const changed = ["a", "b", "c", "d", "e", "f", "g"].map((name) => `Core/${name}.lua`);
  const [problem] = promoteProblems({ ...CLEAN, changed });
  expect(problem).toContain("7 file(s) players get differ from v1.3.0-beta2: Core/a.lua, Core/b.lua, Core/c.lua, Core/d.lua, Core/e.lua and 2 more");
  expect(promoteProblems({ ...CLEAN, changed: ["Core/a.lua"] })[0]).toContain("differ from v1.3.0-beta2: Core/a.lua; ship a new beta");
});

it("a version nobody played with Test mode is not promoted: results recorded by hand or for another build don't count", () => {
  const ledger = [entry("2.1", "1.3.0", "pass", "checked by hand"), entry("2.1", "1.2.1", "pass")];
  expect(promoteProblems({ ...CLEAN, ledger }).join("\n")).toContain("no Test mode result for 1.3.0");
  expect(promoteProblems({ ...CLEAN, ledger: [] }).join("\n")).toContain("no Test mode result for 1.3.0");
});

it("results recorded before the newest beta shipped do not promote it: every beta of a version plays as that version", () => {
  const first = [entry("2.1", "1.3.0", "pass")];
  const [problem] = promoteProblems({ ...CLEAN, ledger: first, ledgerAtBeta: first });
  expect(problem).toContain("no Test mode result for 1.3.0 recorded since v1.3.0-beta2 shipped");
  expect(promoteProblems({ ...CLEAN, ledger: [...first, entry("3.1", "1.3.0", "partial")], ledgerAtBeta: first }), "a new step's result").toEqual([]);
  const again = [{ ...first[0], note: "Test mode, played on a client: seen twice" }];
  expect(promoteProblems({ ...CLEAN, ledger: again, ledgerAtBeta: first }), "the same step, played again").toEqual([]);
});

it("a failed step refuses the promotion until a later entry for that step and build replaces it", () => {
  const failed = [entry("2.1", "1.3.0", "fail"), entry("3.1", "1.3.0", "pass")];
  expect(promoteProblems({ ...CLEAN, ledger: failed })).toEqual(["1.3.0 has failed steps in docs/smoke-results.json: 2.1; fix them and ship a new beta"]);
  expect(promoteProblems({ ...CLEAN, ledger: [...failed, entry("2.1", "1.3.0", "pass", "the report was false: the whole box, not the letters")] })).toEqual([]);
});

it("the beta lane asks for the changelog and the What's new entry, but for no in-game result", () => {
  expect(laneProblems("beta", CONTENT, releaseContentProblems, null)).toEqual([]);
  expect(laneProblems("beta", { ...CONTENT, whatsNew: false }, releaseContentProblems, null).join("\n")).toContain("WhatsNewNotes");
  expect(laneProblems("beta", { ...CONTENT, coreUnpassed: ["1.1"] }, releaseContentProblems, null)).toEqual([]);
});

it("the release lane refuses what a pushed tag refuses, and what stops a promotion as well", () => {
  const tag = laneProblems("tag", CONTENT, releaseContentProblems, null);
  expect(tag).toEqual(releaseContentProblems(CONTENT));
  expect(tag.join("\n")).toContain("33.1260");
  const release = laneProblems("release", CONTENT, releaseContentProblems, { ...CLEAN, beta: null });
  expect(release).toEqual([...tag, expect.stringContaining("no beta of 1.3.0")]);
  expect(laneProblems("release", { ...CONTENT, unrecorded: [] }, releaseContentProblems, CLEAN)).toEqual([]);
});

it("a pre-release version in the TOC takes no lane: its tag is pushed", () => {
  const rc = { ...CONTENT, tocVersion: "1.3.0-rc1", changelog: { version: "1.3.0-rc1", rest: "" }, unrecorded: [] };
  for (const lane of ["beta", "release"]) expect(laneProblems(lane, rc, releaseContentProblems, CLEAN)).toEqual([expect.stringContaining("push its tag")]);
  expect(laneProblems("tag", rc, releaseContentProblems, null)).toEqual([]);
});

it("the command line: a lane it knows, and one question", () => {
  expect(parseLaneArgs(["--lane=beta", "--tag"])).toEqual({ lane: "beta", tag: true, check: false });
  expect(parseLaneArgs(["--check", "--lane=release"])).toEqual({ lane: "release", tag: false, check: true });
  expect(parseLaneArgs(["--lane=nightly", "--tag"]).lane).toBeNull();
  expect(parseLaneArgs(["--tag"]).lane).toBeNull();
});

it("a command line it cannot read prints the usage and exits 2", () => {
  for (const argv of [["--lane=nightly", "--tag"], ["--lane=beta"], ["--lane=beta", "--tag", "--check"], []]) {
    const { code, text } = quietly("error", argv);
    expect(code).toBe(2);
    expect(text).toContain("usage: node scripts/release-lane.mjs --lane=<beta|release|tag> --tag | --check");
  }
});

it("--tag prints the tag for this checkout's version and tags", () => {
  const version = contentState().tocVersion;
  const tags = execFileSync("git", ["tag", "--list"], { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);
  expect(quietly("log", ["--lane=tag", "--tag"])).toEqual({ code: 0, text: `v${version}` });
  expect(quietly("log", ["--lane=release", "--tag"]).text).toBe(`v${version}`);
  expect(quietly("log", ["--lane=beta", "--tag"]).text).toBe(laneTag(version, "beta", tags));
});

it("--check exits 1 with the lane's refusals listed, and 0 with none", () => {
  const content = contentState();
  const beta = laneProblems("beta", content, releaseContentProblems, null);
  const { code, text } = quietly("error", ["--lane=beta", "--check"]);
  expect(code).toBe(beta.length ? 1 : 0);
  for (const problem of beta) expect(text).toContain(`  - ${problem}`);
  const release = laneProblems("release", content, releaseContentProblems, promoteState(content.tocVersion));
  expect(quietly("error", ["--lane=release", "--check"]).code).toBe(release.length ? 1 : 0);
});

it("the files players get at a ref are the release zip's: the TOC and what it loads, never scripts or docs", () => {
  const blobs = shippedBlobs("HEAD");
  expect(blobs.get("Vanguard.toc")).toMatch(/^[0-9a-f]{40}$/);
  expect(blobs.has("Core/Theme.lua")).toBe(true);
  for (const file of ["scripts/release-lane.mjs", "docs/CHANGELOG.md", "docs/smoke-results.json", "package.json"]) expect(blobs.has(file), file).toBe(false);
  expect(shippedChanges(blobs, shippedBlobs("HEAD"))).toEqual([]);
});

it("the promotion state names the newest beta and the files that differ between it and HEAD", () => {
  const refs = { "v9.9.9-beta2": new Map([["Core/A.lua", "1"]]), HEAD: new Map([["Core/A.lua", "2"], ["Core/B.lua", "3"]]) };
  const before = [entry("2.1", "9.9.9", "pass")];
  const git = {
    // A ref's shipped files, TEST-ONLY.
    blobs: (ref) => refs[ref],
    // The ledger at the beta's tag, TEST-ONLY.
    ledger: (ref) => (ref === "v9.9.9-beta2" ? before : null),
  };
  const state = promoteState("9.9.9", ["v9.9.9-beta1", "v9.9.9-beta2"], git);
  expect(state).toMatchObject({ version: "9.9.9", beta: "v9.9.9-beta2", changed: ["Core/A.lua", "Core/B.lua"], ledgerAtBeta: before });
  expect(Array.isArray(state.ledger)).toBe(true);
  expect(promoteState("9.9.9", [])).toMatchObject({ beta: null, changed: [], ledgerAtBeta: [] });
});

it("the ledger as a ref has it is read from git, and a ref without one has none", () => {
  expect(ledgerAt("HEAD").length).toBeGreaterThan(0);
  expect(ledgerAt("HEAD")[0]).toHaveProperty("step");
  expect(ledgerAt("refs/tags/TEST-ONLY-no-such-tag")).toEqual([]);
});
