// aftertrainer: After the trainer (Modules/AfterTrainer.lua), the card that says where each new spell went, in the
// TEST-ONLY headless client.

import { expect, it } from "vitest";
import { chatHas, loggedIn, setCombat } from "./helpers.mjs";

// TEST-ONLY warrior who knows Rend 2 (on slot 4), Sunder Armor 1 (on slot 5) and Heal 1 (bound in click casting, on
// no bar); slots 1 to 3 hold other things and 6 is empty.
const BOOK = `
  __wfgWorld.learn(200, { name = "TEST-ONLY Rend", rank = 2 })
  __wfgWorld.learn(210, { name = "TEST-ONLY Sunder Armor", rank = 1 })
  __wfgWorld.learn(220, { name = "TEST-ONLY Heal", rank = 1 })
  __wfgWorld.learn(230, { name = "TEST-ONLY Filler", rank = 1 })
  for slot = 1, 3 do __wfgWorld.setAction(slot, { id = 230 }) end
  __wfgWorld.setAction(4, { id = 200 })
  __wfgWorld.setAction(5, { id = 210 })
  ns.GetModule("ClickCast").Bindings = function() return { { action = "spell", value = "TEST-ONLY Heal" } } end
`;

// Logged in with the spellbook above, past the spellbook's settling seconds.
function warrior() {
  const addon = loggedIn();
  addon.eval(BOOK);
  addon.advance(11);
  return addon;
}

// At the trainer: open, learn the spells given (Lua), close, and wait for the card.
function train(addon, lua) {
  addon.fire("TRAINER_SHOW");
  addon.eval(lua);
  addon.fire("TRAINER_CLOSED");
  addon.advance(1.1);
}

// The card: whether it shows, its title, its shown lines and the labels of its shown buttons.
const card = (addon) => addon.eval(`local c, out, buttons = Vanguard_AfterTrainer, {}, {}
  for i, fs in ipairs(c.lines) do if fs:IsShown() then out[#out + 1] = fs:GetText() end end
  for _, b in ipairs(c.buttons) do if b:IsShown() then buttons[#buttons + 1] = b.text:GetText() end end
  return { shown = c:IsShown(), title = c.title:GetText(), lines = out, buttons = buttons }`);

// Clicks the card's shown button with this label.
const press = (addon, label) => addon.eval(`for _, b in ipairs(Vanguard_AfterTrainer.buttons) do
  if b:IsShown() and b.text:GetText() == "${label}" then b:GetScript("OnClick")(b) return end end`);

// What an action slot holds (its spell ID), or false.
const slot = (addon, n) => addon.eval(`local kind, id = GetActionInfo(${n}) return id or false`);

const LEARN = `__wfgWorld.learn(201, { name = "TEST-ONLY Rend", rank = 3 })
  __wfgWorld.learn(221, { name = "TEST-ONLY Heal", rank = 2 })
  __wfgWorld.learn(240, { name = "TEST-ONLY Thunder Clap", rank = 1 })`;

it("leaving the trainer, the card says where each new spell or rank went, with Swap and Place", () => {
  const addon = warrior();
  train(addon, LEARN);
  expect(card(addon), "Rend's old rank on its button, Heal in click casting only, Thunder Clap on no bar").toEqual({
    shown: true, title: "After the trainer", lines: [
      "TEST-ONLY Rend Rank 3: Bar 1 button 4 still holds Rank 2",
      "TEST-ONLY Heal Rank 2 is not on a bar", "Your click casting casts it.",
      "TEST-ONLY Thunder Clap Rank 1 is not on a bar",
    ], buttons: ["Swap", "Place", "Place"] });
  press(addon, "Swap");
  expect([slot(addon, 4), chatHas(addon, /TEST-ONLY Rend is on Bar 1 button 4 now\./)], "the new rank on the old rank's button").toEqual([201, true]);
  expect(card(addon).lines[0], "the card reads again").toBe("TEST-ONLY Rend Rank 3 is on Bar 1 button 4");
  press(addon, "Place");
  expect(slot(addon, 6), "Heal on the first empty button").toBe(221);
  addon.advance(31);
  expect(card(addon).shown, "it goes by itself").toBe(false);
});

it("nothing new at the trainer: no card; a talent point that gives a spell: the same card", () => {
  const addon = warrior();
  train(addon, "");
  expect(card(addon).shown, "nothing learned").toBe(false);
  addon.eval('__wfgWorld.learn(250, { name = "TEST-ONLY Mortal Strike", rank = 1 })');
  addon.fire("CHARACTER_POINTS_CHANGED");
  addon.advance(1.1);
  expect([card(addon).title, card(addon).lines], "the talent's spell").toEqual(["New from your talents", ["TEST-ONLY Mortal Strike Rank 1 is not on a bar"]]);
});

it("past six spells the card says how many more; with no empty button Place says so; nothing moves in a fight", () => {
  const addon = warrior();
  train(addon, `for i = 1, 8 do __wfgWorld.learn(300 + i, { name = "TEST-ONLY New " .. i }) end`);
  const c = card(addon);
  expect([c.lines.length, c.lines[6], c.lines[0]], "six, then the rest; a spell without ranks has no rank").toEqual([7, "and 2 more", "TEST-ONLY New 1 is not on a bar"]);
  setCombat(addon, true);
  addon.eval("ns.GetModule('AfterTrainer').Act(1)");
  expect(slot(addon, 6), "in a fight").toBe(false);
  setCombat(addon, false);
  addon.eval("for s = 1, 180 do if not GetActionInfo(s) then __wfgWorld.setAction(s, { id = 230 }) end end");
  addon.eval("ns.GetModule('AfterTrainer').Act(1)");
  expect(chatHas(addon, /Your bars have no empty button\./), "full bars").toBe(true);
});

it("the notice list's Show brings the last card back; a spell already on a bar at its newest rank says which button", () => {
  const addon = warrior();
  train(addon, '__wfgWorld.learn(211, { name = "TEST-ONLY Sunder Armor", rank = 2 }) __wfgWorld.setAction(5, { id = 211 })');
  expect(card(addon).lines, "on its button").toEqual(["TEST-ONLY Sunder Armor Rank 2 is on Bar 1 button 5"]);
  addon.advance(31);
  addon.eval("ns.Links.Open('aftertrainer:show')");
  expect(card(addon).shown, "shown again").toBe(true);
  addon.eval(`__wfgWorld.learn(212, { name = "TEST-ONLY Quest Gift", rank = 1 }) ns.ClickCastSpells.Invalidate()
    ns.GetModule("AfterTrainer").Paint()`);
  expect(card(addon).lines, "a spell learned since, in neither snapshot, stays off the old card").toEqual(["TEST-ONLY Sunder Armor Rank 2 is on Bar 1 button 5"]);
});
