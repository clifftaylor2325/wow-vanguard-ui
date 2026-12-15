-- Where to get it: one shortage ladder for the three lists that work out what you lack (the craft queue, Keep stocked
-- and Instance prep's door card). For an item and how many you still want, it goes down the places that could fill it,
-- each with when it was read and the button that already exists for it:
--   * your bags;
--   * your bank, as last read (Bank run takes it at the bank);
--   * your other characters on this realm and side, as last read (Modules/Inventory.lua); nothing can be taken from an
--     alt without logging in as them, so this rung is a note: Leave a note, and that character's Town run lists it as
--     a reason until they hold that many fewer (they sent it, or used it);
--   * the merchant who sells it (Vendor memory), with Places' Show;
--   * the auction house's last price (Buy list makes the Restock list, as the door card's button does).
-- A shortage row's tooltip shows the ladder (the craft queue panel's note, a Keep stocked row, a door card row); a
-- click on the craft queue's note, /vg where <item> and Memory search's item hits say it in chat with the buttons as
-- links. No new window, nothing bought or moved here, and nothing read in a fight that could be hidden.

local ADDON, ns = ...
local L = ns.L

local T = ns.Theme

local WG = {}
ns.WhereToGet = WG

-- Other characters named on a ladder (the ones holding most first), and short items whose ladders a chat says.
WG.ALTS, WG.MOST = 3, 4

-- Helpers -----------------------------------------------------------------------------------------

-- How many of an item your bags hold (0 when the client can't say).
local function inBags(id)
  return ns.PlainNumber(ns.CallIf(C_Item, "GetItemCount", id)) or 0
end

-- The Inventory module while it runs (it keeps the bank's and the alts' records), else nil.
local function inventory()
  local IV = ns.GetModule("Inventory")
  return IV and IV.Active() and IV or nil
end

-- "read today", "read 2 days ago" for a time, or "" for none.
local function readAt(t)
  if not tonumber(t) or t <= 0 then return "" end
  return ", " .. ns.Format(L["read {when}"], { when = ns.AuctionPrices.Ago(t) })
end

-- The rungs ---------------------------------------------------------------------------------------

-- Your bags: how many you carry.
local function bagsRung(id)
  local have = inBags(id)
  if have > 0 then return { { kind = "bags", count = have, text = ns.Format(L["{count} in your bags"], { count = have }) } } end
end

-- Your bank, as last read, with Bank run.
local function bankRung(id)
  local IV = inventory()
  local mine = IV and IV.Mine()
  local n = mine and type(mine.bank) == "table" and tonumber(mine.bank[id]) or 0
  if n <= 0 then return nil end
  local text = ns.Format(L["{count} in your bank"], { count = n }) .. readAt(mine.bankRead)
  return { { kind = "bank", count = n, text = text, link = ns.Links.Text("bankrun", L["Bank run"]) } }
end

-- One alt's rung: how many they hold, when that was read, and Leave a note for the rest you want.
local function altRung(row, id, want)
  local record = ns.GetModule("Inventory").Characters()[row.name] or {}
  local text = ns.Format(L["{count} on {name}"], { count = row.total, name = row.name }) .. readAt(record.updated)
  local target = string.format("note:%s:%d:%d", row.name, id, math.min(row.total, math.max(want, 1)))
  return { kind = "alt", count = row.total, name = row.name, text = text, link = ns.Links.Text(target, L["Leave a note"]) }
end

-- Your other characters who hold it, most first, at most WG.ALTS.
local function altRungs(id, want)
  local IV = inventory()
  local rows, out = IV and IV.Others(id) or {}, {}
  table.sort(rows, function(a, b) return a.total > b.total end)
  for i = 1, math.min(#rows, WG.ALTS) do out[i] = altRung(rows[i], id, want) end
  return out
end

-- The merchant seen selling it last, with Show.
local function vendorRung(id)
  local VM = ns.GetModule("VendorMemory")
  local e = (VM.Where(id) or {})[1]
  if not e then return nil end
  local text = ns.Format(L["Sold by {merchant}"], { merchant = VM.Text(e) })
  return { { kind = "vendor", text = text, link = ns.Places.Link("vendor", e.n, e.z) } }
end

-- The auction house's cheapest price when last seen, with Buy list.
local function auctionRung(id)
  local price, t = ns.AuctionPrices.Seen(id)
  price = tonumber(price)
  if not price then return nil end
  local text = ns.Format(L["Auction: about {money} each"], { money = ns.AuctionPrices.Money(math.floor(price)) }) .. readAt(t)
  return { { kind = "auction", text = text, link = ns.Links.Text("run:ah restock", L["Buy list"]) } }
end

-- The ladder --------------------------------------------------------------------------------------

-- Every rung for an item, from bags to auction (only those with something to say). want is how many more you want in
-- your bags (an alt's note asks for up to that many).
---@param id number item ID
---@param want number how many more you want
---@return table rungs { kind, text, link?, count?, name? } each
function WG.Ladder(id, want)
  local out = {}
  for _, part in ipairs({ bagsRung(id) or {}, bankRung(id) or {}, altRungs(id, want), vendorRung(id) or {}, auctionRung(id) or {} }) do
    for _, rung in ipairs(part) do out[#out + 1] = rung end
  end
  return out
end

-- A ladder's first line: "Linen Cloth · need 8", or that you carry enough.
function WG.Heading(id, want)
  if want <= 0 then return ns.Format(L["{item} · you carry enough"], { item = ns.ItemName(id) }) end
  return ns.Format(L["{item} · need {count}"], { item = ns.ItemName(id), count = want })
end

-- An item's ladder on a tooltip: "Linen Cloth · need 8", then a line per rung (or that nothing is known).
---@param tip table a tooltip
---@param id number item ID
---@param want number how many more you want
function WG.AddLines(tip, id, want)
  tip:AddLine(WG.Heading(id, want), T.RGB("text"))
  local rungs = WG.Ladder(id, want)
  for _, rung in ipairs(rungs) do tip:AddLine("  " .. rung.text, T.RGB("text2")) end
  if #rungs == 0 then tip:AddLine("  " .. L["Nowhere Vanguard knows of yet."], T.RGB("muted")) end
end

-- An item's ladder in chat, each rung with its button as a link.
function WG.Say(id, want)
  ns.Chat(WG.Heading(id, want))
  local rungs = WG.Ladder(id, want)
  for _, rung in ipairs(rungs) do ns.Chat("  " .. rung.text .. (rung.link and (" " .. rung.link) or "")) end
  if #rungs == 0 then ns.Chat("  " .. L["Nowhere Vanguard knows of yet."]) end
end

-- The ladders of a list of shortages ({ id, short } each) in chat, at most WG.MOST, then how many more.
function WG.SayAll(rows)
  for i = 1, math.min(#rows, WG.MOST) do WG.Say(rows[i].id, rows[i].short) end
  if #rows > WG.MOST then ns.Chat(ns.Format(L["+{count} more"], { count = #rows - WG.MOST })) end
end

-- /vg where <item>: the ladder for one more of an item (a link or its ID), or how to ask.
function WG.Command(rest)
  local id = tonumber((rest or ""):match("item:(%d+)") or (rest or ""):match("^%s*(%d+)%s*$"))
  if not id then return ns.Chat(L["Usage: /vg where <shift-click an item>"]) end
  WG.Say(id, math.max(1, (ns.GetModule("Errands").StockList()[id] or 1) - inBags(id)))
end

-- The bank rung's link: a bank run when the bank is open, else where to go.
ns.Links.Register("bankrun", function()
  local ER = ns.GetModule("Errands")
  if ER.bankOpen then return ER.BankRun() end
  ns.Chat(L["Open the bank: Bank run, under its window, takes what you are short of."])
end)

-- Notes for your other characters -----------------------------------------------------------------

-- This realm and side's notes: VanguardDB.notes[home key] = { [character] = { [itemID] = { n = how many, to = who
-- asked, base = how many they held then, t = when } } }.
function WG.Notes()
  VanguardDB.notes = type(VanguardDB.notes) == "table" and VanguardDB.notes or {}
  local key = ns.Home.Key()
  VanguardDB.notes[key] = type(VanguardDB.notes[key]) == "table" and VanguardDB.notes[key] or {}
  return VanguardDB.notes[key]
end

-- Leaves a note for a character: send n of an item to you. Chat says so.
function WG.LeaveNote(name, id, n)
  local me, record = ns.PlainText(ns.Client.Call("UnitName", "player")), ns.GetModule("Inventory").Characters()[name] or {}
  local base = ((record.bags or {})[id] or 0) + ((record.bank or {})[id] or 0)
  local notes = WG.Notes()
  notes[name] = type(notes[name]) == "table" and notes[name] or {}
  notes[name][id] = { n = n, to = me, base = base, t = ns.PlainNumber(ns.Client.Call("time")) or 0 }
  local said = L["Note left for {name}: send {count} {item} to {to}. It shows on their Town run."]
  ns.Chat(ns.Format(said, { name = name, count = n, item = ns.ItemName(id), to = me or "?" }))
end

-- A note link: "note:<character>:<itemID>:<count>".
ns.Links.Register("note", function(arg)
  local name, id, n = arg:match("^(.-):(%d+):(%d+)$")
  if name then WG.LeaveNote(name, tonumber(id), tonumber(n)) end
end)

-- Whether a note is done: this character's bags and bank, as Inventory read them after the note was left, hold that
-- many fewer than then. Judged from that record only, so a count the client hasn't loaded yet at login drops nothing.
local function done(note, id)
  local mine = ns.GetModule("Inventory").Mine()
  if (tonumber(mine.updated) or 0) <= (tonumber(note.t) or 0) then return false end
  local held = ((mine.bags or {})[id] or 0) + ((mine.bank or {})[id] or 0)
  return held <= (tonumber(note.base) or 0) - (tonumber(note.n) or 0)
end

-- This character's notes still to do, as { id, n, to }, by item ID; done ones are dropped.
function WG.MyNotes()
  local me = ns.PlainText(ns.Client.Call("UnitName", "player"))
  local mine, out = me and WG.Notes()[me], {}
  for id, note in pairs(type(mine) == "table" and mine or {}) do
    if type(note) == "table" and done(note, id) then mine[id] = nil elseif type(note) == "table" then out[#out + 1] = { id = id, n = note.n, to = note.to } end
  end
  table.sort(out, function(a, b) return a.id < b.id end)
  return out
end

-- How many notes are kept here (for every character), and the newest one's time.
function WG.NoteCount()
  local n, newest = 0, 0
  for _, notes in pairs(WG.Notes()) do
    for _, note in pairs(type(notes) == "table" and notes or {}) do n, newest = n + 1, math.max(newest, tonumber(note.t) or 0) end
  end
  return n, newest
end

-- Forgets every note here.
function WG.ForgetNotes()
  WG.Notes()
  VanguardDB.notes[ns.Home.Key()] = nil
end
