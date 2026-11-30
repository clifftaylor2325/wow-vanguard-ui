#!/usr/bin/env node
// Writes scripts/fixtures/savedvariables/<version>.lua: the SavedVariables a released version of
// Vanguard writes, from that version's own code. It fetches the tag v<version>, unpacks it into a
// scratch folder, logs it in once in its own TEST-ONLY harness (setup finished, every module on),
// unlocks and locks the frames, logs out, and prints VanguardDB and VanguardCharDB as Lua source.
// scripts/tests/savedvariables.test.mjs loads every fixture into today's addon on both clients.
//
//   node scripts/savedvariables-fixture.mjs 0.9.3 [0.9.2 ...]
//
// With --lived-in it writes scripts/fixtures/savedvariables/lived-in/<version>.lua instead: three sessions of
// that version (scripts/lib/sv-lived-in.mjs): the first moves every setting off its default and adds profiles,
// movers and long lists, the second is an alt on Retail on another realm, the third the first character again.
//
//   node scripts/savedvariables-fixture.mjs --lived-in 0.9.9 [0.9.4 ...]

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { root } from "./check-zip.mjs";
import { SERIALIZE_SV } from "./lib/sv-serialize.mjs";
import { ALT, LIVED_IN, PROFILES } from "./lib/sv-lived-in.mjs";

const OUT = "scripts/fixtures/savedvariables";

// The script run inside the unpacked version: its own harness, one login, the tables as Lua. seed is the account
// file's version line, empty for a release from before Core/DB.lua kept a version (a real player's file has none).
const run = (seed) => `
import { createAddon } from "./scripts/lib/lua-harness.mjs";
const addon = createAddon({ savedVariables: "VanguardDB = { ${seed}profiles = {}, setupDone = true }\\nVanguardCharDB = {}\\n" });
addon.login();
addon.slash("unlock"); addon.slash("lock"); addon.advance(2);
addon.fire("PLAYER_LOGOUT");
process.stdout.write(addon.eval(${JSON.stringify(SERIALIZE_SV)}));`;

// The lived-in run: four sessions of the version, each one's tables handed to the next as the game would. The
// first moves the settings off their defaults; the second is the alt; the third, after a load has upgraded what
// the first wrote, makes the profiles and picks Raid; the fourth loads Raid.
const LIVED_IN_RUN = `
import { createAddon, RETAIL_CLIENT } from "./scripts/lib/lua-harness.mjs";
const SV = ${JSON.stringify(SERIALIZE_SV)};
const split = (sv) => { const at = sv.indexOf("\\nVanguardCharDB = "); return [sv.slice(0, at), sv.slice(at + 1)]; };
const play = (savedVariables, { client = "", before = "", lua = "" } = {}) => {
  const addon = createAddon({ client, savedVariables });
  if (before) addon.eval(before);
  addon.login(); addon.slash("unlock"); addon.slash("lock"); addon.advance(2);
  if (lua) { addon.eval(lua); addon.advance(2); }
  addon.fire("PLAYER_LOGOUT");
  return split(addon.eval(SV));
};
const [account1, mine1] = play("VanguardDB = { __SEED__profiles = {}, setupDone = true }\\nVanguardCharDB = {}\\n", { lua: ${JSON.stringify(LIVED_IN)} });
const [account2] = play(account1 + "\\nVanguardCharDB = nil\\n", { client: RETAIL_CLIENT, before: ${JSON.stringify(ALT)} });
const [account3, mine3] = play(account2 + "\\n" + mine1, { lua: ${JSON.stringify(PROFILES)} });
const [account4, mine4] = play(account3 + "\\n" + mine3);
process.stdout.write(account4 + "\\n" + mine4);`;

// The lived-in run for a version whose account file starts with `seed`.
const runLivedIn = (seed) => LIVED_IN_RUN.replace("__SEED__", seed);

// The released tree of a version in a scratch folder, sharing this clone's node_modules.
function unpack(version, scratch) {
  execFileSync("git", ["fetch", "-q", "origin", "tag", `v${version}`], { cwd: root });
  const dir = path.join(scratch, version);
  fs.mkdirSync(dir, { recursive: true });
  execFileSync("sh", ["-c", `git archive v${version} | tar -x -C "${dir}"`], { cwd: root });
  fs.symlinkSync(path.join(root, "node_modules"), path.join(dir, "node_modules"));
  return dir;
}

// The version line a tag's account file starts with: none when its Core/DB.lua has no DB_VERSION.
function seedVersion(dir) {
  const hasVersion = /^local DB_VERSION = \d+/m.test(fs.readFileSync(path.join(dir, "Core/DB.lua"), "utf8"));
  return hasVersion ? "version = 2, " : "";
}

// The fixture's text: a header saying what made it, then the tables.
function fixture(version, lua) {
  const head = [
    `-- TEST-ONLY SavedVariables as Vanguard ${version} wrote them: the released v${version} logged in once in its own`,
    "-- harness (setup finished, every module on), unlocked and locked, then logged out. Made by",
    "-- scripts/savedvariables-fixture.mjs; never edit by hand. Loaded by scripts/tests/savedvariables.test.mjs.",
  ];
  return `${head.join("\n")}\n${lua}`;
}

// The lived-in fixture's text: a header saying what made it, then the tables.
function livedInFixture(version, lua) {
  const head = [
    `-- TEST-ONLY SavedVariables of a lived-in player on Vanguard ${version}: the released v${version} in its own harness,`,
    "-- four sessions (every setting off its default, movers placed, long lists; an alt on Retail on another",
    "-- realm; three profiles, Raid picked, a profile per talent group; Raid loaded). Made by scripts/savedvariables-fixture.mjs",
    "-- --lived-in from scripts/lib/sv-lived-in.mjs; never edit by hand. Loaded by scripts/tests/savedvariables-lived-in.test.mjs.",
  ];
  return `${head.join("\n")}\n${lua}`;
}

// Writes one version's fixture (the lived-in one with livedIn).
function write(version, scratch, livedIn) {
  const dir = unpack(version, scratch);
  fs.writeFileSync(path.join(dir, "fixture-run.mjs"), (livedIn ? runLivedIn : run)(seedVersion(dir)));
  const lua = execFileSync(process.execPath, ["fixture-run.mjs"], { cwd: dir, encoding: "utf8", maxBuffer: 1 << 26 });
  const out = livedIn ? path.join(OUT, "lived-in", `${version}.lua`) : path.join(OUT, `${version}.lua`);
  fs.mkdirSync(path.dirname(path.join(root, out)), { recursive: true });
  fs.writeFileSync(path.join(root, out), (livedIn ? livedInFixture : fixture)(version, lua));
  console.log(`wrote ${out}`);
}

const args = process.argv.slice(2);
const livedIn = args[0] === "--lived-in";
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "vg-svfixture-"));
try {
  for (const version of livedIn ? args.slice(1) : args) write(version, scratch, livedIn);
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
}
