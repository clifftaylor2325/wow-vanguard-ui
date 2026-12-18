-- Group board, On your way: the quest log and the board joined, and the door card brought forward to the invite.
--   * A dungeon quest in your quest log (one the game tags Dungeon or Raid) whose zone or title names a dungeon the
--     board knows gets Find a group, which opens the board on that dungeon alone (its filter button names it; a click
--     on it goes back to every post).
--   * The board remembers whom you whispered from it this session, and for which dungeon. When one of them invites
--     you, Instance prep's card comes then (through the notice lane), in town, where you can still buy what is short:
--     the dungeon's name, "Invited by Thane", its level range and the checklist (each short row says where to get it).
--     An invite from anyone else, or for a post that named no dungeon, brings nothing.
-- Nothing is sent or accepted for you. WoW Forever only, as the board is.

local ADDON, ns = ...

local T = ns.Theme
local GB = ns.GetModule("GroupBoard")

-- WoW Forever only: the board isn't registered on another client, and neither is this.
if not ns.ClientAllows(GB) then return end

-- Seconds a whisper from the board is remembered for its invite.
GB.WHISPER_KEEP = 30 * 60

-- Whispers from the board, by the player's name in lower case without a realm: { dungeon, time } (this session).
GB.whispered = {}

-- A player's name as the whispers are kept: lower case, without a realm (from the first "-" after the name: a realm
-- may hold more hyphens, "Thane-Azjol-Nerub", but no spaces); nil for a hidden or missing one.
local function key(name)
  name = ns.PlainText(name)
  return name and ns.Lower(name:match("^(.-)%-%S+$") or name) or nil
end

-- Notes a whisper opened from the board (GB.Whisper), with the post's dungeon.
function GB.NoteWhisper(e)
  local k = key(e.sender)
  if k then GB.whispered[k] = { dungeon = e.dungeon, time = GetTime() } end
end

-- The quest log ---------------------------------------------------------------------------------

-- The dungeon a quest in your log is for, as { name, min, max }: a dungeon quest whose zone or title names one the
-- board knows; nil otherwise, or while the board is off.
function GB.QuestDungeon(id)
  if not (GB.Active() and ns.DungeonCard.IsDungeonQuest(id)) then return nil end
  local zone, title = ns.GetModule("QuestLog").ZoneOf(id)
  return GB.Dungeon(GB.Words((ns.PlainText(zone) or "") .. " " .. (ns.PlainText(title) or "")))
end

-- Moves the board beside a window it covers (the quest log): to its right where the screen has room, else its left,
-- tops in line; with room on neither side it stays where it is. For this time only: its saved spot stays where the
-- player put it (GB.Toggle opens it there), and a drag saves the new one as ever. False while the client can't
-- say where either is yet.
function GB.MoveBeside(window)
  local f, Lay = GB.frame, ns.Layout
  local r, t, screen = Lay.FrameRect(f), Lay.FrameRect(window), Lay.FrameRect(UIParent)
  if not (r and t and screen) then return false end
  local left = Lay.Overlaps(r, t) and Lay.BesideLeft(r, t, screen, T.SPACE.gap)
  if not left then return true end
  local s = ns.PlainNumber(f:GetScale()) or 1
  f:ClearAllPoints()
  f:SetPoint("TOPLEFT", UIParent, "BOTTOMLEFT", left / s, (t.bottom + t.h) / s)
  return true
end

-- The board beside a window (GB.MoveBeside), now or, on the board's first open, once the client has placed it.
function GB.OpenBeside(window)
  if GB.MoveBeside(window) then return end
  ns.Soon("groupboard beside", function() GB.MoveBeside(window) end)
end

-- Opens the board on one dungeon's posts alone (Find a group), none dimmed for your role, in front of everything
-- (open already, it may be under the window it was opened from); beside that window (the quest log), when given.
function GB.FindFor(dungeon, window)
  if not GB.Active() then return end
  if not GB.frame then GB.Build() end
  GB.focus, GB.filter = dungeon.name, "all"
  GB.frame.filter.text:SetText(dungeon.name)
  GB.frame:Show()
  GB.frame:Raise()
  if window then GB.OpenBeside(window) end
  GB.Refresh()
  ns.Witness("33.1246")
end

-- The invite --------------------------------------------------------------------------------------

-- The whisper an invite answers: one from the board in the last GB.WHISPER_KEEP seconds, for a dungeon; else nil.
function GB.WhisperFor(name)
  local k = key(name)
  local w = k and GB.whispered[k]
  if w and w.dungeon and GetTime() - w.time <= GB.WHISPER_KEEP then return w end
end

-- Someone invites you: when you whispered them from the board for a dungeon, the door card now.
function GB.OnInvite(_, who)
  local w = GB.WhisperFor(who)
  if not w then return end
  GB.whispered[key(who)] = nil
  ns.GetModule("InstancePrep").ShowOnInvite(w.dungeon, ns.PlainText(who))
end
