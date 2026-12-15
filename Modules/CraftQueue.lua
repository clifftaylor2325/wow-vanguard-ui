-- Crafting queue (off until you switch it on): a list of crafts you mean to make (each character's
-- own, whatever profile it uses), a tracker for profession cooldowns, and a ranking of the recipes that pay best, all
-- from the costs the Auction helper already works out (Modules/AuctionCrafting.lua).
--   * /vg craft add [n]   queues n crafts (1 by default) of the recipe on display in the profession window;
--   * /vg craft           lists the queue, with the reagents it still needs (bags and banks, as the game counts them for a craft);
--   * /vg craft next      opens the first recipe in the profession window and says how many to make; you set that count in
--     the game's own box (Vanguard never writes it) and press Create (the cost panel's Crafts box takes it too);
--   * /vg craft stock     raises Keep stocked to what the queue still needs in your bags (less what the banks and
--                         other ranks hold) and makes the Restock list (you buy);
--   * /vg craft cd        profession cooldowns of your characters, and when each is ready;
--   * /vg craft top       the recipes you know that pay best per craft and per hour, from the prices;
--   * /vg craft done|clear  takes the first craft off, or empties the queue.
--   * a small panel beside the profession window lists the queue (the count and recipe of each, what is short, a
--     button to take one off, Add to queue, Next and Clear), so none of it needs a command.
-- The recipe on display is tracked by the form hook in AuctionCrafting.lua, which this module also
-- installs, so the queue works with the Auction helper off.
-- Forever documents neither a recipe list nor a recipe cooldown call: where the client lacks them, the
-- recipes met (on display, queued, or with a cooldown noted) are read, and a cooldown is the recipe
-- spell's own (C_Spell). That part is unverified in the game. WoW Retail documents neither call either, but its own
-- profession window reads the recipe cooldown, so on Retail the same calls are read wherever the client has them.
-- Nothing is bought, posted or crafted for you: each step is prepared and the click stays yours. A
-- craft you finish (your own cast of the recipe's spell, out of combat) comes off the queue.

local ADDON, ns = ...
local L = ns.L

local T, W = ns.Theme, ns.Widgets
local AH = ns.GetModule("AuctionHelper")
local AP, CR = ns.AuctionPrices, AH.Crafting

local CQ = ns.Module("CraftQueue", { defaults = { on = false, secs = 6 }, live = true })

-- Whether the queue works now: the module runs and its own switch (Town and gear -> Craft queue) is on.
function CQ.Active()
  return CQ.scope ~= nil and CQ.scope:Running() and CQ.settings ~= nil and CQ.settings.on == true
end

-- The seconds a craft takes, as the Craft queue slider allows (Core/OptionsTown.lua).
CQ.PACE = { min = 1, max = 60, default = 6 }

-- The seconds per craft in use: the setting kept inside CQ.PACE, since a crafted or hand-edited profile can hold any number (0 would divide by zero).
function CQ.Pace()
  local secs = tonumber(CQ.settings.secs) or CQ.PACE.default
  return math.max(CQ.PACE.min, math.min(CQ.PACE.max, secs))
end

-- The most recipes read for a ranking or a cooldown scan, and how many lines the ranking prints.
CQ.SCAN, CQ.TOP = 300, 5

-- The table saved at t[key], made anew when the file holds none or something else (a hand-edited file).
local function savedTable(t, key)
  t[key] = type(t[key]) == "table" and t[key] or {}
  return t[key]
end

-- This character's key, and its noted cooldowns (by recipe, { name, ready }) in the account's file.
local function myCooldowns()
  local key = ns.SettingsGuard.CharKey() or "?"
  return savedTable(savedTable(VanguardDB, "craftCooldowns"), key)
end

-- This character's part of the saved data, kept out of the profiles so a profile switch (a spec's too) never
-- hides it: its queue (entries { id, n, name }), its own (VanguardCharDB), and its cooldowns, kept for the
-- account (VanguardDB) so /vg craft cd lists every character's.
function CQ.Mine()
  return { queue = savedTable(VanguardCharDB, "craftQueue"), cooldowns = myCooldowns() }
end

-- Now in seconds (the clock a cooldown is kept in).
local function now()
  return ns.PlainNumber(time()) or 0
end

-- The recipes Vanguard knows of without the profession window's list: the one on display, the queue's, and those with a cooldown noted.
local function knownIDs()
  local mine, out, seen = CQ.Mine(), {}, {}
  -- Adds the recipe to the list once.
  local function add(id) if id and not seen[id] then seen[id], out[#out + 1] = true, id end end
  add(CR.recipe)
  for _, e in ipairs(mine.queue) do add(e.id) end
  for id in pairs(mine.cooldowns) do add(id) end
  return out
end

-- The profession window's recipe list call, or nil where the client lacks it (Forever documents none).
local function listCall()
  local get = type(C_TradeSkillUI) == "table" and C_TradeSkillUI.GetAllRecipeIDs
  return type(get) == "function" and get or nil
end

-- The profession window's recipe IDs, as many as the scan reads. Where the client has no list call,
-- the recipes Vanguard has met (knownIDs) stand in.
local function recipeIDs()
  local get = listCall()
  local ids = get and get()
  return { unpack(type(ids) == "table" and ids or knownIDs(), 1, CQ.SCAN) }
end

-- The queue ----------------------------------------------------------------------------------

-- A queued recipe's name ("recipe 123" while the client hasn't it).
local function recipeName(e)
  return e.name or ns.Format(L["recipe {id}"], { id = e.id })
end

-- The queue's entry for a recipe, or nil.
local function entryFor(queue, id)
  for _, e in ipairs(queue) do
    if e.id == id then return e end
  end
end

-- Queues n crafts of a recipe (joining the entry it has) and says so.
function CQ.Add(id, n, name)
  local queue = CQ.Mine().queue
  local entry = entryFor(queue, id)
  if not entry then entry = { id = id, n = 0, name = name } queue[#queue + 1] = entry end
  entry.n = entry.n + n
  ns.Chat(ns.Format(L["Queued: {count} x {recipe} ({queued} in the queue)."], { count = entry.n, recipe = recipeName(entry), queued = #queue }))
  CQ.Repaint()
end

-- /vg craft add [n]: queues the recipe on display.
function CQ.AddShown(arg)
  local id, n = CR.recipe, CR.Crafts(arg)
  if not id or not CR.Form() or not CR.Form():IsVisible() then return ns.Chat(L["Open a recipe in the profession window first, then /vg craft add [number]."]) end
  local data = CR.Read(id)
  CQ.Add(id, n, data and data.name)
end

-- The reagents the queue needs, by first-rank item ID: a count each, and the IDs of every quality rank that serves.
local function needs()
  local total, ranks = {}, {}
  for _, e in ipairs(CQ.Mine().queue) do
    for _, r in ipairs((CR.Read(e.id) or { reagents = {} }).reagents) do
      total[r.id], ranks[r.id] = (total[r.id] or 0) + r.qty * e.n, r.ids
    end
  end
  return total, ranks
end

-- The queue's reagent needs, for the bank run (Modules/ErrandsBank.lua).
CQ.Needs = needs

-- The reagents still short of what the queue needs: { id, short } in item order.
function CQ.Short()
  local out = {}
  local total, ranks = needs()
  for id, qty in pairs(total) do
    local have = CR.Held(ranks[id])
    if have < qty then out[#out + 1] = { id = id, short = qty - have } end
  end
  table.sort(out, function(a, b) return a.id < b.id end)
  return out
end

-- The reagents still short as one line ("Short of: Linen x6."), or that you have them all.
function CQ.ShortText()
  local short = {}
  local itemName = ns.GetModule("Errands").ItemName
  for _, s in ipairs(CQ.Short()) do short[#short + 1] = string.format("%s x%d", itemName(s.id), s.short) end
  return #short == 0 and L["You have every reagent."] or ns.Format(L["Short of: {reagents}."], { reagents = table.concat(short, ", ") })
end

-- /vg craft: the queue and what it is short of.
function CQ.List()
  local queue = CQ.Mine().queue
  if #queue == 0 then return ns.Chat(L["The craft queue is empty. Open a recipe in the profession window and /vg craft add."]) end
  for i, e in ipairs(queue) do ns.Chat(string.format("%d. %d x %s", i, e.n, recipeName(e))) end
  ns.Chat(CQ.ShortText())
end

-- How many crafts the queue holds in all (each entry counts its n).
local function craftsLeft(queue)
  local total = 0
  for _, e in ipairs(queue) do total = total + e.n end
  return total
end

-- Takes one craft off the first entry (the whole entry when it is the last craft); says what is left.
function CQ.Done(id)
  local queue = CQ.Mine().queue
  local entry = queue[1]
  if not entry or (id and entry.id ~= id) then return end
  entry.n = entry.n - 1
  if entry.n <= 0 then table.remove(queue, 1) end
  local left = craftsLeft(queue)
  local line = left == 1 and L["Crafted {recipe}. 1 craft left in the queue."] or L["Crafted {recipe}. {count} crafts left in the queue."]
  ns.Chat(ns.Format(line, { recipe = entry.name or L["a recipe"], count = left }))
  CQ.Repaint()
end

-- /vg craft next: the first recipe opened in the profession window, its count told in chat and put in the cost panel's
-- Crafts box (not the game's own count box, which only the player sets).
function CQ.Next()
  local e = CQ.Mine().queue[1]
  if not e then return ns.Chat(L["The craft queue is empty."]) end
  local open = type(C_TradeSkillUI) == "table" and C_TradeSkillUI.OpenRecipe
  if type(open) == "function" then open(e.id) end
  if CR.frame then CR.frame.crafts:SetText(tostring(e.n)) end
  ns.Chat(ns.Format(L["Next: {count} x {recipe}. Set the count in the profession window, then press Create."], { count = e.n, recipe = recipeName(e) }))
end

-- Keep stocked list raised to what the queue needs of each reagent in your bags, less what the banks and its
-- other quality ranks hold (the count Short uses), so the two commands agree.
local function raiseStock(list)
  local total, ranks = needs()
  for id, qty in pairs(total) do
    local want = CR.StockGoal(id, ranks[id], qty)
    if want > 0 then list[id] = math.max(list[id] or 0, want) end
  end
end

-- /vg craft stock: Keep stocked raised to what the queue needs, then the Restock list (a shopping list of the
-- Auction helper's, so only while that is on, as /vg ah restock and Instance prep's Buy list check too).
function CQ.Stock()
  local ER = ns.GetModule("Errands")
  if not ER.settings then return ns.Chat(L["Keep stocked is part of Errands, which is off (/vg > Modules)."]) end
  local list = ER.StockList()
  raiseStock(list)
  ER.StockWindow.Refresh()
  ns.Chat(L["Keep stocked now covers the queue."])
  if not AH.settings then return ns.Chat(L["The auction helper is off (/vg > Modules)."]) end
  AH.Restock()
end

-- Cooldowns ----------------------------------------------------------------------------------

-- Seconds left on a recipe's spell cooldown (C_Spell, which Forever documents); 0 for none, the global cooldown, or values the client hides.
local function spellCooldownOf(id)
  local get = type(C_Spell) == "table" and C_Spell.GetSpellCooldown
  local info = type(get) == "function" and get(id)
  if type(info) ~= "table" or ns.IsSecret(info) or (not ns.IsSecret(info.isOnGCD) and info.isOnGCD == true) then return 0 end
  local start, length = ns.PlainNumber(info.startTime), ns.PlainNumber(info.duration)
  if not (start and length) or length <= 3 then return 0 end
  return math.max(0, start + length - GetTime())
end

-- A recipe's cooldown in seconds (0 for none or where the client can't say): the game's recipe cooldown where it has
-- one (0 while a charge is left, as the game's own check says: the time given is then the next charge's), else the
-- cooldown of the recipe's spell.
local function cooldownOf(id)
  local get = type(C_TradeSkillUI) == "table" and C_TradeSkillUI.GetRecipeCooldown
  if type(get) == "function" then
    local cooldown, _, charges = get(id)
    if (ns.PlainNumber(charges) or 0) > 0 then return 0 end
    return ns.PlainNumber(cooldown) or 0
  end
  return spellCooldownOf(id)
end

-- Whether a noted cooldown still has time to run (a hand-edited file may hold anything).
local function stillRunning(note)
  return type(note) == "table" and type(note.ready) == "number" and note.ready > now()
end

-- Notes the recipe's cooldown for this character (cleared when it has none, except a note still running for a
-- recipe that is not on display: the game may answer nothing for a profession that is not open). The schematic's
-- isRecraft argument is not optional on Forever, so it is passed, as the crafting panel does.
local function noteCooldown(cooldowns, id)
  local left = cooldownOf(id)
  if left <= 0 and id ~= CR.recipe and stillRunning(cooldowns[id]) then return end
  local s = C_TradeSkillUI.GetRecipeSchematic(id, false)
  cooldowns[id] = left > 0 and { name = type(s) == "table" and s.name or ns.Format(L["recipe {id}"], { id = id }), ready = now() + left } or nil
end

-- Reads the open profession's recipe cooldowns (out of combat, while the tracker is on). A recipe the client
-- cannot answer for (a call that throws) is skipped and the rest are still read.
function CQ.Scan()
  if not CQ.Active() or ns.InCombat() then return end
  local cooldowns = CQ.Mine().cooldowns
  for _, id in ipairs(recipeIDs()) do ns.Quiet("craft cooldown", noteCooldown, cooldowns, id) end
end

-- "ready", or how long is left, as "2h 5m", "3d 4h" or "<1m" (not "0m", which reads as ready).
local function remaining(seconds)
  if seconds <= 0 then return L["ready"] end
  if seconds < 60 then return L["<1m"] end
  local time = { days = math.floor(seconds / 86400), hours = math.floor(seconds % 86400 / 3600), minutes = math.floor(seconds % 3600 / 60) }
  if time.days > 0 then return ns.Format(L["{days}d {hours}h"], time) end
  return ns.Format(time.hours > 0 and L["{hours}h {minutes}m"] or L["{minutes}m"], time)
end

-- Orders cooldown rows by character, then by recipe name.
local function byCharThenName(a, b)
  if a.char ~= b.char then return a.char < b.char end
  return a.name < b.name
end

-- True for a noted cooldown with its name and time (a hand-edited file may hold anything).
local function goodCooldown(cd) return type(cd) == "table" and type(cd.name) == "string" and type(cd.ready) == "number" end

-- A character's noted cooldowns from the account's file, only the readable ones; none for anything else.
local function readableCooldowns(char, cooldowns)
  local out = {}
  if type(char) ~= "string" or type(cooldowns) ~= "table" then return out end
  for id, cd in pairs(cooldowns) do
    if goodCooldown(cd) then out[id] = cd end
  end
  return out
end

-- Every noted cooldown as { char, name, line }, sorted, because pairs order is undefined.
local function cooldownRows()
  local rows = {}
  for char, cooldowns in pairs(savedTable(VanguardDB, "craftCooldowns")) do
    for _, cd in pairs(readableCooldowns(char, cooldowns)) do
      local line = string.format("%s: %s, %s", char, cd.name, remaining(cd.ready - now()))
      rows[#rows + 1] = { char = char, name = cd.name, line = line }
    end
  end
  table.sort(rows, byCharThenName)
  return rows
end

-- /vg craft cd: every character's noted cooldowns and when each is ready.
function CQ.Cooldowns()
  if not listCall() then CQ.Scan() end
  local rows = cooldownRows()
  for _, row in ipairs(rows) do ns.Chat(row.line) end
  if #rows == 0 then ns.Chat(L["No profession cooldowns noted yet. Open a profession that has one and select its recipe."]) end
end

-- Ranking ------------------------------------------------------------------------------------

-- The recipes with every price known, as { name, profit }, best profit first (the profit of one craft, before the house's cut).
function CQ.Ranked()
  local out = {}
  for _, id in ipairs(recipeIDs()) do
    local d = CR.Read(id)
    if d and d.worth and d.unpriced == 0 then out[#out + 1] = { name = d.name or ns.Format(L["recipe {id}"], { id = id }), profit = d.worth - d.cost } end
  end
  table.sort(out, function(a, b) return a.profit > b.profit end)
  return out
end

-- Skill points a craft gives on average by the recipe's colour (Enum.TradeskillRelativeDifficulty: 0 orange, 1 yellow,
-- 2 green; grey gives none). An estimate: the client gives only the colour, not the chance.
CQ.POINTS = { [0] = 1, [1] = 0.75, [2] = 0.25 }

-- A recipe's skill points per craft, estimated (an orange one's own count of skill-ups), or nil when it can't raise
-- your skill, is not learned, or the client can't say (C_TradeSkillUI.GetRecipeInfo: canSkillUp, learned,
-- relativeDifficulty, numSkillUps).
local function pointsOf(id)
  local info = ns.PlainTable(ns.CallIf(C_TradeSkillUI, "GetRecipeInfo", id))
  if not (info and ns.IsTrue(info.canSkillUp)) or info.learned == false then return nil end
  local colour = ns.PlainNumber(info.relativeDifficulty)
  local points = colour and CQ.POINTS[colour]
  return points and points * (colour == 0 and math.max(1, ns.PlainNumber(info.numSkillUps) or 1) or 1)
end

-- The cheapest recipe you know that can still raise your skill, at your prices (every reagent priced), as
-- { id, name, cost (copper a point, rounded down) }; nil when none can.
function CQ.NextPoint()
  local best
  for _, id in ipairs(recipeIDs()) do
    local points = pointsOf(id)
    local d = points and CR.Read(id)
    local cost = d and d.unpriced == 0 and math.floor(d.cost / points)
    if cost and (not best or cost < best.cost) then best = { id = id, name = d.name or ns.Format(L["recipe {id}"], { id = id }), cost = cost } end
  end
  return best
end

-- /vg craft top: the best few, per craft and per hour at the pace set (seconds per craft).
function CQ.Top()
  local ranked = CQ.Ranked()
  if #ranked == 0 then return ns.Chat(L["Nothing to rank: open a profession, and the recipes need prices (visit the auction house)."]) end
  for i = 1, math.min(CQ.TOP, #ranked) do
    local r = ranked[i]
    local secs = CQ.Pace()
    local values = { rank = i, recipe = r.name, profit = AP.Money(r.profit), hourly = AP.Money(math.floor(r.profit * 3600 / secs)), secs = secs }
    ns.Chat(ns.Format(L["{rank}. {recipe}: {profit} a craft, {hourly} an hour at {secs}s a craft"], values))
  end
end

-- The panel ----------------------------------------------------------------------------------

-- The panel beside the profession window: its inset, how many queued recipes show before it scrolls, and the
-- width it shares with the crafting cost panel (so the two stack as one column).
CQ.PAD, CQ.ROWS, CQ.REMOVE_W = T.SPACE.gap, 5, 64
CQ.WIDTH = CR.WIDTH
-- The list's width: the panel less its inset each side and the room the scroll thumb takes at the right (inside the panel).
CQ.LIST_WIDTH = CQ.WIDTH - 2 * CQ.PAD - T.SPACE.col
-- The panel's height with a note of one line or none, and the room the note has above the buttons before it must
-- grow the panel (the gap under the list and above the buttons, less the note's own gap under the list: two lines).
CQ.BASE_HEIGHT = -CR.TOP + CQ.ROWS * T.ROW.height + 2 * T.SPACE.col + 2 * T.SPACE.gap + T.BUTTON_H
CQ.NOTE_ROOM = 2 * T.SPACE.col + T.SPACE.gap - T.SPACE.tight

-- Empties the queue (/vg craft clear and the panel's Clear).
function CQ.Clear()
  VanguardCharDB.craftQueue = {}
  ns.Chat(L["Craft queue emptied."])
  CQ.Repaint()
end

-- The panel's Clear asks first (the queue can't be got back), as Keep stocked's Clear list does, then empties it; an
-- empty queue has nothing to ask about.
function CQ.AskClear()
  if #CQ.Mine().queue == 0 then return end
  ns.Ask(L["Clear the craft queue?"], L["Clear"], CQ.Clear, nil, "danger")
end

-- Takes a whole entry off the queue (the panel's remove button).
function CQ.Remove(id)
  local queue = CQ.Mine().queue
  for i, e in ipairs(queue) do
    if e.id == id then table.remove(queue, i) break end
  end
  CQ.Repaint()
end

-- A queue row (W.Row: the list's hover wash): "3 x Linen Bag" and a remove button at its right.
local function makeRow(parent)
  local row = W.Row(parent, T.ROW.height, { width = CQ.LIST_WIDTH })
  row.text = T.Text(row:CreateFontString(nil, "OVERLAY"), "label", "text")
  row.text:SetPoint("LEFT", row, "LEFT", T.SPACE.tight, 0)
  row.remove = ns.WidenToLabel(W.Button(row, L["Remove"], function() CQ.Remove(row.entryID) end, CQ.REMOVE_W))
  row.remove:SetPoint("RIGHT", row, "RIGHT", 0, 0)
  row.text:SetPoint("RIGHT", row.remove, "LEFT", -T.SPACE.gap, 0)
  ns.SingleLine(row.text)
  return row
end

-- The rows, one per queued recipe, in the scroll view's content; the content is as tall as the rows.
local function paintRows(f, queue)
  f.rows.Reset()
  for i, e in ipairs(queue) do
    local row = f.rows.Next()
    row:SetPoint("TOPLEFT", f.list.child, "TOPLEFT", 0, -(i - 1) * T.ROW.height)
    row.entryID = e.id
    row.text:SetText(string.format("%d x %s", e.n, recipeName(e)))
    row:Show()
  end
  f.list:Fit(#queue * T.ROW.height)
end

-- The note under the rows: what the queue is short of, or that it is empty.
local function paintNote(f, queue)
  local empty = #queue == 0
  f.note:SetText(empty and L["Nothing queued. Pick a recipe, then Add to queue."] or CQ.ShortText())
  T.Color(f.note, empty and "muted" or "text2")
end

-- Whether the three buttons are wider than the panel's room, so Next and Clear sit in a row under Add to queue.
local function stacked(f)
  local widths = f.add:GetWidth() + f.next:GetWidth() + f.clear:GetWidth() + 2 * T.SPACE.tight
  return widths > CQ.WIDTH - 2 * CQ.PAD
end

-- Lays the buttons along the bottom, or in two rows (Add to queue above Next and Clear) when one row is too wide.
local function placeButtons(f)
  local two = stacked(f)
  f.add:ClearAllPoints()
  f.next:ClearAllPoints()
  f.add:SetPoint("BOTTOMLEFT", CQ.PAD, CQ.PAD + (two and T.BUTTON_H + T.SPACE.tight or 0))
  if two then f.next:SetPoint("BOTTOMLEFT", CQ.PAD, CQ.PAD) else f.next:SetPoint("LEFT", f.add, "RIGHT", T.SPACE.tight, 0) end
  f.rowsOfButtons = two and 2 or 1
end

-- Sizes the panel to its note and its rows of buttons: the base height plus what the note's wrapped lines need beyond
-- its room and a second row of buttons.
local function sizePanel(f)
  local note = math.max(0, math.ceil(f.note:GetStringHeight()) - CQ.NOTE_ROOM)
  f:SetHeight(CQ.BASE_HEIGHT + note + (f.rowsOfButtons - 1) * (T.BUTTON_H + T.SPACE.tight))
end

-- Paints the panel: the queue's rows and the note; Next and Clear work only while something is queued.
function CQ.Paint()
  local f, queue = CQ.frame, CQ.Mine().queue
  if not f then return end
  paintRows(f, queue)
  paintNote(f, queue)
  placeButtons(f)
  sizePanel(f)
  for _, b in ipairs({ f.next, f.clear }) do
    if #queue > 0 then b:Enable() else b:Disable() end
  end
end

-- Adds the recipe on display: one craft more each press (the count box of the cost panel is /vg craft add's).
function CQ.AddButton()
  CQ.AddShown("1")
end

-- The panel's bottom line: Add to queue, Next and Clear.
local function addButtons(f)
  f.add = ns.WidenToLabel(W.Button(f, L["Add to queue"], function() CQ.AddButton() end, 100))
  f.next = ns.WidenToLabel(W.Button(f, L["Next"], function() CQ.Next() end, 60))
  f.clear = ns.WidenToLabel(ns.DialogButton(f, L["Clear"], 60, "danger"))
  f.clear:SetScript("OnClick", ns.Guard("click Clear", CQ.AskClear))
  f.clear:SetPoint("LEFT", f.next, "RIGHT", T.SPACE.tight, 0)
  placeButtons(f)
end

-- The note's tooltip: where to get each reagent still short (Modules/WhereToGet.lua), at most WG.MOST of them.
local function shortTip(hit)
  local short, WG = CQ.Short(), ns.WhereToGet
  if #short == 0 then return end
  GameTooltip:SetOwner(hit, "ANCHOR_RIGHT")
  GameTooltip:SetText(L["Where to get it"])
  for i = 1, math.min(#short, WG.MOST) do WG.AddLines(GameTooltip, short[i].id, short[i].short) end
  GameTooltip:AddLine(L["Click: say it in chat, with the buttons."], T.RGB("muted"))
  GameTooltip:Show()
end

-- The note's hover and click area: its tooltip is the shortage ladder, a click says it in chat.
local function noteHit(f)
  local hit = CreateFrame("Button", nil, f)
  hit:SetAllPoints(f.note)
  f.noteHit = hit
  hit:SetScript("OnEnter", ns.Guard("hover craft queue short", shortTip))
  hit:SetScript("OnLeave", ns.Guard("leave craft queue short", function() GameTooltip:Hide() end))
  hit:SetScript("OnClick", ns.Guard("click craft queue short", function() ns.WhereToGet.SayAll(CQ.Short()) end))
end

-- The list's scroll view and the note under it (small text, wrapped inside the panel).
local function addList(f)
  f.list = ns.ScrollView(f, { width = CQ.LIST_WIDTH })
  f.list:SetPoint("TOPLEFT", f, "TOPLEFT", CQ.PAD, CR.TOP)
  f.list:SetSize(CQ.LIST_WIDTH, CQ.ROWS * T.ROW.height)
  f.rows = ns.QuestParts.Pool(f.list.child, makeRow)
  f.note = T.Text(f:CreateFontString(nil, "OVERLAY"), "small", "text2")
  f.note:SetPoint("TOPLEFT", f.list, "BOTTOMLEFT", T.SPACE.tight, -T.SPACE.tight)
  f.note:SetWidth(CQ.WIDTH - 2 * CQ.PAD - T.SPACE.tight)
  f.note:SetJustifyH("LEFT")
  noteHit(f)
end

-- Builds the panel (once, out of combat; hidden): a card with the heading, the list, the note and the buttons.
function CQ.Build()
  local f = T.Panel(CreateFrame("Frame", "Vanguard_CraftQueuePanel", UIParent), { shadow = true })
  f:EnableMouse(true) f:SetSize(CQ.WIDTH, CQ.BASE_HEIGHT)
  f:SetClampedToScreen(true)
  ns.WindowTitle(f, L["Craft queue"], { kind = "card" })
  addList(f)
  addButtons(f)
  CQ.frame = f
  CQ.scope:Frame(f)
  f:Hide()
  return f
end

-- Places the panel under the crafting cost panel while that shows, else where that one would go.
function CQ.Place(f)
  if not (CR.frame and CR.frame:IsShown()) then return CR.Place(f) end
  f:ClearAllPoints()
  f:SetPoint("TOPLEFT", CR.frame, "BOTTOMLEFT", 0, -T.SPACE.gap)
  return f
end

-- Whether the panel belongs on the screen: the switch is on and the recipe form of the profession window shows.
local function wanted()
  local form = CR.Form()
  return CQ.Active() and form and form:IsVisible()
end

-- Shows or hides the panel for the profession window, built the first time it is wanted (out of combat), and paints it.
function CQ.Show()
  if not wanted() then
    if CQ.frame then CQ.frame:Hide() end
    return
  end
  if not CQ.frame then return ns.OutOfCombat(CQ.Open, "craftqueuepanel") end
  CQ.Place(CQ.frame):Show()
  CQ.Paint()
end

-- Builds the panel when a profession window wants it and none exists; then CQ.Show.
function CQ.Open()
  if wanted() and not CQ.frame and not ns.InCombat() then CQ.Build() end
  CQ.Show()
end

-- Repaints the panel while it shows (a change to the queue, or to what the bags hold).
function CQ.Repaint()
  if CQ.frame and CQ.frame:IsShown() then CQ.Paint() end
end

-- Hooks the profession window's form once (the cost panel's hook is separate): showing it opens the panel, hiding it
-- hides it. The hooks are gates: they stay on the game's form and do nothing while the module is stopped.
function CQ.HookForm()
  local form = CR.Form()
  if CQ.hooked or not form or type(form.HookScript) ~= "function" then return end
  CQ.hooked = true
  CQ.scope:Gate("form show", CQ.Open, function(gate) form:HookScript("OnShow", ns.Guard("craft queue panel show", gate)) end)
  CQ.scope:Gate("form hide", CQ.Show, function(gate) form:HookScript("OnHide", ns.Guard("craft queue panel hide", gate)) end)
end

-- The command ---------------------------------------------------------------------------------

-- The subcommands that need no argument.
local PLAIN = { next = "Next", stock = "Stock", cd = "Cooldowns", top = "Top", done = "Done" }

-- /vg craft [add [n]|next|stock|cd|top|done|clear].
function CQ.Command(rest)
  local word, arg = (rest or ""):match("^(%S*)%s*(.-)$")
  word = word:lower()
  if not CQ.Active() then return ns.Chat(L["The craft queue is off (/vg > Town and gear > Craft queue)."]) end
  if word == "add" then return CQ.AddShown(arg) end
  if word == "clear" then return CQ.Clear() end
  if PLAIN[word] then return CQ[PLAIN[word]]() end
  CQ.List()
end

-- A craft finished: your cast of the first queued recipe's spell, out of combat, comes off the queue.
function CQ.OnCast(_, unit, _, spellID)
  if not CQ.Active() or unit ~= "player" or ns.InCombat() then return end
  local id = ns.PlainNumber(spellID)
  local first = CQ.Mine().queue[1]
  if id and first and first.id == id then CQ.Done(id) end
end

-- Moving the saved data out of the profiles ----------------------------------------------------

-- True for a queue entry a hand-edited file can't break: a recipe and a count.
local function goodEntry(e) return type(e) == "table" and type(e.id) == "number" and type(e.n) == "number" end

-- Adds an old queue's entries to this character's queue, each recipe once (the larger count wins).
local function mergeQueue(old)
  local queue = CQ.Mine().queue
  for _, e in ipairs(type(old) == "table" and old or {}) do
    local have = goodEntry(e) and entryFor(queue, e.id)
    if have then have.n = math.max(have.n, e.n) end
    if goodEntry(e) and not have then queue[#queue + 1] = { id = e.id, n = e.n, name = type(e.name) == "string" and e.name or nil } end
  end
end

-- True when the old note should replace the one kept: none kept yet, or the old one is ready later (the newer cast).
local function newerNote(kept, cd)
  return goodCooldown(cd) and not (goodCooldown(kept) and kept.ready >= cd.ready)
end

-- Adds a character's old cooldowns to the account's (the note ready latest wins: the newest cast).
local function mergeCooldowns(key, old)
  local notes = savedTable(savedTable(VanguardDB, "craftCooldowns"), key)
  for id, cd in pairs(type(old) == "table" and old or {}) do
    if newerNote(notes[id], cd) then notes[id] = cd end
  end
end

-- One profile's old chars table: every character's cooldowns join the account's; this character's queue joins
-- its own and its part leaves the profile. Another character's queue stays until that character logs in.
local function moveChars(chars, me)
  for key, part in pairs(chars) do
    if type(key) == "string" and type(part) == "table" then mergeCooldowns(key, part.cooldowns) end
  end
  if type(chars[me]) == "table" then mergeQueue(chars[me].queue) end
  chars[me] = nil
end

-- 0.9.2 kept each character's queue and cooldowns in every profile it played on (CraftQueue.chars). Each
-- login moves them out of every profile, in name order, and a profile's chars goes once it is empty. It
-- runs again each login and leaves moved data as it is.
local function moveFromProfiles()
  local me = ns.SettingsGuard.CharKey() or "?"
  for _, name in ipairs(ns.ProfileNames()) do
    local cq = VanguardDB.profiles[name].CraftQueue
    if type(cq) == "table" and type(cq.chars) == "table" then moveChars(cq.chars, me) end
    if type(cq) == "table" and (type(cq.chars) ~= "table" or next(cq.chars) == nil) then cq.chars = nil end
  end
end

-- The cost panel painting moves the panel under it (and a profession window that closed hides it). A client
-- without hooksecurefunc gets no hook; the gate keeps it from being installed twice across a stop and a start.
function CQ.HookCostPanel()
  if type(hooksecurefunc) ~= "function" then return end
  CQ.scope:Gate("cost panel", CQ.Show, function(gate) hooksecurefunc(CR, "Paint", ns.Guard("craft queue panel", gate)) end)
end

-- Module entry point (Core/Modules.lua): every part checks its switch as it runs. The events go through the scope;
-- the panel (built when a profession window first wants it) is kept and handed to the new scope at a later start.
function CQ.Enable(settings, scope)
  CQ.settings = settings
  moveFromProfiles()
  scope:OnUnit("UNIT_SPELLCAST_SUCCEEDED", ns.Guard("craft queue", CQ.OnCast), "player")
  scope:On("TRADE_SKILL_LIST_UPDATE", ns.Guard("craft cooldowns", CQ.Scan))
  scope:On("ADDON_LOADED", function(_, name) if name == "Blizzard_Professions" then CR.Hook() CQ.HookForm() end end)
  scope:On("TRADE_SKILL_SHOW", function() CR.Hook() CQ.HookForm() CQ.Open() end)
  scope:On("TRADE_SKILL_CLOSE", function() CQ.Show() end)
  scope:On("BAG_UPDATE_DELAYED", function() ns.Soon("craftqueuebags", CQ.Repaint) end)
  CQ.HookCostPanel()
  CQ.Adopt(scope)
end

-- Hands the panel, if it was built in an earlier run, to the new scope, and shows it when a profession window is open.
function CQ.Adopt(scope)
  if CQ.frame then scope:Frame(CQ.frame) end
  CQ.Show()
end
