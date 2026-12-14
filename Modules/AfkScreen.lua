-- The AFK screen: while you're away (/afk, or the game marks you idle), a
-- painted scene for your faction fills the screen under a dim (only the dim
-- while the AFK scene switch under Look is off) and a card shows your name in your class color, your level and
-- class, the zone, how long you've been away, the time, and your XP bar. Under
-- the card, in your faction's heading font and crest color, sits your faction's
-- passage: Varian's last letter to Anduin for the Alliance, the Blood Oath of
-- the Horde for the Horde (gone while the faction look is off).
-- Moving, typing or a fight brings everything back, and a click on the screen
-- puts it away until the next time; a ready check or any popup puts it away at
-- once. It stays shut in dungeons, raids, battlegrounds and arenas and while
-- you cast (tried again once, 30 s on). It shows only out of combat, and it's
-- drawn over the UI rather than hiding it, so nothing secure is touched. Above the card, the away board
-- (Modules/AfkBoard.lua) lists what happened since the screen came up.

local ADDON, ns = ...

local T = ns.Theme
local L = ns.L

local AFK = ns.Module("AfkScreen", { defaults = { scene = true, board = true }, live = true })

AFK.CARD_W, AFK.CARD_H, AFK.BAR_H = 380, 132, 6
-- How dark the dim is: over the screen alone, and lighter over the painted scene.
AFK.DIM, AFK.SCENE_DIM = 0.75, 0.45
-- How far (units) in from each side the zone line stays, clear of the crest (14 in, 44 wide, 8 gap).
AFK.CREST_CLEAR = 66
-- The passage under the card, in your faction's heading font: how wide it wraps, its size over the title's.
AFK.PASSAGE_W, AFK.PASSAGE_UP = 640, 3
-- How dark the band behind the passage is: the crest's red reaches only 4.2:1 on black, so over the canyon's
-- bright sand it needs this much shade to stay above 3:1 for large text.
AFK.PASSAGE_SHADE = 0.7
-- Kept shut while you cast; tried again once this many seconds later.
AFK.RETRY = 30
-- The instances it stays shut in (ns.Where): dungeons, raids, battlegrounds and arenas.
AFK.SHUT_IN = { party = true, raid = true, pvp = true, arena = true }
-- The game's calls that show a prompt (a popup, the role check, a queue): the screen steps aside after each.
AFK.PROMPTS = { "StaticPopup_Show", "StaticPopupSpecial_Show" }

-- The backdrop passage for each faction (shown while the faction look is on).
AFK.PASSAGES = {
  Alliance = {
    text = L["My son, a terrible darkness has returned to our world. As before, it seeks to annihilate everything that we hold dear. I go to face it, knowing I may not return. All my life I have lived by the sword. I've seen kingdoms burn, and watched brave heroes die in vain. It's been difficult for me to trust after losing so much. But from you I have learned patience, tolerance, and faith. Anduin, I now believe as you do, that peace is the noblest aspiration. But to preserve it, you must be willing to fight!"],
    by = L["Varian Wrynn, to his son Anduin"],
  },
  Horde = {
    text = L["Lok'tar ogar! Victory or death - it is these words that bind me to the Horde. For they are the most sacred and fundamental of truths to any warrior of the Horde. I give my flesh and blood freely to the Warchief. I am the instrument of my Warchief's desire. I am a weapon of my Warchief's command. From this moment until the end of days I live and die - For the Horde!"],
    by = L["The Blood Oath of the Horde"],
  },
}

-- Values ---------------------------------------------------------------------------------------

-- Calls a client function by name; nil when this client doesn't have it.
local ask = ns.Client.Call

-- Text from the client, or "" when it's missing or hidden.
local function plain(text)
  if ns.IsSecret(text) or type(text) ~= "string" then return "" end
  return text
end

-- True while the game marks you away (a hidden answer counts as no).
function AFK.Away()
  local away = ask("UnitIsAFK", "player")
  return not ns.IsSecret(away) and away == true
end

-- "Level 42 Warrior" (either part left out when the client can't say).
function AFK.Who()
  local level, class = ns.PlainNumber(ask("UnitLevel", "player")), plain((ask("UnitClass", "player")))
  if not level then return class end
  return (ns.Format(L["Level {level} {class}"], { level = level, class = class }):gsub("%s+$", ""))
end

-- The zone, with the spot within it when there is one: "Elwynn Forest  ·  Goldshire".
function AFK.Where()
  local zone, spot = plain(ask("GetRealZoneText")), plain(ask("GetSubZoneText"))
  if spot ~= "" and spot ~= zone then return zone .. "  ·  " .. spot end
  return zone
end

-- How long you've been away, as "Away 3:07" or "Away 1:03:07".
function AFK.AwayText(seconds)
  local s = math.floor(seconds)
  local time = string.format("%d:%02d:%02d", math.floor(s / 3600), math.floor(s / 60) % 60, s % 60)
  if s < 3600 then time = string.format("%d:%02d", math.floor(s / 60), s % 60) end
  return ns.Format(L["Away {time}"], { time = time })
end

-- Your class color (r, g, b), or the accent when the client can't say.
local function classColor()
  local _, class = ask("UnitClass", "player")
  local c = not ns.IsSecret(class) and RAID_CLASS_COLORS and RAID_CLASS_COLORS[class]
  if c then return c.r, c.g, c.b end
  return T.RGB("accent")
end

-- Painting ---------------------------------------------------------------------------------------

-- The XP bar: your XP into this level, hidden wherever the XP data bar hides (the cap, XP gain locked, the realm's
-- rules) or when the client gives no figures.
local function paintXP(bar)
  local cur, max = ns.PlainNumber(ask("UnitXP", "player")), ns.PlainNumber(ask("UnitXPMax", "player"))
  local show = cur ~= nil and max ~= nil and max > 0 and not ns.GetModule("DataBars").XPHidden()
  bar:SetShown(show)
  if not show then return end
  bar:SetMinMaxValues(0, max)
  T.SetBarValue(bar, cur)
end

-- Your faction's passage under the card, in the crest's color on a dark band; gone while the faction look is off.
function AFK.FillPassage()
  local f, faction = AFK.frame, T.Faction()
  local passage = faction and AFK.PASSAGES[faction]
  f.passage:SetShown(passage ~= nil)
  f.by:SetShown(passage ~= nil)
  f.passageShade:SetShown(passage ~= nil)
  if not passage then return end
  T.TextSize(f.passage, T.RoleSize("title") + AFK.PASSAGE_UP)
  f.passage:SetText(passage.text)
  f.by:SetText(passage.by)
  f.passage:SetTextColor(T.RGB(T.CRESTS[faction][2]))
end

-- How far the card's centre sits above the screen's, before the passage asks for more room (units).
AFK.CARD_RISE = 60

-- Raises the card by however far the passage's band would run below the screen's bottom edge (a long
-- translation at a large Text size on a short screen), but never past the screen's top.
function AFK.KeepOnScreen()
  local f = AFK.frame
  f.card:SetPoint("CENTER", f, "CENTER", 0, AFK.CARD_RISE)
  local bottom = ns.PlainNumber(f.passageShade:GetBottom())
  local room = (ns.PlainNumber(f:GetTop()) or 0) - (ns.PlainNumber(f.card:GetTop()) or 0)
  local overflow = f.passageShade:IsShown() and bottom and math.max(0, -bottom) or 0
  f.card:SetPoint("CENTER", f, "CENTER", 0, AFK.CARD_RISE + math.min(overflow, math.max(0, room)))
end

-- The passage as it reads now, with the card kept so that all of it is on screen.
function AFK.PaintPassage()
  AFK.FillPassage()
  AFK.KeepOnScreen()
end

-- Your faction's painted scene under a lighter dim (the camp for anyone else), or the plain dim while the switch is off.
-- The whole picture fills the screen (a 2:1 scene a little narrower on a 16:9 screen; nothing is cut off).
-- The scene's file loads only when the screen first shows.
function AFK.PaintScene()
  local f, on = AFK.frame, AFK.settings.scene == true
  f.scene:SetShown(on)
  T.Tint(f.dim, "shade", on and AFK.SCENE_DIM or AFK.DIM)
  if not on then return end
  f.scene:SetTexture(T.MEDIA .. "Art\\" .. T.AFK_SCENES[ns.FactionArt.Faction()])
end

-- The scene, the card's texts and bar, as they are now.
function AFK.Paint()
  local f = AFK.frame
  AFK.PaintScene()
  f.name:SetText(plain(ask("UnitName", "player")))
  f.name:SetTextColor(classColor())
  f.who:SetText(AFK.Who())
  f.where:SetText(AFK.Where())
  AFK.Tick()
  paintXP(f.xp)
  AFK.PaintPassage()
end

-- The time away and the clock (once a second while the screen shows).
function AFK.Tick()
  local f = AFK.frame
  f.away:SetText(AFK.AwayText((ask("GetTime") or 0) - (AFK.since or 0)))
  f.clock:SetText(ns.GetModule("InfoStrip").TEXT.clock() or "")
end

-- Showing ---------------------------------------------------------------------------------------

-- Whether a cast answer says you're casting (a hidden one counts as yes).
local function busy(name)
  return ns.IsSecret(name) or name ~= nil
end

-- Whether you're casting or channelling a spell.
local function casting()
  return busy((ask("UnitCastingInfo", "player"))) or busy((ask("UnitChannelInfo", "player")))
end

-- Tries the screen again once each time you're away, AFK.RETRY seconds on (the cast that kept it shut may be over).
local function retryLater()
  if AFK.retried then return end
  AFK.retried = true
  C_Timer.After(AFK.RETRY, ns.Guard("timer afk retry", AFK.Update))
end

-- Dims the screen and shows the card (not in combat, an instance or a cast, and not again once you've clicked
-- it away). A cast that keeps it shut schedules one retry.
function AFK.Open()
  if AFK.frame:IsShown() or AFK.dismissed or ns.InCombat() or AFK.SHUT_IN[ns.Where()] then return end
  if casting() then
    retryLater()
    return
  end
  AFK.Paint()
  AFK.StartBoard()
  T.FadeIn(AFK.frame, 0.4)
end

-- Puts the screen away (you're back, a fight started, or you clicked it).
function AFK.Close()
  if AFK.frame:IsShown() then T.FadeOut(AFK.frame, 0.2) end
end

-- Something needs you (a ready check, a popup): the screen goes at once, with no fade, so your first click lands
-- on the prompt, and stays away until you're next marked away (as a click puts it away).
function AFK.StepAside()
  if AFK.Away() then AFK.dismissed = true end
  AFK.frame:Hide()
  AFK.frame:SetAlpha(1)
end

-- Your away flag changed (or a fight ended): show the screen while you're away, put it away when you're
-- back. The time away counts from when the flag came on, so a fight in between doesn't start it over.
function AFK.Update()
  if not AFK.scope:Running() then return end
  if AFK.Away() then
    AFK.since = AFK.since or ask("GetTime") or 0
    return AFK.Open()
  end
  AFK.since, AFK.dismissed, AFK.retried = nil, false, false
  AFK.Close()
end

-- Building ---------------------------------------------------------------------------------------

-- One line of the card's text, under the line before it.
local function line(card, role, color, anchor, gap)
  local fs = T.Text(card:CreateFontString(nil, "OVERLAY"), role, color)
  fs:SetPoint("TOP", anchor, anchor == card and "TOP" or "BOTTOM", 0, -gap)
  return fs
end

-- Keeps the zone line clear of the crest: a long zone and spot wrap to a second line, centered, not under it.
local function boundWhere(fs)
  fs:SetWidth(AFK.CARD_W - 2 * AFK.CREST_CLEAR)
  fs:SetJustifyH("CENTER")
  fs:SetMaxLines(2)
end

-- The card's texts: name, who, where, and the time away and the clock along its bottom.
local function addTexts(f, card)
  f.name = line(card, "title", false, card, 14)
  f.who = line(card, "label", "text2", f.name, 4)
  f.where = line(card, "label", "text", f.who, 8)
  boundWhere(f.where)
  f.away = T.Text(card:CreateFontString(nil, "OVERLAY"), "small", "text2")
  f.away:SetPoint("BOTTOMLEFT", card, "BOTTOMLEFT", 12, AFK.BAR_H + 16)
  f.clock = T.Text(card:CreateFontString(nil, "OVERLAY"), "small", "text2")
  f.clock:SetPoint("BOTTOMRIGHT", card, "BOTTOMRIGHT", -12, AFK.BAR_H + 16)
end

-- Your faction's crest at the card's left, while the faction look is on.
local function addCrest(f, card)
  f.crest = T.Crest(card, 44)
  f.crest:SetPoint("TOPLEFT", card, "TOPLEFT", 14, -14)
end

-- A dark band behind the passage and its attribution, over the scene, so the crest's color stays legible on it.
local function addPassageShade(f)
  f.passageShade = T.Tint(f:CreateTexture(nil, "BACKGROUND", nil, 1), "shade", AFK.PASSAGE_SHADE)
  f.passageShade:SetTexture(T.WHITE)
  f.passageShade:SetPoint("TOPLEFT", f.passage, "TOPLEFT", -24, 12)
  f.passageShade:SetPoint("TOPRIGHT", f.passage, "TOPRIGHT", 24, 12)
  f.passageShade:SetPoint("BOTTOM", f.by, "BOTTOM", 0, -12)
end

-- The passage under the card (a title, so it takes the faction's heading font), centered
-- and wrapped, with who said it beneath.
local function addPassage(f, card)
  f.passage = T.Text(f:CreateFontString(nil, "OVERLAY"), "title", false)
  T.TextSize(f.passage, T.RoleSize("title") + AFK.PASSAGE_UP)
  f.passage:SetWidth(AFK.PASSAGE_W)
  f.passage:SetJustifyH("CENTER")
  f.passage:SetSpacing(4)
  f.passage:SetPoint("TOP", card, "BOTTOM", 0, -36)
  f.by = T.Text(f:CreateFontString(nil, "OVERLAY"), "label", "text2")
  f.by:SetPoint("TOP", f.passage, "BOTTOM", 0, -10)
  addPassageShade(f)
end

-- The XP bar along the card's bottom, a window meter (T.Meter).
local function addXP(f, card)
  f.xp = T.BarColor(T.Meter(CreateFrame("StatusBar", nil, card)), "xp")
  f.xp:SetPoint("BOTTOMLEFT", card, "BOTTOMLEFT", 12, 12)
  f.xp:SetPoint("BOTTOMRIGHT", card, "BOTTOMRIGHT", -12, 12)
  f.xp:SetHeight(AFK.BAR_H)
end

-- The full-screen frame over the UI: the scene at the back (painted as it opens), dimmed.
local function dimmer()
  local f = CreateFrame("Frame", "Vanguard_AfkScreen", UIParent)
  f:SetAllPoints(UIParent)
  f:SetFrameStrata("FULLSCREEN_DIALOG")
  f.scene = f:CreateTexture(nil, "BACKGROUND", nil, -1)
  f.scene:SetAllPoints()
  f.dim = T.Tint(f:CreateTexture(nil, "BACKGROUND"), "shade", AFK.DIM)
  f.dim:SetTexture(T.WHITE)
  f.dim:SetAllPoints()
  return f
end

-- The scene and dim over the whole screen, and the card in its middle.
local function build()
  local f = dimmer()
  local card = T.Panel(CreateFrame("Frame", nil, f), { shadow = true })
  card:SetSize(AFK.CARD_W, AFK.CARD_H)
  card:SetPoint("CENTER", f, "CENTER", 0, AFK.CARD_RISE)
  f.card = card
  addTexts(f, card)
  addCrest(f, card)
  addPassage(f, card)
  addXP(f, card)
  return f
end

-- You clicked or pressed a key: the screen goes until you're next away (the key still works).
function AFK.Dismiss()
  AFK.dismissed = true
  AFK.Close()
end

-- Clicks and keys put the screen away (once: the frame is made once a session).
local function wire(f)
  f:EnableMouse(true)
  f:SetScript("OnMouseDown", AFK.Dismiss)
  f:SetScript("OnKeyDown", AFK.Dismiss)
  ns.OutOfCombat(function() f:EnableKeyboard(true) if ns.Client.Has("keyPropagate") then f:SetPropagateKeyboardInput(true) end end)
end

-- The screen steps aside after each prompt the game shows (calls the client lacks are skipped, and all of them on a
-- client without hooksecurefunc); a hook stays, inert while the module is off (a gate per call).
local function watchPrompts(scope)
  if type(hooksecurefunc) ~= "function" then return end
  for _, fn in ipairs(AFK.PROMPTS) do
    if type(_G[fn]) == "function" then scope:Gate("prompt " .. fn, AFK.StepAside, function(gate) hooksecurefunc(fn, ns.Guard("hook afk " .. fn, gate)) end) end
  end
end

-- The player's own away flag changed (the event names the unit).
local function onFlags(_, unit)
  if unit == "player" then AFK.Update() end
end

-- The events and timers that run the screen while the module does.
local function listen(scope)
  scope:Every("afk screen", 1, AFK.Tick, AFK.frame)
  scope:On("PLAYER_FLAGS_CHANGED", onFlags)
  scope:On("PLAYER_REGEN_DISABLED", AFK.Close)
  scope:On("PLAYER_REGEN_ENABLED", AFK.Update)
  scope:On("READY_CHECK", AFK.StepAside)
  scope:Gate("passage theme", AFK.PaintPassage, T.OnChanged)
  AFK.ListenBoard(scope)
end

-- Module entry point (Core/Modules.lua): a fight puts the screen away, and it
-- comes back after the fight if you're still away.
function AFK.Enable(settings, scope)
  AFK.settings, AFK.scope = settings, scope
  if not AFK.frame then
    AFK.frame = build()
    AFK.BuildBoard(AFK.frame, AFK.frame.card)
    wire(AFK.frame)
  end
  scope:Frame(AFK.frame):Hide()
  listen(scope)
  watchPrompts(scope)
  AFK.Update()
end

-- Switched off: the state of one away spell is forgotten, so a later start begins as a login does.
function AFK.Disable()
  AFK.since, AFK.dismissed, AFK.retried = nil, false, false
end
