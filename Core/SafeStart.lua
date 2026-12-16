-- Safe start: when a login goes badly, the next one starts with Vanguard's parts off and the game's own UI showing,
-- and a card offers three ways on: the last good settings (this character's backup, Core/SettingsGuard.lua), turning
-- off the part that failed, or starting as normal. Holding Ctrl and Shift while the game loads does the same, and the
-- Feedback page's Start safe at the next reload (/vg safe) asks for one.
--
-- The client writes saved variables only at a logout or a reload, so a session that ends in a crash leaves no trace.
-- What Vanguard can see is how a session started: the errors kept in its first SS.WINDOW seconds, and the modules
-- whose start failed (Core/Modules.lua). A start with a burst of them makes the next login safe; two rough starts in a
-- row do too. A safe session judges nothing: it stays safe, reload after reload, until the player picks a way on.
-- While a start is rough or safe, logout keeps this character's old backup, so "last good" stays good. The judgement
-- is this character's: another character's bad login starts nothing safe here. Errors the player already started
-- through (Start as normal) don't count again, so the same error at every login doesn't start every other one safe;
-- they still count for the backup, so a start through them never replaces the last good one.
--
-- VanguardCharDB.safeStart = { rough = rough starts in a row, burst = true after a burst, failed = { module names },
-- force = true for one asked-for safe start, seen = { the last rough start's new error texts }, known = { error texts
-- the player started through, the newest SS.KNOWN } }.

local ADDON, ns = ...
local L = ns.L

local SS = {}
ns.SafeStart = SS

-- How long after login the errors count; a burst (distinct errors, or modules that failed to start) and a rough start.
SS.WINDOW, SS.BURST, SS.BURST_FAILED, SS.ROUGH, SS.ROUGH_RUN = 60, 5, 2, 2, 2

-- What started this session safe ("keys", "force", "burst", "rough"), or nil; and this session's judgement once made.
SS.reason, SS.judged = nil, nil

-- How many started-through error texts are kept: as many as a session keeps errors (ns.errors), so a whole start fits.
SS.KNOWN = ns.MAX_ERRORS

-- The saved state's lists, each made a table when it is missing or damaged.
SS.LISTS = { "failed", "seen", "known" }

-- The state an earlier version kept for the whole account (VanguardDB.safeStart), taken up once by the first
-- character that logs in, else a new one.
local function adopted()
  local old = type(VanguardDB) == "table" and VanguardDB.safeStart
  if type(VanguardDB) == "table" then VanguardDB.safeStart = nil end
  return type(old) == "table" and old or {}
end

-- The saved state (VanguardCharDB.safeStart), made sound; nil before the saved variables load.
function SS.Store()
  if type(VanguardCharDB) ~= "table" then return nil end
  local saved = type(VanguardCharDB.safeStart) == "table" and VanguardCharDB.safeStart or adopted()
  if type(saved.rough) ~= "number" then saved.rough = 0 end
  for _, key in ipairs(SS.LISTS) do
    if type(saved[key]) ~= "table" then saved[key] = {} end
  end
  VanguardCharDB.safeStart = saved
  return saved
end

-- Why this login starts safe, or nil: held keys first, then an asked-for start, a burst, two rough starts in a row.
local function reasonFor(store)
  if IsControlKeyDown() and IsShiftKeyDown() then return "keys" end
  if store.force then return "force" end
  if store.burst then return "burst" end
  if store.rough >= SS.ROUGH_RUN then return "rough" end
end

-- Called by the login pass before it builds a module (Core/Modules.lua): whether this session starts safe. An
-- asked-for safe start is used up by it.
---@return boolean
function SS.Decide()
  local store = SS.Store()
  SS.reason = store and reasonFor(store)
  if store then store.force = nil end
  return SS.reason ~= nil
end

-- Whether this session started safe.
---@return boolean
function SS.Active()
  return SS.reason ~= nil
end

-- The modules whose start failed this session, in load order.
local function failedModules()
  local out = {}
  for _, name in ipairs(ns.ModuleNames()) do
    if ns.GetModule(name).failed then out[#out + 1] = name end
  end
  return out
end

-- The texts of this session's loud errors that the player has not already started through (known).
local function newErrors(known)
  local skip, out = {}, {}
  for _, text in ipairs(known) do skip[text] = true end
  for _, e in ipairs(ns.errors) do
    if not (e.quiet or skip[e.text]) then out[#out + 1] = e.text end
  end
  return out
end

-- Judges how this session started (once, at the window's end or at an earlier logout): a burst marks the next login
-- safe, a rough start adds to the run, a clean one ends it. A safe session judges nothing.
function SS.Judge()
  local store = SS.Store()
  if SS.judged or SS.Active() or not store then return SS.judged end
  local fresh, failed = newErrors(store.known), failedModules()
  SS.judged = { errors = #fresh, loud = ns.LoudErrorCount(), failed = failed }
  local rough = #fresh >= SS.ROUGH or #failed > 0
  store.burst = #fresh >= SS.BURST or #failed >= SS.BURST_FAILED or nil
  store.rough = rough and store.rough + 1 or 0
  store.failed, store.seen = rough and failed or {}, rough and fresh or {}
  return SS.judged
end

-- Whether logout keeps this character's old backup (Core/SettingsGuard.lua): in a safe session, and after a start
-- with loud errors (known ones too: a start through them is not a good one) or a failed part.
---@return boolean
function SS.KeepBackup()
  if SS.Active() then return true end
  local judged = SS.Judge()
  return judged ~= nil and (judged.loud >= SS.ROUGH or #judged.failed > 0)
end

-- The card ----------------------------------------------------------------------------------------

-- Why the card shows, as its first line says it.
SS.WHY = {
  keys = L["You held Ctrl and Shift as the game loaded, so Vanguard's parts are off and the game's own UI shows."],
  force = L["You asked for a safe start, so Vanguard's parts are off and the game's own UI shows."],
  burst = L["The last login started with a burst of errors, so Vanguard's parts are off and the game's own UI shows."],
  rough = L["The last two logins started with errors, so Vanguard's parts are off and the game's own UI shows."],
}

-- The line that turns off the part that failed, or nil when none did.
local function benchLine(failed)
  if #failed == 0 then return nil end
  return { text = ns.Format(L["Turn off what failed: {parts}"], { parts = table.concat(failed, ", ") }),
    detail = L["Everything else starts again after a reload."], link = "safestart:bench", label = L["Turn off"] }
end

-- The card's lines: why, then each way on this character has (no backup: no last good settings; nothing failed: no
-- part to turn off).
function SS.Lines()
  local lines = { { text = SS.WHY[SS.reason] or "" } }
  if ns.SettingsGuard.Backup() then
    lines[#lines + 1] = { text = L["Go back to your last good settings"], detail = L["This character's backup from its last good session."],
      link = "safestart:good", label = L["Go back"] }
  end
  lines[#lines + 1] = benchLine(SS.Store().failed)
  lines[#lines + 1] = { text = L["Start as normal"], detail = L["It starts safe again only if the next login goes as badly."],
    link = "safestart:normal", label = L["Start"] }
  return lines
end

-- The card, made once a session: the lane places this frame, and the lane's turn paints and shows the same one.
local function card()
  SS.card = SS.card or ns.LineCard.Build("Vanguard_SafeStart")
  return SS.card
end

-- The lane's turn for the card: painted and shown; it stays until closed or answered.
local function showCard()
  ns.LineCard.Paint(card(), L["Vanguard started safe"], SS.Lines())
  ns.Theme.FadeIn(SS.card)
  return true
end

-- Puts the card in the notice lane (shown at once: the player asked for it whenever it shows). Nothing outside a
-- safe session.
function SS.Show()
  if not SS.Active() then return end
  ns.Notices.Post({ key = "safestart", frame = card(), asked = true,
    title = L["Vanguard started safe"], text = SS.WHY[SS.reason], link = "safestart:", show = showCard, args = {} })
end

-- The ways on --------------------------------------------------------------------------------------

-- Ends the safe state: the next login starts as normal (unless it goes as badly).
local function settle()
  local store = SS.Store()
  store.burst, store.rough, store.force = nil, 0, nil
  if SS.card then SS.card:Hide() end
end

-- The ways on, by the card's link.
SS.WAYS = {}

-- Last good settings: this character's backup restored (Restore offers its own reload).
function SS.WAYS.good()
  settle()
  ns.SettingsGuard.Restore()
end

-- The parts that failed turned off in this profile; the rest starts again after the reload it offers.
function SS.WAYS.bench()
  local enabled, failed = ns.Settings("modules"), SS.Store().failed
  for _, name in ipairs(failed) do enabled[name] = false end
  settle()
  ns.OfferReload(ns.Format(L["Turned off {parts}; the rest of Vanguard starts again."], { parts = table.concat(failed, ", ") }))
end

-- Remembers the error texts of the start the player answered with Start, so they don't count again (the newest SS.KNOWN).
local function remember(store)
  for _, text in ipairs(store.seen) do store.known[#store.known + 1] = text end
  while #store.known > SS.KNOWN do table.remove(store.known, 1) end
  store.seen = {}
end

-- As normal: every part starts again after the reload it offers; the errors it started through no longer count.
function SS.WAYS.normal()
  remember(SS.Store())
  settle()
  ns.OfferReload(L["Vanguard starts as normal."])
end

-- A card line's link ("safestart:good"); with no way named, the card again.
local function open(way)
  local fn = SS.WAYS[way]
  if fn then return fn() end
  SS.Show()
end
ns.Links.Register("safestart", open)

-- Asks for one safe start at the next reload, and offers the reload.
function SS.Next()
  SS.Store().force = true
  ns.OfferReload(L["The next start is safe: Vanguard's parts off and the game's own UI."])
end

-- /vg safe: the card in a safe session, else a safe start at the next reload.
function SS.Command()
  if SS.Active() then return SS.Show() end
  SS.Next()
end

-- What the Feedback page says a safe start is (two sentences, each a line of the string table).
SS.ABOUT = L["Starts with Vanguard's parts off and the game's own UI, then a card offers the ways on."] .. " "
  .. L["Holding Ctrl and Shift as the game loads does the same; so does a login that starts with a burst of errors."]

-- The Feedback page's rows: what a safe start is, and the button that asks for one (or shows the card in one).
function SS.Rows()
  local active = SS.Active()
  return {
    { "header", L["Safe start"] },
    { "text", SS.ABOUT },
    { "button", active and L["Show the safe start card"] or L["Start safe at the next reload"], active and SS.Show or SS.Next },
  }
end

-- Login: in a safe session, the card and a chat line; else the judgement waits for the window's end.
local function onLogin()
  if SS.Active() then
    ns.Chat(L["Vanguard started safe: its parts are off. Its card offers the ways on (/vg safe shows it again)."])
    return SS.Show()
  end
  if ns.HasTimer() then C_Timer.After(SS.WINDOW, ns.Guard("safe start", SS.Judge)) end
end
ns.On("PLAYER_LOGIN", onLogin)
ns.On("PLAYER_LOGOUT", SS.Judge)
