-- The AFK screen's away board (part of Modules/AfkScreen.lua): while the screen is up, a board above its card lists
-- what happened since it came up, in type large enough to read from across the room: whispers (each sender's count
-- and newest line, Battle.net whispers too), lines that held a phrase Chat watch watches for (Modules/ChatWatch.lua),
-- a group board post that fits you (WoW Forever: Modules/GroupFit.lua) and auctions the sales ledger heard sell
-- (Modules/AuctionLedger.lua). Newest first, at most AFK.BOARD_ROWS rows, then "and N more". Chat the game hides (a
-- line whose text or sender comes secret) is never read: the board only says, in one muted line, that some was
-- hidden. Other players' words are plain text (colour and link codes gone) in a font string, never a link, and
-- nothing goes to chat. Nothing is saved: the board starts empty each time the screen comes up and is forgotten when
-- the screen goes. The Away board switch under General → Look (on by default) turns it off.

local ADDON, ns = ...
local L = ns.L

local T = ns.Theme

local AFK = ns.GetModule("AfkScreen")

-- How many rows the board shows (the rest are "and N more"); its width, the gap above the card, the padding inside
-- it and the space between its lines (units).
AFK.BOARD_ROWS, AFK.BOARD_W, AFK.BOARD_GAP, AFK.BOARD_PAD, AFK.BOARD_LEAD = 4, 600, 16, 16, 6
-- The whisper events (a character's, a Battle.net friend's): each counts for its sender.
AFK.WHISPERS = { CHAT_MSG_WHISPER = true, CHAT_MSG_BN_WHISPER = true }
-- What each kind of row is called, for one and for more than one.
AFK.BOARD_KINDS = {
  whisper = { L["Whisper"], L["{count} whispers"] },
  watch = { L["Watched phrase"], L["{count} watched lines"] },
  group = { L["A group for you"], L["A group for you"] },
  sold = { L["Sold"], L["{count} sold"] },
}

-- The board while the screen is up: { rows = { [key] = a row }, seq (the last row's turn), hidden (some chat came
-- secret) }; nil while the screen is down or the switch is off. A row is { kind, count, detail, at (its turn) }.
AFK.away = nil

-- Collecting ------------------------------------------------------------------------------------

-- The screen came up: an empty board, with Away board on.
function AFK.StartBoard()
  AFK.away = AFK.settings.board == true and { rows = {}, seq = 0 } or nil
  AFK.PaintBoard()
end

-- The screen went (faded out, clicked away, stepped aside or the module stopped): the board is forgotten.
function AFK.EndBoard()
  AFK.away = nil
  AFK.PaintBoard()
end

-- One more of something under key: its count goes up, its detail is the newest and it moves to the top. The row.
local function note(kind, key, detail)
  local away = AFK.away
  local row = away.rows[key] or { kind = kind, count = 0 }
  away.seq = away.seq + 1
  row.count, row.detail, row.at = row.count + 1, detail, away.seq
  away.rows[key] = row
  return row
end

-- "Thrall: are you there?": a player's name to show and their line as plain text (no colour or link codes).
local function said(sender, text)
  return ns.Format(L["{who}: {text}"], { who = ns.Home.Display(sender), text = ns.GetModule("ChatExtras").Plain(text) })
end

-- A chat line while the board is up: one the game hides (its text or sender secret) is never read, only noted as
-- hidden; a whisper counts for its sender.
function AFK.OnBoardChat(event, text, sender)
  if not AFK.away then return end
  if ns.IsSecret(text) or ns.IsSecret(sender) then
    AFK.away.hidden = true
    return AFK.PaintBoard()
  end
  if not (AFK.WHISPERS[event] and type(text) == "string" and type(sender) == "string") then return end
  note("whisper", "whisper\1" .. sender, said(sender, text))
  AFK.PaintBoard()
end

-- A line held a watched phrase (Chat watch read it: plain strings): it counts under the phrase.
function AFK.NoteWatch(sender, text, phrase)
  if not AFK.away then return end
  note("watch", "watch\1" .. phrase, said(sender, text))
  AFK.PaintBoard()
end

-- A new group board post: one that fits you (your level, your role) counts under its sender, with its dungeon.
function AFK.NotePost(e)
  local GB = ns.GetModule("GroupBoard")
  if not (AFK.away and GB.FitsYou(e, GB.Level())) then return end
  note("group", "group\1" .. e.sender, ns.Format(L["{dungeon} · {line}"], { dungeon = e.dungeon.name, line = said(e.sender, e.text) }))
  AFK.PaintBoard()
end

-- A new ledger record: a sale the auction house told of (it names its auction) counts under its item, with what that
-- item's sales came to. A record first read from a mail is left out (its time is when the inbox was read).
function AFK.NoteRecord(r)
  if not (AFK.away and r.kind == "sold" and r.auction ~= nil) then return end
  local name = r.name or L["an item"]
  local row = note("sold", "sold\1" .. name, nil)
  row.amount = (row.amount or 0) + r.amount
  row.detail = ns.Format(L["{item} for {money}"], { item = name, money = ns.GetModule("InfoStrip").Money(row.amount) })
  AFK.PaintBoard()
end

-- Painting --------------------------------------------------------------------------------------

-- The rows, newest first.
local function newest(rows)
  local list = {}
  for _, row in pairs(rows) do list[#list + 1] = row end
  table.sort(list, function(a, b) return a.at > b.at end)
  return list
end

-- A row as it reads: what it is (and how many) in the accent, then its newest detail.
local function rowText(row)
  local names = AFK.BOARD_KINDS[row.kind]
  local what = row.count == 1 and names[1] or ns.Format(names[2], { count = row.count })
  return ns.Format(L["{what}: {detail}"], { what = T.Paint(what, "accent"), detail = row.detail })
end

-- Shows a line with its text and adds it to the lines in order, or hides it (no text).
local function showLine(fs, text, lines)
  fs:SetShown(text ~= nil)
  if not text then return end
  fs:SetText(text)
  lines[#lines + 1] = fs
end

-- The board's lines as they show now, top down: the title, the newest rows, "and N more" and the hidden-chat note.
local function fillLines(b, list, hidden)
  local lines = { b.title }
  for i, fs in ipairs(b.rows) do showLine(fs, list[i] and rowText(list[i]), lines) end
  local more = #list - AFK.BOARD_ROWS
  showLine(b.more, more > 0 and ns.Format(L["and {count} more"], { count = more }) or nil, lines)
  showLine(b.hidden, hidden and L["The game hid some chat while you were away."] or nil, lines)
  return lines
end

-- Stacks the lines top down inside the board and makes it as tall as they are.
local function stack(b, lines)
  local top = AFK.BOARD_PAD
  for _, fs in ipairs(lines) do
    fs:SetPoint("TOPLEFT", b, "TOPLEFT", AFK.BOARD_PAD, -top)
    top = top + math.ceil(select(2, fs:GetFont())) + AFK.BOARD_LEAD
  end
  b:SetHeight(top - AFK.BOARD_LEAD + AFK.BOARD_PAD)
end

-- The board as it is now: hidden while it is off, empty or the screen is down; else its lines, newest rows first.
function AFK.PaintBoard()
  local b, away = AFK.frame.board, AFK.away
  local list = away and newest(away.rows) or {}
  local shown = away ~= nil and (#list > 0 or away.hidden == true)
  b:SetShown(shown)
  if not shown then return end
  stack(b, fillLines(b, list, away.hidden))
  if #list > 0 then ns.Witness("33.1218", b:IsVisible(), "the away board had rows but did not show") end
end

-- Building --------------------------------------------------------------------------------------

-- One line of the board, in a role and colour: as wide as the board inside its padding, cut short on one line.
local function boardLine(b, role, color)
  local fs = ns.SingleLine(T.Text(b:CreateFontString(nil, "OVERLAY"), role, color))
  fs:SetWidth(AFK.BOARD_W - 2 * AFK.BOARD_PAD)
  return fs
end

-- The board's lines: the title, a line for each row, "and N more" and the hidden-chat note (both muted).
local function addLines(b)
  b.title = boardLine(b, "awayTitle", "text")
  b.title:SetText(L["While you were away"])
  b.rows = {}
  for i = 1, AFK.BOARD_ROWS do b.rows[i] = boardLine(b, "away", "text") end
  b.more, b.hidden = boardLine(b, "away", "muted"), boardLine(b, "away", "muted")
end

-- The board, a panel above the card (hidden until it has something), forgotten whenever the screen goes.
function AFK.BuildBoard(f, card)
  local b = T.Panel(CreateFrame("Frame", nil, f), { shadow = true })
  b:SetWidth(AFK.BOARD_W)
  b:SetPoint("BOTTOM", card, "TOP", 0, AFK.BOARD_GAP)
  addLines(b)
  b:Hide()
  f.board = b
  f:HookScript("OnHide", ns.Guard("afk board hide", AFK.EndBoard))
end

-- The chat events the board hears: the whispers, and every channel Chat watch can watch (for the hidden-chat note).
local function boardEvents()
  local events = { CHAT_MSG_BN_WHISPER = true }
  for event in pairs(ns.GetModule("ChatWatch").EVENTS) do events[event] = true end
  return events
end

-- The board's events and the three modules that tell it of something, each through a gate (installed once a session,
-- inert while the module is off; the group board is WoW Forever's alone).
function AFK.ListenBoard(scope)
  for event in pairs(boardEvents()) do scope:On(event, AFK.OnBoardChat) end
  scope:Gate("board hits", AFK.NoteWatch, function(gate) ns.GetModule("ChatWatch").OnHit(gate) end)
  scope:Gate("board sales", AFK.NoteRecord, function(gate) ns.AuctionLedger.OnRecord(gate) end)
  local GB = ns.GetModule("GroupBoard")
  if GB then scope:Gate("board posts", AFK.NotePost, function(gate) GB.OnPost(gate) end) end
end
