// postcard: Postcard (Modules/Postcard.lua), Vanguard's real Lua in the TEST-ONLY headless client
// (scripts/lib/lua-harness.mjs): one press hides the UI (or blanks chat, gold and names) under a caption, takes the
// screenshot a frame later, and brings everything back when the game says it's taken, after PC.WAIT seconds, or at
// once when a fight starts.

import { expect, it } from "vitest";
import { CLICK_LUA, chatHas, loggedIn, setCombat } from "./helpers.mjs";

// A logged-in client with the date fixed and the screenshots counted.
const ready = () => loggedIn(`${CLICK_LUA} date = function() return "13 Dec 2026" end`);

it("postcard: Take a postcard hides the UI under a caption, shoots a frame later, and the shot finishing brings it back", () => {
  const addon = ready();
  addon.slash("fix");
  addon.eval('__click("Take a postcard")');
  expect(addon.eval("return { UIParent:GetAlpha() == 1, Vanguard_Postcard:IsShown(), Vanguard_Postcard.text:GetText(), Vanguard_Options:IsShown() }"), "the UI faded out, the caption over the world, the options window closed").toEqual([false, true, "Tester  ·  Level 60 Mage  ·  Elwynn Forest  ·  13 Dec 2026", false]);
  expect(addon.eval("return UIParent:IsShown()"), "H77-7: the UI is faded, never hidden (no game window's OnHide runs with Vanguard's taint)").toBe(true);
  expect(addon.eval("return __wfgStub.world.screenshots or 0"), "not yet: the game draws the change first").toBe(0);
  addon.update(0.02);
  expect(addon.eval("return __wfgStub.world.screenshots"), "then the shot").toBe(1);
  addon.fire("SCREENSHOT_SUCCEEDED");
  expect(addon.eval("return { UIParent:GetAlpha() == 1, Vanguard_Postcard:IsShown() }"), "everything back").toEqual([true, false]);
});

it("postcard: Clean UI shot keeps the UI and blanks chat, gold and names, then gives their opacity back", () => {
  const addon = ready();
  addon.eval("ChatFrame1:SetAlpha(0.8)");
  addon.slash("postcard ui");
  expect(addon.eval("return { UIParent:GetAlpha() == 1, ChatFrame1:GetAlpha(), ChatFrame1Tab:GetAlpha(), Vanguard_Postcard:IsShown() }"), "the UI stays, chat blanked, the caption on").toEqual([true, 0, 0, true]);
  addon.update(0.02);
  addon.fire("SCREENSHOT_FAILED");
  expect(addon.eval("return { ChatFrame1:GetAlpha(), ChatFrame1Tab:GetAlpha(), Vanguard_Postcard:IsShown() }"), "back as they were").toEqual([0.8, 1, false]);
});

it("postcard: everything comes back after the wait when the game never answers, and at once when a fight starts", () => {
  const addon = ready();
  addon.slash("postcard");
  addon.advance(3);
  expect(addon.eval("return { UIParent:GetAlpha() == 1, Vanguard_Postcard:IsShown() }"), "back after the wait").toEqual([true, false]);
  addon.slash("postcard");
  addon.eval("ns.GetModule('Postcard').Take('world')");
  addon.fire("PLAYER_REGEN_DISABLED");
  setCombat(addon, true);
  expect(addon.eval("return UIParent:GetAlpha() == 1"), "a fight brings it back at once (the event comes before the lockdown)").toBe(true);
  addon.slash("postcard");
  expect(chatHas(addon, /Postcards wait until the fight is over\./), "and none are taken in one").toBeTruthy();
});

it("postcard: off on the Modules page, its command says so; going off mid-shot brings everything back", () => {
  const addon = ready();
  addon.slash("postcard");
  addon.eval("ns.SetModuleEnabled('Postcard', false)");
  expect(addon.eval("return UIParent:GetAlpha() == 1"), "back").toBe(true);
  addon.update(0.02);
  addon.slash("postcard");
  expect(chatHas(addon, /Postcard is off \(\/vg > Modules\)\./)).toBeTruthy();
});

it("postcard: the keys click the two buttons, and the caption leaves out what the client won't give", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval("Vanguard_PostcardUIKey:Click()");
  expect(addon.eval("return { UIParent:GetAlpha() == 1, ChatFrame1:GetAlpha() }"), "the UI key: a clean UI shot").toEqual([true, 0]);
  addon.fire("SCREENSHOT_SUCCEEDED");
  addon.eval("Vanguard_PostcardKey:Click()");
  expect(addon.eval("return UIParent:GetAlpha() == 1"), "the postcard key").toBe(false);
  addon.fire("SCREENSHOT_SUCCEEDED");
  expect(addon.eval("UnitLevel = function() return nil end GetZoneText = function() return '' end return ns.GetModule('Postcard').CaptionText()"), "no date, level or zone").toBe("Tester  ·  Level ? Mage");
});

it("postcard: a clean UI shot blanks raid tile names too, and an earlier shot's wait never ends a later shot", () => {
  const addon = ready();
  addon.eval(`__tile = UIParent:CreateFontString() local RF = ns.GetModule('RaidFrames') local real = RF.buttons
    RF.buttons = { { name = __tile } } ns.GetModule('Postcard').Take('ui') RF.buttons = real`);
  expect(addon.eval("return __tile:GetAlpha()"), "the tile's name blanked").toBe(0);
  addon.update(0.02);
  addon.fire("SCREENSHOT_SUCCEEDED");
  expect(addon.eval("return __tile:GetAlpha()"), "and given back").toBe(1);
  addon.advance(1);
  addon.slash("postcard");
  addon.update(0.02);
  addon.advance(1.2);
  expect(addon.eval("return UIParent:GetAlpha() == 1"), "the first shot's wait ran out: the second shot keeps the UI hidden").toBe(false);
  addon.advance(1);
  expect(addon.eval("return UIParent:GetAlpha() == 1"), "the second shot's own wait brings it back").toBe(true);
});
