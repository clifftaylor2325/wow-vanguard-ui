-- Fair trade: while you trade with another player, a line under the game's trade window says what each side is worth
-- at your prices, "You give: 2g 10s 0c · You get: 1g 50s 0c". An item counts at your own auction price for it
-- (Modules/AuctionPrices.lua: its market value on the day it was last seen, else its cheapest then), else at what a
-- merchant pays for it, times the stack; the gold each side put in counts as it is. The seventh slot (an item to be
-- enchanted, never traded) is left out. Items with neither price are counted under the line ("1 item has no price"),
-- and for FT.MARK seconds after the other player changes an item or their gold, "Changed 2 s ago" shows under it in
-- the warning colour. It only reads: it never clicks Accept and never puts in or takes out anything. The trade calls
-- are the game's old globals, which the API docs don't list (Blizzard_UIPanels_Game/Mainline/TradeFrame.lua and
-- Blizzard_MoneyFrame/Shared/MoneyFrame.lua on the forever branch read them), so each is checked: a client without
-- one shows no line, and a value the game hides leaves the line out. The line is a frame of Vanguard's own under the
-- trade window; nothing is stored on the game's window and none of its scripts is touched.

local ADDON, ns = ...
local L = ns.L

local T = ns.Theme

local FT = ns.Module("FairTrade", { defaults = {}, live = true })

-- The slots that are traded (the game's MAX_TRADABLE_ITEMS: the seventh is the enchant slot); how long the changed
-- mark stays (seconds); the space inside the line's panel; how far the window's panel reaches past the window (the
-- window skin's GW.PAD: the line is as wide as that panel) and the line's gap under it.
FT.SLOTS, FT.MARK, FT.PAD = 6, 5, 8
FT.REACH = ns.GetModule("Windows").PAD
FT.DROP = FT.REACH + T.SPACE.tight
-- The calls that read each side: the item link and info of a slot (its third value is the stack), and the gold.
FT.SIDES = {
  player = { link = "GetTradePlayerItemLink", info = "GetTradePlayerItemInfo", money = "GetPlayerTradeMoney" },
  target = { link = "GetTradeTargetItemLink", info = "GetTradeTargetItemInfo", money = "GetTargetTradeMoney" },
}

-- Values ---------------------------------------------------------------------------------------

-- Whether the client has every trade call (old globals, so a client may lack one).
function FT.Readable()
  for _, calls in pairs(FT.SIDES) do
    for _, name in pairs(calls) do
      if type(_G[name]) ~= "function" then return false end
    end
  end
  return true
end

-- One item's worth each, in copper: your auction price for it, else a merchant's; nil when it has neither.
local function unitPrice(link)
  local id = tonumber(link:match("item:(%d+)"))
  return id and ns.AuctionPrices.Worth(id) or ns.GetModule("Tooltips").SellPrice(link)
end

-- One slot's worth in copper and how many unpriced items it holds (0 or 1); nothing at all when the game hides it.
local function slotWorth(calls, slot)
  local link = _G[calls.link](slot)
  local count = select(3, _G[calls.info](slot))
  if ns.IsSecret(link) or ns.IsSecret(count) then return nil end
  if type(link) ~= "string" then return 0, 0 end
  local each = unitPrice(link)
  if not each then return 0, 1 end
  return each * (ns.PlainNumber(count) or 1), 0
end

-- What one side puts in: its worth in copper (gold included) and how many of its items have no price; nil when the
-- game hides any of it.
local function sideValue(calls)
  local total, unpriced = ns.PlainNumber(_G[calls.money]()), 0
  for slot = 1, FT.SLOTS do
    local copper, missing = slotWorth(calls, slot)
    if not (total and copper) then return nil end
    total, unpriced = total + copper, unpriced + missing
  end
  return total, unpriced
end

-- "Changed 2 s ago" while the other side changed in the last FT.MARK seconds, else nil.
function FT.MarkText()
  local age = FT.changed and GetTime() - FT.changed
  if not (age and age < FT.MARK) then return nil end
  if age < 1 then return L["Changed just now"] end
  return ns.Format(L["Changed {seconds} s ago"], { seconds = math.floor(age) })
end

-- "1 item has no price", "3 items have no price".
local function unpricedText(count)
  if count == 1 then return L["1 item has no price"] end
  return ns.Format(L["{count} items have no price"], { count = count })
end

-- The line's notes under the values: the unpriced items (muted) and the changed mark (warning colour), as text.
local function notes(unpriced)
  local out, mark = {}, FT.MarkText()
  if unpriced > 0 then out[#out + 1] = T.Paint(unpricedText(unpriced), "muted") end
  if mark then out[#out + 1] = T.Paint(mark, "warn") end
  return out
end

-- The whole line, both sides at your prices with its notes under it; nil when the client lacks a call or hides a value.
function FT.Text()
  if not FT.Readable() then return nil end
  local give, giveMissing = sideValue(FT.SIDES.player)
  local get, getMissing = sideValue(FT.SIDES.target)
  if not (give and get) then return nil end
  local money = ns.GetModule("InfoStrip").Money
  local lines = { ns.Format(L["You give: {give} · You get: {get}"], { give = money(give), get = money(get) }) }
  for _, note in ipairs(notes(giveMissing + getMissing)) do lines[#lines + 1] = note end
  return table.concat(lines, "\n")
end

-- The line ----------------------------------------------------------------------------------------

-- The line as the trade stands now (each second while it shows, for the mark), its panel as tall as its text; hidden
-- when there is nothing to say.
function FT.Paint()
  local f, text = FT.frame, FT.Text()
  f:SetShown(text ~= nil)
  if not text then return end
  f.text:SetText(text)
  f:SetHeight(f.text:GetStringHeight() + 2 * FT.PAD)
  ns.WitnessFit("33.1219", f)
end

-- A trade opened: nothing has changed yet.
function FT.Open()
  FT.changed, FT.theirGold = nil, FT.TheirGold()
  FT.Paint()
end

-- The other player changed an item or their gold: the mark starts over.
function FT.Changed()
  FT.changed = GetTime()
  FT.Paint()
  ns.WitnessFit("33.1220", FT.frame)
end

-- The other player's gold in the trade, or nil when the client lacks the call or hides it.
function FT.TheirGold()
  local read = _G[FT.SIDES.target.money]
  return type(read) == "function" and ns.PlainNumber(read()) or nil
end

-- Some trade gold changed: the game may say so for your own side too, so the mark starts only when theirs moved.
function FT.GoldChanged()
  local gold = FT.TheirGold()
  if gold == FT.theirGold then return FT.Paint() end
  FT.theirGold = gold
  FT.Changed()
end

-- The trade closed (done or cancelled): the line goes and the mark is forgotten.
function FT.Close()
  FT.changed = nil
  FT.frame:Hide()
end

-- What each trade event does (the game's events for both sides' items, their gold and the accept state).
FT.EVENTS = {
  TRADE_SHOW = FT.Open, TRADE_CLOSED = FT.Close, TRADE_TARGET_ITEM_CHANGED = FT.Changed, TRADE_MONEY_CHANGED = FT.GoldChanged,
  TRADE_PLAYER_ITEM_CHANGED = FT.Paint, PLAYER_TRADE_MONEY = FT.Paint, TRADE_ACCEPT_UPDATE = FT.Paint,
}

-- The line's panel, Vanguard's own frame parented to the trade window (it shows and hides with it), hanging under the
-- window's panel as wide as it, with the text inside.
local function build(window)
  local f = T.Panel(CreateFrame("Frame", nil, window), { shadow = true })
  f:SetPoint("TOPLEFT", window, "BOTTOMLEFT", -FT.REACH, -FT.DROP)
  f:SetPoint("TOPRIGHT", window, "BOTTOMRIGHT", FT.REACH, -FT.DROP)
  f.text = T.Text(f:CreateFontString(nil, "OVERLAY"), "label", "text")
  f.text:SetPoint("TOPLEFT", f, "TOPLEFT", FT.PAD, -FT.PAD)
  f.text:SetPoint("TOPRIGHT", f, "TOPRIGHT", -FT.PAD, -FT.PAD)
  f.text:SetJustifyH("LEFT")
  return f
end

-- Module entry point (Core/Modules.lua): the line is built once a session, under the game's trade window when the
-- client has one; the trade events and the mark's second tick go through the scope, so switching it off needs no
-- Disable.
function FT.Enable(settings, scope)
  FT.settings = settings
  local window = _G.TradeFrame
  if type(window) ~= "table" then return end
  FT.frame = FT.frame or build(window)
  scope:Frame(FT.frame):Hide()
  for event, fn in pairs(FT.EVENTS) do scope:On(event, fn) end
  scope:Every("fair trade", 1, FT.Paint, FT.frame)
end
