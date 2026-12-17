-- Best use: one verdict per item, wherever you decide what to do with it, joined from what Vanguard already knows:
--   * keep it, when your Keep stocked list (Modules/Errands.lua) or your craft queue (Modules/CraftQueue.lua) still
--     wants more of it;
--   * wear it, when Gear upgrades (Modules/Upgrades.lua) says it beats what you wear;
--   * else whichever fetches most: auction it (your own prices, Modules/AuctionPrices.lua, less the house's cut),
--     disenchant it (its disenchant value, while those show for you) or sell it to a merchant. An item that is
--     bound, or binds when picked up, can't be auctioned, so that choice is left out for it. A verdict on value
--     alone shows only when there is a choice to make (two of them have a value).
-- It is a line on the item's tooltip (so in the bags, on a quest's reward cards and over a loot roll's item), and,
-- when a loot roll starts, one short line along the top of the game's own roll window for that roll (no chat line), led
-- by "On your wanted list" for an item on the Wanted list. An item you wear gets none. Nothing is sent, sold or posted
-- for you.

local ADDON, ns = ...
local L = ns.L

local T = ns.Theme

local BU = ns.Module("BestUse", { defaults = {}, live = true })

-- The auction house's cut of a sale (5 %), taken off the auction value; the last equipment slot read for "worn".
BU.CUT, BU.LAST_WORN_SLOT = 0.05, 19
-- GetItemInfo's bind types that keep an item off the auction house: bound when picked up, and quest items.
BU.BOUND_TYPES = { [1] = true, [4] = true }
-- The game's group loot roll windows, GroupLootFrame1 to 4 (Blizzard_UIPanels_Game GroupLootFrame.xml on the forever
-- branch: plain frames on GroupLootFrameBaseTemplate, not protected, so Vanguard's line may hang on them in a fight
-- too), and the gap between a window's top edge and the line above it when the game's own art shows.
BU.ROLL_FRAMES, BU.ROLL_GAP = 4, T.SPACE.tight

-- Helpers ------------------------------------------------------------------------------------

-- The item ID in a link, or nil.
local function itemID(link)
  return type(link) == "string" and tonumber(link:match("item:(%d+)")) or nil
end

-- Copper as money text, the info strip's way.
local function money(copper)
  return ns.GetModule("InfoStrip").Money(copper)
end

-- Whether you wear this very item (its own tooltip gets no verdict).
local function worn(link)
  for slot = 1, BU.LAST_WORN_SLOT do
    if ns.PlainText(ns.Client.Call("GetInventoryItemLink", "player", slot)) == link then return true end
  end
  return false
end

-- Whether the item binds when picked up or is a quest item (GetItemInfo's 14th answer), so it can't be auctioned.
local function bindsOnPickup(link)
  local bind = ns.PlainNumber((select(14, C_Item.GetItemInfo(link))))
  return BU.BOUND_TYPES[bind or 0] == true
end

-- Keep ------------------------------------------------------------------------------------------

-- How many more of an item your Keep stocked list wants in the bags (0 for none, or Errands off).
local function stockWants(id)
  local ER = ns.GetModule("Errands")
  local goal = ER.settings and ER.settings.stock and ER.StockList()[id]
  if not goal then return 0 end
  return math.max(0, goal - (ns.PlainNumber(ns.CallIf(C_Item, "GetItemCount", id)) or 0))
end

-- How many more of an item your craft queue is short of (0 for none, or the queue off).
local function queueWants(id)
  local CQ = ns.GetModule("CraftQueue")
  if not CQ.Active() then return 0 end
  for _, s in ipairs(CQ.Short()) do
    if s.id == id then return s.short end
  end
  return 0
end

-- "keep it: your stock list wants 4 more", or the craft queue's, or nil.
local function keepVerdict(id)
  local stock, queue = stockWants(id), queueWants(id)
  if stock > 0 then return ns.Format(L["keep it: your stock list wants {count} more"], { count = stock }) end
  if queue > 0 then return ns.Format(L["keep it: your craft queue needs {count} more"], { count = queue }) end
end

-- Wear ------------------------------------------------------------------------------------------

-- "wear it (+12% over Cracked Leather Bracers)" when Gear upgrades says it beats what you wear, or nil.
local function wearVerdict(link)
  local UP = ns.GetModule("Upgrades")
  if not UP.IsUpgrade(link) then return nil end
  local pct, empty, wornLink = UP.Compare(link)
  local vs = type(wornLink) == "string" and wornLink:match("%[(.-)%]")
  if empty or not (pct and vs) then return L["wear it (fills an empty slot)"] end
  return ns.Format(L["wear it ({change} over {item})"], { change = string.format("%+.0f%%", pct), item = vs })
end

-- Value -----------------------------------------------------------------------------------------

-- What `count` of an item fetch each way, as { text, copper, kind } choices with a value: at auction (unless it is
-- bound), disenchanted (gear, while disenchant values show for you) and at a merchant.
local function choices(link, id, count, bound)
  local AP, out = ns.AuctionPrices, {}
  local worth, disenchant = not bound and AP.Worth(id), AP.DisenchantOn() and AP.Disenchant(link)
  local vendor = ns.GetModule("Tooltips").SellPrice(link)
  if worth then out[#out + 1] = { L["auction it (~{money})"], math.floor(worth * count * (1 - BU.CUT)), "auction" } end
  if disenchant then out[#out + 1] = { L["disenchant it (~{money})"], disenchant, "disenchant" } end
  if vendor then out[#out + 1] = { L["sell it to a merchant ({money})"], vendor * count, "merchant" } end
  return out
end

-- The choice that fetches most, when there are two or more to choose between; nil otherwise.
local function bestChoice(link, id, count, bound)
  local list, best = choices(link, id, count, bound), nil
  if #list < 2 then return nil end
  for _, c in ipairs(list) do
    if not best or c[2] > best[2] then best = c end
  end
  return best
end

-- The verdict on value alone: the choice that fetches most, as words.
local function valueVerdict(link, id, count, bound)
  local best = bestChoice(link, id, count, bound)
  return best and ns.Format(best[1], { money = money(best[2]) })
end

-- The verdict ----------------------------------------------------------------------------------

-- An item's verdict and its colour token: keep it, wear it, or what fetches most; nil for an item you wear, one
-- the client hasn't loaded, or one with no choice to make. `count` is how many (1 by default); `bound` says this
-- copy is bound (one that binds when picked up always counts as bound).
---@param link string|nil an item link
---@param count number|nil
---@param bound boolean|nil
---@return string|nil verdict
---@return string|nil color
function BU.Verdict(link, count, bound)
  local id = itemID(link)
  if not id or not C_Item.GetItemInfo(link) or worn(link) then return nil end
  local keep = keepVerdict(id)
  if keep then return keep, "text" end
  local wear = wearVerdict(link)
  if wear then return wear, "good" end
  return valueVerdict(link, id, count or 1, bound or bindsOnPickup(link)), "text2"
end

-- Where an item is going, for the bag's town cards (Modules/BagTown.lua): "keep" when the stock list or the craft
-- queue still wants it, "wear" when it beats what you wear, else the value verdict's kind ("auction", "disenchant",
-- "merchant"); nil for one the client hasn't loaded, one you wear, or one with no choice to make.
---@param link string|nil an item link
---@param count number|nil
---@param bound boolean|nil
---@return string|nil kind
function BU.Kind(link, count, bound)
  local id = itemID(link)
  if not id or not C_Item.GetItemInfo(link) or worn(link) then return nil end
  if keepVerdict(id) then return "keep" end
  if wearVerdict(link) then return "wear" end
  local best = bestChoice(link, id, count or 1, bound or bindsOnPickup(link))
  return best and best[3]
end

-- Showing ---------------------------------------------------------------------------------------

-- The bag and slot of the button under a tooltip, when it is a bag slot: nil for any other owner. A bag-bar button
-- answers GetBagID too, but its ID is an inventory slot, so a slot outside its bag is no bag slot either: then the
-- third value is its bag.
local function bagSlotOf(tt)
  local owner = ns.GetModule("Tooltips").OwnerOf(tt)
  local bag = owner and type(owner.GetBagID) == "function" and ns.PlainNumber(owner:GetBagID())
  local slot = bag and type(owner.GetID) == "function" and ns.PlainNumber(owner:GetID())
  local size = slot and ns.PlainNumber(C_Container.GetContainerNumSlots(bag)) or 0
  if slot and slot >= 1 and slot <= size then return bag, slot end
  return nil, nil, bag
end

-- Test mode's 33.1192: the item line was asked for over a bag-bar button, and no usage error came of it.
local function witnessBagBar(tt)
  if not ns.TestMode.Active() then return end
  local _, _, barBag = bagSlotOf(tt)
  if barBag then ns.Witness("33.1192") end
end

-- Whether the bag slot under a tooltip holds a bound copy of the item: the slot's isBound, read from its container
-- info, never through an ItemLocation (the client answers a place that isn't a real bag slot with a usage error).
local function boundInBag(tt, link)
  local bag, slot = bagSlotOf(tt)
  local info = bag and ns.PlainTable(C_Container.GetContainerItemInfo(bag, slot))
  return info ~= nil and ns.PlainNumber(info.itemID) == itemID(link) and ns.IsTrue(info.isBound)
end

-- The item tooltip's line (Tooltips' AddItemLines): "Best use: auction it (~3g 20s)".
function BU.AddLine(tt, link)
  witnessBagBar(tt)
  local verdict, color = BU.Verdict(link, ns.GetModule("Tooltips").StackOf(tt), boundInBag(tt, link))
  if not verdict then return end
  tt:AddLine(ns.Format(L["Best use: {verdict}"], { verdict = verdict }), T.RGB(color))
  ns.Witness("33.1161")
end

-- The roll line --------------------------------------------------------------------------------

-- Each roll window's line, a frame of Vanguard's own (kept here, never as a field on the game's window).
local rollLine = ns.FrameState("vgBestUseRoll")

-- A roll window's line: Vanguard's own strip across the window's top (it shows and hides with the window) holding a
-- small text. Made once per window, and the scope's (it hides when the module stops).
local function lineFor(roll)
  if rollLine[roll] then return rollLine[roll] end
  local f = BU.scope:Adopt(CreateFrame("Frame", nil, roll))
  f:SetHeight(T.SPACE.pad)
  f.text = f:CreateFontString(nil, "OVERLAY")
  f.text:SetJustifyH("LEFT")
  rollLine[roll] = f
  return f
end

-- How far in from a roll window's left edge its item icon starts (the game's IconFrame), so the line can share that
-- edge; a gap in for a window with no icon. Read when the window shows, when the game has placed it.
local function iconInset(roll)
  local icon = roll.IconFrame
  local left = type(icon) == "table" and ns.PlainNumber(icon:GetLeft())
  local edge = ns.PlainNumber(roll:GetLeft())
  return (left and edge) and (left - edge) or T.SPACE.gap
end

-- Where the line sits: a strip across the window's top, its text on one line (T.FitText: it shrinks rather than wrap
-- onto the icon or the panel's border), in from both sides as far as the item icon. On Vanguard's panel (Game windows'
-- skin, which reaches GW.PAD past the window) the strip is centred on the window's top edge, in the band the panel
-- leaves between its own top and the icon. On the game's own art it sits just above the window.
local function placeLine(line, roll)
  local painted = ns.GetModule("Windows").PanelPad(roll) > 0
  local point, y = painted and "LEFT" or "BOTTOMLEFT", painted and 0 or BU.ROLL_GAP
  line:ClearAllPoints()
  line:SetPoint(point, roll, "TOPLEFT", 0, y)
  line:SetPoint((point:gsub("LEFT", "RIGHT")), roll, "TOPRIGHT", 0, y)
  T.FitText(line.text, line, iconInset(roll))
end

-- The roll line's words and colour for an item: "On your wanted list" first for a wanted one (Modules/Wanted.lua), then
-- "Best use: wear it (+8% over ...)"; nil for neither.
function BU.RollText(link)
  local verdict, color = BU.Verdict(link)
  local said = verdict and ns.Format(L["Best use: {verdict}"], { verdict = verdict })
  if not ns.Wanted.Has(itemID(link)) then return said, color end
  ns.Witness("33.1286")
  return said and (L["On your wanted list"] .. " · " .. said) or L["On your wanted list"], "good"
end

-- A roll window showed (its OnShow, after the game's own, which set the window's rollID): the line for the item rolled
-- for above it (BU.RollText), or no line (an item you wear and don't want, no verdict).
function BU.OnRollShown(roll)
  local rollID = ns.PlainNumber(roll.rollID)
  local link = rollID and ns.PlainText(ns.Client.Call("GetLootRollItemLink", rollID))
  local text, color = BU.RollText(link)
  local line = lineFor(roll)
  line:SetShown(text ~= nil)
  if not text then return end
  placeLine(line, roll)
  T.Text(line.text, "small", color)
  line.text:SetText(text)
  ns.WitnessFit("33.1207", line)
end

-- The game's roll windows the client has (none on a client without them).
local function rollWindows()
  local out = {}
  for i = 1, BU.ROLL_FRAMES do
    local roll = _G["GroupLootFrame" .. i]
    if type(roll) == "table" then out[#out + 1] = roll end
  end
  return out
end

-- Module entry point (Core/Modules.lua): the tooltip line and the roll windows' line are gates (installed once,
-- inert while the module is off); the roll windows' OnShow is hooked once a session, when the client has them.
function BU.Enable(settings, scope)
  BU.settings, BU.scope = settings, scope
  scope:Gate("item lines", BU.AddLine, ns.GetModule("Tooltips").AddItemLines)
  scope:Gate("roll lines", BU.OnRollShown, function(gate)
    local rolls = rollWindows()
    for _, roll in ipairs(rolls) do roll:HookScript("OnShow", ns.Guard("show loot roll", gate)) end
    return #rolls > 0
  end)
end
