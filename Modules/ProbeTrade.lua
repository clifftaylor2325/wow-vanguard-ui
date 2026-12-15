-- `/vg probe trade`: one run, with a trade window open, that asks whether Fair trade (a later phase: what each side of a
-- trade is worth at your prices, and a mark when the other side changed in the last seconds) can read what it needs,
-- for Cliff to run once in a trade before that phase is built. The trade calls are old ones the Forever API docs don't
-- list. For each of the seven slots on both sides: the item's info and link; then both sides' money, the trade
-- partner's name, the cash-on-delivery switch and which C_TradeInfo calls exist. It changes nothing; the lines go to
-- the copy box and to SavedVariables (VanguardDB.probe.trade). Every read goes through P.Row (Modules/Probe.lua):
-- called once, in a pcall, a secret printed as "hidden" and never compared.

local ADDON, ns = ...
local L = ns.L

local P = ns.Probe

-- The trade window's slots (the seventh: "will not be traded") and the C_TradeInfo calls looked for (the docs list
-- them; the trade events are listed there too, so they are not probed).
P.TRADE_SLOTS = 7
P.TRADE_HAVE = { "C_TradeInfo.ShouldShowTradeOfferWarning", "C_TradeInfo.AddRecentTradePartner" }

-- One slot's four reads: your item's info and link, the other side's info and link.
local function slotLines(i)
  return {
    P.Row("GetTradePlayerItemInfo", i), P.Row("GetTradePlayerItemLink", i),
    P.Row("GetTradeTargetItemInfo", i), P.Row("GetTradeTargetItemLink", i),
  }
end

-- The whole trade report, as lines.
function P.TradeLines()
  local open = _G.TradeFrame ~= nil and ns.IsTrue(_G.TradeFrame:IsShown())
  local out = { "Vanguard trade probe", "trade window open: " .. tostring(open), "in combat: " .. tostring(ns.InCombat()) }
  for i = 1, P.TRADE_SLOTS do
    for _, line in ipairs(slotLines(i)) do out[#out + 1] = "  " .. line end
  end
  local rest = { P.Row("GetPlayerTradeMoney"), P.Row("GetTargetTradeMoney"), P.Row("UnitName", "NPC"), P.Row("C_Mail.IsCODEnabled") }
  for _, name in ipairs(P.TRADE_HAVE) do rest[#rest + 1] = P.Has(name) end
  for _, line in ipairs(rest) do out[#out + 1] = "  " .. line end
  return out
end

-- /vg probe trade: the report in the copy box, kept in SavedVariables, and the tally in chat.
function P.Trade()
  local lines = P.TradeLines()
  VanguardDB.probe = type(VanguardDB.probe) == "table" and VanguardDB.probe or {}
  VanguardDB.probe.trade = lines
  ns.ShowText(L["Vanguard trade probe  Ctrl+C to copy"], table.concat(lines, "\n"))
  ns.Chat(ns.Format(L["Trade probe done: {tally}. Saved in Vanguard.lua (SavedVariables) as probe.trade."], { tally = P.Tally(lines) }))
  ns.Witness("33.1204", lines[2] == "trade window open: true" or nil)
end
