-- Profile strings as a public API, under Core/Profiles.lua's export and import:
-- the format number and addon version every string carries, the parts a string
-- can hold (layout, Situations overrides, global settings, each module), an
-- older string upgraded (its tables through ns.Migrate) before anything is saved,
-- a partial string merged into the profile key by key, the profile a whole
-- string matches, the fonts and bar textures a string names that this client
-- lacks, and a large string imported a frame's work at a time.

local ADDON, ns = ...
local L = ns.L

local S = ns.Serialize

-- The string format this version writes and reads. 1: no format field (Vanguard 0.5.0
-- and older, ForeverUI's FUI1 strings); a module's string held that module's table alone,
-- under the module's name as its scope. 2: format and addonVersion in every payload; a
-- partial string has the scope "parts", its tables, and the list of parts it holds.
ns.PROFILE_FORMAT = 2

-- Keys a payload carries beside the settings tables: never saved into a profile.
local META = { format = true, addonVersion = true, parts = true, display = true, client = true }

-- Settings that record this computer's own state rather than a choice, by table: they never go in a
-- string, and a string's are dropped as it is read, so they never reach another client.
-- Graphics.undo: the game settings /vg graphics apply changed here, which its undo puts back (now in VanguardDB.client.graphicsUndo, like Bags' and Quiet's; old strings still drop it).
-- Bags.applied and Bags.prior: what Vanguard set the game's combined bags to here, and the player's value before (prior now lives in VanguardDB.client.bagsPrior, like Quiet's; old strings still drop it).
-- Quiet.cameraPrior: the player's own furthest camera zoom, from before Vanguard first changed it. Older versions
-- kept it in the profile; it lives in VanguardDB.client now, and Quiet moves a profile's old one there.
-- Chat.sized and Chat.widened: whether the chat window got its first size, from before those flags
-- moved to each character's own file.
-- CraftQueue.chars: each character's craft queue and profession cooldowns, from before they moved to the character's
-- and the account's files (Modules/CraftQueue.lua moves them out); not for whoever imports a string.
-- Merchant.junkList: the sell list from before it moved to each character's own file.
-- Errands.stockList: the Keep stocked list from before it moved to each character's own file.
local CLIENT_STATE = { Merchant = { junkList = true }, Errands = { stockList = true }, Graphics = { undo = true }, Bags = { applied = true, prior = true }, Quiet = { cameraPrior = true }, Chat = { sized = true, widened = true }, CraftQueue = { chars = true } }

-- The group parts, in the export panel's order, and what it calls them. Every other
-- table is a module's own part (its name), or global when no module goes by its name.
local GROUPS = { "layout", "situations", "global" }
ns.PART_LABELS = { layout = L["Layout (positions and movers)"], situations = L["Situations overrides"], global = L["Global settings (theme, modules list, skins)"] }
-- The tables in the layout and situations parts.
local KEY_PART = { positions = "layout", movers = "layout", editMode = "layout", hudLayout = "layout", Situations = "situations" }
-- Core tables a module string from before format 2 may hold, besides a module's.
local CORE = { theme = true, modules = true, skins = true, positions = true, movers = true, editMode = true, hudLayout = true }

-- How many levels deep a table merges key by key; below that the string's table replaces
-- the local one whole (a frame's spot, a situation's override). Lists are always replaced.
local MERGE_DEPTH = { positions = 1, Situations = 2 }
local DEEP = 20
-- The profile's top-level values that are not tables, and the type each must have to be merged in.
local SCALARS = { hudLayout = "string" }

-- How many levels deep a payload's table merges into the profile (Core/SafeTry.lua lists its settings to that depth).
---@param key string  a top-level table's name
---@return integer
function ns.MergeDepth(key)
  return MERGE_DEPTH[key] or DEEP
end

-- The type a top-level value that is not a table must have to be merged in, or nil when it never is (Core/SafeTry.lua).
---@param key string  a top-level key's name
---@return string|nil
function ns.MergeScalar(key)
  return SCALARS[key]
end

-- Parts ------------------------------------------------------------------------------------

-- The part a profile table belongs to: layout, situations, its module's own, or global.
local function partOf(key)
  if KEY_PART[key] then return KEY_PART[key] end
  return ns.GetModule(key) and key or "global"
end

-- The module parts the profile has tables for, sorted, after the group parts it has.
local function orderedParts(has)
  local list, modules = {}, {}
  for _, group in ipairs(GROUPS) do
    if has[group] then list[#list + 1] = group end
  end
  for part in pairs(has) do
    if not ns.PART_LABELS[part] then modules[#modules + 1] = part end
  end
  table.sort(modules)
  for _, m in ipairs(modules) do list[#list + 1] = m end
  return list
end

-- The parts the profile (the active one when nil) has settings in: the group parts, then
-- each module with saved settings, by name.
function ns.ProfileParts(profile)
  local has = {}
  for key in pairs(profile or ns.Profile()) do
    if type(key) == "string" then has[partOf(key)] = true end
  end
  return orderedParts(has)
end

-- The part a typed name stands for (any case): a group part, or a table the profile has.
local function findPart(name, profile)
  local lower = type(name) == "string" and name:lower() or ""
  if ns.PART_LABELS[lower] then return lower end
  for key in pairs(profile) do
    if type(key) == "string" and key:lower() == lower then return key end
  end
end

-- True when parts names every part the profile has settings in.
local function everyPart(parts, profile)
  local named = {}
  for _, p in ipairs(parts) do named[p] = true end
  for _, p in ipairs(ns.ProfileParts(profile)) do
    if not named[p] then return false end
  end
  return true
end

-- What an export asks for: nil for the whole profile (scope nil or "profile", or a list
-- naming every part it has), else the list of parts (scope a part's name or a list of
-- names, matched in any case). A name the profile has nothing for comes back second.
function ns.FindParts(scope, profile)
  if scope == nil or scope == "profile" then return nil end
  local parts = {}
  for _, name in ipairs(type(scope) == "table" and scope or { scope }) do
    local part = findPart(name, profile)
    if not part then return nil, tostring(name) end
    parts[#parts + 1] = part
  end
  if everyPart(parts, profile) then return nil end
  return parts
end

-- Payloads ---------------------------------------------------------------------------------

-- The addon version from the TOC, or "?".
local function addonVersion()
  local get = (C_AddOns and C_AddOns.GetAddOnMetadata) or GetAddOnMetadata
  return type(get) == "function" and get(ADDON, "Version") or "?"
end

-- Adds the format, addon version and client every string carries to a payload; returns it.
function ns.StampPayload(data)
  data.format, data.addonVersion, data.client = ns.PROFILE_FORMAT, addonVersion(), ns.ClientKey()
  return data
end

-- A partial string's payload: the profile's tables in those parts (a part may also be a
-- table's own name, as "theme"), the list of parts, the format and version.
function ns.PartsPayload(profile, parts)
  local want, data = {}, { parts = parts }
  for _, p in ipairs(parts) do want[p] = true end
  for key, t in pairs(profile) do
    if want[key] or want[partOf(key)] then data[key] = t end
  end
  if want.layout and data.hudLayout == nil then data.hudLayout = ns.HudLayout() end
  return ns.StampPayload(ns.WithoutClientState(data))
end

-- A copy of t without the keys in leave.
local function without(t, leave)
  local out = {}
  for k, v in pairs(t) do
    if not leave[k] then out[k] = v end
  end
  return out
end

-- Leaves this computer's own state (CLIENT_STATE) out of a payload or a top-level copy of a profile:
-- each table holding some is replaced by a copy without it, so the profile's tables are untouched. Returns data.
function ns.WithoutClientState(data)
  for key, leave in pairs(CLIENT_STATE) do
    if type(data[key]) == "table" then data[key] = without(data[key], leave) end
  end
  return data
end

-- Puts the default of the client `to` (nil when `to` is nil) in place of each setting in node that still
-- holds the default of the client `from` (the table defaults mirrors node's own shape: a { forever, retail }
-- leaf is a per-client default).
local function replaceClientDefaults(node, defaults, from, to)
  if type(node) ~= "table" then return end
  for key, spec in pairs(defaults) do
    if spec.forever == nil and spec.retail == nil then replaceClientDefaults(node[key], spec, from, to)
    elseif node[key] == spec[from] then node[key] = to and spec[to] end
  end
end

-- Gives this client's default to each setting of a payload made on the other client that is still at
-- that client's default. A whole profile ("profile") has the setting cleared, so the default fills it at the
-- next load; a partial string ("parts") carries this client's default itself, since its merge keeps the
-- player's old value for a setting it leaves out. A choice that differs from the maker's default stays,
-- and so does a string with no client (older strings). Returns data.
---@param data table
---@param kind "profile"|"parts"
---@return table
function ns.WithoutOtherClientDefaults(data, kind)
  local from, here = data.client, ns.ClientKey()
  local otherClient = (from == "forever" or from == "retail") and from ~= here
  if otherClient then replaceClientDefaults(data, ns.CLIENT_DEFAULTS, from, kind == "parts" and here or nil) end
  return data
end

-- Puts old's fields of one CLIENT_STATE table (key) into profile, making profile[key] only when old has one.
local function keepFields(profile, old, key)
  local from = type(old) == "table" and type(old[key]) == "table" and old[key] or {}
  for field in pairs(CLIENT_STATE[key]) do
    if from[field] ~= nil then
      profile[key] = type(profile[key]) == "table" and profile[key] or {}
      profile[key][field] = from[field]
    end
  end
end

-- This computer's own state (CLIENT_STATE) taken from old, the profile being replaced, into profile, its
-- new settings: a reset or a copy over a profile keeps the only record of the player's own game settings
-- (bag layout, camera zoom, graphics undo) and each character's craft queue, never the source's. Returns profile.
---@param profile table
---@param old table|nil
---@return table
function ns.KeepClientState(profile, old)
  ns.WithoutClientState(profile)
  for key in pairs(CLIENT_STATE) do keepFields(profile, old, key) end
  return profile
end

-- Takes the payload's own keys (format, version, parts, display) out; returns it.
function ns.StripPayload(data)
  for key in pairs(META) do data[key] = nil end
  return data
end

-- The parts a partial payload says it holds, as text ("layout, theme"); nil when it names none.
-- The names come from the string, so their | is doubled: chat shows them as written, never as codes.
function ns.PartsText(data)
  local names = {}
  for _, p in ipairs(type(data.parts) == "table" and data.parts or {}) do
    if type(p) == "string" then names[#names + 1] = p end
  end
  return #names > 0 and ns.Literal(table.concat(names, ", ")) or nil
end

-- Reading ----------------------------------------------------------------------------------

-- A module string from before format 2 (its scope a table's name): a partial payload holding
-- that table, or nil and why not for another kind of Vanguard string (talents, weights...).
local function moduleString(scope, data)
  if not (ns.GetModule(scope) or CORE[scope] or ns.Profile()[scope] ~= nil) then
    return nil, ns.Format(L["it's a {kind} string, not a profile string"], { kind = scope })
  end
  if S.TooDeep(data, 1) then return nil, L["the settings in it can't be read"] end
  return "parts", { [scope] = data, parts = { scope } }
end

-- Runs the whole-profile upgrades (ns.MigrateProfile), then each table's registered upgrade (ns.Migrate) on the
-- payload's settings tables, so a value an older version saved under an old name, meaning or table is upgraded
-- before it is saved.
local function migrate(data)
  ns.MigrateProfileTable(data)
  for key, t in pairs(data) do
    if not META[key] and type(t) == "table" then ns.MigrateTable(key, t) end
  end
end

-- A decoded string (scope and settings, or nil and why not) as this version's payload:
-- "profile" (a whole profile) or "parts" (a partial string), and the payload, its tables
-- upgraded; or nil and why not (a newer format, or not a profile string). An import from another
-- computer also leaves out that computer's own state (ns.WithoutClientState, Core/Profiles.lua).
function ns.ReadPayload(scope, data)
  if not scope then return nil, data end
  local kind, payload = scope, data
  if scope ~= "profile" and scope ~= "parts" then kind, payload = moduleString(scope, data) end
  if not kind then return nil, payload end
  local format, why = S.Format(payload, ns.PROFILE_FORMAT)
  if not format then return nil, why end
  migrate(payload)
  return kind, payload
end

-- Fonts, bar and panel textures ---------------------------------------------------------------

-- The bar textures Vanguard draws itself (Core/Theme.lua's T.BarTexture).
local OWN_BARS = { vanguard = true, soft = true, flat = true }

-- True when a font name is one this client can't use: not the bundled font or the game's, and neither
-- a font path nor a font shared through LibSharedMedia (Core/SharedMedia.lua) that the client can load.
local function missingFont(name)
  if type(name) ~= "string" or name == "" or name == "client" then return false end
  local path = ns.Theme.SharedPath("font", name) or (name:find("\\", 1, true) and name)
  return not (path and ns.Theme.FontLoads(path))
end

-- True when a bar texture name is neither Vanguard's own nor shared through LibSharedMedia.
local function missingBar(name)
  return type(name) == "string" and not OWN_BARS[name] and not ns.Theme.SharedPath("statusbar", name)
end

-- True when a panel texture name is neither Flat, a built-in nor shared through LibSharedMedia.
local function missingPanel(name)
  local own = name == "flat" or ns.Theme.PANEL_TEXTURES[name]
  return type(name) == "string" and not own and not ns.Theme.SharedPath("background", name)
end

-- Each theme setting naming media a string may carry: its key, its check, and the line when this client lacks it.
local MEDIA_CHECKS = {
  { key = "font", missing = missingFont, line = L["Font not found: {name} (no addon here shares it). Vanguard uses its default font instead."] },
  { key = "barTexture", missing = missingBar, line = L["Bar texture not found: {name} (no addon here shares it). Vanguard uses its Vanguard bar texture instead."] },
  { key = "panelTexture", missing = missingPanel, line = L["Panel texture not found: {name} (no addon here shares it). Vanguard draws its windows flat instead."] },
}

-- A line for each font, bar and panel texture the string's theme names that this client doesn't
-- have, and what Vanguard draws instead (the name stays saved, for when it comes back). The name comes
-- from the string, so its | is doubled: a crafted name can't print coloured text or links in chat.
function ns.MissingMedia(data)
  local theme, lines = type(data.theme) == "table" and data.theme or {}, {}
  for _, check in ipairs(MEDIA_CHECKS) do
    if check.missing(theme[check.key]) then lines[#lines + 1] = ns.Format(check.line, { name = ns.Literal(theme[check.key]) }) end
  end
  return lines
end

-- Merging and matching ---------------------------------------------------------------------

-- A copy of v when it is a table, else v.
local function copied(v)
  return type(v) == "table" and ns.Copy(v) or v
end

-- True when the string's table v replaces mine whole: a list (it has [1]), or an emptied list
-- over a list of yours. An empty table over a map of yours keeps your keys.
local function replaces(v, mine)
  if v[1] ~= nil then return true end
  return next(v) == nil and type(mine) == "table" and mine[1] ~= nil
end

-- Merges from into into, from's values winning, depth levels deep; a list (it has [1]) is
-- replaced whole. Keys only into has stay. Returns into.
local function merge(into, from, depth)
  for k, v in pairs(from) do
    local mine = into[k]
    if depth > 1 and type(v) == "table" and type(mine) == "table" and not replaces(v, mine) then
      merge(mine, v, depth - 1)
    else
      into[k] = copied(v)
    end
  end
  return into
end

-- Merges one top-level key of a partial payload into the profile: a table key by key (the profile's own table upgraded
-- first, as the payload was, so an upgrade's marker never lands on a table that did not run it), a value SCALARS names
-- when it has that type (the Centered layout is stored as nothing), anything else is dropped.
local function mergeKey(profile, key, t)
  local scalar = SCALARS[key]
  if scalar then
    if type(t) == scalar then profile[key] = t ~= "centered" and t or nil end
  elseif type(t) == "table" then
    local mine = type(profile[key]) == "table" and ns.MigrateTable(key, profile[key]) or {}
    profile[key] = merge(mine, t, MERGE_DEPTH[key] or DEEP)
  end
end

-- Merges a partial payload's tables into the profile, key by key: the string's values win,
-- and settings it doesn't carry keep their local values. The listeners hear of it before
-- (Situations puts the profile's own values back under an active override) and after; they hear of it
-- only for the profile on screen.
function ns.MergeParts(profile, data)
  local onScreen = profile == ns.Profile()
  if onScreen then ns.ProfileChanged() end
  for key, t in pairs(data) do
    if not META[key] then mergeKey(profile, key, t) end
  end
  if onScreen then ns.ProfileChanged() end
end

-- True when a and b hold the same settings, all the way down.
local function same(a, b)
  if type(a) ~= "table" or type(b) ~= "table" then return a == b end
  for k, v in pairs(a) do
    if not same(v, b[k]) then return false end
  end
  for k in pairs(b) do
    if a[k] == nil then return false end
  end
  return true
end

-- Gives a profile's top-level copy a deep copy of its theme carrying the payload's pixel-perfect switch and multiple
-- (an import keeps this player's own, ownPixelScale, so they say nothing of which profile it matches), upgraded as the
-- payload's theme was (ns.MigrateTable: a profile not used since an upgrade still matches the string it was exported
-- to) and filled with the theme's defaults, as it loads. The saved theme is never written.
local function withPayloadScale(carried, data)
  if type(carried.theme) ~= "table" or type(data.theme) ~= "table" then return end
  local theme = ns.MigrateTable("theme", ns.Copy(carried.theme))
  theme.pixelScale, theme.pixelMultiple = data.theme.pixelScale, data.theme.pixelMultiple
  carried.theme = ns.Fill(theme, ns.Theme.DEFAULTS)
end

-- A top-level copy of a payload whose theme (a deep copy) is filled with the theme's defaults, as it would load: an
-- upgrade that leaves a value to its default (the corner move) then compares equal to the profile's filled one.
local function loadedPayload(data)
  local out = {}
  for k, v in pairs(data) do out[k] = v end
  if type(data.theme) == "table" then out.theme = ns.Fill(ns.Copy(data.theme), ns.Theme.DEFAULTS) end
  return out
end

-- True when a profile's settings equal a payload's, as a string carries them (this computer's own state left out).
local function sameAsCarried(data, profile)
  local carried = {}
  for k, v in pairs(profile) do carried[k] = v end
  withPayloadScale(carried, data)
  return same(loadedPayload(data), ns.WithoutClientState(carried))
end

-- The profile a whole imported profile's settings equal (its display block and format left
-- out), or nil: the active one first, compared with its own values (no Situations override).
function ns.MatchingProfile(data)
  local own = ns.OwnValues or function(fn, ...) return fn(...) end
  if own(sameAsCarried, data, ns.Profile()) then return ns.ProfileName() end
  for _, name in ipairs(ns.ProfileNames()) do
    if sameAsCarried(data, VanguardDB.profiles[name]) then return name end
  end
end

-- Importing across frames ------------------------------------------------------------------

-- Why an import ended early when a step of it failed (the error is in /vg errors).
local STEP_FAILED = L["something went wrong while importing it (see /vg errors)"]
local running = false

-- Ends the import, handing its outcome to the job's done.
local function finish(job, ...)
  running = false
  job.done(...)
end

local nextStep

-- One frame's share of an import: decoding until it has finished, then the import itself
-- (ns.ApplyImport). Without the client's timer every step runs at once.
local function step(job)
  if job.cancelled then running = false return end
  local done, a, b = job.decode()
  if done then return finish(job, (job.read or ns.ApplyImport)(a, b)) end
  job.progress(math.floor(a * 100))
  if ns.HasTimer() then return nextStep(job) end
  return step(job)
end

-- Runs a step; one that fails ends the import with a reason.
local function run(job)
  if not ns.Try("profile import", step, job) then finish(job, nil, STEP_FAILED) end
end

-- Runs the import's next step on the next frame.
nextStep = function(job)
  C_Timer.After(0, ns.Guard("profile import step", function() run(job) end))
end

-- Imports a pasted string a frame's work at a time (S.BUDGET; the first step runs at once,
-- so a small string is imported before this returns). progress(percent) runs after each step
-- that isn't the last; done(message, result) or done(nil, why not) at the end. Returns
-- the import's job (for ns.CancelImport), or false, doing nothing, while another import is
-- still running. read, when given, takes the decoded string instead of ns.ApplyImport (Safe try reads a string
-- without saving anything, Core/SafeTry.lua).
function ns.StartImport(text, progress, done, read)
  if running then return false end
  running = true
  local job = { decode = S.Decoder(text), progress = progress, done = done, read = read }
  run(job)
  return job
end

-- Whether an import is being read now (one stopped by ns.CancelImport counts until its next step).
---@return boolean
function ns.ImportRunning()
  return running
end

-- Stops an import started from the text box: its next step ends it without importing, so nothing
-- is saved or staged and done is never called. A job that has ended is left as it is.
---@param job table|nil the job ns.StartImport returned
function ns.CancelImport(job)
  if job then job.cancelled = true end
end
