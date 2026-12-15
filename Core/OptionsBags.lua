-- The Bars and bags page (/vg): the XP and reputation bars, the bags and
-- bank, the menu strip and the quest tracker. Core/Options.lua has the
-- helpers and the page list.

local ADDON, ns = ...

local L = ns.L

local O = ns.Options
local setting, reloadSetting, liveMethod, check, append = O.Setting, O.ReloadSetting, O.LiveMethod, O.Check, O.Append

-- XP and reputation bars: which, their numbers, and when they're seen.
local function dataBarRows()
  local barsVisibility, barsWhen = O.VisibilityRows(L["XP and reputation bars"], "DataBars", "visibility", "showWhen")
  return {
    { "header", L["XP and reputation"] },
    check(L["Experience bar"], O.RestartSetting("DataBars", "xp")), check(L["Reputation bar"], O.RestartSetting("DataBars", "reputation")),
    O.ReloadRow({ "cycle", L["Numbers"], { { "hover", L["On hover"] }, { "always", L["Always"] } }, reloadSetting("DataBars", "text") }),
    check(L["Tooltips on hover"], setting("DataBars", "tooltip")),
    barsVisibility, barsWhen,
  }
end

-- Bags: the combined bag, the game's bank look and the sections.
local function bagRows()
  return {
    { "header", L["Bags"] },
    check(L["Combined bag (reload)"], reloadSetting("Bags", "combined")), check(L["Bank in the Vanguard look (reload)"], reloadSetting("Bags", "bank")),
    check(L["Combined bag in sections"],
      liveMethod("Bags", "sections", "SectionsChanged")),
    check(L["Gained ribbon beside the bag"], liveMethod("Bags", "ribbon", "RibbonChanged")),
    check(L["Cards by destination in town"], liveMethod("Bags", "town", "SectionsChanged")),
  }
end

-- The game's extras: the menu strip and the quest tracker (after a reload).
local function gamePartRows()
  local menuVisibility, menuWhen = O.VisibilityRows(L["Bags and game menu"], "MenuStrip", "menu", "menuWhen", ns.Visibility.MENU_MODES)
  return {
    { "header", L["The game's extras"] },
    menuVisibility, menuWhen,
    check(L["Vanguard icons on the menu buttons (reload)"], reloadSetting("MenuStrip", "glyphs")),
    check(L["The game's tracker under the info strip (reload)"], reloadSetting("MenuStrip", "tracker")),
    check(L["The game's tracker in the Vanguard look (reload)"], reloadSetting("MenuStrip", "trackerLook")),
  }
end

-- Never full (Modules/NeverFull.lua): the bags-full card, and the best loot first.
local function fullRows()
  local card = check(L["Offer to drop the cheapest item"], setting("NeverFull", "card"))
  local best = check(L["Best loot first when bags are full"], setting("NeverFull", "bestFirst"))
  card.tip = L["When loot won't fit, a card names the cheapest thing you carry, with Drop it."]
  best.tip = L["With fewer free slots than loot, Auto-accept's faster auto-loot takes coin and the most valuable first."]
  return {
    { "header", L["Never full"] },
    card,
    best,
    { "text", L["Nothing goes without your press. Quest items, items with no sell price and items on your lists always stay."], "note" },
  }
end

-- The Bars and bags page: the XP and reputation bars, the bags and bank, Never full, the menu strip and the quest tracker.
local function barsPageRows()
  return append(append(append(dataBarRows(), bagRows()), fullRows()), gamePartRows())
end

O.AddPage({ key = "bars", title = L["Bars and bags"], icon = "NavBars", order = 80, rows = barsPageRows })
