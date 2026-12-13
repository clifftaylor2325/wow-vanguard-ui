-- Bag cards (part of the Bags module): the combined bag's sections (Modules/BagSections.lua) as cards in two fixed
-- columns: what you reach for on the left (fresh loot, your groups, quest items, equipment, consumables and a card
-- for each bag the game keeps apart, a herb pouch or the keyring, Modules/BagPouches.lua), the bulk on the right
-- (trade goods, the rest, junk and free space), so a card never moves to the other column as you loot. Each card has
-- its title, a count and a fold, each character's own; a folded card hides its slots, and every card opens while you
-- search or while a spell waits for an item to target. Free space shows one real empty slot (dropping an item on it
-- puts the item there); its fold shows them all. The slots stay the game's, so using, dragging, search dimming and
-- tooltips work as before; only where they sit and whether they show changes, which the game allows in combat (the
-- file header of BagSections.lua).

local ADDON, ns = ...

local T, W = ns.Theme, ns.Widgets
local BG = ns.GetModule("Bags")

-- The card layout's numbers, in units: slots in a card's row, the space between the game's slots (ITEM_SPACING_X
-- and _Y in Blizzard_UIPanels_Game Mainline/ContainerFrame.lua), a card's padding, the space between cards in a
-- column and between the columns, under a card's title, and the game's space above the money line.
BG.CARD = { cols = 6, slotGap = 5, pad = T.SPACE.gap, gap = T.SPACE.gap, colGap = T.SPACE.col, underTitle = T.SPACE.tight, aboveMoney = 4 }

-- The right column's sections (the bulk); every other section, your groups included, sits in the left.
local RIGHT = { trade = true, other = true, junk = true }

-- Cards by section key, made as needed; BG.headers holds each card's title band, by the same key.
BG.cards = {}
BG.headers = {}

-- Whether a section is free space (the general bags' empty slots, or a special bag's: "empty:herb bag").
function BG.IsFree(key)
  return key == "empty" or key:find("^empty:") ~= nil
end

-- The column a section's card sits in: 2 for the bulk and free space, 1 for the rest.
local function columnOf(key)
  if RIGHT[key] or BG.IsFree(key) then return 2 end
  return 1
end

-- This character's cards that show the other way from their start (VanguardCharDB.bagFolds, key -> true): a card
-- folded, or a free-space card showing every empty slot.
function BG.Flips()
  VanguardCharDB.bagFolds = type(VanguardCharDB.bagFolds) == "table" and VanguardCharDB.bagFolds or {}
  return VanguardCharDB.bagFolds
end

-- Whether every card shows its slots now: while the search box has words (a match may be in a folded card) or a spell
-- waits for an item to target (a poison, an enchant: the game opens every bag for it).
function BG.AllOpen()
  local box = _G.BagItemSearchBox
  local words = type(box) == "table" and box:GetText() or ""
  return words ~= "" or (type(SpellCanTargetItem) == "function" and SpellCanTargetItem() == true)
end

-- How many of a section's slots show: a free-space card one (all once its fold is flipped), a folded card none
-- (all while BG.AllOpen), any other card all.
function BG.ShownCount(s)
  local flipped = BG.Flips()[s.key] == true
  if BG.IsFree(s.key) then return flipped and #s.buttons or 1 end
  if flipped and not BG.AllOpen() then return 0 end
  return #s.buttons
end

-- Flips a card's fold (a click on its title), and lays the cards out again.
function BG.ToggleFold(key)
  local flips = BG.Flips()
  flips[key] = not flips[key] or nil
  BG.SectionsChanged()
end

-- A card title's click handler: flips that card's fold (BG.ToggleFold).
function BG.FoldToggler(key)
  -- Folds or unfolds this card.
  return function() BG.ToggleFold(key) end
end

-- The game's slot size in this window and where the cards start (under the title and search row): the slot fills the
-- game's own grid width (its columns, its width less its padding), as the game draws it.
local function gridOf(frame)
  local cols, w = frame:GetColumns(), frame:CalculateWidth() - frame:GetPaddingWidth()
  return { slot = (w - (cols - 1) * BG.CARD.slotGap) / cols, top = frame:GetPaddingHeight() }
end

-- A card's width: its row of slots and its padding each side.
local function cardWidth(g)
  local C = BG.CARD
  return C.cols * g.slot + (C.cols - 1) * C.slotGap + 2 * C.pad
end

-- The rows of slots a card shows and their height (none: 0).
local function slotsHeight(s, g)
  local n = BG.ShownCount(s)
  if n == 0 then return 0 end
  local rows = math.ceil(n / BG.CARD.cols)
  return BG.CARD.underTitle + rows * g.slot + (rows - 1) * BG.CARD.slotGap
end

-- A card's height: its padding, its title band and its slots.
local function cardHeight(s, g)
  return 2 * BG.CARD.pad + BG.headers[s.key]:GetHeight() + slotsHeight(s, g)
end

-- A card's frame (made once per section key): the card look at the bag window's own frame level, so the game's slots
-- (a level above it) always draw over it; its title band along its top: the card title step with a count after it, a click on it folding the card.
local function cardOf(frame, s)
  local card = BG.cards[s.key]
  if card then return card end
  card = CreateFrame("Frame", nil, frame)
  card:SetFrameLevel(frame:GetFrameLevel())
  T.Panel(card, { raised = true, size = "card" })
  local header = W.SectionHeader(card, s.label, { collapsible = true, count = "", onToggle = BG.FoldToggler(s.key) })
  T.Text(header.text, "cardTitle", "text")
  header:SetPoint("TOPLEFT", BG.CARD.pad, -BG.CARD.pad)
  BG.cards[s.key], BG.headers[s.key] = card, header
  return card
end

-- A card's title and count, its chevron showing whether its slots show (down) or not (right), and its title band
-- as wide as the card leaves it (a card's own extra, such as Put away, takes its room from the right).
local function dressCard(card, s, g)
  local header = BG.headers[s.key]
  header:SetText(s.label)
  header.count:SetText(s.count or tostring(#s.buttons))
  header:SetCollapsed(BG.ShownCount(s) < #s.buttons)
  header:SetWidth(cardWidth(g) - 2 * BG.CARD.pad - (card.extraWidth or 0))
end

-- Puts a widget at x, y from the card area's top left: the padding inside the window's left edge, under the game's
-- title and search row.
local function put(widget, frame, g, x, y)
  widget:ClearAllPoints()
  widget:SetPoint("TOPLEFT", frame, "TOPLEFT", BG.PAD + x, -(g.top + y))
end

-- A card's slots, row by row under its title; the slots it does not show are hidden.
local function placeSlots(frame, s, g, x, y)
  local shown, C = BG.ShownCount(s), BG.CARD
  local top = y + C.pad + BG.headers[s.key]:GetHeight() + C.underTitle
  for i, button in ipairs(s.buttons) do
    local col, row = (i - 1) % C.cols, math.floor((i - 1) / C.cols)
    put(button, frame, g, x + C.pad + col * (g.slot + C.slotGap), top + row * (g.slot + C.slotGap))
    button:SetShown(i <= shown)
  end
end

-- One section's card at x, y: the card fitted round its title and slots; returns its height.
local function placeCard(frame, s, g, x, y)
  local card = cardOf(frame, s)
  BG.DressCard(card, s)
  dressCard(card, s, g)
  local h = cardHeight(s, g)
  put(card, frame, g, x, y)
  card:SetSize(cardWidth(g), h)
  card:Show()
  placeSlots(frame, s, g, x, y)
  if s.pouch then BG.DockPouch(s.pouch, card) end
  return h
end

-- One column's cards top to bottom from x; returns the height they take.
local function placeColumn(frame, g, entries, x)
  local y = 0
  for _, s in ipairs(entries) do
    y = y + placeCard(frame, s, g, x, y) + BG.CARD.gap
  end
  return math.max(0, y - BG.CARD.gap)
end

-- The sections split into the two columns, the pouch cards (BG.PouchSections) after the left's sections.
local function columns(list)
  local cols = { {}, {} }
  for _, s in ipairs(list) do table.insert(cols[columnOf(s.key)], s) end
  for _, s in ipairs(BG.PouchSections()) do table.insert(cols[1], s) end
  return cols
end

-- Hides every card (the plain grid, or sections empty now).
function BG.HideHeaders()
  for _, card in pairs(BG.cards) do card:Hide() end
end

-- The bag's bottom row: the currency tracker when the game shows one under the money line (the money line sits on
-- it), else the money line (also while the client hides its anchoring).
local function bottomRow(frame)
  local _, rel = ns.PlainPoint(frame.MoneyFrame, 1)
  if rel and rel ~= frame then return rel end
  return frame.MoneyFrame
end

-- While the cards show, the money line (with the currency tracker under it) sits the padding inside the window's
-- sides and bottom, as the cards do.
function BG.PadMoney(frame)
  if not BG.Sectioned(frame) then return end
  local row = bottomRow(frame)
  row:ClearAllPoints()
  row:SetPoint("BOTTOMLEFT", frame, "BOTTOMLEFT", BG.PAD, BG.PAD)
  row:SetPoint("BOTTOMRIGHT", frame, "BOTTOMRIGHT", -BG.PAD, BG.PAD)
end

-- The height of the bag's bottom rows: the money line, and when the currency tracker shows under it, the tracker
-- and the game's space between them (none while the client hides it).
local function bottomHeight(frame)
  local money, row = frame.MoneyFrame, bottomRow(frame)
  if row == money then return money:GetHeight() end
  local _, _, _, _, y = ns.PlainPoint(money, 1)
  return money:GetHeight() + (y or 0) + row:GetHeight()
end

-- The window's size for the cards: two columns with the padding each side and between them; the title and search
-- row, the taller column, the game's space above the money line, the bottom rows and the padding under them.
local function cardsSize(frame, g, height)
  local w = 2 * cardWidth(g) + BG.CARD.colGap + 2 * BG.PAD
  return w, g.top + height + BG.CARD.aboveMoney + bottomHeight(frame) + BG.PAD
end

-- The window fitted to the cards (cardsSize), then the search row and the capacity meter.
local function fitWindow(frame, g, height)
  BG.PadMoney(frame)
  frame:SetSize(cardsSize(frame, g, height))
  BG.FitSearch(frame)
  BG.ShowMeter(frame)
end

-- The cards' height: each column measured as it would be placed, the taller one.
local function measure(frame, list)
  local g, tallest = gridOf(frame), 0
  for _, col in ipairs(columns(list)) do
    local y = 0
    for _, s in ipairs(col) do y = y + cardHeight(s, g) + BG.CARD.gap end
    tallest = math.max(tallest, y - BG.CARD.gap)
  end
  return g, math.max(0, tallest)
end

-- Makes every section's card (once), the pouch cards' too, so its title band can be measured.
local function makeCards(frame, list)
  for _, col in ipairs(columns(list)) do
    for _, s in ipairs(col) do cardOf(frame, s) end
  end
end

-- The game's smallest bag scale (CONTAINER_SCALE in Blizzard_UIPanels_Game ContainerFrame.lua, a local there).
BG.GAME_MIN_SCALE = 0.75

-- Whether the bag of cards fits the screen as the game places it: at the game's smallest scale, under the screen's
-- top less the game's bag offset (CONTAINER_OFFSET_Y). Taller than that and part of it is off screen.
function BG.FitsScreen(frame, list)
  makeCards(frame, list)
  local g, height = measure(frame, list)
  local _, total = cardsSize(frame, g, height)
  local room = UIParent:GetHeight() - (_G.CONTAINER_OFFSET_Y or 85)
  return total * BG.GAME_MIN_SCALE <= room
end

-- The pouch windows among a column's cards (pouch -> true).
local function pouchesIn(col)
  local set = {}
  for _, s in ipairs(col) do
    if s.pouch then set[s.pouch] = true end
  end
  return set
end

-- Lays the cards out: each column's cards and slots placed (a pouch window no longer shown given its look back), and
-- the window fitted to the taller column.
function BG.Place(frame, list)
  makeCards(frame, list)
  local g, cols = gridOf(frame), columns(list)
  BG.HideHeaders()
  BG.UndockPouches(pouchesIn(cols[1]))
  local left = placeColumn(frame, g, cols[1], 0)
  local right = placeColumn(frame, g, cols[2], cardWidth(g) + BG.CARD.colGap)
  fitWindow(frame, g, math.max(left, right))
end

-- Lays the cards out again when whether every card opens changes: the search words come or go, or a spell starts or
-- stops waiting for an item to target.
local function openChanged()
  local open = BG.AllOpen()
  if open == BG.wasOpen then return end
  BG.wasOpen = open
  BG.SectionsChanged()
end

-- Watches the search box and the spell waiting for a target, which open every card while they last.
function BG.WatchOpen()
  local box = _G.BagItemSearchBox
  if type(box) == "table" then box:HookScript("OnTextChanged", ns.Guard("bag search opens cards", openChanged)) end
  ns.On("CURRENT_SPELL_CAST_CHANGED", openChanged)
end
