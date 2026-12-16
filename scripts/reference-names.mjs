#!/usr/bin/env node
// Writes Core/ReferenceNames.lua: the names Test mode's reference run asks the game about
// (Core/TestModeReference.lua; rules in scripts/lib/reference-names.mjs). scripts/tests/reference.test.mjs fails
// when the addon starts or stops naming a call or an event, or the test client's widget list changes; run this again:
//
//   node scripts/reference-names.mjs            say whether the file is up to date
//   node scripts/reference-names.mjs --write    write it
//   node scripts/reference-names.mjs --asks     print the read-only calls the run asks with nothing, one a line

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createAddon, root, tocFiles } from "./lib/lua-harness.mjs";
import { NAMES_FILE, namesFile, referenceNames } from "./lib/reference-names.mjs";

export const DIGEST = "scripts/fixtures/forever-api-docs.json";

// Every function the test client has that the addon did not define, as the addon would name it: a global by its
// name, a member of a global table as "Table.member".
const CLIENT_FUNCTIONS = `
local type, out = __wfgRawType, {}
local function addonMade(fn)
  local src = debug.getinfo(fn, "S").source
  return src:sub(1, 6) == "@Core/" or src:sub(1, 9) == "@Modules/" or src:sub(1, 6) == "@Libs/"
end
local function members(space, t)
  for key, fn in pairs(t) do
    if type(key) == "string" and type(fn) == "function" and not addonMade(fn) then out[#out + 1] = space .. "." .. key end
  end
end
for name, value in pairs(_G) do
  if type(name) == "string" and type(value) == "function" and not addonMade(value) then out[#out + 1] = name end
  if type(name) == "string" and type(value) == "table" and rawget(value, "__id") == nil and value ~= _G then members(name, value) end
end
return out`;

// The test client's widget list (scripts/lib/wow-widget-api.lua) as plain lists: { methods = { [kind] = names },
// scripts = { [kind] = names }, backdrop = names }. A method set sits behind a proxy (wow-stub.lua's watched).
const CLIENT_WIDGETS = `
local function listed(set)
  local names, meta = {}, getmetatable(set)
  for name in pairs(meta and meta.__index or set) do names[#names + 1] = name end
  return names
end
local function byKind(sets)
  local out = {}
  for kind, set in pairs(sets) do out[kind] = listed(set) end
  return out
end
local api = __wfgWidgetApi
return { methods = byKind(api.methods), scripts = byKind(api.scripts), backdrop = listed(api.backdrop) }`;

// The addon's own Lua as the TOC loads it on WoW Forever, the generated file left out.
export function addonSource() {
  const files = tocFiles("forever").filter((file) => /^(Core|Modules)\//.test(file) && file !== NAMES_FILE);
  return files.map((file) => fs.readFileSync(path.join(root, file), "utf8")).join("\n");
}

// What the test client has, from a full login on WoW Forever: { functions, listened, widgets }.
export function clientFacts() {
  const addon = createAddon({ savedVariables: "VanguardDB = { version = 2, profiles = {}, setupDone = true }\nVanguardCharDB = {}\n" });
  addon.login();
  // A Lua list as a JS one (an empty Lua table comes back as an object).
  const list = (lua) => [addon.eval(lua)].flat().filter((name) => typeof name === "string");
  return { functions: list(CLIENT_FUNCTIONS), listened: list("return __wfgWorld.addonEvents()"), widgets: addon.eval(CLIENT_WIDGETS) };
}

// The generated file's text as the checkout stands.
export function currentNames() {
  const digest = JSON.parse(fs.readFileSync(path.join(root, DIGEST), "utf8"));
  return referenceNames(addonSource(), digest, clientFacts());
}

// Says whether the file is up to date, writes it, or prints the asked calls.
function main() {
  const names = currentNames();
  const [text, file] = [namesFile(names), path.join(root, NAMES_FILE)];
  if (process.argv.includes("--asks")) return console.log(names.asks.join("\n"));
  if (process.argv.includes("--write")) return fs.writeFileSync(file, text), console.log(`wrote ${NAMES_FILE}`);
  const same = fs.existsSync(file) && fs.readFileSync(file, "utf8") === text;
  console.log(same ? `${NAMES_FILE} is up to date` : `${NAMES_FILE} is out of date: run node scripts/reference-names.mjs --write`);
  process.exitCode = same ? 0 : 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
