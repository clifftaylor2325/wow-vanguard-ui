-- Parts shared by Vanguard's quest windows (the quest dialog, and the quest
-- log): numbered lines for quests and gossip (W.Row lines, with Vanguard's quest
-- marks), reward cards with the item's icon, count and name in a border of its
-- quality color, and the faint crest behind a reading window's corner.

local ADDON, ns = ...
local L = ns.L

local T, W = ns.Theme, ns.Widgets

local QP = {}
ns.QuestParts = QP

-- A line is a list row tall; a reward card is CARD_W by CARD_H (a quality border, the icon, a two-line name);
-- GAP is the gap between cards (and between a card's icon and its edge).
QP.LINE_H, QP.CARD_W, QP.CARD_H, QP.GAP = T.ROW.height, 172, 36, T.SPACE.tight
-- Vanguard's quest marks, not the game's gossip icons: a "!" for a quest you can take, a "?" for one you can
-- turn in and the same "?" for one still in progress (QP.PaintLine tints them: gold, gold, muted).
QP.ICONS = { available = T.Icon("QuestBang"), ready = T.Icon("QuestQuery"), active = T.Icon("QuestQuery") }
-- How big a line's icon is, and how far the watermark crest sits down from the window's top (it sits
-- T.SPACE.col in from the right).
local ICON_SIZE, WATERMARK_DROP = 16, 6

-- Text ---------------------------------------------------------------------------------------

-- Text the client may hide: plain text, else "…" (hidden text is never compared or joined).
function QP.Plain(text)
  if ns.IsSecret(text) then return "…" end
  return type(text) == "string" and text or ""
end

-- The unit token of whoever is giving the quest: "questnpc", the one the game's own quest window reads, when
-- it exists (a shared quest's sharer, an object), else the gossip's "npc". A hidden answer keeps "npc".
function QP.GiverUnit()
  return ns.IsTrue(ns.CallIf(_G, "UnitExists", "questnpc")) and "questnpc" or "npc"
end

-- r, g, b for a quest of this level, from the game's difficulty colors; the theme's text otherwise.
function QP.LevelColor(level)
  local c = type(GetQuestDifficultyColor) == "function" and ns.PlainNumber(level) and GetQuestDifficultyColor(level)
  if type(c) == "table" and c.r then return c.r, c.g, c.b end
  return T.RGB("text")
end

-- A title (plain, else "…") with Quest guidance's "New" mark after it when the quest is new in WoW Forever.
function QP.WithMark(title, questID)
  local QG = ns.QuestGuide
  return QP.Plain(title) .. (QG and questID and QG.Mark(questID) or "")
end

-- "[12] Title" (just the title for a quest without a level), marked new when it is (QP.WithMark).
function QP.Titled(level, title, questID)
  level = ns.PlainNumber(level)
  if level and level > 0 then return string.format("[%d] %s", level, QP.WithMark(title, questID)) end
  return QP.WithMark(title, questID)
end

-- "1,250 XP" for a quest's XP reward (a whole number, thousands set apart).
function QP.XPText(xp)
  return ns.Format(L["{xp} XP"], { xp = ns.Grouped(xp) })
end

-- The money and XP a quest gives as text ("+1g 20s 0c  ·  1,250 XP"), then any extra parts; "" for none.
---@param money number|nil  copper, a plain number or nil
---@param xp number|nil  a plain number or nil
---@param extra string[]|nil
---@return string
function QP.MoneyText(money, xp, extra)
  local parts = {}
  if money and money > 0 then parts[#parts + 1] = "+" .. ns.GetModule("InfoStrip").Money(money) end
  if xp and xp > 0 then parts[#parts + 1] = QP.XPText(xp) end
  for _, part in ipairs(extra or {}) do parts[#parts + 1] = part end
  return table.concat(parts, "  ·  ")
end

-- Whether the game hides a quest's rewards, money and XP (QuestInfo_ShowRewards reads them outside the reward panel only
-- when C_QuestLog.ShouldShowQuestRewards(questID)). A missing call, no quest or a secret answer keeps them shown.
function QP.RewardsHidden(questID)
  if not questID then return false end
  local answer = ns.CallIf(C_QuestLog, "ShouldShowQuestRewards", questID)
  return not ns.IsSecret(answer) and answer == false
end

-- The money the open quest asks for to hand it in (copper): 0 for none, and 0 when the client can't say or
-- hides it (the game's own reward button asks before paying when this is above 0).
function QP.Cost()
  local cost = type(GetQuestMoneyToGet) == "function" and ns.PlainNumber(GetQuestMoneyToGet())
  return cost or 0
end

-- Whether taking the open quest flags you for PvP (the game's own Accept asks first when it does).
function QP.FlagsPVP()
  return ns.IsTrue(ns.CallIf(_G, "QuestFlagsPVP"))
end

-- The item that started the offered quest (QUEST_DETAIL's only value, questStartItemID: QuestLogDocumentation.lua), or
-- nil for an offer no item started or any other event. The game closes such an offer and leaves a tracker popup
-- (Blizzard_UIPanels_Game/Mainline/QuestFrame.lua, QuestFrame_OnEvent); Vanguard still shows it, but nothing accepts
-- it for you.
function QP.StartItem(event, itemID)
  local id = event == "QUEST_DETAIL" and ns.PlainNumber(itemID) or nil
  return id and id ~= 0 and id or nil
end

-- Lines ----------------------------------------------------------------------------------------

-- An objective's text with its count inside it (French kills, "Sanglier : 3/8 personnages tués") as
-- "Sanglier personnages tués", "3/8"; nil when there is none. A |4singular:plural; code left raw keeps its
-- plural (moved into the label, it no longer follows a number the client could choose by).
local function splitMiddle(text)
  local before, count, after = text:match("^(.-)%s*:?%s*(%d+/%d+)%s+(.+)$")
  if count then return before .. " " .. (after:gsub("|4[^:;]*:([^;]*);", "%1")), count end
end

-- An objective's text split into its label and its count ("Wolves slain: 3/8" or "3/8 Wolves slain" give
-- "Wolves slain", "3/8"); the count is nil when it has none. The quest log and the tracker both show it so.
function QP.SplitCount(text)
  local label, count = text:match("^(.-)%s*:?%s*(%d+/%d+)%s*$")
  if not count then count, label = text:match("^(%d+/%d+)%s+(.+)$") end
  if not count then label, count = splitMiddle(text) end
  return label and label ~= "" and label or text, count
end

-- A texture sized square; returns it.
function QP.Square(t, size)
  t:SetSize(size, size)
  return t
end

-- Gives a line its XP text, muted at the right edge (empty unless a window fills it); the line's text stops short of it.
local function addXP(b)
  b.xp = T.Text(b:CreateFontString(nil, "OVERLAY"), "small", "text2")
  b.xp:SetPoint("RIGHT", b, "RIGHT", -T.SPACE.gap, 0)
  b.text:SetPoint("RIGHT", b.xp, "LEFT", -T.SPACE.tight, 0)
  b.text:SetWordWrap(false)
  return b
end

-- A clickable line: a W.Row (a faint wash under the mouse, the rail and wash of a chosen line) holding an
-- icon, then its text.
function QP.Line(parent)
  local b = W.Row(parent, QP.LINE_H)
  b.icon = QP.Square(b:CreateTexture(nil, "ARTWORK"), ICON_SIZE)
  b.icon:SetPoint("LEFT", b, "LEFT", T.SPACE.gap, 0)
  b.text = T.Text(b:CreateFontString(nil, "OVERLAY"), "label", "text")
  b.text:SetPoint("LEFT", b.icon, "RIGHT", T.SPACE.gap, 0)
  b.text:SetJustifyH("LEFT")
  return addXP(b)
end

-- Adds hover handlers after a frame's own (a line's highlight). The frame is the module's own, so nothing here
-- needs the scope: it is a hook on a frame that is built once and never given away.
function QP.OnHover(frame, enter, leave)
  frame:HookScript("OnEnter", ns.Guard("quest line hover", enter))
  frame:HookScript("OnLeave", ns.Guard("quest line hover", leave))
end

-- Marks a line as the chosen one (the row's accent rail and wash), or clears it.
function QP.Mark(b, on)
  b:SetSelected(on)
end

-- The tint of a line's icon: the line's own tint if it names one; else a quest mark by its state (QP.ICONS), gold for
-- a quest to take and one to turn in and muted for one in progress (the same "?", told apart by its line's gold);
-- white for any other icon.
local function iconTint(spec)
  if spec.tint then return spec.tint end
  if not spec.quest then return "white" end
  if spec.icon == QP.ICONS.available then return "gold" end
  return spec.color == "gold" and "gold" or "muted"
end

-- Fills a line from { text, icon, color = { r, g, b } or token, select, quest }; number n before the text.
function QP.PaintLine(b, n, spec)
  b.text:SetText(n .. ".  " .. spec.text)
  if type(spec.color) == "table" then T.Color(b.text, spec.color[1], spec.color[2], spec.color[3]) else T.Color(b.text, spec.color or "text") end
  b.icon:SetTexture(spec.icon)
  T.Tint(b.icon, iconTint(spec))
  b.icon:SetShown(spec.icon ~= nil)
  b.spec = spec
  b:Show()
end

-- Reward cards ---------------------------------------------------------------------------------

-- The crown's size on the reward choice that sells for most, and its inset from the card's top-right corner.
QP.CROWN_SIZE, QP.CROWN_INSET = 12, 2

-- A card's crown: the gold mark in its top-right corner for the choice that sells for most, hidden until
-- the layout picks one (the upgrade arrow keeps the icon's top-left). Returns the card.
local function addCrown(c)
  c.crown = T.Tint(QP.Square(c:CreateTexture(nil, "OVERLAY"), QP.CROWN_SIZE), "gold")
  c.crown:SetTexture(T.Icon("Crown"))
  c.crown:SetPoint("TOPRIGHT", c, "TOPRIGHT", -QP.CROWN_INSET, -QP.CROWN_INSET)
  c.crown:Hide()
  return c
end

-- A card's name beside its icon: small text, at most two lines, ending a gap short of the card's right edge.
local function cardName(c)
  c.name = T.Text(c:CreateFontString(nil, "OVERLAY"), "small", "text")
  c.name:SetPoint("LEFT", c.icon, "RIGHT", 6, 0)
  c.name:SetPoint("RIGHT", c, "RIGHT", -T.SPACE.tight, 0)
  c.name:SetMaxLines(2)
end

-- A link in the open chat box on a Shift-click (the game's CHATLINK click); true when it linked, false with no chat
-- box open, no link or no ChatFrameUtil.TryInsertChatLink. Not protected (no combat check in ChatFrameUtil.InsertLink),
-- so it works in combat.
function QP.TryLink(link)
  local util = ChatFrameUtil
  if type(link) ~= "string" or type(util) ~= "table" or type(util.TryInsertChatLink) ~= "function" then return false end
  return util.TryInsertChatLink(link) == true
end

-- A modified click on a reward card (Shift links the item to the open chat box, Ctrl shows it in the dressing room),
-- as the game's reward buttons send it (QuestInfo.lua, QuestInfoRewardItemMixin:OnClick); true when it did one.
-- The dressing room is a UI panel, which the game won't let addon code show in a fight (UIParentPanelManager.lua
-- CheckProtectedFunctionsAllowed), so in a fight only the chat link is tried; a currency card has no link.
function QP.ModifiedClick(c)
  local link = c.item and c.item.link
  if not (IsModifiedClick() and type(link) == "string") then return false end
  if ns.InCombat() then return QP.TryLink(link) end
  if type(HandleModifiedItemClick) ~= "function" then return false end
  return HandleModifiedItemClick(link) == true
end

-- A quest's link in the open chat box on a Shift-click (the game's CHATLINK click), as the game's trackers and quest
-- log do first (Blizzard_QuestObjectiveTracker.lua OnBlockHeaderClick, Vanilla/QuestLogFrame.lua QuestLogTitleButton_OnClick,
-- ChatFrameUtil.TryInsertQuestLinkForQuestID in Shared/ChatFrameUtil.lua); true when it linked, false with no chat box
-- open (or the client lacks the call), so the click keeps its other meaning. Not protected, so it works in combat.
function QP.TryQuestLink(id)
  local util = ChatFrameUtil
  if type(util) ~= "table" or type(util.TryInsertQuestLinkForQuestID) ~= "function" then return false end
  return util.TryInsertQuestLinkForQuestID(id) == true
end

-- Opens the game's world map with the quest selected (after a fight, as other windows wait). The map opens on your
-- zone from the game's own code: Vanguard never runs the game's quest-details opener or sets the map's zone, as that
-- Blizzard Lua run from an addon taints the map's zone for the session, and each quest pin drawn after it is then set
-- up tainted (a blocked action in a fight, blamed on Vanguard).
function QP.ShowOnMap(id)
  if ns.WindowWaitsForCombat(L["The world map"]) then return end
  ns.CallIf(C_QuestLog, "SetSelectedQuest", id)
  ns.CallIf(_G, "OpenWorldMap")
end

-- A reward card: the icon (cropped, with its count), the name beside it, a border for its quality.
function QP.Card(parent)
  local c = T.Button(CreateFrame("Button", nil, parent))
  c:SetSize(QP.CARD_W, QP.CARD_H)
  c.icon = QP.Square(T.Crop(c:CreateTexture(nil, "ARTWORK")), QP.CARD_H - 6)
  c.icon:SetPoint("LEFT", c, "LEFT", 3, 0)
  c.count = T.Text(c:CreateFontString(nil, "OVERLAY"), "auraCount", "text")
  c.count:SetPoint("BOTTOMRIGHT", c.icon, "BOTTOMRIGHT", -1, 1)
  cardName(c)
  c:SetScript("OnClick", ns.Guard("click quest reward", QP.ModifiedClick))
  return QP.WireTooltip(addCrown(c))
end

-- The tooltip call of a card, by whether it is a quest log reward and whether it is a currency.
local TIP_CALLS = {
  [false] = { [false] = "SetQuestItem", [true] = "SetQuestCurrency" },
  [true] = { [false] = "SetQuestLogItem", [true] = "SetQuestLogCurrency" },
}

-- A currency reward card from the client's QuestRewardCurrencyInfo, filled into `place` (its kind, index and
-- the like); nil when the client gave no currency.
function QP.CurrencyItem(info, place)
  if type(info) ~= "table" or not ns.PlainNumber(info.currencyID) then return nil end
  place.name, place.texture, place.count, place.quality, place.currency = info.name, info.texture, info.totalRewardAmount, info.quality, true
  return place
end

-- Shows a card's tooltip: a quest log reward by its quest, a quest dialog reward by its slot, an item or a currency
-- (nothing when the client lacks the call). tipIndex is the place among rewards of its type where the game counts so.
function QP.ItemTooltip(c)
  local tip, item = GameTooltip, c.item
  local method = item and TIP_CALLS[item.questID ~= nil][item.currency == true]
  if not (tip and method and type(tip[method]) == "function") then return end
  tip:SetOwner(c, "ANCHOR_RIGHT")
  tip[method](tip, item.kind, item.tipIndex or item.index, not item.currency and item.questID or nil)
  tip:Show()
end

-- Hovering a card shows its item's tooltip; leaving hides it. Returns the card.
function QP.WireTooltip(c)
  c:HookScript("OnEnter", function(self) QP.ItemTooltip(self) end)
  c:HookScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
  return c
end

-- r, g, b for an item quality (nil for poor and common: they keep the theme's border).
function QP.QualityColor(quality)
  quality = ns.PlainNumber(quality)
  local get = C_Item and C_Item.GetItemQualityColor
  if not quality or quality < 2 or type(get) ~= "function" then return nil end
  local r, g, b = get(quality)
  if r then return { r, g, b } end
end

-- Functions run on every card as it's painted, each fn(card, item) (Modules/Upgrades.lua marks upgrades).
QP.cardHooks = {}

-- Adds fn(card, item) to run on every reward card as it's painted.
function QP.OnPaintCard(fn)
  QP.cardHooks[#QP.cardHooks + 1] = fn
end

-- Fills a card from { name, texture, count, quality, link } and shows it.
function QP.PaintCard(c, item)
  c.icon:SetTexture(item.texture)
  c.name:SetText(QP.Plain(item.name))
  local count = ns.PlainNumber(item.count)
  c.count:SetText(count and count > 1 and count or "")
  T.SetBorder(c, QP.QualityColor(item.quality))
  c.item = item
  for _, fn in ipairs(QP.cardHooks) do ns.Try("reward card", fn, c, item) end
  c:Show()
end

-- Reward sections --------------------------------------------------------------------------------

-- What an item sells to a vendor for (copper, C_Item.GetItemInfo's 11th return), or nil while the client
-- doesn't know it yet or hides it.
---@param link string|nil
---@return number|nil
function QP.SellPrice(link)
  local info = C_Item and C_Item.GetItemInfo
  if type(link) ~= "string" or type(info) ~= "function" then return nil end
  return ns.PlainNumber((select(11, info(link))))
end

-- What a stack of reward items sells for in all: the sell price of one times how many come (at least
-- one when the count is hidden), or nil while the price is unknown. Choices are compared by this.
---@param link string|nil
---@param count number|nil
---@return number|nil
function QP.StackPrice(link, count)
  local price = QP.SellPrice(link)
  return price and price * math.max(1, ns.PlainNumber(count) or 1)
end

-- The place of the one price above the rest, from n prices (nil for unknown): nil while any is unknown,
-- when two share the top, or when none is above 0. Quest automation and the reward crown both use it.
---@param prices table
---@param n number
---@return number|nil
function QP.TopSeller(prices, n)
  local best, bestPrice, tied = nil, 0, false
  for i = 1, n do
    local price = prices[i]
    if not price then return nil end
    if price > bestPrice then best, bestPrice, tied = i, price, false elseif price == bestPrice then tied = true end
  end
  return not tied and best or nil
end

-- The place of the choice that sells for most among a section's items (QP.TopSeller); nil for a section of
-- other rewards or of a single choice.
function QP.TopChoice(items)
  if #items < 2 or items[1].kind ~= "choice" then return nil end
  local prices = {}
  for i, item in ipairs(items) do prices[i] = QP.StackPrice(item.link, item.count) end
  return QP.TopSeller(prices, #items)
end

-- A section caption's line height, and the gap between two sections.
QP.CAPTION_H, QP.SECTION_GAP = 16, T.SPACE.gap

-- The client's own caption text by its global name, or nil when this client lacks it.
local function caption(name)
  local text = _G[name]
  return type(text) == "string" and text or nil
end

-- The choices' caption, worded as the game's quest frame words it (Mainline/QuestInfo.lua): one choice is
-- just received; two or more take the caption under choiceKey (chosen now, or received later).
local function choiceCaption(n, choiceKey)
  if n == 1 then return caption("REWARD_ITEMS_ONLY") end
  return caption(choiceKey)
end

-- A page's reward sections, { caption, items } each: the choices, then what you get anyway ("You will also
-- receive:" after choices, else "You will receive:").
local function rewardSections(choices, rewards, choiceKey)
  local out = {}
  if #choices > 0 then out[1] = { caption = choiceCaption(#choices, choiceKey), items = choices } end
  if #rewards > 0 then out[#out + 1] = { caption = caption(#choices > 0 and "REWARD_ITEMS" or "REWARD_ITEMS_ONLY"), items = rewards } end
  return out
end

-- The sections of a page where you pick one of the choices now.
function QP.ChooseSections(choices, rewards)
  return rewardSections(choices, rewards, "REWARD_CHOOSE")
end

-- The sections of choices you only receive (a finished quest in the log).
function QP.ReceiveSections(choices, rewards)
  return rewardSections(choices, rewards, "REWARD_CHOICES")
end

-- The required items' one section, captioned as the game's progress page is ("Required items:").
function QP.RequiredSection(items)
  return #items > 0 and { { caption = caption("TURN_IN_ITEMS"), items = items } } or {}
end

-- Requirements ---------------------------------------------------------------------------------

-- The money part of a needs line in the client's words ("Required Money: 1g 50s"), and whether you have
-- less than it (only when both figures are plain); nil for no money.
local function moneyPart(copper)
  if copper <= 0 then return nil, false end
  local have = ns.PlainNumber(type(GetMoney) == "function" and GetMoney() or nil)
  local text = (caption("REQUIRED_MONEY") or L["Needs"]) .. " " .. ns.GetModule("InfoStrip").Money(copper)
  return text, have ~= nil and have < copper
end

-- The group size part in the client's words ("Suggested Players [3]"), formatted as the game's quest frame
-- does; nil for none, or when the client lacks the words or they don't format.
local function groupPart(players)
  local fmt = caption("QUEST_SUGGESTED_GROUP_NUM")
  if players <= 0 or not fmt then return nil end
  local ok, text = pcall(string.format, fmt, players)
  return ok and text or nil
end

-- What a quest asks of you beside its objectives, as one line: the money it needs and the group it suggests
-- (plain numbers, 0 for none). Returns the text ("" for nothing) and whether you are short of the money.
function QP.Needs(copper, players)
  local money, short = moneyPart(ns.PlainNumber(copper) or 0)
  local parts = {}
  for _, part in ipairs({ money or false, groupPart(ns.PlainNumber(players) or 0) or false }) do
    if part then parts[#parts + 1] = part end
  end
  return table.concat(parts, "  ·  "), short
end

-- Paints a needs line from QP.Needs: muted, or in the danger colour while you are short of the money.
function QP.PaintNeeds(fs, text, short)
  fs:SetText(text)
  T.Color(fs, short and "bad" or "text2")
end

-- Shows or hides a card's crown; the name ends short of a shown crown so a long one never runs under it.
function QP.Crown(c, shown)
  c.crown:SetShown(shown)
  local room = shown and QP.CROWN_SIZE + QP.CROWN_INSET or 0
  c.name:SetPoint("RIGHT", c, "RIGHT", -T.SPACE.tight - room, 0)
end

-- A section's caption at y down the holder's left edge (none when the client has no words for it); returns the y under it.
local function placeCaption(lay, text, y)
  if not text then return y end
  local fs = lay.captions.Next()
  fs:SetPoint("TOPLEFT", lay.holder, "TOPLEFT", 0, -y)
  fs:SetText(text)
  fs:Show()
  return y + QP.CAPTION_H
end

-- A section's cards, lay.perRow to a row from y down, each painted (the crown on card top, if any), then
-- lay.onCard(card, item); returns the y under them.
local function placeCards(lay, items, y, top)
  for n, item in ipairs(items) do
    local c, col, row = lay.cards.Next(), (n - 1) % lay.perRow, math.floor((n - 1) / lay.perRow)
    c:SetPoint("TOPLEFT", lay.holder, "TOPLEFT", col * (QP.CARD_W + QP.GAP), -y - row * (QP.CARD_H + QP.GAP))
    QP.PaintCard(c, item)
    QP.Crown(c, n == top)
    if lay.onCard then lay.onCard(c, item) end
  end
  return y + math.ceil(#items / lay.perRow) * (QP.CARD_H + QP.GAP) - QP.GAP
end

-- A reward caption: small muted text over a section's cards.
function QP.Caption(parent)
  return T.Text(parent:CreateFontString(nil, "OVERLAY"), "small", "text2")
end

-- Lays reward sections out from the holder's top, each caption over its cards. lay is { holder, cards and
-- captions (QP.Pool), perRow, onCard (optional) }. Returns how tall they are (0 for none).
function QP.LayoutRewards(lay, sections)
  lay.cards.Reset()
  lay.captions.Reset()
  local y = 0
  for i, sec in ipairs(sections) do
    y = placeCaption(lay, sec.caption, y + (i > 1 and QP.SECTION_GAP or 0))
    y = placeCards(lay, sec.items, y, QP.TopChoice(sec.items))
  end
  return y
end

-- Your faction's crest, faint (T.CREST.watermark at T.CREST.wash), behind a reading window's top-right corner:
-- the quest dialog's and the quest log's. Hidden while the faction look is off.
function QP.Watermark(f)
  f.crest = T.Crest(f, T.CREST.watermark, "BORDER", T.CREST.wash)
  f.crest:SetPoint("TOPRIGHT", f, "TOPRIGHT", -T.SPACE.col, -WATERMARK_DROP)
  return f.crest
end

-- Pins on the world map ------------------------------------------------------------------------------

-- The world map canvas's zoom (1 when the map won't say): a pin on the canvas is scaled by it, so it undoes it.
local function canvasScale(map)
  local scale = type(map.GetCanvasScale) == "function" and ns.PlainNumber(map:GetCanvasScale())
  return (scale and scale > 0) and scale or 1
end

-- Puts a pin (Quest guidance's quest starts, Map layers' spots) on the world map's canvas at x, y (fractions of the
-- map, from its top left), at a steady size: scaled against the canvas's zoom (its border painted again for the new
-- scale), and its offset (in the pin's own, scaled units) made up for.
function QP.PlaceOnCanvas(p, map, x, y)
  local canvas, scale = map:GetCanvas(), canvasScale(map)
  p:ClearAllPoints()
  p:SetScale(1 / scale)
  T.RepaintFrame(p)
  p:SetPoint("CENTER", canvas, "TOPLEFT", x * canvas:GetWidth() * scale, -y * canvas:GetHeight() * scale)
  p:SetFrameLevel(canvas:GetFrameLevel() + 20)
  p:Show()
end

-- A pool of widgets made on demand by make(parent), shown in order, the rest hidden.
function QP.Pool(parent, make)
  local pool = { used = 0 }
  -- The next widget (made the first time it's needed).
  function pool.Next()
    pool.used = pool.used + 1
    pool[pool.used] = pool[pool.used] or make(parent)
    return pool[pool.used]
  end
  -- Hides every widget and starts over.
  function pool.Reset() for i = 1, #pool do pool[i]:Hide() end pool.used = 0 end
  return pool
end
