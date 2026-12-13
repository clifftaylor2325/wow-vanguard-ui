// trainuse: Errands' Train what I use button at a trainer (Modules/ErrandsTrainUse.lua), in the TEST-ONLY headless client.

import { expect, it } from "vitest";
import { CLICK_LUA, chatHas, loggedIn, setCombat } from "./helpers.mjs";

// TEST-ONLY mage who knows Frostbolt 3 (on bar slot 3), Blizzard 1 (on no bar), Ice Lance 1 (in click casting) and
// Cone 1 (in the Key setup layout it applied, with a command row that has no spell); a trainer as WoW Forever reports it (name, kind, texture, level, rank text) offering
// the next rank of each, a new Blink, and a service whose name the client hides. Buying only asks.
const TRAINER = `
  for id, s in pairs({ [100] = { "TEST-ONLY Frostbolt", 3 }, [110] = { "TEST-ONLY Blizzard", 1 }, [120] = { "TEST-ONLY Ice Lance", 1 }, [130] = { "TEST-ONLY Cone", 1 } }) do
    __wfgWorld.learn(id, { name = s[1], rank = s[2] })
  end
  __wfgWorld.setAction(3, { id = 100 })
  __services = {
    { "TEST-ONLY Frostbolt", "available", 900, "Rank 4" }, { "TEST-ONLY Blizzard", "available", 2000, "Rank 2" },
    { "TEST-ONLY Ice Lance", "available", 300, "Rank 2" }, { "TEST-ONLY Cone", "available", 400, "Rank 2" },
    { "TEST-ONLY Blink", "available", 500, "" },
  }
  __money, __learned = 100000, {}
  GetMoney = function() return __money end
  GetNumTrainerServices = function() return #__services end
  GetTrainerServiceInfo = function(i) local s = __services[i] return s[1], s[2], 134400, 1, s[4] end
  GetTrainerServiceCost = function(i) return __services[i][3] end
  BuyTrainerService = function(i) __learned[#__learned + 1] = i end
  Enum.TrainerType = { General = 0, Tradeskills = 2, Pet = 3 }
  C_Trainer = { GetTrainerType = function() return 0 end }
  ClassTrainerFrame = CreateFrame("Frame", "ClassTrainerFrame", UIParent)
  ClassTrainerFrame:SetSize(338, 424)
  ClassTrainerFrame:SetPoint("TOPLEFT", 16, -116)
  ns.GetModule("ClickCast").Bindings = function() return { { action = "spell", value = "TEST-ONLY Ice Lance" }, { action = "target" } } end
  VanguardCharDB.keysLearn = { preset = { class = "MAGE", role = "dps", sides = true } }
  ns.KeybindsLayouts.Resolve = function(preset) return preset.class == "MAGE" and { { spell = 130 }, { spell = 99999 }, { key = "X", command = "SHAPESHIFTBUTTON1" } } or {} end
`;

// A logged-in mage at the open trainer.
function atTrainer(extra = "") {
  const addon = loggedIn();
  addon.eval(TRAINER + extra);
  addon.advance(0.25);
  addon.fire("TRAINER_SHOW");
  return addon;
}

// The button's label, whether it shows and whether it can be pressed.
const button = (addon) => addon.eval('local b = ns.GetModule("Errands").useButton return { b.text:GetText(), b:IsShown(), b:IsEnabled() }');

// The button's tooltip lines.
const tip = (addon) => addon.eval(`local b = ns.GetModule("Errands").useButton b.__scripts.OnEnter(b)
  local out = {} for i, l in ipairs(GameTooltip.__lines or {}) do out[i] = l.text end b.__scripts.OnLeave(b) return out`);

it("Train what I use counts and buys the new ranks of spells you use and the spells new to you, not the rest", () => {
  const addon = atTrainer();
  expect(button(addon), "Frostbolt (bar), Ice Lance (click cast), Cone (key layout) and Blink (new)").toEqual(["Train what I use (4)", true, true]);
  expect(addon.eval("local b = ns.GetModule('Errands').useButton return { b:GetRight() == ClassTrainerFrame:GetRight(), b:GetTop() < ClassTrainerFrame:GetBottom() }"), "under the trainer's window, at its right edge (no Train button here)").toEqual([true, true]);
  addon.eval('ns.GetModule("Errands").useButton.__scripts.OnClick()');
  expect(addon.eval("return __learned"), "Blizzard, never placed, is left").toEqual([1, 3, 4, 5]);
  expect(button(addon)[2], "greyed while the trainer answers").toBe(false);
  addon.advance(1.1);
  expect(chatHas(addon, /Trained/), "the trainer took them").toBe(true);
});

it("the tooltip lists each group with its count and cost, and says what stays in your purse", () => {
  const addon = atTrainer();
  expect(tip(addon), "the groups, then what one click buys").toEqual([
    "Train what I use", "You use these · 3 · 16s 0c", "TEST-ONLY Frostbolt Rank 4, TEST-ONLY Ice Lance Rank 2, TEST-ONLY Cone Rank 2",
    "New to you · 1 · 5s 0c", "TEST-ONLY Blink", "Ranks of spells you never placed · 1: 20s 0c stays in your purse", "TEST-ONLY Blizzard Rank 2",
    addon.eval("local ER = ns.GetModule('Errands') local _, only = ER.UseGroups() return ER.TrainTip(ER.TrainPlan(only))"),
  ]);
  addon.eval(`for i = 6, 9 do __services[i] = { "TEST-ONLY New " .. i, "available", 1, "" } end __services[2] = { "TEST-ONLY Gone", "used", 1, "" }`);
  expect(tip(addon).slice(1, 3), "past three names, how many more; an empty group says nothing").toEqual([
    "You use these · 3 · 16s 0c", "TEST-ONLY Frostbolt Rank 4, TEST-ONLY Ice Lance Rank 2, TEST-ONLY Cone Rank 2",
  ]);
  expect(tip(addon)[4], "five new: three named").toBe("TEST-ONLY Blink, TEST-ONLY New 6, TEST-ONLY New 7 and 2 more");
  expect(tip(addon).some((t) => /never placed/.test(t)), "nothing unplaced left: no line").toBe(false);
});

it("a name the client hides counts as never placed; with nothing affordable the button is greyed and says no count", () => {
  const addon = atTrainer('GetTrainerServiceInfo = function(i) local s = __services[i] if i == 5 then return __wfgWorld.secret("x"), s[2], 134400, 1, "" end return s[1], s[2], 134400, 1, s[4] end');
  expect(button(addon)[0], "Blink's hidden name: three").toBe("Train what I use (3)");
  addon.eval("__money = 10 ns.GetModule('Errands').UpdateTrainButton()");
  expect(button(addon), "nothing affordable").toEqual(["Train what I use", true, false]);
});

it("the switch under Town and gear hides and shows the button at an open trainer; nothing is bought in a fight", () => {
  const addon = atTrainer(CLICK_LUA);
  addon.eval('ns.Options.Show("town")');
  addon.eval('__click("Train what I use button at trainers")');
  expect(button(addon)[1], "off: gone at once").toBe(false);
  addon.eval('__click("Train what I use button at trainers")');
  expect(button(addon)[1], "on: back").toBe(true);
  setCombat(addon, true);
  addon.eval('ns.GetModule("Errands").useButton.__scripts.OnClick()');
  expect(addon.eval("return #__learned"), "in a fight: nothing").toBe(0);
});

it("with Errands off the button hides and its tooltip stays empty", () => {
  const addon = atTrainer();
  addon.eval("ns.SetModuleEnabled('Errands', false)");
  expect(button(addon)[1], "hidden").toBe(false);
  expect(tip(addon), "the hover does nothing").toEqual({});
});

it("without a Key setup layout applied, its spells count as never placed; the button narrows again with its label", () => {
  const addon = atTrainer("VanguardCharDB.keysLearn = nil");
  expect(button(addon)[0], "Cone is no longer used: three").toBe("Train what I use (3)");
  // The button's width now.
  const width = () => addon.eval("return ns.GetModule('Errands').useButton:GetWidth()");
  const counted = width();
  expect(counted > addon.eval("return ns.GetModule('Errands').TRAIN_WIDTH") || counted === addon.eval("return ns.GetModule('Errands').TRAIN_WIDTH"), "at least its own width").toBe(true);
  addon.eval("__money = 10 ns.GetModule('Errands').UpdateTrainButton()");
  expect(width() <= counted, "no wider for the shorter label").toBe(true);
});
