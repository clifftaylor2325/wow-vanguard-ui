-- Settings-loss guard. WoW Forever's beta has been reported to lose addon
-- settings between sessions. At logout Vanguard leaves the same stamp (the
-- time) in the account file (VanguardDB.guard, which also notes the profile
-- each character uses) and in this character's file (VanguardCharDB.guard,
-- with a backup, as a profile string, of the profile the character uses
-- after the next reload: the one staged, else the one in use). At login:
--   * the account file came back without this character's stamp, or older than it: chat
--     says the saved settings didn't load, a question offers to restore the
--     profile from this character's backup (or to paste a profile string),
--     the General and Profiles pages show the same (with Keep these settings), and setup waits;
--     a later login with the loss still unanswered leaves it to the pages: chat says it once;
--   * this character's file came back blank while the account file
--     remembers the character: it uses its profile again, and setup stays shut.
-- A first run, or a file saved before the guard, has no stamps, so nothing fires.
-- While a loss is unanswered, logout leaves both stamps and the backup as they
-- were (unless another profile was imported or picked), so the next login offers it again.

local ADDON, ns = ...
local L = ns.L

local T, O = ns.Theme, ns.Options

local G = {}
ns.SettingsGuard = G

-- What chat says, and what the question asks, when the account's settings didn't load.
G.LOST = L["Vanguard's saved settings didn't load this session (the account file came back {how}). This character kept a backup."]
G.LOST_NO_BACKUP = L["Vanguard's saved settings didn't load this session (the account file came back {how}). Paste a profile string you exported to get them back."]
G.ASK = L["Vanguard's saved settings didn't load. Restore profile {profile} from this character's backup?"]
G.ASK_RESTORED = L["Vanguard's saved settings didn't load. Profile {profile} was already restored from a newer backup. Use it?"]
G.ASK_NO_BACKUP = L["Vanguard's saved settings didn't load. Paste a profile string you exported?"]
G.LATER = L["The General and Profiles pages in /vg can still restore them, or keep the settings that loaded; Start fresh there runs setup instead."]
-- The options' notice, one line.
G.NOTICE = L["Vanguard's saved settings didn't load this session."]

-- t when it is a table, else nil (a hand-edited file may hold anything).
local function tbl(t)
  return type(t) == "table" and t or nil
end

-- Now, in seconds (0 when the client can't say).
local function now()
  return type(time) == "function" and ns.PlainNumber(time()) or 0
end

-- This character's key in the account file, "Name-Realm" with the realm normalized (ns.Home.Realm, the same
-- spelling at login and logout); nil while the client won't say the name.
function G.CharKey()
  local name = type(UnitName) == "function" and UnitName("player")
  if type(name) ~= "string" or ns.IsSecret(name) then return nil end
  return name .. "-" .. ns.Home.Realm()
end

-- Checking ----------------------------------------------------------------------------------

-- The account file's stamp for this character: its own note's (another character's logout after a
-- loss renews the account's stamp, not this one's), or the account's when the client won't name it.
local function accountStamp(acct)
  local key = G.CharKey()
  if not key then return tonumber(acct.stamp) end
  local note = tbl(acct.chars) and tbl(acct.chars[key])
  return note and tonumber(note.stamp)
end

-- "blank" when the account file has no stamp for this character, "older" when it is older than this
-- character's; nil when it is as new or this character has no stamp (a first run, or saved before the guard).
local function accountState(mine, acct)
  local stamp = mine and tonumber(mine.stamp)
  if not stamp then return nil end
  local theirs = acct and accountStamp(acct)
  if not theirs then return "blank" end
  return theirs < stamp and "older" or nil
end

-- The account file's note of this character ({ profile, stamp }) when this character's file came back blank; else nil.
local function lostCharacter(acct)
  local key = G.CharKey()
  local known = ns.NewCharacter() and key and acct and tbl(acct.chars) and tbl(acct.chars[key])
  return known and type(known.profile) == "string" and known or nil
end

-- What didn't load: "account" (with "blank" or "older"), "character" (with the account's note of it), or nil.
function G.Check()
  local mine, acct = tbl(VanguardCharDB.guard), tbl(VanguardDB.guard)
  local how = accountState(mine, acct)
  if how then return "account", how end
  local known = lostCharacter(acct)
  if known then return "character", known end
end

-- The unanswered loss ("account"), or nil.
function G.Lost()
  return G.lost
end

-- This character's backup ({ profile, backup = a profile string }), or nil when it has none.
function G.Backup()
  local mine = tbl(VanguardCharDB.guard)
  return mine and type(mine.backup) == "string" and mine or nil
end

-- A lost character file -------------------------------------------------------------------------

-- What chat says when this character's file came back blank and it goes back to `name`.
local function characterLine(name, later)
  local text = later and L["This character's saved Vanguard settings didn't load; it uses profile {profile} again, after a reload."]
    or L["This character's saved Vanguard settings didn't load; it uses profile {profile} again."]
  return ns.Format(text, { profile = name })
end

-- This character's file came back blank: setup is not owed again, and the profile the account
-- file says it used is staged (a reload applies it) when it still exists.
local function restoreCharacter(known)
  VanguardCharDB.setupDone, VanguardCharDB.pickProfile = true, nil
  local name = known.profile
  if not VanguardDB.profiles[name] then return end
  ns.UseProfile(name)
  local later = ns.PendingProfileName() ~= nil
  ns.Chat(characterLine(name, later))
  if later then ns.OfferProfileReload(name, ns.Format(L["This character used profile {profile}."], { profile = name })) end
end

-- A lost account file ------------------------------------------------------------------------------

-- The rows of the General and Profiles pages, rebuilt when the window is open.
local function rebuildPages()
  O.RebuildPage("general")
  O.RebuildPage("profiles")
end

-- Not now: says where the restore still is.
local function later()
  ns.Chat(G.LATER)
end

-- The loss is answered (restored, a string pasted, or a fresh start): the notice goes, and so does the login
-- question when it is still up (its Restore would otherwise overwrite what the player kept or set up since).
function G.Resolve()
  G.lost = nil
  ns.CancelAsk(later)
  rebuildPages()
end

-- The profile name a backup restores into: its own, or "Restored" when it isn't a usable name.
local function restoreName(backup)
  return ns.ValidProfileName(backup.profile) and backup.profile or "Restored"
end

-- The account file's guard, with its tables of characters and of restored profiles (repaired if damaged).
local function accountGuard()
  VanguardDB.guard = ns.Fill(tbl(VanguardDB.guard) or {}, { chars = {}, restored = {} })
  return VanguardDB.guard
end

-- When this backup was made (backupStamp): a backup kept through a rough or safe session keeps its age while the
-- character's stamp moves on. A backup saved before that field has only the character's stamp.
local function backupAge(backup)
  return tonumber(backup.backupStamp) or tonumber(backup.stamp)
end

-- True when the profile this backup restores into is there and was restored already (by another character
-- sharing it) from a backup as new as this one or newer: a Restore would put an older copy over it.
local function alreadyRestored(backup)
  local acct = tbl(VanguardDB.guard)
  local restored = acct and tbl(acct.restored)
  local name = restoreName(backup)
  local stamp = restored and tonumber(restored[name])
  return stamp ~= nil and stamp >= (backupAge(backup) or 0) and VanguardDB.profiles[name] ~= nil
end

-- Puts a restored profile in place, noting the backup's stamp (a character with an older backup of it
-- is offered to use it instead): this character uses it after the reload, and setup has run.
local function putRestored(name, data, stamp)
  VanguardDB.profiles[name] = data
  accountGuard().restored[name] = tonumber(stamp)
  VanguardDB.setupDone, VanguardCharDB.setupDone = true, true
  ns.UseProfile(name)
  if name ~= ns.ProfileName() then return end
  ns.ProfileChanged()
  O.ProfileReplaced()
end

-- The backup string's profile, read as an import reads one (an older format upgraded, a newer one
-- refused) and without the string's own keys; else nil and why not.
local function readBackup(text)
  local kind, payload = ns.ReadPayload(ns.Serialize.Decode(text))
  if kind ~= "profile" then return nil, kind and L["it isn't a whole profile"] or payload end
  return ns.StripPayload(payload)
end

-- Restores the profile from this character's backup and offers the reload that applies it; says why when it can't.
function G.Restore()
  local backup = G.Backup()
  local data, why = readBackup(backup and backup.backup or "")
  if not data then return ns.Chat(ns.Format(L["The backup can't be restored: {reason}."], { reason = tostring(why) })) end
  local name = restoreName(backup)
  putRestored(name, data, backupAge(backup))
  G.Resolve()
  ns.OfferReload(ns.Format(L["Restored profile {profile} from this character's backup."], { profile = name }))
end

-- Uses the profile another character already restored from a newer backup, leaving it as it is: this
-- character uses it (after a reload, offered, when it isn't the profile in use) and setup has run.
function G.UseRestored()
  local name = restoreName(G.Backup())
  VanguardCharDB.setupDone = true
  ns.UseProfile(name)
  G.Resolve()
  local text = ns.Format(L["Using profile {profile}, which another character already restored from a newer backup."], { profile = name })
  if ns.PendingProfileName() and ns.OfferProfileReload(name, text) then return end
  ns.Chat(text)
end

-- Pastes a profile string (the import box); a whole profile imported from it answers the loss (G.Imported).
function G.Paste()
  ns.ImportDialog()
end

-- A whole profile was imported (Core/Profiles.lua): it answers an unanswered loss, a string that matches
-- the profile in use too (nothing is staged then), so the notice goes and logout stamps both files again.
function G.Imported()
  if G.lost then G.Resolve() end
end

-- Start fresh: the loss is answered and setup runs, out of the options' way.
function G.StartFresh()
  G.Resolve()
  O.Hide()
  ns.Setup.Open()
end

-- Keep these settings: what loaded is right, so the loss is answered and logout stamps both files again.
function G.Keep()
  G.Resolve()
  ns.Chat(L["Vanguard keeps the settings that loaded and won't ask about them again."])
end

-- Asks once at login: use the profile another character restored from a newer backup, restore from this
-- character's backup, or paste a string when there is none.
function G.Offer()
  local backup = G.Backup()
  if backup and alreadyRestored(backup) then return ns.Ask(ns.Format(G.ASK_RESTORED, { profile = restoreName(backup) }), L["Use it"], G.UseRestored, later) end
  if backup then return ns.Ask(ns.Format(G.ASK, { profile = restoreName(backup) }), L["Restore"], G.Restore, later) end
  ns.Ask(G.ASK_NO_BACKUP, L["Paste a string"], G.Paste, later)
end

-- True when an earlier login already told this loss: the character file's guard notes it until a
-- logout stamps both files again (an unanswered loss leaves the guard as it was, note and all).
local function told()
  return VanguardCharDB.guard.told == true
end

-- The account's settings didn't load: chat says so (how the file came back), then the question.
local function announce(how)
  VanguardCharDB.guard.told = true
  local text = G.Backup() and G.LOST or G.LOST_NO_BACKUP
  ns.Chat(ns.Format(text, { how = how == "older" and L["older than this character's last session"] or L["blank"] }))
  G.Offer()
end

-- Repairing notes ---------------------------------------------------------------------------------
-- Before 0.9.4 a logout where Forever's GetNormalizedRealmName answered nil noted the character under
-- the realm's shown name ("Ava-CAMWOW US2 Realm 3 PvE") beside its normalized key, so a login reading
-- the other key found an older stamp and reported a loss that never happened.

-- A note's key with its realm spelled as the normalized name is ("Ava-CAMWOW US2" is "Ava-CAMWOWUS2").
local function normalKey(key)
  local name, realm = key:match("^([^%-]+)%-(.+)$")
  if not name then return key end
  return name .. "-" .. (realm:gsub("[ %-]", ""))
end

-- The newer of two notes of one character, by stamp (either may be missing or damaged).
local function newerNote(a, b)
  local sa, sb = tbl(a) and tonumber(a.stamp), tbl(b) and tonumber(b.stamp)
  if not sb then return a end
  if not sa then return b end
  return sa >= sb and a or b
end

-- Folds the notes kept under a realm's shown name into its normalized key, the newer stamp winning.
local function foldRealmSpellings(chars)
  local spelled = {}
  for key in pairs(chars) do
    if type(key) == "string" and normalKey(key) ~= key then spelled[#spelled + 1] = key end
  end
  for _, key in ipairs(spelled) do
    local to = normalKey(key)
    chars[to], chars[key] = newerNote(chars[to], chars[key]), nil
  end
end

-- At login, before setup decides whether it is owed (and after old notes are folded). A loss is told in
-- chat once; after that only the General and Profiles pages show it, until it is answered there.
function G.OnLogin()
  G.key, G.loginProfile = G.CharKey(), ns.ProfileName()
  local acct = tbl(VanguardDB.guard)
  if acct and tbl(acct.chars) then foldRealmSpellings(acct.chars) end
  local lost, detail = G.Check()
  if lost == "character" then return restoreCharacter(detail) end
  G.lost, G.lostSeen = lost, lost
  if lost and not told() then announce(detail) end
end
ns.On("PLAYER_LOGIN", G.OnLogin)

-- Logout ------------------------------------------------------------------------------------

-- A profile string of these settings: a top-level copy is stamped, so the profile itself isn't.
local function encodeOwn(profile)
  local data = {}
  for k, v in pairs(profile) do data[k] = v end
  return ns.Serialize.Encode("profile", ns.StampPayload(data))
end

-- The backup string of profile `name`: its own values (for the profile in use, no Situations override,
-- ns.OwnValues; a staged profile has none) with this computer's own state kept (the combined bags
-- flags; the graphics undo record is in VanguardDB.client, so no profile holds it), which an export
-- for another client leaves out, since the backup only ever comes back here.
local function backupString(name)
  if name ~= ns.ProfileName() then return encodeOwn(VanguardDB.profiles[name]) end
  if ns.OwnValues then return ns.OwnValues(encodeOwn, ns.Profile()) end
  return encodeOwn(ns.Profile())
end

-- The backup this character keeps: in a session that found a loss, the old one while the profile it
-- names is still missing (a pasted string or a fresh start must not erase its only copy); else one of
-- the profile the character uses after the next reload, the one the account note names (a restored
-- profile that is only staged would otherwise lose its only copy to the profile still on screen; a
-- deleted profile, or a name that restores as "Restored", must not freeze it). An old one keeps its age; a new one
-- has none yet (the save's time).
local function keptBackup()
  local old = G.Backup()
  if old and G.lostSeen and not VanguardDB.profiles[restoreName(old)] then return old.profile, old.backup, backupAge(old) end
  if old and ns.SafeStart.KeepBackup() then return old.profile, old.backup, backupAge(old) end
  local name = ns.ProfileAfterReload() or ns.ProfileName()
  if not VanguardDB.profiles[name] then name = ns.ProfileName() end
  return name, backupString(name)
end

-- This character's stamp for a save at time t: t when the account file notes it under `key` in the same save,
-- else the stamp it had. The two must move together: a character stamp newer than its account note reads as a
-- lost account file at the next login.
local function charStamp(key, t)
  if key then return t end
  return (tbl(VanguardCharDB.guard) or {}).stamp
end

-- Notes the profile the player picked this session (a list pick, an import, a restore), staged or live: a pick of
-- another profile than the one in use at login answers an unanswered loss at logout; the same one (or a pick
-- taken back) does not. A spec change stages a profile without it. Session state, never saved.
function G.Picked() G.picked = ns.SelectedProfileName() end

-- Leaves the stamp in both files, the profile each character uses in the account file and
-- the backup in this character's; not while a loss is unanswered and no other profile was imported or picked.
-- The character's key is the one the client gives now, else the one it gave at login (G.key): the client
-- may not name the character any more at logout.
function G.Save()
  if G.lost and (G.picked == nil or G.picked == G.loginProfile) then return end
  local t, key, acct = now(), G.CharKey() or G.key, accountGuard()
  acct.stamp = t
  if key then acct.chars[key] = { profile = ns.SelectedProfileName(), uses = ns.ProfilesHeld(), stamp = t } end
  local profile, backup, made = keptBackup()
  VanguardCharDB.guard = { stamp = charStamp(key, t), profile = profile, backup = backup, backupStamp = made or t }
end

-- Logout's stamp and backup run after every module's own logout work (a situation's recording saved, say), so the backup
-- holds the profile as it is written. Module files register their handlers after this file, so this waits for login; a
-- module started again in the session (switched on, restarted, a live profile switch) registers its handler anew, so the
-- guard goes back to the end of the list after each settle. Off first: the list keeps a handler where it already is.
local function saveLast()
  ns.Off("PLAYER_LOGOUT", G.Save)
  ns.On("PLAYER_LOGOUT", G.Save)
end
ns.On("PLAYER_LOGIN", saveLast)
ns.OnModulesChanged(saveLast)

-- Options --------------------------------------------------------------------------------------

-- The notice row: one line in the warning color.
local function noticeRow(parent, row, width)
  local fs = T.Text(parent:CreateFontString(nil, "OVERLAY"), "label", "warn")
  fs:SetJustifyH("LEFT")
  fs:SetWidth(width - 14)
  fs:SetText(row[2])
  return fs
end
O.AddRowKind("notice", noticeRow, 22)

-- What the notice card explains under its line.
local function explain()
  if G.Backup() and alreadyRestored(G.Backup()) then
    return ns.Format(L["Another character already restored profile {profile} from a newer backup than this character's. Use it, paste a profile string you exported, keep the settings that loaded, or start fresh with setup."], { profile = restoreName(G.Backup()) })
  end
  if G.Backup() then
    return ns.Format(L["This character kept a backup of profile {profile} from its last session. Restore it, paste a profile string you exported, keep the settings that loaded, or start fresh with setup."], { profile = restoreName(G.Backup()) })
  end
  return L["Paste a profile string you exported (/vg export), keep the settings that loaded, or start fresh with setup."]
end

-- The notice card's button for this character's backup: use the profile already restored from a newer one, or restore.
local function backupButton(backup)
  if alreadyRestored(backup) then return { "button", L["Use the restored profile"], G.UseRestored } end
  return { "button", L["Restore the backup"], G.Restore }
end

-- The rows the General and Profiles pages start with while the account's settings didn't load; none otherwise.
function G.Rows()
  if not G.lost then return {} end
  local rows = { { "header", L["Saved settings didn't load"] }, { "notice", G.NOTICE }, { "text", explain() } }
  if G.Backup() then rows[#rows + 1] = backupButton(G.Backup()) end
  rows[#rows + 1] = { "button", L["Paste a profile string"], G.Paste }
  rows[#rows + 1] = { "button", L["Keep these settings"], G.Keep }
  rows[#rows + 1] = { "button", L["Start fresh: run setup"], G.StartFresh }
  return rows
end

-- Saved data size -------------------------------------------------------------------------------
-- The game refuses an addon's SavedVariables file it cannot load for lack of memory, at a size it doesn't
-- publish; its signal is the event SAVED_VARIABLES_TOO_LARGE, and it fires only after the load failed.
-- Prices are the part that grows (a full price home is up to about 3.5 MB of text), so a size estimate is
-- kept under G.BUDGET by dropping the oldest price homes, never the one in use. The numbers are estimates
-- of the text the game writes, not readings.

-- The account file's budget in bytes (room for four full price homes at their worst mix, 13.3 MB, a guess
-- under any limit worth fearing), and the delay after login before the size is checked, so the walk stays
-- out of the login itself.
G.BUDGET, G.AUDIT_AFTER = 16 * 1024 * 1024, 15

-- Estimated bytes of a table as the game writes it: each key and value's text, plus indent and punctuation.
local function tableBytes(t, depth, seen)
  local n = 2
  for k, v in pairs(t) do
    n = n + G.Bytes(k, depth, seen) + G.Bytes(v, depth + 1, seen) + depth + 6
  end
  return n
end

-- Estimated bytes of any saved value (a table is walked once, so a loop in a damaged file ends).
---@param v any
---@return number
function G.Bytes(v, depth, seen)
  if type(v) == "string" then return #v + 2 end
  if type(v) ~= "table" then return #tostring(v) end
  seen = seen or {}
  if seen[v] then return 0 end
  seen[v] = true
  return tableBytes(v, depth or 0, seen)
end

-- Each top-level key of a saved table as { name, bytes }, largest first.
function G.Sizes(t)
  local list = {}
  for k, v in pairs(tbl(t) or {}) do list[#list + 1] = { name = tostring(k), bytes = G.Bytes(v, 1) + #tostring(k) } end
  table.sort(list, function(a, b) return a.bytes > b.bytes end)
  return list
end

-- Drops price homes, oldest first and never this one, until `free` bytes are gone; returns how many it dropped.
-- The auction data's layout is AuctionPrices' (AP.DropOldestHomes); the sizes are this file's (G.Bytes).
function G.Trim(free)
  local AP = ns.AuctionPrices
  return AP and AP.DropOldestHomes(free, G.Bytes) or 0
end

-- "1.2 MB" or "340 KB" for a byte count.
local function sizeText(bytes)
  if bytes >= 1024 * 1024 then return string.format("%.1f MB", bytes / 1024 / 1024) end
  return string.format("%.0f KB", bytes / 1024)
end

-- The largest three keys of a saved table as "ah 1.1 MB, inventory 90 KB, profiles 40 KB".
local function largest(sizes)
  local parts = {}
  for i = 1, math.min(3, #sizes) do parts[i] = sizes[i].name .. " " .. sizeText(sizes[i].bytes) end
  return table.concat(parts, ", ")
end

-- What /vg mem says about the saved files: the account file's estimate against the budget and
-- what holds the most, then this character's file. One walk, out of combat (it can take a moment).
function G.SizeReport()
  if ns.InCombat() then return ns.Chat(L["Saved data sizes can't be read in a fight. Try /vg mem again after it."]) end
  local account, char = G.Sizes(VanguardDB), G.Sizes(VanguardCharDB)
  local total = G.Bytes(VanguardDB)
  ns.Chat(string.format("Saved data (estimate): account file %s of a %s budget; largest: %s.", sizeText(total), sizeText(G.BUDGET), largest(account)))
  ns.Chat(string.format("This character's file: %s (%s).", sizeText(G.Bytes(VanguardCharDB)), largest(char)))
end

-- What chat says after price homes were dropped for size (`still` when the file is still over).
local function trimmedLine(dropped, still)
  local text = ns.Format(L["Vanguard's saved data was too large: it dropped the auction prices of {count} realm and side(s), oldest first (they fill again as you scan)."], { count = dropped })
  return still and (text .. " " .. L["It is still large; /vg mem lists what holds the most."]) or text
end

-- Over the budget: drops the oldest price homes and says so. Nothing happens within it.
function G.Audit()
  local over = G.Bytes(VanguardDB) - G.BUDGET
  if over <= 0 then return end
  local dropped = G.Trim(over)
  ns.Chat(dropped > 0 and trimmedLine(dropped, G.Bytes(VanguardDB) > G.BUDGET) or L["Vanguard's saved data is over its size budget; /vg mem lists what holds the most."])
end

-- A while after login, out of combat, the file's size is checked.
local function scheduleAudit()
  if ns.HasTimer() then C_Timer.After(G.AUDIT_AFTER, ns.Guard("saved data size", function() ns.OutOfCombat(G.Audit, "saved data size") end)) end
end
ns.On("PLAYER_LOGIN", scheduleAudit)

-- The client says it could not load an addon's saved file (it ran out of memory) and will not save it at
-- logout, so nothing Vanguard drops or restores now reaches the disk: chat says so and how to start fresh
-- (the settings guard then reports the settings that came back blank).
function G.OnTooLarge(_, name)
  if name ~= ADDON then return end
  ns.Chat(L["The game couldn't load Vanguard's saved file and won't save it this session, so changes made now are lost at logout. To start fresh, log out and move Vanguard.lua out of your account's SavedVariables folder (keep it to send with a report)."])
end
ns.On("SAVED_VARIABLES_TOO_LARGE", G.OnTooLarge)
