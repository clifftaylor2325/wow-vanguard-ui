-- Spell ranks, two helpers that start off:
--   * Bar notice: when a button on your bars holds an older rank of a spell you
--     have a higher rank of, chat says so once, out of combat. /vg ranks lists
--     the buttons and what each would become (nothing changes); /vg ranks swap
--     puts the newest rank there, out of combat only.
--   * Trainer memory: what each trainer you visit teaches and at what level,
--     remembered per class for the whole account, read only from what the
--     trainer's window shows. /vg trainers next lists what comes in the next
--     few levels and where to learn it; a level-up says the same. A profession
--     trainer's services keep the skill rank they ask for, so Town run can tell
--     which one lifts a profession's cap (SR.NextStep).
-- No rank or level numbers are shipped; everything comes from your spellbook
-- and the trainers you opened. Nothing is read or changed in combat, and a
-- name, rank or level the client hides is skipped.

local ADDON, ns = ...
local L = ns.L

local SR = ns.Module("SpellRanks", { clients = { forever = true }, defaults = { barNotice = false, trainerMemory = false }, live = true })

-- WoW Forever only: on another client the module isn't registered and the rest of this file doesn't load.
if not ns.ClientAllows(SR) then return end

-- Action slots scanned (12 on each of 15 pages: bar 1's pages and bonus bars, bars 2 to 5, and bars 6 to 8 up
-- to 180); services kept per class; levels ahead /vg trainers next and a level-up show; lines listed.
SR.SLOTS, SR.MAX_SERVICES, SR.AHEAD, SR.LINES = 180, 400, 5, 8

-- Helpers ------------------------------------------------------------------------------------

-- The settings in use: the defaults (both switches off) before the module starts and once it is stopped, so a
-- call still waiting does nothing then.
local function settings()
  if SR.scope ~= nil and SR.scope:Running() then return SR.settings end
  return SR.defaults
end

-- Bar notice ---------------------------------------------------------------------------------

-- Every catalog spell by the ID of each of its ranks: { [spellID] = spell } (ClickCastSpells folds the spellbook).
local function byID()
  local out = {}
  for _, s in ipairs(ns.ClickCastSpells.Catalog().spells) do
    for _, r in ipairs(s.ranks) do out[r.spellID] = { spell = s, rank = r.rank } end
  end
  return out
end

-- The buttons holding an older rank than the spellbook has, as { slot, name, from, to, old, new } (from and to are spell IDs).
function SR.Stale()
  local known, out = byID(), {}
  for slot = 1, SR.SLOTS do
    local kind, id = ns.Client.Call("GetActionInfo", slot)
    local have = ns.PlainText(kind) == "spell" and known[ns.PlainNumber(id) or 0]
    if have and have.rank < have.spell.maxRank then
      out[#out + 1] = { slot = slot, name = have.spell.name, from = id, to = have.spell.spellID, old = have.rank, new = have.spell.maxRank }
    end
  end
  return out
end

-- Where a slot is, by the Vanguard bar button that shows it now ("Bar 2 button 5"), else "Action slot 14"
-- (a page bar 1 isn't on, a bar that is off, or Vanguard's bars off).
local function slotLabel(slot)
  for _, b in ipairs(ns.GetModule("ActionBars").buttons) do
    if b.action == slot then return ns.Format(L["Bar {bar} button {button}"], { bar = b.vgBar.vgIndex, button = b:GetAttribute("index") }) end
  end
  return ns.Format(L["Action slot {slot}"], { slot = slot })
end
-- The same words for After the trainer's card (Modules/AfterTrainer.lua).
SR.SlotLabel = slotLabel

-- "Bar 2 button 5: Frostbolt Rank 2 -> Rank 4".
function SR.Describe(s)
  return ns.Format(L["{button}: {spell} Rank {old} -> Rank {new}"], { button = slotLabel(s.slot), spell = s.name, old = s.old, new = s.new })
end

-- /vg ranks swap: every older rank on the bars becomes the newest, out of combat.
function SR.Swap()
  if ns.InCombat() then return ns.Chat(L["Bars can't change in a fight. Try again after it."]) end
  local done = 0
  for _, s in ipairs(SR.Stale()) do
    if ns.PlaceSpell(s.slot, s.to) then done = done + 1 end
  end
  ns.Chat(done > 0 and ns.Format(L["Put the newest rank on {count} button(s)."], { count = done }) or L["No button changed."])
end

-- /vg ranks: the buttons with an older rank and what each would become; nothing changes.
function SR.List()
  local stale = SR.Stale()
  if #stale == 0 then return ns.Chat(L["Every spell on your bars is at your newest rank."]) end
  for _, s in ipairs(stale) do ns.Chat(SR.Describe(s)) end
  ns.Chat(L["/vg ranks swap puts the newest rank on each (out of combat)."])
end

-- Says once (until the list changes) that buttons hold older ranks, through the notice lane (chat unless Quiet).
function SR.Notice()
  local stale = SR.Stale()
  local key = #stale > 0 and table.concat({ #stale, stale[1].slot, stale[1].to }, ":") or nil
  local same = key == SR.noticed
  SR.noticed = key
  if not key or same then return end
  local text = ns.Format(L["{count} button(s) on your bars hold an older spell rank. /vg ranks lists them, /vg ranks swap fixes them."], { count = #stale })
  ns.Notices.Say({ title = L["Spell ranks"], text = text, link = "run:ranks" })
  ns.Witness("22.1")
end

-- Trainer memory -----------------------------------------------------------------------------

-- The account-wide store: VanguardDB.trainers = { [class token] = { count = n, list = { [name .. rank] = service } } }.
function SR.Store()
  VanguardDB.trainers = type(VanguardDB.trainers) == "table" and VanguardDB.trainers or {}
  return VanguardDB.trainers
end

-- The player's class token ("MAGE"), or nil when the client can't say.
local function classToken()
  return ns.ClickCastSpells.PlayerClass()
end

-- A trainer service's rank text ("Rank 3", "Rang 3" on a German client): the client puts it among the later
-- returns, by client, so it is the one text there that holds a number and is no texture path (the service's
-- kind, "available", holds none). Never matched by the English word.
local function rankText(i)
  local info = { ns.Client.Call("GetTrainerServiceInfo", i) }
  for k = 2, 6 do
    local v = ns.PlainText(info[k])
    if v and v:find("%d") and not v:find("[\\/_]") then return v end
  end
end

-- The player's side ("Alliance" or "Horde"), or nil when the client hides it.
local function factionNow()
  return ns.PlainText(ns.Client.Call("UnitFactionGroup", "player"))
end

-- Where the trainer is: its name, zone and subzone (nil for any the client hides; the subzone drops when it is the zone),
-- and the side of the player visiting it.
local function whereNow()
  local zone, sub = ns.PlainText(ns.Client.Call("GetZoneText")), ns.PlainText(ns.Client.Call("GetSubZoneText"))
  return ns.PlainText(ns.Client.Call("UnitName", "npc")), zone, sub ~= zone and sub or nil, factionNow()
end

-- Service i as a record { name, rank, level, cost, trainer, zone, sub, faction, t }, or nil (hidden name, already learned, no level to learn it at).
-- The level is the fourth return of GetTrainerServiceInfo, as the game's own trainer window reads it, else GetTrainerServiceLevelReq's.
local function service(i, where)
  local name, kind, _, reqLevel = ns.Client.Call("GetTrainerServiceInfo", i)
  local level = ns.PlainNumber(reqLevel) or ns.PlainNumber(ns.Client.Call("GetTrainerServiceLevelReq", i))
  if not ns.PlainText(name) or kind == "used" or not level or level < 1 then return nil end
  return { name = name, rank = rankText(i), level = level, cost = ns.PlainNumber(ns.Client.Call("GetTrainerServiceCost", i)) or 0,
    trainer = where[1], zone = where[2], sub = where[3], faction = where[4], t = ns.PlainNumber(ns.Client.Call("time")) or 0 }
end

-- The skill a profession trainer's service asks for and at what rank ("Tailoring", 125), as the game's trainer window
-- reads them (GetTrainerServiceSkillReq; Blizzard_TrainerUI.lua); nil for either the client hides or doesn't give.
local function skillReq(i)
  local skill, rank = ns.Client.Call("GetTrainerServiceSkillReq", i)
  return ns.PlainText(skill), ns.PlainNumber(rank)
end

-- Drops the record under a key, when there is one.
local function retire(c, key)
  if c.list[key] then
    c.list[key] = nil
    c.count = c.count - 1
  end
end

-- Records of the same service kept under an older key give way to this one: from before sides were kept (no side),
-- and a profession step's from before its skill rank was (no rank asked).
local function retireOlder(c, s)
  local base = s.name .. "\1" .. (s.rank or "")
  if s.faction then retire(c, base) end
  if s.skillRank then retire(c, base .. "\1" .. (s.faction or "")) end
end

-- Keeps a service for this class and side (a new one only below the cap; each side's copy counts). A profession's
-- steps (Journeyman, Expert) share a name and have no rank number, so the skill rank they ask for keeps them apart.
function SR.Remember(token, s)
  local store = SR.Store()
  local c = store[token] or { count = 0, list = {} }
  store[token] = c
  retireOlder(c, s)
  local key = s.name .. "\1" .. (s.rank or "") .. "\1" .. (s.faction or "") .. (s.skillRank and "\1" .. s.skillRank or "")
  if c.list[key] == nil then
    if c.count >= SR.MAX_SERVICES then return end
    c.count = c.count + 1
  end
  c.list[key] = s
end

-- Whether the open trainer is of a kind (Enum.TrainerType's "Pet" or "Tradeskills"); no when the client can't say.
local function trainerIs(kind)
  local get = C_Trainer and C_Trainer.GetTrainerType
  local want = type(Enum) == "table" and type(Enum.TrainerType) == "table" and Enum.TrainerType[kind]
  return type(get) == "function" and want ~= nil and ns.PlainNumber(get()) == want
end

-- Whether the open trainer is the pet's: its required levels are the pet's, not the player's.
local function petTrainer()
  return trainerIs("Pet")
end

-- This character's learned services (VanguardCharDB.trainersLearned = { [name .. "\1" .. rank] = true }): having learned a
-- spell is true of one character, while what a trainer teaches is kept for the whole class.
function SR.Learned()
  VanguardCharDB.trainersLearned = type(VanguardCharDB.trainersLearned) == "table" and VanguardCharDB.trainersLearned or {}
  return VanguardCharDB.trainersLearned
end

-- A service the trainer lists as learned is noted for this character, so a spell the spellbook never lists (a passive:
-- Dual Wield, Mail) stops counting as waiting once the trainer has seen you know it.
local function markLearned(i)
  local name, kind = ns.Client.Call("GetTrainerServiceInfo", i)
  name = ns.PlainText(name)
  if ns.PlainText(kind) ~= "used" or not name then return end
  SR.Learned()[name .. "\1" .. (rankText(i) or "")] = true
end

-- The open trainer's services, remembered (not in combat, not a pet trainer's; only when the class and the trainer's name
-- can be read); one it lists as learned is noted for this character.
function SR.Record()
  local token = classToken()
  if not settings().trainerMemory or ns.InCombat() or not token or petTrainer() then return end
  local where, prof = { whereNow() }, trainerIs("Tradeskills")
  if not where[1] then return end
  for i = 1, ns.PlainNumber(ns.Client.Call("GetNumTrainerServices")) or 0 do
    local s = service(i, where)
    if s and prof then s.skill, s.skillRank = skillReq(i) end
    if s then s.prof = prof SR.Remember(token, s) else markLearned(i) end
  end
end

-- Sort order: lowest level first, then by name.
local function byLevel(a, b)
  if a.level ~= b.level then return a.level < b.level end
  return a.name < b.name
end

-- Whether the player can use a service learned on side (a record from before sides were kept has none).
local function ownSide(s, side)
  return s.faction == nil or side == nil or s.faction == side
end

-- The remembered services for levels above fromLevel up to fromLevel + SR.AHEAD, lowest level first,
-- leaving out those another side's trainer taught.
function SR.Upcoming(fromLevel)
  local c, out, side = SR.Store()[classToken() or ""], {}, factionNow()
  for _, s in pairs(c and c.list or {}) do
    if s.level > fromLevel and s.level <= fromLevel + SR.AHEAD and ownSide(s, side) then out[#out + 1] = s end
  end
  table.sort(out, byLevel)
  return out
end

-- Where a service was taught: "Archmage Vargoth, Stormwind City", the trainer alone, or nil with no trainer kept.
function SR.Where(s)
  local placeName = ns.PlaceText(s.zone, s.sub)
  if s.trainer and placeName then return string.format("%s, %s", s.trainer, placeName) end
  return s.trainer
end

-- "Level 12: Frostbolt Rank 3 (Archmage Vargoth, Stormwind City)".
function SR.Text(s)
  local where = SR.Where(s)
  local taught = s.name .. (s.rank and (" " .. s.rank) or "") .. (where and string.format(" (%s)", where) or "")
  return ns.Format(L["Level {level}: {service}"], { level = s.level, service = taught })
end

-- The rank number in a service's rank text ("Rank 3", "Rang 3"), or nil for an unranked service.
local function rankNumber(s)
  return s.rank and tonumber(s.rank:match("%d+")) or nil
end

-- The names of the remembered services a trainer teaches from their first rank (or unranked): a later rank of any
-- other spell is a talent's, which waits for the talent, never for a trip to town.
local function fromFirstRank(list)
  local out = {}
  for _, s in pairs(list) do
    local rank = rankNumber(s)
    if rank == nil or rank <= 1 then out[s.name] = true end
  end
  return out
end

-- Whether a remembered service still waits for you: not noted learned at a trainer, not in the spellbook at that rank
-- or higher and, for a spell with no rank in the spellbook, one a trainer teaches from rank 1 (a passive the spellbook
-- never lists waits until a trainer lists it as learned).
local function waiting(s, firsts, learned)
  if learned[s.name .. "\1" .. (s.rank or "")] then return false end
  local spell, rank = ns.ClickCastSpells.Spell(s.name), rankNumber(s)
  if not spell then return firsts[s.name] == true end
  return rank ~= nil and (spell.maxRank or 0) < rank
end

-- The remembered services you can learn at `level` and don't know yet, lowest level first: neither another side's
-- nor a profession trainer's (a recipe is not in the spellbook, so it would read as never learned). Only services
-- remembered since trainers were told apart (prof false) count: an older one may be a recipe, until the next visit.
function SR.Waiting(level)
  local c, out, side = SR.Store()[classToken() or ""], {}, factionNow()
  local list, learned = c and c.list or {}, SR.Learned()
  local firsts = fromFirstRank(list)
  for _, s in pairs(list) do
    if s.level <= level and s.prof == false and ownSide(s, side) and waiting(s, firsts, learned) then out[#out + 1] = s end
  end
  table.sort(out, byLevel)
  return out
end

-- What a list of trainer services costs in all (Town run's trainer line, the Level-up card).
function SR.Cost(list)
  local sum = 0
  for _, s in ipairs(list) do sum = sum + (s.cost or 0) end
  return sum
end

-- The service in a list seen most lately, for "the trainer you used".
function SR.Latest(list)
  local best = list[1]
  for _, s in ipairs(list) do
    if (s.t or 0) > (best.t or 0) then best = s end
  end
  return best
end

-- The size of a profession step: each one (Apprentice, Journeyman, Expert, Artisan) raises the skill's cap by it.
SR.STEP = 75

-- Whether a remembered service is the step that lifts a profession's cap past maxRank: a profession trainer's, named
-- for the skill (the name holds it, "Tailoring" or "Journeyman Tailoring"), asking for that skill at a rank within
-- the last step under the cap (a step you already have asks for less), and at a level you have.
local function liftsCap(s, skill, maxRank, level)
  local asks = s.prof == true and s.skill == skill and s.skillRank
  return asks and asks <= maxRank and asks > maxRank - SR.STEP and s.level <= level and s.name:find(skill, 1, true) ~= nil
end

-- The remembered service that lifts a profession's cap (skill: its name; maxRank: its cap now) at your level, the one
-- seen last; nil when no trainer you visited teaches it, or none says what it asks for (a visit before this was kept).
function SR.NextStep(skill, maxRank, level)
  local c, side, found = SR.Store()[classToken() or ""], factionNow(), nil
  for _, s in pairs(c and c.list or {}) do
    if liftsCap(s, skill, maxRank, level) and ownSide(s, side) and (not found or (s.t or 0) > (found.t or 0)) then found = s end
  end
  return found
end

-- A service's chat line, ending in Show (Places) when the spot of the trainer who taught it is known.
local function serviceLine(s)
  return SR.Text(s) .. (s.trainer and ns.Places.Link("trainer", s.trainer, s.zone) or "")
end

-- Says the upcoming services after fromLevel, up to SR.LINES of them; header first.
local function sayUpcoming(fromLevel, header)
  local list = SR.Upcoming(fromLevel)
  if #list == 0 then return false end
  ns.Chat(header)
  for i = 1, math.min(#list, SR.LINES) do ns.Chat(serviceLine(list[i])) end
  return true
end

-- A level-up: what the trainers you've visited teach in the next few levels.
local function onLevelUp(_, level)
  if settings().trainerMemory and ns.PlainNumber(level) then
    sayUpcoming(ns.PlainNumber(level) - 1, L["Trainers you've visited teach, from this level:"])
  end
end

-- Commands -----------------------------------------------------------------------------------

-- How many services are remembered for this class.
local function remembered()
  local c = SR.Store()[classToken() or ""]
  return c and c.count or 0
end

-- /vg trainers [next|clear] (the word in any case): what's remembered, what the next levels bring, or forget it all.
function SR.TrainersCommand(rest)
  local verb = (rest or ""):lower()
  if verb == "clear" then VanguardDB.trainers, VanguardCharDB.trainersLearned = nil, nil return ns.Chat(L["Forgot every trainer."]) end
  if verb == "next" then
    local level = ns.PlainNumber(ns.Client.Call("UnitLevel", "player")) or 1
    return sayUpcoming(level, L["Trainers you've visited teach, in the next levels:"]) or ns.Chat(L["Nothing remembered for the next levels. Visit your trainer with Remember what trainers teach on (/vg > Town and gear)."])
  end
  ns.Chat(ns.Format(L["{count} trainer service(s) remembered for your class. /vg trainers next lists the next levels; clear forgets them."], { count = remembered() }))
end

-- /vg ranks [swap] (the word in any case): the older ranks on your bars, or put the newest on them.
function SR.RanksCommand(rest)
  local verb = (rest or ""):lower()
  if verb == "swap" then return SR.Swap() end
  SR.List()
end

-- The spellbook, level, world or a bar button changed: look at the bars once the burst of events is over, out of combat.
local function onSpells()
  ns.Soon("spellranks", function() ns.OutOfCombat(function() if settings().barNotice then SR.Notice() end end, "spellranks") end)
end

-- A trainer opened or its list changed: remember it once the burst of events is over.
local function onTrainer()
  ns.Soon("spellranks trainer", SR.Record)
end

-- Module entry point (Core/Modules.lua): the listeners go through the scope; what trainers taught stays when it stops.
function SR.Enable(settingsTable, scope)
  SR.settings = settingsTable
  SR.Store()
  for _, event in ipairs({ "SPELLS_CHANGED", "LEARNED_SPELL_IN_SKILL_LINE", "PLAYER_LEVEL_UP", "PLAYER_ENTERING_WORLD", "ACTIONBAR_SLOT_CHANGED" }) do scope:On(event, onSpells) end
  scope:On("TRAINER_SHOW", onTrainer)
  scope:On("TRAINER_UPDATE", onTrainer)
  scope:On("PLAYER_LEVEL_UP", onLevelUp)
end
