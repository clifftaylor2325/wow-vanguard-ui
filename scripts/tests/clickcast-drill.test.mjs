// clickcast-drill: the click-cast drill on the raid preview (Modules/ClickCastDrill.lua) and the click casts on the
// Your keys picture (Modules/KeysView.lua, Modules/KeysViewCard.lua), in the TEST-ONLY headless client
// (scripts/lib/lua-harness.mjs).

import { expect, it } from "vitest";
import { CLICK_LUA, RAID_ENV, UNITS_ENV, loggedIn } from "./helpers.mjs";
import { CC, priestly, widget } from "./clickcast-helpers.mjs";

const CD = "ns.ClickCastDrill";

// Whether a chat line reads exactly `text`.
const said = (addon, text) => Array.from(addon.chat()).some((line) => line.includes(text));

// TEST-ONLY: a priest with Flash Heal on Middle click, Dispel Magic on Ctrl + Left click, Renew on Shift + Q (a hover
// key), the target on Left click and Cure Disease on Ctrl + Right click; the drill's picks always take the first
// choice and the low end of a range.
const BINDINGS = `${CC}.Clear() ${CC}.Add("BUTTON3", "spell", "Flash Heal", 2061) ${CC}.Add("ctrl-BUTTON1", "spell", "Dispel Magic", 527)
  ${CC}.Add("SHIFT-Q", "spell", "Renew", 139) ${CC}.Add("BUTTON1", "target") ${CC}.Add("ctrl-BUTTON2", "spell", "Cure Disease", 528)
  ${CD}.random = function(a, b) return b and a or 1 end`;

// A logged-in priest with the bindings above and the raid frames on.
const drillPriest = (extra = "") => {
  const addon = priestly(loggedIn(UNITS_ENV + RAID_ENV + CLICK_LUA + extra));
  addon.eval(`__units.player.class = "PRIEST" ${BINDINGS}`);
  return addon;
};

// The drill card's texts.
const card = (addon) => addon.eval(`local c = Vanguard_ClickCastDrill
  return { shown = c:IsShown(), progress = c.progress:GetText(), ask = c.ask:GetText(), result = c.result:GetText(), hint = c.hint:GetText() }`);

// Cover k's widget id (the drill's plain button over preview tile k).
const coverId = (addon, k) => widget(addon, `w == ${CD}.covers[${k}]`);

// Clicks cover k with a mouse button, with modifiers held when given.
const clickTile = (addon, k, button, mods = {}) => {
  addon.keys(mods);
  addon.click(coverId(addon, k), button);
  addon.keys({ shift: false, ctrl: false, alt: false });
};

// The tile the round is on, and its kind.
const task = (addon) => addon.eval(`local t = ${CD}.run.task return t and { tile = t.tile, kind = t.kind } or false`);

it("the drill turns on a party preview, asks for a heal first, and a wrong press names what it would cast and the right one", () => {
  const addon = drillPriest();
  addon.eval(`${CD}.Start()`);
  expect(addon.eval("return ns.RaidPreview.size"), "the drill turns on a party preview").toBe(5);
  expect(task(addon), "the first kind your list answers (Flash Heal on Middle click), on the first sample who can take it").toEqual({ tile: 1, kind: "heal" });
  expect(card(addon)).toMatchObject({ shown: true, progress: "Round 1 of 15", ask: "Aldren is hurt." });
  expect(addon.eval("return Vanguard_RaidPreviewTile1.health:GetValue()"), "the hurt player's bar drops to a quarter").toBe(1000);
  clickTile(addon, 1, "LeftButton");
  expect(card(addon)).toMatchObject({ result: "You pressed Left click: Target.", hint: "Your heal is Middle click." });
  addon.wheel(coverId(addon, 1), -1);
  expect(card(addon).result, "the wheel is a press too").toBe("You pressed Wheel down: nothing bound.");
  clickTile(addon, 1, "Button9");
  expect(card(addon).result, "a mouse button no binding takes does nothing").toBe("You pressed Wheel down: nothing bound.");
  clickTile(addon, 2, "MiddleButton");
  expect(card(addon).result, "a press on another player points at the right one").toBe("It's Aldren who needs you.");
  clickTile(addon, 1, "MiddleButton");
  expect(card(addon).result).toMatch(/^Right: Middle click, Flash Heal, \d\.\d s$/);
  expect(addon.eval(`return ${CD}.run.misses`), "the press on another player is not a miss").toBe(2);
  addon.update(0.7);
  expect(card(addon).progress, "the next round comes after a short pause").toMatch(/^Round 2 of 15 · \d\.\d s average$/);
  expect(addon.eval("return #ns.errors")).toBe(0);
});

it("a debuff round shows its word and ring on the tile; a hover key and a wrong cure are judged as the frames would run them", () => {
  const addon = drillPriest();
  addon.eval(`local n = 0 ${CD}.random = function(a, b) if b then return a end n = n + 1 return n == 1 and 2 or 1 end ${CD}.Start()`);
  expect(task(addon), "Magic (Dispel Magic) is the second kind the list answers").toEqual({ tile: 1, kind: "Magic" });
  expect(card(addon).ask).toBe("Aldren has a magic debuff.");
  expect(addon.eval("return Vanguard_RaidPreviewTile1.status:GetText()"), "the debuff's word on the status line").toBe("Magic");
  expect(addon.eval(`return ${CD}.covers[1].ring[1]:IsShown()`), "and its ring round the tile").toBe(true);
  const cover = coverId(addon, 1);
  addon.hover(cover);
  addon.keys({ shift: true });
  addon.key(cover, "Q");
  addon.keys({ shift: false });
  expect(card(addon), "Renew on Shift + Q is a heal, not a cure").toMatchObject({ result: "You pressed Shift + Q: Renew.", hint: "Your cure is Ctrl + Left click." });
  clickTile(addon, 1, "RightButton", { ctrl: true });
  expect(card(addon).result, "Cure Disease doesn't take off magic").toBe("You pressed Ctrl + Right click: Cure Disease.");
  clickTile(addon, 1, "LeftButton", { ctrl: true });
  expect(card(addon).result).toMatch(/^Right: Ctrl \+ Left click, Dispel Magic/);
  addon.update(0.7);
  expect(addon.eval(`return { ${CD}.covers[1].ring[1]:IsShown(), Vanguard_RaidPreviewTile1.status:GetText() }`), "the next round paints the old tile back").toEqual([false, "-1440"]);
  addon.hover(null);
});

it("fifteen right answers end the drill with the average and the slowest bindings; Again starts over and Stop turns its preview off", () => {
  const addon = drillPriest();
  addon.eval(`${CD}.Start()`);
  for (let i = 0; i < 15; i++) {
    addon.update(i === 0 ? 1.5 : 0.4);
    const k = task(addon).tile;
    clickTile(addon, k, "MiddleButton");
    addon.update(0.7);
  }
  const done = card(addon);
  expect(done.progress).toMatch(/^Done: 15 rounds · \d\.\d s average$/);
  expect(done.ask).toBe("Wrong presses: 0");
  expect(done.hint).toMatch(/^Slowest:\nFlash Heal \(Middle click\): \d\.\d s$/);
  expect(addon.eval(`return ${CD}.run.task == nil`), "no round after the end").toBe(true);
  clickTile(addon, 1, "MiddleButton");
  expect(card(addon).ask, "a press after the end does nothing").toBe("Wrong presses: 0");
  expect(addon.eval('return __click("Again")'), "Again").toBe(true);
  expect(card(addon).progress, "starts over").toBe("Round 1 of 15");
  expect(addon.eval('return __click("Stop")')).toBe(true);
  expect(addon.eval(`return { ns.RaidPreview.size, Vanguard_ClickCastDrill:IsShown(), ${CD}.run == nil, ${CD}.covers[1]:IsShown() }`), "Stop ends the drill and the preview it turned on").toEqual([0, false, true, false]);
});

it("a fight or the preview ending stops the drill; a preview already on stays on after Stop and keeps its new size's covers", () => {
  const addon = drillPriest();
  addon.slash("preview 10");
  addon.eval(`${CD}.Start()`);
  expect(addon.eval(`return { #ns.RaidPreview.drawn, ${CD}.covers[10]:IsShown() }`), "a cover on each of the ten tiles").toEqual([10, true]);
  addon.slash("preview party");
  expect(addon.eval(`return { ${CD}.covers[10]:IsShown(), ${CD}.covers[5]:IsShown(), ${CD}.run.task.tile <= 5 }`), "a smaller preview takes the extra covers off, and the round stays on a tile it shows").toEqual([false, true, true]);
  addon.eval(`${CD}.Stop()`);
  expect(addon.eval("return ns.RaidPreview.size"), "the preview you had on stays on").toBe(5);
  addon.eval(`${CD}.Start()`);
  addon.world.combat(true);
  expect(addon.eval(`return { ${CD}.run == nil, Vanguard_ClickCastDrill:IsShown(), ns.RaidPreview.size }`), "a fight ends both").toEqual([true, false, 0]);
  expect(said(addon, "Raid frames preview off: a fight began."), "the preview's own line says why").toBe(true);
  addon.eval(`${CD}.Start()`);
  expect(said(addon, "The drill can't start in a fight. Try again after it."), "and it can't start in one").toBe(true);
  addon.world.combat(false);
});

it("a redraw keeps the round on a player who can take it and names them; one in the pause after a right answer counts no round", () => {
  const addon = drillPriest();
  addon.eval(`${CD}.Start()`);
  addon.eval('ns.GetModule("RaidFrames").settings.sortByRole = true ns.RaidPreview.Refresh()');
  expect(addon.eval("return ns.RaidPreview.drawn[1][1]"), "sorted by role, tile 1 is still the tank").toBe("Aldren");
  addon.eval('ns.RaidPreview.drawn[1][5] = "Dead" ns.RaidPreview.Refresh()');
  expect(task(addon), "the round moves off a player who can't take it, same kind").toEqual({ tile: 2, kind: "heal" });
  expect(card(addon)).toMatchObject({ progress: "Round 1 of 15", ask: "Brielle is hurt." });
  addon.eval('ns.RaidPreview.drawn[1][5] = nil');
  clickTile(addon, 2, "MiddleButton");
  addon.eval("ns.RaidPreview.Refresh()");
  addon.update(0.7);
  expect(card(addon).progress, "a redraw in the pause doesn't use up a round").toMatch(/^Round 2 of 15/);
  addon.slash("preview 25");
  addon.eval(`${CD}.Stop()`);
  expect(addon.eval("return ns.RaidPreview.size"), "a size you picked during the drill stays after Stop").toBe(25);
});

it("on a client that runs no hover keys, a heal only on a hover key gives no round", () => {
  const addon = drillPriest();
  addon.eval(`${CC}.Clear() ${CC}.Add("SHIFT-Q", "spell", "Renew", 139) ${CC}.SnippetsOn = function() return false end ${CD}.Start()`);
  expect(said(addon, "The drill needs a heal or a cure on a click or hover key. Bind one on this page first.")).toBe(true);
});

it("the drill says why it can't start: no heal or cure bound, the game's click bindings, click casting off", () => {
  const addon = drillPriest();
  addon.eval(`${CC}.Clear() ${CC}.Add("BUTTON2", "spell", "Power Word: Fortitude", 1243) ${CD}.Start()`);
  expect(said(addon, "The drill needs a heal or a cure on a click or hover key. Bind one on this page first."), "nothing to drill").toBe(true);
  expect(addon.eval("return ns.RaidPreview.size"), "and no preview comes up").toBe(0);
  addon.eval(`${CC}.Add("BUTTON3", "spell", "Flash Heal", 2061) ${CC}.UsesGame = function() return true end ${CD}.Start()`);
  expect(said(addon, "The drill practises Vanguard's click casts; the game's click bindings are in use.")).toBe(true);
  addon.eval(`${CC}.UsesGame = function() return false end ns.ModuleEnabled = function() return false end ${CD}.Start()`);
  expect(said(addon, "Click casting is off (/vg > Modules), so there is nothing to drill.")).toBe(true);
});

it("the Click casting page's Drill button starts it, and a cure the class table knows by id counts in any client language", () => {
  const addon = drillPriest();
  addon.eval('ns.Options.Show("clickcast")');
  expect(addon.eval('return __click("Drill on the raid preview")')).toBe(true);
  expect(addon.eval(`return ${CD}.run ~= nil and ns.RaidPreview.size`)).toBe(5);
  expect(addon.eval(`local names = { heals = {}, cures = { ["Magie bannen"] = { "Magic" } } }
    return { ${CD}.Fits({ action = "spell", value = "Magie bannen" }, "Magic", names), ${CD}.Fits({ action = "macro", value = "/cast X" }, "Magic", names), ${CD}.Fits(nil, "heal", names) }`))
    .toEqual([true, false, false]);
});

// The Your keys card's key for a key name: its tooltip lines, its mark, and its label colour.
const keyCap = (addon, key) => addon.eval(`
  for _, w in ipairs(__wfgStub.frames) do
    if w.key == "${key}" and w.chord and w:IsVisible() then
      w.__scripts.OnEnter(w)
      local lines = {} for i, l in ipairs(GameTooltip.__lines) do lines[i] = l.text end
      w.__scripts.OnLeave(w)
      local mark, T = w.castMark, ns.Theme
      local r = mark and mark:IsShown() and mark:GetVertexColor()
      local token = r and ((r == T.RGB("good") and "good") or (r == T.RGB("warn") and "warn") or "other") or false
      return { lines = lines, mark = token, color = T.ColorToken(w.label) }
    end
  end`);
// The card's list lines, without the empty ones.
const listLines = (addon) => addon.eval(`
  for _, w in ipairs(__wfgStub.frames) do
    if w.lines and w:IsVisible() then
      local out = {}
      for _, fs in ipairs(w.lines) do if fs:GetText() ~= "" then out[#out + 1] = fs:GetText() end end
      return out
    end
  end`);

it("your keys: a click cast shows on its key with a mark, a key with two jobs is marked as a clash, and the list says both", () => {
  const addon = drillPriest();
  addon.eval(`__wfgWorld.bindings.MULTIACTIONBAR1BUTTON1 = { "SHIFT-Q" } ${CC}.Add("SHIFT-E", "spell", "Renew", 139) ${CC}.Add("shift-BUTTON4", "spell", "Flash Heal", 2061)
    ns.Options.Show("actionbars") ns.Options.ShowTab("Your keys")`);
  addon.eval('ns.KeysView.tab = "shift" ns.Options.Refresh()');
  expect(keyCap(addon, "E"), "a key that only click casts").toMatchObject({ mark: "good", color: "accentText", lines: ["SHIFT-E", "Over the raid frames: Renew (click casting)"] });
  expect(keyCap(addon, "Q"), "Shift + Q is a bar key and a hover key: two jobs").toMatchObject({ mark: "warn",
    lines: ["SHIFT-Q", "Bar 2 button 1", "Over the raid frames: Renew (click casting)", "Two jobs on one key: over the raid frames it casts, anywhere else it does the line above."] });
  expect(keyCap(addon, "BUTTON4").mark, "a mouse click cast on Button 4 is on the mouse row").toBe("good");
  expect(keyCap(addon, "W").mark, "a free key has no mark").toBe(false);
  expect(listLines(addon)).toEqual(expect.arrayContaining(["SHIFT-Q: Bar 2 button 1; over the raid frames: Renew", "SHIFT-E: Over the raid frames: Renew"]));
  addon.eval(`${CC}.UsesGame = function() return true end ns.Options.Refresh()`);
  expect(keyCap(addon, "E").mark, "while the game's click bindings are in use, Vanguard's are not on the picture").toBe(false);
  addon.eval(`${CC}.UsesGame = function() return false end ${CC}.SnippetsOn = function() return false end ns.Options.Refresh()`);
  expect([keyCap(addon, "E").mark, keyCap(addon, "BUTTON4").mark], "a client that runs no hover keys shows only the mouse ones").toEqual([false, "good"]);
});

it("your keys: a Posting run key says it works only at the auction house", () => {
  const addon = loggedIn();
  addon.eval('__wfgWorld.bindings["CLICK Vanguard_AuctionRunPost:LeftButton"] = { "F" } ns.Options.Show("actionbars") ns.Options.ShowTab("Your keys")');
  expect(keyCap(addon, "F").lines).toEqual(["F", "Posting run: Post", "Only at the auction house, while a Posting run is on."]);
});
