// memorysearch: the options window's search answering from what Vanguard remembers (Core/OptionsMemory.lua): items
// your characters carry or merchants sell, and quests they turned in, in the TEST-ONLY headless client.

import { expect, it } from "vitest";
import { CLICK_LUA, chatHas, loggedIn } from "./helpers.mjs";

// TEST-ONLY memory: an alt carries 9301 (and 3 in the bank); a merchant sells 9302; this character carries 9303, which
// nobody else has and nobody sells; Linen Cloth sits on the alt too; two quests turned in.
const MEMORY = `
  __wfgWorld.items[9301] = { name = "TEST-ONLY Qorvath Shard" }
  __wfgWorld.items[9302] = { name = "TEST-ONLY Qorvath Tea" }
  __wfgWorld.items[9303] = { name = "TEST-ONLY Qorvath Ring" }
  local chars = ns.GetModule("Inventory").Characters()
  chars.Altie = { class = "PRIEST", bags = { [9301] = 2, [2589] = 1, bad = 1 }, bank = { [9301] = 3 } }
  chars.Tester = { bags = { [9303] = 1 } }
  chars.Broken = "not a record"
  local vendors = ns.GetModule("VendorMemory").Store()
  vendors.items[9302] = { { n = "TEST-ONLY Brewer", z = "Elwynn Forest" } }
  local QH = ns.GetModule("QuestHistory").Store()
  QH.quests[501] = { title = "TEST-ONLY Qorvath Hunt", who = "Altie", t = 1 }
  QH.quests[502] = { title = "TEST-ONLY Other Errand", who = "Altie", t = 1 }
  QH.quests[503] = { who = "Altie", t = 1 }
`;

// A logged-in character with the TEST-ONLY memory and the options window open.
function remembering() {
  const addon = loggedIn(CLICK_LUA);
  addon.eval(MEMORY);
  addon.eval('ns.Options.Show("general")');
  return addon;
}

// The search's hits as "title: caption".
const hits = (addon, text) => addon.eval(`ns.Options.Search(${JSON.stringify(text)}) local out = {}
  for i, h in ipairs(ns.Options.hits or {}) do out[i] = h.title .. ": " .. h.caption end return out`);

it("a word of a remembered item's name or a turned-in quest's title joins the settings' hits", () => {
  const addon = remembering();
  expect(hits(addon, "Qorvath"), "items by name, then the quest").toEqual([
    "Remembered item: TEST-ONLY Qorvath Ring", "Remembered item: TEST-ONLY Qorvath Shard", "Remembered item: TEST-ONLY Qorvath Tea", "Quest history: TEST-ONLY Qorvath Hunt",
  ]);
  addon.eval("C_Item.IsItemDataCachedByID = function(id) return id ~= 9302 end");
  expect(hits(addon, "qorvath"), "an item the client hasn't cached is skipped").not.toContain("Remembered item: TEST-ONLY Qorvath Tea");
  addon.eval("C_Item.IsItemDataCachedByID = nil");
  expect(hits(addon, "errand"), "a quest by a word of its title").toContain("Quest history: TEST-ONLY Other Errand");
  expect(hits(addon, "qo"), "under three letters: no memory").not.toContain("Remembered item: TEST-ONLY Qorvath Ring");
  expect(Object.values(hits(addon, "changed")).some((h) => /Remembered|Quest history/.test(h)), "the changed search is the settings' own").toBe(false);
});

it("a click on a remembered item says who carries it and who sells it; a quest says who finished it", () => {
  const addon = remembering();
  // Opens the hit captioned `caption` from a search for `text`.
  const open = (text, caption) => addon.eval(`ns.Options.Search(${JSON.stringify(text)})
    for _, h in ipairs(ns.Options.hits) do if h.caption == ${JSON.stringify(caption)} then ns.Options.OpenHit(h) end end`);
  open("qorvath", "TEST-ONLY Qorvath Shard");
  expect(chatHas(addon, / {2}Altie: 5 \(bank 3\)$/), "the alt and its count").toBe(true);
  open("qorvath", "TEST-ONLY Qorvath Tea");
  expect(chatHas(addon, /Sold by TEST-ONLY Brewer \(Elwynn Forest\)$/), "the merchant").toBe(true);
  open("qorvath", "TEST-ONLY Qorvath Ring");
  expect(chatHas(addon, /Only you carry it, and no merchant you visited sells it\.$/), "nobody else").toBe(true);
  open("qorvath", "TEST-ONLY Qorvath Hunt");
  expect(chatHas(addon, /TEST-ONLY Qorvath Hunt: Done on Altie/), "the quest's line").toBe(true);
});

it("memory hits fill only the room the settings leave, at most four", () => {
  const addon = remembering();
  addon.eval("for i = 1, 6 do __wfgWorld.items[9400 + i] = { name = 'TEST-ONLY Qorvath ' .. i } ns.GetModule('VendorMemory').Store().items[9400 + i] = { { n = 'X' } } end");
  expect(hits(addon, "qorvath").length, "four of the many").toBe(4);
  addon.eval("local O = ns.Options local full = {} for i = 1, 8 do full[i] = {} end O.AddMemoryHits(full, 'qorvath', 8) __n = #full");
  expect(addon.eval("return __n"), "a full list takes none").toBe(8);
});
