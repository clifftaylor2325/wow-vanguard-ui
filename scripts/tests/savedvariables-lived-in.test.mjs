// savedvariables-lived-in: a lived-in player's SavedVariables (scripts/fixtures/savedvariables/lived-in, made from
// a release by scripts/savedvariables-fixture.mjs --lived-in: every setting off its default, three profiles, a
// profile per talent group, movers placed, long lists, an alt on Retail on another realm) load into today's
// addon with no error, no setting silently reset and no profile lost, and save back a file today's addon reads
// the same.

import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { FOREVER_CLIENT, RETAIL_CLIENT, createAddon } from "../lib/lua-harness.mjs";
import { root } from "../check-zip.mjs";
import { SERIALIZE_SV } from "../lib/sv-serialize.mjs";
import { ALT } from "../lib/sv-lived-in.mjs";
import { loggedIn } from "./helpers.mjs";

const DIR = path.join(root, "scripts/fixtures/savedvariables/lived-in");
const VERSIONS = fs.readdirSync(DIR).filter((f) => f.endsWith(".lua")).map((f) => f.slice(0, -4));

// A fixture's source.
const source = (version) => fs.readFileSync(path.join(DIR, `${version}.lua`), "utf8");

// The tables a SavedVariables text holds, read back as plain values.
function tables(text) {
  const addon = createAddon({});
  addon.eval(`VanguardDB, VanguardCharDB = nil, nil\n${text}`);
  return addon.eval("return { db = VanguardDB, char = VanguardCharDB }");
}

// Logs in on a saved text as one client, plays a moment (running `play`, Lua, when given) and logs out; returns
// the addon, its errors and what it saved.
function session(text, client, before = "", play = "") {
  const addon = loggedIn(before, { firstRun: true, savedVariables: text, client });
  addon.advance(2);
  if (play) addon.eval(play);
  const errors = addon.eval("local out = {} for i, e in ipairs(ns.errors) do out[i] = tostring(e.message or e.text or e[1] or e) end return { #out, table.concat(out, \" | \") }");
  addon.fire("PLAYER_LOGOUT");
  return { addon, errors, saved: addon.eval(SERIALIZE_SV) };
}

// Every leaf under a value as "path = value", for a diff that names what changed.
function leaves(value, at = "", out = new Map()) {
  if (value === null || typeof value !== "object") return out.set(at, value);
  for (const [k, v] of Object.entries(value)) leaves(v, `${at}.${k}`, out);
  return out;
}

// The settings today's addon drops on purpose: the retired modules' (Core/DB.lua RETIRED_MODULES), and the
// count of sessions the bug log keeps (Core/BugLog.lua), which every login moves on.
const DROPPED = /\.(PetStable|Legacy|BossDocks)(\.|$)|^\.db\.bugLog\.sessions$/;
// Settings an upgrade changed on purpose: each profile's corners, square in every file saved before the style guide,
// became rounded once (Core/Theme.lua roundedByDefault).
const CHANGED = /\.theme\.corners$/;
// Settings an upgrade moved, old path -> new path (Modules/Tooltips.lua: itemID became ids after 0.9.3).
const MOVED = [[/\.Tooltips\.itemID$/, ".Tooltips.ids"]];

// Where a leaf's value lives in today's file: its own path, or the one an upgrade moved it to.
const movedTo = (at) => MOVED.reduce((to, [from, now]) => to.replace(from, now), at);

// The leaves of `before` that `after` changed or dropped (a key `after` adds is a new default, not a loss; CHANGED is
// changed on purpose). A
// moved setting may still sit at its old path: a profile nobody has loaded since is upgraded when one does.
function lost(before, after) {
  const now = leaves(after);
  // True when a leaf's value is at neither its own path nor the one it moved to, and its module is not retired.
  const changed = ([at, v]) => !DROPPED.test(at) && !CHANGED.test(at) && now.get(at) !== v && now.get(movedTo(at)) !== v;
  return [...leaves(before)].filter(changed).map(([at, v]) => `${at}: ${JSON.stringify(v)} -> ${JSON.stringify(now.get(movedTo(at)))}`);
}

// Every profile's settings, the characters the account file knows, this character's profile picks and its
// lists: what a player would miss.
const kept = (t) => ({
  profiles: t.db.profiles,
  account: { chars: Object.keys(t.db.guard.chars).sort(), inventory: Object.keys(t.db.inventory).sort() },
  char: { profile: t.char.profile, ownProfile: t.char.ownProfile, specProfiles: t.char.specProfiles, sellList: t.char.sellList, stockList: t.char.stockList },
});

for (const version of VERSIONS) {
  it(`${version}'s lived-in file loads on Forever with no error and every profile kept`, () => {
    const { errors, saved } = session(source(version), FOREVER_CLIENT);
    expect(errors).toEqual([0, ""]);
    expect(Object.keys(tables(saved).db.profiles).sort()).toEqual(["Default", "Healer", "Raid"]);
  });

  it(`${version}'s lived-in file keeps every setting, pick and list on Forever`, () => {
    const before = tables(source(version));
    const { saved } = session(source(version), FOREVER_CLIENT);
    expect(lost(kept(before), kept(tables(saved)))).toEqual([]);
  });

  it(`${version}'s lived-in file saved by today's addon reads the same on Forever`, () => {
    const once = session(source(version), FOREVER_CLIENT).saved;
    const twice = session(once, FOREVER_CLIENT).saved;
    expect(lost(tables(once), tables(twice))).toEqual([]);
    expect(lost(tables(twice), tables(once))).toEqual([]);
  });

  it(`${version}'s lived-in file loads the second talent group's profile with every setting kept`, () => {
    const before = tables(source(version));
    const { addon, errors, saved } = session(source(version), FOREVER_CLIENT, "__wfgWorld.specGroup = 2");
    expect(errors).toEqual([0, ""]);
    expect(addon.eval("return { ns.ProfileName(), VanguardCharDB.ownProfile }")).toEqual(["Healer", "Raid"]);
    expect(lost(kept(before), kept(tables(saved)))).toEqual(['.char.profile: "Raid" -> "Healer"']);
  });

  it(`${version}'s lived-in profiles each come back whole from a profile string`, () => {
    const addon = createAddon({ savedVariables: source(version) });
    for (const name of ["Default", "Raid", "Healer"]) {
      const back = addon.eval(`local scope, t = ns.Serialize.Decode(ns.Serialize.Encode("profile", VanguardDB.profiles.${name})) return { scope, t }`);
      expect(back[0]).toBe("profile");
      expect(lost(addon.eval(`return VanguardDB.profiles.${name}`), back[1]), name).toEqual([]);
    }
  });

  it(`${version}'s lived-in file, its account file lost, restores the character's profile whole from its backup`, () => {
    const before = tables(source(version)).db.profiles.Raid;
    const lostAccount = session(`${source(version)}\nVanguardDB = nil\n`, FOREVER_CLIENT, "", "ns.SettingsGuard.Restore()");
    expect(lostAccount.errors).toEqual([0, ""]);
    const { addon, errors, saved } = session(lostAccount.saved, FOREVER_CLIENT);
    expect(errors).toEqual([0, ""]);
    expect(addon.eval("return ns.ProfileName()")).toBe("Raid");
    expect(lost(before, tables(saved).db.profiles.Raid)).toEqual([]);
  });

  // The test above restores from the backup the release wrote into the fixture; this one from the backup today's
  // addon writes at logout (Core/SettingsGuard.lua), so a backup writer that drops a part (the positions) is caught.
  it(`${version}'s lived-in file saved by today's addon, its account file then lost, restores positions and settings from today's backup`, () => {
    const played = session(source(version), FOREVER_CLIENT);
    const before = tables(played.saved).db.profiles.Raid;
    expect(Object.keys(before.positions ?? {}).length, "the lived-in profile has placed frames").toBeGreaterThan(0);
    const lostAccount = session(`${played.saved}\nVanguardDB = nil\n`, FOREVER_CLIENT, "", "ns.SettingsGuard.Restore()");
    expect(lostAccount.errors).toEqual([0, ""]);
    const { addon, saved } = session(lostAccount.saved, FOREVER_CLIENT);
    expect(addon.eval("return ns.ProfileName()")).toBe("Raid");
    expect(lost(before, tables(saved).db.profiles.Raid)).toEqual([]);
  });

  it(`${version}'s lived-in file loads on Retail for the alt with no error and every profile kept`, () => {
    const text = `${source(version)}\nVanguardCharDB = nil\n`;
    const { errors, saved } = session(text, RETAIL_CLIENT, ALT);
    expect(errors).toEqual([0, ""]);
    const after = tables(saved);
    expect(lost(tables(text).db.profiles, after.db.profiles)).toEqual([]);
  });
}
