-- Level-up card: what a new level changed, on one card in the notice lane (Core/Notices.lua), shown when the fight
-- you levelled in ends. "Level 24" over at most five lines, each only when it has something to say:
--   * spells at your trainer now and what they cost, the gold you have and the trainer you used (trainer memory,
--     Modules/SpellRanks.lua, as Town run's trainer line reads it);
--   * gear that this level lets you wear and that you already hold: in your bags and bank and your other characters'
--     (Modules/Inventory.lua's records), when the client says you can wear it (Gear upgrades' check); an item bound to
--     another character when picked up stays out;
--   * unspent talent points, and the next pick in your talent plan (Modules/TalentPlanner.lua), with Talents to open
--     the Talents page;
--   * the dungeons whose level range starts at this level (the group board's own table, Modules/GroupBoard.lua), with
--     how many posts on the board name them and Board to open it, while the board runs;
--   * an empty bag slot among the four.
-- Nothing to say, no card. The notice list (/vg notices) shows the last card again. Before the level, the XP bar's
-- tooltip says what training at the next level costs (Modules/DataBars.lua asks LU.TrainingLine). One switch; no saved
-- data. WoW Forever only (trainer memory and the talent planner are).

local ADDON, ns = ...
local L = ns.L

local T = ns.Theme

local LU = ns.Module("LevelUpCard", { clients = { forever = true }, defaults = {}, live = true })

-- WoW Forever only: on another client the module isn't registered and the rest of this file doesn't load.
if not ns.ClientAllows(LU) then return end

-- The card: its width, a line's height, its inset, where the lines start (under the title), a line's button width;
-- seconds it stays on screen; seconds after the level before it is worked out (the talent point lands first, and the
-- talent planner's own spend at a level-up comes a second after it).
LU.WIDTH, LU.ROW, LU.PAD, LU.TOP, LU.BUTTON, LU.STAY, LU.WAIT = 300, T.CONTROL.tile, T.SPACE.gap, 40, 72, 30, 2
-- The four bag slots beside the backpack.
LU.BAGS = { 1, 2, 3, 4 }
-- Bind types (GetItemInfo's) that keep an item with the character that holds it: on pickup, a quest item.
LU.BOUND = { [1] = true, [4] = true }

-- Helpers ------------------------------------------------------------------------------------

-- A module's table while it runs, else nil.
local function running(name)
  local m = ns.GetModule(name)
  if m and ns.ModuleLive(name) and m.settings then return m end
end

-- Copper as money text, the info strip's way.
local function money(copper)
  return ns.GetModule("InfoStrip").Money(copper)
end

-- Town run's count words and name cap (Modules/TownRun.lua).
local function counted(n, one, many, values)
  return ns.GetModule("TownRun").Counted(n, one, many, values)
end

-- The trainer ------------------------------------------------------------------------------------

-- Trainer memory's module and the services you can learn at `level` and don't know (nothing while it is off).
local function waitingAt(level)
  local SR = running("SpellRanks")
  return SR, SR and SR.settings.trainerMemory and SR.Waiting(level) or {}
end

-- Under the trainer line: the gold you have and the trainer you used, each when known.
local function trainerDetail(SR, list)
  local parts, purse = {}, ns.PlainNumber(ns.Client.Call("GetMoney"))
  if purse then parts[1] = ns.Format(L["You have {money}."], { money = money(purse) }) end
  local where = SR.Where(SR.Latest(list))
  if where then parts[#parts + 1] = ns.Format(L["Your trainer: {where}"], { where = where }) end
  return #parts > 0 and table.concat(parts, " ") or nil
end

-- Spells at your trainer now, with their cost.
local function trainerLine(span)
  local SR, list = waitingAt(span.to)
  if #list == 0 then return nil end
  local one, many = L["1 spell at your trainer · {money}"], L["{count} spells at your trainer · {money}"]
  return { text = counted(#list, one, many, { money = money(SR.Cost(list)) }), detail = trainerDetail(SR, list) }
end

-- The XP bar tooltip's line before a level: what the spells first taught at the next level, and not known, cost
-- ({ left, right }); nil while the module or trainer memory is off, or trainer memory knows none.
function LU.TrainingLine(level)
  local SR, list = waitingAt(level + 1)
  local due = {}
  for _, s in ipairs(LU.scope and LU.scope:Running() and list or {}) do
    if s.level == level + 1 then due[#due + 1] = s end
  end
  if #due == 0 then return nil end
  ns.Witness("33.1214")
  return { ns.Format(L["Training at level {level}"], { level = level + 1 }), money(SR.Cost(due)) }
end

-- Gear you hold --------------------------------------------------------------------------------

-- The item ids of a record's counts ({ [itemID] = count }), lowest first.
local function sortedIDs(counts)
  local ids = {}
  for id in pairs(type(counts) == "table" and counts or {}) do
    if type(id) == "number" then ids[#ids + 1] = id end
  end
  table.sort(ids)
  return ids
end

-- Whether you can wear an item from a level in (from, to] on: its required level, and the client's can-wear check;
-- another character's item bound to them stays out. Its name, when it counts.
local function wearable(id, span, other)
  local name, _, _, _, minLevel, _, _, _, _, _, _, _, _, bind = C_Item.GetItemInfo(id)
  local need = ns.PlainNumber(minLevel)
  if not need or need <= span.from or need > span.to or (other and LU.BOUND[bind]) then return nil end
  return ns.GetModule("Upgrades").CanWear(id) and ns.PlainText(name) or nil
end

-- Adds one holder's items you can wear now to out, as "Scouting Cloak (Thane's bags)", each item once (seen).
local function addHeld(out, seen, record, holder, span)
  for _, part in ipairs({ "bags", "bank" }) do
    for _, id in ipairs(sortedIDs(record[part])) do
      local name = not seen[id] and wearable(id, span, holder.name)
      if name then seen[id], out[#out + 1] = true, ns.Format(holder[part], { item = name, name = holder.name }) end
    end
  end
end

-- How a holder's items read: yours, or another character's by name.
local function holder(name, mine)
  if name == mine then return { bags = L["{item} (your bags)"], bank = L["{item} (your bank)"] } end
  return { name = name, bags = L["{item} ({name}'s bags)"], bank = L["{item} ({name}'s bank)"] }
end

-- Your characters by name, yours first, then the rest in name order.
local function holders(chars, mine)
  local names = {}
  for name in pairs(chars) do
    if name ~= mine then names[#names + 1] = name end
  end
  table.sort(names)
  if chars[mine] then table.insert(names, 1, mine) end
  return names
end

-- Gear this level lets you wear that you or your other characters hold (while Inventory remembers them); none while
-- the client hides your name, as your own bags couldn't be told from another character's.
local function gearLine(span)
  local IV, mine = running("Inventory"), ns.PlainText(UnitName("player"))
  if not mine then return nil end
  local chars, out, seen = IV and IV.Characters() or {}, {}, {}
  for _, name in ipairs(holders(chars, mine)) do addHeld(out, seen, chars[name], holder(name, mine), span) end
  if #out == 0 then return nil end
  return { text = L["You can wear these now"], detail = ns.GetModule("TownRun").Names(out) }
end

-- Talents ------------------------------------------------------------------------------------------

-- Your talent plan's next pick, "Your talent plan: Improved Rend 2 of 3", while the planner runs and plans one.
local function planDetail(TP, tree)
  if not running("TalentPlanner") then return nil end
  local id = TP.Resolve(tree, TP.Plan()).order[1]
  local node = id and tree.nodes[id]
  if not node then return nil end
  return ns.Format(L["Your talent plan: {talent} {rank} of {max}"], { talent = TP.NodeName(node), rank = node.rank + 1, max = node.max })
end

-- Unspent talent points, with the plan's next pick under them; Talents opens the Talents page.
local function talentLine()
  local TP = ns.GetModule("TalentPlanner")
  local tree = TP.ReadTree()
  if not tree or tree.points <= 0 then return nil end
  local text = counted(tree.points, L["1 talent point unspent"], L["{count} talent points unspent"])
  return { text = text, detail = planDetail(TP, tree), link = "page:talents", label = L["Talents"] }
end

-- Dungeons and bags -------------------------------------------------------------------------------

-- The dungeons whose level range starts in (from, to], and how many posts on the board name them.
local function inRange(GB, span)
  local list, posts = {}, 0
  for _, d in ipairs(GB.DUNGEONS) do
    if d[2] > span.from and d[2] <= span.to then list[#list + 1], posts = d[1], posts + GB.PostsFor(d[1]) end
  end
  return list, posts
end

-- The dungeons this level brought into range; while the board runs, its posts for them and Board to open it.
local function dungeonLine(span)
  local GB = ns.GetModule("GroupBoard")
  local list, posts = inRange(GB, span)
  if #list == 0 then return nil end
  local line = { text = ns.Format(L["In range now: {dungeons}"], { dungeons = ns.GetModule("TownRun").Names(list) }) }
  if posts > 0 then line.detail = counted(posts, L["1 post on the group board"], L["{count} posts on the group board"]) end
  if GB.Active() then line.link, line.label = "run:lfg", L["Board"] end
  return line
end

-- An empty bag slot among the four (a slot with no bag has no room).
local function bagLine()
  local n = 0
  for _, bag in ipairs(LU.BAGS) do
    if ns.PlainNumber(ns.CallIf(C_Container, "GetContainerNumSlots", bag)) == 0 then n = n + 1 end
  end
  if n == 0 then return nil end
  return { text = counted(n, L["An empty bag slot"], L["{count} empty bag slots"]) }
end

-- The lines in the order they are listed; each takes the levels the card covers ({ from, to }).
LU.LINES = { trainerLine, gearLine, talentLine, dungeonLine, bagLine }

-- What the levels from `from` (not included) to `to` changed: the lines that have something to say.
function LU.Lines(from, to)
  local out, span = {}, { from = from, to = to }
  for _, line in ipairs(LU.LINES) do out[#out + 1] = line(span) end
  return out
end

-- The card --------------------------------------------------------------------------------------

-- Line i's button: what the line opens (card.links[i]), at the card's right edge beside the line's first row.
local function lineButton(i)
  local b = ns.DialogButton(LU.card, "", LU.BUTTON)
  b:SetScript("OnClick", ns.Guard("click level-up card line", function() ns.Links.Open(LU.card.links[i]) end))
  LU.card.buttons[i] = b
end

-- Line i of the card: a font string that wraps inside the card, and its button.
local function cardLine(i)
  local fs = LU.card:CreateFontString(nil, "OVERLAY")
  fs:SetJustifyH("LEFT")
  LU.card.lines[i] = fs
  lineButton(i)
end

-- The card's rows: each line (with what it opens and its button's label), and under it its detail (muted).
local function cardTexts(lines)
  local out = {}
  for _, line in ipairs(lines) do
    out[#out + 1] = { line.text, "text", line.link, line.label }
    if line.detail then out[#out + 1] = { line.detail, "text2" } end
  end
  return out
end

-- Row i's button beside a row y units down the card (its top on the row's top), or hidden; the text stops short of it.
local function paintButton(i, row, y)
  local b, link = LU.card.buttons[i], row and row[3]
  LU.card.links[i] = link
  b:SetShown(link ~= nil)
  b:SetPoint("TOPRIGHT", -LU.PAD, -y)
  if link then b.text:SetText(row[4]) end
  LU.card.lines[i]:SetWidth(LU.WIDTH - 2 * LU.PAD - (link and (LU.BUTTON + LU.PAD) or 0))
end

-- Shows row i on its font string y units down the card, or hides it; returns the height it takes.
local function paintRow(i, row, y)
  local fs = LU.card.lines[i]
  fs:SetShown(row ~= nil)
  paintButton(i, row, y)
  if not row then return 0 end
  T.Text(fs, row[2] == "text" and "label" or "small", row[2])
  fs:SetText(row[1])
  fs:SetPoint("TOPLEFT", LU.PAD, -y)
  return math.max(row[3] and T.BUTTON_H or row[2] == "text" and LU.ROW or 0, math.ceil(fs:GetStringHeight())) + T.SPACE.tight
end

-- Paints the card for a level from its lines and sizes it to fit.
function LU.Paint(level, lines)
  local card, rows, y = LU.card, cardTexts(lines), LU.TOP
  for i = #card.lines + 1, #rows do cardLine(i) end
  for i = 1, #card.lines do y = y + paintRow(i, rows[i], y) end
  card.title:SetText(ns.Format(L["Level {level}"], { level = level }))
  card:SetHeight(y + LU.PAD)
end

-- The card: a floating panel in the notice lane's spot (/vg unlock moves the lane), hidden until called up, made once
-- a session.
local function buildCard()
  local f = CreateFrame("Frame", "Vanguard_LevelUpCard", UIParent)
  T.Panel(f, { shadow = true })
  f:SetSize(LU.WIDTH, LU.TOP + LU.ROW + LU.PAD)
  f:SetClampedToScreen(true)
  f.lines, f.buttons, f.links = {}, {}, {}
  ns.WindowTitle(f, "", { kind = "card", onClose = T.FadeOut, escape = true })
  f:Hide()
  return f
end

-- The lane's turn for the card: the lines worked out again (the fight that held it may have changed them), painted and
-- shown for a while; nothing once the module stopped meanwhile, or with nothing left to say. It becomes the card the
-- notice list shows again.
local function showCard(from, to)
  LU.from = nil
  if not LU.scope:Running() then return false end
  local lines = LU.Lines(from, to)
  if #lines == 0 then return false end
  LU.last = { from, to }
  LU.Paint(to, lines)
  T.FadeIn(LU.card)
  ns.AutoHide(LU.card, LU.STAY)
  ns.Witness("33.1213", LU.card:IsShown(), "the Level-up card did not show")
  return true
end

-- Puts the card for the levels from `from` (not included) to `to` in the notice lane, when it has something to say
-- (with nothing, the levels are done with); in a fight it waits for the end (the lane holds it). `asked` (the notice
-- list's Show) shows it at once.
function LU.Post(from, to, asked)
  if not (LU.card and LU.scope:Running()) then LU.from = nil return end
  local n = #LU.Lines(from, to)
  if n == 0 then LU.from = nil return end
  ns.Notices.Post({ key = "levelup", frame = LU.card, asked = asked == true, title = ns.Format(L["Level {level}"], { level = to }),
    text = counted(n, L["1 thing this level changed"], L["{count} things this level changed"]), link = "levelup:",
    show = showCard, args = { from, to } })
end

-- The notice list's Show: the last card again, as it reads now.
function LU.Show()
  if LU.last then LU.Post(LU.last[1], LU.last[2], true) end
end
ns.Links.Register("levelup", LU.Show)

-- You gained a level: a moment later, the card. Levels gained before a card showed (two in one fight) are one card.
local function onLevelUp(_, level)
  local to = ns.PlainNumber(level)
  if not to then return end
  LU.from = LU.from or to - 1
  local from = LU.from
  if not ns.HasTimer() then return LU.Post(from, to) end
  C_Timer.After(LU.WAIT, ns.Guard("timer level-up card", function() LU.Post(from, to) end))
end

-- Module entry point (Core/Modules.lua): the card (made once; the notice lane places it) and the listener go through
-- the scope.
function LU.Enable(settings, scope)
  LU.settings = settings
  LU.card = scope:Frame(LU.card or buildCard())
  scope:On("PLAYER_LEVEL_UP", onLevelUp)
end
