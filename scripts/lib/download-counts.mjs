// The weekly download counts (.github/workflows/patch-watch.yml, its counts job; scripts/download-counts.mjs fetches):
// how many times each GitHub release's zip was downloaded, and the totals CurseForge reports for Vanguard's project
// and for any other project ids the repository variable WATCHED_CURSEFORGE_IDS lists. Another project shows by its
// id only: no other addon is named in this repository. Everything here is pure; the shapes are GitHub's releases
// list and the CurseForge API's mod object (docs.curseforge.com: data.id, data.downloadCount).

// How many of the newest releases get a row of their own.
const RELEASES_SHOWN = 5;

// How many times a release's files were downloaded.
const releaseCount = (release) => (release.assets ?? []).reduce((sum, asset) => sum + (asset.download_count ?? 0), 0);

// The rows for GitHub's releases list (newest first, as the API gives it): one for the total over every release,
// then one for each of the newest RELEASES_SHOWN. [{ source, name, count }].
export function releaseRows(releases) {
  const total = releases.reduce((sum, release) => sum + releaseCount(release), 0);
  const newest = releases.slice(0, RELEASES_SHOWN).map((release) => ({ source: "GitHub", name: release.tag_name, count: releaseCount(release) }));
  return [{ source: "GitHub", name: `all ${releases.length} releases`, count: total }, ...newest];
}

// The rows for CurseForge's mod objects: Vanguard's own project by name, any other by its id only.
export function curseforgeRows(mods, ownId) {
  return mods.map((mod) => ({ source: "CurseForge", name: String(mod.id) === String(ownId) ? "Vanguard" : `project ${mod.id}`, count: mod.downloadCount }));
}

// The project ids to ask CurseForge about: Vanguard's own first, then the watched ones (a comma or space separated
// list of numbers; anything else in it is dropped), each once.
export function watchedIds(ownId, watched = "") {
  const ids = watched.split(/[\s,]+/).filter((id) => /^\d+$/.test(id)).map(Number);
  return [...new Set([Number(ownId), ...ids])];
}

// The report as Markdown: the day, a table of the rows, then the notes (what was skipped and why).
export function countsReport(date, rows, notes = []) {
  const table = ["| Source | What | Downloads |", "| --- | --- | ---: |", ...rows.map((row) => `| ${row.source} | ${row.name} | ${row.count} |`)];
  return [`Download counts on ${date}`, "", ...table, "", ...notes.map((note) => `- ${note}`), ""].join("\n");
}
