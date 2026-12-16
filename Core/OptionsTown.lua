-- The Town and gear page (/vg): the auction house, merchants and errands,
-- the craft queue and mail tools, spell ranks, instance prep and
-- gear upgrades. Core/Options.lua has the helpers and the page list.

local ADDON, ns = ...

local L = ns.L

local O = ns.Options
local setting, reloadSetting, liveMethod, check, append = O.Setting, O.ReloadSetting, O.LiveMethod, O.Check, O.Append

-- Asks before forgetting every auction price (/vg ah prices clear, which doesn't ask): the prices of every realm
-- and faction, which can't be undone.
local function askClearPrices()
  ns.Ask(
    L["Forget every auction price Vanguard has recorded, on every realm and side? Tooltips and the sell card know them again as you scan and search."],
    L["Forget"], function() ns.GetModule("AuctionHelper").ClearPrices() end, function() end, "danger")
end

-- The Clear prices button: on while the auction helper is.
local function clearPricesRow()
  return { "button", L["Clear prices..."], askClearPrices, function() return ns.GetModule("AuctionHelper").settings ~= nil end,
    why = O.NeedsModule("AuctionHelper") }
end

-- The Open the ledger button: the ledger's window, away from the house; on while the auction helper is.
local function ledgerRow()
  return { "button", L["Open the ledger"], function() ns.GetModule("AuctionHelper").ToggleLedger() end,
    function() return ns.GetModule("AuctionHelper").settings ~= nil end, why = O.NeedsModule("AuctionHelper") }
end

-- The auction helper's scan, deals, upgrades and crafting rows, the button that forgets the prices, and the ledger's window.
local function auctionScanRows()
  return {
    { "subhead", L["Scans and lists"] },
    check(L["Scan button (one scan every 15 minutes)"], setting("AuctionHelper", "scanButton")),
    check(L["Deals list"], liveMethod("AuctionHelper", "deals", "PaintDeals")),
    check(L["Upgrades list"], liveMethod("AuctionHelper", "upgrades", "PaintUpgrades")),
    check(L["Crafting costs and profit"], liveMethod("AuctionHelper", "crafting", "PaintCrafting")),
    clearPricesRow(),
    { "subhead", L["Ledger"] },
    ledgerRow(),
  }
end

-- The auction helper's tooltip rows: the prices and the disenchant values.
local function auctionTooltipRows()
  return {
    { "subhead", L["Tooltips"] },
    check(L["Auction prices in tooltips"], setting("AuctionHelper", "tooltip")),
    check(L["Disenchant values in tooltips"], ns.AuctionPrices.DisenchantSetting()),
  }
end

-- The auction helper: the module's own switch (off, nothing on this card works), its pages, the sell card's undercut,
-- length, vendor floor and recheck, then the scan, the lists and the tooltip prices.
local function auctionRows()
  return append(append({
    { "header", L["Auction house"] },
    O.ModuleRow("AuctionHelper"),
    O.ReloadRow(check(L["Search, Posting and Ledger pages"], reloadSetting("AuctionHelper", "panel"))),
    { "subhead", L["Selling"] },
    { "cycle", L["Undercut by"], { { "copper", L["1 copper"] }, { "silver", L["1 silver"] }, { "percent", "1 %" }, { "match", L["Match"] } }, liveMethod("AuctionHelper", "undercut", "PaintSell") },
    { "cycle", L["Auction length"], ns.GetModule("AuctionHelper").DurationSettingChoices(), liveMethod("AuctionHelper", "duration", "PaintSell") },
    check(L["Never post under vendor price"], setting("AuctionHelper", "vendorFloor")),
    check(L["Recheck undercuts after posting"], setting("AuctionHelper", "recheck")),
  }, auctionScanRows()), auctionTooltipRows())
end

-- Asks before forgetting every merchant Vanguard remembers (/vg vendors clear), which can't be undone.
local function askForgetMerchants()
  local VM = ns.GetModule("VendorMemory")
  ns.Ask(L["Forget every merchant Vanguard remembers? Tooltips and the stock list know them again as you visit them."], L["Forget"],
    function() VM.Command("clear") end, function() end, "danger")
end

-- At a merchant (the error line's switch is under Game windows, Quiet the game), the sell list and the merchants
-- Vanguard remembers.
local function merchantRows()
  return {
    { "header", L["Merchants"] },
    check(L["Repair with your own gold at a merchant"], setting("Merchant", "repair")),
    check(L["Sell gray items at a merchant"], setting("Merchant", "junk")),
    check(L["Offer to sell your sell list"], setting("Merchant", "listSell")),
    check(L["Stack and Max buttons at merchants"], setting("Merchant", "bulkBuy")),
    { "button", L["List my sell list in chat"], function() ns.GetModule("Merchant").JunkCommand("") end, function() return ns.GetModule("Merchant").settings ~= nil end,
      why = O.NeedsModule("Merchant") },
    { "button", L["Forget every merchant..."], askForgetMerchants },
  }
end

-- Errands: training, stocking up and flight times.
local function errandRows()
  return {
    { "header", L["Errands"] },
    check(L["Train all button at trainers"], liveMethod("Errands", "trainAll", "UpdateTrainButton")),
    check(L["Train what I use button at trainers"], liveMethod("Errands", "trainUse", "UpdateUseButton")),
    check(L["Keep items stocked from merchants"], setting("Errands", "stock")),
    { "button", L["Edit list..."], function() ns.GetModule("Errands").StockWindow.Open() end, function() return ns.GetModule("Errands").settings ~= nil end,
      why = O.NeedsModule("Errands") },
    check(L["Flight timer (reload)"], O.RestartSetting("Errands", "flightTimer")),
    check(L["Boat and zeppelin timer (reload)"], O.RestartSetting("Errands", "boatTimer")),
  }
end

-- The craft queue: its switch (off until switched on) and the pace the per-hour ranking assumes.
local function craftRows()
  return {
    { "header", L["Craft queue"] },
    check(L["Craft queue and recipe ranking"], liveMethod("CraftQueue", "on", "Show")),
    O.Under({ "slider", L["Seconds per craft"], { min = 1, max = 60, step = 1 }, setting("CraftQueue", "secs") }),
    { "button", L["List the craft queue in chat"], function() ns.GetModule("CraftQueue").Command("") end },
  }
end

-- The mail tools: their one switch (off until switched on).
local function mailRows()
  return {
    { "header", L["Mail tools"] },
    check(L["Inbox search and send-to-alt presets"], liveMethod("MailTools", "on", "Paint")),
  }
end

-- Asks before forgetting what trainers taught every class on the account (/vg trainers clear), which can't be undone.
local function askForgetTrainers()
  local SR = ns.GetModule("SpellRanks")
  ns.Ask(L["Forget what trainers taught every class on this account? Trainer memory learns them again as you visit them."], L["Forget"],
    function() SR.TrainersCommand("clear") end, function() end, "danger")
end

-- Spell ranks: the bar notice and trainer memory, both off until switched on.
local function spellRankCard()
  return {
    { "header", L["Spell ranks"] },
    check(L["Notice older ranks on bars"], setting("SpellRanks", "barNotice")),
    check(L["Remember what trainers teach"], setting("SpellRanks", "trainerMemory")),
    { "button", L["Put the newest ranks on my bars"], function() ns.GetModule("SpellRanks").RanksCommand("swap") end },
    { "button", L["What trainers teach next"], function() ns.GetModule("SpellRanks").TrainersCommand("next") end },
    { "button", L["Forget every class's trainers..."], askForgetTrainers },
  }
end

-- The card above, on the clients that have the module (WoW Forever).
local function spellRankRows()
  return O.ModuleRows("SpellRanks", spellRankCard)
end

-- Instance prep's sliders: how long the card stays (seconds), and the durability warning (percent).
local PREP_SECONDS = { min = 5, max = 60, step = 5, format = function(v) return ns.Format(L["{seconds} s"], { seconds = v }) end }
local PREP_PERCENT = { min = 10, max = 90, step = 5, format = function(v) return string.format("%d%%", v) end }

-- The dungeon card's switch, its tip saying what this client's card shows (Modules/DungeonCard.lua, DC.LABEL);
-- switched on inside a dungeon, the visit counts its boss fights from then.
local function dungeonCardRows()
  return { O.Renamed(check(ns.DungeonCard.NAME, liveMethod("InstancePrep", "dungeonCard", "RecordVisit")), ns.DungeonCard.LABEL) }
end

-- The raid list's switch (Modules/InstancePrepRaid.lua), what it checks in its tip.
local function raidListRows()
  return {
    check(L["Raid list in a raid"], setting("InstancePrep", "raidList")),
    { "text", L["In a raid or a raid group: a flask or elixir and a food buff on a ready check, the raid's item, and your resistance to its school."], "note" },
  }
end

-- Instance prep's dungeon card, buff checks (flask, food, oil or poison, raid buffs; world buffs) and raid list, and the note on
-- wanted amounts.
local function prepBuffRows()
  return append(append(append({ { "subhead", ns.DungeonCard.NAME } }, dungeonCardRows()), raidListRows()), {
    check(L["Buff checks on the card"], setting("InstancePrep", "buffs")),
    O.Under(check(L["World buffs among them"], setting("InstancePrep", "worldBuffs"))),
    { "subhead", L["Supplies"] },
    check(L["Warn when a supply runs low"], setting("InstancePrep", "lowWarn")),
    { "button", L["Set wanted amounts..."], function() ns.GetModule("InstancePrep").Wizard.Open() end, function() return ns.GetModule("InstancePrep").enabled == true end,
      why = O.NeedsModule("InstancePrep") },
    { "text", L["Wanted amounts (food, bandages, potions, ammo, shards) are set in the window above or with /vg prep want <kind> <n>; items from /vg stock are checked too."] },
  })
end

-- Instance prep: when the checklist card shows, how long it stays, and the durability warning.
local function prepRows()
  local rows = {
    { "header", L["Instance prep"] },
    { "subhead", L["Checklist"] },
    check(L["Checklist when you enter an instance"], setting("InstancePrep", "onEnter")),
    check(L["Checklist on a ready check"], setting("InstancePrep", "onReadyCheck")),
    { "slider", L["Hide after"], PREP_SECONDS, setting("InstancePrep", "hideAfter") },
    { "slider", L["Durability warning under"], PREP_PERCENT, setting("InstancePrep", "durability") },
  }
  for _, r in ipairs(prepBuffRows()) do rows[#rows + 1] = r end
  return rows
end

-- Gear upgrades' damage style row, for a class that has styles on WoW Forever (a druid's Feral or Balance); none for
-- the rest. The style is kept per class, so the row reads and sets your class's.
local function styleRows()
  local UP, W = ns.GetModule("Upgrades"), ns.UpgradeWeights
  local class = ns.PlainText(select(2, UnitClass("player")))
  local styles = W.STYLES[class or ""]
  if not styles then return {} end
  local choices = {}
  for _, s in ipairs(styles) do choices[#choices + 1] = { s, UP.Word(s) } end
  -- Read on each call: a profile switch that applies at once leaves this row built, and the table is the new profile's.
  local function savedStyles() return O.ModuleSettings("Upgrades").styles end
  local function get() return W.Style(class, savedStyles()[class]) end
  local function set(v) savedStyles()[class] = v UP.Changed() end
  return { { "cycle", L["Damage style"], choices, get, set } }
end

-- Gear upgrades: the role (and damage style) the weights are for, and where upgrades show.
local function upgradeRows()
  local roles = { { "auto", L["What you play (General)"] }, { "damage", L["Damage"] }, { "tank", L["Tank"] }, { "healer", L["Healer"] } }
  local rows = { { "header", L["Gear upgrades"] }, { "cycle", L["Weigh stats for"], roles, liveMethod("Upgrades", "role", "Changed") } }
  return append(append(rows, styleRows()), {
    check(L["Upgrade or downgrade on item tooltips"], setting("Upgrades", "tooltip")),
    check(L["Arrow on upgrades in the combined bag"], liveMethod("Upgrades", "bags", "OnGearChanged")), check(L["Arrow on quest rewards that are upgrades"], setting("Upgrades", "quests")),
    { "button", L["Set up stat weights"], function() O.Hide(); ns.GetModule("Upgrades").Wizard.Open() end },
    { "button", L["Import stat weights"], function() O.Hide(); ns.GetModule("Upgrades").ImportDialog() end },
    { "text", L["/vg weights shows the stat weights in use; wizard, set <stat> <n>, reset, export and import change or share them."] },
  })
end

-- Saved prices, sales and characters from the beta, and the button that clears them (Core/Home.lua).
-- WoW Forever only: on Retail the same data is ordinary and there is no beta.
local function betaRows()
  if not ns.IsForever() then return {} end
  return {
    { "header", L["Data from the beta"] },
    { "text", L["Prices, sales and characters saved before launch (4 November 2026) stay until you clear them. Vendors are the same in both and stay."] },
    { "button", L["Clear data from before launch..."], function() ns.Home.AskClear() end, function() return ns.Home.Launched() end,
      why = L["Opens once WoW Forever has launched."] },
  }
end

-- The Town and gear page: the auction house, merchants, errands, crafting, mail, spells, instance prep, the wanted list
-- and gear upgrades.
local function townPageRows()
  local rows = append(append(auctionRows(), merchantRows()), errandRows())
  append(append(append(rows, craftRows()), mailRows()), spellRankRows())
  append(append(rows, prepRows()), ns.Wanted.Rows())
  return append(append(rows, upgradeRows()), betaRows())
end

O.AddPage({ key = "town", title = L["Town and gear"], icon = "NavTown", order = 85, rows = townPageRows })
