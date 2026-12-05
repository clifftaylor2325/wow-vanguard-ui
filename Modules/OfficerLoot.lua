-- Officer loot tools (off until switched on): a loot-rules / soft-reserve list kept on this
-- character. A reserve is a player's
-- name and an item (typed, or a link shift-clicked into /vg loot add). Next to the roll
-- tracker (Modules/Rolls.lua), a roll by a player who reserved the item being rolled for is
-- flagged "[SR]", and an item in the loot history lists who reserved it. The item a round is
-- for is the newest one the loot history says is still rolling, or the one /vg loot focus names.
-- Nothing is synced: addon messages are limited in instances, so the list is shared by hand.
-- A button puts it in the chat box (/p or /raid) for you to read and send with Enter; nothing
-- is sent for you, and nothing rolls, assigns or trades for anyone.

local ADDON, ns = ...

local L = ns.L

local OL = ns.Module("OfficerLoot", { defaults = { on = false }, live = true })

ns.Options.MODULE_INFO.OfficerLoot = { L["Officer loot tools"], L["A soft-reserve list shown next to the roll tracker, shared by hand, never synced (off until switched on)."] }

-- The longest chat line the game takes, kept under with room for the /p or /raid prefix and the
-- translated "Soft reserves: " head (the longest is 29 bytes).
OL.CHUNK = 230

-- The text between two names on one line, and between two lines of one chat part.
OL.NAME_SEP = ", "
OL.PART_SEP = " | "

-- Names and items -----------------------------------------------------------------------------

-- A player's name as compared: lower-case, without the "-Realm" the game adds across realms.
function OL.Norm(name)
  return (ns.Lower(tostring(name)):gsub("%-.*$", ""))
end

-- The realm a name carries, lower-case without spaces (a typed "Area 52" is the game's "Area52"); nil for a bare name.
function OL.Realm(name)
  local realm = ns.Lower(tostring(name)):match("%-(.+)$")
  return realm and realm:gsub("%s", "")
end

-- Whether two names are the same player: the same name, and not two different realms (a bare name matches any realm).
function OL.Same(a, b)
  local realmA, realmB = OL.Realm(a), OL.Realm(b)
  if realmA and realmB and realmA ~= realmB then return false end
  return OL.Norm(a) == OL.Norm(b)
end

-- The item text read as { id, name, lname }: a link gives its id and bracketed name, plain text its name. Nil when empty or secret.
function OL.Item(text)
  if type(text) ~= "string" or ns.IsSecret(text) then return nil end
  text = text:match("^%s*(.-)%s*$")
  if text == "" then return nil end
  local name = text:match("|h%[(.-)%]|h") or text
  return { id = tonumber(text:match("item:(%d+)")), name = name, lname = ns.Lower(name) }
end

-- Whether a stored reserve is for the item read by OL.Item: the same id when both have one, else the same name.
function OL.Match(entry, item)
  if item.id ~= nil and entry.id ~= nil then return entry.id == item.id end
  return entry.lname ~= nil and ns.Lower(entry.lname) == item.lname
end

-- The reserves kept on this character, a list of { player, item, id, lname }; made on first use.
function OL.Store()
  if type(VanguardCharDB) ~= "table" then return {} end
  if type(VanguardCharDB.lootReserves) ~= "table" then VanguardCharDB.lootReserves = {} end
  return VanguardCharDB.lootReserves
end

-- Whether the tools are on: the module is running and its one switch is on.
function OL.On()
  return OL.enabled == true and OL.settings ~= nil and OL.settings.on == true
end

-- The list changed: the next chat-box part starts over and the roll tracker is drawn again (while it runs).
function OL.Changed()
  OL.part = 0
  local R = ns.GetModule("Rolls")
  if R and R.frame and ns.ModuleLive("Rolls") then R.Paint() end
end

-- The list --------------------------------------------------------------------------------------

-- Adds a reserve; returns the entry, and true when it was there already. Nil when the player or item is empty.
function OL.Add(player, itemText)
  local item, list = OL.Item(itemText), OL.Store()
  if not item or type(player) ~= "string" or player == "" then return nil end
  for _, e in ipairs(list) do
    if OL.Same(e.player, player) and OL.Match(e, item) then return e, true end
  end
  local entry = { player = player, item = item.name, id = item.id, lname = item.lname }
  list[#list + 1] = entry
  OL.Changed()
  return entry, false
end

-- Removes the player's reserve on the item; returns how many went.
function OL.Remove(player, itemText)
  local item, list, gone = OL.Item(itemText), OL.Store(), 0
  if not item then return 0 end
  for i = #list, 1, -1 do
    if OL.Same(list[i].player, player) and OL.Match(list[i], item) then table.remove(list, i) gone = gone + 1 end
  end
  if gone > 0 then OL.Changed() end
  return gone
end

-- Forgets every reserve; returns how many there were.
function OL.Clear()
  local list = OL.Store()
  local n = #list
  for i = n, 1, -1 do list[i] = nil end
  OL.Changed()
  return n
end

-- The names that reserved the item (a link or a name), in the order they were added.
function OL.Holders(itemText)
  local item, out = OL.Item(itemText), {}
  if not item then return out end
  for _, e in ipairs(OL.Store()) do
    if OL.Match(e, item) then out[#out + 1] = e.player end
  end
  return out
end

-- Whether the player reserved the item (a link or a name).
function OL.Reserved(name, itemText)
  for _, holder in ipairs(OL.Holders(itemText)) do
    if OL.Same(holder, name) then return true end
  end
  return false
end

-- The reserves grouped by item, in the order each item was first added: { { item, names } }.
function OL.Groups()
  local out, at = {}, {}
  for _, e in ipairs(OL.Store()) do
    local key = e.id or ns.Lower(e.lname)
    if not at[key] then out[#out + 1] = { item = e.item, names = {} } at[key] = out[#out] end
    table.insert(at[key].names, e.player)
  end
  return out
end

-- The list as lines: "Item: name, name".
function OL.Lines()
  local out = {}
  for _, g in ipairs(OL.Groups()) do out[#out + 1] = g.item .. ": " .. table.concat(g.names, ", ") end
  return out
end

-- Sharing -----------------------------------------------------------------------------------------

-- A shared line's head: "Item: " on an item's first line, "Item (cont.): " on the lines after it.
local function lineHead(item, n)
  return ns.Format(n == 1 and L["{item}: "] or L["{item} (cont.): "], { item = item })
end

-- One item's reserves as lines of at most `room` bytes, cut between names (many reserves on one
-- item would not fit the chat box's 255 bytes on one line).
local function groupLines(g, room)
  local out, names = {}, {}
  for _, name in ipairs(g.names) do
    local now = lineHead(g.item, #out + 1) .. table.concat(names, OL.NAME_SEP)
    if #names > 0 and #now + #OL.NAME_SEP + #name > room then out[#out + 1] = now names = {} end
    names[#names + 1] = name
  end
  out[#out + 1] = lineHead(g.item, #out + 1) .. table.concat(names, OL.NAME_SEP)
  return out
end

-- The list cut into parts that each fit one chat line, the first starting "Soft reserves: ".
function OL.Chunks()
  local parts, now = {}, ""
  local head = L["Soft reserves: "]
  for _, g in ipairs(OL.Groups()) do
    for _, line in ipairs(groupLines(g, OL.CHUNK - #head)) do
      if now ~= "" and #now + #OL.PART_SEP + #line > OL.CHUNK then parts[#parts + 1] = now now = "" end
      now = now == "" and (#parts == 0 and head or "") .. line or now .. OL.PART_SEP .. line
    end
  end
  if now ~= "" then parts[#parts + 1] = now end
  return parts
end

-- Puts the next part of the list in the chat box behind prefix ("/p " or "/raid "); you read it and press Enter.
-- Without the game's call to open the chat box it prints the part to your own chat instead.
function OL.Share(prefix)
  local parts = OL.Chunks()
  if #parts == 0 then return ns.Chat(L["No reserves to share."]) end
  OL.part = (OL.part or 0) % #parts + 1
  local open = type(ChatFrameUtil) == "table" and ChatFrameUtil.OpenChat
  if type(open) ~= "function" then return ns.Chat(parts[OL.part]) end
  open(prefix .. parts[OL.part])
  if #parts > 1 then ns.Chat(ns.Format(L["Part {part} of {count} is in the chat box; click again for the next."], { part = OL.part, count = #parts })) end
end

-- Prints the list to your own chat.
function OL.Print()
  local lines = OL.Lines()
  if #lines == 0 then return ns.Chat(L["No reserves yet. /vg loot add <player> <item>"]) end
  ns.Chat(L["Soft reserves:"])
  for _, line in ipairs(lines) do ns.Chat(line) end
end

-- Commands --------------------------------------------------------------------------------------

-- The player and the item in "<player> <item>", with spaces around either fine; nil when there is no item.
local function playerAndItem(arg)
  return arg:match("^%s*(%S+)%s+(%S.-)%s*$")
end

-- /vg loot add <player> <item> (spaces around it are fine); true once a reserve is kept.
function OL.CmdAdd(arg)
  local player, item = playerAndItem(arg)
  local entry, had = OL.Add(player, item)
  if not entry then return ns.Chat(L["Use /vg loot add <player> <item or item link>."]) end
  local said = had and L["{player} already reserves {item}."] or L["Reserved: {item} for {player}."]
  ns.Chat(ns.Format(said, { player = entry.player, item = entry.item }))
  return true
end

-- /vg loot remove <player> <item> (spaces around it are fine).
function OL.CmdRemove(arg)
  local player, item = playerAndItem(arg)
  local gone = player and OL.Remove(player, item) or 0
  ns.Chat(gone > 0 and ns.Format(L["Removed the reserve for {player}."], { player = player }) or L["No such reserve. /vg loot list shows them."])
end

-- /vg loot focus <item>: the item the roll tracker flags reserves for; with nothing, goes back to following the loot history.
function OL.CmdFocus(arg)
  OL.focus = arg ~= "" and arg or nil
  OL.Changed()
  ns.Chat(OL.focus and ns.Format(L["Rolls are flagged for {item}."], { item = (OL.Item(arg) or {}).name }) or L["Rolls follow the item the loot history says is rolling."])
end

-- Forgets the reserves in `asked` that are still in the store (a reserve added since stays); returns how many went.
function OL.Forget(asked)
  local list, wanted, gone = OL.Store(), {}, 0
  for _, e in ipairs(asked) do wanted[e] = true end
  for i = #list, 1, -1 do
    if wanted[list[i]] then table.remove(list, i) gone = gone + 1 end
  end
  OL.Changed()
  return gone
end

-- The answer Yes to OL.AskClear: forgets the reserves the question counted and says how many went.
function OL.ClearAsked(asked)
  return function() ns.Chat(ns.Format(L["Forgot {count} reserve(s)."], { count = OL.Forget(asked) })) end
end

-- /vg loot clear and Clear every reserve: asks first (a "danger" question: it can't be undone), then forgets the
-- reserves it counted (one added while the question is open stays).
function OL.AskClear()
  if #OL.Store() == 0 then return ns.Chat(L["No reserves yet. /vg loot add <player> <item>"]) end
  local asked = { unpack(OL.Store()) }
  local question = ns.Format(L["Forget all {count} reserve(s) on this character? This can't be undone."], { count = #asked })
  ns.Ask(question, L["Clear"], OL.ClearAsked(asked), nil, "danger")
end

-- /vg loot with nothing, or with something it doesn't know: how to use it.
function OL.Usage()
  ns.Chat(L["Officer loot tools are on. /vg loot add <player> <item>, remove <player> <item>, list, clear, focus [item], off."])
end

-- The subcommands, by name.
OL.SUB = {
  add = OL.CmdAdd, remove = OL.CmdRemove, list = OL.Print, clear = OL.AskClear, focus = OL.CmdFocus,
}

-- Switches the tools on or off.
function OL.SetOn(on)
  if not OL.enabled then return ns.Chat(L["Officer loot tools are off in /vg > Modules."]) end
  OL.settings.on = on
  OL.Apply()
  ns.Chat(on and L["Officer loot tools on. /vg loot for what they do."] or L["Officer loot tools off."])
end

-- /vg loot ...
function OL.Command(rest)
  local sub, arg = (rest or ""):match("^(%S*)%s*(.-)%s*$")
  sub = sub:lower()
  if sub == "on" or sub == "off" then return OL.SetOn(sub == "on") end
  if sub == "roster" then return ns.GetModule("RaidTools").ToggleRoster() end
  if not OL.On() then return ns.Chat(L["Officer loot tools are off. /vg loot on switches them on."]) end
  local fn = OL.SUB[sub] or OL.Usage
  fn(arg)
end

-- Options ---------------------------------------------------------------------------------------

-- The box's Add: adds what was typed and closes the box, unless it was not a reserve (then the box
-- stays, with its text, under the usage line).
function OL.AddTyped(text)
  if OL.CmdAdd(text) then ns.HideText() end
end

-- Asks for "<player> <item>" in a box and adds it.
function OL.AskAdd()
  ns.AskText(L["Reserve: player, then item (or shift-click a link)"], OL.AddTyped, L["Add"])
end

-- The share and clear buttons of the card.
function OL.ShareRows()
  return {
    { "button", L["Print the reserve list to my chat"], OL.Print },
    { "button", L["Put the list in the party chat box"], function() OL.Share("/p ") end },
    { "button", L["Put the list in the raid chat box"], function() OL.Share("/raid ") end },
    { "button", L["Clear every reserve"], OL.AskClear },
  }
end

-- The card on the Combat tools page.
function OL.Rows()
  local get, set, default = ns.Options.LiveSetting("OfficerLoot", "on", function() OL.Apply() end)
  local rows = {
    { "header", L["Officer loot tools"] },
    { "text", L["A soft-reserve list next to the roll tracker, for a raid leader or officer. Kept on this character and shared by hand; nothing is synced, sent or rolled for you.\nFrom the chat box: /vg loot"] },
    { "check", L["Soft-reserve list"], get, set, default },
    { "button", L["Add a reserve"], OL.AskAdd },
  }
  return ns.Options.Append(rows, OL.ShareRows())
end
ns.Options.AddRows("tools", OL.Rows)

-- Follows the switch: the roll tracker is drawn again.
function OL.Apply()
  OL.Changed()
end

-- Module entry point (Core/Modules.lua): hands the roll tracker the list, and draws it again a frame later (the
-- module counts as running by then), so a start after login shows the [SR] flags at once.
function OL.Enable(settings)
  OL.settings = settings
  ns.GetModule("Rolls").reserve = OL
  if ns.ModulesBuilt() then ns.Soon("officer loot repaint", OL.Changed) end
end

-- Switched off: the roll tracker no longer has the list (no [SR] flags, no "Reserved:" lines) and is drawn again.
-- The reserves themselves stay on the character.
function OL.Disable()
  ns.GetModule("Rolls").reserve = nil
  OL.Changed()
end
