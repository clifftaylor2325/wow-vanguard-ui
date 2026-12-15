// Tests for the weekly download counts (scripts/lib/download-counts.mjs, scripts/download-counts.mjs). TEST-ONLY
// answers in the shapes GitHub's releases list and the CurseForge API give; nothing here reaches the network.

import { afterEach, expect, it, vi } from "vitest";
import { ownProjectId, report } from "./download-counts.mjs";
import { countsReport, curseforgeRows, releaseRows, watchedIds } from "./lib/download-counts.mjs";

// Seven TEST-ONLY releases, newest first: v7 with two files, v6 with none, the rest with one.
const RELEASES = [7, 6, 5, 4, 3, 2, 1].map((n) => ({ tag_name: `v0.0.${n}`, assets: n === 6 ? [] : [{ download_count: n }, ...(n === 7 ? [{ download_count: 10 }] : [])] }));

afterEach(() => vi.unstubAllGlobals());

it("the release rows are the total over every release, then the newest five, each the sum of its files", () => {
  expect(releaseRows(RELEASES)).toEqual([
    { source: "GitHub", name: "all 7 releases", count: 32 },
    { source: "GitHub", name: "v0.0.7", count: 17 },
    { source: "GitHub", name: "v0.0.6", count: 0 },
    { source: "GitHub", name: "v0.0.5", count: 5 },
    { source: "GitHub", name: "v0.0.4", count: 4 },
    { source: "GitHub", name: "v0.0.3", count: 3 },
  ]);
  expect(releaseRows([{ tag_name: "v0.0.1" }]), "a release with no assets list").toEqual([{ source: "GitHub", name: "all 1 releases", count: 0 }, { source: "GitHub", name: "v0.0.1", count: 0 }]);
});

it("a CurseForge project shows by name only when it is Vanguard's own; any other by its number", () => {
  const mods = [{ id: 1743404, name: "TEST-ONLY own", downloadCount: 880 }, { id: 42, name: "TEST-ONLY other", downloadCount: 7 }];
  expect(curseforgeRows(mods, "1743404")).toEqual([{ source: "CurseForge", name: "Vanguard", count: 880 }, { source: "CurseForge", name: "project 42", count: 7 }]);
});

it("the ids asked about are Vanguard's own, then the watched numbers, each once", () => {
  expect(watchedIds("1743404", "42, 7\n42 TEST-ONLY 1743404")).toEqual([1743404, 42, 7]);
  expect(watchedIds("1743404")).toEqual([1743404]);
});

it("the report is the day, a table of the rows, and the notes", () => {
  const text = countsReport("2026-12-15", [{ source: "GitHub", name: "v0.0.1", count: 3 }], ["TEST-ONLY note."]);
  expect(text).toBe("Download counts on 2026-12-15\n\n| Source | What | Downloads |\n| --- | --- | ---: |\n| GitHub | v0.0.1 | 3 |\n\n- TEST-ONLY note.\n");
});

it("Vanguard's own project id is read from the TOC", () => {
  expect(ownProjectId()).toMatch(/^\d+$/);
});

// A fetch answer with a JSON body and a status.
function answer(body, status = 200) {
  return {
    ok: status === 200,
    status,
    // The body, as fetch hands it over.
    json: async () => body,
  };
}

// A fetch stand-in that answers by host: GitHub's releases list, and CurseForge's mods (or a refusal).
function stubFetch(curseforgeStatus = 200) {
  const calls = [];
  vi.stubGlobal("fetch", async (url, options = {}) => {
    calls.push({ url, options });
    if (url.startsWith("https://api.github.com/")) return answer(url.endsWith("&page=1") ? RELEASES : []);
    const mods = JSON.parse(options.body).modIds.map((id) => ({ id, downloadCount: id === 42 ? 7 : 880 }));
    return answer({ data: mods }, curseforgeStatus);
  });
  return calls;
}

it("a run reads the releases with the token and CurseForge with the key, one request each", async () => {
  const calls = stubFetch();
  const env = { GITHUB_REPOSITORY: "TEST-ONLY/repo", GITHUB_TOKEN: "TEST-ONLY-token", CURSEFORGE_API_KEY: "TEST-ONLY-key", WATCHED_CURSEFORGE_IDS: "42" };
  const text = await report(env, "2026-12-15");
  expect(calls.map((c) => c.url)).toEqual(["https://api.github.com/repos/TEST-ONLY/repo/releases?per_page=100&page=1", "https://api.curseforge.com/v1/mods"]);
  expect(calls[0].options.headers.authorization).toBe("Bearer TEST-ONLY-token");
  expect(calls[1].options).toMatchObject({ method: "POST", headers: { "x-api-key": "TEST-ONLY-key" } });
  expect(JSON.parse(calls[1].options.body).modIds).toEqual([Number(ownProjectId()), 42]);
  expect(text).toContain("| GitHub | all 7 releases | 32 |\n");
  expect(text).toContain("| CurseForge | Vanguard | 880 |\n| CurseForge | project 42 | 7 |\n");
  expect(text, "the key never reaches the report").not.toContain("TEST-ONLY-key");
});

it("past a hundred releases every page is read, until one comes back short", async () => {
  const calls = [];
  // A release with one download of its one file.
  const one = (n) => ({ tag_name: `v0.0.${n}`, published_at: "2026-12-01T00:00:00Z", assets: [{ download_count: 1 }] });
  vi.stubGlobal("fetch", async (url) => {
    calls.push(url);
    return answer(Array.from({ length: url.endsWith("&page=3") ? 4 : 100 }, (_, i) => one(i)));
  });
  const text = await report({ GITHUB_REPOSITORY: "TEST-ONLY/repo" }, "2026-12-15");
  expect(calls.map((url) => url.split("&page=")[1])).toEqual(["1", "2", "3"]);
  expect(text).toContain("| GitHub | all 204 releases | 204 |\n");
});

it("without a key CurseForge is left out with a note, and a source that refuses is a note, not a failed run", async () => {
  const calls = stubFetch(403);
  const keyless = await report({ GITHUB_REPOSITORY: "TEST-ONLY/repo" }, "2026-12-15");
  expect(calls.length, "only GitHub is asked").toBe(1);
  expect(calls[0].options.headers.authorization, "no token, no header").toBeUndefined();
  expect(keyless).toContain("- CurseForge: not read (no CURSEFORGE_API_KEY secret is set).\n");
  expect(keyless).toContain("- Wago: not read");
  const refused = await report({ GITHUB_REPOSITORY: "TEST-ONLY/repo", CURSEFORGE_API_KEY: "TEST-ONLY-key" }, "2026-12-15");
  expect(refused).toContain("- CurseForge: not read (api.curseforge.com answered 403).\n");
  expect(refused).toContain("| GitHub | v0.0.7 | 17 |");
});
