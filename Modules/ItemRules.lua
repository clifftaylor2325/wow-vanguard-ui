-- Item rules: one small window per item with every rule Vanguard keeps about it, from the eight lists that hold them:
--   * the sell list (Merchant helpers; this character's), a switch;
--   * Not for sale (the auction helper; the whole account), a switch;
--   * Keep stocked (Errands; this character's), a switch, with the amount it keeps (the Keep stocked window edits it);
--   * the bank list (the bag's Bank card in town; this character's), a switch;
--   * the wanted list (Modules/Wanted.lua; this character's), a switch;
--   * mail presets (Mail helper; the profile's), which preset's words take it, and to whom;
--   * bag groups (the bag's Groups; the profile's), which group holds it;
--   * price alerts (the auction helper's shopping lists; the whole account), the price an alert rings at.
-- Each says whose it is. Two rules that pull against each other (sold and kept stocked, sold or kept and mailed away)
-- get a warning line. The lists keep their owners and their own editors; this only reads them, and its five switches
-- do what each list's own control does. Opened from the bag's Groups menu with an item held ("Rules for held item"),
-- by dropping an item on the window's slot, and with /vg rules <item>. Nothing here runs in a fight's protected paths.

local ADDON, ns = ...
local L = ns.L

local T, W = ns.Theme, ns.Widgets

local IR = {}
ns.ItemRules = IR

-- The window's width and inset, the item slot's size, an info line's height and the room under the warnings.
IR.WIDTH, IR.PAD, IR.SLOT, IR.LINE = 440, T.SPACE.pad, 36, 20

-- Reading the lists -------------------------------------------------------------------------------

-- Whether an item is on this character's sell list.
local function onSellList(id)
  return ns.GetModule("Merchant").SellList()[id] == true
end

-- How many of an item Keep stocked keeps (nil when it is not on the list).
local function stocked(id)
  return ns.GetModule("Errands").StockList()[id]
end

-- The mail presets whose words take the item, as "Herbs (to Thane)" each; none while the client hasn't its name.
function IR.MailPresets(id)
  local MT, out = ns.GetModule("MailTools"), {}
  local name = ns.PlainText((ns.CallIf(C_Item, "GetItemInfo", id)))
  if not name then return out end
  for _, p in ipairs(ns.Settings("MailTools", MT.defaults).presets or {}) do
    if MT.Wanted(name, p.words or "") then out[#out + 1] = ns.Format(L["{preset} (to {name})"], { preset = p.name, name = p.to }) end
  end
  return out
end

-- The name of the bag group holding the item, or nil.
function IR.Group(id)
  local BG = ns.GetModule("Bags")
  local key = BG.CategoryOf(id)
  for _, section in ipairs(key and BG.CategorySections() or {}) do
    if section.key == key then return section.label end
  end
end

-- The rules ----------------------------------------------------------------------------------------

-- The five lists a switch here changes: the caption, whose list it is, whether the item is on it, and what a
-- click does (the bank list is the bag's Bank card in town, Modules/BagTown.lua).
IR.SWITCHES = {
  { L["On your sell list"], L["this character"], onSellList, function(id, on) ns.GetModule("Merchant").SellList()[id] = on or nil end },
  { L["Not for sale at the auction house"], L["the account"], function(id) return ns.GetModule("AuctionHelper").IsNotForSale(id) end,
    function(id, on) ns.GetModule("AuctionHelper").SetNotForSale(id, on) end },
  { L["Keep stocked"], L["this character"], function(id) return stocked(id) ~= nil end,
    function(id, on) local SW = ns.GetModule("Errands").StockWindow if on then SW.Add(id) else SW.Remove(id) end end },
  { L["Goes to the bank"], L["this character"], function(id) return ns.GetModule("Bags").BankList()[id] == true end,
    function(id, on) ns.GetModule("Bags").BankList()[id] = on or nil end },
  { L["On your wanted list"], L["this character"], function(id) return ns.Wanted.List()[id] ~= nil end,
    function(id, on) ns.Wanted.Set(id, on) end },
}

-- The mail line: which presets send it, or none; whose they are.
local function mailLine(id)
  local presets = IR.MailPresets(id)
  local said = #presets > 0 and ns.Format(L["Mail: preset {presets}"], { presets = table.concat(presets, ", ") }) or L["Mail: no preset takes it"]
  return said .. " · " .. L["the profile"]
end

-- The bag group line: the group, or none; whose it is.
local function groupLine(id)
  local group = IR.Group(id)
  return (group and ns.Format(L["Bag group: {name}"], { name = group }) or L["Bag group: none"]) .. " · " .. L["the profile"]
end

-- The price alert line: the price an alert rings at, or none; whose it is.
local function alertLine(id)
  local max = (ns.GetModule("AuctionHelper").AlertMax or function() end)(id)
  local said = max and ns.Format(L["Price alert at {money} or less"], { money = ns.AuctionPrices.Money(max) }) or L["Price alert: none"]
  return said .. " · " .. L["the account"]
end

-- The read-only lines, in order.
IR.LINES = { mailLine, groupLine, alertLine }

-- The warnings: each { whether two rules clash, what it says }.
IR.CLASHES = {
  { function(id) return onSellList(id) and stocked(id) ~= nil end, L["Sold and kept stocked: a merchant sells what Keep stocked buys back."] },
  { function(id) return onSellList(id) and #IR.MailPresets(id) > 0 end, L["Sold and mailed: a mail preset sends what your sell list sells."] },
  { function(id) return stocked(id) ~= nil and #IR.MailPresets(id) > 0 end, L["Kept stocked and mailed: a mail preset sends away what Keep stocked buys."] },
}

-- The warnings that apply to an item.
function IR.Clashes(id)
  local out = {}
  for _, clash in ipairs(IR.CLASHES) do
    if clash[1](id) then out[#out + 1] = clash[2] end
  end
  return out
end

-- The window --------------------------------------------------------------------------------------

-- A switch's caption: the list, its amount for Keep stocked, and whose it is.
local function caption(i, id)
  local s = IR.SWITCHES[i]
  local amount = i == 3 and stocked(id) and string.format(" (%d)", stocked(id)) or ""
  return s[1] .. amount .. " · " .. s[2]
end

-- Switch i, a row at y under the item: its click puts the item on that list or takes it off, then everything repaints.
local function switchRow(f, i, y)
  local s, width = IR.SWITCHES[i], IR.WIDTH - 2 * IR.PAD
  local r = W.Check(f, s[1], function() return f.id ~= nil and s[3](f.id) == true end, function(on) s[4](f.id, on) IR.Paint() end, width)
  r:SetPoint("TOPLEFT", IR.PAD, -y)
  f.switches[i] = r
end

-- A line of text at y, from the window's left inset to its right one.
local function line(f, y, color)
  local fs = T.Text(f:CreateFontString(nil, "OVERLAY"), "label", color)
  fs:SetPoint("TOPLEFT", IR.PAD, -y)
  fs:SetWidth(IR.WIDTH - 2 * IR.PAD)
  fs:SetJustifyH("LEFT")
  return fs
end

-- The item on the cursor becomes the window's item (a drop on the slot, or a click with one held).
function IR.TakeCursor()
  local kind, id = GetCursorInfo()
  id = kind == "item" and ns.PlainNumber(id) or nil
  if not id then return end
  ClearCursor()
  IR.Open(id)
end

-- The item's name beside its slot, shrunk to fit the room up to the window's edge.
local function itemName(f)
  local box = CreateFrame("Frame", nil, f)
  box:SetPoint("TOPLEFT", f.slot, "TOPRIGHT", T.SPACE.col, 0)
  box:SetPoint("BOTTOMRIGHT", f, "TOPRIGHT", -IR.PAD, -(ns.DIALOG.head + IR.SLOT))
  f.name = T.FitText(T.Text(box:CreateFontString(nil, "OVERLAY"), "heading", "text"), box, 0)
end

-- The item's slot (an item dropped on it takes its place) and its name beside it.
local function itemSlot(f)
  f.slot = T.Slot(CreateFrame("Button", nil, f))
  f.slot:SetSize(IR.SLOT, IR.SLOT)
  f.slot:SetPoint("TOPLEFT", IR.PAD, -ns.DIALOG.head)
  f.slot:SetScript("OnReceiveDrag", ns.Guard("drop on item rules slot", IR.TakeCursor))
  f.slot:SetScript("OnClick", ns.Guard("click item rules slot", IR.TakeCursor))
  f.icon = T.Crop(f.slot:CreateTexture(nil, "ARTWORK"))
  f.icon:SetAllPoints()
  itemName(f)
end

-- The rows under the item: the five switches, then the three lines, then the warnings (as many as there are).
local function rows(f)
  local y = ns.DIALOG.head + IR.SLOT + T.SPACE.gap
  for i = 1, #IR.SWITCHES do switchRow(f, i, y) y = y + W.ROW_HEIGHT end
  for i = 1, #IR.LINES do f.lines[i] = ns.SingleLine(line(f, y + T.SPACE.tight, "text2")) y = y + IR.LINE end
  f.warnTop = y + T.SPACE.gap
end

-- Builds the window once: a dialog (its X and Escape close it) with Done at the bottom right.
local function build()
  local f = ns.Dialog("Vanguard_ItemRules", IR.WIDTH, 300, L["Item rules"])
  f.switches, f.lines, f.warnings = {}, {}, {}
  itemSlot(f)
  rows(f)
  f.done = W.Primary(f, L["Done"], function() f:Hide() end)
  f.done:SetPoint("BOTTOMRIGHT", -IR.PAD, IR.PAD)
  return f
end

-- Warning i, made when first needed.
local function warning(f, i)
  f.warnings[i] = f.warnings[i] or line(f, 0, "warn")
  return f.warnings[i]
end

-- Paints the warnings under the lines (hiding the ones not needed) and sizes the window to them.
local function paintWarnings(f, clashes)
  local y = f.warnTop
  for i = 1, math.max(#clashes, #f.warnings) do
    local fs = warning(f, i)
    fs:SetShown(clashes[i] ~= nil)
    fs:SetPoint("TOPLEFT", IR.PAD, -y)
    fs:SetText(clashes[i] or "")
    if clashes[i] then y = y + math.ceil(fs:GetStringHeight()) + T.SPACE.tight end
  end
  f:SetHeight(y + T.SPACE.gap + T.BUTTON_H + IR.PAD)
end

-- Paints the window for its item: icon, name, the switches (their captions and states), the lines and the warnings.
function IR.Paint()
  local f, id = IR.frame, IR.frame.id
  f.icon:SetTexture(ns.CallIf(C_Item, "GetItemIconByID", id))
  f.name:SetText(ns.ItemName(id))
  for i, r in ipairs(f.switches) do r.label:SetText(caption(i, id)) r:Refresh() end
  for i, fs in ipairs(f.lines) do fs:SetText(IR.LINES[i](id)) end
  paintWarnings(f, IR.Clashes(id))
end

-- Opens the window on an item (its ID), built on first use.
function IR.Open(id)
  IR.frame = IR.frame or build()
  IR.frame.id = id
  IR.Paint()
  IR.frame:Show()
end

-- The bag's Groups menu row: the rules of the item on the cursor (it goes back to its slot), or how to use it.
function IR.OpenHeld()
  local kind, id = GetCursorInfo()
  id = kind == "item" and ns.PlainNumber(id) or nil
  if not id then return ns.Chat(L["Pick up an item in your bags first, then Rules for held item."]) end
  ClearCursor()
  IR.Open(id)
end

-- /vg rules <item>: the window on an item (a link or its ID), or how to ask.
function IR.Command(rest)
  local id = tonumber((rest or ""):match("item:(%d+)") or (rest or ""):match("^%s*(%d+)%s*$"))
  if not id then return ns.Chat(L["Usage: /vg rules <shift-click an item>"]) end
  IR.Open(id)
end
