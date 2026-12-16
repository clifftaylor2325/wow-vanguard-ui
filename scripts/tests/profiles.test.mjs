// profiles: Vanguard's real Lua in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).

import { expect, it } from "vitest";
import { RETAIL_CLIENT, createAddon } from "../lib/lua-harness.mjs";
import { luaValue } from "../lib/lua-emit.mjs";
import { CLICK_LUA, SETUP_DONE, UI_ENV, chatHas, expectErrors, isTok, loggedIn, px, setCombat } from "./helpers.mjs";
import { alphaOf, buttonOf, closeOf, escapes, insets, pressEscape, thumbOf, titleOf, titleSize } from "./dialogs.mjs";

it("profile strings", () => {
  const addon = loggedIn();
  const round = addon.eval(`
    local S = ns.Serialize
    local data = { a = 1, b = 2.5, c = -0.125, d = "quote \\" back \\\\ nl \\n tab \\t é", e = true, f = false,
      list = { 10, 20, { deep = "x" } }, [7] = "seven", fn = function() end }
    local text = S.Encode("profile", data)
    local scope, back = S.Decode(text)
    return { text = text, again = S.Encode("profile", data), scope = scope, back = back }`);
  expect(/^VG1:profile:[0-9a-f]{4}:[A-Za-z0-9+/=]+$/.test(round.text), "VG1:scope:checksum:base64").toBeTruthy();
  expect(round.text === round.again, "encoding is deterministic").toBeTruthy();
  const b = round.back;
  expect(round.scope === "profile" && b.a === 1 && b.b === 2.5 && b.c === -0.125 && b.e === true && b.f === false, "numbers and booleans round-trip").toBeTruthy();
  expect(b.d === 'quote " back \\ nl \n tab \t é', `strings with quotes, backslashes, control and UTF-8 bytes round-trip (got ${JSON.stringify(b.d)})`).toBeTruthy();
  expect(b.list[2].deep === "x" && b["7"] === "seven" && b.fn === undefined, "nested tables and number keys round-trip; functions are left out").toBeTruthy();
  // ns.Serialize.Decode on a Lua string expression: { scope, err }.
  const decode = (lua) => addon.eval(`local scope, err = ns.Serialize.Decode(${lua}) return { scope = scope, err = err }`);
  expect(/not a Vanguard/.test(decode('"hello"').err), "rejects other text").toBeTruthy();
  expect(/cut off/.test(decode(`${JSON.stringify(round.text.slice(0, -4))}`).err), "rejects a truncated string").toBeTruthy();
  const code = addon.eval(`local S = ns.Serialize local body = S.Base64("os.exit()") return "VG1:profile:" .. S.Checksum(body) .. ":" .. body`);
  expect(/can't be read/.test(decode(JSON.stringify(code)).err), "text that isn't settings (e.g. code) is refused, never run").toBeTruthy();
});
it("profile strings with a number that is not finite are refused, never decoded to infinity", () => {
  const addon = loggedIn();
  // Decodes a profile string around body (a checksum made to match): { scope, err }.
  const err = (body) => addon.eval(`local S = ns.Serialize local body = S.Base64(${JSON.stringify(body)}) local scope, err = S.Decode("VG1:profile:" .. S.Checksum(body) .. ":" .. body) return { scope = scope, err = err }`);
  expect(err('{["x"]=1e999}').err, "1e999 would be infinity").toMatch(/can't be read|unexpected/);
  expect(err('{["x"]=-1e999}').err, "so would -1e999").toMatch(/can't be read|unexpected/);
  expect(err('{["x"]=1e3}').scope, "an ordinary exponent still reads").toBe("profile");
});
it("a profile string nested deeper than Vanguard can write is refused, and the deepest one it writes reads back", () => {
  const addon = loggedIn();
  // A table nested n deep, encoded with a checksum that matches, then decoded: { scope, err }.
  const nested = (n) => addon.eval(`local S = ns.Serialize local body = S.Base64(string.rep("{[1]=", ${n}) .. "1" .. string.rep("}", ${n}))
    local scope, err = S.Decode("VG1:profile:" .. S.Checksum(body) .. ":" .. body) return { scope = scope, err = err }`);
  expect(nested(21).err, "21 tables: more than the encoder writes").toMatch(/can't be read/);
  expect(nested(20).scope, "20 tables still read").toBe("profile");
  const again = addon.eval(`local S = ns.Serialize local t = {} local at = t for _ = 1, 19 do at[1] = {} at = at[1] end at[1] = 1
    local scope, back = S.Decode(S.Encode("profile", t)) return scope`);
  expect(again, "the deepest table the encoder writes round-trips").toBe("profile");
});
it("H25-4-2 an empty table 20 below the root is refused by the encoder, as the reader refuses it", () => {
  const ok = loggedIn().eval(`local S = ns.Serialize local t = {} local at = t for _ = 1, 20 do at.x = {} at = at.x end
    local written = pcall(S.Encode, "profile", t) local deep = {} local d = deep for _ = 1, 18 do d.x = {} d = d.x end
    return { written, (S.Decode(S.Encode("profile", deep))) }`);
  expect(ok, "20 refused; 19 tables below the root, the last empty, round-trips").toEqual([false, "profile"]);
});
it("H25-4-R1 an old module string nested as deep as a profile string can be is refused, and exports keep working", () => {
  const addon = loggedIn();
  // An old-format ActionBars string around n nested tables with a value in the deepest.
  const importN = (n) => addon.eval(`local S = ns.Serialize local body = S.Base64(string.rep('{["x"]=', ${n}) .. "1" .. string.rep("}", ${n}))
    local ok, why = ns.ImportProfile("VG1:ActionBars:" .. S.Checksum(body) .. ":" .. body)
    local exported = pcall(ns.ExportProfile) return { ok and true or false, exported }`);
  expect(importN(20), "20 tables would sit one level too deep: refused, export fine").toEqual([false, true]);
  expect(importN(18), "18 tables import and still export").toEqual([true, true]);
});
it("profile strings keep big whole numbers", () => {
  const r = loggedIn().eval(`local S = ns.Serialize
    local realFormat = string.format
    string.format = function(f, ...)
      local v = ...
      if f:find("%d", 1, true) and type(v) == "number" and (math.abs(v) >= 2 ^ 31 or v ~= math.floor(v)) then error("%d of " .. v .. " is undefined on Lua 5.1") end
      return realFormat(f, ...)
    end
    local text = S.Encode("profile", { big = 2 ^ 40, neg = -(2 ^ 40), half = 2 ^ 40 + 0.5, one = 1 })
    local raw = S.Unbase64(text:match("^VG1:profile:%x%x%x%x:(.+)$"))
    local _, back = S.Decode(text)
    string.format = realFormat
    return { raw = raw, big = back.big, neg = back.neg, half = back.half, one = back.one }`);
  expect(r.raw, "whole numbers are written as plain digits").toBe('{["big"]=1099511627776,["half"]=1099511627776.5,["neg"]=-1099511627776,["one"]=1}');
  expect([r.big, r.neg, r.half, r.one], "and read back exactly").toEqual([1099511627776, -1099511627776, 1099511627776.5, 1]);
});
it("export and import", () => {
  const src = loggedIn();
  src.slash("accent ff8000");
  src.eval('ns.Profile().positions = { uf_player = { point = "TOP", relPoint = "TOP", x = 1, y = -2 } }');
  src.slash("export");
  const text = src.eval("return Vanguard_TextEdit:GetText()");
  expect(text.startsWith("VG1:profile:") && src.eval("return Vanguard_TextDialog:IsShown()"), "/vg export shows the string, selected to copy").toBeTruthy();
  const dst = loggedIn("", { client: RETAIL_CLIENT });
  dst.slash("import");
  dst.eval(`Vanguard_TextEdit:SetText(${JSON.stringify(text)}); Vanguard_TextDialog.primary:GetScript("OnClick")(Vanguard_TextDialog.primary)`);
  dst.eval('Vanguard_SafeTryDialog.import:GetScript("OnClick")(Vanguard_SafeTryDialog.import)');
  expect(dst.eval("return { VanguardCharDB.profile, VanguardCharDB.pendingProfile }"), "a whole-profile import becomes a new profile this character uses after the reload").toEqual(["Default", "Imported"]);
  expect(dst.eval("return VanguardDB.profiles.Imported.positions.uf_player.x") === 1 && dst.eval("return VanguardDB.profiles.Imported.theme.accent[1]") === 1, "with every setting").toBeTruthy();
  expect(dst.eval("return Vanguard_Question:IsShown() and Vanguard_Question.title:GetText()"), "it asks about the UI scale the profile was made at first").toBe("This profile was made at UI scale 100% on a 1920 x 1080 screen (yours: 100%). Use its UI scale?");
  dst.eval('Vanguard_Question.no:GetScript("OnClick")(Vanguard_Question.no)');
  expect(dst.eval("return Vanguard_Question:IsShown() == false and GetCVar('uiScale') == nil"), "No leaves the UI scale alone").toBe(true);
  expect(dst.eval("return Vanguard_Reload:IsShown()") && /Reload/.test(dst.eval("return Vanguard_Reload.accept.text:GetText()")), "and a reload is offered").toBeTruthy();
  dst.eval('ReloadUI = function() __reloaded = true end; Vanguard_Reload.accept:GetScript("OnClick")(Vanguard_Reload.accept)');
  expect(dst.eval("return __reloaded") === true, "Reload reloads the UI").toBeTruthy();
  const theme = src.eval('return ns.ExportProfile("theme")');
  dst.eval('ns.UseProfile("Default")');
  expect(/Imported theme settings/.test(dst.eval(`return ns.ImportProfile(${JSON.stringify(theme)})`)), "a module string imports into the active profile").toBeTruthy();
  expect(dst.eval("return VanguardDB.profiles.Default.theme.accent[1]") === 1 && dst.eval("return (VanguardDB.profiles.Default.positions or {}).uf_player") === null, "replacing only that module's settings").toBeTruthy();
  dst.clearChat();
  dst.eval('ns.AskText("x", function() end)');
  dst.slash("import");
  dst.eval('Vanguard_TextEdit:SetText("garbage"); Vanguard_TextDialog.primary:GetScript("OnClick")(Vanguard_TextDialog.primary)');
  expect(chatHas(dst, /Import failed: not a Vanguard profile string/), "a bad paste says why").toBeTruthy();
});
it("profile management", () => {
  const addon = loggedIn();
  addon.slash("profile new Raid");
  expect(addon.eval("return VanguardDB.profiles.Raid ~= nil") === true, "/vg profile new creates one").toBeTruthy();
  addon.slash("profile new Raid");
  expect(chatHas(addon, /taken or not allowed/), "names are unique").toBeTruthy();
  addon.eval("VanguardDB.profiles.Raid.theme = { accent = { 0, 1, 0 } }");
  addon.slash("profile copy Raid");
  addon.eval("Vanguard_Question.confirm:GetScript('OnClick')(Vanguard_Question.confirm)");
  expect(addon.eval("return VanguardDB.profiles.Default.theme.accent[2]") === 1, "/vg profile copy copies into the active profile").toBeTruthy();
  addon.slash("profile delete Default");
  expect(chatHas(addon, /Can't delete/), "the active profile can't be deleted").toBeTruthy();
  addon.slash("profile delete Raid");
  addon.eval("Vanguard_Question.confirm:GetScript('OnClick')(Vanguard_Question.confirm)");
  expect(addon.eval("return VanguardDB.profiles.Raid") === null, "others can").toBeTruthy();
  addon.slash("profile reset");
  expect(addon.eval("return VanguardDB.profiles.Default.theme ~= nil and Vanguard_Question:IsShown()"), "/vg profile reset asks first").toBe(true);
  addon.eval("Vanguard_Question.confirm:GetScript(\"OnClick\")(Vanguard_Question.confirm)");
  expect(addon.eval("return { VanguardDB.profiles.Default.theme == nil, VanguardDB.profiles[\"Default backup\"].theme.accent[2] }"), "then clears the active profile and keeps a copy").toEqual([true, 1]);
  addon.slash("profile bad/name");
  expect(chatHas(addon, /1-32 letters/), "profile names are checked").toBeTruthy();
});
it("/vg profile <name>: a profile's exact name wins over the verbs, so Copy Raid switches instead of copying Raid", () => {
  const addon = loggedIn();
  addon.slash("profile new Raid");
  addon.slash("profile new Copy Raid");
  addon.eval("VanguardDB.profiles.Raid.theme = { accent = { 0, 1, 0 } } VanguardDB.profiles.Default.theme = { accent = { 1, 0, 0 } }");
  addon.slash("profile Copy Raid");
  expect(addon.eval("return { ns.PendingProfileName(), VanguardDB.profiles.Default.theme.accent[1], VanguardDB.profiles.Raid.theme.accent[2] }"), "it stages Copy Raid; Default and Raid are untouched")
    .toEqual(["Copy Raid", 1, 1]);
});
// Answers the open question Yes.
const yes = (addon) => addon.eval("Vanguard_Question.confirm:GetScript('OnClick')(Vanguard_Question.confirm)");
// Answers the open question No.
const no = (addon) => addon.eval("Vanguard_Question.no:GetScript('OnClick')(Vanguard_Question.no)");
// The open question's title, or false when none shows.
const asking = (addon) => addon.eval("return Vanguard_Question:IsShown() and Vanguard_Question.title:GetText()");
it("hunt setup: /vg profile copy and delete ask first with the Profiles page's warning, and No changes nothing", () => {
  const addon = loggedIn();
  addon.slash("profile new Raid");
  addon.eval("VanguardDB.profiles.Raid.theme = { accent = { 0, 1, 0 } }");
  addon.slash("profile copy Raid");
  expect(asking(addon), "copy asks").toBe("Replaces every setting in profile Default with profile Raid's. It can't be undone.");
  no(addon);
  expect(addon.eval("return VanguardDB.profiles.Default.theme.accent[2] ~= 1"), "No leaves the profile alone").toBe(true);
  addon.slash("profile delete Raid");
  expect(asking(addon), "delete asks").toBe("Deletes profile Raid for every character on this account. It can't be undone.");
  no(addon);
  expect(addon.eval("return VanguardDB.profiles.Raid ~= nil"), "No keeps it").toBe(true);
  yes(addon);
  addon.slash("profile delete Nothing");
  expect(chatHas(addon, /Can't delete/), "a missing profile is refused without a question").toBe(true);
});
it("hunt setup: /vg profile <name> matches an existing profile in any case, an exact name wins, and a new name asks before creating", () => {
  const addon = loggedIn();
  addon.slash("profile new Raid");
  addon.slash("profile raid");
  expect(addon.eval("return { ns.PendingProfileName(), VanguardDB.profiles.raid == nil }"), "a different case switches to Raid and makes nothing").toEqual(["Raid", true]);
  addon.slash("profile new RAID");
  addon.slash("profile RAID");
  expect(addon.eval("return ns.PendingProfileName()"), "an exact match wins over the first in name order").toBe("RAID");
  addon.eval("ns.UseProfile('Default')");
  addon.slash("profile Typo");
  expect(asking(addon), "a name that matches nothing asks").toBe("Create a new profile named Typo?");
  no(addon);
  expect(addon.eval("return { VanguardDB.profiles.Typo == nil, ns.PendingProfileName() == nil }"), "No creates nothing").toEqual([true, true]);
  addon.slash("profile Typo");
  yes(addon);
  expect(addon.eval("return { VanguardDB.profiles.Typo ~= nil, ns.PendingProfileName() }"), "Yes creates it and stages it").toEqual([true, "Typo"]);
});
it("hunt setup: an old FUI1 string imports once (the second paste matches the profile it made, upgraded once) and a cut one changes nothing", () => {
  const addon = loggedIn();
  const make = 'local t = ns.Serialize.Encode("profile", { theme = { barTexture = "forever", reduceMotion = false } }):gsub("^VG1:", "FUI1:") return t';
  const text = addon.eval(make);
  // How many profiles are saved.
  const count = () => addon.eval("local n = 0 for _ in pairs(VanguardDB.profiles) do n = n + 1 end return n");
  addon.eval(`ns.ImportProfile(${JSON.stringify(text)})`);
  const after = count();
  expect(addon.eval(`local n = ns.ImportProfile(${JSON.stringify(text)}) return n`), "the same old string again uses the profile it made").toMatch(/matches profile/);
  expect(count(), "and makes no second copy").toBe(after);
  expect(addon.eval("local p for k, v in pairs(VanguardDB.profiles) do if v.theme and v.theme.barTexture == 'vanguard' then p = v end end return { p ~= nil, p.theme.reduceMotion }"), "the bar name is upgraded and a saved false stays a value").toEqual([true, false]);
  const cut = text.slice(0, text.length - 12);
  expect(addon.eval(`local a, b = ns.ImportProfile(${JSON.stringify(cut)}) return b`), "a cut string says so").toMatch(/incomplete|damaged/);
  expect(count(), "and adds nothing").toBe(after);
});
it("spec profiles", () => {
  const env = "GetSpecialization = function() return __spec end __spec = 2";
  const addon = loggedIn(env);
  addon.slash("profile new Healer");
  addon.eval('VanguardDB.profiles.Healer.theme = { accent = { 0, 1, 0 } }');
  addon.slash("spec Healer");
  expect(addon.eval("return VanguardCharDB.specProfiles[2]") === "Healer", "/vg spec maps the current spec to a profile").toBeTruthy();
  const relog = createAddon({ savedVariables: 'VanguardDB = { version = 1, profiles = { Default = {}, Healer = { theme = { accent = { 0, 1, 0 } } } } }\nVanguardCharDB = { profile = "Default", specProfiles = { [2] = "Healer" } }' });
  relog.eval(env);
  relog.login();
  expect(relog.eval("return VanguardCharDB.profile") === "Healer" && relog.eval("return select(2, ns.Theme.Accent())") === 1, "logging in as that spec uses its profile before modules load").toBeTruthy();
  relog.eval("__spec = 1; VanguardCharDB.specProfiles[1] = 'Default'");
  relog.fire("PLAYER_SPECIALIZATION_CHANGED", "player");
  expect([relog.eval("return VanguardCharDB.profile"), relog.eval("return VanguardCharDB.pendingProfile"), relog.eval("return Vanguard_Reload:IsShown()")], "changing spec stages its profile and offers a reload").toEqual(["Healer", "Default", true]);
  addon.slash("spec off");
  expect(addon.eval("return VanguardCharDB.specProfiles[2]") === null, "/vg spec off stops switching").toBeTruthy();
});
it("/vg spec reads Off in any case unless a profile is called Off (H46-24-50)", () => {
  const addon = loggedIn("GetSpecialization = function() return __spec end __spec = 2");
  addon.slash("profile new Healer");
  addon.slash("spec Healer");
  addon.slash("spec Off");
  expect(addon.eval("return VanguardCharDB.specProfiles[2]"), "Off stops switching").toBe(null);
  addon.slash("profile new Off");
  addon.slash("spec Off");
  expect(addon.eval("return VanguardCharDB.specProfiles[2]"), "a profile called Off still maps").toBe("Off");
});
it("/vg spec, profile copy and profile delete match a profile name in any case (H46-4-102)", () => {
  const addon = loggedIn("GetSpecialization = function() return __spec end __spec = 2");
  addon.slash("profile new Healer");
  addon.slash("profile new Spare");
  addon.slash("profile copy SPARE");
  expect(asking(addon), "copy found it and asks").toMatch(/with profile Spare's/);
  no(addon);
  addon.slash("profile delete spare");
  expect(asking(addon), "delete found it and asks").toMatch(/Deletes profile Spare/);
  no(addon);
  addon.slash("spec healer");
  expect(addon.eval("return VanguardCharDB.specProfiles[2]"), "spec maps the profile that exists").toBe("Healer");
  expect(addon.eval("return VanguardDB.profiles.healer"), "and makes no profile of its own").toBe(null);
});
it("copying a profile over another keeps the craft queue and cooldowns of the characters the destination had", () => {
  // A profile's craft queue holding one queued recipe for the character `key`.
  const queue = (key, name) => `CraftQueue = { on = true, chars = { ["${key}"] = { queue = { { id = 1, n = 5, name = "${name}" } }, cooldowns = {} } } }`;
  const saved = `VanguardDB.profiles = { Default = { ${queue("Alt-Realm", "Mine")} }, Main = { ${queue("Main-Realm", "Theirs")}, theme = { accent = { 1, 1, 1 } } }, Plain = { theme = {} } }`;
  const addon = loggedIn("", { savedVariables: saved });
  const chars = "local o = {} for k in pairs(VanguardDB.profiles.Default.CraftQueue.chars) do o[#o + 1] = k end table.sort(o) return o";
  addon.eval('ns.CopyProfile("Main")');
  expect(addon.eval(chars), "the destination's characters stay, the source's do not come").toEqual(["Alt-Realm"]);
  expect(addon.eval("return VanguardDB.profiles.Default.theme.accent[1]"), "the settings are the source's").toBe(1);
  addon.eval('ns.CopyProfile("Plain")');
  expect(addon.eval(chars), "a source with no craft queue: the destination's characters still stay").toEqual(["Alt-Realm"]);
  addon.eval('VanguardDB.profiles.Default.CraftQueue = nil ns.CopyProfile("Main")');
  expect(addon.eval("return VanguardDB.profiles.Default.CraftQueue.chars"), "a destination with none: the source's characters do not come").toBeNull();
});
it("a profile reset keeps the record of your own game settings and each character's craft queue", () => {
  const saved = `VanguardDB.profiles = { Default = { theme = { accent = { 1, 1, 1 } }, Bags = { applied = "1", prior = "0" }, Quiet = { camera = 2.6 }, Graphics = { undo = { graphicsQuality = 7 } }, CraftQueue = { on = true, chars = { ["Alt-Realm"] = { queue = {}, cooldowns = {} } } } } }`;
  const addon = loggedIn("", { savedVariables: saved });
  addon.eval("ns.Settings('Quiet').cameraPrior = 1.9 ns.ResetProfile()");
  const kept = addon.eval("local p = VanguardDB.profiles.Default return { VanguardDB.client.bagsPrior, p.Quiet.cameraPrior, p.Graphics.undo.graphicsQuality, p.CraftQueue.chars['Alt-Realm'] ~= nil, p.CraftQueue.on == nil, p.theme == nil or p.theme.accent == nil }");
  expect(kept, "the records stay, the settings go").toEqual(["0", 1.9, 7, true, true, true]);
});
it("profile copy, empty export and a taken import name", () => {
  const addon = loggedIn();
  // TEST-ONLY profile name that was never created.
  expect(addon.eval('return ns.CopyProfile("Missing")') === false, "copying a profile that does not exist does nothing").toBeTruthy();
  expect(addon.eval("return ns.CopyProfile(ns.ProfileName())") === false, "copying a profile onto itself does nothing").toBeTruthy();
  // TEST-ONLY module name with nothing saved.
  const empty = addon.eval('local text, err = ns.ExportProfile("NoSuchModule") return { missing = text == nil, err = err }');
  expect(empty.missing === true && /nothing saved for NoSuchModule/.test(empty.err), "exporting a module with no saved table says so").toBeTruthy();
  const imported = addon.eval(`
    local text = ns.ExportProfile()
    -- The profile changes after the export, so the string matches no profile here.
    ns.Theme.Settings().reduceMotion = not ns.Theme.Settings().reduceMotion
    -- TEST-ONLY profile already named Imported, so the next import is "Imported 2".
    VanguardDB.profiles.Imported = {}
    return ns.ImportProfile(text)
  `);
  expect(/Imported 2/.test(imported) && addon.eval("return VanguardCharDB.pendingProfile") === "Imported 2", "a second whole-profile import takes the next free name").toBeTruthy();
});
it("a profile string with an unterminated quote", () => {
  const addon = loggedIn();
  const err = addon.eval(`
    local S = ns.Serialize
    -- TEST-ONLY profile body whose string never closes.
    local body = S.Base64('{["a"]="unterminated')
    local text = "VG1:profile:" .. S.Checksum(body) .. ":" .. body
    local _, why = S.Decode(text)
    return why
  `);
  expect(/can't be read/.test(err), "an unterminated string inside a profile string is refused").toBeTruthy();
});
// TEST-ONLY saved variables: Raid has its own accent, Default does not; a switch to Raid was staged last session.
const STAGED = 'VanguardDB = { version = 1, profiles = { Default = {}, Raid = { theme = { accent = { 0, 1, 0 } } } } }\nVanguardCharDB = { profile = "Default", pendingProfile = "Raid" }';
it("a staged profile switch applies at the next load, and until then the running profile is the one edited", () => {
  const addon = loggedIn();
  addon.slash("profile new Raid");
  const before = addon.eval("local t = ns.Settings('theme') return { t == ns.Profile().theme, ns.ProfileName() }");
  addon.slash("profile Raid");
  expect(addon.eval("return { ns.ProfileName(), ns.SelectedProfileName(), ns.PendingProfileName(), ns.Settings('theme') == ns.Profile().theme, Vanguard_Reload:IsShown() }"), "staging changes neither the running profile nor its cached tables, and offers the reload")
    .toEqual(["Default", "Raid", "Raid", true, true]);
  addon.slash("accent ff8000");
  expect(addon.eval("return { VanguardDB.profiles.Default.theme ~= nil, VanguardDB.profiles.Raid.theme == nil }"), "an accent change lands in the profile on screen, not the staged one").toEqual([true, true]);
  expect(before, "the cache held the running profile before staging").toEqual([true, "Default"]);
  addon.clearChat();
  addon.slash("profile");
  expect(chatHas(addon, /Profile: Default; Raid after a reload {3}\(all: Default, Raid\)/), "/vg profile says what comes after the reload").toBeTruthy();
  addon.slash("profile Default");
  expect([addon.eval("return ns.PendingProfileName()"), chatHas(addon, /already uses profile Default/)], "choosing the running profile again takes the switch back").toEqual([null, true]);
  const next = createAddon({ savedVariables: STAGED });
  next.login();
  expect(next.eval("return { VanguardCharDB.profile, VanguardCharDB.pendingProfile == nil, ns.ProfileName(), ns.SelectedProfileName(), (select(2, ns.Theme.Accent())) }"), "the next load applies it, clears it, and modules get the staged profile's tables")
    .toEqual(["Raid", true, "Raid", "Raid", 1]);
  expect(next.eval("return ns.Settings('theme') == VanguardDB.profiles.Raid.theme"), "the settings cache hands out the new profile's tables").toBe(true);
});
it("a staged profile that no longer exists is dropped when it would be applied", () => {
  const addon = createAddon({ savedVariables: 'VanguardDB = { version = 1, profiles = { Default = {} } }\nVanguardCharDB = { profile = "Default", pendingProfile = "Gone" }' });
  addon.login();
  expect(addon.eval("return { ns.ProfileName(), VanguardDB.profiles.Gone == nil, VanguardCharDB.pendingProfile == nil }"), "the character keeps its profile, and the deleted one isn't made again empty").toEqual(["Default", true, true]);
});
it("the profile the next reload loads can't be deleted, though a staged pick differs from it", () => {
  const addon = createAddon({ savedVariables: 'VanguardDB = { version = 1, profiles = { Default = {}, Healer = {}, Other = {} } }\nVanguardCharDB = { profile = "Default", specProfiles = { [2] = "Healer" } }' });
  addon.eval("GetSpecialization = function() return __spec end __spec = 2");
  addon.login();
  addon.eval("__spec = 1 VanguardCharDB.specProfiles[1] = 'Default' VanguardCharDB.pendingProfile = 'Other'");
  expect(addon.eval("return ns.LoadingProfileName()"), "the spec's profile wins over the staged pick at login").toBe("Default");
  expect(addon.eval("return ns.DeleteProfile('Default')"), "ns.DeleteProfile refuses it").toBe(false);
  addon.slash("profile delete Default");
  expect([chatHas(addon, /Can't delete/), addon.eval("return VanguardDB.profiles.Default ~= nil")], "and so does /vg profile delete").toEqual([true, true]);
});
it("the spec change events stage the spec's profile, whatever they pass", () => {
  const env = "GetSpecialization = function() return __spec end __spec = 2";
  const addon = createAddon({ savedVariables: 'VanguardDB = { version = 1, profiles = { Default = {}, Healer = {} } }\nVanguardCharDB = { profile = "Default", specProfiles = { [2] = "Healer" } }' });
  addon.eval(env);
  addon.login();
  expect(addon.eval("return { VanguardCharDB.profile, VanguardCharDB.pendingProfile == nil }"), "login applies the spec's profile at once").toEqual(["Healer", true]);
  addon.eval("__spec = 1 VanguardCharDB.specProfiles[1] = 'Default'");
  addon.fire("PLAYER_SPECIALIZATION_CHANGED", "target");
  expect(addon.eval("return VanguardCharDB.pendingProfile"), "another unit's spec change is ignored").toBe(null);
  addon.fire("ACTIVE_TALENT_GROUP_CHANGED", 1, 2);
  expect([addon.eval("return VanguardCharDB.pendingProfile"), addon.eval("return Vanguard_Reload:IsShown()")], "ACTIVE_TALENT_GROUP_CHANGED passes group numbers and still stages the profile").toEqual(["Default", true]);
  addon.eval("__spec = 2");
  addon.fire("ACTIVE_TALENT_GROUP_CHANGED", 2, 1);
  expect(addon.eval("return VanguardCharDB.pendingProfile"), "changing back to the running profile's spec takes the switch back").toBe(null);
});
it("swapping back to a spec with no profile of its own takes back the switch another spec staged", () => {
  const addon = createAddon({ savedVariables: 'VanguardDB = { version = 1, setupDone = true, profiles = { Default = {}, Heal = {}, Picked = {} } }\nVanguardCharDB = { profile = "Default", setupDone = true, specProfiles = { [2] = "Heal" } }' });
  addon.eval("GetSpecialization = function() return __spec end __spec = 1");
  addon.login();
  addon.eval("__spec = 2");
  addon.fire("PLAYER_SPECIALIZATION_CHANGED", "player");
  expect(addon.eval("return VanguardCharDB.pendingProfile"), "spec 2 stages its profile").toBe("Heal");
  addon.eval("__spec = 1");
  addon.fire("PLAYER_SPECIALIZATION_CHANGED", "player");
  expect(addon.eval("return VanguardCharDB.pendingProfile"), "spec 1 uses the character's profile again").toBe(null);
  addon.eval("ns.UseProfile('Picked')");
  addon.fire("PLAYER_SPECIALIZATION_CHANGED", "player");
  expect(addon.eval("return VanguardCharDB.pendingProfile"), "a profile the player picked stays staged").toBe("Picked");
});
it("a staged hand pick of another spec's profile survives a swap there and back, and a spec event in the same spec", () => {
  const sv = 'VanguardDB = { version = 2, setupDone = true, profiles = { Default = {}, Heal = { modules = { Bags = false } } } }\nVanguardCharDB = { profile = "Default", setupDone = true, specProfiles = { [2] = "Heal" } }';
  const addon = createAddon({ savedVariables: sv });
  addon.eval("GetSpecialization = function() return __spec end __spec = 1");
  addon.login();
  addon.eval("ns.PickProfile('Heal')");
  addon.fire("PLAYER_SPECIALIZATION_CHANGED", "player");
  expect(addon.eval("return VanguardCharDB.pendingProfile"), "the same spec again keeps the pick").toBe("Heal");
  addon.eval("__spec = 2");
  addon.fire("PLAYER_SPECIALIZATION_CHANGED", "player");
  addon.eval("__spec = 1");
  addon.fire("PLAYER_SPECIALIZATION_CHANGED", "player");
  expect(addon.eval("return { VanguardCharDB.pendingProfile, VanguardCharDB.ownProfile }"), "a swap there and back keeps it").toEqual(["Heal", "Heal"]);
});
it("H46-4-50 a staged hand pick survives a swap to a spec with its own profile and back to one with none", () => {
  const sv = 'VanguardDB = { version = 2, setupDone = true, profiles = { Default = {}, Mine = { theme = { accent = { 0.9, 0.1, 0.1, 1 } } }, Heal = { modules = { Bags = false } } } }\nVanguardCharDB = { profile = "Default", setupDone = true, specProfiles = { [2] = "Heal" } }';
  const addon = createAddon({ savedVariables: sv });
  addon.eval("GetSpecialization = function() return __spec end __spec = 1");
  addon.login();
  addon.eval("ns.PickProfile('Mine')");
  addon.eval("__spec = 2");
  addon.fire("PLAYER_SPECIALIZATION_CHANGED", "player");
  expect(addon.eval("return VanguardCharDB.pendingProfile"), "spec 2 stages its own profile").toBe("Heal");
  addon.eval("__spec = 1");
  addon.fire("PLAYER_SPECIALIZATION_CHANGED", "player");
  expect(addon.eval("return { VanguardCharDB.pendingProfile, ns.LoadingProfileName() }"), "back in spec 1 the hand pick is staged again").toEqual(["Mine", "Mine"]);
});
it("H46-4-R1 /vg profile copy writes into the profile its question named, though a spec change moved the loading profile", () => {
  const sv = 'VanguardDB = { version = 2, setupDone = true, profiles = { Default = {}, Heal = { theme = { accent = { 0, 1, 0 } } }, Src = { theme = { accent = { 0, 0, 1 } } } } }\nVanguardCharDB = { profile = "Default", setupDone = true, specProfiles = { [2] = "Heal" } }';
  const addon = createAddon({ savedVariables: sv });
  addon.eval("GetSpecialization = function() return __spec end __spec = 1");
  addon.login();
  addon.slash("profile copy Src");
  expect(addon.eval("return Vanguard_Question.title:GetText()"), "it asks about Default").toContain("profile Default with profile Src's");
  addon.eval("__spec = 2");
  addon.fire("PLAYER_SPECIALIZATION_CHANGED", "player");
  addon.eval("Vanguard_Question.confirm:GetScript('OnClick')(Vanguard_Question.confirm)");
  expect(addon.eval("return { VanguardDB.profiles.Default.theme.accent[3], VanguardDB.profiles.Heal.theme.accent[3] }"), "Default took Src's, Heal is untouched").toEqual([1, 0]);
});
// A character on Default whose spec 2 uses Heal (a module switch that differs when `waits`), logged in as spec 1.
function offerCharacter(waits) {
  const heal = waits ? "{ modules = { Bags = false } }" : "{}";
  const sv = `VanguardDB = { version = 2, setupDone = true, profiles = { Default = {}, Heal = ${heal} } }\nVanguardCharDB = { profile = "Default", setupDone = true, specProfiles = { [2] = "Heal" } }`;
  const addon = createAddon({ savedVariables: sv });
  addon.eval("GetSpecialization = function() return __spec end __spec = 1");
  addon.login();
  return addon;
}
for (const waits of [false, true]) {
  it(`swapping back takes the spec's reload offer back${waits ? " (it named what waits)" : ""}`, () => {
    const addon = offerCharacter(waits);
    addon.eval("__spec = 2");
    addon.fire("PLAYER_SPECIALIZATION_CHANGED", "player");
    expect(addon.eval("return Vanguard_Reload:IsShown()"), "spec 2 offers it").toBe(true);
    addon.eval("__spec = 1");
    addon.fire("PLAYER_SPECIALIZATION_CHANGED", "player");
    expect(addon.eval("return Vanguard_Reload:IsShown()"), "spec 1 withdraws it").toBe(false);
  });
}
it("swapping back leaves a reload offered for another reason up", () => {
  const addon = offerCharacter(false);
  addon.eval("__spec = 2");
  addon.fire("PLAYER_SPECIALIZATION_CHANGED", "player");
  addon.eval("ns.OfferReload('Something else changed.')");
  addon.eval("__spec = 1");
  addon.fire("PLAYER_SPECIALIZATION_CHANGED", "player");
  expect(addon.eval("return Vanguard_Reload:IsShown()"), "still up").toBe(true);
});
it("ns.WithdrawReload does nothing before any reload was offered", () => {
  const addon = offerCharacter(false);
  expect(addon.eval("ns.WithdrawReload('x') return true")).toBe(true);
});
// H46-21-51: the reload dialog's title and whether it is shown, after the Lua `steps` ran.
const reloadAfter = (steps) => {
  const addon = loggedIn();
  return addon.eval(`${steps} return { Vanguard_Reload:IsShown(), (Vanguard_Reload.title:GetText():gsub(" Reload the UI now to apply it%?", "")) }`);
};
it("H46-21-51 withdrawing a spec offer brings back the earlier reason still owed", () => {
  expect(reloadAfter("ns.OfferReload('A.') ns.OfferReload('B.') ns.WithdrawReload('B.')"), "A is offered again").toEqual([true, "A."]);
  expect(reloadAfter("ns.OfferReload('A.') ns.OfferReload('B.') ns.WithdrawReload('B.') ns.WithdrawReload('B.') ns.OfferReload('A.') ns.WithdrawReload('A.')"), "then nothing more is owed").toEqual([false, "A."]);
  expect(reloadAfter("ns.OfferReload('A.') ns.OfferReload('B.') ns.OfferReload('C.') ns.WithdrawReload('C.')")[1], "the oldest reason stays").toBe("A.");
  expect(reloadAfter("ns.OfferReload('B.') ns.WithdrawReload('B.')")[0], "an offer with nothing earlier hides").toBe(false);
  expect(reloadAfter("ns.OfferReload('A.') Vanguard_Reload:Hide() ns.OfferReload('B.') ns.WithdrawReload('B.')")[0], "a closed dialog starts clean").toBe(false);
});
it("H46-C-G5 an offer repeated for the same reason keeps the earlier one, and a withdrawn earlier reason is not offered again", () => {
  expect(reloadAfter("ns.OfferReload('A.') ns.OfferReload('B.') ns.OfferReload('B.') ns.WithdrawReload('B.')"), "A stays owed").toEqual([true, "A."]);
  expect(reloadAfter("ns.OfferReload('S.') ns.OfferReload('X.') ns.WithdrawReload('S.') ns.OfferReload('S.') ns.WithdrawReload('S.')"), "X stays, S is not offered again").toEqual([true, "X."]);
});
it("Copy here, a partial import and /vg profile copy write into the profile the reload loads, not a hand pick a spec overrides", () => {
  const sv = 'VanguardDB = { version = 2, setupDone = true, profiles = { Default = {}, Heal = { theme = { accent = { 0, 1, 0 } } }, Raid = {}, Src = { theme = { accent = { 0, 0, 1 }, reduceMotion = true } } } }\nVanguardCharDB = { profile = "Default", setupDone = true, specProfiles = { [2] = "Heal" } }';
  const addon = createAddon({ savedVariables: sv });
  addon.eval("GetSpecialization = function() return __spec end __spec = 2");
  addon.login();
  addon.eval("ns.UseProfile('Raid')");
  expect(addon.eval("return { ns.ProfileName(), ns.LoadingProfileName() }"), "Heal runs and loads").toEqual(["Heal", "Heal"]);
  expect(addon.eval("return ns.CopyProfile('Src')"), "Copy here writes into the loading profile").toBe("Heal");
  const text = addon.eval('return ns.Serialize.Encode("parts", { format = 2, parts = { "global" }, theme = { sounds = false } })');
  addon.eval(`ns.ImportProfile(${JSON.stringify(text)})`);
  expect(addon.eval("return { VanguardDB.profiles.Heal.theme.accent[3], tostring(VanguardDB.profiles.Heal.theme.sounds), tostring(VanguardDB.profiles.Raid.theme) }"), "a partial import too, the pick untouched").toEqual([1, "false", "nil"]);
  addon.slash("profile copy Default");
  expect(addon.eval("return Vanguard_Question.title:GetText()"), "the typed command warns about the loading profile").toMatch(/profile Heal with profile Default/);
});
// The reload that applies a staged profile, with the client in `spec` (what login does first).
function reloadInSpec(addon, spec) {
  addon.eval(`__spec = ${spec} ns.ApplyPendingProfile()`);
}
// A character on Default whose spec 2 uses Heal, logged in as spec `spec`.
function specCharacter(spec) {
  const sv = 'VanguardDB = { version = 1, setupDone = true, profiles = { Default = {}, Heal = {} } }\nVanguardCharDB = { profile = "Default", setupDone = true, specProfiles = { [2] = "Heal" } }';
  const addon = createAddon({ savedVariables: sv });
  addon.eval(`GetSpecialization = function() return __spec end __spec = ${spec}`);
  addon.login();
  return addon;
}
// Changes to `spec` mid-session.
function changeSpec(addon, spec) {
  addon.eval(`__spec = ${spec}`);
  addon.fire("PLAYER_SPECIALIZATION_CHANGED", "player");
}
it("a spec with no profile of its own goes back to the character's profile after a reload in the other spec", () => {
  const addon = specCharacter(1);
  changeSpec(addon, 2);
  reloadInSpec(addon, 2);
  expect(addon.eval("return ns.ProfileName()"), "the reload in spec 2 runs its profile").toBe("Heal");
  changeSpec(addon, 1);
  expect([addon.eval("return VanguardCharDB.pendingProfile"), addon.eval("return Vanguard_Reload:IsShown()")], "spec 1 stages the character's profile and offers the reload").toEqual(["Default", true]);
  reloadInSpec(addon, 1);
  expect(addon.eval("return ns.ProfileName()"), "and it runs after the reload").toBe("Default");
});
it("picking a profile on a spec with a profile of its own says the spec's takes over at login, and the page names it", () => {
  const addon = specCharacter(2);
  addon.eval("VanguardCharDB.profile = 'Heal' ns.ProfileChanged()");
  addon.clearChat();
  addon.eval("ns.UseProfile('Default')");
  expect(chatHas(addon, /Spec 2 uses Heal\. It switches back at the reload; Stop spec switching on the Profiles page keeps your pick\./), "the pick says the spec wins").toBe(true);
  // The Profiles page's line about the profile in use, as the window draws it.
  const text = addon.eval("for _, page in ipairs(ns.Options.PAGES) do if page.key == 'profiles' then for _, r in ipairs(page.rows()) do if r[1] == 'text' and type(r[2]) == 'function' then return r[2]() end end end end");
  expect(text, "and the page says nothing changes at the reload, since the spec's profile is the one in use").toBe("This character uses Heal.");
  addon.clearChat();
  addon.eval("ns.UseProfile('Heal')");
  expect(chatHas(addon, /switches back/), "picking the spec's own profile says nothing").toBe(false);
});
it("a profile picked by hand is the one a spec with no profile of its own goes back to", () => {
  const addon = specCharacter(2);
  addon.eval("ns.UseProfile('Heal')");
  reloadInSpec(addon, 2);
  changeSpec(addon, 1);
  expect(addon.eval("return VanguardCharDB.pendingProfile"), "the pick stays: spec 1 does not undo it").toBe(null);
});
it("a spec with no profile of its own stays where it is when the character's profile was deleted", () => {
  const addon = specCharacter(2);
  addon.eval("VanguardDB.profiles.Default = nil");
  changeSpec(addon, 1);
  expect(addon.eval("return { ns.ProfileName(), VanguardCharDB.pendingProfile == nil }"), "no switch to a profile that is gone").toEqual(["Heal", true]);
});
// WoW Forever's dual spec: one specialization (fixed index 1) and a talent group, in `group`.
function foreverCharacter(group, specProfiles = "{ [2] = 'Heal' }") {
  const sv = `VanguardDB = { version = 1, setupDone = true, profiles = { Default = {}, Heal = {} } }\nVanguardCharDB = { profile = "Default", setupDone = true, specProfiles = ${specProfiles} }`;
  const addon = createAddon({ savedVariables: sv });
  addon.eval(CLICK_LUA + `__wfgWorld.spec = 1 __wfgWorld.specGroup = ${group}`);
  addon.login();
  return addon;
}
// Swaps to talent group `group`, as the client announces it.
function swapGroup(addon, group) {
  const previous = addon.eval("return __wfgWorld.specGroup");
  addon.eval(`__wfgWorld.specGroup = ${group}`);
  addon.fire("ACTIVE_TALENT_GROUP_CHANGED", group, previous);
}
it("on WoW Forever a spec profile follows the talent group: swapping groups stages the other group's profile, and back", () => {
  const addon = foreverCharacter(1);
  expect(addon.eval("return ns.ProfileName()"), "the Primary group has no profile: the character's").toBe("Default");
  swapGroup(addon, 2);
  expect([addon.eval("return VanguardCharDB.pendingProfile"), addon.eval("return Vanguard_Reload:IsShown()")], "the Secondary group stages its profile and offers the reload").toEqual(["Heal", true]);
  addon.eval("ns.ApplyPendingProfile()");
  swapGroup(addon, 1);
  expect(addon.eval("return VanguardCharDB.pendingProfile"), "back in the Primary group (after a reload) the character's profile is staged again").toBe("Default");
});
// How many drawn profile labels (shown or not, as the rows scroll) read exactly `text`.
function labelCount(addon, text) {
  return addon.eval(`local n = 0 for _, w in ipairs(__wfgInspectAll(function(w) return w.__kind == "FontString" and w.__text == ${JSON.stringify(text)} end)) do n = n + 1 end return n`);
}
it("on WoW Forever a hand pick that the talents' profile overrides is not marked '(after reload)': the talents' profile is", () => {
  const addon = foreverCharacter(2);
  addon.eval("ns.UseProfile('Default')");
  expect(addon.eval("return ns.ProfileAfterReload()"), "the Secondary talents' profile loads at the reload, not the pick").toBe(null);
  addon.eval('ns.Options.Show("profiles")');
  expect(labelCount(addon, "Default  (after reload)"), "the picked row is not the one that loads").toBe(0);
  expect(labelCount(addon, "Heal  (in use)"), "the running profile is the one that stays").toBe(1);
  expect(addon.texts("This character uses Heal.").length, "the top line says nothing changes").toBe(1);
});
it("on WoW Forever the logout backup is of the profile the talents' group loads, not the hand pick it overrides", () => {
  const addon = foreverCharacter(2);
  addon.eval("ns.UseProfile('Default')");
  addon.fire("PLAYER_LOGOUT");
  expect(addon.eval("return VanguardCharDB.guard.profile"), "the Secondary talents' profile is the one kept").toBe("Heal");
});
it("on WoW Forever a staged profile the talents don't override is marked '(after reload)'", () => {
  const addon = foreverCharacter(1);
  addon.eval("ns.UseProfile('Heal')");
  expect(addon.eval("return ns.ProfileAfterReload()"), "the pick loads, since Primary has no profile").toBe("Heal");
  addon.eval('ns.Options.Show("profiles")');
  expect([labelCount(addon, "Heal  (after reload)"), labelCount(addon, "Default  (in use until reload)")], "the pick and the running profile are marked").toEqual([1, 1]);
});
it("on WoW Forever /vg spec naming a profile for the current talents says it loads at the reload and offers it (H39-16-1)", () => {
  const addon = foreverCharacter(1, "{}");
  addon.slash("spec Heal");
  expect(addon.eval("return ns.ProfileAfterReload()"), "the next login loads Heal").toBe("Heal");
  expect(addon.eval("return Vanguard_Reload ~= nil and Vanguard_Reload:IsShown()"), "the reload is offered").toBe(true);
  addon.eval('ns.Options.Show("profiles")');
  expect([labelCount(addon, "Heal  (after reload)"), labelCount(addon, "Default  (in use until reload)")], "the rows say so").toEqual([1, 1]);
  expect(addon.texts("This character uses Default until you reload, then Heal.").length, "and so does the top line").toBe(1);
  addon.fire("PLAYER_LOGOUT");
  expect(addon.eval("return VanguardCharDB.guard.profile"), "the logout backup is of Heal").toBe("Heal");
});
// How many live (not on a hidden page view) labels say this text.
function shownLabels(addon, text) {
  return addon.eval(`local n = 0 __wfgInspectAll(function(w) if w.__kind == "FontString" and w.__text == ${JSON.stringify(text)} then local p, live = w, true while p do if p.__kind == "ScrollFrame" and not p.__shown then live = false end p = p.__parent end if live then n = n + 1 end end return false end) return n`);
}
it("on WoW Forever the open Profiles page follows Stop spec switching and /vg spec (H43-6-1)", () => {
  const addon = foreverCharacter(1, "{}");
  addon.slash("spec Heal");
  addon.eval('ns.Options.Show("profiles")');
  addon.eval(`for _, p in ipairs(ns.Options.PAGES) do if p.key == "profiles" then for _, r in ipairs(p.rows()) do if r[2] == "Stop spec switching" then r[3]() end end end end`);
  expect([shownLabels(addon, "Default  (in use)"), shownLabels(addon, "Heal  (after reload)"), shownLabels(addon, "This character uses Default.")], "after Stop the marks drop Heal").toEqual([1, 0, 1]);
  addon.slash("spec Heal");
  expect([shownLabels(addon, "Heal  (after reload)"), shownLabels(addon, "This character uses Default until you reload, then Heal.")], "and /vg spec brings them back").toEqual([1, 1]);
});
it("H67-s-2: a swap to talents with no profile marks the picked profile as the one that loads next on the open Profiles page", () => {
  const addon = foreverCharacter(2);
  addon.eval("ns.UseProfile('Default')");
  addon.eval('ns.Options.Show("profiles")');
  expect(shownLabels(addon, "Heal  (in use)"), "talents' own profile overrides the pick").toBe(1);
  swapGroup(addon, 1);
  expect([shownLabels(addon, "Default  (after reload)"), shownLabels(addon, "Heal  (in use until reload)")], "the page now marks the profile the reload loads").toEqual([1, 1]);
});
it("on WoW Forever the Profiles page's 'Use this profile for this spec' button offers the reload like /vg spec", () => {
  const addon = foreverCharacter(1, "{}");
  addon.eval("ns.UseProfile('Heal') if Vanguard_Reload then Vanguard_Reload:Hide() end");
  addon.eval(`for _, p in ipairs(ns.Options.PAGES) do if p.key == "profiles" then for _, r in ipairs(p.rows()) do if r[2] == "Use this profile for this spec" then r[3]() end end end end`);
  expect([addon.eval("return ns.SpecProfile()"), addon.eval("return Vanguard_Reload ~= nil and Vanguard_Reload:IsShown()")], "Heal is the spec's and the reload is offered").toEqual(["Heal", true]);
});
it("on WoW Forever /vg spec and the Profiles page name the talent group, not the specialization", () => {
  const addon = foreverCharacter(2, "{}");
  addon.slash("spec Heal");
  expect(addon.eval("return VanguardCharDB.specProfiles[2]"), "the profile is stored under the talent group").toBe("Heal");
  expect(chatHas(addon, /^.*Secondary talents now use profile Heal\.$/), "the command says so").toBe(true);
  addon.slash("spec");
  expect(chatHas(addon, /Secondary talents use Heal\.$/), "and /vg spec says what the group uses").toBe(true);
  addon.eval('ns.Options.Show("profiles")');
  expect(addon.eval('return __click("Use this profile for this spec")'), "the Profiles page has its button").toBe(true);
  expect(addon.texts("Secondary talents use Default.").length, "and names the group beside it").toBe(1);
  swapGroup(addon, 1);
  addon.slash("spec");
  expect(chatHas(addon, /Primary talents use the character's profile \(no spec profile set\)\.$/), "the Primary group has none").toBe(true);
});
it("a profile that still holds a Keep stocked list (Errands off) neither exports it nor takes one in an import", () => {
  const src = loggedIn();
  src.eval("ns.Profile().modules = { Errands = false } ns.Profile().Errands = { stock = true, stockList = { [90011] = 5 } }");
  const text = src.eval("return ns.ExportProfile()");
  const dst = loggedIn();
  dst.eval(`ns.ImportProfile(${JSON.stringify(text)})`);
  expect(dst.eval("local e = VanguardDB.profiles.Imported.Errands return { e and e.stock, e and e.stockList or false }"), "the setting travels, the list stays home").toEqual([true, false]);
  expect(dst.eval("return ns.WithoutClientState({ Errands = { stock = true, stockList = { [1] = 2 } } }).Errands"), "an incoming table loses it too").toEqual({ stock: true });
});
it("the craft queue and profession cooldowns of your characters stay out of an export, an import and a profile compare; the module's own settings travel", () => {
  const src = loggedIn();
  src.eval('ns.Profile().CraftQueue = { on = true, secs = 9, chars = { ["Alt-Realm"] = { queue = { { id = 1 } }, cooldowns = {} } } }');
  const text = src.eval("return ns.ExportProfile()");
  const dst = loggedIn();
  dst.eval(`ns.ImportProfile(${JSON.stringify(text)})`);
  expect(dst.eval("return VanguardDB.profiles.Imported.CraftQueue"), "the imported profile has the settings and no characters").toEqual({ on: true, secs: 9 });
  expect(dst.eval("return ns.WithoutClientState({ CraftQueue = { on = true, chars = { A = {} } } }).CraftQueue"), "an incoming table loses its characters too").toEqual({ on: true });
  expect(src.eval("return ns.Profile().CraftQueue.chars['Alt-Realm'] ~= nil"), "the exporter keeps its own").toBe(true);
});
it("a frame's scale and opacity travel with the profile: export, import and a staged switch", () => {
  const src = loggedIn(UI_ENV);
  src.eval('ns.SetMoverScale("minimap", 1.25) ns.SetMoverAlpha("minimap", 0.75)');
  const text = src.eval("return ns.ExportProfile()");
  const dst = loggedIn(UI_ENV);
  dst.eval(`ns.ImportProfile(${JSON.stringify(text)})`);
  expect(dst.eval("return VanguardDB.profiles.Imported.positions.minimap"), "the imported profile has them").toEqual({ scale: 1.25, alpha: 0.75 });
  expect(dst.eval("return { ns.MoverLook('minimap') }"), "the running profile keeps its own until the reload").toEqual([1, 1]);
  const next = createAddon({ savedVariables: 'VanguardDB = { version = 1, setupDone = true, profiles = { Default = {}, Raid = { positions = { minimap = { scale = 1.5, alpha = 0.5 } } } } }\nVanguardCharDB = { profile = "Default", pendingProfile = "Raid" }' });
  next.eval(UI_ENV);
  next.login();
  expect(next.eval("local f = ns.MoverFrame('minimap') return { f:GetScale(), f:GetAlpha() }"), "the staged profile's scale and opacity apply at the next load").toEqual([1.5, 0.5]);
});
// Clicks Import all on Safe try's panel (Core/SafeTryPanel.lua) when it is open: the import as it was before it.
const importAll = (addon) => addon.eval(`local p = Vanguard_SafeTryDialog if p and p:IsShown() then p.import:GetScript("OnClick")(p.import) end`);
// Runs n frames, taking Import all once Safe try's panel opens on a string read over frames.
const runFrames = (addon, n) => {
  for (let frames = 0; frames < n; frames++) {
    addon.update(0.02);
    importAll(addon);
  }
};
// Pastes a string into /vg import, clicks Import, then Import all once Safe try opens on it.
const importText = (addon, text) => {
  addon.slash("import");
  addon.eval(`Vanguard_TextEdit:SetText(${JSON.stringify(text)}) Vanguard_TextDialog.primary:GetScript("OnClick")(Vanguard_TextDialog.primary)`);
  importAll(addon);
};
it("profile strings carry the UI scale and screen; importing one asks whether to use its UI scale", () => {
  const src = loggedIn("__wfgStub.setScreen(2560, 1440) UIParent:SetScale(0.7)");
  const text = src.eval("return ns.ExportProfile()");
  expect(src.eval(`local _, data = ns.Serialize.Decode(${JSON.stringify(text)}) return data.display`), "a whole-profile string has the UI scale and screen it was made on").toEqual({ uiScale: 0.7, width: 2560, height: 1440 });
  expect(src.eval("return ns.Profile().display"), "without adding them to the profile itself").toBe(null);
  src.slash("accent ff8000");
  expect(src.eval(`local _, data = ns.Serialize.Decode(ns.ExportProfile("theme")) return data.display == nil`), "a module's string has none").toBe(true);
  const dst = loggedIn();
  dst.slash("accent ff8000");
  importText(dst, text);
  expect(dst.eval("return Vanguard_Question.title:GetText()"), "the question names the scale and screen, and yours").toBe("This profile was made at UI scale 70% on a 2560 x 1440 screen (yours: 100%). Use its UI scale?");
  expect(dst.eval("return Vanguard_Reload == nil or not Vanguard_Reload:IsShown()"), "the reload waits for the answer").toBe(true);
  dst.eval('Vanguard_Question.yes:GetScript("OnClick")(Vanguard_Question.yes)');
  expect(dst.eval("return { GetCVar('useUiScale'), GetCVar('uiScale'), Vanguard_Reload:IsShown(), VanguardDB.profiles.Imported.display == nil }"), "Use it sets the game's UI scale, then the reload is offered; the block isn't kept in the profile").toEqual(["1", "0.7", true, true]);
  const old = dst.eval('return ns.Serialize.Encode("profile", { theme = { reduceMotion = true }, display = { uiScale = "TEST-ONLY" } })');
  dst.eval("Vanguard_Reload:Hide()");
  importText(dst, old);
  expect(dst.eval("return { Vanguard_Question:IsShown(), Vanguard_Reload:IsShown(), VanguardDB.profiles['Imported 2'].display == nil }"), "a string with no usable UI scale goes straight to the reload").toEqual([false, true, true]);
  expect(dst.eval("return ns.DisplayQuestion({ uiScale = 0.8 })"), "a block with no screen size leaves it out").toBe("This profile was made at UI scale 80% (yours: 100%). Use its UI scale?");
});
it("a UI scale saved as text is stored as a number, so Use it sets the game's scale", () => {
  const addon = loggedIn(CLICK_LUA);
  // TEST-ONLY whole profile whose UI scale is the text "0.7" (hand-edited).
  const text = addon.eval('return ns.Serialize.Encode("profile", ns.StampPayload({ theme = { accent = "jade" }, display = { uiScale = "0.7" } }))');
  importText(addon, text);
  addon.eval('Vanguard_Question.yes:GetScript("OnClick")(Vanguard_Question.yes)');
  expect(addon.eval("return { GetCVar('useUiScale'), GetCVar('uiScale') }"), "Use it sets the scale").toEqual(["1", "0.7"]);
});
it("Use it after an import turns Pixel-perfect off in the imported profile, not in the one being left", () => {
  const addon = loggedIn("", { savedVariables: "VanguardDB.profiles.Default = { theme = { pixelScale = true } }\n" });
  // TEST-ONLY whole profile made with Pixel-perfect on, at UI scale 90%.
  const text = addon.eval('return ns.Serialize.Encode("profile", ns.StampPayload({ theme = { accent = "jade", pixelScale = true }, display = { uiScale = 0.9 } }))');
  importText(addon, text);
  addon.eval('Vanguard_Question.yes:GetScript("OnClick")(Vanguard_Question.yes)');
  expect(addon.eval("return { VanguardCharDB.pendingProfile, GetCVar('uiScale') }"), "the import is staged and the game's UI scale set").toEqual(["Imported", "0.9"]);
  expect(addon.eval("return { VanguardDB.profiles.Imported.theme.pixelScale, ns.Theme.Settings().pixelScale }"), "Pixel-perfect goes off where the chosen scale will run, and the profile on screen keeps its own").toEqual([false, true]);
  addon.eval("ns.UseProfile('Default') VanguardDB.profiles.Bare = {} ns.UseProfile('Bare') ns.OfferDisplay({ uiScale = 0.8 }, function() end)");
  addon.eval('Vanguard_Question.yes:GetScript("OnClick")(Vanguard_Question.yes)');
  expect(addon.eval("return VanguardDB.profiles.Bare.theme.pixelScale"), "a staged profile with no theme yet gets one").toBe(false);
  addon.eval("ns.UseProfile('Default') ns.OfferDisplay({ uiScale = 0.8 }, function() end)");
  addon.eval('Vanguard_Question.yes:GetScript("OnClick")(Vanguard_Question.yes)');
  expect(addon.eval("return { ns.Theme.Settings().pixelScale, GetCVar('uiScale') }"), "with no switch staged it goes off in the profile in use").toEqual([false, "0.8"]);
});
it("Use it after an import keeps Pixel-perfect on where the game refused the UI scale", () => {
  const addon = loggedIn("", { savedVariables: "VanguardDB.profiles.Default = { theme = { pixelScale = true } }\n" });
  // The client answers SetCVar with a success flag (/home/user/blizz/{forever,live}/Interface/AddOns/Blizzard_APIDocumentationGenerated/CVarDocumentation.lua, SetCVar Returns).
  addon.eval("__setCVar = SetCVar SetCVar = function(name, value) if name == 'uiScale' then return false end return __setCVar(name, value) end");
  // TEST-ONLY whole profile made with Pixel-perfect on, at UI scale 90%.
  const text = addon.eval('return ns.Serialize.Encode("profile", ns.StampPayload({ theme = { accent = "jade", pixelScale = true }, display = { uiScale = 0.9 } }))');
  importText(addon, text);
  addon.eval('Vanguard_Question.yes:GetScript("OnClick")(Vanguard_Question.yes)');
  expect(addon.eval("return { VanguardDB.profiles.Imported.theme.pixelScale, ns.Theme.Settings().pixelScale }"), "the game refused the scale: Pixel-perfect stays on in the imported profile and in the one in use").toEqual([true, true]);
});
it("No to 'Use its UI scale?' keeps this player's scale: a Pixel-perfect profile from a 4K screen brings neither its switch nor its multiple", () => {
  const other = loggedIn(CLICK_LUA + "__wfgStub.setScreen(3840, 2160)");
  other.eval('ns.Setup.ApplyScreen("pixel")');
  const text = other.eval("return ns.ExportProfile()");
  const a = loggedIn(CLICK_LUA);
  const before = a.eval("return UIParent:GetScale()");
  importText(a, text);
  expect(a.eval("return Vanguard_Question.title:GetText()")).toBe("This profile was made at UI scale 71% on a 3840 x 2160 screen (yours: 100%). Use its UI scale?");
  a.eval('local b = Vanguard_Question.no b:GetScript("OnClick")(b, "LeftButton")');
  a.fire("PLAYER_LOGOUT");
  const sv = a.savedVariables();
  const b = createAddon({ savedVariables: `VanguardDB = ${luaValue(sv.account)}\nVanguardCharDB = ${luaValue(sv.char)}\n` });
  b.eval(CLICK_LUA);
  b.login();
  expect(b.eval("local s = ns.Theme.Settings() return { ns.ProfileName(), UIParent:GetScale(), s.pixelScale, s.pixelMultiple }"), "after the reload: the imported profile at this player's scale").toEqual(["Imported", before, false, 0]);
});
it("a profile saved with a fixed pixel multiple by setup (0.9.0 to 0.9.2) follows the screen again", () => {
  const addon = loggedIn("__wfgStub.setScreen(1920, 1080)", { savedVariables: "VanguardDB.profiles.Default = { theme = { pixelScale = true, pixelMultiple = 2 } }\n" });
  expect(addon.eval("return { UIParent:GetScale(), ns.Theme.Settings().pixelMultiple }"), "768 / 1080, no longer doubled").toEqual([768 / 1080, 0]);
});
it("a whole-profile import keeps this player's own Pixel-perfect switch and multiple, even with no UI scale to ask about", () => {
  const addon = loggedIn();
  addon.eval("ns.Theme.Settings().pixelScale = true ns.Theme.Settings().pixelMultiple = 2");
  importText(addon, addon.eval('return ns.Serialize.Encode("profile", ns.StampPayload({ theme = { accent = "jade" } }))'));
  expect(addon.eval("local t = VanguardDB.profiles.Imported.theme return { t.pixelScale, t.pixelMultiple, t.accent }"), "the string's settings with this player's scale").toEqual([true, 2, "jade"]);
});
// TEST-ONLY Edit Mode: its manager lists the presets, then the account's layouts; the
// layouts load when UpdateLayoutInfo first runs; C_EditMode switches and reloads them.
const EDIT_MODE_ENV = `
  __layouts = { { layoutName = "Modern" }, { layoutName = "Classic" }, { layoutName = "TEST-ONLY Raid" } }
  __active = 1
  EditModeManagerFrame = CreateFrame("Frame", "EditModeManagerFrame", UIParent)
  function EditModeManagerFrame:GetLayouts() return __layouts end
  function EditModeManagerFrame:GetActiveLayoutInfo() return __loaded and __layouts[__active] or nil end
  function EditModeManagerFrame:UpdateLayoutInfo() __loaded = true end
  C_EditMode = { SetActiveLayout = function(i) __active = i EditModeManagerFrame:UpdateLayoutInfo() end }
`;
// A character logging in with these saved variables and Edit Mode; Lua in before runs before login.
function editModeLogin(saved, before = "") {
  const addon = createAddon({ savedVariables: `VanguardDB = { version = 1, setupDone = true, profiles = { Default = {}, Raid = { editMode = { layout = "TEST-ONLY Raid" } } } }\n${saved}` });
  addon.eval(EDIT_MODE_ENV + before);
  addon.login();
  return addon;
}
// The layout in use, the one the running profile remembers, and the profile this character last ran.
const layouts = (addon) => addon.eval("return { ns.EditModeLayout() or 'none', ns.Profile().editMode and ns.Profile().editMode.layout or 'none', VanguardCharDB.editModeProfile or 'none' }");
it("the Edit Mode layout goes with the profile: remembered, exported, and switched to when the profile loads", () => {
  const fresh = editModeLogin('VanguardCharDB = { profile = "Default" }');
  expect(layouts(fresh), "before Edit Mode has its layouts, nothing is read").toEqual(["none", "none", "none"]);
  fresh.eval("EditModeManagerFrame:UpdateLayoutInfo()");
  expect(layouts(fresh), "once it has them, the profile remembers the layout in use, and switches nothing").toEqual(["Modern", "Modern", "Default"]);
  fresh.eval("C_EditMode.SetActiveLayout(3)");
  expect(layouts(fresh), "picking another layout in Edit Mode is remembered").toEqual(["TEST-ONLY Raid", "TEST-ONLY Raid", "Default"]);
  expect(fresh.eval("local _, data = ns.Serialize.Decode(ns.ExportProfile()) return data.editMode.layout"), "and it is in the profile's string").toBe("TEST-ONLY Raid");
  const switched = editModeLogin('VanguardCharDB = { profile = "Default", pendingProfile = "Raid", editModeProfile = "Default" }');
  switched.eval("EditModeManagerFrame:UpdateLayoutInfo()");
  expect(layouts(switched), "loading another profile switches Edit Mode to its layout").toEqual(["TEST-ONLY Raid", "TEST-ONLY Raid", "Raid"]);
  expect(chatHas(switched, /Edit Mode layout TEST-ONLY Raid, from profile Raid\./), "and says so").toBe(true);
  const shared = editModeLogin('VanguardCharDB = { profile = "Raid", editModeProfile = "Raid" }', "__loaded = true");
  expect(layouts(shared), "the profile it ran last time switches nothing (another character may share it); layouts loaded before login are read at login").toEqual(["Modern", "Modern", "Raid"]);
});
it("the Edit Mode layout: one this account lacks, combat, and a client without Edit Mode", () => {
  const missing = editModeLogin('VanguardCharDB = { profile = "Raid", editModeProfile = "Default" }', '__layouts[3] = nil');
  missing.eval("EditModeManagerFrame:UpdateLayoutInfo()");
  expect(layouts(missing), "a layout this account doesn't have is kept in the profile").toEqual(["Modern", "TEST-ONLY Raid", "Raid"]);
  expect(chatHas(missing, /uses Edit Mode layout TEST-ONLY Raid, which this account doesn't have/), "and the player is told").toBe(true);
  const fight = editModeLogin('VanguardCharDB = { profile = "Raid", editModeProfile = "Default" }');
  setCombat(fight, true);
  fight.eval("EditModeManagerFrame:UpdateLayoutInfo() EditModeManagerFrame:UpdateLayoutInfo()");
  expect(layouts(fight), "in combat the switch waits, and the layout in use isn't remembered over the profile's, and the profile isn't marked as loaded yet").toEqual(["Modern", "TEST-ONLY Raid", "Default"]);
  setCombat(fight, false);
  expect(layouts(fight), "it switches when combat ends").toEqual(["TEST-ONLY Raid", "TEST-ONLY Raid", "Raid"]);
  const none = loggedIn("EditModeManagerFrame = CreateFrame('Frame', 'EditModeManagerFrame', UIParent)");
  expect(none.eval("return { ns.EditModeLayout() == nil, ns.Profile().editMode == nil }"), "without Edit Mode's layout methods nothing is read or saved").toEqual([true, true]);
  const noSwitch = editModeLogin('VanguardCharDB = { profile = "Raid", editModeProfile = "Default" }', "C_EditMode = nil __loaded = true");
  expect(layouts(noSwitch), "without the client's switch, the layout in use stays and is remembered").toEqual(["Modern", "Modern", "Raid"]);
  const unhooked = editModeLogin('VanguardCharDB = { profile = "Raid", editModeProfile = "Default" }', "hooksecurefunc = nil __loaded = true");
  expect(layouts(unhooked), "without hooks nothing is followed").toEqual(["Modern", "TEST-ONLY Raid", "Default"]);
});
it("H67-s-1: a second reload in the fight still finds the profile's Edit Mode layout to switch to", () => {
  const first = editModeLogin('VanguardCharDB = { profile = "Raid", editModeProfile = "Default" }');
  setCombat(first, true);
  first.eval("EditModeManagerFrame:UpdateLayoutInfo()");
  first.fire("PLAYER_LOGOUT");
  const sv = first.savedVariables();
  const second = createAddon({ savedVariables: `VanguardDB = ${luaValue(sv.account)}\nVanguardCharDB = ${luaValue(sv.char)}\n` });
  second.eval(EDIT_MODE_ENV);
  second.login();
  setCombat(second, true);
  second.eval("EditModeManagerFrame:UpdateLayoutInfo()");
  setCombat(second, false);
  expect(layouts(second), "the fight ended: Raid keeps its layout and Edit Mode switches to it").toEqual(["TEST-ONLY Raid", "TEST-ONLY Raid", "Raid"]);
});
// Logs the character out and in again on the saved variables it left, with Edit Mode, and loads its layouts.
function relogWithEditMode(addon) {
  addon.fire("PLAYER_LOGOUT");
  const sv = addon.savedVariables();
  const next = createAddon({ savedVariables: `VanguardDB = ${luaValue(sv.account)}\nVanguardCharDB = ${luaValue(sv.char)}\n` });
  next.eval(EDIT_MODE_ENV);
  next.login();
  next.eval("EditModeManagerFrame:UpdateLayoutInfo()");
  return next;
}
// H67-s-3 (a decide, picked: switch): a Layout string or Copy here that brings another Edit Mode layout into the profile in use
// is switched to at the next reload, and no Edit Mode update saves the layout in use over it first.
it("H67-s-3: a Layout string's Edit Mode layout is switched to at the next reload", () => {
  const addon = editModeLogin('VanguardCharDB = { profile = "Default", editModeProfile = "Default" }');
  addon.eval("EditModeManagerFrame:UpdateLayoutInfo()");
  const text = addon.eval('return ns.Serialize.Encode("parts", ns.StampPayload({ parts = { "layout" }, editMode = { layout = "TEST-ONLY Raid" }, positions = {} }))');
  addon.eval(`return ns.ImportProfile(${JSON.stringify(text)})`);
  addon.eval("EditModeManagerFrame:UpdateLayoutInfo()");
  expect(layouts(addon)[1], "an Edit Mode update before the reload keeps the string's layout in the profile").toBe("TEST-ONLY Raid");
  expect(layouts(relogWithEditMode(addon)).slice(0, 2), "the reload switches Edit Mode to it").toEqual(["TEST-ONLY Raid", "TEST-ONLY Raid"]);
});
it("H67-s-3: Copy here brings its layout the same way, and a layout picked in Edit Mode meanwhile is still remembered", () => {
  const addon = editModeLogin('VanguardCharDB = { profile = "Default", editModeProfile = "Default" }');
  addon.eval("EditModeManagerFrame:UpdateLayoutInfo() ns.CopyProfile('Raid')");
  expect(layouts(relogWithEditMode(addon)).slice(0, 2), "the reload switches to the copied layout").toEqual(["TEST-ONLY Raid", "TEST-ONLY Raid"]);
  const same = editModeLogin('VanguardCharDB = { profile = "Default", editModeProfile = "Default" }');
  same.eval("EditModeManagerFrame:UpdateLayoutInfo() ns.ProfileChanged() C_EditMode.SetActiveLayout(2)");
  expect(layouts(same).slice(0, 2), "a profile change that brings no layout leaves remembering as it was").toEqual(["Classic", "Classic"]);
  same.eval("ns.ResetProfile()");
  same.eval("EditModeManagerFrame:UpdateLayoutInfo()");
  expect(layouts(same)[1], "Reset profile remembers the layout in use").toBe("Classic");
});
it("H67-CR-4: a layout picked in Edit Mode after Copy here brought another one wins: it is saved and nothing switches at the reload", () => {
  const addon = editModeLogin('VanguardCharDB = { profile = "Default", editModeProfile = "Default" }');
  addon.eval("EditModeManagerFrame:UpdateLayoutInfo() ns.CopyProfile('Raid') C_EditMode.SetActiveLayout(2)");
  expect(layouts(addon), "the pick is saved and the profile counts as loaded again, so the reload switches nothing").toEqual(["Classic", "Classic", "Default"]);
});
it("H67-CR-1: giving the character its own profile after Copy here brought a layout keeps the switch for the reload", () => {
  const addon = editModeLogin('VanguardCharDB = { profile = "Default", editModeProfile = "Default" }');
  addon.eval("EditModeManagerFrame:UpdateLayoutInfo() ns.CopyProfile('Raid') ns.ForkProfile('Default')");
  expect(layouts(addon)[2], "the fork leaves the profile marked as not loaded").toBe("");
  expect(layouts(relogWithEditMode(addon)).slice(0, 2), "the reload switches to the copied layout").toEqual(["TEST-ONLY Raid", "TEST-ONLY Raid"]);
});
it("H61-1 an imported profile's Edit Mode layout name prints literally when this account lacks it", () => {
  const addon = createAddon({ savedVariables: `VanguardDB = { version = 1, setupDone = true, profiles = { Default = {}, Raid = { editMode = { layout = "|cffff0000FAKE|r |Hurl:evil|h[click]|h" } } } }\nVanguardCharDB = { profile = "Raid", editModeProfile = "Default" }` });
  addon.eval(EDIT_MODE_ENV);
  addon.login();
  addon.eval("EditModeManagerFrame:UpdateLayoutInfo()");
  expect(chatHas(addon, /uses Edit Mode layout \|\|cffff0000FAKE\|\|r \|\|Hurl:evil\|\|h\[click\]\|\|h, which/), "the codes in the name are doubled, so they show as text").toBe(true);
});
// TEST-ONLY Retail Edit Mode that keeps one active layout per spec, as the game's manager does on a spec change.
const SPEC_EDIT_MODE_ENV = `
  __layouts = { { layoutName = "Modern" }, { layoutName = "Classic" }, { layoutName = "Heal" } }
  __perSpec = { [1] = 1, [2] = 3 }
  __spec = 1
  C_SpecializationInfo = C_SpecializationInfo or {}
  C_SpecializationInfo.GetSpecialization = function() return __spec end
  EditModeManagerFrame = CreateFrame("Frame", "EditModeManagerFrame", UIParent)
  function EditModeManagerFrame:GetLayouts() return __layouts end
  function EditModeManagerFrame:GetActiveLayoutInfo() return __loaded and __layouts[__perSpec[__spec]] or nil end
  function EditModeManagerFrame:UpdateLayoutInfo() __loaded = true end
  C_EditMode = { SetActiveLayout = function(i) __perSpec[__spec] = i EditModeManagerFrame:UpdateLayoutInfo() end }
`;
// A Retail character with a profile per spec and Edit Mode's per-spec layouts; Lua in before runs before login.
function specLayoutLogin(saved, before = "") {
  const addon = createAddon({ savedVariables: saved, client: RETAIL_CLIENT });
  addon.eval(SPEC_EDIT_MODE_ENV + before);
  addon.login();
  addon.eval("EditModeManagerFrame:UpdateLayoutInfo()");
  return addon;
}
it("the Edit Mode layout a spec change brings is not saved into the profile being left", () => {
  const a = specLayoutLogin(`VanguardDB = { version = 1, setupDone = true, profiles = { Dps = {}, Healer = { editMode = { layout = "Heal" } } } }
VanguardCharDB = { profile = "Dps", editModeProfile = "Dps", specProfiles = { [1] = "Dps", [2] = "Healer" } }`);
  expect(a.eval("return VanguardDB.profiles.Dps.editMode.layout"), "the first save of the session").toBe("Modern");
  a.eval("__spec = 2 EditModeManagerFrame:UpdateLayoutInfo()");
  a.fire("PLAYER_SPECIALIZATION_CHANGED", "player");
  expect(a.eval("return { VanguardDB.profiles.Dps.editMode.layout, VanguardCharDB.pendingProfile }"), "the game's order: Dps keeps Modern, Healer staged").toEqual(["Modern", "Healer"]);
  a.eval("EditModeManagerFrame:UpdateLayoutInfo() C_EditMode.SetActiveLayout(3)");
  expect(a.eval("return VanguardDB.profiles.Dps.editMode.layout"), "later layout updates in the other spec, before the reload, are not saved either").toBe("Modern");
  a.eval("__spec = 1");
  a.fire("PLAYER_SPECIALIZATION_CHANGED", "player");
  a.eval("EditModeManagerFrame:UpdateLayoutInfo()");
  expect(a.eval("return { VanguardDB.profiles.Dps.editMode.layout, VanguardCharDB.pendingProfile or 'none' }"), "the other order: still Modern, the switch dropped").toEqual(["Modern", "none"]);
  a.eval("C_EditMode.SetActiveLayout(2)");
  expect(a.eval("return VanguardDB.profiles.Dps.editMode.layout"), "a pick in the same spec is saved").toBe("Classic");
});
it("a spec change before the first layout save does not save the new spec's layout either", () => {
  const a = specLayoutLogin(`VanguardDB = { version = 1, setupDone = true, profiles = { Dps = { editMode = { layout = "Gone" } }, Healer = { editMode = { layout = "Heal" } } } }
VanguardCharDB = { profile = "Dps", editModeProfile = "Healer", specProfiles = { [1] = "Dps", [2] = "Healer" } }`);
  expect(a.eval("return VanguardDB.profiles.Dps.editMode.layout"), "the missing layout is kept, nothing saved yet").toBe("Gone");
  a.eval("__spec = 2 EditModeManagerFrame:UpdateLayoutInfo()");
  a.fire("PLAYER_SPECIALIZATION_CHANGED", "player");
  expect(a.eval("return { VanguardDB.profiles.Dps.editMode.layout, VanguardCharDB.pendingProfile }"), "Dps keeps Gone, Healer staged").toEqual(["Gone", "Healer"]);
  a.eval("C_EditMode.SetActiveLayout(2)");
  expect(a.eval("return VanguardDB.profiles.Dps.editMode.layout"), "a pick in the other spec is not saved into Dps").toBe("Gone");
});
it("a reload into the other spec's profile switches nothing when its layout is already active", () => {
  const b = specLayoutLogin(`VanguardDB = { version = 1, setupDone = true, profiles = { Dps = { editMode = { layout = "Modern" } }, Healer = { editMode = { layout = "Heal" } } } }
VanguardCharDB = { profile = "Dps", pendingProfile = "Healer", editModeProfile = "Dps", specProfiles = { [1] = "Dps", [2] = "Healer" } }`, "__spec = 2");
  expect(b.eval("return { ns.ProfileName(), ns.EditModeLayout(), __perSpec[2], VanguardDB.profiles.Healer.editMode.layout, VanguardDB.profiles.Dps.editMode.layout }"), "Healer with Heal: no switch, both profiles keep theirs").toEqual(["Healer", "Heal", 3, "Heal", "Modern"]);
});
it("strings and profiles from before the rename (ForeverUI 0.3.0)", () => {
  const addon = loggedIn();
  const old = addon.eval(`
    local S = ns.Serialize
    local text = S.Encode("profile", { theme = { barTexture = "forever" } }):gsub("^VG1:", "FUI1:")
    local scope, back = S.Decode(text)
    return { prefix = text:sub(1, 5), scope = scope, bar = back and back.theme.barTexture }`);
  expect([old.prefix, old.scope, old.bar], "an FUI1 string from ForeverUI still decodes").toEqual(["FUI1:", "profile", "forever"]);
  // TEST-ONLY saved profile written by ForeverUI 0.3.0, with its bundled bar style picked.
  const saved = 'VanguardDB = { version = 2, profiles = { Default = { theme = { barTexture = "forever" } } } }\nVanguardCharDB = { profile = "Default" }';
  const renamed = loggedIn("", { savedVariables: saved });
  expect(renamed.eval("return ns.Theme.Settings().barTexture"), "the old bar style name reads as Vanguard's").toBe("vanguard");
  expect(renamed.eval("return ns.Theme.BarTexture() == ns.Theme.Texture('Bar')"), "and draws the bundled bar").toBe(true);
});
// TEST-ONLY: what ForeverUI 0.3.0 exported (it wrote every default in): its action bar and data bar sizes, as an FUI1 string.
const OLD_SIZES = `local p = { ActionBars = { lockButtons = true, rangeTint = true, size = 36, spacing = 4 },
  DataBars = { width = 476, height = 10, xp = true, reputation = true, text = "hover" } }
  return (ns.Serialize.Encode("profile", p):gsub("^VG1:", "FUI1:"))`;
it("an imported ForeverUI 0.3.0 profile gets today's button size with today's data bar width", () => {
  const a = loggedIn(CLICK_LUA);
  a.eval("ns.ImportDialog()");
  a.eval(`Vanguard_TextEdit:SetText(${JSON.stringify(a.eval(OLD_SIZES))})`);
  a.eval('__click("Import")');
  importAll(a);
  a.fire("PLAYER_LOGOUT");
  const sv = a.savedVariables();
  const b = createAddon({ savedVariables: `VanguardDB = ${luaValue(sv.account)}\nVanguardCharDB = ${luaValue(sv.char)}\n` });
  b.login();
  expect(b.eval("return { ns.ProfileName(), ns.Settings('ActionBars').size, ns.Settings('ActionBars').spacing, ns.Settings('DataBars').width }"), "38 px buttons 2 apart over the 478 px bars").toEqual(["Imported", 38, 2, 478]);
});
it("a profile deleted on another character falls back to Default, not back empty", () => {
  // TEST-ONLY saved files: this character last used Raid, which another character has since deleted.
  const gone = createAddon({ savedVariables: 'VanguardDB = { version = 2, setupDone = true, profiles = { Default = { theme = { accent = { 0, 1, 0 } } } } }\nVanguardCharDB = { profile = "Raid" }' });
  gone.login();
  expect(gone.eval("return VanguardCharDB.profile"), "the character loads Default").toBe("Default");
  expect(gone.eval("return VanguardDB.profiles.Raid"), "and the deleted name doesn't come back").toBe(null);
  expect(gone.eval("return select(2, ns.Theme.Accent())"), "with Default's settings").toBe(1);
  // TEST-ONLY: a switch to Healer was staged here, then Healer was deleted elsewhere before the reload.
  const staged = createAddon({ savedVariables: 'VanguardDB = { version = 2, setupDone = true, profiles = { Default = {}, Tank = {} } }\nVanguardCharDB = { profile = "Tank", pendingProfile = "Healer" }' });
  staged.login();
  expect(staged.eval("return { VanguardCharDB.profile, VanguardCharDB.pendingProfile == nil }"), "the staged switch is dropped and the character keeps its profile").toEqual(["Tank", true]);
  expect(staged.eval("return VanguardDB.profiles.Healer"), "without making the deleted profile again").toBe(null);
});
it("Copy here while a switch waits copies into the profile used after the reload", () => {
  const addon = loggedIn();
  addon.slash("profile new Raid");
  addon.slash("profile new Healer");
  addon.eval('VanguardDB.profiles.Default.theme = { accent = { 1, 0, 0 } }; VanguardDB.profiles.Healer.theme = { accent = { 0, 1, 0 } }');
  addon.slash("profile Raid");
  expect(addon.eval("return { VanguardCharDB.profile, VanguardCharDB.pendingProfile }"), "Raid is staged for the reload").toEqual(["Default", "Raid"]);
  addon.clearChat();
  addon.slash("profile copy Healer");
  addon.eval("Vanguard_Question.confirm:GetScript('OnClick')(Vanguard_Question.confirm)");
  expect(addon.eval("return VanguardDB.profiles.Raid.theme.accent[2]"), "/vg profile copy writes into the incoming profile").toBe(1);
  expect(addon.eval("return VanguardDB.profiles.Default.theme.accent[1]"), "and leaves the running profile alone").toBe(1);
  expect(addon.eval("return Vanguard_Reload.title:GetText()"), "the reload offer names the profile it copied into").toBe("Copied Healer into Raid. Reload the UI now to apply it?");
  expect(addon.eval('return ns.CopyProfile("Raid")'), "a profile can't be copied onto the one it is going into").toBe(false);
  addon.eval('VanguardDB.profiles.Healer.theme = { accent = { 0, 0, 1 } }');
  expect(addon.eval('return ns.CopyProfile("Healer")'), "ns.CopyProfile returns the profile it copied into").toBe("Raid");
  expect(addon.eval("return { VanguardDB.profiles.Raid.theme.accent[3], VanguardDB.profiles.Default.theme.accent[1] }"), "Copy here does the same").toEqual([1, 1]);
});
// A string made in Lua: ns.Serialize.Encode(scope, <Lua table>); `fui` gives it ForeverUI's FUI1 prefix.
const encoded = (addon, scope, lua, fui = false) => addon.eval(`local text = ns.Serialize.Encode("${scope}", ${lua}) return ${fui ? '(text:gsub("^VG1:", "FUI1:"))' : "text"}`);
// ns.ImportProfile on a string: { m = what it says, notes, reload } or { why = why not }.
const imports = (addon, text) => addon.eval(`local m, r = ns.ImportProfile(${JSON.stringify(text)})
  if not m then return { why = r } end
  return { m = m, notes = r.notes, reload = r.reload }`);
it("H30-5-1 a partial import while a switch waits goes into the profile used after the reload", () => {
  const addon = loggedIn();
  addon.slash("profile new Raid");
  addon.slash("profile Raid");
  addon.eval("__heard = 0 ns.OnProfileChanged(function() __heard = __heard + 1 end)");
  const text = encoded(addon, "parts", `{ format = 2, parts = { "global" }, theme = { reduceMotion = true } }`);
  const done = addon.eval(`local m, r = ns.ImportProfile(${JSON.stringify(text)}) return { m, r.notes[#r.notes], r.reload }`);
  expect(done, "it names Raid, backs Raid up and still offers the reload").toEqual(["Imported global settings into profile Raid.", "Profile Raid as it was before this import is saved as profile Raid backup.", true]);
  expect(addon.eval("return { VanguardDB.profiles.Raid.theme.reduceMotion, (VanguardDB.profiles.Default.theme or {}).reduceMotion == true, __heard }"), "Raid got it, the running profile is untouched, no listener heard").toEqual([true, false, 0]);
  addon.eval("ns.ApplyPendingProfile()");
  expect(addon.eval("return ns.Theme.Settings().reduceMotion"), "after the reload's switch the part is there").toBe(true);
  const plain = encoded(addon, "parts", `{ format = 2, parts = { "global" }, theme = { reduceMotion = false } }`);
  imports(addon, plain);
  expect(addon.eval("return { ns.Theme.Settings().reduceMotion, __heard }"), "with no switch waiting it lands in the running profile and the listeners hear it twice (after the one the reload switch made)").toEqual([false, 3]);
});
it("H30-5-1 a partial import into the waiting profile keeps that profile's own pixel-perfect scale, not the one on screen", () => {
  const addon = loggedIn();
  addon.slash("profile new Raid");
  addon.slash("profile Raid");
  addon.eval("ns.Theme.Settings().pixelScale = true VanguardDB.profiles.Raid.theme = { pixelScale = false, pixelMultiple = 2 }");
  const text = encoded(addon, "parts", `{ format = 2, parts = { "global" }, theme = { pixelScale = true, pixelMultiple = 1, reduceMotion = true } }`);
  imports(addon, text);
  expect(addon.eval("local t = VanguardDB.profiles.Raid.theme return { t.pixelScale, t.pixelMultiple, t.reduceMotion }"), "Raid keeps its own switch and multiple").toEqual([false, 2, true]);
  addon.eval("VanguardDB.profiles.Raid.theme = nil");
  imports(addon, text);
  expect(addon.eval("local t = VanguardDB.profiles.Raid.theme return { t.pixelScale == nil, t.pixelMultiple == nil }"), "a waiting profile with no theme of its own takes neither from the string").toEqual([true, true]);
});
it("profile strings carry their format and version, and an older string is upgraded before anything is saved", () => {
  const addon = loggedIn();
  expect(addon.eval("local _, d = ns.Serialize.Decode(ns.ExportProfile()) return { d.format, type(d.addonVersion) }"), "every string says its format and the version that made it").toEqual([2, "string"]);
  // TEST-ONLY whole profile from before formats (ForeverUI's prefix), with the old bar style name.
  const old = encoded(addon, "profile", '{ theme = { barTexture = "forever", reduceMotion = true } }', true);
  const whole = imports(addon, old);
  expect(whole.m, "it imports as a new profile, as before").toBe("Imported as profile Imported; this character will use it after a reload.");
  expect(addon.eval("local t = VanguardDB.profiles.Imported return { t.theme.barTexture, t.format == nil, t.addonVersion == nil }"), "its tables went through their upgrades (ns.Migrate) first; the string's own keys aren't kept").toEqual(["vanguard", true, true]);
  expect(whole.notes.length, "the renamed bar style is no missing texture: the only note is the backup").toBe(1);
  addon.eval('VanguardDB.profiles.Imported.theme.reduceMotion = true VanguardDB.profiles.Imported.theme.barTexture = "soft"');
  // TEST-ONLY module string from before formats: the theme table alone, under its name.
  const mod = imports(addon, encoded(addon, "theme", '{ barTexture = "forever" }', true));
  expect(mod.m, "a module's string imports into the profile used after the reload (Imported is waiting)").toBe("Imported theme settings into profile Imported.");
  expect(addon.eval("local t = VanguardDB.profiles.Imported.theme return { t.barTexture, t.reduceMotion }"), "upgraded, and merged: what it doesn't carry keeps its local value").toEqual(["vanguard", true]);
  expect(imports(addon, encoded(addon, "profile", "{ format = 3 }")).why, "a string from a newer Vanguard says so").toBe("it was made by a newer version of Vanguard: update Vanguard, then import it again");
  expect(imports(addon, encoded(addon, "talents", '{ class = "MAGE" }')).why, "another kind of Vanguard string is named").toBe("it's a talents string, not a profile string");
  expect(imports(addon, "garbage").why, "and the old reasons stand").toBe("not a Vanguard profile string");
});
it("a partial string merges into the profile: what it carries wins, what it doesn't keeps its local value", () => {
  const src = loggedIn();
  src.eval('ns.Profile().positions = { uf_player = { point = "TOP", relPoint = "TOP", x = 1, y = -2 } } ns.Theme.Settings().reduceMotion = true');
  const layout = src.eval('return ns.ExportProfile("layout")');
  expect(layout.startsWith("VG1:parts:"), "a part's string").toBe(true);
  const dst = loggedIn();
  dst.eval('ns.Profile().positions = { uf_player = { point = "LEFT", relPoint = "LEFT", x = 5, y = 5, scale = 1.5 }, minimap = { point = "TOPRIGHT", relPoint = "TOPRIGHT", x = -3, y = -3 } }');
  expect(imports(dst, layout), "it imports into the active profile, and a reload applies it").toMatchObject({ m: "Imported layout settings into profile Default.", reload: true });
  expect(dst.eval("return ns.Profile().positions.uf_player"), "a frame the string places takes its spot whole").toEqual({ point: "TOP", relPoint: "TOP", x: 1, y: -2 });
  expect(dst.eval("return { ns.Profile().positions.minimap.x, ns.Theme.Settings().reduceMotion }"), "a frame it doesn't place keeps its own, and settings outside the layout stay").toEqual([-3, false]);
  dst.eval("local s = ns.Settings('InfoStrip') s.dps, s.gold = false, false");
  // TEST-ONLY partial string from a version whose InfoStrip had only the DPS switch.
  imports(dst, encoded(dst, "parts", '{ format = 2, parts = { "InfoStrip" }, InfoStrip = { dps = true } }'));
  expect(dst.eval("return { ns.Settings('InfoStrip').dps, ns.Settings('InfoStrip').gold }"), "a module's settings merge key by key").toEqual([true, false]);
  dst.eval("ns.Settings('Situations').overrides = { raid = { settings = { InfoStrip = { dps = true } } }, party = { positions = { minimap = { scale = 2 } } } }");
  // TEST-ONLY Situations part with a raid override that only fades the minimap.
  imports(dst, encoded(dst, "parts", '{ format = 2, parts = { "situations" }, Situations = { overrides = { raid = { positions = { minimap = { alpha = 0.5 } } } } } }'));
  expect(dst.eval("local o = ns.Settings('Situations').overrides return { o.raid.settings == nil, o.raid.positions.minimap.alpha, o.party.positions.minimap.scale }"), "a situation's override is replaced whole; the others stay").toEqual([true, 0.5, 2]);
  expect(imports(dst, encoded(dst, "parts", "{ format = 2 }")).m, "a string that names no parts still says where it went").toBe("Imported its settings into profile Default.");
});
it("a partial string that carries the theme keeps this player's own Pixel-perfect switch and multiple", () => {
  const src = loggedIn("", { savedVariables: "VanguardDB.profiles.Default = { theme = { pixelScale = true, pixelMultiple = 2, reduceMotion = true } }\n" });
  const global = src.eval('return ns.ExportProfile("global")');
  const dst = loggedIn();
  expect(imports(dst, global).m, "the Global settings part imports into the profile in use").toMatch(/^Imported .* into profile Default\.$/);
  expect(dst.eval("local t = ns.Theme.Settings() return { t.pixelScale, t.pixelMultiple, t.reduceMotion }"), "the string's theme, without the other screen's pixel-perfect scale").toEqual([false, 0, true]);
});
it("export with Include parts: /vg export <part ...>, and the export panel's switches", () => {
  const addon = loggedIn();
  addon.eval('ns.Profile().positions = { uf_player = { point = "TOP", relPoint = "TOP", x = 1, y = -2 } } ns.Profile().ActionBars = { backing = "on" }');
  const parts = addon.eval("return ns.ProfileParts()");
  expect(parts.slice(0, 3), "the parts: layout, situations overrides and global settings first").toEqual(["layout", "situations", "global"]);
  expect(parts.slice(3), "then each module with saved settings, by name").toEqual([...parts.slice(3)].sort());
  // The export string's tables: whether it has positions, theme and InfoStrip, and its parts list.
  const holds = (lua) => addon.eval(`local _, d = ns.Serialize.Decode(${lua}) return { d.positions ~= nil, d.theme ~= nil, d.InfoStrip ~= nil, d.parts and table.concat(d.parts, " ") or "whole" }`);
  expect(holds('ns.ExportProfile("LAYOUT")'), "a part by name, in any case").toEqual([true, false, false, "layout"]);
  expect(holds("ns.ExportProfile(ns.ProfileParts())"), "every part is the whole profile").toEqual([true, true, true, "whole"]);
  addon.slash("export layout infostrip");
  expect(addon.eval("return Vanguard_TextDialog.title:GetText()"), "/vg export takes several parts").toBe("Vanguard export (layout infostrip)  Ctrl+C to copy");
  expect(holds("Vanguard_TextEdit:GetText()"), "and the string holds just those").toEqual([true, false, true, "layout InfoStrip"]);
  addon.clearChat();
  addon.slash("export layout TEST-ONLY");
  expect(chatHas(addon, /Nothing to export: nothing saved for TEST-ONLY yet\.$/), "a part with nothing saved is named").toBe(true);
  addon.slash("export pick");
  // The panel: its title, whether it shows, and for each switch shown its label and whether it is on.
  const panel = () => addon.eval(`local f = Vanguard_ExportDialog local out = { title = f.title:GetText(), shown = f:IsShown(), rows = {} }
    for _, r in ipairs(f.rows) do if r:IsShown() then out.rows[#out.rows + 1] = { r.label:GetText(), r.get() == true } end end
    return out`);
  const opened = panel();
  expect([opened.title, opened.shown, opened.rows.length], "/vg export pick opens the panel with a switch per part").toEqual(["Export: what to include", true, parts.length]);
  expect(opened.rows.slice(0, 3), "named for the player, every one on").toEqual([["Layout (positions and movers)", true], ["Situations overrides", true], ["Global settings (theme, modules list, skins)", true]]);
  // The label of the row for this part, when the profile has it.
  const labelOf = (part) => addon.eval(`for i, p in ipairs(ns.ProfileParts()) do if p == "${part}" then return Vanguard_ExportDialog.rows[i].label:GetText() end end`);
  expect(labelOf("ActionBars"), "a module row reads as the Modules page names it, not by its key (B2-8)").toBe("Action bars");
  const dialog = "Vanguard_ExportDialog";
  expect(titleOf(addon, dialog), "a window title: the display role in the text colour, T.SPACE.pad in, on the close button's line").toEqual({ size: titleSize(addon), text: true, left: 16, mid: -24 });
  expect(closeOf(addon, dialog), "with the X where every window has it").toEqual([px(addon, 24), px(addon, 24), true]);
  expect([escapes(addon, dialog), alphaOf(addon, dialog)], "Escape closes it; the dialog alpha").toEqual([true, 0.98]);
  const note = addon.frame(`${dialog}.note`);
  expect([note.font.size, isTok(addon, note.textColor, "muted"), insets(addon, `${dialog}.note`, dialog).slice(0, 2)], "the note is small muted, T.SPACE.pad in, under the head (40)").toEqual([addon.eval("return ns.Theme.RoleSize('small')"), true, [16, 40]]);
  expect(insets(addon, `${dialog}.view`, dialog).slice(0, 3), "the list is T.SPACE.pad in on the left and a thumb's gutter (12) more on the right, under the note (a gap of 8)").toEqual([16, 40 + addon.eval(`return ${dialog}.note:GetHeight()`) + 8, 28]);
  expect(addon.eval(`return { ${dialog}.rows[1]:GetWidth(), ${dialog}.rows[1]:GetHeight(), ${dialog}.rows[2]:GetTop() - ${dialog}.rows[1]:GetTop(), ${dialog}.view.child:GetHeight() }`), "a switch row as wide as the list, a list row (28) tall, the list as tall as its rows").toEqual([376, 28, -28, 28 * parts.length]);
  expect(thumbOf(addon, `${dialog}.view`, dialog), "more parts than fit: the thumb shows, in the right pad").toEqual([true, true, 16]);
  // Clicks the button the Lua expression names.
  const click = (lua) => addon.eval(`local b = ${lua} b:GetScript("OnClick")(b)`);
  click("Vanguard_ExportDialog.none");
  expect(panel().rows.every((r) => r[1] === false), "None turns every switch off").toBe(true);
  click("Vanguard_ExportDialog.export");
  expect(addon.eval("return Vanguard_ExportDialog.problem:GetText()"), "with nothing on, Export says so above the buttons").toBe("Switch on at least one part to export.");
  expect([panel().title, addon.eval("return ns.Theme.ColorToken(Vanguard_ExportDialog.problem)")], "the title stays the window's name; the line is warn").toEqual(["Export: what to include", "warn"]);
  click("Vanguard_ExportDialog.rows[1]");
  expect(addon.eval("return Vanguard_ExportDialog.problem:GetText()"), "switching a part on clears it").toBe("");
  click("Vanguard_ExportDialog.export");
  expect([panel().shown, addon.eval("return Vanguard_TextDialog.title:GetText()")], "Export closes the panel and shows the string for what is on").toEqual([false, "Vanguard export (layout)  Ctrl+C to copy"]);
  expect(holds("Vanguard_TextEdit:GetText()"), "only the layout").toEqual([true, false, false, "layout"]);
  addon.eval("ns.Profile().InfoStrip = nil ns.ExportDialog()");
  const again = panel();
  expect([again.title, again.rows.length, again.rows.every((r) => r[1])], "opened again: its title back, every switch on, one for each part there is now").toEqual(["Export: what to include", parts.length - 1, true]);
  click("Vanguard_ExportDialog.none");
  click("Vanguard_ExportDialog.all");
  click("Vanguard_ExportDialog.export");
  expect(addon.eval("return Vanguard_TextDialog.title:GetText()"), "everything on is the whole profile").toBe("Vanguard export (profile Default)  Ctrl+C to copy");
  expect(addon.eval("return Vanguard_TextEdit:GetText():sub(1, 12)")).toBe("VG1:profile:");
  addon.eval("ns.ExportDialog()");
  expect([buttonOf(addon, `${dialog}.cancel`), buttonOf(addon, `${dialog}.export`)], "the dismiss button reads Cancel, beside the Export primary (the panel's one accent button); both standalone buttons, 120 wide").toEqual([[false, "Cancel", 26, 120], [true, "Export", 26, 120]]);
  expect(addon.eval(`return { ${dialog}.all:GetWidth(), ${dialog}.none:GetWidth(), ${dialog}.all:GetHeight(), ${dialog}.chrome.close ~= ${dialog}.cancel }`), "All and None are the small pair; the X is not the Cancel button").toEqual([60, 60, 26, true]);
  expect(insets(addon, `${dialog}.export`, dialog).slice(2), "Export a pad from the corner").toEqual([16, 16]);
  click("Vanguard_ExportDialog.cancel");
  expect(panel().shown, "Cancel closes it").toBe(false);
  addon.eval("ns.ExportDialog()");
  addon.click(`${dialog}.chrome.close`);
  expect(panel().shown, "so does the X").toBe(false);
  addon.eval("ns.ExportDialog()");
  pressEscape(addon);
  expect(panel().shown, "and Escape").toBe(false);
  addon.eval("local all = ns.ProfileParts ns.ProfileParts = function() return { 'layout', 'global' } end ns.ExportDialog() ns.ProfileParts = all");
  expect([panel().rows.length, thumbOf(addon, `${dialog}.view`, dialog)[0]], "two parts fit the list: no thumb").toEqual([2, false]);
});
it("every import backs up the profile in use first, into one rolling backup profile", () => {
  const addon = loggedIn();
  addon.eval("ns.Theme.Settings().reduceMotion = true");
  expect(addon.eval("return ns.BackupProfile()"), "the backup is named after the profile").toBe("Default backup");
  expect(addon.eval("local b = VanguardDB.profiles['Default backup'] return { b ~= ns.Profile(), b.theme ~= ns.Profile().theme, b.theme.reduceMotion }"), "a copy of it").toEqual([true, true, true]);
  // TEST-ONLY partial string that turns Reduce motion off.
  const off = encoded(addon, "parts", '{ format = 2, parts = { "global" }, theme = { reduceMotion = false } }');
  addon.clearChat();
  importText(addon, off);
  expect(chatHas(addon, /Profile Default as it was before this import is saved as profile Default backup\./), "the import says where the profile as it was is").toBe(true);
  expect(addon.eval("return { ns.Theme.Settings().reduceMotion, VanguardDB.profiles['Default backup'].theme.reduceMotion }"), "and the backup has it").toEqual([false, true]);
  importText(addon, off);
  expect(addon.eval("return { ns.ProfileNames(), VanguardDB.profiles['Default backup'].theme.reduceMotion }"), "the next import replaces the same backup").toEqual([["Default", "Default backup"], false]);
  // TEST-ONLY 32-character profile names: one that needs cutting, and one whose backup name would be its own.
  const backupOf = (name) => addon.eval(`VanguardDB.profiles["${name}"] = {} VanguardCharDB.profile = "${name}" return ns.BackupProfile()`);
  expect(backupOf(`TEST-ONLY ${"x".repeat(22)}`), "a long name is cut to fit 32 characters").toBe(`TEST-ONLY ${"x".repeat(15)} backup`);
  expect(backupOf(`TEST-ONLY ${"x".repeat(15)} backup`), "and the backup is never the profile in use").toBe(`TEST-ONLY ${"x".repeat(13)} backup 2`);
});
it("two long profile names that are cut alike each keep their own backup", () => {
  const addon = loggedIn();
  const [a, b] = [`${"A".repeat(31)}1`, `${"A".repeat(31)}2`];
  // The backup name for a profile that is the one in use, after the backup is made.
  const backupFor = (name) => addon.eval(`VanguardDB.profiles["${name}"] = { marker = "${name}" } VanguardCharDB.profile = "${name}" return ns.BackupProfile()`);
  const [one, two, again] = [backupFor(a), backupFor(b), backupFor(a)];
  expect([one, two, again], "the second gets the next free name; the first profile's backup is reused").toEqual([`${"A".repeat(25)} backup`, `${"A".repeat(23)} backup 2`, `${"A".repeat(25)} backup`]);
  expect(addon.eval(`return { VanguardDB.profiles["${one}"].marker, VanguardDB.profiles["${two}"].marker }`), "neither backup replaced the other").toEqual([a, b]);
  addon.eval(`VanguardCharDB.profile = "Default" ns.DeleteProfile("${two}")`);
  expect(addon.eval(`return VanguardDB.backupOf["${two}"]`), "deleting a backup frees its name").toBeNull();
  addon.eval("VanguardDB.backupOf = 7");
  expect(backupFor(b), "with the notes gone (damaged), the plain name holds an unrecorded profile, which is never overwritten: the next free name").toBe(`${"A".repeat(23)} backup 2`);
});
// A profile string made on `maker` ("retail" or "forever") with the saved tables `lua`, then imported whole on the other client;
// returns the imported profile's UnitFrames and InstancePrep.want.bandages as { levels, health, bandages }.
function importedOnOtherClient(maker, lua) {
  const from = loggedIn(`ns.Profile().UnitFrames = ${lua.unit}`, maker === "retail" ? { client: RETAIL_CLIENT } : {});
  from.eval(`ns.Profile().InstancePrep = ${lua.prep}`);
  const text = from.eval("return ns.ExportProfile()");
  const here = loggedIn("", maker === "retail" ? {} : { client: RETAIL_CLIENT });
  here.eval(`ns.ImportProfile(${JSON.stringify(text)})`);
  return here.eval("local p = VanguardDB.profiles.Imported local w = p.InstancePrep and p.InstancePrep.want return { tostring(p.UnitFrames and p.UnitFrames.showLevel), tostring(p.UnitFrames and p.UnitFrames.healthFormat), tostring(w and w.bandages) }");
}
it("a string from the other client brings that client's defaults in as no choice, so this client's own fill in", () => {
  const retail = importedOnOtherClient("retail", { unit: "{ showLevel = false, healthFormat = 'value' }", prep: "{ want = { bandages = 0 } }" });
  expect(retail, "Retail defaults on Forever: all three cleared").toEqual(["nil", "nil", "nil"]);
  const forever = importedOnOtherClient("forever", { unit: "{ showLevel = true, healthFormat = 'percent' }", prep: "{ want = { bandages = 10 } }" });
  expect(forever, "Forever defaults on Retail: all three cleared").toEqual(["nil", "nil", "nil"]);
});
it("a string from the other client keeps a value that differs from its maker's default", () => {
  const kept = importedOnOtherClient("retail", { unit: "{ showLevel = true, healthFormat = 'percent' }", prep: "{ want = { bandages = 5 } }" });
  expect(kept, "a real choice on Retail stays on Forever").toEqual(["true", "percent", "5"]);
});
it("a string from the same client, or with no client stamp, keeps every value", () => {
  const same = loggedIn("", { client: RETAIL_CLIENT });
  same.eval("ns.Profile().UnitFrames = { showLevel = false, healthFormat = 'value' }");
  const text = same.eval("return ns.ExportProfile()");
  same.eval("ns.Profile().UnitFrames.boss = false");
  same.eval(`ns.ImportProfile(${JSON.stringify(text)})`);
  expect(same.eval("local p = VanguardDB.profiles.Imported.UnitFrames return { p.showLevel, p.healthFormat }"), "same client: unchanged").toEqual([false, "value"]);
  const addon = loggedIn();
  const old = addon.eval("return ns.Serialize.Encode('profile', { format = 2, UnitFrames = { showLevel = false, healthFormat = 'value' } })");
  addon.eval(`ns.ImportProfile(${JSON.stringify(old)})`);
  expect(addon.eval("local p = VanguardDB.profiles.Imported.UnitFrames return { p.showLevel, p.healthFormat }"), "no client field: left as written").toEqual([false, "value"]);
});
it("a parts string from the other client drops its client defaults too", () => {
  const from = loggedIn("", { client: RETAIL_CLIENT });
  from.eval("ns.Profile().UnitFrames = { showLevel = false, healthFormat = 'value', boss = false }");
  const text = from.eval("return ns.ExportProfile('UnitFrames')");
  const here = loggedIn("");
  here.eval(`ns.ImportProfile(${JSON.stringify(text)})`);
  expect(here.eval("local u = ns.Profile().UnitFrames return { u.showLevel, u.healthFormat, u.boss }"), "the choice stays, the Retail defaults give way to Forever's").toEqual([true, "percent", false]);
  const set = loggedIn("");
  set.eval("ns.Profile().UnitFrames.showLevel = false ns.Profile().UnitFrames.healthFormat = 'value'");
  set.eval(`ns.ImportProfile(${JSON.stringify(text)})`);
  expect(set.eval("local u = ns.Profile().UnitFrames return { u.showLevel, u.healthFormat }"), "over the player's own values: Forever's defaults come in, not the old values").toEqual([true, "percent"]);
});
it("an import's backup never overwrites a profile another character or a spec uses", () => {
  // TEST-ONLY: another character runs on "Default backup", and this character's spec 2 uses "Default backup 2".
  const sv = 'VanguardDB.profiles = { Default = {}, ["Default backup"] = { marker = "other" }, ["Default backup 2"] = { marker = "spec" } }\nVanguardDB.guard = { chars = { ["TEST-ONLY Other-Realm"] = { profile = "Default backup", stamp = 1 }, broken = "x" } }\nVanguardCharDB.specProfiles = { [2] = "Default backup 2" }';
  const addon = loggedIn("", { savedVariables: sv });
  const backup = addon.eval('return (select(2, ns.ImportProfile(ns.Serialize.Encode("profile", ns.StampPayload({ theme = { accent = "copper" } }))))).backup');
  expect(backup, "the backup takes the next free name").toBe("Default backup 3");
  expect(addon.eval('return { VanguardDB.profiles["Default backup"].marker, VanguardDB.profiles["Default backup 2"].marker }'), "the profiles in use keep their settings").toEqual(["other", "spec"]);
  expect(addon.eval('VanguardDB.profiles["Default backup 3"] = nil VanguardDB.guard = nil VanguardCharDB.specProfiles = nil return ns.BackupProfile()'), "a file without a guard or spec map: the two names still hold unrecorded profiles, so the next free one").toBe("Default backup 3");
});
it("hunt setup: a backup never overwrites a profile that is not a recorded backup of that source, and a recorded one is reused", () => {
  const addon = loggedIn();
  addon.eval('VanguardDB.profiles["Default backup"] = { marker = "mine" }');
  const imported = addon.eval('return (select(2, ns.ImportProfile(ns.Serialize.Encode("profile", ns.StampPayload({ theme = { accent = "copper" } }))))).backup');
  expect(imported, "a hand-made Default backup survives an import: the backup goes to the next name").toBe("Default backup 2");
  expect(addon.eval('return { VanguardDB.profiles["Default backup"].marker, VanguardDB.backupOf["Default backup 2"] }'), "and it is recorded").toEqual(["mine", "Default"]);
  addon.eval("VanguardCharDB.profile = 'Default' VanguardCharDB.pendingProfile = nil");
  expect(addon.eval("return ns.BackupProfile()"), "the recorded backup is reused").toBe("Default backup 2");
  addon.eval("VanguardDB.setupDone = true VanguardCharDB.setupDone = true");
  expect(addon.eval("ns.Setup.Open() ns.Setup.Backup() return VanguardDB.profiles['Default backup'].marker"), "a setup backup leaves the hand-made one alone too").toBe("mine");
});
it("importing a string that matches a profile here uses that profile instead of making a copy", () => {
  const addon = loggedIn();
  const own = addon.eval("return ns.ExportProfile()");
  addon.clearChat();
  importText(addon, own);
  expect(chatHas(addon, /This string matches profile Default, which this character already uses: nothing new to import\./), "your own export says it is the profile you use").toBe(true);
  expect(addon.eval("return { VanguardDB.profiles.Imported == nil, Vanguard_Question == nil or not Vanguard_Question:IsShown(), Vanguard_Reload == nil or not Vanguard_Reload:IsShown(), Vanguard_TextDialog:IsShown() }"), "no copy is made, nothing is asked about the UI scale (nothing was imported) and no reload is offered").toEqual([true, true, true, false]);
  addon.eval("VanguardDB.profiles.Raid = ns.Copy(ns.Profile()) ns.Theme.Settings().reduceMotion = not ns.Theme.Settings().reduceMotion");
  expect(imports(addon, own), "a string matching another profile switches to it").toMatchObject({ m: "This string matches profile Raid; this character will use it after a reload.", reload: true });
  expect(addon.eval("return { VanguardCharDB.pendingProfile, VanguardDB.profiles.Imported == nil }")).toEqual(["Raid", true]);
});
it("a whole string exported from another profile matches it although Pixel-perfect differs there, and writes nothing into it", () => {
  const addon = loggedIn();
  addon.slash("profile new Raid");
  const raidText = addon.eval(`VanguardDB.profiles.Raid = ns.Copy(ns.Profile())
    VanguardDB.profiles.Raid.theme.pixelScale = true
    VanguardDB.profiles.Raid.theme.reduceMotion = true
    local keep = VanguardCharDB.profile
    VanguardCharDB.profile = "Raid"
    local s = ns.ExportProfile()
    VanguardCharDB.profile = keep
    return s`);
  expect(imports(addon, raidText), "it matches Raid instead of making a copy").toMatchObject({ m: "This string matches profile Raid; this character will use it after a reload.", reload: true });
  expect(addon.eval("return { VanguardDB.profiles.Imported == nil, VanguardDB.profiles.Raid.theme.pixelScale }"), "Raid's own switch is kept").toEqual([true, true]);
});
it("an import names each font, bar and panel texture this client doesn't have, and what it draws instead", () => {
  const addon = loggedIn('LibStub("LibSharedMedia-3.0"):Register("font", "TEST-ONLY Shared", [[Interface\\AddOns\\TestOnly\\Font.ttf]])');
  // TEST-ONLY theme naming a font and a bar texture no addon shares here.
  const text = encoded(addon, "parts", '{ format = 2, parts = { "global" }, theme = { font = "TEST-ONLY Missing", barTexture = "TEST-ONLY Gone", panelTexture = "TEST-ONLY Lost" } }');
  addon.clearChat();
  importText(addon, text);
  expect(chatHas(addon, /Font not found: TEST-ONLY Missing \(no addon here shares it\)\. Vanguard uses its default font instead\./), "a missing font is named, with what is used instead").toBe(true);
  expect(chatHas(addon, /Bar texture not found: TEST-ONLY Gone \(no addon here shares it\)\. Vanguard uses its Vanguard bar texture instead\./), "and a missing bar texture").toBe(true);
  expect(chatHas(addon, /Panel texture not found: TEST-ONLY Lost \(no addon here shares it\)\. Vanguard draws its windows flat instead\./), "and a missing panel texture").toBe(true);
  expect(addon.eval("return { ns.Theme.Settings().font, ns.Theme.BarTexture() == ns.Theme.Texture('Bar') }"), "the names stay saved, and Vanguard's own are drawn").toEqual(["TEST-ONLY Missing", true]);
  // How many lines ns.MissingMedia gives for a theme (a Lua table).
  const found = (lua) => addon.eval(`return #ns.MissingMedia({ theme = ${lua} })`);
  expect([found('{ font = "TEST-ONLY Shared", barTexture = "soft", panelTexture = "stone" }'), found('{ panelTexture = "flat" }'), found('{ font = "client" }'), found('{ font = "" }'), found('{ font = [[Fonts\\TEST-ONLY.ttf]] }'), addon.eval("return #ns.MissingMedia({})")], "a shared font, Vanguard's bars and panel textures, Flat, the game's font and a font path are found").toEqual([0, 0, 0, 0, 0, 0]);
});
it("an import prints the string's font and part names as written: their | codes are doubled, never read as colours or links", () => {
  const addon = loggedIn();
  // TEST-ONLY names holding colour codes, as a crafted string might.
  const text = encoded(addon, "parts", '{ format = 2, parts = { "|cffff0000P|r" }, theme = { font = "|cffff0000X|r" } }');
  addon.clearChat();
  importText(addon, text);
  expect(chatHas(addon, /Font not found: \|\|cffff0000X\|\|r /), "the font's name shows its codes doubled in chat").toBe(true);
  expect(chatHas(addon, /(^|[^|])\|cffff0000/), "no chat line holds an undoubled code").toBe(false);
  expect(imports(addon, text).m, "the part names are doubled too").toMatch(/^Imported \|\|cffff0000P\|\|r settings into profile Default\.$/);
});
it("an import names a font path this client can't load (N7-1)", () => {
  const addon = loggedIn("__wfgStub.missingFonts[ [[Interface\\AddOns\\Gone\\f.ttf]] ] = true");
  const text = encoded(addon, "parts", '{ format = 2, parts = { "global" }, theme = { font = [[Interface\\AddOns\\Gone\\f.ttf]] } }');
  addon.clearChat();
  importText(addon, text);
  expect(chatHas(addon, /Font not found: Interface\\AddOns\\Gone\\f\.ttf/), "the missing path is named").toBe(true);
});
// A TEST-ONLY profile big enough to take many frames at a small budget: its string.
const BIG = `local t = {} for i = 1, 400 do t["TEST-ONLY key " .. i] = i end ns.Profile().TestOnlyBig = t return ns.ExportProfile()`;
it("a large string is imported across frames, with its progress in the box's title", () => {
  const text = loggedIn().eval(BIG);
  const addon = loggedIn();
  addon.eval("ns.Serialize.BUDGET = 20");
  importText(addon, text);
  // The import box's title, whether its Import button shows, and the profile staged (false before).
  const state = () => addon.eval("return { Vanguard_TextDialog.title:GetText(), Vanguard_TextDialog.primary:IsShown(), VanguardCharDB.pendingProfile or false }");
  const first = state();
  expect(first[0], "the box's title shows how far it has got").toMatch(/^Importing… \d+%$/);
  expect(first.slice(1), "its Import button is put away, and nothing is imported yet").toEqual([false, false]);
  addon.clearChat();
  importText(addon, text);
  expect(chatHas(addon, /Import failed: an import is still running\./), "a second import waits for the first").toBe(true);
  const seen = [];
  for (let frames = 0; frames < 400 && !addon.eval("return Vanguard_SafeTryDialog ~= nil and Vanguard_SafeTryDialog:IsShown()"); frames++) {
    const percent = state()[0].match(/^Importing… (\d+)%$/);
    if (percent) seen.push(Number(percent[1]));
    addon.update(0.02);
  }
  expect(seen.length, "it took many frames").toBeGreaterThan(5);
  expect(seen.every((p, i) => i === 0 || p >= seen[i - 1]), `the percentage only goes up (${seen.join(" ")})`).toBe(true);
  expect(state()[2], "read, Safe try opens on it, and nothing is imported yet").toBe(false);
  runFrames(addon, 400);
  expect(addon.eval("return { VanguardCharDB.pendingProfile, VanguardDB.profiles.Imported.TestOnlyBig['TEST-ONLY key 400'], Vanguard_TextDialog:IsShown() }"), "then it finishes like any import").toEqual(["Imported", 400, false]);
});
// Starts a large import in the box and runs the frames until it would have finished: what is staged (false for nothing).
function bigImportThen(action) {
  const text = loggedIn().eval(BIG);
  const addon = loggedIn();
  addon.eval("ns.Serialize.BUDGET = 20");
  importText(addon, text);
  expect(addon.eval("return Vanguard_TextDialog.title:GetText()"), "the import is under way").toMatch(/^Importing… \d+%$/);
  action(addon);
  runFrames(addon, 400);
  return addon;
}
it("Cancel on the import box stops a large string that is still being read", () => {
  const addon = bigImportThen((a) => a.eval('local c = Vanguard_TextDialog.close c:GetScript("OnClick")(c)'));
  expect(addon.eval("return { VanguardCharDB.pendingProfile or false, VanguardDB.profiles.Imported or false }"), "nothing is imported or staged").toEqual([false, false]);
  expect(chatHas(addon, /Import failed|backup/), "and nothing is said about it").toBe(false);
  addon.clearChat();
  importText(addon, "VG1:x:0000:AAAA");
  expect(chatHas(addon, /an import is still running/), "a new import is not held up by the cancelled one").toBe(false);
});
// ns.ShowText replaces the box's text, which is what the player sees as the import being dropped for it.
it("text opening in the import box (such as /vg export) stops the import and stays open", () => {
  const addon = bigImportThen((a) => a.eval('ns.ShowText("Other text", "TEST-ONLY other")'));
  expect(addon.eval("return { VanguardCharDB.pendingProfile or false, Vanguard_TextDialog:IsShown(), Vanguard_TextDialog.title:GetText() }")).toEqual([false, true, "Other text"]);
});
// H48-10-3: another feature's paste box takes the box over, which ends the import it was showing.
it("another paste box opening while a large import runs ends the import, and the new box is usable", () => {
  const addon = bigImportThen((a) => a.eval('ns.AskText("TEST-ONLY other box", function() end)'));
  expect(addon.eval("return { VanguardCharDB.pendingProfile or false, Vanguard_TextDialog.title:GetText(), Vanguard_TextDialog.primary:IsShown() }"), "no import, and the new box shows its title and its button").toEqual([false, "TEST-ONLY other box", true]);
});
it("/vg import while an import runs is refused, and leaves the running import going", () => {
  const text = loggedIn().eval(BIG);
  const addon = loggedIn();
  addon.eval("ns.Serialize.BUDGET = 20");
  importText(addon, text);
  addon.clearChat();
  addon.slash("import");
  expect([chatHas(addon, /Import failed: an import is still running\./), addon.eval("return ns.ImportRunning()")], "refused before the box is asked for").toEqual([true, true]);
  runFrames(addon, 400);
  expect(addon.eval("return { VanguardCharDB.pendingProfile, ns.ImportRunning() }"), "it finished by itself").toEqual(["Imported", false]);
});
it("hiding every UI (Alt-Z hides UIParent, not the box) does not cancel a large import", () => {
  const addon = bigImportThen((a) => a.eval("Vanguard_TextDialog.__scripts.OnHide(Vanguard_TextDialog)"));
  expect(addon.eval("return VanguardCharDB.pendingProfile"), "the import went on").toBe("Imported");
});
it("a large string that fails part way says why, and a failing step ends the import", () => {
  const text = loggedIn().eval(BIG);
  const addon = loggedIn();
  addon.eval("ns.Serialize.BUDGET = 20");
  addon.clearChat();
  importText(addon, text.slice(0, -40));
  runFrames(addon, 50);
  expect(chatHas(addon, /Import failed: the string is incomplete \(was it cut off when pasting\?\)\./), "a cut-off string is found out after its checksum").toBe(true);
  expect(addon.eval("return { Vanguard_TextDialog.title:GetText(), Vanguard_TextDialog.primary:IsShown() }"), "and the box is back, to paste again").toEqual(["Paste a Vanguard string, setting lines or a plan, then Import", true]);
  expectErrors("profile import: eval:2: TEST-ONLY import failure");
  addon.eval('ns.ApplyImport = function() error("TEST-ONLY import failure") end ns.SafeTry.Read = ns.ApplyImport');
  importText(addon, "VG1:x:0000:AAAA");
  expect(chatHas(addon, /Import failed: something went wrong while importing it \(see \/vg errors\)\./), "a step that fails ends the import with a reason").toBe(true);
  const sync = addon.eval(`ns.ApplyImport = function(scope) return scope end
    local timer, steps, said = C_Timer, {}, nil
    C_Timer = nil
    ns.StartImport(${JSON.stringify(text)}, function(p) steps[#steps + 1] = p end, function(m) said = m end)
    C_Timer = timer
    return { #steps, said }`);
  expect(sync[1], "without the client's timer every step runs at once").toBe("profile");
  expect(sync[0]).toBeGreaterThan(5);
});
// Settings-loss guard (Core/SettingsGuard.lua) -----------------------------------------------------

// Logs out (the guard leaves its stamps and backup), then logs in again with `account` and `char` Lua
// for the saved files (each defaults to what the first session saved; "nil" drops a file).
function relog(addon, { account, char, extra = CLICK_LUA } = {}) {
  addon.fire("PLAYER_LOGOUT");
  const sv = addon.savedVariables();
  const next = createAddon({ savedVariables: `VanguardDB = ${account ?? luaValue(sv.account)}\nVanguardCharDB = ${char ?? luaValue(sv.char)}\n` });
  next.eval(extra);
  next.login();
  return next;
}

it("export panel: in Spanish at 130% its rows stack by their heights and None holds its label (B2-4)", () => {
  const addon = createAddon({ savedVariables: SETUP_DONE, textFit: true, client: '__wfgWorld.locale = "esES"' });
  addon.login();
  addon.eval("ns.Theme.Settings().textScale = 1.3 ns.Theme.Refresh() ns.ExportDialog()");
  // For each shown switch: whether its caption is inside it, its height, and whether the next one starts at its bottom.
  const rows = addon.eval(`local rows, out = Vanguard_ExportDialog.rows, {}
    for i, r in ipairs(rows) do
      if r:IsShown() then out[#out + 1] = { r.label:GetTop() <= r:GetTop() + 0.01 and r.label:GetBottom() >= r:GetBottom() - 0.01, r:GetHeight(),
        not (rows[i + 1] and rows[i + 1]:IsShown()) or math.abs(rows[i + 1]:GetTop() - r:GetBottom()) < 0.01 } end
    end return out`);
  expect(rows.filter((r) => !r[0] || !r[2]), "every caption sits inside its row, and the next row starts where it ends").toEqual([]);
  expect(Math.max(...rows.map((r) => r[1])), "a wrapped caption's row is taller than a one-line row").toBeGreaterThan(28);
  const cut = addon.textFit("Vanguard_ExportDialog").filter((f) => f.text === "None" || f.text === "All");
  expect(cut, "All and None are not cut short").toEqual([]);
});

it("a profile saved with the retired Pet stable, Legacy helper and boss docks loses their settings, and the Legacy perk list goes with them", () => {
  const saved = `VanguardDB.legacyPlan = { { name = "Swift Travel", points = 3 } }
    VanguardDB.profiles = { Default = { modules = { PetStable = false, Legacy = true, BossDocks = false, Meter = false }, PetStable = { announce = false }, Legacy = { planner = true }, BossDocks = {}, Meter = { x = 1 } } }`;
  const addon = loggedIn("", { savedVariables: saved });
  const left = addon.eval(`local p = VanguardDB.profiles.Default
    return { p.PetStable == nil, p.Legacy == nil, p.BossDocks == nil, p.modules.PetStable == nil, p.modules.Legacy == nil, p.modules.BossDocks == nil, VanguardDB.legacyPlan == nil, p.modules.Meter, p.Meter.x }`);
  expect(left, "the retired tables and switches are gone; another module's stay").toEqual([true, true, true, true, true, true, true, false, 1]);
  const bare = addon.eval("local p = { modules = 7, PetStable = {} } ns.MigrateProfileTable(p) return { p.PetStable == nil, p.modules }");
  expect(bare, "a profile whose module switches are not a table still loses the retired tables, and keeps what it has").toEqual([true, 7]);
});

// H44-12-3: the account's logout note lists every profile a character can load, so an import's backup spares them.
const SHARED_BACKUP = (uses) => `VanguardDB.profiles = { Default = {}, ["Default backup"] = { marker = "B spec 2" } }
VanguardDB.backupOf = { ["Default backup"] = "Default" }
VanguardDB.guard = { chars = { ["TEST-ONLY B-Realm"] = { profile = "Default", stamp = 1, uses = ${uses} } } }`;
const IMPORT_BACKUP = 'return (select(2, ns.ImportProfile(ns.Serialize.Encode("profile", ns.StampPayload({ theme = { accent = "copper" } }))))).backup';

it("H44-12-3: a backup is not written over a profile another character lists in its note's uses", () => {
  const addon = loggedIn("", { savedVariables: SHARED_BACKUP('{ "Default backup" }') });
  expect(addon.eval(IMPORT_BACKUP), "the shared backup is left alone").toBe("Default backup 2");
  expect(addon.eval('return VanguardDB.profiles["Default backup"].marker'), "it keeps its data").toBe("B spec 2");
});

it("H44-12-3: a damaged uses list or entry in a note is skipped, and an old note without one behaves as before", () => {
  for (const uses of ['"Default backup"', "{ 7, false }", "nil"]) {
    const addon = loggedIn("", { savedVariables: SHARED_BACKUP(uses) });
    expect(addon.eval(IMPORT_BACKUP), `uses = ${uses}`).toBe("Default backup");
  }
});

it("H44-12-3: this character's own profile behind a spec's is kept, and the logout note lists what it can load", () => {
  const addon = loggedIn("", { savedVariables: 'VanguardDB.profiles = { Default = {}, ["Default backup"] = {}, Raid = {} }\nVanguardDB.backupOf = { ["Default backup"] = "Default" }\nVanguardCharDB.ownProfile = "Default backup"' });
  addon.eval('VanguardCharDB.specProfiles = { [2] = "Raid", [3] = 5 }');
  expect(addon.eval(IMPORT_BACKUP), "ownProfile is in use").toBe("Default backup 2");
  addon.eval('VanguardCharDB.ownProfile = "Default backup"');
  addon.fire("PLAYER_LOGOUT");
  const notes = Object.values(addon.savedVariables().account.guard.chars);
  expect(notes[0].uses.slice().sort(), "the note's uses").toEqual(["Default backup", "Raid"]);
});

// H44-12-2: a profile that switches at once takes Edit Mode to its layout and keeps the layout it remembered.
const OFF_RELOAD_ONLY = `for _, name in ipairs(ns.ModuleNames()) do
  if not ns.GetModule(name).live then VanguardDB.profiles.Default.modules[name] = false VanguardDB.profiles.Raid.modules[name] = false end
end`;
// A character on Default with every reload-only module off, so that Raid applies at once.
function liveEditMode(before = "") {
  const saved = 'VanguardDB = { version = 2, setupDone = true, profiles = { Default = { modules = {} }, Raid = { modules = {}, editMode = { layout = "TEST-ONLY Raid" } } } }\nVanguardCharDB = { profile = "Default", editModeProfile = "Default" }';
  const addon = createAddon({ savedVariables: saved });
  addon.eval(EDIT_MODE_ENV + OFF_RELOAD_ONLY + before);
  addon.login();
  return addon;
}
it("H44-12-2: a live profile switch moves Edit Mode to the new profile's layout and no later update writes the old one over it", () => {
  const addon = liveEditMode();
  addon.eval("EditModeManagerFrame:UpdateLayoutInfo()");
  expect(addon.eval('return ns.PickProfile("Raid")'), "applied at once").toBe(true);
  expect(layouts(addon), "Edit Mode is on Raid's layout, which Raid keeps").toEqual(["TEST-ONLY Raid", "TEST-ONLY Raid", "Raid"]);
  expect(chatHas(addon, /Edit Mode layout TEST-ONLY Raid, from profile Raid\./), "and chat says so").toBe(true);
  addon.eval("EditModeManagerFrame:UpdateLayoutInfo()");
  expect(layouts(addon), "a later update leaves it alone").toEqual(["TEST-ONLY Raid", "TEST-ONLY Raid", "Raid"]);
});
it("H44-12-2: a live switch before Edit Mode has its layouts leaves the first load to apply the layout", () => {
  const addon = liveEditMode();
  expect(addon.eval('return ns.PickProfile("Raid")'), "applied at once").toBe(true);
  expect(layouts(addon), "nothing applied yet").toEqual(["none", "TEST-ONLY Raid", "Default"]);
  addon.eval("EditModeManagerFrame:UpdateLayoutInfo()");
  expect(layouts(addon), "the first load switches to Raid's layout").toEqual(["TEST-ONLY Raid", "TEST-ONLY Raid", "Raid"]);
});

// Gate three: a part the player switched off stays off when the panel refills.
it("hunt H44-12-70: a part switched off in the export panel stays off when the profile changes under it", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval("ns.ExportDialog() local p = Vanguard_ExportDialog __off = p.parts[#p.parts] p.on[__off] = false");
  addon.eval("ns.ProfileChanged()");
  expect(addon.eval("local p = Vanguard_ExportDialog return { p.on[__off], p.on[p.parts[1]] }"), "still off; the others on").toEqual([false, true]);
});

it("hunt H44-12-70: the export panel follows a profile that changed under it, and a nothing-to-export answer stays in the panel", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval("ns.ExportDialog() local p = Vanguard_ExportDialog p.on[p.parts[1]] = false");
  const before = addon.eval("return #Vanguard_ExportDialog.parts");
  addon.eval("ns.ResetProfile()");
  const after = addon.eval("local p = Vanguard_ExportDialog local kept = 0 for _, part in ipairs(p.parts) do if p.on[part] then kept = kept + 1 end end return { #p.parts, kept }");
  expect(after[0] < before, "a reset refills the switches from the fewer parts the profile has now").toBe(true);
  expect(after[1] >= after[0] - 1, "the parts still there keep their switch (only the one switched off may be off)").toBe(true);
  addon.eval("local real = ns.ExportProfile ns.ExportProfile = function() return nil, 'nothing saved for Layout yet' end local b = Vanguard_ExportDialog.export b:GetScript('OnClick')(b) ns.ExportProfile = real");
  expect(addon.eval("return { Vanguard_ExportDialog:IsShown(), Vanguard_ExportDialog.problem:GetText(), Vanguard_TextDialog == nil or not Vanguard_TextDialog:IsShown() }"), "the panel stays open and says why").toEqual([true, "Nothing to export: nothing saved for Layout yet.", true]);
  addon.eval("Vanguard_ExportDialog:Hide() ns.ResetProfile()");
  expect(addon.eval("return Vanguard_ExportDialog:IsShown()"), "a hidden panel is left alone by a profile change").toBe(false);
});
it("H44-12-2: after a spec change, a live profile switch follows the spec in use, so the new profile keeps the layouts picked after it", () => {
  const off = `for _, name in ipairs(ns.ModuleNames()) do
    if not ns.GetModule(name).live then for _, p in pairs(VanguardDB.profiles) do p.modules[name] = false end end
  end`;
  const a = specLayoutLogin(`VanguardDB = { version = 2, setupDone = true, profiles = { Dps = { modules = {} }, Healer = { modules = {} }, Other = { modules = {} } } }
VanguardCharDB = { profile = "Dps", editModeProfile = "Dps", specProfiles = { [1] = "Dps", [2] = "Healer" } }`, off);
  a.eval("__spec = 2 EditModeManagerFrame:UpdateLayoutInfo()");
  a.fire("PLAYER_SPECIALIZATION_CHANGED", "player");
  expect(a.eval('return ns.PickProfile("Other")'), "applied at once").toBe(true);
  expect(a.eval("return VanguardDB.profiles.Other.editMode and VanguardDB.profiles.Other.editMode.layout or 'none'"), "the switch remembers the layout of the spec in use").toBe("Heal");
  a.eval("C_EditMode.SetActiveLayout(2)");
  expect(a.eval("return { VanguardDB.profiles.Other.editMode.layout, VanguardDB.profiles.Dps.editMode.layout }"), "a later pick is saved into the new profile, the old one left").toEqual(["Classic", "Modern"]);
});
it("hunt H44-12-70: a nothing-to-export line in the open panel is cleared when the profile changes under it", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval("ns.ExportDialog() local real = ns.ExportProfile ns.ExportProfile = function() return nil, 'nothing saved for Layout yet' end local b = Vanguard_ExportDialog.export b:GetScript('OnClick')(b) ns.ExportProfile = real");
  expect(addon.eval("return Vanguard_ExportDialog.problem:GetText()"), "the reason shows").toBe("Nothing to export: nothing saved for Layout yet.");
  addon.eval("ns.ResetProfile()");
  expect(addon.eval("return { Vanguard_ExportDialog:IsShown(), Vanguard_ExportDialog.problem:GetText() }"), "after a reset the stale reason is gone").toEqual([true, ""]);
});
// A second account's addon, logged in, that imports text and answers { layout, stored hudLayout }.
const importHud = (text) => {
  const dst = loggedIn(CLICK_LUA);
  dst.eval(`ns.ImportProfile(${JSON.stringify(text)})`);
  return dst;
};
it("hunt H46-22-50: a Layout string brings the HUD layout, Centered included, and only a string value is taken", () => {
  const src = loggedIn(CLICK_LUA);
  src.eval("ns.SetHudLayout('fort')");
  const dst = importHud(src.eval("return ns.ExportProfile('layout')"));
  expect(dst.eval("return ns.HudLayout()"), "a partial Layout string sets the HUD layout").toBe("fort");
  src.eval("ns.SetHudLayout('centered')");
  const back = loggedIn(CLICK_LUA);
  back.eval("ns.SetHudLayout('fort')");
  back.eval(`ns.ImportProfile(${JSON.stringify(src.eval("return ns.ExportProfile('layout')"))})`);
  expect(back.eval("return { ns.HudLayout(), ns.Profile().hudLayout == nil }"), "Centered goes back to Centered, stored as nothing").toEqual(["centered", true]);
  const plain = loggedIn(CLICK_LUA);
  plain.eval("ns.SetHudLayout('standards')");
  expect(importHud(plain.eval("return ns.ExportProfile('hudLayout')")).eval("return ns.HudLayout()"), "the hudLayout module string works too").toBe("standards");
  const crafted = loggedIn(CLICK_LUA);
  crafted.eval("ns.Settings('positions').X = { point = 'CENTER' } ns.Profile().hudLayout = 'fort'");
  const text = crafted.eval("local S = ns.Serialize return S.Encode('profile', ns.StampPayload({ parts = { 'layout' }, positions = 0, hudLayout = { 1 } }))");
  crafted.eval(`ns.ImportProfile(${JSON.stringify(text)})`);
  expect(crafted.eval("return { type(ns.Profile().positions), ns.Profile().hudLayout }"), "a scalar over a table, or a table over the layout, is dropped").toEqual(["table", "fort"]);
});
it("hunt H46-22-51: an emptied list in a partial string empties yours, an empty map keeps your keys", () => {
  const filter = 'ns.Settings("ChatFilter", ns.GetModule("ChatFilter").defaults)';
  const src = loggedIn(CLICK_LUA);
  src.eval(`${filter}.keywords = {}`);
  const text = src.eval('return ns.ExportProfile("ChatFilter")');
  const dst = loggedIn(CLICK_LUA);
  dst.eval(`${filter}.keywords = { "wts" }`);
  dst.eval(`ns.ImportProfile(${JSON.stringify(text)})`);
  expect(dst.eval(`return #${filter}.keywords`), "the string's emptied word list replaces yours").toBe(0);
  const mapped = loggedIn(CLICK_LUA);
  mapped.eval("ns.Settings('positions').X = { point = 'CENTER' }");
  const empty = mapped.eval("return ns.Serialize.Encode('parts', ns.StampPayload({ parts = { 'layout' }, movers = {} }))");
  mapped.eval(`ns.Profile().movers = { A = { x = 1 } } ns.ImportProfile(${JSON.stringify(empty)})`);
  expect(mapped.eval("return ns.Profile().movers.A.x"), "an empty map keeps your keys").toBe(1);
});
it("hunt H46-22-R1: your own export of the profile in use asks nothing about the UI scale", () => {
  const addon = loggedIn("", { savedVariables: "VanguardDB.profiles.Default = { theme = { pixelScale = true } }\n" });
  const text = addon.eval("return ns.ExportProfile()");
  const result = addon.eval(`local m, r = ns.ImportProfile(${JSON.stringify(text)}) return { m, r.display == nil }`);
  expect(result[0], "it matched the profile in use").toMatch(/already uses/);
  expect(result[1], "nothing was imported, so no UI scale question").toBe(true);
});
it("hunt H46-22-2 (decide: built pick A): a whole string that matches a profile here leaves the last import's backup alone", () => {
  const addon = loggedIn();
  addon.eval("ns.Theme.Settings().reduceMotion = false");
  const part = addon.eval('return ns.Serialize.Encode("parts", ns.StampPayload({ parts = { "global" }, theme = { reduceMotion = true } }))');
  addon.eval(`ns.ImportProfile(${JSON.stringify(part)})`);
  const own = addon.eval("return ns.ExportProfile()");
  const r = addon.eval(`local m, r = ns.ImportProfile(${JSON.stringify(own)}) return { m, r.backup == nil, #r.notes }`);
  expect(r[0], "own export: nothing new").toMatch(/nothing new to import/);
  expect(r.slice(1), "no backup made and no backup note").toEqual([true, 0]);
  expect(addon.eval("return VanguardDB.profiles['Default backup'].theme.reduceMotion"), "the backup still holds the profile before the partial import").toBe(false);
});
it("hunt H46-22-3 (decide: built pick A): importing the profile in use's own export leaves a staged pick staged", () => {
  const addon = loggedIn();
  addon.slash("profile new Raid");
  addon.slash("profile Raid");
  expect(addon.eval("return ns.PendingProfileName()"), "Raid is staged").toBe("Raid");
  const own = addon.eval("return ns.ExportProfile()");
  expect(addon.eval(`return (ns.ImportProfile(${JSON.stringify(own)}))`)).toMatch(/already uses: nothing new to import/);
  expect(addon.eval("return ns.PendingProfileName() or 'none'"), "the pick of Raid is still staged").toBe("Raid");
});
// TEST-ONLY saved variables: spec 2 has Heal as its own profile and Heal is in use; Mine is a hand pick.
const HEAL_SPEC = 'VanguardDB = { version = 2, setupDone = true, profiles = { Default = {}, Heal = {}, Mine = {} } }\nVanguardCharDB = { profile = "Heal", setupDone = true, ownProfile = "Default", specProfiles = { [2] = "Heal" } }';
const SPEC_GETTER = "GetSpecialization = function() return __spec end __spec = 2";
it("H46-4-100: /vg profile <name> on a spec with a profile of its own does not promise the pick after the reload", () => {
  const addon = createAddon({ savedVariables: HEAL_SPEC });
  addon.eval(SPEC_GETTER);
  addon.login();
  addon.clearChat();
  addon.slash("profile Mine");
  expect(addon.eval("return { ns.ProfileName(), ns.PendingProfileName(), tostring(ns.ProfileAfterReload()), Vanguard_Reload ~= nil and Vanguard_Reload:IsShown() }"), "the pick is staged, the spec's profile loads, no reload is offered").toEqual(["Heal", "Mine", "nil", false]);
  expect(chatHas(addon, /will use profile Mine/), "no promise").toBe(false);
  expect(chatHas(addon, /It switches back at the reload/), "the spec's takeover is said").toBe(true);
  addon.clearChat();
  addon.slash("profile Heal");
  expect(chatHas(addon, /already uses profile Heal/), "the profile in use says so").toBe(true);
});
it("H46-4-100: a pick staged in a fight on a spec with no profile of its own still offers the reload", () => {
  const addon = loggedIn();
  addon.slash("profile new Raid");
  setCombat(addon, true);
  addon.slash("profile Raid");
  expect(addon.eval("return { ns.ProfileAfterReload(), Vanguard_Reload:IsShown() }"), "staged and offered").toEqual(["Raid", true]);
});
it("H46-4-R2: /vg profile with no name names the profile the reload loads, not the staged pick the spec overrides", () => {
  const addon = createAddon({ savedVariables: HEAL_SPEC });
  addon.eval(SPEC_GETTER);
  addon.login();
  addon.slash("profile Mine");
  addon.clearChat();
  addon.slash("profile");
  expect(chatHas(addon, /Profile: Heal {3}\(all: Default, Heal, Mine\)/), "nothing comes after the reload but Heal again").toBe(true);
  const mapped = createAddon({ savedVariables: 'VanguardDB = { version = 2, setupDone = true, profiles = { Default = {}, Heal = {} } }\nVanguardCharDB = { profile = "Default", setupDone = true }' });
  mapped.eval(SPEC_GETTER);
  mapped.login();
  mapped.slash("spec Heal");
  mapped.clearChat();
  mapped.slash("profile");
  expect(chatHas(mapped, /Profile: Default; Heal after a reload/), "a spec mapped to Heal loads it").toBe(true);
});
it("H46-4-R3: on a spec with its own profile, Use it turns Pixel-perfect off in the profile that loads and in the imported one, with no reload promise", () => {
  const addon = createAddon({ savedVariables: 'VanguardDB = { version = 2, setupDone = true, profiles = { Default = {}, Heal = { theme = { pixelScale = true } } } }\nVanguardCharDB = { profile = "Heal", setupDone = true, ownProfile = "Default", specProfiles = { [2] = "Heal" } }' });
  addon.eval(SPEC_GETTER);
  addon.login();
  addon.clearChat();
  const text = addon.eval('return ns.Serialize.Encode("profile", ns.StampPayload({ theme = { accent = "jade", pixelScale = true }, display = { uiScale = 0.9 } }))');
  importText(addon, text);
  addon.eval('Vanguard_Question.yes:GetScript("OnClick")(Vanguard_Question.yes)');
  expect(addon.eval("return { VanguardDB.profiles.Imported.theme.pixelScale, ns.Theme.Settings().pixelScale, GetCVar('uiScale') }"), "off in the imported profile and in Heal, which the reload loads").toEqual([false, false, "0.9"]);
  expect([chatHas(addon, /Created profile Imported\./), chatHas(addon, /will use it after a reload/), addon.eval("return Vanguard_Reload ~= nil and Vanguard_Reload:IsShown()")], "no promise and no reload offer").toEqual([true, false, false]);
});
// H46-10-11: a switch to Raid staged through /vg profile Raid, its reload offered; `back` takes it back.
const takenBack = (back) => {
  const addon = loggedIn();
  addon.slash("profile new Raid");
  addon.slash("profile Raid");
  back(addon);
  return addon.eval("return { ns.PendingProfileName() == nil, Vanguard_Reload:IsShown() }");
};
it("H46-10-11 /vg profile back to the running profile takes the staged switch's reload offer back", () => {
  expect(takenBack((addon) => addon.slash("profile Default")), "nothing staged, no offer").toEqual([true, false]);
});
it("H46-10-11 any pick that takes the staged switch back (the Profiles page's Use) takes the offer back too", () => {
  expect(takenBack((addon) => addon.eval('ns.PickProfile("Default")')), "nothing staged, no offer").toEqual([true, false]);
});
it("H46-10-11 a take-back leaves a reload offered for another reason up", () => {
  const shown = takenBack((addon) => addon.eval("ns.OfferReload('Something else changed.')") || addon.slash("profile Default"));
  expect(shown, "the other reason's offer stays").toEqual([true, true]);
});
// H46-40-F3: Heal (spec 2's own, or with `specProfiles` dropped no spec's) in use, and Mine matches the string imported.
const importMatching = (saved) => {
  const addon = createAddon({ savedVariables: saved.replace("Mine = {}", 'Mine = { theme = { accent = "jade" } }') });
  addon.eval(SPEC_GETTER);
  addon.login();
  addon.clearChat();
  importText(addon, addon.eval('return ns.Serialize.Encode("profile", ns.StampPayload({ theme = { accent = "jade" } }))'));
  const offered = addon.eval("return Vanguard_Reload ~= nil and Vanguard_Reload:IsShown() and Vanguard_Reload.title:GetText() or false");
  return [chatHas(addon, /This string matches profile Mine\.$/), offered, addon.eval("return ns.PendingProfileName()")];
};
it("H46-40-F3 on a spec with its own profile, a string matching another profile picks it with no reload promise or offer", () => {
  expect(importMatching(HEAL_SPEC), "said plainly, Mine staged, no reload offered").toEqual([true, false, "Mine"]);
});
it("H46-40-F3 with no spec profile, a string matching another profile still promises it after a reload", () => {
  expect(importMatching(HEAL_SPEC.replace(', specProfiles = { [2] = "Heal" }', "")), "promised and offered").toEqual([false, "This string matches profile Mine; this character will use it after a reload. Reload the UI now to apply it?", "Mine"]);
});
// H46-40-903: profiles Raid, Heal and Third made; `steps` run in turn; then what is staged and the reload offer.
const staging = (steps) => {
  const addon = loggedIn();
  for (const name of ["Raid", "Heal", "Third"]) addon.slash(`profile new ${name}`);
  steps(addon);
  return addon.eval("return { ns.PendingProfileName() or false, Vanguard_Reload ~= nil and Vanguard_Reload:IsShown() and Vanguard_Reload.title:GetText() or false }");
};
it("H46-40-903 staging Raid, then Heal, then taking it back leaves no reload offer", () => {
  expect(staging((addon) => ["Raid", "Heal", "Default"].forEach((name) => addon.slash(`profile ${name}`))), "nothing staged, no offer").toEqual([false, false]);
});
it("H46-40-903 staging Raid, Heal and Raid again, then taking it back leaves no reload offer", () => {
  expect(staging((addon) => ["Raid", "Heal", "Raid", "Default"].forEach((name) => addon.slash(`profile ${name}`))), "nothing staged, no offer").toEqual([false, false]);
});
it("H46-40-903 a second stage offers only its own profile, and a new or deleted other profile leaves the offer up", () => {
  // Raid, then Heal staged, then a fourth profile made and the third deleted.
  const steps = (addon) => {
    addon.slash("profile Raid");
    addon.slash("profile Heal");
    addon.slash("profile new Fourth");
    addon.eval('ns.DeleteProfile("Third")');
  };
  expect(staging(steps), "Heal staged and offered").toEqual(["Heal", "This character will use profile Heal after the reload. Reload the UI now to apply it?"]);
});
it("H46-40-904 an imported whole profile's reload offer goes when the switch to it is taken back", () => {
  // A whole profile imported (its offer up), then the switch taken back.
  const steps = (addon) => {
    importText(addon, addon.eval('return ns.Serialize.Encode("profile", ns.StampPayload({ theme = { accent = "jade" } }))'));
    expect(addon.eval("return Vanguard_Reload:IsShown()"), "offered first").toBe(true);
    addon.slash("profile Default");
  };
  expect(staging(steps), "nothing staged, no offer").toEqual([false, false]);
});
it("H46-40-904 a partial import's reload offer stays after a profile is staged and taken back", () => {
  // A partial string imported, then Raid staged and taken back.
  const steps = (addon) => {
    importText(addon, addon.eval('return ns.Serialize.Encode("parts", ns.StampPayload({ parts = { "global" }, theme = { reduceMotion = true } }))'));
    addon.slash("profile Raid");
    addon.slash("profile Default");
  };
  const [staged, offer] = staging(steps);
  expect([staged, /^Imported .*settings into profile Default\. Reload the UI now to apply it\?$/.test(offer)], "the partial import still needs its reload").toEqual([false, true]);
});
it("H58-1 profile names hold the letters of every language, never | or control bytes", () => {
  const addon = loggedIn();
  // Whether ns.ValidProfileName takes the name.
  const valid = (name) => addon.eval(`return ns.ValidProfileName(${JSON.stringify(name)})`);
  expect([valid("Größe"), valid("Рейд"), valid("Я".repeat(32)), valid("Я".repeat(33)), valid("a|cffff0000b"), addon.eval(`return ns.ValidProfileName("a\\1b")`)], "letters of any language, counted as characters; | and control bytes refused").toEqual([true, true, true, false, false, false]);
  const refused = ["a\\194\\160", "a\\194\\133b", "a\\226\\128\\174b", "a\\tb", "\\128\\128\\128", "a\\239\\187\\191", "a\\226\\128", "Default\\194\\160", "Default\\227\\128\\128", "a\\194\\173", "a\\227\\133\\164", "a\\225\\133\\159", "a\\239\\190\\160", "a\\225\\160\\142"];
  expect(refused.map((lua) => addon.eval(`return ns.ValidProfileName("${lua}")`)), "no-break space, NEL, RLO, a tab, a lone continuation byte, a BOM, a cut character, an ideographic space, a soft hyphen, the Hangul fillers, a Mongolian vowel separator").toEqual(refused.map(() => false));
  expect(addon.eval("return ns.ValidProfileName(string.rep('\\240\\159\\152\\128', 33))"), "past 128 bytes").toBe(false);
  // The rolling backup name for a profile in use.
  const backupOf = (name) => addon.eval(`VanguardDB.profiles[${JSON.stringify(name)}] = {} VanguardCharDB.profile = ${JSON.stringify(name)} return ns.BackupProfile()`);
  expect(backupOf("Я".repeat(32)), "a backup name is cut between letters, not inside one").toBe(`${"Я".repeat(25)} backup`);
  expect(addon.eval(`local text = ns.Serialize.Encode("profile", { name = "Рейд" }) local kind, data = ns.Serialize.Decode(text) return data and data.name`), "the name survives export and import").toBe("Рейд");
});
it("H58-1 a Cyrillic profile is found by /vg profile in either case", () => {
  const addon = loggedIn();
  addon.eval("ns.NewProfile('Рейд')");
  addon.slash("profile рейд");
  expect(addon.eval("return VanguardCharDB.profile ~= nil and ns.SelectedProfileName()"), "the typed lower-case name finds the profile").toBe("Рейд");
});

// A profile saved before rounded became the default (0.9.12): its theme held the old default, Square, and no marker.
const PRE_ROUNDED = (name, theme) => `VanguardDB = VanguardDB or {} VanguardDB.profiles = VanguardDB.profiles or {} VanguardDB.profiles.${name} = { theme = ${theme} }`;

it("H69-s-1 your own whole-profile string from before the corner move still matches the profile it came from", () => {
  const addon = loggedIn(undefined, { savedVariables: PRE_ROUNDED("Default", '{ corners = "square" }') });
  // The string this profile made in 0.9.12: the theme as it was saved then (Square, no marker).
  const old = addon.eval(`local data = ns.Copy(ns.Profile()) data.theme.corners = "square" data.theme.roundedDefault = nil
    return ns.Serialize.Encode("profile", ns.StampPayload(data))`);
  expect(addon.eval(`return (ns.ImportProfile(${JSON.stringify(old)}))`)).toMatch(/matches profile Default/);
  expect(addon.eval("return VanguardDB.profiles.Imported == nil"), "no new profile made").toBe(true);
});

it("H69-s-2 a theme string from before the corner move, imported while a profile not loaded since is staged, leaves it to turn rounded", () => {
  const addon = loggedIn(undefined, { savedVariables: PRE_ROUNDED("Heal", '{ corners = "square", variant = "default" }') });
  addon.eval('ns.UseProfile("Heal")');
  const text = addon.eval(`return ns.Serialize.Encode("parts", ns.StampPayload({ parts = { "theme" }, theme = { corners = "square", reduceMotion = true } }))`);
  addon.eval(`ns.ImportProfile(${JSON.stringify(text)})`);
  // The reload: Heal loads.
  addon.eval('VanguardCharDB.profile = "Heal" VanguardCharDB.pendingProfile = nil ns.ProfileChanged()');
  expect(addon.eval("return { ns.Theme.Settings().corners, ns.Theme.Settings().reduceMotion }"), "rounded, as Heal loads without the import, with the string's value").toEqual(["rounded", true]);
});
