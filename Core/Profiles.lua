-- Profile management on top of Core/DB.lua: new, copy, delete and reset,
-- export/import strings (Core/Serialize.lua, Core/ProfileStrings.lua) with a
-- backup before every import, profiles that follow your
-- specialization, and the game's Edit Mode layout that goes with a profile.
-- Profile changes apply on reload; Vanguard offers one.
-- Loaded before Core/Modules.lua so the spec profile is chosen at login
-- before any module reads its settings.

local ADDON, ns = ...
local L = ns.L

local S = ns.Serialize

-- What a profile name may not hold: anything but ASCII letters, digits, spaces, - and _, and the bytes of
-- other languages' letters (UTF-8, 128-255). "|" and control bytes stay out, so a name never draws an escape code.
local NAME_REFUSED = "[^%w %-_\128-\255]"

-- UTF-8 marks a name may not hold though they are bytes of 128 and up: C1 controls, the no-break space and soft hyphen,
-- the wide and zero-width spaces and direction marks, the ideographic space, the Hangul fillers, the Mongolian vowel
-- separator and the byte order mark (a name ending in one would read as "Default ").
local NAME_MARKS = { "\194[\128-\160\173]", "\226\128[\128-\143\168-\175]", "\226\129[\160-\175]", "\239\187\191",
  "\227\128\128", "\227\133\164", "\225\133[\159\160]", "\239\190\160", "\225\160\142" }

-- Whether a name's bytes of 128 and up are all whole UTF-8 characters, none of them one of NAME_MARKS.
local function cleanName(name)
  for _, mark in ipairs(NAME_MARKS) do
    if name:find(mark) then return false end
  end
  for _, whole in ipairs({ "[\240-\244][\128-\191][\128-\191][\128-\191]", "[\224-\239][\128-\191][\128-\191]", "[\194-\223][\128-\191]" }) do
    name = name:gsub(whole, "")
  end
  return not name:find("[\128-\255]")
end

-- Whether a profile name is usable: 1-32 letters (of any language), digits, spaces, - or _, not starting or ending
-- with a space (so "   " or "Default " never makes a row that reads blank or as another profile).
function ns.ValidProfileName(name)
  if type(name) ~= "string" or name == "" or #name > 128 or ns.TextLength(name) > 32 then return false end
  if name:find(NAME_REFUSED) or not cleanName(name) then return false end
  return name:match("^%s*(.-)%s*$") == name
end

-- Creates an empty profile. false if the name is taken or invalid.
function ns.NewProfile(name)
  if not ns.ValidProfileName(name) or VanguardDB.profiles[name] then
    return false
  end
  VanguardDB.profiles[name] = {}
  ns.ProfileStagedChanged()
  return true
end

-- A copy of a profile's own values: an active Situations override is taken out of the profile in use
-- for the copy (ns.OwnValues, Modules/Situations.lua), as for an export.
local function ownCopy(profile)
  if ns.OwnValues then return ns.OwnValues(ns.Copy, profile) end
  return ns.Copy(profile)
end

-- Copies another profile's settings over the one this character loads after the next reload (ns.LoadingProfileName):
-- the active one, or the one a staged switch or the spec's profile loads (so the profile running until then is never
-- overwritten by a staged switch). `into` names another profile to copy into (setup's Undo puts the profile it backed up
-- back, which a switch staged since is not). Returns the name copied into, or false.
---@param from string
---@param into string|nil
function ns.CopyProfile(from, into)
  local source = VanguardDB.profiles[from]
  into = into or ns.LoadingProfileName()
  if not source or from == into then
    return false
  end
  VanguardDB.profiles[into] = ns.KeepClientState(ownCopy(source), VanguardDB.profiles[into])
  ns.SafeTry.Overwritten(into)
  if into == ns.ProfileName() then ns.ProfileChanged() else ns.UnlockProfileReplaced(into) end
  return into
end

-- Deletes a profile (never the active, the staged or the one the next reload loads). A character using it, or with it staged,
-- falls back to Default at its next load (Core/DB.lua); a spec set to it uses the character's profile. Its backup note
-- and its change history (Modules/ChangeHistory.lua) go with it, so a new profile of that name starts clean.
function ns.DeleteProfile(name)
  local inUse = name == ns.ProfileName() or name == ns.SelectedProfileName() or name == ns.LoadingProfileName()
  if not VanguardDB.profiles[name] or inUse then
    return false
  end
  VanguardDB.profiles[name] = nil
  ns.UnlockProfileReplaced(name)
  if type(VanguardDB.backupOf) == "table" then VanguardDB.backupOf[name] = nil end
  if type(VanguardDB.changes) == "table" then VanguardDB.changes[name] = nil end
  ns.ProfileStagedChanged()
  return true
end

-- Clears every setting in the active profile back to defaults, keeping this computer's own state (ns.KeepClientState).
function ns.ResetProfile()
  local name = ns.ProfileName()
  VanguardDB.profiles[name] = ns.KeepClientState({}, VanguardDB.profiles[name])
  ns.SafeTry.Overwritten(name)
  ns.ProfileChanged()
end

-- Export / import ------------------------------------------------------------------------

-- The UI scale and screen this profile was made on, for the export's "display" block:
-- { uiScale (rounded to the hundredth), width, height } (width and height 0 when the client can't say).
function ns.DisplayBlock()
  local get, w, h = _G.GetPhysicalScreenSize, 0, 0
  if type(get) == "function" then w, h = get() end
  local scale = UIParent and UIParent:GetScale() or 1
  return { uiScale = math.floor(scale * 100 + 0.5) / 100, width = tonumber(w) or 0, height = tonumber(h) or 0 }
end

-- The whole profile for export: its settings (without this computer's own state), plus the display
-- block, format and version beside them.
local function withDisplay(profile)
  local data = {}
  for k, v in pairs(profile) do data[k] = v end
  data.display = ns.DisplayBlock()
  return ns.StampPayload(ns.WithoutClientState(data))
end

-- The export string for scope, from the profile's tables as they are now: the whole profile,
-- or only the parts asked for (Core/ProfileStrings.lua's ns.FindParts).
local function encode(scope)
  local profile = ns.Profile()
  local parts, missing = ns.FindParts(scope, profile)
  if missing then
    return nil, ns.Format(L["nothing saved for {part} yet"], { part = missing })
  end
  if not parts then return S.Encode("profile", withDisplay(profile)) end
  return S.Encode("parts", ns.PartsPayload(profile, parts))
end

-- The export string for the whole profile ("profile" or nil, with the UI scale and screen it
-- was made on) or some parts of it (a part's name, or a list of them: layout, situations,
-- global, a module, or a table's own name such as theme; a list naming every part is the
-- whole profile): the profile's own values, with any active Situations override taken out
-- for the export (ns.OwnValues, Modules/Situations.lua).
function ns.ExportProfile(scope)
  scope = scope or "profile"
  if ns.OwnValues then return ns.OwnValues(encode, scope) end
  return encode(scope)
end

-- The title of the box an export string shows in: the parts it holds ("layout, theme"), or (nil) the profile's name.
---@param parts string|nil
---@return string
function ns.ExportTitle(parts)
  if parts then return ns.Format(L["Vanguard export ({parts})  Ctrl+C to copy"], { parts = parts }) end
  return ns.Format(L["Vanguard export (profile {profile})  Ctrl+C to copy"], { profile = ns.ProfileName() })
end

-- A profile name that isn't taken yet, from base ("Imported", "Imported 2", ...).
local function freeName(base)
  local name, n = base, 1
  while VanguardDB.profiles[name] do
    n = n + 1
    name = base .. " " .. n
  end
  return name
end

-- A profile name base from a character's name: the characters a profile name can hold
-- (short enough for freeName's " 2"), else "Character". The client may hide the name (a secret string,
-- which string functions refuse), so only a plain one is read.
local function nameBase(name)
  local base = (ns.PlainText(name) or ""):gsub(NAME_REFUSED, "")
  return base ~= "" and ns.TextPrefix(base, 29) or "Character"
end

-- The name ns.ForkProfile would give a profile for this character name.
function ns.ForkName(name)
  return freeName(nameBase(name))
end

-- Gives this character a profile of its own named after `name`, without a reload: the running
-- profile's tables move to the new name (the modules and the settings cache keep using them), and
-- the old name keeps a copy of its own values (no Situations override), so the characters sharing it
-- see what they had. Returns the new name.
function ns.ForkProfile(name)
  local new, live = ns.ForkName(name), ns.Profile()
  VanguardDB.profiles[ns.ProfileName()] = ownCopy(live)
  VanguardDB.profiles[new] = live
  VanguardCharDB.profile = new
  if VanguardCharDB.editModeProfile ~= "" then VanguardCharDB.editModeProfile = new end
  return new
end

-- The profile names this character can load without a pick: its own profile and each spec's.
---@return string[] names
function ns.ProfilesHeld()
  local names = { type(VanguardCharDB.ownProfile) == "string" and VanguardCharDB.ownProfile or nil }
  for _, profile in pairs(type(VanguardCharDB.specProfiles) == "table" and VanguardCharDB.specProfiles or {}) do
    if type(profile) == "string" then names[#names + 1] = profile end
  end
  return names
end

-- True when a character's guard note says it runs on the profile called name, or can load it (its uses list).
local function noteUses(note, name)
  if note.profile == name then return true end
  for _, used in ipairs(type(note.uses) == "table" and note.uses or {}) do
    if used == name then return true end
  end
  return false
end

-- True when another character runs on the profile called name, as the account file's guard notes
-- each character's profile and the profiles it can load at logout (Core/SettingsGuard.lua; a damaged note is skipped).
local function characterUses(name)
  local guard = type(VanguardDB.guard) == "table" and VanguardDB.guard
  for _, char in pairs(guard and type(guard.chars) == "table" and guard.chars or {}) do
    if type(char) == "table" and noteUses(char, name) then return true end
  end
  return false
end

-- The backup profiles a run of setup holds (Core/Setup.lua): Undo setup copies one back, so no other backup may
-- be written over it. Per character and per session: another character's import of the same profile is not held off.
local heldBackups = {}

-- Holds the backup profile called name (nil holds nothing) until ns.ReleaseBackup lets it go.
---@param name string|nil
function ns.HoldBackup(name)
  if name then heldBackups[name] = true end
end

-- Lets the backup profile called name (nil lets nothing go) be the rolling backup again.
---@param name string|nil
function ns.ReleaseBackup(name)
  if name then heldBackups[name] = nil end
end

-- True when a backup must not replace the profile called name: this character uses it now, after
-- the reload, as its own profile or for a spec, setup holds it, or another character uses it.
local function profileInUse(name)
  if name == ns.ProfileName() or name == ns.SelectedProfileName() or heldBackups[name] then return true end
  for _, held in ipairs(ns.ProfilesHeld()) do
    if held == name then return true end
  end
  return characterUses(name)
end

-- "<name> backup" (n 1) or "<name> backup <n>", the name cut to fit 32 characters.
local function backupName(name, n)
  local suffix = n == 1 and " backup" or (" backup " .. n)
  return ns.TextPrefix(name, 32 - #suffix) .. suffix
end

-- True when a backup of the profile `name` may be written to the profile called candidate: nothing is
-- there, or what is there is recorded (VanguardDB.backupOf) as an earlier backup of `name`. A profile that
-- is not a recorded backup of it (made by hand, another profile's backup, one from before backupOf) is never
-- overwritten. (A choice the owner can reverse: the old rule replaced any unused profile with that name.)
local function reusable(candidate, name)
  if VanguardDB.profiles[candidate] == nil then return true end
  return type(VanguardDB.backupOf) == "table" and VanguardDB.backupOf[candidate] == name
end

-- The rolling backup's name for a profile: "<name> backup"; never a profile in use (by this
-- character, now, after the reload or for a spec, or by another character) nor any profile that is not
-- its own recorded backup: then "<name> backup 2", 3 and on.
function ns.BackupName(name)
  local n = 1
  while profileInUse(backupName(name, n)) or not reusable(backupName(name, n), name) do n = n + 1 end
  return backupName(name, n)
end

-- Copies the profile this character uses (its own values: an active Situations override is
-- taken out, as for an export) into its one rolling backup profile, replacing the last
-- backup. Runs before every import. Returns the backup's name. A profile's name (default: the one in use)
-- backs up that one instead.
---@param source string|nil
function ns.BackupProfile(source)
  source = source or ns.ProfileName()
  local name = ns.BackupName(source)
  VanguardDB.profiles[name] = ownCopy(source == ns.ProfileName() and ns.Profile() or VanguardDB.profiles[source])
  VanguardDB.backupOf = type(VanguardDB.backupOf) == "table" and VanguardDB.backupOf or {}
  VanguardDB.backupOf[name] = source
  ns.ProfileStagedChanged()
  return name
end

-- The display block taken out of an imported profile when its UI scale is a usable number, else nil
-- (the number is stored back, so a scale saved as text reads the same everywhere).
local function takeDisplay(data)
  local display = data.display
  data.display = nil
  local scale = type(display) == "table" and tonumber(display.uiScale)
  if not (scale and scale > 0 and scale < math.huge) then return nil end
  display.uiScale = scale
  return display
end

-- The sentence for a whole string that matches profile `name`, now picked: the reload promise and offer only when it
-- is the profile that loads (a spec's own profile wins over it, as ns.WarnSpecWins has said), as importedText does.
local function matchedText(name, result)
  result.reload = ns.ProfileAfterReload() == name
  result.profile = result.reload and name or nil
  if result.reload then return ns.Format(L["This string matches profile {profile}; this character will use it after a reload."], { profile = name }) end
  return ns.Format(L["This string matches profile {profile}."], { profile = name })
end

-- A whole profile whose settings equal one this account has: this character uses that one
-- (after a reload), and nothing is added; a match with the profile in use changes nothing, a staged pick stays.
local function importMatch(name, result)
  if name ~= ns.ProfileName() then
    ns.UseProfile(name)
    return matchedText(name, result)
  end
  result.reload, result.display = false, nil
  return ns.Format(L["This string matches profile {profile}, which this character already uses: nothing new to import."], { profile = name })
end

-- The theme settings of the profile an import lands in: the theme on screen for the profile in use, else the
-- profile's saved theme (one staged for the reload), or none.
local function landingTheme(name)
  if name == ns.ProfileName() then return ns.Theme.Settings() end
  local theme = (VanguardDB.profiles[name] or {}).theme
  return type(theme) == "table" and theme or {}
end

-- Puts this player's own pixel-perfect switch and multiple in an imported profile's theme: like the
-- display block they belong to the screen the string was made on, so that screen's never come along
-- (Use its UI scale? then turns the switch off where the game's scale runs). They are those of the profile
-- it lands in (default: the one in use).
local function ownPixelScale(data, name)
  data.theme = type(data.theme) == "table" and data.theme or {}
  local mine = landingTheme(name or ns.ProfileName())
  data.theme.pixelScale, data.theme.pixelMultiple = mine.pixelScale, mine.pixelMultiple
end

-- The sentence for a whole profile saved under `name` and staged: the reload offer only when it is the profile that
-- loads (a spec's own profile wins over it, as ns.WarnSpecWins has said).
local function importedText(name, result)
  result.reload = ns.ProfileAfterReload() == name
  result.profile = result.reload and name or nil
  if result.reload then return ns.Format(L["Imported as profile {profile}; this character will use it after a reload."], { profile = name }) end
  return ns.Format(L["Created profile {profile}."], { profile = name })
end

-- The profile an import of this kind lands in or backs up: a partial string goes into the profile used after
-- the reload (as Copy here does, so the profile running until then is never overwritten), a whole one
-- makes or picks a profile, so the running one is what a backup holds.
local function importTarget(kind)
  return kind == "parts" and ns.LoadingProfileName() or ns.ProfileName()
end

-- The import's notes: each font or bar texture the string names that this client lacks, then where the backup is.
local function importNotes(payload, backup, name)
  local notes = ns.MissingMedia(payload)
  notes[#notes + 1] = ns.Format(L["Profile {profile} as it was before this import is saved as profile {backup}."], { profile = name, backup = backup })
  return notes
end

-- A whole imported profile that matches none here: the profile in use is backed up, then it is saved under a free
-- name (without its display block, which goes in the result, and with this player's pixel-perfect scale), and this
-- character switches to it on reload.
local function importNew(data, result)
  local source = importTarget("profile")
  local backup = ns.BackupProfile(source)
  result.backup, result.notes = backup, importNotes(data, backup, source)
  local name = freeName("Imported")
  VanguardDB.profiles[name] = data
  ns.UseProfile(name)
  return importedText(name, result)
end

-- A whole imported profile: one that matches a profile this account has uses that profile instead of making another
-- copy, and writes nothing, so it makes no backup (importNew does). Either way it answers a settings loss
-- (Core/SettingsGuard.lua). Returns what happened and the result.
local function importWhole(data)
  local result = { display = takeDisplay(data), reload = true }
  ownPixelScale(data)
  ns.SettingsGuard.Imported()
  local match = ns.MatchingProfile(ns.StripPayload(data))
  if not match then return importNew(data, result), result end
  result.notes = ns.MissingMedia(data)
  return importMatch(match, result), result
end

-- A partial string: its tables merge into the named profile, key by key; a theme it carries keeps
-- this player's own pixel-perfect switch and multiple, as a whole profile does (ownPixelScale).
local function importParts(data, name)
  if type(data.theme) == "table" then ownPixelScale(data, name) end
  ns.MergeParts(VanguardDB.profiles[name], data)
  ns.SafeTry.Overwritten(name)
  ns.UnlockProfileReplaced(name)
  local parts = ns.PartsText(data)
  if not parts then return ns.Format(L["Imported its settings into profile {profile}."], { profile = name }) end
  return ns.Format(L["Imported {parts} settings into profile {profile}."], { parts = parts, profile = name })
end

-- Applies a decoded string (scope and settings, or nil and why not; Core/Serialize.lua): an
-- older string is upgraded first, the other computer's own state is left out (ns.WithoutClientState),
-- and the profile the import lands in is backed up (importTarget, ns.BackupProfile), unless a whole string matches a
-- profile this account has (it writes nothing). A whole profile becomes a new profile this character switches to (or the one it matches); a
-- partial string merges into the profile used after the reload. Returns what happened and the result
-- { display (a whole profile's UI scale block, or nil), reload, profile (the one staged, when the reload applies it), notes,
-- backup }, or nil and why not.
function ns.ApplyImport(scope, data)
  local kind, payload = ns.ReadPayload(scope, data)
  if not kind then return nil, payload end
  ns.WithoutOtherClientDefaults(ns.WithoutClientState(payload), kind)
  if kind == "profile" then return importWhole(payload) end
  local target = importTarget(kind)
  local backup = ns.BackupProfile(target)
  local result = { notes = importNotes(payload, backup, target), backup = backup, reload = true }
  return importParts(payload, target), result
end

-- Applies an import string at once (ns.StartImport, Core/ProfileStrings.lua, spreads a large
-- one over frames): see ns.ApplyImport.
function ns.ImportProfile(text)
  return ns.ApplyImport(S.Decode(text))
end

-- The question asked after importing a profile that carries its UI scale, naming the screen it was made on when
-- the block has a usable size.
function ns.DisplayQuestion(display)
  local w, h = math.floor(tonumber(display.width) or 0), math.floor(tonumber(display.height) or 0)
  local values = { scale = math.floor(display.uiScale * 100 + 0.5), width = w, height = h, mine = math.floor(ns.DisplayBlock().uiScale * 100 + 0.5) }
  if w <= 0 or h <= 0 then return ns.Format(L["This profile was made at UI scale {scale}% (yours: {mine}%). Use its UI scale?"], values) end
  return ns.Format(L["This profile was made at UI scale {scale}% on a {width} x {height} screen (yours: {mine}%). Use its UI scale?"], values)
end

-- A staged profile's theme table (made when it has none yet): the settings cache only holds the
-- profile on screen until the reload.
local function stagedTheme(name)
  local profile = VanguardDB.profiles[name]
  profile.theme = type(profile.theme) == "table" and profile.theme or {}
  return profile.theme
end

-- Turns Vanguard's pixel-perfect scale off in the named profile (the one on screen through the settings cache, else a
-- staged one's saved theme, made when it has none).
local function pixelScaleOff(name)
  local theme = name == ns.ProfileName() and ns.Theme.Settings() or stagedTheme(name)
  theme.pixelScale = false
end

-- Turns the pixel-perfect scale off where the chosen UI scale has to run: the profile this character uses after the
-- reload (a spec's own profile wins over a staged pick), and the staged pick too, so it keeps that scale when it is
-- used later.
local function pixelScaleOffAfterReload()
  pixelScaleOff(ns.LoadingProfileName())
  pixelScaleOff(ns.SelectedProfileName())
end

-- Sets an imported profile's UI scale (the game's, out of combat) for the profile it was imported into.
local function useDisplayScale(display)
  if ns.SetGameUIScale(display.uiScale) then pixelScaleOffAfterReload() end
end

-- After a whole-profile import that carries its UI scale: asks whether to apply that
-- scale (useDisplayScale), then runs after() either way.
function ns.OfferDisplay(display, after)
  if not display then return after() end
  ns.Ask(ns.DisplayQuestion(display), L["Use it"], function() useDisplayScale(display) after() end, after)
end

-- Specialization -------------------------------------------------------------------------

-- The client's specialization getter, or nil.
local function specGetter()
  local get = (C_SpecializationInfo and C_SpecializationInfo.GetSpecialization) or GetSpecialization
  return type(get) == "function" and get or nil
end

-- WoW Forever's talent group getter, or nil elsewhere. Forever has one specialization per class and its
-- dual spec is the talent group (Primary, Secondary), so that is what spec profiles follow there.
local function groupGetter()
  local info = ns.IsForever() and C_SpecializationInfo
  local get = info and info.GetActiveSpecGroup
  return type(get) == "function" and get or nil
end

-- True when the client has specializations, or on WoW Forever talent groups.
function ns.HasSpecs()
  return specGetter() ~= nil or groupGetter() ~= nil
end

-- The active specialization index (1-4), or nil where the client has none.
function ns.SpecIndex()
  local get = specGetter()
  local index = get and ns.PlainNumber(get()) or nil
  return index and index > 0 and index or nil
end

-- The active talent group on WoW Forever (1 Primary, 2 Secondary), or nil elsewhere or while the client won't say it.
function ns.TalentGroup()
  local get = groupGetter()
  if not get then return nil end
  local ok, value = pcall(get)
  local group = ok and ns.PlainNumber(value) or nil
  return group and group > 0 and group or nil
end

-- What a talent group is called: "Primary talents" or "Secondary talents".
function ns.TalentsName(group)
  return group == 2 and L["Secondary talents"] or L["Primary talents"]
end

-- The key a spec's profile is stored under: the talent group on WoW Forever, else the specialization index.
function ns.SpecKey()
  return ns.TalentGroup() or ns.SpecIndex()
end

-- The client's role names (a specialization's or a group role) -> Vanguard's.
local ROLE_KEYS = { TANK = "tank", HEALER = "healer", DAMAGER = "damage" }

-- Vanguard's name for a client role ("tank", "healer" or "damage"), or nil for none, an unknown one or a hidden one.
---@param role any
---@return string|nil
function ns.RoleKey(role)
  if ns.IsSecret(role) then return nil end
  return ROLE_KEYS[role]
end

-- Your group role as Vanguard names it, or nil when you have none or the client hides it. The group
-- role can be secret (SecretWhenUnitIdentityRestricted).
---@return string|nil
function ns.GroupRole()
  local assigned = type(UnitGroupRolesAssigned) == "function" and UnitGroupRolesAssigned("player")
  return ns.RoleKey(assigned)
end

-- What you play as Vanguard names it: ns.Role.Current() (Core/Role.lua, loaded later: your answer on the General page,
-- else your specialization's role, else your group role), else your group role, "damage" when you have none or the client
-- hides it; callers use it as a table key.
---@return string
function ns.PlayerRole()
  return ns.Role and ns.Role.Current() or ns.GroupRole() or "damage"
end

-- This character's spec -> profile map.
local function specMap()
  VanguardCharDB.specProfiles = type(VanguardCharDB.specProfiles) == "table" and VanguardCharDB.specProfiles or {}
  return VanguardCharDB.specProfiles
end

-- Uses a profile for a spec (the current one when spec is nil; a talent group on WoW Forever); nil profile stops that.
function ns.SetSpecProfile(profile, spec)
  spec = spec or ns.SpecKey()
  if not spec then return false end
  specMap()[spec] = profile
  ns.ProfileStagedChanged()
  return true
end

-- The profile a spec uses, if one is set and still exists.
function ns.SpecProfile(spec)
  local name = specMap()[spec or ns.SpecKey() or 0]
  return name and VanguardDB.profiles[name] and name or nil
end

-- True when a spec of this character uses the profile.
local function isSpecProfile(name)
  for _, used in pairs(specMap()) do
    if used == name then return true end
  end
  return false
end

-- True when the staged profile is one a spec uses and not the player's own pick (VanguardCharDB.ownProfile,
-- set by every hand pick), so a spec change staged it; a hand pick of a spec's profile stays staged.
local function specStaged()
  local pending = ns.PendingProfileName()
  return isSpecProfile(pending) and pending ~= VanguardCharDB.ownProfile
end

-- "Spec 2 uses Healer." (on WoW Forever, "Primary talents use Healer.") for a spec key.
function ns.SpecUsesLine(key, profile)
  if not ns.TalentGroup() then return ns.Format(L["Spec {spec} uses {profile}."], { spec = key, profile = profile }) end
  return ns.Format(L["{talents} use {profile}."], { talents = ns.TalentsName(key), profile = profile })
end

-- "Spec 2 now uses profile Healer." (on WoW Forever, "Primary talents now use profile Healer.") for a spec key.
function ns.SpecNowLine(key, profile)
  if not ns.TalentGroup() then return ns.Format(L["Spec {spec} now uses profile {profile}."], { spec = key, profile = profile }) end
  return ns.Format(L["{talents} now use profile {profile}."], { talents = ns.TalentsName(key), profile = profile })
end

-- After a pick by hand: when the current spec has a profile of its own, it takes over again at
-- login, so say so (the Profiles page's "Stop spec switching" keeps the pick).
function ns.WarnSpecWins(picked)
  local spec = ns.SpecProfile()
  if not spec or spec == picked then return end
  local line = ns.SpecUsesLine(ns.SpecKey(), spec)
  ns.Chat(line .. " " .. L["It switches back at the reload; Stop spec switching on the Profiles page keeps your pick."])
end

-- The profile the next login loads when it differs from the one in use: the current spec's own
-- profile (followSpec takes it at login, over a staged pick), else the staged one; nil when nothing changes.
function ns.ProfileAfterReload()
  local name = ns.SpecProfile() or ns.PendingProfileName()
  return name ~= ns.ProfileName() and name or nil
end

-- The profile the next login loads: the spec's or the staged one when it differs from the one in use, else the
-- one in use. Copy here and a partial import write into it, so they change what the player will see.
---@return string
function ns.LoadingProfileName()
  return ns.ProfileAfterReload() or ns.ProfileName()
end

do
  -- The reload offer the last staged profile made ({ name, why }), so a stage that no longer loads it takes it back.
  local profileOffer

  -- Offers the reload that applies a profile just staged (a typed switch, a whole import, the settings-loss guard),
  -- when it is the one that loads (a spec's own profile wins over it). The offer an earlier stage made is taken back
  -- first, so the dialog never keeps a reason for a profile that no longer loads. Returns true when offered.
  ---@param name string
  ---@param why string
  ---@return boolean offered
  function ns.OfferProfileReload(name, why)
    if ns.ProfileAfterReload() ~= name then return false end
    if profileOffer then ns.WithdrawReload(profileOffer.why) end
    profileOffer = { name = name, why = why }
    ns.OfferReload(why)
    return true
  end

  -- A pick that takes the staged switch back, or stages another, takes the offer back (the listeners run before a new
  -- stage offers). A new, deleted or backed-up profile and a spec map change also tell the listeners: the offer
  -- stays while its profile still loads.
  ns.OnProfileStaged(function()
    if profileOffer and ns.ProfileAfterReload() ~= profileOffer.name then
      ns.WithdrawReload(profileOffer.why)
      profileOffer = nil
    end
  end)
end

-- Offers the reload when the spec's profile just set (/vg spec, or the Profiles page's button) is not the one in use.
---@param profile string
function ns.OfferSpecReload(profile)
  if not ns.ProfileAfterReload() then return end
  ns.OfferReload(ns.Format(L["Your specialization uses profile {profile}."], { profile = profile }))
end

-- Remembers the profile the character picked, before a spec's profile takes over from it.
local function rememberOwn()
  local selected = ns.SelectedProfileName()
  if not isSpecProfile(selected) then VanguardCharDB.ownProfile = selected end
end

-- The profile a spec with none of its own goes back to: the one the character picked before a spec's
-- profile took over, while it still exists and a spec's profile is what is selected.
local function ownTarget()
  local own = VanguardCharDB.ownProfile
  if own ~= ns.SelectedProfileName() and VanguardDB.profiles[own] and isSpecProfile(ns.SelectedProfileName()) then return own end
end

-- The profile the current spec switches to: its own, else (a spec with no profile of its own) the
-- character's, which also takes back a switch another spec staged (the character's is read first: taking the
-- switch back moves what is selected). Nil when it stays as it is.
local function specTarget()
  local name = ns.SpecProfile()
  if name then rememberOwn() return name end
  local own = ownTarget()
  if specStaged() then ns.StageProfile(ns.ProfileName()) end
  return own
end

-- Switches to the current spec's profile: at once mid-session when nothing waits for a reload (ns.SwitchProfileNow),
-- else staged (and applied now when `now`, which is only safe before modules read their settings). Returns true if
-- the profile changed or a switch was staged.
local function followSpec(now)
  local name = specTarget()
  if not name or name == ns.SelectedProfileName() then return false end
  if not ns.SwitchProfileNow(name) then ns.StageProfile(name) end
  if now then ns.ApplyPendingProfile() end
  return true
end

-- At login (before modules read settings), take the spec's profile quietly.
ns.On("PLAYER_LOGIN", function() followSpec(true) end)

-- The reload offer the last spec change made, so a swap back that leaves nothing to apply can withdraw it.
local specOffer

-- Takes back the reload offered for an earlier spec change when the swap back leaves nothing to apply.
local function withdrawSpecOffer()
  if specOffer and not ns.ProfileAfterReload() then ns.WithdrawReload(specOffer) end
end

-- On a spec change mid-session, switch to the spec's profile: at once when nothing waits for a reload (chat says so),
-- else staged, with the reload that applies it offered (naming what differs, ns.SwitchWaitText, when that alone waits).
local function onSpecChanged()
  if not followSpec(false) then ns.ProfileStagedChanged() return withdrawSpecOffer() end
  local profile = ns.SelectedProfileName()
  local why = ns.Format(L["Your specialization uses profile {profile}."], { profile = profile })
  if not ns.PendingProfileName() then withdrawSpecOffer() return ns.Chat(why) end
  local wait = ns.SwitchWaitText(profile)
  specOffer = wait and why .. " " .. wait or why
  ns.OfferReload(specOffer)
end

-- PLAYER_SPECIALIZATION_CHANGED names the unit that changed; only the player's matters.
ns.On("PLAYER_SPECIALIZATION_CHANGED", function(_, unit) if unit == nil or unit == "player" then onSpecChanged() end end)
-- ACTIVE_TALENT_GROUP_CHANGED passes (current, previous) group numbers, no unit: always the player's.
ns.On("ACTIVE_TALENT_GROUP_CHANGED", onSpecChanged)

-- Edit Mode layout -------------------------------------------------------------------------
-- A profile remembers the name of the game's Edit Mode layout in use (profile.editMode.layout,
-- so it is in the profile's export string too). When a character loads a profile other than
-- the one it last ran, Vanguard switches Edit Mode to that layout, out of combat, if this
-- account has a layout of that name. Edit Mode's layouts are read through its own manager
-- (EditModeManagerFrame: the presets first, then the account's and the character's), and the
-- switch is the client's C_EditMode.SetActiveLayout, as Edit Mode's layout menu does it.

-- The game's Edit Mode manager, when it has the methods Vanguard reads; else nil.
local function editModeManager()
  local f = _G.EditModeManagerFrame
  if type(f) == "table" and type(f.GetLayouts) == "function" and type(f.GetActiveLayoutInfo) == "function" then return f end
end

-- The name of the Edit Mode layout in use, or nil (no Edit Mode, or its layouts aren't loaded yet).
function ns.EditModeLayout()
  local f = editModeManager()
  local info = f and f:GetActiveLayoutInfo()
  return type(info) == "table" and info.layoutName or nil
end

-- The position of the layout called name in Edit Mode's list, or nil when this account has none.
local function layoutIndex(f, name)
  for i, info in ipairs(f:GetLayouts() or {}) do
    if type(info) == "table" and info.layoutName == name then return i end
  end
end

-- The active profile's Edit Mode settings: { layout = name }.
local function editModeSettings()
  return ns.Settings("editMode")
end

-- The Edit Mode layout name the profile in use holds, read without making or filling its editMode table (a profile
-- change must not add one to a profile that has none).
local function profileLayout()
  local saved = ns.Profile().editMode
  return type(saved) == "table" and saved.layout or nil
end

local layoutsSeen, switching, layoutSpec = false, false, nil
-- The layout name the profile in use held when this code last wrote or loaded it, so a later change is a string's or a copy's.
local knownLayout
-- The Edit Mode layout in use when a string or a copy brought another one in (onLayoutBrought), nil when none waits.
local inUseAtBring

-- Whether a layout a string or a copy brought waits for the next reload: Edit Mode still runs the layout it ran then.
-- Once the player picks another layout in Edit Mode, that pick wins: the profile is marked loaded again and saves it.
local function broughtStillWaits()
  if VanguardCharDB.editModeProfile ~= "" then return false end
  if ns.EditModeLayout() == inUseAtBring then return true end
  VanguardCharDB.editModeProfile = ns.ProfileName()
  return false
end

-- Remembers the layout in use in the active profile (not while a switch to the profile's own waits for combat to end,
-- and not while another spec than the session's first is on: Edit Mode keeps one layout per spec, and the profile
-- running is the one loaded for that first spec, another spec's profile being only staged until the reload, so
-- saving then would write that spec's layout into the profile being left).
local function rememberLayout()
  if switching then return end
  layoutSpec = layoutSpec or ns.SpecKey()
  if ns.SpecKey() ~= layoutSpec or broughtStillWaits() then return end
  editModeSettings().layout = ns.EditModeLayout()
  knownLayout = editModeSettings().layout
end

-- Records that Edit Mode has dealt with the layout of the profile in use. Written only once that is so (a switch
-- queued for the end of a fight has run), so a reload in the fight still finds the profile's layout to load.
local function stampLayoutProfile()
  VanguardCharDB.editModeProfile = ns.ProfileName()
end

-- Switches Edit Mode to the layout at index, out of combat, and says so.
local function switchLayout(index, name)
  switching = true
  ns.OutOfCombat(function()
    switching = false
    C_EditMode.SetActiveLayout(index)
    stampLayoutProfile()
    ns.Chat(ns.Format(L["Edit Mode layout {layout}, from profile {profile}."], { layout = name, profile = ns.ProfileName() }))
  end)
end

-- True when the client can switch Edit Mode's layout.
local function canSwitch()
  return type(C_EditMode) == "table" and type(C_EditMode.SetActiveLayout) == "function"
end

-- The profile's layout (only read: the stamp is written by stampLayoutProfile), when this character has just loaded the profile (it ran another one
-- last time), the profile names a layout other than the one in use and the client can switch; else nil.
local function layoutToLoad()
  local last = VanguardCharDB.editModeProfile
  local name = editModeSettings().layout
  if last == nil or last == ns.ProfileName() or type(name) ~= "string" or name == ns.EditModeLayout() then return nil end
  return canSwitch() and name or nil
end

-- Applies the profile in use to Edit Mode: switches to its layout when the profile was just loaded (a missing one
-- is reported and stays remembered), else remembers the layout in use.
local function loadProfileLayout()
  local name = layoutToLoad()
  knownLayout = profileLayout()
  local index = name and layoutIndex(editModeManager(), name)
  if index then return switchLayout(index, name) end
  stampLayoutProfile()
  if name then return ns.Chat(ns.Format(L["Profile {profile} uses Edit Mode layout {layout}, which this account doesn't have."], { profile = ns.ProfileName(), layout = ns.Literal(name) })) end
  rememberLayout()
end

-- A Layout string or Copy here brought another Edit Mode layout into the profile in use: marks the profile as not
-- loaded, so the next reload switches Edit Mode to it (or says the account lacks it) and no update saves the layout
-- in use over it meanwhile.
local function onLayoutBrought()
  local name = profileLayout()
  if not layoutsSeen or type(name) ~= "string" or name == knownLayout then return end
  knownLayout = name
  if name == ns.EditModeLayout() then return end
  inUseAtBring = ns.EditModeLayout()
  VanguardCharDB.editModeProfile = ""
end
ns.OnProfileChanged(onLayoutBrought)

-- The first time this session Edit Mode has its layouts: apply the profile's layout; afterwards remember the
-- layout in use.
local function onLayouts()
  if layoutsSeen then return rememberLayout() end
  layoutsSeen = true
  loadProfileLayout()
end

-- A profile now in use after a live switch (Core/ProfileSwitch.lua): Edit Mode goes to its layout and the spec the
-- session follows is the current one, so the next layout update can't save the old layout into the new profile.
-- Before the layouts first load, that load does it.
function ns.ProfileLayoutSwitched()
  if not layoutsSeen then return end
  layoutSpec = ns.SpecKey()
  loadProfileLayout()
end

-- Follows Edit Mode's layouts from a post-hook on its manager's UpdateLayoutInfo (it runs
-- whenever the layouts load or change); when they loaded before login, starts now. The session's spec is
-- fixed here, where its profile is settled, so a first layout load that saves nothing (a missing layout) can't
-- leave a later spec change to claim the new spec as the session's.
local function watchLayouts()
  local f = editModeManager()
  if not f or type(f.UpdateLayoutInfo) ~= "function" or type(hooksecurefunc) ~= "function" then return end
  layoutSpec = ns.SpecKey()
  hooksecurefunc(f, "UpdateLayoutInfo", ns.Guard("hook UpdateLayoutInfo", onLayouts))
  if ns.EditModeLayout() then onLayouts() end
end
-- (Registered after the spec profile's login handler, so the profile is settled first.)
ns.On("PLAYER_LOGIN", watchLayouts)
