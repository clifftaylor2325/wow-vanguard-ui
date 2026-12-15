-- Noticed: when Vanguard sees you do by hand a job one of its switches can do for you (repairing at a merchant,
-- selling grays, declining duels, accepting quests and so on), it offers that switch once, on a card in the notice
-- lane (Core/Notices.lua): what it saw, what Vanguard can do, Turn it on and Show me. It only watches after the fact,
-- through the game's own calls hooked the safe way (hooksecurefunc), and never acts by itself. It keeps counts only,
-- no chat text and no names (VanguardDB.noticed, account-wide). Each offer shows once, at most one a session, and
-- never in a fight (the lane holds it). Turn it on writes the setting in the profile, so Change history's Undo puts
-- it back. The Noticed list under the General page's Notices card keeps every offer, taken or not, and the module's
-- switch on the Modules page stops the noticing.

local ADDON, ns = ...
local L = ns.L

local T, O = ns.Theme, ns.Options

local NO = ns.Module("Noticed", { defaults = {}, live = true })

O.MODULE_INFO.Noticed = { L["Noticed"], L["Offers a Vanguard switch once when it sees you do that job by hand."] }

-- The card: its width, inset, where its lines start (under the title), and how long it stays (seconds).
NO.WIDTH, NO.PAD, NO.TOP, NO.STAY = 300, T.SPACE.gap, 40, 30

-- Whether a duel you were asked to fight is waiting for your answer (DUEL_REQUESTED until it is answered).
NO.duelAsked = false

-- Whether a duel request was waiting: the decline that follows it is one by hand (a cancel later is a forfeit).
local function duelAnswered()
  local asked = NO.duelAsked
  NO.duelAsked = false
  return asked
end

-- Whether a quest accept was yours: Quest automation accepts shared quests through the same call (QA.accepting).
local function acceptedByHand()
  return not ns.GetModule("QuestAuto").accepting
end

-- Whether you are in a battleground (a release there is the one Quiet can do).
local function inBattleground()
  return select(2, IsInInstance()) == "pvp"
end

-- What Vanguard watches for: the switch it offers (module, setting), how many times by hand before it offers, the
-- game's call that is the job done by hand (hook: a global's name, or { table, name }) and when it counts (when), and
-- the words: what it saw (did, with {count}), what Vanguard can do (can) and the switch's short name.
NO.WATCHES = {
  { key = "repair", module = "Merchant", setting = "repair", need = 3, hook = "RepairAllItems", name = L["Repair at merchants"],
    did = L["You repaired by hand {count} times."], can = L["Vanguard can repair as a merchant's window opens."] },
  { key = "junk", module = "Merchant", setting = "junk", need = 3, name = L["Sell gray items"],
    did = L["You sold gray items by hand at {count} merchants."], can = L["Vanguard can sell them as a merchant's window opens."] },
  { key = "duels", module = "Quiet", setting = "duels", need = 4, hook = "CancelDuel", when = duelAnswered, name = L["Decline duels"],
    did = L["You declined {count} duels."], can = L["Vanguard can decline duels for you."] },
  { key = "guildInvites", module = "Quiet", setting = "guildInvites", need = 3, hook = "DeclineGuild", name = L["Decline guild invites"],
    did = L["You declined {count} guild invites."], can = L["Vanguard can decline guild invites for you."] },
  { key = "strangerGroups", module = "Quiet", setting = "strangerGroups", need = 3, hook = "DeclineGroup", name = L["Decline group invites from strangers"],
    did = L["You declined {count} group invites."], can = L["Vanguard can decline invites from people who aren't friends or guild."] },
  { key = "pvpRelease", module = "Quiet", setting = "pvpRelease", need = 3, hook = "RepopMe", when = inBattleground, name = L["Release in battlegrounds"],
    did = L["You released by hand {count} times in battlegrounds."], can = L["Vanguard can release for you there."] },
  { key = "accept", module = "QuestAuto", setting = "accept", need = 10, hook = "AcceptQuest", when = acceptedByHand, name = L["Accept quests"],
    did = L["You accepted {count} quests by hand."], can = L["Vanguard can accept quests as you open them."] },
  { key = "turnIn", module = "QuestAuto", setting = "turnIn", need = 10, hook = "GetQuestReward", name = L["Turn in quests"],
    did = L["You turned in {count} quests by hand."], can = L["Vanguard can turn in quests that have no reward to choose."] },
  { key = "resurrect", module = "AutoAccept", setting = "resurrect", need = 3, hook = "AcceptResurrect", name = L["Accept resurrections"],
    did = L["You accepted {count} resurrections by hand."], can = L["Vanguard can accept them for you."] },
  { key = "summons", module = "AutoAccept", setting = "summons", need = 3, hook = { "C_SummonInfo", "ConfirmSummon" }, name = L["Accept summons"],
    did = L["You accepted {count} summons by hand."], can = L["Vanguard can accept summons for you."] },
}

-- The watches by key.
NO.BY_KEY = {}
for _, w in ipairs(NO.WATCHES) do NO.BY_KEY[w.key] = w end

-- What is kept ----------------------------------------------------------------------------------

-- The account's record (VanguardDB.noticed): { counts = { key -> times }, offered = { key -> true } }, made on first use.
function NO.Store()
  local saved = VanguardDB.noticed
  if type(saved) ~= "table" then saved = {} end
  if type(saved.counts) ~= "table" then saved.counts = {} end
  if type(saved.offered) ~= "table" then saved.offered = {} end
  VanguardDB.noticed = saved
  return saved
end

-- A watch's setting table in the profile in use (with its module's defaults).
local function settingsOf(w)
  local m = ns.GetModule(w.module)
  return ns.Settings(w.module, m and m.defaults or {})
end

-- Whether a watch's switch is on already.
function NO.IsOn(w)
  return settingsOf(w)[w.setting] == true
end

-- Whether a watch may still be offered: its module runs, its switch is off, and it was never offered.
local function offerable(w)
  return ns.ModuleLive(w.module) and not NO.IsOn(w) and not NO.Store().offered[w.key]
end

-- The card ----------------------------------------------------------------------------------------

-- One line of the card under `above` (the lines' start when nil), wrapping in the card's width.
local function cardLine(card, above, role, color)
  local fs = T.Text(card:CreateFontString(nil, "OVERLAY"), role, color)
  fs:SetWidth(NO.WIDTH - 2 * NO.PAD)
  fs:SetJustifyH("LEFT")
  if above then fs:SetPoint("TOPLEFT", above, "BOTTOMLEFT", 0, -T.SPACE.tight) else fs:SetPoint("TOPLEFT", NO.PAD, -NO.TOP) end
  return fs
end

-- A button at the card's foot, left of `right` (the card's right edge when nil), that runs fn(the card's key).
local function cardButton(card, label, fn, right)
  local b = ns.WidenToLabel(ns.DialogButton(card, label, 0))
  b:SetHeight(T.CONTROL_H)
  if right then b:SetPoint("RIGHT", right, "LEFT", -T.SPACE.gap, 0) else b:SetPoint("BOTTOMRIGHT", -NO.PAD, NO.PAD) end
  b:SetScript("OnClick", ns.Guard("click noticed", function() fn(card.key) end))
  return b
end

-- The card: a floating panel the lane hangs in its spot, hidden until an offer, made once a session.
local function buildCard()
  local f = CreateFrame("Frame", "Vanguard_Noticed", UIParent)
  T.Panel(f, { shadow = true })
  f:SetSize(NO.WIDTH, NO.TOP + T.CONTROL_H + 2 * NO.PAD)
  ns.WindowTitle(f, L["Vanguard noticed"], { kind = "card", onClose = T.FadeOut, escape = true })
  f.did = cardLine(f, nil, "label", "text")
  f.can = cardLine(f, f.did, "small", "text2")
  f.turnOn = cardButton(f, L["Turn it on"], NO.TurnOn)
  f.showMe = cardButton(f, L["Show me"], NO.ShowMe, f.turnOn)
  f:Hide()
  return f
end

-- What a watch saw, in words, with its count now.
function NO.DidText(w)
  return ns.Format(w.did, { count = NO.Store().counts[w.key] or w.need })
end

-- Paints the card for one watch and sizes it to its words.
local function paint(card, w)
  card.key = w.key
  card.did:SetText(NO.DidText(w))
  card.can:SetText(w.can)
  local words = card.did:GetStringHeight() + T.SPACE.tight + card.can:GetStringHeight()
  card:SetHeight(NO.TOP + math.ceil(words) + T.SPACE.gap + T.CONTROL_H + 2 * NO.PAD)
end

-- The lane's turn for the card: painted and shown for a while, and only now kept as offered; once the module stopped
-- meanwhile nothing shows and the session may offer again.
local function showCard(key)
  if not (NO.scope and NO.scope:Running()) then NO.offeredThisSession = false return false end
  NO.Store().offered[key] = true
  NO.card = NO.card or buildCard()
  paint(NO.card, NO.BY_KEY[key])
  T.FadeIn(NO.card)
  ns.AutoHide(NO.card, NO.STAY)
  if key == "repair" then ns.WitnessFit("33.1200", NO.card) elseif key == "duels" then ns.WitnessFit("33.1201", NO.card) end
  return true
end

-- The offer ---------------------------------------------------------------------------------------

-- Offers a watch's switch: once ever (kept as offered when the card shows), at most one a session, through the notice
-- lane, which holds it through a fight and puts it on the session's list.
function NO.Offer(w)
  if NO.offeredThisSession then return end
  NO.offeredThisSession = true
  NO.card = NO.card or buildCard()
  ns.Notices.Post({ key = "noticed", frame = NO.card, show = showCard, args = { w.key }, title = L["Vanguard noticed"],
    text = NO.DidText(w), link = "noticed:" .. w.key })
end

-- The job was done by hand once more: counted while it can still be offered, and offered at its count.
function NO.Count(key)
  local w = NO.BY_KEY[key]
  if not (NO.scope and NO.scope:Running()) or not offerable(w) then return end
  local counts = NO.Store().counts
  counts[key] = (counts[key] or 0) + 1
  if counts[key] >= w.need then NO.Offer(w) end
end

-- Turn it on: the watch's switch on in the profile (Change history's Undo puts it back), the card away, a line in chat.
function NO.TurnOn(key)
  local w = NO.BY_KEY[key]
  if not w then return end
  settingsOf(w)[w.setting] = true
  if NO.card and NO.card:IsShown() then T.FadeOut(NO.card) end
  ns.Chat(ns.Format(L["{name}: on. Undo puts it back (/vg changes)."], { name = w.name }))
  O.Refresh()
end

-- Show me: the options at the watch's switch (its row, else its module's first setting).
function NO.ShowMe(key)
  local w = NO.BY_KEY[key]
  if not w then return end
  if NO.card and NO.card:IsShown() then T.FadeOut(NO.card) end
  local hit = O.SettingHit(w.module, w.setting) or O.ModuleHit(w.module)
  if hit then return O.OpenHit(hit) end
  O.Show("modules")
end
ns.Links.Register("noticed", NO.ShowMe)

-- Watching ---------------------------------------------------------------------------------------

-- The function a watch's hook names, as the table it lives on and the key, or nil when this client lacks it.
local function hookTarget(hook)
  local t, name = _G, hook
  if type(hook) == "table" then t, name = _G[hook[1]], hook[2] end
  if type(t) == "table" and type(t[name]) == "function" then return t, name end
end

-- What a watch's hook does: counts the job, when it counts (w.when).
local function counter(w)
  return function()
    if not w.when or w.when() then NO.Count(w.key) end
  end
end

-- Hooks a game call (hook, as a watch names it) through the module's scope: a gate, installed once a session and inert
-- while the module is off; nothing on a client without the call or without hooksecurefunc.
local function gateHook(scope, key, hook, fn)
  local t, name = hookTarget(hook)
  if not t or type(hooksecurefunc) ~= "function" then return end
  scope:Gate(key, fn, function(gate)
    if t == _G then hooksecurefunc(name, ns.Guard(key, gate)) else hooksecurefunc(t, name, ns.Guard(key, gate)) end
  end)
end

-- How many gray items the bags hold now, by Merchant's own reckoning.
local function grays()
  return #ns.GetModule("Merchant").Junk()
end

-- A merchant opened: the grays are counted while selling them could be offered.
local function merchantShown()
  NO.graysBefore = offerable(NO.BY_KEY.junk) and grays() or nil
end

-- The merchant closed: fewer grays than when it opened is one visit that sold them by hand.
local function merchantClosed()
  local before = NO.graysBefore
  NO.graysBefore = nil
  if before and grays() < before then NO.Count("junk") end
end

-- Module entry point (Core/Modules.lua): the hooks (once a session), the merchant visit and the duel request (an
-- accepted one is no longer waiting).
function NO.Enable(_, scope)
  for _, w in ipairs(NO.WATCHES) do
    if w.hook then gateHook(scope, "noticed " .. w.key, w.hook, counter(w)) end
  end
  gateHook(scope, "noticed duel accepted", "AcceptDuel", function() NO.duelAsked = false end)
  scope:On("MERCHANT_SHOW", merchantShown)
  scope:On("MERCHANT_CLOSED", merchantClosed)
  scope:On("DUEL_REQUESTED", function() NO.duelAsked = true end)
  scope:On("DUEL_FINISHED", function() NO.duelAsked = false end)
end

-- The module going off mid-session: the card goes (the hooks stay, counting nothing).
function NO.Disable()
  if NO.card then NO.card:Hide() end
  NO.graysBefore, NO.duelAsked = nil, false
end

-- The General page: the Noticed list ---------------------------------------------------------------

-- Why a Turn on button is greyed: its switch is on.
local function alreadyOn()
  return L["It's on."]
end

-- One offered watch's rows: what Vanguard saw, and its Turn on button (greyed once the switch is on).
local function offerRows(w)
  return {
    { "text", NO.DidText(w) .. " " .. w.can, "note" },
    { "button", ns.Format(L["Turn on: {name}"], { name = w.name }), function() NO.TurnOn(w.key) end,
      function() return not NO.IsOn(w) end, why = alreadyOn },
  }
end

-- Under the Notices card: what Noticed does, its switch, and every offer it made, taken or not.
local function noticedRows()
  local words = L["When Vanguard sees you do by hand a job it can do, it offers that switch once. It only counts, never acts, and offers nothing in a fight."]
  local rows = { { "subhead", L["Noticed"] }, { "text", words, "note" }, O.ModuleRow("Noticed") }
  for _, w in ipairs(NO.WATCHES) do
    for _, row in ipairs(NO.Store().offered[w.key] and offerRows(w) or {}) do rows[#rows + 1] = row end
  end
  return rows
end
O.AddRows("general", noticedRows)
