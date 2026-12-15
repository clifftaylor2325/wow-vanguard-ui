-- Inventory: remembers what each of your characters on this realm and side
-- carries in their bags and keeps in the bank, so an item's tooltip says who
-- else has it, under "You have": one line per character (their name in their
-- class color, "5 (bank 3)"), at most MAX_NAMES of them, then the total.
--
-- Bags are read half a second after they change (once for a burst of
-- changes). The bank can only be read while it's open, so the last reading
-- is kept until the next visit. /vg inventory lists the characters and when
-- each was last read; forget <name> and clear drop them.
--
-- Each record also keeps the character's level, money, rested XP and, after a /played, time played;
-- /vg alts lists them for every character and, given a name, that character's items.
--
-- Written for WoW Forever: C_Container for bags (the key ring and reagent bag
-- included), and C_Bank's bought tabs for the bank (Forever's bank holds bags).

local ADDON, ns = ...
local L = ns.L

local T = ns.Theme

local IV = ns.Module("Inventory", { defaults = { alts = true }, live = true })

-- The bags read: key ring, backpack, the four bags, the reagent bag (an empty id reads as no slots).
IV.BAGS = { -1, 0, 1, 2, 3, 4, 5 }
-- Seconds to wait after a bag changes before reading the bags.
IV.SCAN_DELAY = 0.5
-- Other characters listed on a tooltip before "+N more".
IV.MAX_NAMES = 6

-- The store -------------------------------------------------------------------------------

-- This realm and side's characters: VanguardDB.inventory[home key (ns.Home.Key)] = { [name] = record },
-- where a record is { class, bags = { [itemID] = count }, bank = { ... }, updated = time read, bankRead = when the bank was }.
-- Characters kept under the older "<realm> - <faction>" key move to it once (ns.Home.Adopt).
function IV.Characters()
  VanguardDB.inventory = type(VanguardDB.inventory) == "table" and VanguardDB.inventory or {}
  local key = ns.Home.Adopt(VanguardDB.inventory)
  VanguardDB.inventory[key] = type(VanguardDB.inventory[key]) == "table" and VanguardDB.inventory[key] or {}
  return VanguardDB.inventory[key]
end

-- A character that picked a side after starting neutral (a Pandaren at level 10) takes its own record from the
-- neutral home to this one, once; names are unique on a realm, so another neutral character's record stays there.
function IV.TakeFromNeutral(chars, name)
  local neutral = VanguardDB.inventory[ns.Home.NeutralKey()]
  local old = type(neutral) == "table" and neutral[name]
  if ns.Home.Side() == "none" or chars[name] ~= nil or type(old) ~= "table" then return end
  chars[name], neutral[name] = old, nil
end

-- This character's record, made if new (a record kept nowhere when the client won't say your name).
function IV.Mine()
  local chars, name = IV.Characters(), UnitName("player")
  if type(name) ~= "string" or ns.IsSecret(name) then return { bags = {}, bank = {} } end
  IV.TakeFromNeutral(chars, name)
  local _, class = UnitClass("player")
  chars[name] = type(chars[name]) == "table" and chars[name] or { bags = {}, bank = {} }
  chars[name].class = class
  return chars[name]
end

-- Reading ---------------------------------------------------------------------------------

-- The client's slot count and slot reader, or nil when it lacks either.
local function containerApi()
  local api = type(C_Container) == "table" and C_Container or {}
  if type(api.GetContainerNumSlots) ~= "function" or type(api.GetContainerItemInfo) ~= "function" then return nil end
  return api.GetContainerNumSlots, api.GetContainerItemInfo
end

-- How many items a slot holds; a stack the client hides counts as one.
local function stackSize(it)
  return ns.PlainNumber(it.stackCount) or 1
end

-- itemID -> count over a list of containers (none when the client can't say).
local function countIn(bags)
  local counts, slots, info = {}, containerApi()
  if not slots then return counts end
  for _, bag in ipairs(bags) do
    for slot = 1, ns.PlainNumber(slots(bag)) or 0 do
      local it = info(bag, slot)
      local id = it and ns.PlainNumber(it.itemID)
      if id then counts[id] = (counts[id] or 0) + stackSize(it) end
    end
  end
  return counts
end

-- The bank's containers: the tabs this character has bought (none when the client can't say).
function IV.BankBags()
  local fetch = C_Bank and C_Bank.FetchPurchasedBankTabData
  if type(fetch) ~= "function" or not (Enum and Enum.BankType) then return {} end
  local out = {}
  for _, tab in ipairs(fetch(Enum.BankType.Character) or {}) do out[#out + 1] = tab.ID end
  return out
end

-- How many slots a list of containers reports in all (0 when the client can't say).
local function slotTotal(bags)
  local slots, total = containerApi(), 0
  for _, bag in ipairs(bags) do total = total + (slots and ns.PlainNumber(slots(bag)) or 0) end
  return total
end

-- Reads the open bank into this character's record, only when the client names the bank's tabs and they report
-- slots: a missing or empty answer (tab data not in yet, a bank that answers nothing as it closes) means no data,
-- so the remembered bank stays until a real one arrives. A bought tab always has slots, even when it holds nothing.
function IV.ReadBank(mine)
  local tabs = IV.BankBags()
  if #tabs > 0 and slotTotal(tabs) > 0 then mine.bank, mine.bankRead = countIn(tabs), ns.AuctionPrices.Now() end
end

-- Notes this character's level, money and rested XP (as a percent of a level) on its record.
function IV.Vitals()
  local mine = IV.Mine()
  mine.level, mine.money = ns.PlainNumber(UnitLevel("player")), ns.PlainNumber(GetMoney())
  local rested, max = ns.PlainNumber(GetXPExhaustion()), ns.PlainNumber(UnitXPMax("player"))
  mine.rested = rested and max and max > 0 and math.floor(rested / max * 100) or nil
end

-- The game told the time played on this character (after /played): keep the total.
function IV.OnPlayed(_, total)
  IV.Mine().played = ns.PlainNumber(total)
end

-- Whether the module runs now (stopped, nothing new is read; the records it kept stay).
function IV.Active()
  return IV.scope ~= nil and IV.scope:Running()
end

-- Reads the bags now, and the bank too while it's open; nothing once the module is stopped (a scan still waiting
-- for its timer ends here).
function IV.Scan()
  IV.pending = false
  if not IV.Active() then return end
  IV.Vitals()
  local mine = IV.Mine()
  mine.bags, mine.updated = countIn(IV.BAGS), ns.AuctionPrices.Now()
  if IV.bankOpen then IV.ReadBank(mine) end
end

-- Reads the open bank once the frame's changes have come in (IV.OnChanged waits for it); nothing once the bank is
-- shut or the module stopped.
function IV.ReadOpenBank()
  IV.bankDirty = false
  if IV.Active() and IV.bankOpen then IV.ReadBank(IV.Mine()) end
end

-- Something in the bags or bank changed: the open bank is read on the next frame, once for a burst of changes
-- (IV.OnBankClosed reads it first when it closes before then), and everything SCAN_DELAY later.
function IV.OnChanged()
  if IV.bankOpen then
    IV.bankDirty = true
    ns.Soon("inventory bank", IV.ReadOpenBank)
  end
  if IV.pending then return end
  IV.pending = true
  C_Timer.After(IV.SCAN_DELAY, ns.Guard("timer bag scan", IV.Scan))
end

-- The bank opened: read it (and the bags) now.
function IV.OnBankOpened()
  IV.bankOpen = true
  IV.Scan()
end

-- The read taken as the bank closes: a reading in which every slot is empty does not replace a remembered bank
-- that holds items. Blizzard's source does not show what the game answers inside BANKFRAME_CLOSED (it reads no
-- container there), so an answer that names the slots but no items would wipe the bank; a bank truly emptied
-- in that same frame is recorded at the next visit. The reads at opening and while the bank is open have no such guard.
local function readAtClose()
  IV.bankDirty = false
  if not IV.Active() then return end
  local mine = IV.Mine()
  local kept = mine.bank
  IV.ReadBank(mine)
  if kept and next(kept) and not next(mine.bank) then mine.bank = kept end
end

-- The bank closed: a change not read yet is read first (a closed bank is not read), then its last reading is kept.
function IV.OnBankClosed()
  if IV.bankDirty then readAtClose() end
  IV.bankOpen = false
end

-- Tooltips --------------------------------------------------------------------------------

-- Another character's line for an item: { name, class, total, text }, or nil when they have none.
local function holding(name, record, id)
  local bags, bank = (record.bags or {})[id] or 0, (record.bank or {})[id] or 0
  if bags + bank == 0 then return nil end
  local text = bank > 0 and ns.Format(L["{count} (bank {bank})"], { count = bags + bank, bank = bank }) or tostring(bags)
  return { name = name, class = record.class, total = bags + bank, text = text }
end

-- The other characters here who have item id, by name. None while the client hides your name (a secret that may
-- not be compared): your own record can't then be told from an alt's, and would count you twice in the total.
function IV.Others(id)
  local rows, me = {}, ns.PlainText(UnitName("player"))
  if not me then return rows end
  for name, record in pairs(IV.Characters()) do
    local row = name ~= me and type(record) == "table" and holding(name, record, id)
    if row then rows[#rows + 1] = row end
  end
  table.sort(rows, function(a, b) return a.name < b.name end)
  return rows
end

-- r, g, b of a class's color, else the text color.
local function classRGB(class)
  local c = class and RAID_CLASS_COLORS and RAID_CLASS_COLORS[class]
  if c then return c.r, c.g, c.b end
  return T.RGB("text")
end

-- One character's line: the name in their class color, the count on the right.
local function addRow(tt, row)
  local r, g, b = classRGB(row.class)
  tt:AddDoubleLine(row.name, row.text, r, g, b, T.RGB("text2"))
end

-- Item tooltip lines (Tooltips' AddItemLines): who else has it, then the total with yours.
function IV.AddLines(tt, link)
  if not IV.settings.alts then return end
  local id = tonumber(link:match("item:(%d+)") or "")
  local rows = id and IV.Others(id) or {}
  if #rows == 0 then return end
  local _, owned = ns.GetModule("Tooltips").Owned(link)
  local total = owned or 0
  for i, row in ipairs(rows) do total = total + row.total if i <= IV.MAX_NAMES then addRow(tt, row) end end
  if #rows > IV.MAX_NAMES then tt:AddLine(ns.Format(L["+{count} more"], { count = #rows - IV.MAX_NAMES }), T.RGB("text2")) end
  local r, g, b = T.RGB("text2")
  tt:AddDoubleLine(L["Total"], tostring(total), r, g, b, T.RGB("text"))
end

-- /vg inventory -----------------------------------------------------------------------------

-- The names remembered here, sorted.
local function names()
  local out = {}
  for name in pairs(IV.Characters()) do out[#out + 1] = name end
  table.sort(out)
  return out
end

-- Whether two character names are the same in any case, accented capitals too (string.lower changes
-- only ASCII; the client's UTF-8 compare folds the rest).
local function sameName(a, b)
  return strcmputf8i(a, b) == 0
end

-- Drops one character (any case).
local function forget(name)
  local chars = IV.Characters()
  for known in pairs(chars) do
    if sameName(known, name) then chars[known] = nil return ns.Chat(ns.Format(L["Forgot {name}'s bags and bank."], { name = known })) end
  end
  ns.Chat(ns.Format(L["No character called {name} is remembered here."], { name = name }))
end

-- "<name>: bags read today" (or how many days ago).
local function readLine(name)
  local record = IV.Characters()[name]
  local updated = type(record) == "table" and record.updated or 0
  return ns.Format(L["{name}: bags read {when}"], { name = name, when = ns.AuctionPrices.Ago(updated) })
end

-- /vg inventory: each character remembered here and when their bags were last read;
-- forget <name> drops one; clear forgets every character on every realm.
function IV.Command(rest)
  local word, name = (rest or ""):match("^%s*(%S*)%s*(.-)%s*$")
  word = word:lower()
  if word == "clear" then VanguardDB.inventory = nil return ns.Chat(L["Forgot every character's bags and bank."]) end
  if word == "forget" and name ~= "" then return forget(name) end
  local list = names()
  ns.Chat(#list == 0 and L["No characters remembered here yet."] or ns.Format(L["Characters remembered here: {count}."], { count = #list }))
  for _, n in ipairs(list) do ns.Chat(readLine(n)) end
end

-- /vg alts -------------------------------------------------------------------------------------

-- "3d 4h", or "5h" under a day, from seconds.
local function span(seconds)
  local days, hours = math.floor(seconds / 86400), math.floor(seconds % 86400 / 3600)
  return days > 0 and ns.Format(L["{days}d {hours}h"], { days = days, hours = hours }) or ns.Format(L["{count}h"], { count = hours })
end

-- One character's overview line: "Alpha: level 12, 3g 4s 5c, 40% rested, played 3d 4h" (what is known).
local function altLine(name, r)
  local parts = { ns.Format(L["level {level}"], { level = r.level or "?" }) }
  if r.money then parts[#parts + 1] = ns.GetModule("InfoStrip").Money(r.money) end
  if r.rested then parts[#parts + 1] = ns.Format(L["{percent}% rested"], { percent = r.rested }) end
  if r.played then parts[#parts + 1] = ns.Format(L["played {time}"], { time = span(r.played) }) end
  return name .. ": " .. table.concat(parts, ", ")
end

-- Every remembered character's overview line, then the money of all of them together.
function IV.AltLines()
  local lines, total = {}, 0
  for _, name in ipairs(names()) do
    local r = IV.Characters()[name]
    if type(r) == "table" then
      lines[#lines + 1] = altLine(name, r)
      total = total + (r.money or 0)
    end
  end
  lines[#lines + 1] = ns.Format(L["All together: {money}"], { money = ns.GetModule("InfoStrip").Money(total) })
  return lines
end

-- Writes the overview lines to chat.
local function overview()
  for _, line in ipairs(IV.AltLines()) do ns.Chat(line) end
end

-- An item's name, "item 123" until the client has it.
local itemName = ns.ItemName

-- itemID -> count over a character's bags and bank together, and the item IDs biggest stack first.
local function tally(r)
  local totals, ids = {}, {}
  for _, where in ipairs({ r.bags or {}, r.bank or {} }) do
    for id, n in pairs(where) do
      if not totals[id] then ids[#ids + 1] = id end
      totals[id] = (totals[id] or 0) + n
    end
  end
  table.sort(ids, function(a, b) return totals[a] ~= totals[b] and totals[a] > totals[b] or (totals[a] == totals[b] and a < b) end)
  return totals, ids
end

-- One character's bags and bank, the biggest stacks first (at most 15 lines).
local function contents(name, r)
  local totals, ids = tally(r)
  ns.Chat(ns.Format(L["{name} carries {count} kind(s) of item."], { name = name, count = #ids }))
  for i = 1, math.min(#ids, 15) do ns.Chat(string.format("%d × %s", totals[ids[i]], itemName(ids[i]))) end
end

-- /vg alts [name]: every character's level, money, rested XP and time played, or one character's items.
function IV.AltsCommand(rest)
  rest = (rest or ""):match("^%s*(.-)%s*$")
  if rest == "" then return overview() end
  for name, r in pairs(IV.Characters()) do
    if type(r) == "table" and sameName(name, rest) then return contents(name, r) end
  end
  ns.Chat(ns.Format(L["No character called {name} is remembered here."], { name = rest }))
end

-- Module entry point (Core/Modules.lua): reads the bags at login, then as they change. The events go through the
-- scope; the tooltip lines through a gate (the item tooltip's list can't give a line back).
function IV.Enable(settings, scope)
  IV.settings = settings
  scope:Gate("item lines", IV.AddLines, ns.GetModule("Tooltips").AddItemLines)
  scope:On("BAG_UPDATE_DELAYED", IV.OnChanged)
  scope:On("TIME_PLAYED_MSG", IV.OnPlayed)
  scope:On("PLAYER_LOGOUT", IV.Vitals)
  scope:On("PLAYERBANKSLOTS_CHANGED", IV.OnChanged)
  scope:On("BANKFRAME_OPENED", IV.OnBankOpened)
  scope:On("BANKFRAME_CLOSED", IV.OnBankClosed)
  IV.Scan()
end

-- Switched off: the bank counts as closed (its close event is no longer heard), so the next start reads the
-- bags only until the bank opens again.
function IV.Disable()
  IV.bankOpen, IV.bankDirty = false, false
end
