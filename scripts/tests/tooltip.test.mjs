// tooltip: Vanguard's real Lua in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).

import { expect, it } from "vitest";
import { CLICK_LUA, UNITS_ENV, calls, expectErrors, isTok, loggedIn, tooltip } from "./helpers.mjs";

// TEST-ONLY tooltip: GameTooltip as a plain frame with the tooltip calls the module uses.
const TOOLTIP_ENV = `
  __hooks, __post, __pre = {}, {}, {}
  hooksecurefunc = function(name, fn) __hooks[name] = fn end
  GameTooltip_SetDefaultAnchor = function() end
  Enum = Enum or {} Enum.TooltipDataType = { Item = 0, Spell = 1, Unit = 2, UnitAura = 7 }
  TooltipDataProcessor = { AddTooltipPostCall = function(kind, fn) __post[kind] = fn end, AddTooltipPreCall = function(kind, fn) __pre[kind] = fn end }
  local tt = CreateFrame("Frame", "GameTooltip", UIParent)
  tt.NineSlice = CreateFrame("Frame", nil, tt)
  tt:CreateFontString("GameTooltipTextLeft1", "ARTWORK")
  tt.__lines = {}
  tt.GetUnit = function(self) return "TEST-ONLY", self.__unit end
  tt.AddLine = function(self, text, r, g, b) self.__lines[#self.__lines + 1] = { text = text, r = r } end
  tt.SetOwner = function(self, owner, anchor) self.__owner, self.__anchor = owner, anchor end
  GameTooltipStatusBar = CreateFrame("StatusBar", "GameTooltipStatusBar", tt)
  __units.targettarget = __units.player
  -- As the client's TooltipDataHandler fills a unit tooltip: the pre-calls (true stops it), the post-calls, then Show.
  function __showUnit(unit) tt.__unit, tt.__lines = unit, {} if __pre[2] and __pre[2](tt) then return end __post[2](tt) tt:Show() end
`;

// The unit health bar's anchors: [point, relative point, x, y] in screen pixels, for its two points.
// The game hangs it 2 units in from each side and 1 below (Interface/AddOns/Blizzard_GameTooltip/Mainline/GameTooltip.xml, StatusBar).
const barAnchors = (addon) => addon.eval(`local px, out = ns.Theme.Pixel(GameTooltipStatusBar), {}
  for i = 1, GameTooltipStatusBar:GetNumPoints() do local p, rel, relPoint, x, y = GameTooltipStatusBar:GetPoint(i)
    out[#out + 1] = { p, rel == GameTooltip and relPoint or "?", math.floor(x / px * 100 + 0.5) / 100, math.floor(y / px * 100 + 0.5) / 100 } end
  table.sort(out, function(a, b) return a[1] < b[1] end)
  return out`);

it("H66-h-4 the tooltip's health bar hangs flush under it, as wide as the tooltip, its top a pixel over the tooltip's bottom edge", () => {
  const addon = loggedIn(UNITS_ENV + TOOLTIP_ENV);
  expect(barAnchors(addon), "rounded (the default): kept clear of the tooltip's bottom arcs, a card's (6 units: the 8 px arc at the harness scale), one pixel up").toEqual([["TOPLEFT", "BOTTOMLEFT", 8, 1], ["TOPRIGHT", "BOTTOMRIGHT", -8, 1]]);
  addon.eval('ns.Theme.Settings().corners = "square" ns.Theme.Refresh()');
  expect(barAnchors(addon), "square: flush, no side inset").toEqual([["TOPLEFT", "BOTTOMLEFT", 0, 1], ["TOPRIGHT", "BOTTOMRIGHT", 0, 1]]);
  addon.eval("UIParent:SetScale(0.6)");
  addon.fire("UI_SCALE_CHANGED");
  addon.advance(0.1);
  expect(barAnchors(addon)[0][3], "still one pixel up after a UI scale change").toBe(1);
  expect(addon.eval(`local n = 0 for _, r in ipairs({ GameTooltipStatusBar:GetRegions() }) do if r.__layer == "BORDER" and r:IsShown() then n = n + 1 end end return n`), "the bar has its own border, an inset panel's").toBeGreaterThan(0);
});

it("tooltips", () => {
  const addon = loggedIn(UNITS_ENV + TOOLTIP_ENV);
  let t = tooltip(addon);
  expect(t.nine === 0 && addon.eval("return ns.FrameState('vgSkinned')[GameTooltip]") === true, "the default art is hidden under a flat panel").toBeTruthy();
  expect(addon.eval("return GameTooltipStatusBar.__barTexture ~= nil"), "the health bar gets a flat texture").toBeTruthy();
  addon.eval("__showUnit('target')");
  t = tooltip(addon);
  expect(isTok(addon, t.name, "hostile"), "the name line takes the unit's reaction color").toBeTruthy();
  // The tooltip border's color (one of its edge textures).
  const edge = () => addon.eval('for _, w in ipairs(__wfgStub.frames) do if w.__parent == GameTooltip and w.__layer == "BORDER" then return w.__vertexColor end end');
  expect(isTok(addon, edge(), "hostile"), "and so does the border").toBeTruthy();
  addon.eval("GameTooltip:Hide()");
  expect(!isTok(addon, edge(), "hostile"), "which goes back to the theme's when it hides").toBeTruthy();
  expect(t.count === 1 && t.lines[0].text === "Target: <name>" && t.lines[0].r === 0.25, "a Target line in the target's class color").toBeTruthy();
  addon.eval("__showUnit('target')");
  addon.eval("__showUnit(nil)");
  expect(tooltip(addon).count === 0, "tooltips without a unit are left alone").toBeTruthy();
  addon.eval("__showUnit({ __secret = true })");
  expect(tooltip(addon).count === 0, "a hidden unit is left alone").toBeTruthy();
  addon.eval("__hooks.GameTooltip_SetDefaultAnchor(GameTooltip, UIParent)");
  t = tooltip(addon);
  expect(t.anchor === "ANCHOR_NONE" && t.point === true, "the default tooltip goes to the movable corner").toBeTruthy();
  addon.eval('VanguardDB.profiles.Default.Tooltips.anchor = "cursor"; __hooks.GameTooltip_SetDefaultAnchor(GameTooltip, UIParent)');
  expect(tooltip(addon).anchor === "ANCHOR_CURSOR", "or follows the cursor").toBeTruthy();
  addon.eval("VanguardDB.profiles.Default.Tooltips.hideInCombat = true; __wfgStub.inCombat = true; __showUnit('target')");
  expect(tooltip(addon).shown === false, "unit tooltips can hide in combat, though the client shows a tooltip after its post-calls").toBeTruthy();
  addon.eval("__wfgStub.inCombat = false __showUnit('target')");
  expect(tooltip(addon).shown, "out of the fight they show").toBe(true);
  addon.eval("__wfgStub.inCombat = true GameTooltip:Show() __post[2](GameTooltip)");
  expect(tooltip(addon).shown, "a client that only calls after the fill (the old script) has it hidden there").toBe(false);
  expect(addon.eval("local out = {} for _, m in ipairs(ns.MoverList()) do out[m.key] = true end return out.tooltip") === true, "the tooltip corner is movable").toBeTruthy();
});

it("tooltips: every unit refresh hands the theme the same border table, refilled with that unit's color", () => {
  const addon = loggedIn(UNITS_ENV + TOOLTIP_ENV);
  // Every border the tooltip was given while it was shown (the table itself, and its red at that moment).
  addon.eval(`__borders = {}
    local set = ns.Theme.SetBorder
    ns.Theme.SetBorder = function(frame, rgb) if rgb then __borders[#__borders + 1] = { rgb = rgb, r = rgb[1] } end return set(frame, rgb) end`);
  addon.eval("__showUnit('target') __showUnit('party1') __showUnit('target')");
  expect(addon.eval("return { #__borders, __borders[1].rgb == __borders[2].rgb, __borders[2].rgb == __borders[3].rgb }"), "three refreshes, one table").toEqual([3, true, true]);
  expect(addon.eval("return { __borders[1].r == __borders[3].r, __borders[1].r ~= __borders[2].r }"), "holding the hostile color, the rogue's, then the hostile one again").toEqual([true, true]);
  const edge = addon.eval('for _, w in ipairs(__wfgStub.frames) do if w.__parent == GameTooltip and w.__layer == "BORDER" then return w.__vertexColor end end');
  expect(isTok(addon, edge, "hostile"), "and the border drawn is the last unit's").toBe(true);
});

it("tooltips: the default anchor is left to the client when the owner is forbidden or the tooltip's anchoring is restricted", () => {
  const addon = loggedIn(UNITS_ENV + TOOLTIP_ENV);
  // The client's own SetDefaultAnchor just owned the tooltip to `owner` (ANCHOR_NONE); then Vanguard's hook runs.
  // Returns whether that owner is kept, the anchor, and whether the tooltip sits on Vanguard's corner.
  const hooked = (owner) => addon.eval(`local owner = ${owner}
    GameTooltip:ClearAllPoints() GameTooltip.__owner, GameTooltip.__anchor = owner, "ANCHOR_NONE"
    __hooks.GameTooltip_SetDefaultAnchor(GameTooltip, owner)
    return { GameTooltip.__owner == owner, GameTooltip.__anchor, select(2, GameTooltip:GetPoint(1)) == Vanguard_TooltipAnchor }`);
  addon.eval('__plateBuff = CreateFrame("Frame", "TEST_ONLY_PlateBuff", UIParent) __plateBuff.IsForbidden = function() return true end');
  expect(hooked("__plateBuff"), "a buff icon on a friendly plate in an instance (forbidden): the client's owner stays, no corner").toEqual([true, "ANCHOR_NONE", false]);
  addon.eval("GameTooltip.IsAnchoringRestricted = function() return true end");
  expect(hooked("UIParent"), "anchoring the client restricts: left alone too").toEqual([true, "ANCHOR_NONE", false]);
  addon.eval('VanguardDB.profiles.Default.Tooltips.anchor = "cursor"');
  expect(hooked("__plateBuff"), "and the cursor anchor is skipped the same way").toEqual([true, "ANCHOR_NONE", false]);
  addon.eval('GameTooltip.IsAnchoringRestricted = nil VanguardDB.profiles.Default.Tooltips.anchor = "corner"');
  expect(hooked("UIParent"), "an ordinary owner: the corner, as before").toEqual([true, "ANCHOR_NONE", true]);
  expect(addon.eval("return #ns.errors"), "no error caught").toBe(0);
});

// TEST-ONLY: the 12.1 client's tooltip data API on the world's GameTooltip (TooltipDataHandler.lua): __showUnit(unit, texts)
// fills it as the client does (the pre-calls, whose true stops the fill; the client's own lines, readable as its font
// strings are; the post-calls with the tooltip and its data; then Show) and returns the lines Vanguard added.
const WORLD_TIP_ENV = `
  __post, __pre = {}, {}
  TooltipDataProcessor = { AddTooltipPostCall = function(kind, fn) __post[kind] = fn end, AddTooltipPreCall = function(kind, fn) __pre[kind] = fn end }
  local tt = GameTooltip
  tt.GetUnit = function(self) return "TEST-ONLY", self.__unit end
  local function clientLines(texts)
    tt.__lines = {}
    for i = 1, 8 do
      _G["GameTooltipTextLeft" .. i] = texts[i] and { GetText = function() return texts[i] end, SetTextColor = function() end } or nil
      tt.__lines[i] = texts[i] and { text = texts[i] } or nil
    end
  end
  function __showUnit(unit, texts)
    tt.__unit = unit
    clientLines(texts or { (UnitName(unit)) })
    local client, added = #tt.__lines, {}
    if __pre[2] and __pre[2](tt, { type = 2 }) then return "" end
    __post[2](tt, { type = 2 })
    tt:Show()
    for i = client + 1, #tt.__lines do added[#added + 1] = tt.__lines[i].text end
    return table.concat(added, " | ")
  end
`;

// A player under the mouse: a warrior of another realm, an officer of a guild, the group's tank.
const ALDRIC = { name: "Aldric", isPlayer: true, class: "WARRIOR", realm: "Emberfall", guild: "Night Watch", guildRank: "Officer", guildRankIndex: 1, role: "TANK" };

it("a player's tooltip adds the guild and rank, the realm and the group role, before the Target line", () => {
  const addon = loggedIn(WORLD_TIP_ENV);
  addon.world.setUnit("mouseover", ALDRIC);
  addon.world.setUnit("mouseovertarget", { name: "TEST-ONLY Boar", reaction: 2 });
  expect(addon.eval("return __showUnit('mouseover')"), "the three facts, then who the player targets").toBe("Guild: Night Watch (Officer) | Realm: Emberfall | Role: Tank | Target: TEST-ONLY Boar");
  const colors = addon.eval("local out = {} for i = 2, 4 do local l = GameTooltip.__lines[i] out[#out + 1] = { l.r, l.g, l.b } end return out");
  expect(colors.every((c) => isTok(addon, c, "text2")), "each in the quiet text color").toBe(true);
  addon.world.setUnit("mouseover", { role: "HEALER" });
  expect(addon.eval("return __showUnit('mouseover')"), "a healer").toMatch(/ \| Role: Healer \| /);
  addon.world.setUnit("mouseover", { role: "DAMAGER" });
  expect(addon.eval("return __showUnit('mouseover')"), "a damage dealer").toMatch(/ \| Role: DPS \| /);
  expect(addon.eval("return #ns.errors"), "no error caught").toBe(0);
});

it("a player's tooltip: no line is repeated where the client's own tooltip already carries the guild or the realm", () => {
  const addon = loggedIn(WORLD_TIP_ENV);
  addon.world.setUnit("mouseover", ALDRIC);
  expect(addon.eval("return __showUnit('mouseover', { 'Aldric-Emberfall', 'Night Watch', 'Level 60 Human Warrior' })"), "the client names both: only the rank and the role are new").toBe("Guild rank: Officer | Role: Tank");
  addon.world.setUnit("mouseover", { guildRank: "" });
  expect(addon.eval("return __showUnit('mouseover', { 'Aldric', 'Night Watch' })"), "a guild the client names, with no rank to add: no guild line").toBe("Realm: Emberfall | Role: Tank");
  expect(addon.eval("return __showUnit('mouseover')"), "a guild the client leaves out, with no rank: the guild alone").toBe("Guild: Night Watch | Realm: Emberfall | Role: Tank");
  expect(addon.eval("return __showUnit('mouseover', { 'Aldric', __wfgWorld.secret('Night Watch') })"), "a hidden line of the client's never counts as naming it").toMatch(/^Guild: Night Watch \| /);
});

it("a player's tooltip: nothing is added for a player with no guild, realm or role, for a creature, or from hidden values", () => {
  const addon = loggedIn(WORLD_TIP_ENV);
  addon.world.setUnit("mouseover", { name: "Brenna", isPlayer: true, class: "PRIEST", role: "NONE" });
  expect(addon.eval("return __showUnit('mouseover')"), "a guildless player of your realm outside a group").toBe("");
  addon.world.setUnit("mouseover", { realm: "" });
  expect(addon.eval("return __showUnit('mouseover')"), "an empty realm is your own").toBe("");
  addon.world.setUnit("target", { ...ALDRIC, name: "TEST-ONLY Guard", isPlayer: false });
  expect(addon.eval("return __showUnit('target')"), "a creature, whatever the client would answer for it").toBe("");
  addon.world.setUnit("mouseover", { ...ALDRIC, guildRank: null });
  addon.eval(`local u, secret = __wfgWorld.units.mouseover, __wfgWorld.secret
    u.guild, u.guildRank, u.realm, u.role = secret("Night Watch"), secret("Officer"), secret("Emberfall"), secret("TANK")`);
  expect(addon.eval("return __showUnit('mouseover')"), "a hidden guild, realm and role: no lines").toBe("");
  addon.eval("__wfgWorld.units.mouseover.guild = 'Night Watch'");
  expect(addon.eval("return __showUnit('mouseover')"), "a plain guild with a hidden rank: the guild alone").toBe("Guild: Night Watch");
  addon.eval("__wfgWorld.units.mouseover.isPlayer = __wfgWorld.secret(true)");
  expect(addon.eval("return __showUnit('mouseover')"), "a unit the client won't say is a player gets none").toBe("");
  addon.eval("__wfgWorld.units.mouseover.isPlayer = true GetGuildInfo, UnitGroupRolesAssigned = nil, nil");
  expect(addon.eval("return __showUnit('mouseover')"), "a client without the guild and role calls: no lines, no error").toBe("");
  expect(addon.eval("return #ns.errors"), "no error caught").toBe(0);
});

it("a player's tooltip: the Guild and rank, Realm and Group role switches on the Game windows page apply at once", () => {
  const addon = loggedIn(CLICK_LUA + WORLD_TIP_ENV);
  addon.world.setUnit("mouseover", ALDRIC);
  addon.eval('ns.Options.Show("windows")');
  expect(addon.eval('return { __click("Guild and rank"), __showUnit("mouseover") }'), "the guild switch off").toEqual([true, "Realm: Emberfall | Role: Tank"]);
  expect(addon.eval('return { __click("Realm, for players of another realm"), __showUnit("mouseover") }'), "the realm switch off").toEqual([true, "Role: Tank"]);
  expect(addon.eval('return { __click("Group role"), __showUnit("mouseover") }'), "the role switch off").toEqual([true, ""]);
  expect(addon.eval('return { __click("Guild and rank"), __showUnit("mouseover") }'), "and on again, with no reload asked for").toEqual([true, "Guild: Night Watch (Officer)"]);
  expect(addon.eval("return { Vanguard_Options.reload:IsShown(), #ns.errors }"), "no reload button, no error").toEqual([false, 0]);
});

it("your own tooltip adds your equipped item level, rounded down; another player's has none", () => {
  const addon = loggedIn(CLICK_LUA + WORLD_TIP_ENV);
  addon.eval("__wfgWorld.units.player.itemLevel, __wfgWorld.units.player.itemLevelEquipped = 64, 62.8");
  expect(addon.eval("return __showUnit('player')"), "after your role, the level the character pane shows").toBe("Role: DPS | Item level 62");
  addon.world.setUnit("mouseover", ALDRIC);
  expect(addon.eval("return __showUnit('mouseover')"), "another player: no item level (it would take an inspect request)").not.toMatch(/Item level/);
  addon.eval('ns.Options.Show("windows")');
  expect(addon.eval('return { __click("Your own item level"), __showUnit("player") }'), "its switch takes the line off at once").toEqual([true, "Role: DPS"]);
  expect(addon.eval('return { __click("Your own item level"), __showUnit("player"), Vanguard_Options.reload:IsShown() }'), "and puts it back, with no reload asked for").toEqual([true, "Role: DPS | Item level 62", false]);
  addon.eval("__wfgWorld.units.player.itemLevelEquipped = __wfgWorld.secret(62)");
  expect(addon.eval("return __showUnit('player')"), "a hidden level: no line").toBe("Role: DPS");
  addon.eval("__wfgWorld.units.player.itemLevel, __wfgWorld.units.player.itemLevelEquipped = nil, nil");
  expect(addon.eval("return __showUnit('player')"), "no level yet (0): no line").toBe("Role: DPS");
  addon.eval("__wfgWorld.units.player.itemLevelEquipped = 62 local same = UnitIsUnit UnitIsUnit = function() return __wfgWorld.secret(true) end __hidden = __showUnit('player') UnitIsUnit = same");
  expect(addon.eval("return __hidden"), "a unit the client won't say is you gets none").toBe("Role: DPS");
  addon.eval("GetAverageItemLevel = nil");
  expect(addon.eval("return { __showUnit('player'), #ns.errors }"), "a client without the call: no line, no error").toEqual(["Role: DPS", 0]);
});

// Where the tooltip ends up when the client gives it the default anchor on `owner` (Lua): "cursor", "corner"
// (Vanguard's movable frame) or "client" (the owner and spot the client set, untouched).
const spot = (addon, owner) => addon.eval(`local owner = ${owner}
  GameTooltip:ClearAllPoints()
  GameTooltip_SetDefaultAnchor(GameTooltip, owner)
  if GameTooltip.__owner ~= owner then return "wrong owner" end
  if GameTooltip.__anchor == "ANCHOR_CURSOR" then return "cursor" end
  return select(2, GameTooltip:GetPoint(1)) == Vanguard_TooltipAnchor and "corner" or "client"`);
// Picks the n-th choice of a dropdown row on the shown options page, as a click on the row and on the menu line does.
const pick = (addon, label, n) => addon.eval(`for _, w in ipairs(__wfgStub.frames) do
    if w.dropdown and w.label:GetText() == "${label}" then
      w.dropdown:GetScript("OnClick")(w.dropdown)
      Vanguard_Menu.items[${n}]:GetScript("OnClick")(Vanguard_Menu.items[${n}])
      return w.dropdown.text:GetText()
    end
  end`);
// TEST-ONLY owners: a unit frame (its unit field), a frame whose unit the client hides, and a bar button.
const OWNERS_ENV = `
  __unitFrame = CreateFrame("Button", "TEST_ONLY_UnitFrame", UIParent) __unitFrame.unit = "target"
  __hiddenUnit = CreateFrame("Button", "TEST_ONLY_HiddenUnit", UIParent) __hiddenUnit.unit = __wfgWorld.secret("target")
  __barButton = CreateFrame("Button", "TEST_ONLY_BarButton", UIParent)
`;
// The spots of the four kinds of hover: a unit in the world, a unit frame, a bar button, and a world object.
const spots = (addon) => {
  addon.world.setUnit("mouseover", { name: "TEST-ONLY Boar", reaction: 2 });
  const unit = spot(addon, "UIParent");
  addon.world.removeUnit("mouseover");
  return [unit, spot(addon, "__unitFrame"), spot(addon, "__barButton"), spot(addon, "UIParent")];
};

it("each kind of tooltip has its own position: units in the world, units on frames, and everything else", () => {
  const addon = loggedIn(OWNERS_ENV);
  expect(spots(addon), "all in the movable corner at first").toEqual(["corner", "corner", "corner", "corner"]);
  addon.eval('ns.Options.Show("windows")');
  expect(pick(addon, "Unit tooltips in the world", 2), "the world units' dropdown, on the Game windows page").toBe("At the cursor");
  expect(spots(addon), "only the unit under the mouse in the world follows the cursor").toEqual(["cursor", "corner", "corner", "corner"]);
  expect(pick(addon, "Unit tooltips on frames", 3)).toBe("Client default");
  expect(spots(addon), "a unit frame's tooltip stays where the client put it").toEqual(["cursor", "client", "corner", "corner"]);
  expect(pick(addon, "Tooltip position", 2)).toBe("At the cursor");
  expect(spots(addon), "the rest (a bar button, a world object) follow the cursor; the unit kinds keep theirs").toEqual(["cursor", "client", "cursor", "cursor"]);
  expect(addon.eval("local s = VanguardDB.profiles.Default.Tooltips return { s.unitAnchor, s.frameAnchor, s.anchor }"), "three settings").toEqual(["cursor", "default", "cursor"]);
  expect(addon.eval("return { Vanguard_Options.reload:IsShown(), #ns.errors }"), "no reload asked for, no error").toEqual([false, 0]);
});

it("tooltip positions: a frame counts as a unit's by its unit field or the unit under the mouse, never by a hidden unit", () => {
  const addon = loggedIn(OWNERS_ENV, { savedVariables: 'VanguardDB.profiles = { Default = { Tooltips = { anchor = "default", unitAnchor = "cursor", frameAnchor = "corner" } } }' });
  expect(spot(addon, "__hiddenUnit"), "a frame whose unit the client hides: not a unit frame").toBe("client");
  addon.world.setUnit("mouseover", { name: "TEST-ONLY Friend", isPlayer: true });
  expect([spot(addon, "__hiddenUnit"), spot(addon, "__barButton")], "with a unit under the mouse, any frame's tooltip is a frame unit's").toEqual(["corner", "corner"]);
  addon.eval("local exists = UnitExists UnitExists = function(unit) if unit == 'mouseover' then return __wfgWorld.secret(true) end return exists(unit) end");
  expect([spot(addon, "UIParent"), spot(addon, "__unitFrame")], "the client won't say what is under the mouse: the world tooltip is not a unit's, the unit frame's still is").toEqual(["client", "corner"]);
  expect(addon.eval("return #ns.errors"), "no error caught").toBe(0);
});

it("tooltip positions: a profile with the one earlier position keeps it for all three kinds", () => {
  const addon = loggedIn(OWNERS_ENV, { savedVariables: 'VanguardDB.profiles = { Default = { Tooltips = { anchor = "cursor" } } }' });
  expect(addon.eval("local s = VanguardDB.profiles.Default.Tooltips return { s.unitAnchor, s.frameAnchor, s.anchor }"), "the saved position, copied to the two new settings").toEqual(["cursor", "cursor", "cursor"]);
  expect(spots(addon), "so every tooltip still follows the cursor").toEqual(["cursor", "cursor", "cursor", "cursor"]);
  const later = loggedIn(OWNERS_ENV, { savedVariables: 'VanguardDB.profiles = { Default = { Tooltips = { anchor = "cursor", unitAnchor = "default", frameAnchor = "corner" } } }' });
  expect(later.eval("local s = VanguardDB.profiles.Default.Tooltips return { s.unitAnchor, s.frameAnchor, s.anchor }"), "positions chosen since are left as they are").toEqual(["default", "corner", "cursor"]);
});

// TEST-ONLY items for the sell price: 90001 sells for 25c, 90002 has no value, 90003 isn't cached yet.
const ITEM_TIP_ENV = `
  __prices = { ["item:90001"] = 25, ["item:90002"] = 0 }
  C_Item = { GetItemInfo = function(link) local p = __prices[link] if p then return "TEST-ONLY Item", link, 1, 1, 1, "", "", 20, "", "", p end end }
  local tt = GameTooltip
  tt.GetItem = function(self) return "TEST-ONLY Item", self.__link end
  tt.GetOwner = function(self) return self.__owner end
  tt.AddDoubleLine = function(self, left, right, lr, lg, lb, rr, rg, rb) self.__lines[#self.__lines + 1] = { text = left .. " " .. right, left = { lr, lg, lb }, right = { rr, rg, rb } } end
  function __showItem(link, count, money)
    tt.__link, tt.__owner, tt.shownMoneyFrames, tt.__lines = link, { count = count }, money, {}
    if __post[0] then __post[0](tt) else tt.__scripts.OnTooltipSetItem(tt) end
    return tt.__lines
  end
`;

// An older client's GameTooltip, with the OnTooltipSetItem and OnTooltipSetUnit scripts the 12.1 client dropped: its XML makes it a
// GameTooltip widget, which the stub makes as a Frame, so the script goes on the Frame list for this client only.
const OLD_TOOLTIP_SCRIPT = "local s = __wfgWidgetApi.scripts.Frame s.OnTooltipSetItem, s.OnTooltipSetUnit = true, true GameTooltip.HasScript = function() return true end ";

it("item tooltips show what the stack sells for, unless the client already does", () => {
  const addon = loggedIn(UNITS_ENV + TOOLTIP_ENV + ITEM_TIP_ENV);
  const line = addon.eval('return __showItem("item:90001", 20)[1]');
  expect(line.text === "Sells for 5s 0c" && isTok(addon, line.left, "text2") && isTok(addon, line.right, "gold"), "a stack of 20 at 25c each, the price in gold").toBe(true);
  expect(addon.eval('return __showItem("item:90001", nil)[1].text'), "a single item").toBe("Sells for 0s 25c");
  expect(addon.eval('return { #__showItem("item:90002", 1), #__showItem("item:90003", 1), #__showItem({ __secret = true }, 1), #__showItem("item:90001", 1, 1) }'), "no value, not cached yet, hidden, or the client's own price: no line").toEqual([0, 0, 0, 0]);
  addon.eval(`SELL_PRICE = "Sell Price"
    GameTooltip.GetName = function() return "GameTooltip" end
    GameTooltip.NumLines = function() return 3 end
    local texts = { "TEST-ONLY Item", { __secret = true }, "Sell Price: 6s 1c" }
    for i = 1, 3 do _G["GameTooltipTextLeft" .. i] = { GetText = function() return texts[i] end } end`);
  expect(addon.eval('return #__showItem("item:90001", 1)'), "the game's Sell Price line came through tooltip data (no money frame): no second price").toBe(0);
  addon.eval('GameTooltipTextLeft3 = { GetText = function() return "TEST-ONLY other" end }');
  expect(addon.eval('return #__showItem("item:90001", 1)'), "no price line from the game: ours shows").toBe(1);
  addon.eval("VanguardDB.profiles.Default.Tooltips.sellPrice = false");
  expect(addon.eval('return #__showItem("item:90001", 1)'), "the switch turns it off").toBe(0);
  const old = loggedIn(UNITS_ENV + TOOLTIP_ENV.replace("TooltipDataProcessor =", "__noProcessor =") + OLD_TOOLTIP_SCRIPT + ITEM_TIP_ENV);
  expect(old.eval('return __showItem("item:90001", 2)[1].text'), "a client without the tooltip data API: the old script").toBe("Sells for 0s 50c");
});

it("a tooltip post-call that fails is reported and does not reach the game's tooltip code", () => {
  const addon = loggedIn(UNITS_ENV + TOOLTIP_ENV + ITEM_TIP_ENV);
  addon.eval("GameTooltip.GetItem = function() error('TEST-ONLY item', 0) end");
  expect(() => addon.eval("__post[0](GameTooltip)"), "the post-call returns normally").not.toThrow();
  expect(() => addon.eval("GameTooltip.GetUnit = function() error('TEST-ONLY unit', 0) end __post[2](GameTooltip)"), "so does the unit one").not.toThrow();
  expectErrors("tooltip Item: TEST-ONLY item", "tooltip Unit: TEST-ONLY unit");
});

it("item tooltips: other modules' lines come after the tooltip's own, and one that fails doesn't stop the rest", () => {
  expectErrors(/^tooltip lines: eval:\d+: TEST-ONLY broken line$/);
  const addon = loggedIn(UNITS_ENV + TOOLTIP_ENV + ITEM_TIP_ENV);
  addon.eval(`local TT = ns.GetModule("Tooltips")
    TT.AddItemLines(function(tt, link) tt:AddLine("TEST-ONLY first " .. link) end)
    TT.AddItemLines(function() error("TEST-ONLY broken line") end)
    TT.AddItemLines(function(tt) tt:AddLine("TEST-ONLY last") end)`);
  const lines = addon.eval('local out = {} for i, l in ipairs(__showItem("item:90001", 2)) do out[i] = l.text end return out');
  expect(lines, "the sell price, then each added line with the item's link, past the one that failed").toEqual(["Sells for 0s 50c", "TEST-ONLY first item:90001", "TEST-ONLY last"]);
  expect(addon.eval("return ns.errors[#ns.errors].text"), "the failure is caught for /vg errors").toMatch(/TEST-ONLY broken line/);
  expect(addon.eval("return #__showItem({ __secret = true }, 1)"), "a hidden link: no lines at all").toBe(0);
});

// TEST-ONLY: counts how many times the item tooltip hook is registered (a second one would double every line).
const COUNT_HOOKS_ENV = `__itemHooks = 0
  local add = TooltipDataProcessor.AddTooltipPostCall
  TooltipDataProcessor.AddTooltipPostCall = function(kind, fn) if kind == 0 then __itemHooks = __itemHooks + 1 end return add(kind, fn) end`;

it("item tooltips: other modules' lines still run with the Tooltips module off, which adds none of its own", () => {
  const off = loggedIn(UNITS_ENV + TOOLTIP_ENV + ITEM_TIP_ENV + COUNT_HOOKS_ENV, { savedVariables: "VanguardDB.profiles = { Default = { modules = { Tooltips = false } } }" });
  expect(off.eval("return { ns.ModuleEnabled('Tooltips'), __itemHooks, #ns.GetModule('Tooltips').itemLines > 0, __post[2] == nil }"), "the modules that add lines (prices, upgrades, vendor memory...) hooked item tooltips at login; the unit tooltip is not").toEqual([false, 1, true, true]);
  off.eval(`local TT = ns.GetModule("Tooltips")
    TT.AddItemLines(function(tt, link) tt:AddLine("TEST-ONLY from " .. link) end)
    TT.AddItemLines(function(tt) tt:AddLine("TEST-ONLY second") end)`);
  const lines = off.eval('local out = {} for i, l in ipairs(__showItem("item:90001", 2)) do out[i] = l.text end return out');
  expect(lines.slice(-2), "each module's line shows, and no sell price, count or ID of the module's own").toEqual(["TEST-ONLY from item:90001", "TEST-ONLY second"]);
  expect(lines.some((t) => /^(Sells for|You have|Item ID)/.test(t)), "the module's own lines stay off").toBe(false);
  expect(off.eval("return { __itemHooks, #ns.errors }"), "still one hook for all the lines, and no error").toEqual([1, 0]);
});

it("item tooltips: with the Tooltips module on, the item hook is made once however many lines are added", () => {
  const on = loggedIn(UNITS_ENV + TOOLTIP_ENV + ITEM_TIP_ENV + COUNT_HOOKS_ENV);
  on.eval('local TT = ns.GetModule("Tooltips") TT.AddItemLines(function() end) TT.AddItemLines(function() end)');
  expect(on.eval("return __itemHooks"), "Enable and the added lines share one hook").toBe(1);
  expect(on.eval('return __showItem("item:90001", 2)[1].text'), "and the module's own price still shows").toBe("Sells for 0s 50c");
});

it("item tooltips: a tooltip the client keeps from addons gets no lines", () => {
  const addon = loggedIn(UNITS_ENV + TOOLTIP_ENV + ITEM_TIP_ENV);
  addon.eval("GameTooltip.IsForbidden = function() return true end");
  expect(addon.eval('return #__showItem("item:90001", 20)'), "forbidden: not even the sell price").toBe(0);
  addon.eval("GameTooltip.IsForbidden = nil");
  expect(addon.eval('return { #__showItem("item:90001", 20), #ns.errors }'), "a plain one: the line, and no error either way").toEqual([1, 0]);
});

it("item tooltips: how many you have, and the item ID when asked", () => {
  const addon = loggedIn(UNITS_ENV + TOOLTIP_ENV + ITEM_TIP_ENV + "C_Item.GetItemCount = function(link, bank) if link == 'item:90002' then return 3, 3 end return bank and 12 or 7 end");
  expect(addon.eval('local l = __showItem("item:90002", 1) return l[1].text'), "all in your bags").toBe("You have 3");
  expect(addon.eval('local l = __showItem("item:90001", 1) return { l[2].text, #l }'), "some in the bank; no ID line by default").toEqual(["You have 12 (5 in the bank)", 2]);
  addon.eval("VanguardDB.profiles.Default.Tooltips.ids = true VanguardDB.profiles.Default.Tooltips.itemCount = false");
  expect(addon.eval('local l = __showItem("item:90002", 1) return l[#l].text'), "the ID line, when switched on").toBe("Item ID 90002");
  addon.eval("C_Item.GetItemCount = function() return 0, 0 end VanguardDB.profiles.Default.Tooltips.itemCount = true VanguardDB.profiles.Default.Tooltips.ids = false");
  expect(addon.eval('return #__showItem("item:90002", 1)'), "none of it: no count line").toBe(0);
});

// The lines a spell (kind 1) or aura (kind 7) tooltip ends up with, filled as the client does: its own name line,
// then the post-call with the tooltip and the tooltip data (`data` is Lua for that table).
const spellTip = (addon, kind, data) => addon.eval(`local tt = GameTooltip
  tt.__lines = { { text = "TEST-ONLY spell" } }
  __post[${kind}](tt, ${data})
  local out = {} for i, l in ipairs(tt.__lines) do out[i] = l.text end
  return table.concat(out, " | ")`);

it("spell and aura tooltips show the spell ID with the IDs switch on, which is off by default and applies at once", () => {
  const addon = loggedIn(CLICK_LUA + UNITS_ENV + TOOLTIP_ENV + ITEM_TIP_ENV);
  expect([spellTip(addon, 1, "{ type = 1, id = 133 }"), spellTip(addon, 7, "{ type = 7, id = 1459 }")], "off by default: the client's lines only").toEqual(["TEST-ONLY spell", "TEST-ONLY spell"]);
  expect(addon.eval('ns.Options.Show("windows") return __click("IDs on item, spell and aura tooltips")'), "the one switch, on the Game windows page").toBe(true);
  expect(spellTip(addon, 1, "{ type = 1, id = 133 }"), "a spell's ID").toBe("TEST-ONLY spell | Spell ID 133");
  expect(spellTip(addon, 7, "{ type = 7, id = 1459 }"), "an aura's (its spell's)").toBe("TEST-ONLY spell | Spell ID 1459");
  expect(addon.eval("return GameTooltip.__lines[2].r == (ns.Theme.RGB('text2'))"), "in the quiet text color").toBe(true);
  expect(addon.eval('local l = __showItem("item:90001", 1) return l[#l].text'), "and an item's, from the same switch").toBe("Item ID 90001");
  expect(addon.eval("return Vanguard_Options.reload:IsShown()"), "no reload asked for").toBe(false);
  expect([spellTip(addon, 1, "{ type = 1, id = { __secret = true } }"), spellTip(addon, 1, "{ __secret = true }"), spellTip(addon, 1, "nil"), spellTip(addon, 1, "{ type = 1 }")],
    "a hidden ID, hidden data, no data or no ID: no line").toEqual(["TEST-ONLY spell", "TEST-ONLY spell", "TEST-ONLY spell", "TEST-ONLY spell"]);
  addon.eval("GameTooltip.IsForbidden = function() return true end");
  expect(spellTip(addon, 1, "{ type = 1, id = 133 }"), "a tooltip the client keeps from addons is left alone").toBe("TEST-ONLY spell");
  addon.eval("GameTooltip.IsForbidden = nil __click('IDs on item, spell and aura tooltips')");
  expect([spellTip(addon, 1, "{ type = 1, id = 133 }"), addon.eval("return #ns.errors")], "switched off again: no line, and no error on the way").toEqual(["TEST-ONLY spell", 0]);
});

it("a profile saved with the old Item IDs switch keeps it as the one IDs switch; clients without the tooltip data API get no spell hook", () => {
  const saved = loggedIn(UNITS_ENV + TOOLTIP_ENV + ITEM_TIP_ENV, { savedVariables: "VanguardDB.profiles = { Default = { Tooltips = { itemID = true } } }" });
  expect(saved.eval("local s = VanguardDB.profiles.Default.Tooltips return { s.ids, s.itemID == nil }"), "itemID = true became ids = true, and the old key is gone").toEqual([true, true]);
  expect(spellTip(saved, 1, "{ type = 1, id = 133 }"), "so spell IDs show for that player too").toBe("TEST-ONLY spell | Spell ID 133");
  const fresh = loggedIn(UNITS_ENV + TOOLTIP_ENV);
  expect(fresh.eval("local s = VanguardDB.profiles.Default.Tooltips return { s.ids, s.itemID == nil }"), "a new profile: off, with no old key").toEqual([false, true]);
  const old = loggedIn(UNITS_ENV + TOOLTIP_ENV.replace("TooltipDataProcessor =", "__noProcessor =") + OLD_TOOLTIP_SCRIPT);
  expect(old.eval("return { __post[1] == nil, __post[7] == nil, #ns.errors }"), "an older client: no spell or aura post-call, and no error").toEqual([true, true, 0]);
  const noAura = loggedIn(UNITS_ENV + TOOLTIP_ENV.replace(", UnitAura = 7", ""));
  expect(noAura.eval("return { __post[1] ~= nil, __post[7] == nil, #ns.errors }"), "a client whose data API has no aura kind: spells only").toEqual([true, true, 0]);
});

// TEST-ONLY: the client's other tooltips (GameTooltipTemplate / TooltipBackdropTemplate frames with a
// NineSlice), all but QuickKeybindTooltip, which this client lacks.
const MORE_TIPS = ["ItemRefShoppingTooltip1", "ItemRefShoppingTooltip2", "GameNoHeaderTooltip", "GameSmallHeaderTooltip", "BuffFrameTooltip", "SettingsTooltip", "PartyMemberBuffTooltip", "AutoCompleteBox", "FriendsTooltip"];
const MORE_TIPS_ENV = MORE_TIPS.map((n) => `local tt = CreateFrame("Frame", "${n}", UIParent) tt.NineSlice = CreateFrame("Frame", nil, tt)`).join("\n");
// Each of those tooltips' state: skinned (its NineSlice faded under a panel) or not.
const moreTips = (addon) => addon.eval(`local out = {} for _, n in ipairs({ "${MORE_TIPS.join('", "')}" }) do
    out[#out + 1] = ns.FrameState('vgSkinned')[_G[n]] == true and _G[n].NineSlice.__alpha == 0 and select("#", _G[n]:GetRegions()) > 0
  end return out`);

it("more tooltips: the client's other tooltips get the panel with the menus group on, one it lacks is skipped", () => {
  const addon = loggedIn(MORE_TIPS_ENV);
  expect(moreTips(addon), "every one the client has").toEqual(MORE_TIPS.map(() => true));
  expect(addon.eval("return { QuickKeybindTooltip == nil, #ns.errors }"), "the missing one is skipped without an error").toEqual([true, 0]);
  const off = loggedIn(MORE_TIPS_ENV + 'local tt = CreateFrame("Frame", "GameTooltip", UIParent) tt.NineSlice = CreateFrame("Frame", nil, tt)',
    { savedVariables: "VanguardDB.profiles = { Default = { Windows = { menus = false } } }" });
  expect(moreTips(off), "with the menus group off they are the game's").toEqual(MORE_TIPS.map(() => false));
  expect(off.eval("return ns.FrameState('vgSkinned')[GameTooltip]"), "the main tooltips still are skinned").toBe(true);
});

// TEST-ONLY: tooltips with the parts the client's XML gives them (SharedTooltipTemplates.xml, GameTooltip.xml,
// ItemRef.xml, FloatingPetBattleTooltip.xml): the overlay textures, the compare header frame with its art and
// Label, the Links window's close button, and the two battle pet tooltips on a TooltipBackdropTemplate.
const PARTS_ENV = `
  local function tip(name)
    local tt = CreateFrame("Frame", name, UIParent)
    tt.NineSlice = CreateFrame("Frame", nil, tt)
    tt.TopOverlay, tt.BottomOverlay = tt:CreateTexture(nil, "OVERLAY"), tt:CreateTexture(nil, "OVERLAY")
    return tt
  end
  local link = tip("ItemRefTooltip")
  link.CloseButton = CreateFrame("Button", nil, link)
  local shop = tip("ShoppingTooltip1")
  shop.CompareHeader = CreateFrame("Frame", nil, shop)
  shop.CompareHeader:CreateTexture(nil, "BACKGROUND"):SetAtlas("tooltip-compare-label")
  shop.CompareHeader.Label = shop.CompareHeader:CreateFontString(nil, "ARTWORK")
  shop.CompareHeader.Label:SetTextColor(1, 0.82, 0)
  for _, name in ipairs({ "BattlePetTooltip", "FloatingBattlePetTooltip" }) do
    CreateFrame("Frame", name, UIParent).NineSlice = CreateFrame("Frame", nil, _G[name])
  end
  FloatingBattlePetTooltip.CloseButton = CreateFrame("Button", nil, FloatingBattlePetTooltip)
`;

it("tooltips: the Links window's close button and a floating pet tooltip's are the theme's close cross", () => {
  const addon = loggedIn(PARTS_ENV);
  expect(addon.eval("return { ns.Theme.ControlGlyph(ItemRefTooltip.CloseButton):GetTexture(), ns.Theme.ControlGlyph(FloatingBattlePetTooltip.CloseButton):GetTexture() }").map((t) => t.match(/CloseMark$/) !== null), "both take the cross").toEqual([true, true]);
  expect(addon.eval("return ns.Theme.ControlGlyph(GameTooltip)"), "a tooltip with no close button is fine").toBeNull();
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});
it("tooltips: the edge overlays stay invisible when the game shows them or sets their alpha again", () => {
  const addon = loggedIn(PARTS_ENV);
  addon.eval("ItemRefTooltip.TopOverlay:SetAtlas('overlay-top', true) ItemRefTooltip.TopOverlay:Show() ItemRefTooltip.BottomOverlay:Show() ItemRefTooltip.BottomOverlay:SetAlpha(1)");
  expect(addon.eval("return { ItemRefTooltip.TopOverlay:GetAlpha(), ItemRefTooltip.BottomOverlay:GetAlpha(), ShoppingTooltip1.TopOverlay:GetAlpha() }"), "faded, and faded again after the game's SetAlpha").toEqual([0, 0, 0]);
});
it("tooltips: the compare header's art is gone under a flat panel and its label takes the light text colour", () => {
  const addon = loggedIn(PARTS_ENV);
  const header = addon.eval(`local h = ShoppingTooltip1.CompareHeader
    local art for _, r in ipairs({ h:GetRegions() }) do if r.__atlas == "tooltip-compare-label" then art = r end end
    return { art:GetAlpha(), ns.Theme.PaintedCount() > 0, h.Label.__textColor }`);
  expect([header[0], header[1]], "the label art is faded, a panel painted").toEqual([0, true]);
  expect(isTok(addon, addon.eval("return ShoppingTooltip1.CompareHeader.Label.__textColor"), "text"), "the label is no longer the game's gold").toBe(true);
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});
it("tooltips: the battle pet tooltips are skinned where the client has them", () => {
  const addon = loggedIn(PARTS_ENV);
  expect(addon.eval("return { ns.FrameState('vgSkinned')[BattlePetTooltip], BattlePetTooltip.NineSlice:GetAlpha(), FloatingBattlePetTooltip.NineSlice:GetAlpha() }"), "their backdrop (a NineSlice) is faded under the panel").toEqual([true, 0, 0]);
  const off = loggedIn(PARTS_ENV, { savedVariables: "VanguardDB.profiles = { Default = { Windows = { menus = false } } }" });
  expect(off.eval("return ns.FrameState('vgSkinned')[BattlePetTooltip]"), "with the menus group off they are the game's").toBeNull();
});

it("item tooltips: a stack under an owner the client keeps from addons, or with a hidden count, sells as one", () => {
  const addon = loggedIn(UNITS_ENV + TOOLTIP_ENV + ITEM_TIP_ENV);
  const closed = addon.eval(`local real = __showItem
    __showItem = function(link, count) GameTooltip.GetOwner = function() return { count = count, IsForbidden = function() return true end } end
      GameTooltip.__link, GameTooltip.shownMoneyFrames, GameTooltip.__lines = link, nil, {} __post[0](GameTooltip) return GameTooltip.__lines end
    local out = __showItem("item:90001", 20)[1].text __showItem = real return out`);
  expect(closed, "a forbidden owner's count is not read").toBe("Sells for 0s 25c");
  expect(addon.eval('return __showItem("item:90001", __wfgWorld.secret(20))[1].text'), "a hidden count is one").toBe("Sells for 0s 25c");
});
