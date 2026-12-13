-- Auction helper, crafting costs: beside the game's profession window, a
-- Vanguard panel prices the recipe on display from the auction prices
-- (Modules/AuctionPrices.lua): each reagent's cost (its count x its worth:
-- the market value on the day it was last seen, else its cheapest price,
-- AP.Worth), what they come to, what the crafted item fetches (its worth x
-- the average number made) and the profit, before the house's cut. Add
-- reagents raises Keep stocked (Errands' stockList, /vg stock) to what the
-- crafts typed beside it need, so a merchant who sells one tops you up, and
-- makes the Restock shopping list of what's short (Modules/AuctionRestock.lua).
--
-- On Forever the profession window is Blizzard_Professions (the modern one:
-- TRADE_SKILL_SHOW opens ProfessionsFrame), whose crafting page's recipe form
-- (ProfessionsFrame.CraftingPage.SchematicForm) is given each recipe it shows
-- through its Init(recipeInfo); the recipe's reagents and output come from
-- C_TradeSkillUI.GetRecipeSchematic. Nothing here writes into the game's
-- frames: the panel only anchors beside the window, and the only hooks are
-- post-hooks (the form's Init, OnShow and OnHide). Every count goes through
-- ns.PlainNumber before arithmetic.

local ADDON, ns = ...
local L = ns.L

local T, W, AP = ns.Theme, ns.Widgets, ns.AuctionPrices
local AH = ns.GetModule("AuctionHelper")

local CR = {}
AH.Crafting = CR

-- The panel shows unless switched off (Town and gear: Auction house).
AH.defaults.crafting = true

-- The panel's width (room for a reagent's name beside its count and price), padding (a card's inset,
-- T.SPACE.gap), row height (reagents: the shop's rows, AH.ROW_H) and line height (totals); its gap from the
-- window, wide enough to clear the window's side tabs; where the reagent rows start (under the heading).
CR.WIDTH, CR.PAD, CR.ROW, CR.LINE, CR.GAP, CR.TOP = 280, T.SPACE.gap, AH.ROW_H, 18, 52, -30
-- Reagent rows built at first (vanilla recipes have up to six reagents); a recipe with more adds rows as it is painted.
CR.ROWS = 8
-- Enum.CraftingReagentType.Basic (ProfessionConstantsDocumentation.lua), for a client without the Enum.
CR.BASIC = 1
-- Crafts one Add reagents or /vg craft add takes at most (a typo or "1e999" stays a sane count).
CR.MAX_CRAFTS = 999
-- The total lines, by key and label.
CR.LINES = { { "cost", L["Reagents"] }, { "worth", L["Sells for"] }, { "profit", L["Profit"] }, { "next", L["Cheapest next point"] } }

-- Reading the recipe -------------------------------------------------------------------------

-- The item IDs of every quality rank a slot takes (Retail lists one reagent per rank; Forever has one).
local function slotIDs(slot)
  local ids = {}
  for _, r in ipairs(slot.reagents or {}) do
    local id = ns.PlainTable(r) and ns.PlainNumber(r.itemID)
    if id then ids[#ids + 1] = id end
  end
  return ids
end

-- A recipe's basic reagents, as { id (the first rank you can read), ids (every rank), qty } per slot (optional and finishing
-- reagents, a currency and a hidden count are left out).
local function reagents(schematic)
  local out, basic = {}, (Enum.CraftingReagentType or {}).Basic or CR.BASIC
  for _, slot in ipairs(schematic.reagentSlotSchematics or {}) do
    local ids, qty = slotIDs(slot), ns.PlainNumber(slot.quantityRequired)
    if ns.PlainNumber(slot.reagentType) == basic and ids[1] and qty and qty > 0 then out[#out + 1] = { id = ids[1], ids = ids, qty = qty } end
  end
  return out
end

-- Prices a reagent (r.cost: its count x its worth, nil when it has no price) into the recipe's
-- total, or counts it unpriced.
local function price(data, r)
  local worth = AP.Worth(r.id)
  r.cost = worth and worth * r.qty
  if r.cost then data.cost = data.cost + r.cost else data.unpriced = data.unpriced + 1 end
end

-- The average number a recipe makes (quantityMin to quantityMax; 1 for a count the client hides).
local function made(schematic)
  return ((ns.PlainNumber(schematic.quantityMin) or 1) + (ns.PlainNumber(schematic.quantityMax) or 1)) / 2
end

-- A recipe priced: { name, output (its item ID; nil for an enchant), reagents = { { id, qty, cost } },
-- cost (the priced reagents' total), unpriced (how many have no price), worth (what the items made
-- fetch; nil without a price) }; nil when the client has no schematic for it.
function CR.Read(recipeID)
  local get = type(C_TradeSkillUI) == "table" and C_TradeSkillUI.GetRecipeSchematic
  local s = type(get) == "function" and get(recipeID, false)
  if type(s) ~= "table" then return nil end
  local data = { name = s.name, output = ns.PlainNumber(s.outputItemID), reagents = reagents(s), cost = 0, unpriced = 0 }
  for _, r in ipairs(data.reagents) do price(data, r) end
  local worth = data.output and AP.Worth(data.output)
  data.worth = worth and math.floor(worth * made(s))
  return data
end

-- The panel ----------------------------------------------------------------------------------

-- An item's name and icon, as the client has them (else "item 123" and the unknown icon).
local function itemLook(id)
  local name, _, _, _, _, _, _, _, _, icon = C_Item.GetItemInfo(id)
  return name or ns.Format(L["item {id}"], { id = id }), icon or AH.UNKNOWN_ICON
end

-- A reagent's row: its icon and name, "x2", and its cost ("no price" in muted).
local function paintReagent(r, reagent)
  r:SetShown(reagent ~= nil)
  if not reagent then return end
  local name, icon = itemLook(reagent.id)
  r.icon:SetTexture(icon)
  r.name:SetText(name)
  r.qty:SetText(ns.Format(L["x {count}"], { count = reagent.qty }))
  r.price:SetText(reagent.cost and AP.Money(reagent.cost) or L["no price"])
  T.Color(r.price, reagent.cost and "gold" or "muted")
end

-- The cheapest next skill point's value (Modules/CraftQueue.lua, CQ.NextPoint): "~12s" in gold, else "none known".
local function nextText()
  CR.next = ns.GetModule("CraftQueue").NextPoint()
  if not CR.next then return L["none known"], "muted" end
  return ns.Format(L["~{money}"], { money = AP.Money(CR.next.cost) }), "gold"
end

-- A total line's value and colour: copper in gold (the profit in good or bad), else what's missing in muted.
local function totalText(data, key)
  if key == "next" then return nextText() end
  local someUnpriced = data.unpriced > 0
  if key == "cost" then return someUnpriced and ns.Format(L["at least {money}"], { money = AP.Money(data.cost) }) or AP.Money(data.cost), someUnpriced and "muted" or "gold" end
  if key == "worth" then return data.worth and AP.Money(data.worth) or (data.output and L["no price"] or L["nothing to sell"]), data.worth and "gold" or "muted" end
  if not data.worth or someUnpriced then return L["needs every price"], "muted" end
  local profit = data.worth - data.cost
  return AP.Money(profit), profit < 0 and "bad" or "good"
end

-- The total lines under the reagent rows (n of them shown), and the panel's height to fit.
local function paintTotals(f, data, n)
  local y = CR.TOP - n * CR.ROW - T.SPACE.tight
  for i, l in ipairs(f.lines) do
    local text, color = totalText(data, l.key)
    l.label:SetPoint("TOPLEFT", CR.PAD, y - (i - 1) * CR.LINE)
    l.value:SetText(text)
    T.Color(l.value, color)
  end
  f:SetHeight(-y + #f.lines * CR.LINE + T.SPACE.gap + T.BUTTON_H + CR.PAD)
end

-- Reagent row i: the shop's row parts (icon, name, count, price), CR.ROW tall from CR.TOP.
local function reagentRow(f, i)
  local r = CreateFrame("Frame", nil, f)
  r:SetHeight(CR.ROW)
  r:SetPoint("TOPLEFT", CR.PAD, CR.TOP - (i - 1) * CR.ROW)
  r:SetPoint("TOPRIGHT", -CR.PAD, CR.TOP - (i - 1) * CR.ROW)
  AH.RowParts(r)
  return r
end

-- Builds the rows a recipe with more reagents than the panel has rows needs, so the rows and the totals agree.
local function growRows(f, count)
  for i = #f.rows + 1, count do f.rows[i] = reagentRow(f, i) end
end

-- The reagent rows (one per reagent) and the totals under them.
local function paintReagents(f, data)
  growRows(f, #data.reagents)
  for i, r in ipairs(f.rows) do paintReagent(r, data.reagents[i]) end
  paintTotals(f, data, #data.reagents)
end

-- Paints the panel for the recipe on display, and shows it while the recipe form shows and the
-- switch is on; hidden for a recipe the client gives no schematic for.
function CR.Paint()
  local form = CR.Form()
  local data = AH.settings and AH.settings.crafting and CR.recipe and form and form:IsVisible() and CR.Read(CR.recipe) or nil
  if CR.frame then CR.frame:SetShown(data ~= nil) end
  if not data then return end
  local f = CR.Place(CR.frame or CR.Build())
  CR.data = data
  f.title:SetText(data.name or L["Crafting cost"])
  paintReagents(f, data)
  f:Show()
end

-- The panel painted again after its switch changed in the options (Town and gear), so it shows or hides at once.
function AH.PaintCrafting()
  CR.Paint()
end

-- Add reagents -------------------------------------------------------------------------------

-- How many crafts a typed count asks for: a whole number from 1 to CR.MAX_CRAFTS (1 for anything else;
-- max before min, so nan is 1).
function CR.Crafts(text)
  return math.min(CR.MAX_CRAFTS, math.max(1, math.floor(tonumber(text or "") or 1)))
end

-- How many of a reagent you hold the way the game counts it for a craft: Retail through ItemUtil (bags, reagent bank and
-- warband bank), Forever in the bags and bank, as the Quest tracker counts a reagent.
local function held(id)
  if ns.IsForever() then return ns.PlainNumber(ns.CallIf(C_Item, "GetItemCount", id, true)) or 0 end
  return ns.PlainNumber(ns.CallIf(ItemUtil, "GetCraftingReagentCount", id)) or 0
end

-- How many of a reagent slot you hold across every quality rank (the game counts them all toward a craft).
---@param ids number[] the item IDs of every quality rank of the slot
---@return number
function CR.Held(ids)
  local have = 0
  for _, id in ipairs(ids) do have = have + held(id) end
  return have
end

-- The Keep-stocked goal (a count of one item in the bags) for a need of qty: qty less what the banks and the
-- slot's other ranks hold, so it is what Short of says is missing, and the full need when it all sits in the bags.
---@param id number the item to keep stocked
---@param ids number[] the item IDs of every quality rank of its slot
---@param qty number how many the crafts need
---@return number
function CR.StockGoal(id, ids, qty)
  local carried = ns.PlainNumber(ns.CallIf(C_Item, "GetItemCount", id)) or 0
  return qty - (CR.Held(ids) - carried)
end

-- Raises each reagent still short to its Keep-stocked goal for n crafts (a larger count stays); the
-- reagents raised as chat text, "Linen Cloth x10, Coarse Thread x5", empty when you hold them all.
local function keepStocked(list, data, n)
  local out = {}
  for _, r in ipairs(data.reagents) do
    local goal = CR.StockGoal(r.id, r.ids, r.qty * n)
    if goal > 0 then
      list[r.id] = math.max(list[r.id] or 0, goal)
      out[#out + 1] = string.format("%s x%d", (itemLook(r.id)), list[r.id])
    end
  end
  return table.concat(out, ", ")
end

-- Add reagents: what the crafts typed still need in your bags joins Keep stocked, then the Restock list is
-- made of what's short (and searched at the auction house).
function CR.AddReagents()
  local data, ER = CR.data, ns.GetModule("Errands")
  if not ER.settings then return ns.Chat(L["Keep stocked is part of Errands, which is off (/vg > Modules)."]) end
  local n = CR.Crafts(CR.frame.crafts:GetText())
  local raised = keepStocked(ER.StockList(), data, n)
  local recipe = data.name or L["this recipe"]
  local line = L["Keep stocked for {count} x {recipe}: {reagents}."]
  ns.Chat(raised == "" and L["You have every reagent."] or ns.Format(line, { count = n, recipe = recipe, reagents = raised }))
  ER.StockWindow.Refresh()
  AH.Restock()
end

-- Building -----------------------------------------------------------------------------------

-- The cheapest next point's tooltip lines: the recipe and what a point costs (an estimate, and why), and the click.
local function nextLines(tt)
  local r, g, b = T.RGB("text2")
  if not CR.next then return tt:AddLine(L["No recipe you know can raise your skill at your prices."], r, g, b, true) end
  tt:AddLine(ns.Format(L["{recipe}: ~{money} a point"], { recipe = CR.next.name, money = AP.Money(CR.next.cost) }), T.RGB("text"))
  tt:AddLine(L["An estimate: the game gives only the recipe's colour."], r, g, b, true)
  if ns.GetModule("CraftQueue").Active() then tt:AddLine(L["Click: queue it"], r, g, b) end
end

-- The cheapest next point's tooltip, beside its line.
local function nextTip(hit)
  GameTooltip:SetOwner(hit, "ANCHOR_RIGHT")
  GameTooltip:SetText(L["Cheapest next point"], T.RGB("text"))
  nextLines(GameTooltip)
  GameTooltip:Show()
end

-- A click on the cheapest next point: one craft of its recipe joins the craft queue (while the queue is on).
local function queueNext()
  local CQ = ns.GetModule("CraftQueue")
  if CR.next and CQ.Active() then CQ.Add(CR.next.id, 1, CR.next.name) end
end

-- The cheapest next point's hit area across its line: the tooltip, and the click that queues it.
local function nextHit(f, l)
  local hit = CreateFrame("Button", nil, f)
  hit:SetPoint("TOPLEFT", l.label, "TOPLEFT")
  hit:SetPoint("BOTTOMRIGHT", l.value, "BOTTOMRIGHT")
  hit:SetScript("OnEnter", ns.Guard("crafting next point tip", nextTip))
  hit:SetScript("OnLeave", ns.Guard("crafting next point tip", function() GameTooltip:Hide() end))
  hit:SetScript("OnClick", ns.Guard("click crafting next point", queueNext))
  l.hit = hit
end

-- A total line: its label in text2 (placed by paintTotals) and its value at the panel's right; the cheapest next
-- point's line gets its hit area.
local function totalLine(f, line)
  local l = { key = line[1], label = T.Text(f:CreateFontString(nil, "OVERLAY"), "label", "text2") }
  l.label:SetText(line[2])
  l.value = T.Text(f:CreateFontString(nil, "OVERLAY"), "number", "gold")
  l.value:SetPoint("RIGHT", f, "RIGHT", -CR.PAD, 0)
  l.value:SetPoint("TOP", l.label, "TOP", 0, 0)
  if l.key == "next" then nextHit(f, l) end
  return l
end

-- The bottom line: "Crafts" and its box (1 to start), and Add reagents.
local function addControls(f)
  f.add = W.Button(f, L["Add reagents"], function() CR.AddReagents() end, 120)
  f.add:SetPoint("BOTTOMRIGHT", -CR.PAD, CR.PAD)
  f.add:SetHeight(T.CONTROL_H)
  f.crafts = W.CentreNumber(W.Input(f, 44))
  f.crafts:SetPoint("RIGHT", f.add, "LEFT", -T.SPACE.gap, 0)
  f.crafts:SetText("1")
  f.craftsLabel = T.Text(f:CreateFontString(nil, "OVERLAY"), "label", "text2")
  f.craftsLabel:SetPoint("RIGHT", f.crafts, "LEFT", -T.SPACE.tight, 0)
  f.craftsLabel:SetText(L["Crafts"])
end

-- The panel's heading: a card's title (ns.WindowTitle kind "card") holding the recipe's name, on one line
-- across the panel; the panel stays on the screen.
local function heading(f)
  f:SetClampedToScreen(true)
  ns.WindowTitle(f, L["Crafting cost"], { kind = "card" })
  f.title:SetWidth(CR.WIDTH - 2 * CR.PAD)
  f.title:SetWordWrap(false)
end

-- The profession window's left and right edges in UIParent's units (its own scale taken out).
local function windowEdges()
  local scale = ProfessionsFrame:GetEffectiveScale() / UIParent:GetEffectiveScale()
  return (ProfessionsFrame:GetLeft() or 0) * scale, (ProfessionsFrame:GetRight() or 0) * scale
end

-- Places the panel right of the profession window, past its side tabs; when that runs past the screen's right
-- edge and the room left of the window holds the panel, left of the window instead. Otherwise it stays at the
-- right (the screen's clamp keeps it on the screen). Again each time it is painted: the window may have moved.
-- Its top is level with the top of the window's own panel, which reaches T.Padding past the window, and on the
-- left it stays clear of that panel's side. Returns the panel.
function CR.Place(f)
  local left, right = windowEdges()
  local pad = T.Padding(ProfessionsFrame)
  local atRight = right + CR.GAP + CR.WIDTH <= (UIParent:GetRight() or UIParent:GetWidth())
  f:ClearAllPoints()
  if atRight or left - T.SPACE.gap - CR.WIDTH < 0 then
    f:SetPoint("TOPLEFT", ProfessionsFrame, "TOPRIGHT", CR.GAP, pad)
  else
    f:SetPoint("TOPRIGHT", ProfessionsFrame, "TOPLEFT", -(T.SPACE.gap + pad), pad)
  end
  return f
end

-- The panel, built the first time a recipe is priced (placed by CR.Place), with the recipe's name,
-- a row per reagent (CR.ROWS at most), the totals and Add reagents.
function CR.Build()
  local f = T.Panel(CreateFrame("Frame", "Vanguard_CraftingPanel", UIParent), { shadow = true })
  f:EnableMouse(true)
  f:SetWidth(CR.WIDTH)
  heading(f)
  f.rows, f.lines = {}, {}
  for i = 1, CR.ROWS do f.rows[i] = reagentRow(f, i) end
  for i, line in ipairs(CR.LINES) do f.lines[i] = totalLine(f, line) end
  addControls(f)
  CR.frame = f
  return f
end

-- Hooking the window -------------------------------------------------------------------------

-- The profession window's recipe form, once the game has loaded the window (nil before).
function CR.Form()
  local page = type(_G.ProfessionsFrame) == "table" and ProfessionsFrame.CraftingPage
  local form = type(page) == "table" and page.SchematicForm
  if type(form) == "table" then return form end
end

-- Post-hooks the recipe form, once: a recipe shown (Init) is priced, the form showing paints the
-- panel again, and the form hiding (another tab, or the window closed) hides it.
function CR.Hook()
  local form = CR.Form()
  if CR.hooked or not form or type(form.Init) ~= "function" then return end
  CR.hooked = true
  hooksecurefunc(form, "Init", ns.Guard("hook Init", function(_, info) CR.recipe = type(info) == "table" and ns.PlainNumber(info.recipeID) or nil CR.Paint() end))
  form:HookScript("OnShow", ns.Guard("hook form OnShow", function() CR.Paint() end))
  form:HookScript("OnHide", ns.Guard("hook form OnHide", function() if CR.frame then CR.frame:Hide() end end))
end

-- The window's part of the game loads: the form is hooked while the Auction helper is on (the Craft queue hooks it too).
ns.On("ADDON_LOADED", function(_, name) if name == "Blizzard_Professions" and AH.settings then CR.Hook() end end)
-- A profession opens: the same, should the window have loaded before the helper started.
ns.On("TRADE_SKILL_SHOW", function() if AH.settings then CR.Hook() end end)
-- The profession window closed: the panel goes with it.
ns.On("TRADE_SKILL_CLOSE", function() if CR.frame then CR.frame:Hide() end end)
-- Whether an item is what the recipe displayed makes or one of its reagents (any rank).
local function usesItem(data, id)
  if data.output == id then return true end
  for _, r in ipairs(data.reagents) do
    for _, rank in ipairs(r.ids) do
      if rank == id then return true end
    end
  end
  return false
end

-- An item's info came in: the panel shown for a recipe that uses it is painted again, once for a burst
-- of them, so its "item 123" row gets the name and icon.
local function onItemInfo(_, id, success)
  if not (success and CR.frame and CR.frame:IsShown() and CR.data and usesItem(CR.data, id)) then return end
  ns.Soon("crafting item info", CR.Paint)
end

-- The helper's events for the panel (on: the helper's scope).
function AH.ListenCrafting(on)
  on("GET_ITEM_INFO_RECEIVED", onItemInfo)
end
-- New prices repaint the panel while it shows.
AP.OnChange(function() if CR.frame and CR.frame:IsShown() then CR.Paint() end end)
