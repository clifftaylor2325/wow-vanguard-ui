// casts: Vanguard's real Lua in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).

import { expect, it } from "vitest";
import { RETAIL_CLIENT, createAddon } from "../lib/lua-harness.mjs";
import { CLICK_LUA, FAKE_FADES, RISE, SETUP_DONE, bars, isTok, loggedIn, setCombat, spark, unitEvents } from "./helpers.mjs";

// TEST-ONLY casts: __casts[unit] = { kind = "cast"|"channel", start, finish, shielded }.
const CAST_ENV = `
  __casts = {}
  UnitExists = function() return false end
  local function info(unit, kind)
    local c = __casts[unit]
    if not c or c.kind ~= kind then return nil end
    return "TEST-ONLY Spell", "", "TEST-ONLY-ICON", c.start, c.finish, false, c.shielded, c.shielded
  end
  UnitCastingInfo = function(unit) return info(unit, "cast") end
  UnitChannelInfo = function(unit) return info(unit, "channel") end
  PlayerCastingBarFrame = CreateFrame("StatusBar", "PlayerCastingBarFrame", UIParent)
  PlayerCastingBarFrame:RegisterEvent("UNIT_SPELLCAST_START")
`;

// A cast bar's state.
const castBar = (addon, unit) => addon.eval(`local b = Vanguard_CastBar_${unit}
  return { shown = b:IsShown(), value = b.__value, color = b.__barColor, text = b.text:GetText(), icon = b.icon.__texture }`);

it("cast bars", () => {
  const addon = loggedIn(CAST_ENV);
  expect(castBar(addon, "player").shown === false, "no cast, no bar").toBeTruthy();
  addon.eval('__casts.player = { kind = "cast", start = 999000, finish = 1002000, shielded = false }');
  addon.fire("UNIT_SPELLCAST_START", "player");
  addon.update(0.01);
  let b = castBar(addon, "player");
  expect(b.shown && b.text === "TEST-ONLY Spell" && b.icon === "TEST-ONLY-ICON", "a cast shows its name and icon").toBeTruthy();
  expect(Math.abs(b.value - 1010 / 3000) < 1e-6 && isTok(addon, b.color, "cast"), "the bar fills with the cast, in the cast color").toBeTruthy();
  addon.update(1.49);
  expect(Math.abs(castBar(addon, "player").value - 2500 / 3000) < 1e-6, "and keeps filling").toBeTruthy();
  addon.eval('__casts.target = { kind = "channel", start = 1000000, finish = 1004000, shielded = true }');
  addon.fire("UNIT_SPELLCAST_CHANNEL_START", "target");
  addon.update(0.01);
  b = castBar(addon, "target");
  expect(isTok(addon, b.color, "shielded") && b.value > 0.5 && b.value < 0.7, "a channel empties; an uninterruptible cast is gray").toBeTruthy();
  addon.eval('__casts.focus = { kind = "cast", start = { __secret = true }, finish = { __secret = true } }');
  addon.fire("UNIT_SPELLCAST_START", "focus");
  addon.update(0.1);
  expect(castBar(addon, "focus").value === 1, "hidden timings show a full bar (name and icon still shown)").toBeTruthy();
  addon.eval("__casts.player = nil");
  addon.fire("UNIT_SPELLCAST_STOP", "player");
  expect(castBar(addon, "player").shown === false, "the bar hides when the cast ends").toBeTruthy();
  expect(addon.eval("return PlayerCastingBarFrame:IsEventRegistered('UNIT_SPELLCAST_START')") === false, "the default cast bar is silenced").toBeTruthy();
  expect(addon.eval("local out = {} for _, m in ipairs(ns.MoverList()) do out[m.key] = true end return out.cast_player and out.cast_target and out.cast_focus") === true, "all three are movable").toBeTruthy();
});
it("H26-1-2 your cast bar keeps riding the action bars switched off this session, still on screen until the reload", () => {
  const addon = loggedIn("");
  const before = addon.eval("return ns.GetModule('CastBars').PlayerPoint()[4]");
  addon.eval("ns.SetModuleEnabled('ActionBars', false)");
  expect(addon.eval("return ns.GetModule('CastBars').PlayerPoint()[4]"), "the same spot over the bars' stack").toBe(before);
});

it("the game's cast bar stays put away after Edit Mode hands it back to UIParent and shows it", () => {
  // TEST-ONLY: the game's bar shows itself in Edit Mode (CastingBarMixin:UpdateShownState).
  const addon = loggedIn(CAST_ENV + "function PlayerCastingBarFrame:UpdateShownState() if self.isInEditMode then self:Show() end end");
  addon.eval("PlayerCastingBarFrame:SetParent(UIParent) PlayerCastingBarFrame.isInEditMode = true PlayerCastingBarFrame:UpdateShownState()");
  expect(addon.eval("return { PlayerCastingBarFrame:IsVisible(), PlayerCastingBarFrame:GetParent() == UIParent }"), "a layout apply and Edit Mode's show: parked again, hidden").toEqual([false, false]);
});

// H63-1-33: the game's cast bars hold no secure template on either client (Interface/AddOns/Blizzard_UIPanels_Game/
// Mainline/CastingBarFrame.xml PlayerCastingBarFrame, Blizzard_UnitFrame/Mainline/PetFrame.xml PetCastingBarFrame), and
// UnregisterAllEvents is no protected call (Blizzard_APIDocumentationGenerated/SimpleFrameAPIDocumentation.lua), so
// after a login in a fight they are silenced at once. Hiding and parenting a showing managed bar lays out the game's
// bottom container, which can hold the protected extra action button, so the park still waits: shown here on a
// stand-in bar the client protects, with no blocked call.
it("H63-1-33 after a login in a fight the game's cast bars are silenced at once and put away when the fight ends", () => {
  const pet = "PetCastingBarFrame = CreateFrame('StatusBar', 'PetCastingBarFrame', UIParent) PetCastingBarFrame:RegisterEvent('UNIT_SPELLCAST_START') ";
  const addon = loggedIn(CAST_ENV + pet + "__wfgStub.protect(PlayerCastingBarFrame) __wfgStub.inCombat = true");
  // Whether each of the game's bars listens for casts, and whether it is still where the game put it (the player bar,
  // shown at login, is in the game's bottom container: wow-managed.lua).
  const bars = () => addon.eval(`local p, q = PlayerCastingBarFrame, PetCastingBarFrame
    return { p:IsEventRegistered("UNIT_SPELLCAST_START") == true, q:IsEventRegistered("UNIT_SPELLCAST_START") == true, p:GetParent() == BottomManagedFrameContainer, q:GetParent() == UIParent }`);
  expect(bars(), "in the fight: no events, still on UIParent").toEqual([false, false, true, true]);
  setCombat(addon, false);
  expect(bars(), "after it: put away").toEqual([false, false, false, false]);
});

it("cast bar flashes on finish and interrupt", () => {
  const addon = loggedIn(CAST_ENV + FAKE_FADES);
  addon.eval("__fakeFader(Vanguard_CastBar_player)");
  addon.eval('__casts.player = { kind = "cast", start = 1000, finish = 3000 }');
  addon.fire("UNIT_SPELLCAST_START", "player");
  addon.eval("__casts.player = nil");
  addon.fire("UNIT_SPELLCAST_STOP", "player");
  let b = castBar(addon, "player");
  expect(b.shown && b.value === 1 && isTok(addon, b.color, "good"), "a finished cast flashes full and green").toBeTruthy();
  addon.eval("__finishFades()");
  expect(castBar(addon, "player").shown === false, "then fades away").toBeTruthy();
  addon.eval('__casts.player = { kind = "cast", start = 1000, finish = 3000 }');
  addon.fire("UNIT_SPELLCAST_START", "player");
  addon.eval("__casts.player = nil");
  addon.fire("UNIT_SPELLCAST_INTERRUPTED", "player");
  addon.fire("UNIT_SPELLCAST_STOP", "player");
  b = castBar(addon, "player");
  expect(b.shown && isTok(addon, b.color, "bad") && b.text === "Interrupted", "an interrupted cast flashes red and says so (the STOP after it changes nothing)").toBeTruthy();
  addon.eval('__casts.player = { kind = "cast", start = 1000, finish = 3000 }');
  addon.fire("UNIT_SPELLCAST_START", "player");
  expect(isTok(addon, castBar(addon, "player").color, "cast") && castBar(addon, "player").text === "TEST-ONLY Spell", "a new cast replaces the flash at once").toBeTruthy();
});

// The game's own target and focus cast bars hide at once when the new unit is not casting: TargetSpellBarMixin:OnEvent,
// branch event == self.updateEvent (PLAYER_TARGET_CHANGED or PLAYER_FOCUS_CHANGED), in
// Interface/AddOns/Blizzard_UnitFrame/Mainline/TargetFrame.lua (both clients).
for (const [unit, event] of [["target", "PLAYER_TARGET_CHANGED"], ["focus", "PLAYER_FOCUS_CHANGED"]]) {
  it(`H65-u-1 a ${unit} change during the end flash drops the old ${unit}'s Interrupted flash`, () => {
    const addon = loggedIn(CAST_ENV + FAKE_FADES);
    addon.eval(`__fakeFader(Vanguard_CastBar_${unit})`);
    addon.eval(`__casts.${unit} = { kind = "cast", start = 1000, finish = 3000 }`);
    addon.fire("UNIT_SPELLCAST_START", unit);
    addon.eval(`__casts.${unit} = nil`);
    addon.fire("UNIT_SPELLCAST_INTERRUPTED", unit);
    addon.fire(event);
    let b = castBar(addon, unit);
    expect([b.shown, addon.eval(`return Vanguard_CastBar_${unit}:GetAlpha()`)], "a new unit that is not casting: no bar").toEqual([false, 1]);
    addon.eval(`__casts.${unit} = { kind = "cast", start = 1000, finish = 3000 }`);
    addon.fire("UNIT_SPELLCAST_START", unit);
    addon.eval(`__casts.${unit} = nil`);
    addon.fire("UNIT_SPELLCAST_INTERRUPTED", unit);
    addon.eval(`__casts.${unit} = { kind = "channel", start = 1000, finish = 3000 }`);
    addon.fire(event);
    b = castBar(addon, unit);
    expect([b.shown, b.text, isTok(addon, b.color, "channel")], "a new unit that is casting: its own cast").toEqual([true, "TEST-ONLY Spell", true]);
  });
}

// UNIT_PET carries only the owner's token (Interface/AddOns/Blizzard_APIDocumentationGenerated/UnitDocumentation.lua,
// UNIT_PET payload unitTarget), so whether the pet changed is read from its GUID; a hidden GUID counts as a new pet.
it("H65-CR-4 UNIT_PET for the same pet keeps its Interrupted flash; a new pet, or one whose GUID is hidden, drops it", () => {
  const addon = loggedIn(CAST_ENV + FAKE_FADES);
  addon.world.setUnit("pet", { name: "TEST-ONLY Imp", guid: "Pet-0-1" });
  addon.eval("__fakeFader(Vanguard_CastBar_pet)");
  // The pet's cast cut short, then UNIT_PET with the pet's GUID now `guid`: [bar shown, its text].
  const unitPet = (guid) => {
    addon.eval('__casts.pet = { kind = "cast", start = 1000, finish = 3000 }');
    addon.fire("UNIT_SPELLCAST_START", "pet");
    addon.eval("__casts.pet = nil");
    addon.fire("UNIT_SPELLCAST_INTERRUPTED", "pet");
    addon.eval(`__wfgWorld.units.pet.guid = ${guid}`);
    addon.fire("UNIT_PET", "player");
    const b = castBar(addon, "pet");
    return [b.shown, b.text];
  };
  expect(unitPet('"Pet-0-1"'), "the same pet: the flash stays").toEqual([true, "Interrupted"]);
  expect(unitPet('"Pet-0-2"'), "a new pet: no bar").toEqual([false, "Interrupted"]);
  expect(unitPet('__wfgWorld.secret("Pet-0-2")'), "a hidden GUID: taken for a new pet").toEqual([false, "Interrupted"]);
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});

it("H65-u-1 a focus change with the focus cast bar unticked builds no bar", () => {
  const addon = loggedIn(CAST_ENV, { savedVariables: "VanguardDB.profiles = { Default = { CastBars = { focus = false } } }" });
  addon.fire("PLAYER_FOCUS_CHANGED");
  expect(addon.eval("return Vanguard_CastBar_focus == nil")).toBe(true);
});

it("a finished cast fades in 0.35 s, and in 0.15 s in combat", () => {
  const addon = loggedIn(CAST_ENV + FAKE_FADES);
  addon.eval("__fakeFader(Vanguard_CastBar_player)");
  // Casts and finishes a spell on the player's bar; returns how long its fade was set to last.
  const finish = () => {
    addon.eval('__fades = {} __casts.player = { kind = "cast", start = 1000, finish = 3000 }');
    addon.fire("UNIT_SPELLCAST_START", "player");
    addon.eval("__casts.player = nil");
    addon.fire("UNIT_SPELLCAST_STOP", "player");
    return addon.eval("local d = __fades[1].duration __finishFades() return d");
  };
  expect(finish(), "out of combat").toBe(0.35);
  setCombat(addon, true);
  expect(finish(), "in combat the fade is cut to 0.15 s").toBe(0.15);
});

it("cast timing from the client's duration object", () => {
  const addon = loggedIn(CAST_ENV);
  addon.eval(`
    -- TEST-ONLY duration object for the player's cast.
    UnitCastingDuration = function() return { __duration = true } end
    -- TEST-ONLY bar that accepts a duration object.
    Vanguard_CastBar_player.SetTimerDuration = function() __timer = true return true end
    -- TEST-ONLY cast the duration object is applied to.
    __casts.player = { kind = "cast", start = 1000, finish = 2000, shielded = false }
  `);
  addon.fire("UNIT_SPELLCAST_START", "player");
  expect(addon.eval("return __timer") === true, "a cast uses the client's duration object when the bar accepts one").toBeTruthy();
  addon.eval("Vanguard_CastBar_player.SetValue = function() __moved = true end __wfgStub.update(1)");
  expect(addon.eval("return __moved") === null, "and then never moves the fill itself").toBeTruthy();
});

it("on the client's timer the seconds left still tick from plain times", () => {
  const addon = loggedIn(CAST_ENV + "UnitCastingDuration = function() return { __duration = true } end");
  addon.eval('Vanguard_CastBar_player.SetTimerDuration = function() return true end');
  addon.eval('__casts.player = { kind = "cast", start = 1000 * 1000, finish = 1000 * 1000 + 3000 }');
  addon.fire("UNIT_SPELLCAST_START", "player");
  addon.eval("__wfgStub.update(1)");
  expect(addon.eval("return Vanguard_CastBar_player.time:GetText()"), "the seconds left").toBe("2.0");
});

it("on the client's timer hidden times leave the seconds empty and no ticker", () => {
  const addon = loggedIn(CAST_ENV + "UnitCastingDuration = function() return { __duration = true } end");
  addon.eval('Vanguard_CastBar_player.SetTimerDuration = function() return true end');
  addon.eval('__casts.player = { kind = "cast", start = { __secret = true }, finish = { __secret = true } }');
  addon.fire("UNIT_SPELLCAST_START", "player");
  expect(addon.eval('return Vanguard_CastBar_player:GetScript("OnUpdate")') === null, "no ticker").toBeTruthy();
  expect(addon.eval("return Vanguard_CastBar_player.time:GetText()"), "no seconds").toBe("");
});

it("on the client's timer a ticker that meets hidden times writes nothing", () => {
  const addon = loggedIn(CAST_ENV + "UnitCastingDuration = function() return { __duration = true } end");
  addon.eval('Vanguard_CastBar_player.SetTimerDuration = function() return true end');
  addon.eval('__casts.player = { kind = "cast", start = 1000 * 1000, finish = 1000 * 1000 + 3000 }');
  addon.fire("UNIT_SPELLCAST_START", "player");
  addon.eval("Vanguard_CastBar_player.endMS = { __secret = true } Vanguard_CastBar_player.time:SetText('x') __wfgStub.update(1)");
  expect(addon.eval("return Vanguard_CastBar_player.time:GetText()"), "left as it was").toBe("x");
});

it("on the client's timer a channel empties and a cast fills, as without it", () => {
  const addon = loggedIn(CAST_ENV + `
    -- TEST-ONLY: the client's timer directions, duration objects, and bars that take them (noting the direction asked for).
    Enum.StatusBarTimerDirection = { ElapsedTime = 0, RemainingTime = 1 }
    UnitCastingDuration = function() return { __duration = true } end
    UnitChannelDuration = function() return { __duration = true } end
    __dirs = {}`);
  addon.eval(`for _, unit in ipairs({ "player", "target" }) do
      _G["Vanguard_CastBar_" .. unit].SetTimerDuration = function(_, _, _, dir) __dirs[unit] = dir return true end
    end`);
  addon.eval('__casts.player = { kind = "cast", start = 1000, finish = 2000 } __casts.target = { kind = "channel", start = 1000, finish = 5000 }');
  addon.fire("UNIT_SPELLCAST_START", "player");
  addon.fire("UNIT_SPELLCAST_CHANNEL_START", "target");
  expect(addon.eval("return { __dirs.player, __dirs.target }"), "a cast by the time gone (fills), a channel by the time left (empties)").toEqual([0, 1]);
});

it("cast bars: spark, seconds left, latency and the uninterruptible edge", () => {
  const addon = loggedIn(CAST_ENV + 'GetNetStats = function() return 0, 0, 40, 150 end');
  addon.eval('__casts.player = { kind = "cast", start = 1000 * 1000, finish = 1000 * 1000 + 3000 }');
  addon.fire("UNIT_SPELLCAST_START", "player");
  addon.eval("__wfgStub.update(1)");
  const b = addon.eval(`local b = Vanguard_CastBar_player
    return { time = b.time:GetText(), lag = b.lag:IsShown() and b.lag.__width, width = b:GetWidth(), spark = b.spark.__points.TOP.relPoint,
      sparkTex = b.spark.__texture, blend = b.spark.__blend, sparkW = b.spark.__width }`);
  expect(b.time === "2.0", "the seconds left, at the bar's right").toBeTruthy();
  expect(b.lag === b.width * 150 / 3000, "your latency shaded at the end of your cast (world latency)").toBeTruthy();
  expect(b.spark === "TOPRIGHT" && /Textures\\Spark$/.test(b.sparkTex) && b.blend === "ADD" && b.sparkW === 8, "a soft spark (added light) rides the fill's edge").toBeTruthy();
  addon.eval('__casts.target = { kind = "cast", start = 1000 * 1000, finish = 1000 * 1000 + 3000, shielded = true }');
  addon.fire("UNIT_SPELLCAST_START", "target");
  const t = addon.eval(`local b = Vanguard_CastBar_target local edge
    for _, w in ipairs(__wfgStub.frames) do if w.__parent == b and w.__layer == "OVERLAY" and w.__sublevel == 7 then edge = w.__vertexColor break end end
    return { lag = b.lag:IsShown(), edge = edge }`);
  expect(t.lag === false && isTok(addon, t.edge, "shielded"), "no latency on others' bars; a cast you can't interrupt gets a gray edge").toBeTruthy();
  const noStats = loggedIn(CAST_ENV + "GetNetStats = nil");
  noStats.eval('__casts.player = { kind = "cast", start = 1000 * 1000, finish = 1000 * 1000 + 3000 }');
  noStats.fire("UNIT_SPELLCAST_START", "player");
  expect(noStats.eval("return Vanguard_CastBar_player.lag:IsShown()") === false, "no latency shade where the client can't say").toBeTruthy();
  const homeOnly = loggedIn(CAST_ENV + "GetNetStats = function() return 0, 0, 60, { __secret = true } end");
  homeOnly.eval('__casts.player = { kind = "cast", start = 1000 * 1000, finish = 1000 * 1000 + 3000 }');
  homeOnly.fire("UNIT_SPELLCAST_START", "player");
  expect(homeOnly.eval("return Vanguard_CastBar_player.lag.__width") === homeOnly.eval("return Vanguard_CastBar_player:GetWidth()") * 60 / 3000, "home latency when world latency is hidden").toBeTruthy();
});

it("cast bars read a cast as values and write the seconds left only when they read differently", () => {
  const addon = loggedIn(CAST_ENV + `__formats = 0
    local format = string.format
    __rawFormat = format
    -- TEST-ONLY spy: counts the "%.1f" formats (the seconds left).
    string.format = function(fmt, ...) if fmt == "%.1f" then __formats = __formats + 1 end return format(fmt, ...) end`);
  addon.eval('__casts.player = { kind = "cast", start = 1000 * 1000, finish = 1000 * 1000 + 3000, shielded = false } __casts.focus = { kind = "channel", start = 1, finish = 2, shielded = true }');
  expect(addon.eval('return { ns.GetModule("CastBars").Cast("player") }'), "a cast: name, icon, start, end, shielded, channel").toEqual(["TEST-ONLY Spell", "TEST-ONLY-ICON", 1000000, 1003000, false, false]);
  expect(addon.eval('return { ns.GetModule("CastBars").Cast("focus") }'), "a channel").toEqual(["TEST-ONLY Spell", "TEST-ONLY-ICON", 1, 2, true, true]);
  expect(addon.eval('return select("#", ns.GetModule("CastBars").Cast("target"))'), "nothing for no cast").toBe(1);
  addon.fire("UNIT_SPELLCAST_START", "player");
  const out = addon.eval(`local texts, wanted, changes = {}, {}, 0
    __formats = 0
    for i = 1, 30 do
      __wfgStub.update(0.01)
      texts[i] = Vanguard_CastBar_player.time:GetText()
      wanted[i] = __rawFormat("%.1f", math.max(0, 1003000 - GetTime() * 1000) / 1000)
      if wanted[i] ~= wanted[i - 1] then changes = changes + 1 end
    end
    return { texts = texts, wanted = wanted, formats = __formats, changes = changes }`);
  expect(out.texts, "every frame the seconds left read as before").toEqual(out.wanted);
  expect(out.changes, "30 frames over 0.3 s cross four tenths").toBe(4);
  expect([out.formats >= 4, out.formats <= 5], "formatted once per tenth (and once more on a frame that lands on a half tenth), not 30 times").toEqual([true, true]);
  const seconds = addon.eval(`local CB, fs = ns.GetModule("CastBars"), Vanguard_CastBar_target.time
    local out = {}
    for _, s in ipairs({ 1.31, 1.28, 1.26, 1.25, 1.24, 1.16 }) do __formats = 0 CB.ShowSeconds(fs, s) out[#out + 1] = { fs:GetText(), string.format("%.1f", s), __formats - 1 } end
    return out`);
  expect(seconds.map((s) => s[0]), "always what %.1f reads, a value on a half tenth included").toEqual(seconds.map((s) => s[1]));
  expect(seconds.map((s) => s[2]), "formatted only on a new tenth (or on a half tenth)").toEqual([1, 0, 0, 1, 1, 0]);
});

it("your pet's casts show on a small bar by the pet frame while the game's cast bars are put away", () => {
  const addon = loggedIn(CAST_ENV);
  // The pet bar's spot, its size, and whether it has an interrupt mark.
  const spot = addon.eval("local b = Vanguard_CastBar_pet local p, _, _, x, y = b:GetPoint() return { p, x, y, b:GetWidth(), b:GetHeight(), b.mark ~= nil }");
  expect(spot, "100 x 10 left of the pet frame (risen with the block around your character), with no interrupt mark").toEqual(["BOTTOM", -300, 252 + RISE.frames, 100, 10, false]);
  expect(addon.eval("local out = {} for _, m in ipairs(ns.MoverList()) do if m.key == 'cast_pet' then out[1] = m.label end end return out[1]"), "movable in unlock mode").toBe("Pet cast bar");
  addon.eval('__casts.pet = { kind = "cast", start = 999000, finish = 1001000 }');
  addon.fire("UNIT_SPELLCAST_START", "pet");
  addon.update(0.01);
  expect(castBar(addon, "pet").shown && castBar(addon, "pet").text === "TEST-ONLY Spell", "an Imp's Firebolt shows on it").toBe(true);
  addon.eval("__casts.pet = nil");
  addon.fire("UNIT_PET", "player");
  expect(castBar(addon, "pet").shown, "a new pet (or none) refreshes it").toBe(false);
  const kept = loggedIn(CAST_ENV, { savedVariables: "VanguardDB.profiles = { Default = { CastBars = { hideBlizzard = false } } }" });
  expect(kept.eval("return Vanguard_CastBar_pet == nil"), "with the game's cast bars kept, the game shows your pet's casts and Vanguard builds none").toBe(true);
});

it("cast bars ask the client for their own units' casts only", () => {
  const addon = loggedIn(CAST_ENV + "__updates = {}");
  expect(unitEvents(addon, "UNIT_SPELLCAST_START"), "one subscription for you, your target and your focus, one for your pet; nothing takes every unit's casts").toEqual({ subs: "pet player,target,focus", plain: 0 });
  addon.eval(`local CB = ns.GetModule("CastBars") local update = CB.Update
    CB.Update = function(unit) __updates[#__updates + 1] = unit return update(unit) end
    __casts.nameplate7 = { kind = "cast", start = 1000, finish = 3000 }`);
  addon.fire("UNIT_SPELLCAST_START", "nameplate7");
  addon.fire("UNIT_SPELLCAST_DELAYED", "party2");
  expect(addon.eval("return #__updates"), "a nameplate's or a party member's cast never reaches the cast bars").toBe(0);
  addon.fire("UNIT_SPELLCAST_START", "focus");
  expect(addon.eval("return __updates[1]"), "the focus's does").toBe("focus");
  const some = loggedIn(CAST_ENV, { savedVariables: "VanguardDB.profiles = { Default = { CastBars = { player = false, focus = false } } }" });
  expect(unitEvents(some, "UNIT_SPELLCAST_STOP").subs, "only the units whose bars are on (your pet's goes with yours)").toBe("target");
});

it("with your cast bar unticked, the game's own player and pet cast bars stay up (H45-16-50)", () => {
  // TEST-ONLY the game's pet cast bar, a child of UIParent (forever Blizzard_UnitFrame/Mainline/PetFrame.xml, PetCastingBarFrame).
  const pet = 'PetCastingBarFrame = CreateFrame("StatusBar", "PetCastingBarFrame", UIParent)';
  const addon = loggedIn(CAST_ENV + pet, { savedVariables: "VanguardDB.profiles = { Default = { CastBars = { player = false } } }" });
  // The player bar, shown at login, sits in the game's bottom container (wow-managed.lua), not parked.
  const out = addon.eval(`return { Vanguard_CastBar_player ~= nil, PlayerCastingBarFrame:GetParent() == BottomManagedFrameContainer,
    PlayerCastingBarFrame:IsEventRegistered("UNIT_SPELLCAST_START") == true, PetCastingBarFrame:GetParent() == UIParent, #ns.errors }`);
  expect(out, "no Vanguard bar for you, and the game's bars are left where they are, listening").toEqual([false, true, true, true, 0]);
});

it("a channel the client stops with an interrupter flashes red, one it lets run out flashes green", () => {
  const addon = loggedIn(CAST_ENV + FAKE_FADES);
  addon.eval("__fakeFader(Vanguard_CastBar_target)");
  // Channels on the target, then the client stops it (CHANNEL_STOP: unit, castGUID, spellID, interruptedBy); the bar after.
  const stop = (interruptedBy) => {
    addon.eval('__finishFades() __casts.target = { kind = "channel", start = 1000, finish = 5000 }');
    addon.fire("UNIT_SPELLCAST_CHANNEL_START", "target");
    addon.eval("__casts.target = nil");
    addon.fire("UNIT_SPELLCAST_CHANNEL_STOP", "target", "TEST-ONLY-Cast", 10, interruptedBy);
    const b = castBar(addon, "target");
    return [b.shown, isTok(addon, b.color, "bad") ? "red" : isTok(addon, b.color, "good") ? "green" : "other", b.text];
  };
  expect(stop("TEST-ONLY-Player-Kicker"), "kicked: red, and it says so").toEqual([true, "red", "Interrupted"]);
  expect(stop(addon.world.secret(1)), "an interrupter the client hides is still one").toEqual([true, "red", "Interrupted"]);
  expect(stop(null), "a channel that ran its course").toEqual([true, "green", "TEST-ONLY Spell"]);
});

it("an uninterruptible flag the client hides: the client picks the shielded or plain color, and no edge is drawn", () => {
  const addon = loggedIn(CAST_ENV);
  // The target bar's fill color and whether its edge is the shielded gray (the edge is the OVERLAY texture at sublevel 7).
  const look = () => {
    const got = addon.eval(`local b = Vanguard_CastBar_target local edge
      for _, w in ipairs(__wfgStub.frames) do if w.__parent == b and w.__layer == "OVERLAY" and w.__sublevel == 7 then edge = w.__vertexColor break end end
      return { color = b.__barColor, edge = edge }`);
    return { color: got.color, edge: isTok(addon, got.edge, "shielded") };
  };
  // Starts a cast or channel on the target whose uninterruptible flag is hidden (true or false underneath), and reads the bar.
  const cast = (flag, kind = "cast") => {
    addon.eval(`__casts.target = { kind = "${kind}", start = 1000 * 1000, finish = 1000 * 1000 + 3000, shielded = __wfgWorld.secret(${flag}) }`);
    addon.fire(kind === "cast" ? "UNIT_SPELLCAST_START" : "UNIT_SPELLCAST_CHANNEL_START", "target");
    return look();
  };
  const hiddenYes = cast("true");
  expect([isTok(addon, hiddenYes.color, "shielded"), hiddenYes.edge], "hidden and uninterruptible: the gray fill, but no gray edge (an edge cannot follow a hidden flag)").toEqual([true, false]);
  const hiddenNo = cast("false");
  expect([isTok(addon, hiddenNo.color, "cast"), hiddenNo.edge], "hidden and interruptible: the cast color").toEqual([true, false]);
  expect(isTok(addon, cast("false", "channel").color, "channel"), "a hidden channel keeps the channel color").toBe(true);
  addon.eval("C_CurveUtil.EvaluateColorFromBoolean = nil");
  expect(isTok(addon, cast("true").color, "cast"), "a client without the call shows the plain color").toBe(true);
});

// TEST-ONLY the game's overlay cast bar (CastingBarFrame.xml): its art, finish flash and text, and the
// two calls that redraw it (the fill's atlas at each cast's start and end, and the finish flash).
const OVERLAY_ENV = `
  local b = CreateFrame("StatusBar", "OverlayPlayerCastingBarFrame", UIParent)
  for _, key in ipairs({ "Border", "Background", "TextBorder", "DropShadow", "Flash" }) do b[key] = b:CreateTexture(nil, "BACKGROUND") end
  b.Text = b:CreateFontString(nil, "OVERLAY")
  b:SetStatusBarTexture("TEST-ONLY-ATLAS")
  function b:UpdateBarFillTexture(full) self:SetStatusBarTexture(full and "TEST-ONLY-FULL" or "TEST-ONLY-FILLING") self:SetStatusBarColor(1, 1, 1) end
  function b:PlayFadeAnim() end
  b:Hide()
`;

// The overlay bar as drawn: its art's alphas, fill texture and color, flash shown, text font, painted count.
const overlay = (addon) => addon.eval(`local b = OverlayPlayerCastingBarFrame
  return { art = { b.Border.__alpha, b.Background.__alpha, b.TextBorder.__alpha, b.DropShadow.__alpha }, fill = b:GetStatusBarTexture().__texture,
    color = b.__barColor, flash = b.Flash:IsShown(), font = b.Text:GetFont() == ns.Theme.Font(), shown = b:IsShown(), painted = ns.Theme.PaintedCount() }`);

it("the game's crafting cast bar stays, drawn in the theme, through every cast", () => {
  const addon = loggedIn(OVERLAY_ENV);
  addon.eval("OverlayPlayerCastingBarFrame:UpdateBarFillTexture(false) OverlayPlayerCastingBarFrame:Show()");
  const shown = overlay(addon);
  expect([shown.shown, shown.art, shown.fill, shown.font], "shown as the game shows it, art faded, the theme's bar and font").toEqual([true, [0, 0, 0, 0], addon.eval("return ns.Theme.BarTexture()"), true]);
  expect(isTok(addon, shown.color, "cast"), "in the cast color").toBe(true);
  addon.eval("local b = OverlayPlayerCastingBarFrame b:UpdateBarFillTexture(true) b.Flash:Show() b:PlayFadeAnim()");
  const done = overlay(addon);
  expect([isTok(addon, done.color, "good"), done.fill, done.flash], "a full bar goes green in the theme's bar, the game's finish flash hidden").toEqual([true, addon.eval("return ns.Theme.BarTexture()"), false]);
  addon.eval("OverlayPlayerCastingBarFrame:Hide() OverlayPlayerCastingBarFrame.Border:SetAlpha(1) OverlayPlayerCastingBarFrame:Show()");
  const again = overlay(addon);
  expect([again.art[0], again.painted], "a second show fades the art again and paints nothing more").toEqual([0, shown.painted]);
  const off = loggedIn(OVERLAY_ENV, { savedVariables: "VanguardDB.profiles = { Default = { modules = { CastBars = false } } }" });
  off.eval("OverlayPlayerCastingBarFrame:Show()");
  expect([overlay(off).fill, overlay(off).art[0]], "with cast bars off it is the game's own").toEqual(["TEST-ONLY-ATLAS", undefined]);
  const bare = loggedIn('CreateFrame("StatusBar", "OverlayPlayerCastingBarFrame", UIParent)');
  expect([bare.eval("return ns.FrameState('vgSkinned')[OverlayPlayerCastingBarFrame]"), bare.eval("return #ns.errors"), loggedIn().eval("return #ns.errors")], "a bar without its parts, or a client without the bar, loads cleanly").toEqual([true, 0, 0]);
});

it("the game's crafting cast bar is not painted green when the cast is interrupted or fails", () => {
  const addon = loggedIn(OVERLAY_ENV + 'CastingBarType = { Standard = "standard", Interrupted = "interrupted" }');
  addon.eval("local b = OverlayPlayerCastingBarFrame b.barType = CastingBarType.Standard b:UpdateBarFillTexture(false) b:Show() b:UpdateBarFillTexture(true)");
  expect(isTok(addon, overlay(addon).color, "good"), "a finished cast ends green").toBe(true);
  addon.eval("local b = OverlayPlayerCastingBarFrame b.barType = CastingBarType.Interrupted b:UpdateBarFillTexture(true)");
  expect(isTok(addon, overlay(addon).color, "bad"), "an interrupted or failed one, which the game also fills, ends red").toBe(true);
  addon.eval("local b = OverlayPlayerCastingBarFrame b.barType = CastingBarType.Standard b:UpdateBarFillTexture(false)");
  expect(isTok(addon, overlay(addon).color, "cast"), "the next cast starts in the cast color").toBe(true);
  addon.eval("local b = OverlayPlayerCastingBarFrame b.barType = __wfgWorld.secret('interrupted') b:UpdateBarFillTexture(true)");
  expect(isTok(addon, overlay(addon).color, "good"), "a hidden type is not read").toBe(true);
  addon.eval("CastingBarType = nil local b = OverlayPlayerCastingBarFrame b.barType = 'interrupted' b:UpdateBarFillTexture(true)");
  expect(isTok(addon, overlay(addon).color, "good"), "a client without the table paints as before").toBe(true);
});

// TEST-ONLY the client's duration objects for the global cooldown and your cast, and a global cooldown spell the call records.
const RING_ENV = `
  UnitCastingDuration = function() return { __duration = "cast" } end
  UnitChannelDuration = function() return { __duration = "channel" } end
  __gcdAsked = {}
  C_Spell.GetSpellCooldownDuration = function(id) __gcdAsked[#__gcdAsked + 1] = id return { __duration = "gcd" } end
`;
const RING_ON = { savedVariables: "VanguardDB.profiles = { Default = { CastBars = { ring = true } } }" };

// A table out of Lua with the keys Lua left out (nil) set to null, one level down.
const nulls = (t) => { for (const k of ["gcd", "cast"]) for (const f of ["object", "plain", "reverse"]) t[k][f] ??= null; return t; };

// The cursor ring's two sweeps: what each was given (a duration object's tag, plain start and length) and whether it runs backwards.
const ring = (addon) => nulls(addon.eval(`local r = Vanguard_CursorRing
  local function sweep(cd) return { object = cd.__durationObject and cd.__durationObject.__duration, plain = cd.__cooldown, reverse = cd.__reverse } end
  return { shown = r:IsShown(), gcd = sweep(r.gcd), cast = sweep(r.cast), x = r:GetCenter(), y = select(2, r:GetCenter()) }`));

it("the cursor ring is off by default: nothing is made and nothing follows the mouse", () => {
  const addon = loggedIn(CAST_ENV + RING_ENV);
  expect(addon.eval("return { Vanguard_CursorRing ~= nil, ns.ticker.vgJobs['cursor ring'] ~= nil, ns.GetModule('CastBars').defaults.ring }"), "no ring, no job, default false").toEqual([false, false, false]);
  addon.fire("SPELL_UPDATE_COOLDOWN");
  expect(addon.eval("return #__gcdAsked"), "and the global cooldown is not asked about").toBe(0);
});

it("the cursor ring follows the mouse at any UI scale, takes no mouse, and stops following when hidden", () => {
  const addon = loggedIn(CAST_ENV + RING_ENV, RING_ON);
  expect([ring(addon).shown, ring(addon).x, ring(addon).y], "on, centred on the cursor").toEqual([true, 960, 540]);
  expect(addon.eval("local r = Vanguard_CursorRing return { r.__mouse, r.gcd.__mouse, r.cast.__mouse }"), "the ring and its sweeps let every click through").toEqual([false, false, false]);
  addon.eval("__wfgWorld.mouse.x, __wfgWorld.mouse.y = 200, 300");
  addon.update(0.016);
  expect([ring(addon).x, ring(addon).y], "it follows on the next frame").toEqual([200, 300]);
  addon.eval("UIParent:SetScale(0.5) __wfgWorld.mouse.x, __wfgWorld.mouse.y = 100, 150");
  addon.update(0.016);
  expect([ring(addon).x, ring(addon).y], "the cursor is in screen pixels: half-size units at half scale").toEqual([200, 300]);
  addon.eval("__wfgWorld.mouse.x = { __secret = true }");
  addon.update(0.016);
  expect([ring(addon).x, ring(addon).y, addon.eval("return #ns.errors")], "a hidden cursor position leaves it where it was").toEqual([200, 300, 0]);
  addon.eval("Vanguard_CursorRing:Hide() __wfgWorld.mouse.x, __wfgWorld.mouse.y = 400, 400");
  addon.update(0.016);
  expect([ring(addon).x, ring(addon).y], "a hidden ring is not updated").toEqual([200, 300]);
});

it("the cursor ring's outer sweep is the global cooldown, from the client's duration object", () => {
  const addon = loggedIn(CAST_ENV + RING_ENV, RING_ON);
  expect([ring(addon).gcd.object, addon.eval("return __gcdAsked[1]")], "shown at once from the global cooldown spell").toEqual(["gcd", 61304]);
  addon.eval("Vanguard_CursorRing.gcd:Clear()");
  addon.fire("SPELL_UPDATE_COOLDOWN");
  expect(ring(addon).gcd.object, "and again at each cooldown update").toBe("gcd");
  expect(addon.eval("return { Vanguard_CursorRing.gcd.__hideNumbers, Vanguard_CursorRing.gcd.__swipeColor ~= nil }"), "without numbers, in the accent").toEqual([true, true]);
});

it("the cursor ring's global cooldown falls back to plain numbers, and to nothing when they are hidden", () => {
  const plain = loggedIn(CAST_ENV + RING_ENV + "C_Spell.GetSpellCooldownDuration = nil C_Spell.GetSpellCooldown = function() return { startTime = 5, duration = 1.5 } end", RING_ON);
  expect(ring(plain).gcd.plain, "no duration object: the plain start and length").toEqual([5, 1.5]);
  plain.eval("C_Spell.GetSpellCooldown = function() return { startTime = 5, duration = 0 } end");
  plain.fire("SPELL_UPDATE_COOLDOWN");
  expect(ring(plain).gcd.plain, "a zero length clears it").toBe(null);
  const thrown = loggedIn(CAST_ENV + RING_ENV + "C_Spell.GetSpellCooldownDuration = function() error('TEST-ONLY') end C_Spell.GetSpellCooldown = function() return { startTime = 7, duration = 1.5 } end", RING_ON);
  expect(ring(thrown).gcd.plain, "a duration call that errors falls back too").toEqual([7, 1.5]);
  const hidden = loggedIn(CAST_ENV + RING_ENV + "C_Spell.GetSpellCooldownDuration = nil C_Spell.GetSpellCooldown = function() return { startTime = { __secret = true }, duration = { __secret = true } } end", RING_ON);
  expect([ring(hidden).gcd.plain, ring(hidden).gcd.object], "hidden numbers draw nothing").toEqual([null, null]);
  const none = loggedIn(CAST_ENV + RING_ENV + "C_Spell.GetSpellCooldownDuration = nil C_Spell.GetSpellCooldown = nil", RING_ON);
  expect([ring(none).gcd.plain, none.eval("return #ns.errors")], "a client with neither draws nothing and raises nothing").toEqual([null, 0]);
  const secretInfo = loggedIn(CAST_ENV + RING_ENV + "C_Spell.GetSpellCooldownDuration = nil C_Spell.GetSpellCooldown = function() return { __secret = true } end", RING_ON);
  expect(ring(secretInfo).gcd.plain, "a hidden answer draws nothing").toBe(null);
});

it("the cursor ring's inner sweep is your cast, filling for a cast and emptying for a channel, even with your cast bar off", () => {
  const addon = loggedIn(CAST_ENV + RING_ENV, { savedVariables: "VanguardDB.profiles = { Default = { CastBars = { ring = true, player = false } } }" });
  expect(ring(addon).cast.object, "no cast, no sweep").toBe(null);
  addon.eval('__casts.player = { kind = "cast", start = 1000, finish = 3000 }');
  addon.fire("UNIT_SPELLCAST_START", "player");
  expect([ring(addon).cast.object, ring(addon).cast.reverse], "a cast: the client's cast duration, filling").toEqual(["cast", true]);
  addon.eval('__casts.player = { kind = "channel", start = 1000, finish = 3000 }');
  addon.fire("UNIT_SPELLCAST_CHANNEL_START", "player");
  expect([ring(addon).cast.object, ring(addon).cast.reverse], "a channel: the channel duration, emptying").toEqual(["channel", false]);
  addon.eval("__casts.player = nil");
  addon.fire("UNIT_SPELLCAST_STOP", "player");
  expect(ring(addon).cast.object, "it clears when the cast ends").toBe(null);
  addon.eval('__casts.target = { kind = "cast", start = 1000, finish = 3000 }');
  addon.fire("UNIT_SPELLCAST_START", "target");
  expect(ring(addon).cast.object, "someone else's cast is not yours").toBe(null);
});

it("the cursor ring's cast falls back to plain times, and to nothing when they are hidden", () => {
  const plain = loggedIn(CAST_ENV + RING_ENV + "UnitCastingDuration = nil", RING_ON);
  plain.eval('__casts.player = { kind = "cast", start = 1000 * 1000, finish = 1000 * 1000 + 3000 }');
  plain.fire("UNIT_SPELLCAST_START", "player");
  expect(ring(plain).cast.plain, "no duration object: start and length in seconds").toEqual([1000, 3]);
  plain.eval('__casts.player = { kind = "cast", start = { __secret = true }, finish = { __secret = true } }');
  plain.fire("UNIT_SPELLCAST_DELAYED", "player");
  expect(ring(plain).cast.plain, "hidden times draw nothing").toBe(null);
  plain.eval('__casts.player = { kind = "cast", start = 1000 * 1000, finish = { __secret = true } }');
  plain.fire("UNIT_SPELLCAST_DELAYED", "player");
  expect(ring(plain).cast.plain, "a hidden end draws nothing either").toBe(null);
});

// Client fact (source): UnitCastingDuration carries SecretReturns = true on both clients
// (/home/user/blizz/forever/Interface/AddOns/Blizzard_APIDocumentationGenerated/UnitDocumentation.lua:811-815,
// /home/user/blizz/live/Interface/AddOns/Blizzard_APIDocumentationGenerated/UnitDocumentation.lua:800-804), and
// SetTimerDuration and SetCooldownFromDurationObject refuse a secret argument from addon code
// (SimpleStatusBarAPIDocumentation.lua:334-336, FrameAPICooldownDocumentation.lua:308-311).
const HIDDEN_DURATION = `
  UnitCastingDuration = function() return __wfgWorld.secret() end
  __timer = false
`;

for (const [name, client] of [["WoW Forever", ""], ["Retail", RETAIL_CLIENT]]) {
  it(`H44-6-R1 a cast duration object the client hides counts as none: plain times move the bar (${name})`, () => {
    const addon = loggedIn(CAST_ENV + HIDDEN_DURATION, { client });
    addon.eval("Vanguard_CastBar_player.SetTimerDuration = function() __timer = true return true end");
    addon.eval('__casts.player = { kind = "cast", start = 1000 * 1000, finish = 1000 * 1000 + 3000 }');
    addon.fire("UNIT_SPELLCAST_START", "player");
    addon.update(1);
    const b = castBar(addon, "player");
    expect([addon.eval("return #ns.errors"), addon.eval("return __timer"), b.shown, b.text], "no error, no timer, the bar shows").toEqual([0, false, true, "TEST-ONLY Spell"]);
    expect(b.value > 0.3 && b.value < 0.4, "and fills from the plain times").toBe(true);
  });

  it(`H44-6-R1 the cursor ring's cast sweep takes plain times when the client hides the duration object (${name})`, () => {
    const addon = loggedIn(CAST_ENV + RING_ENV + HIDDEN_DURATION, { ...RING_ON, client });
    addon.eval('__casts.player = { kind = "cast", start = 1000 * 1000, finish = 1000 * 1000 + 3000 }');
    addon.fire("UNIT_SPELLCAST_START", "player");
    expect([addon.eval("return #ns.errors"), ring(addon).cast.object, ring(addon).cast.plain], "no error, no object, the plain start and length").toEqual([0, null, [1000, 3]]);
  });
}

it("a client that cannot make cooldown frames gets no ring, and no error when the switch is on", () => {
  const addon = loggedIn(CAST_ENV + RING_ENV + "ns.Client.Has('cooldownObject') ns.Client.has.cooldownObject = false", RING_ON);
  expect(addon.eval("return { Vanguard_CursorRing == nil, ns.ticker.vgJobs['cursor ring'] == nil, #ns.errors }"), "no ring, nothing following the mouse, nothing failed").toEqual([true, true, 0]);
});

it("the cursor ring's switch under Unit frames turns it on and off at once", () => {
  const addon = loggedIn(CAST_ENV + RING_ENV + CLICK_LUA);
  addon.eval('ns.Options.Show("unitframes")');
  addon.eval('__click("Cast ring at the cursor")');
  expect([addon.eval("return VanguardDB.profiles.Default.CastBars.ring"), ring(addon).shown, ring(addon).gcd.object, addon.eval("return ns.ticker.vgJobs['cursor ring'] ~= nil")], "on: shown, sweeping, following").toEqual([true, true, "gcd", true]);
  addon.eval('__click("Cast ring at the cursor")');
  addon.eval("Vanguard_CursorRing.gcd:Clear()");
  addon.fire("SPELL_UPDATE_COOLDOWN");
  addon.eval('__casts.player = { kind = "cast", start = 1000, finish = 3000 }');
  addon.fire("UNIT_SPELLCAST_START", "player");
  expect([ring(addon).shown, ring(addon).gcd.object, ring(addon).cast.object, addon.eval("return ns.ticker.vgJobs['cursor ring']")], "off: hidden, not following, deaf to events").toEqual([false, null, null, null]);
  addon.eval('__click("Cast ring at the cursor")');
  expect([ring(addon).shown, ring(addon).cast.object, addon.eval("return #ns.errors")], "on again, with the cast in progress, using the same ring").toEqual([true, "cast", 0]);
});

// TEST-ONLY a mage who knows Counterspell, and the client's duration object for its cooldown (tagged with the call it answered).
const MARK_ENV = `
  __asked = {}
  C_Spell.GetSpellCooldownDuration = function(id, ignoreGCD) __asked[#__asked + 1] = { id, ignoreGCD } return { __duration = "tag" .. id } end
`;
// Lua that puts a spell in the spellbook, so IsPlayerSpell knows it.
const KNOWS = (id) => `__wfgWorld.learn(${id}, { name = "TEST-ONLY Interrupt" })`;

// A cast bar's interrupt mark: shown, opacity (or the hidden flag it follows), what its sweep was given.
const mark = (addon, unit) => addon.eval(`local m = Vanguard_CastBar_${unit}.mark
  local cd = m.cd
  return { shown = m:IsShown(), alpha = m:GetAlpha(), follows = m.__alphaFromBoolean ~= nil, object = cd.__durationObject and cd.__durationObject.__duration or false,
    plain = cd.__cooldown or false, parts = select("#", m:GetRegions()) }`);

it("the interrupt mark: a diamond beside the target's and focus's cast bar while the cast can be interrupted and you know an interrupt", () => {
  const addon = loggedIn(CAST_ENV + MARK_ENV);
  addon.eval(KNOWS(2139));
  expect(addon.eval("return { Vanguard_CastBar_player.mark == nil, Vanguard_CastBar_target.mark ~= nil, Vanguard_CastBar_focus.mark ~= nil }"), "the target and the focus have one, you do not").toEqual([true, true, true]);
  expect(mark(addon, "target").shown, "no cast, nothing shown").toBe(false);
  addon.eval('__casts.target = { kind = "cast", start = 1000, finish = 3000, shielded = false }');
  addon.fire("UNIT_SPELLCAST_START", "target");
  const ready = mark(addon, "target");
  expect([ready.shown, ready.alpha, ready.object, ready.parts], "an interruptible cast: the mark, lit, with Counterspell's duration object on its sweep, two diamonds").toEqual([true, 1, "tag2139", 2]);
  expect(addon.eval("return __asked[1]"), "asked for Counterspell with the global cooldown left out").toEqual([2139, true]);
  addon.eval('__casts.focus = { kind = "channel", start = 1000, finish = 5000, shielded = false }');
  addon.fire("UNIT_SPELLCAST_CHANNEL_START", "focus");
  expect(mark(addon, "focus").shown, "a channel on the focus too").toBe(true);
  addon.eval('__casts.target = { kind = "cast", start = 1000, finish = 3000, shielded = true }');
  addon.fire("UNIT_SPELLCAST_NOT_INTERRUPTIBLE", "target");
  expect([mark(addon, "target").shown, mark(addon, "target").alpha], "a cast that cannot be interrupted: no mark").toEqual([true, 0]);
  addon.eval('__casts.target = { kind = "cast", start = 1000, finish = 3000, shielded = { __secret = true } }');
  addon.fire("UNIT_SPELLCAST_START", "target");
  expect([mark(addon, "target").follows, addon.eval("return issecretvalue(Vanguard_CastBar_target.mark.__alphaFromBoolean)")], "a hidden answer goes to the mark's opacity as it is").toEqual([true, true]);
});

it("H46-16-51 the interrupt mark is left off a cast of a unit the client plainly says you can't attack", () => {
  const addon = loggedIn(CAST_ENV + MARK_ENV);
  addon.eval(KNOWS(2139));
  addon.eval('__casts.target = { kind = "cast", start = 1000, finish = 3000, shielded = false }');
  addon.eval("UnitCanAttack = function() return false end");
  addon.fire("UNIT_SPELLCAST_START", "target");
  expect(mark(addon, "target").shown, "a friend's cast: no mark").toBe(false);
  addon.eval("UnitCanAttack = function() return true end");
  addon.fire("UNIT_SPELLCAST_START", "target");
  expect(mark(addon, "target").shown, "an enemy's cast: the mark").toBe(true);
  addon.eval("UnitCanAttack = function() return { __secret = true } end");
  addon.fire("UNIT_SPELLCAST_START", "target");
  expect(mark(addon, "target").shown, "a hidden answer keeps the mark, as the client's own flag does").toBe(true);
  addon.eval("UnitCanAttack = nil");
  addon.fire("UNIT_SPELLCAST_START", "target");
  expect(mark(addon, "target").shown, "a client without the call keeps it too").toBe(true);
});

it("the interrupt mark follows your interrupt's cooldown, only while a cast shows", () => {
  const addon = loggedIn(CAST_ENV + MARK_ENV);
  addon.eval(KNOWS(2139));
  addon.eval("__asked = {}");
  addon.fire("SPELL_UPDATE_COOLDOWN");
  expect(addon.eval("return #__asked"), "no cast showing, nothing asked").toBe(0);
  addon.eval('__casts.target = { kind = "cast", start = 1000, finish = 3000, shielded = false }');
  addon.fire("UNIT_SPELLCAST_START", "target");
  addon.eval('C_Spell.GetSpellCooldownDuration = function(id) return { __duration = "recovering" } end');
  addon.fire("SPELL_UPDATE_COOLDOWN");
  expect(mark(addon, "target").object, "a cooldown update gives the sweep the new object").toBe("recovering");
  addon.eval("__casts.target = nil");
  addon.fire("UNIT_SPELLCAST_STOP", "target");
  expect(mark(addon, "target").shown, "the flash at a cast's end takes the mark away at once").toBe(false);
});

it("H44-6-100 a cooldown update during the flash at a cast's end leaves the mark away", () => {
  const addon = loggedIn(CAST_ENV + MARK_ENV + FAKE_FADES);
  addon.eval("__fakeFader(Vanguard_CastBar_target)");
  addon.eval(KNOWS(2139));
  addon.eval('__casts.target = { kind = "cast", start = 1000, finish = 3000, shielded = false }');
  addon.fire("UNIT_SPELLCAST_START", "target");
  addon.eval("__casts.target = nil");
  addon.fire("UNIT_SPELLCAST_INTERRUPTED", "target");
  addon.fire("SPELL_UPDATE_COOLDOWN");
  expect(addon.eval("local b = Vanguard_CastBar_target return { b:IsShown(), b.mark:IsShown(), b.text:GetText() }"), "still flashing, no mark").toEqual([true, false, "Interrupted"]);
});

it("the interrupt mark: which interrupt, by class and rank", () => {
  const addon = loggedIn(CAST_ENV + MARK_ENV);
  // The interrupt a class that has learned these spells would use (false for none).
  const pick = (class_, learn) => {
    addon.eval(`__wfgWorld.book = {} UnitClass = function() return "X", "${class_}", 1 end ${learn.map(KNOWS).join(" ")}`);
    return addon.eval('return ns.GetModule("CastBars").InterruptSpell() or false');
  };
  expect(pick("ROGUE", [1766, 1767]), "a rogue's best Kick rank").toBe(1767);
  expect(pick("WARRIOR", [72]), "a warrior with only Shield Bash").toBe(72);
  expect(pick("WARRIOR", [72, 6552]), "Pummel before Shield Bash").toBe(6552);
  expect(pick("SHAMAN", [8042, 8044, 10412]), "a shaman's best Earth Shock").toBe(10412);
  expect(pick("SHAMAN", [8042, 57994]), "a retail shaman's Wind Shear before Earth Shock").toBe(57994);
  expect(pick("PRIEST", [15487]), "a priest's Silence").toBe(15487);
  expect(pick("MAGE", [2139]), "a mage's Counterspell").toBe(2139);
  expect(pick("MAGE", []), "an interrupt you have not learned").toBe(false);
  expect(pick("DRUID", [2139]), "a class with none").toBe(false);
  expect(pick("DEATHKNIGHT", [47528]), "a retail Death Knight's Mind Freeze").toBe(47528);
  expect(pick("DEMONHUNTER", [183752]), "a retail Demon Hunter's Disrupt").toBe(183752);
  expect(pick("DRUID", [78675, 106839]), "a retail Druid's Skull Bash before Solar Beam").toBe(106839);
  expect(pick("DRUID", [78675]), "a Balance Druid with only Solar Beam").toBe(78675);
  expect(pick("HUNTER", [187707, 147362]), "a retail Hunter's Counter Shot before Muzzle").toBe(147362);
  expect(pick("HUNTER", [187707]), "a Survival Hunter with only Muzzle").toBe(187707);
  expect(pick("MONK", [116705]), "a retail Monk's Spear Hand Strike").toBe(116705);
  expect(pick("PALADIN", [96231]), "a retail Paladin's Rebuke").toBe(96231);
  expect(pick("EVOKER", [351338]), "a retail Evoker's Quell").toBe(351338);
  expect(pick("DRUID", []), "a Druid who knows none").toBe(false);
  addon.eval("IsPlayerSpell = nil C_SpellBook.IsSpellKnown = nil");
  expect(addon.eval('return ns.GetModule("CastBars").InterruptSpell() or false'), "a client that cannot say what you know").toBe(false);
});

it("the interrupt mark: Pummel or Shield Bash by what you can use in your stance", () => {
  const addon = loggedIn(CAST_ENV + MARK_ENV);
  addon.eval(`UnitClass = function() return "Warrior", "WARRIOR", 1 end ${KNOWS(6552)} ${KNOWS(72)}`);
  // The interrupt the mark would track now, or false.
  const pick = () => addon.eval('return ns.GetModule("CastBars").InterruptSpell() or false');
  // Sets a test spell's usable or noPower flag in the world stub.
  const setSpell = (id, field) => addon.eval(`__wfgWorld.spells[${id}].${field}`);
  expect(pick(), "both castable: Pummel first").toBe(6552);
  setSpell(6552, "usable = false");
  expect(pick(), "Pummel unusable in Defensive Stance: Shield Bash").toBe(72);
  setSpell(6552, "noPower = true");
  expect(pick(), "Pummel unusable only for lack of rage is still Pummel").toBe(6552);
  setSpell(6552, "noPower = nil usable = false");
  setSpell(72, "usable = false");
  expect(pick(), "neither castable: the first known family").toBe(6552);
  setSpell(72, "usable = nil");
  addon.eval("C_Spell.IsSpellUsable = function() return { __secret = true }, { __secret = true } end");
  expect(pick(), "a hidden answer keeps the first known family").toBe(6552);
  addon.eval("C_Spell.IsSpellUsable = function() end");
  expect(pick(), "a client that will not say keeps the first known family").toBe(6552);
});

it("the interrupt mark follows a stance change while a cast shows", () => {
  const addon = loggedIn(CAST_ENV + MARK_ENV);
  addon.eval(`UnitClass = function() return "Warrior", "WARRIOR", 1 end ${KNOWS(6552)} ${KNOWS(72)}`);
  addon.eval('__casts.target = { kind = "cast", start = 1000, finish = 3000, shielded = false }');
  addon.fire("UNIT_SPELLCAST_START", "target");
  expect(mark(addon, "target").object, "Pummel's cooldown in Berserker Stance").toBe("tag6552");
  addon.eval("__wfgWorld.spells[6552].usable = false");
  addon.fire("UPDATE_SHAPESHIFT_FORM");
  expect(mark(addon, "target").object, "Shield Bash's after the stance change").toBe("tag72");
});

it("the interrupt mark follows equipping a shield while a cast shows", () => {
  const addon = loggedIn(CAST_ENV + MARK_ENV);
  addon.eval(`UnitClass = function() return "Warrior", "WARRIOR", 1 end ${KNOWS(6552)} ${KNOWS(72)}`);
  addon.eval('__casts.target = { kind = "cast", start = 1000, finish = 3000, shielded = false }');
  addon.fire("UNIT_SPELLCAST_START", "target");
  addon.eval("__wfgWorld.spells[6552].usable = false");
  addon.fire("PLAYER_EQUIPMENT_CHANGED", 17, true);
  expect(mark(addon, "target").object, "Shield Bash's after the shield goes on").toBe("tag72");
});

it("the interrupt mark asks C_SpellBook what you know, so it shows without the game's deprecation fallbacks", () => {
  // As Forever with loadDeprecationFallbacks off: no IsPlayerSpell global, C_SpellBook.IsSpellKnown still there.
  const addon = loggedIn(CAST_ENV + MARK_ENV + "IsPlayerSpell = nil");
  addon.eval(KNOWS(2139));
  addon.eval('__casts.target = { kind = "cast", start = 1000, finish = 3000, shielded = false }');
  addon.fire("UNIT_SPELLCAST_START", "target");
  expect([addon.eval('return ns.GetModule("CastBars").InterruptSpell() or false'), mark(addon, "target").shown], "Counterspell, and the mark beside the cast").toEqual([2139, true]);
});

it("the interrupt mark still works on a client with only the older IsPlayerSpell", () => {
  const addon = loggedIn(CAST_ENV + MARK_ENV + "C_SpellBook.IsSpellKnown = nil");
  addon.eval(KNOWS(2139));
  expect(addon.eval('return ns.GetModule("CastBars").InterruptSpell() or false'), "Counterspell, from IsPlayerSpell").toBe(2139);
});

it("the interrupt mark is not shown without an interrupt, with the switch off, or when the client hides the cooldown", () => {
  const none = loggedIn(CAST_ENV + MARK_ENV);
  none.eval('__casts.target = { kind = "cast", start = 1000, finish = 3000, shielded = false }');
  none.fire("UNIT_SPELLCAST_START", "target");
  expect(mark(none, "target").shown, "you know no interrupt").toBe(false);
  const off = loggedIn(CAST_ENV + MARK_ENV + KNOWS(2139), { savedVariables: "VanguardDB.profiles = { Default = { CastBars = { interruptMark = false } } }" });
  off.eval('__casts.target = { kind = "cast", start = 1000, finish = 3000, shielded = false }');
  off.fire("UNIT_SPELLCAST_START", "target");
  expect(mark(off, "target").shown, "the switch is off").toBe(false);
  const noApi = loggedIn(CAST_ENV + MARK_ENV + KNOWS(2139) + "C_Spell.GetSpellCooldownDuration = nil C_Spell.GetSpellCooldown = nil");
  noApi.eval('__casts.target = { kind = "cast", start = 1000, finish = 3000, shielded = false }');
  noApi.fire("UNIT_SPELLCAST_START", "target");
  expect([mark(noApi, "target").shown, noApi.eval("return #ns.errors")], "no duration object and no plain numbers: no mark, no error").toEqual([false, 0]);
});

it("a client that cannot make cooldown frames still gets its cast bars, without the mark", () => {
  const addon = loggedIn(CAST_ENV + MARK_ENV + KNOWS(2139) + "ns.Client.Has('cooldownObject') ns.Client.has.cooldownObject = false");
  addon.eval('__casts.target = { kind = "cast", start = 1000, finish = 3000, shielded = false }');
  addon.fire("UNIT_SPELLCAST_START", "target");
  expect(addon.eval("return { Vanguard_CastBar_target:IsShown(), Vanguard_CastBar_target.mark == nil, #ns.errors }"), "the bar shows, there is no mark and nothing failed").toEqual([true, true, 0]);
});

it("the interrupt mark's plain fallback reads the cooldown only when it is readable", () => {
  const cast = '__casts.target = { kind = "cast", start = 1000, finish = 3000, shielded = false }';
  // The mark for a target cast when the client answers a spell's cooldown with this Lua value.
  const run = (cooldown) => {
    const addon = loggedIn(CAST_ENV + MARK_ENV + KNOWS(2139) + `C_Spell.GetSpellCooldownDuration = nil C_Spell.GetSpellCooldown = function() return ${cooldown} end`);
    addon.eval(cast);
    addon.fire("UNIT_SPELLCAST_START", "target");
    return mark(addon, "target");
  };
  const recovering = run("{ startTime = 5, duration = 8 }");
  expect([recovering.shown, recovering.plain], "a readable cooldown goes to the sweep").toEqual([true, [5, 8]]);
  expect([run("{ startTime = 5, duration = 8, isOnGCD = true }").shown, run("{ startTime = 5, duration = 8, isOnGCD = true }").plain], "the global cooldown is not your interrupt's").toEqual([true, false]);
  expect([run("{ startTime = 0, duration = 0 }").shown, run("{ startTime = 0, duration = 0 }").plain], "ready: lit, no sweep").toEqual([true, false]);
  expect(run("{ startTime = { __secret = true }, duration = { __secret = true } }").shown, "hidden numbers: no mark").toBe(false);
  expect(run("{ __secret = true }").shown, "a hidden answer: no mark").toBe(false);
  expect(run("nil").shown, "no answer: no mark").toBe(false);
  const thrown = loggedIn(CAST_ENV + MARK_ENV + KNOWS(2139) + "C_Spell.GetSpellCooldownDuration = function() error('TEST-ONLY') end C_Spell.GetSpellCooldown = function() return { startTime = 7, duration = 4 } end");
  thrown.eval(cast);
  thrown.fire("UNIT_SPELLCAST_START", "target");
  expect([mark(thrown, "target").shown, mark(thrown, "target").plain], "a duration call that errors falls back to the plain numbers").toEqual([true, [7, 4]]);
});

it("the interrupt mark's switch under Unit frames applies at once", () => {
  const addon = loggedIn(CAST_ENV + MARK_ENV + CLICK_LUA + KNOWS(2139));
  addon.eval('__casts.target = { kind = "cast", start = 1000, finish = 3000, shielded = false }');
  addon.fire("UNIT_SPELLCAST_START", "target");
  expect(mark(addon, "target").shown, "on by default").toBe(true);
  addon.eval('ns.Options.Show("unitframes") __click("Interrupt mark on cast bars")');
  expect([addon.eval("return VanguardDB.profiles.Default.CastBars.interruptMark"), mark(addon, "target").shown], "unticked: gone from the cast on screen").toEqual([false, false]);
  addon.eval('__click("Interrupt mark on cast bars")');
  expect(mark(addon, "target").shown, "ticked: back").toBe(true);
});

// Your cast bar's saved-free spot and the top of the action bars' bottom stack, in UI units up from the bottom (TEST-ONLY reads).
const castSpot = (addon) => addon.eval(`local b, top = Vanguard_CastBar_player, 0
  for n = 1, 8 do local bar = _G["Vanguard_Bar" .. n] if bar and bar:IsShown() and bar:GetTop() then top = math.max(top, bar:GetTop()) end end
  return { bottom = b:GetBottom(), top = top, strata = b.__strata }`);

it("your cast bar sits above the action bars and moves up when they grow, so they never hide it", () => {
  // On a 768-tall screen one UI unit is one screen pixel, so the bars' rounded heights give the whole numbers below.
  const addon = loggedIn("__wfgStub.setScreen(1366, 768)");
  const start = castSpot(addon);
  expect([Math.round(start.bottom), start.strata], "over the default three bars (no gap between them): 4 over bar 1, drawn over the bars").toEqual([142, "HIGH"]);
  expect(Math.round(start.bottom - start.top), "about 4 above the top bar (the bars snap to whole pixels)").toBe(4);
  addon.eval('local AB = ns.GetModule("ActionBars") AB.settings.bars[1].perRow = 6 AB.Layout(1)');
  const grown = castSpot(addon);
  expect([Math.round(grown.bottom - grown.top), Math.round(grown.bottom)], "a second row on bar 1: it moves up with the stack").toEqual([4, 182]);
  addon.eval('ns.Settings("positions").cast_player = { point = "BOTTOM", relPoint = "BOTTOM", x = 0, y = 400 } local AB = ns.GetModule("ActionBars") AB.settings.bars[1].perRow = 12 AB.Layout(1)');
  expect(Math.round(castSpot(addon).bottom), "a spot you dragged it to wins").toBe(400);
  const off = loggedIn("", { savedVariables: "VanguardDB.profiles = { Default = { modules = { ActionBars = false } } }" });
  expect(off.eval("return Vanguard_CastBar_player:GetBottom()"), "with Vanguard's action bars off: its layout spot, risen with the block").toBeCloseTo(146 + RISE.under, 3);
});

it("a world cast is interruptible unless marked interruptible = false (the notInterruptible return)", () => {
  const addon = loggedIn();
  // The notInterruptible returns of a world cast and the same cast as a channel.
  const shielded = (cast) => addon.eval(`local u = __wfgWorld.units.player
    u.cast = ${cast} local n = select(8, UnitCastingInfo("player"))
    u.cast.channel = true local c = select(7, UnitChannelInfo("player")) u.cast = nil return { n, c }`);
  expect(shielded("{ name = 'TEST-ONLY Spell', startMs = 1, endMs = 2 }"), "unset").toEqual([false, false]);
  expect(shielded("{ name = 'TEST-ONLY Spell', interruptible = true }"), "true").toEqual([false, false]);
  expect(shielded("{ name = 'TEST-ONLY Spell', interruptible = false }"), "false").toEqual([true, true]);
});

it("H27-4-1: the ring's and the interrupt mark's sweeps follow the accent and the look", () => {
  const addon = loggedIn(CAST_ENV + RING_ENV + MARK_ENV, RING_ON);
  addon.slash("variant classic");
  addon.slash("accent jade");
  addon.update(0.25);
  const sweeps = addon.eval("return { Vanguard_CursorRing.gcd.__swipeColor, Vanguard_CursorRing.cast.__swipeColor, Vanguard_CastBar_target.mark.cd.__swipeColor }");
  expect([isTok(addon, sweeps[0], "accent"), isTok(addon, sweeps[1], "accent"), isTok(addon, sweeps[2], "inset")], "both rings the new accent, the mark's sweep the new inset").toEqual([true, true, true]);
});

it("H27-4-4: the cast bar's time text is white, as the swing timer's seconds", () => {
  const addon = loggedIn(CAST_ENV);
  expect(isTok(addon, addon.eval("return Vanguard_CastBar_player.time.__textColor"), "white"), "white over the bar").toBe(true);
});

// TEST-ONLY: the target casts a spell that started a second ago and lasts `seconds`.
const castingFor = (seconds) => `GetTime = function() return 1000 end
  UnitCastingInfo = function(unit) if unit == "target" then return "TEST-ONLY Spell", "", "ICON", 999000, ${999000 + seconds * 1000}, false, nil, false end end
  UnitChannelInfo = function() return nil end`;

// A text-fit client casting a `seconds`-long spell on the target at Text size `scale` (live, after login, when `live`).
function longCast(seconds, scale, live) {
  const theme = live ? "" : `, theme = { textScale = ${scale} }`;
  const addon = createAddon({ textFit: true, savedVariables: SETUP_DONE + `VanguardDB.profiles.Default = { modules = { RaidFrames = false }${theme} }` });
  addon.eval(castingFor(seconds));
  addon.login();
  if (live) addon.eval(`ns.Theme.Settings().textScale = ${scale} ns.Theme.Refresh()`);
  addon.world.setUnit("target", { name: "Boar", hp: 50, maxhp: 100, reaction: 2 });
  addon.fire("PLAYER_TARGET_CHANGED");
  addon.fire("UNIT_SPELLCAST_START", "target");
  addon.update(0.01);
  return addon;
}

// What the text-fit audit finds on the target's cast bar seconds.
const timeFindings = (addon) => {
  const text = addon.eval("return Vanguard_CastBar_target.time:GetText()");
  return [text.length > 0, addon.textFit("Vanguard_CastBar_target").filter((f) => f.text === text)];
};

it("H47-22-4 a cast of 10 s or more keeps its seconds whole, at the default and the largest Text size", () => {
  for (const scale of [1, 1.3]) expect(timeFindings(longCast(15, scale)), `Text size ${scale}`).toEqual([true, []]);
});

it("H47-22-4 after a live Text size change the seconds' box follows the bigger text", () => {
  expect(timeFindings(longCast(15, 1.3, true))).toEqual([true, []]);
});
