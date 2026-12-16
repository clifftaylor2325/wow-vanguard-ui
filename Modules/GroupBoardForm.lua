-- List my group (part of the group board): one small form for your own group, opened from the board's List my group
-- button. Pick the dungeon (those your level fits, the one with most of your quests first, or the one the board is
-- open on) and the roles you need (every role but yours to start); the line under them is what a chat post would say.
-- List in the game's list asks the game's group list to list the group for that dungeon's activity (the game allows
-- it only from a click, and only for an activity a search or the game's activities taught: Modules/GroupBoardList.lua),
-- and Post in chat opens the chat box with the line filled in, for you to pick the channel and press Enter. Nothing is
-- sent for you; out of a fight only. WoW Forever only, as the board is.

local ADDON, ns = ...
local L = ns.L

local T, W = ns.Theme, ns.Widgets

local GB = ns.GetModule("GroupBoard")
-- WoW Forever only: the board isn't registered on another client, and neither is this.
if not ns.ClientAllows(GB) then return end

-- The form's width, inset and the dungeon dropdown's width; a text line's room (the line and the status wrap to two).
GB.FORM_W, GB.FORM_PAD, GB.FORM_PICK, GB.FORM_LINE = 400, T.SPACE.pad, 240, 36
-- The roles' switches, in order: the role and its caption.
GB.FORM_ROLES = { { "tank", L["We need a tank"] }, { "healer", L["We need a healer"] }, { "dps", L["We need DPS"] } }

-- What the form holds: the dungeon's name and the roles needed (this session).
GB.form = { need = {} }

-- The choices --------------------------------------------------------------------------------------

-- The dungeons and raids your level fits (all of them when the client won't say your level), as dropdown choices.
function GB.FormChoices()
  local out, level = {}, GB.Level()
  for _, d in ipairs(GB.DUNGEONS) do
    if GB.Fits({ dungeon = { min = d[2], max = d[3] } }, level) then out[#out + 1] = { d[1], d[1] } end
  end
  return out
end

-- The dungeon the form starts on: the one the board is open on, else the fitting one with most of your quests.
function GB.FormDungeon(choices)
  if GB.focus then return GB.focus end
  local counts, best, most = GB.QuestCounts(), choices[1] and choices[1][1], 0
  for _, c in ipairs(choices) do
    local n = GB.QuestsFor({ dungeon = { name = c[1] } }, counts)
    if n > most then best, most = c[1], n end
  end
  return best
end

-- "LFM Shadowfang Keep need tank, healer": the post the form makes, in the words the board reads.
function GB.FormLine()
  local roles = {}
  for _, r in ipairs(GB.FORM_ROLES) do
    if GB.form.need[r[1]] then roles[#roles + 1] = GB.ROLE_NAMES[r[1]] end
  end
  local dungeon = GB.form.dungeon or L["a dungeon"]
  if #roles == 0 then return ns.Format(L["LFM {dungeon}"], { dungeon = dungeon }) end
  return ns.Format(L["LFM {dungeon} need {roles}"], { dungeon = dungeon, roles = table.concat(roles, ", ") })
end

-- Listing ------------------------------------------------------------------------------------------

-- Says how the listing went on the form's status line.
function GB.FormStatus(text)
  if GB.formFrame then GB.formFrame.status:SetText(text) end
end

-- What keeps the group from being listed now: a fight, a listing already up, or no known activity for the dungeon;
-- nil when nothing does, with the activity.
local function listingBlock()
  if ns.InCombat() then return L["Your group can be listed out of a fight."] end
  if ns.IsTrue(ns.CallIf(C_LFGList, "HasActiveEntryInfo")) then return L["Your group is listed already."] end
  GB.LearnActivities()
  local activity = GB.ListMemory().activities[GB.form.dungeon or ""]
  if not activity then return L["Vanguard doesn't know this dungeon in the game's list yet: press Search the list once."] end
  return nil, activity
end

-- List in the game's list (a click: the game allows the listing only from one): the group, for the dungeon's activity.
-- Nothing while the board is off.
function GB.ListGroup()
  if not GB.Active() then return end
  local blocked, activity = listingBlock()
  if blocked then return GB.FormStatus(blocked) end
  local ok, done = pcall(C_LFGList.CreateListing, { activityIDs = { activity }, isAutoAccept = false, isCrossFactionListing = false,
    isPrivateGroup = false, newPlayerFriendly = false })
  GB.FormStatus((ok and done ~= false) and L["Asked the game's group list to list your group."] or L["The game's group list didn't take the listing."])
  ns.Witness("33.1289", (ok and done ~= false) or nil)
end

-- The game listed your group, or took it down (LFG_LIST_ACTIVE_ENTRY_UPDATE).
function GB.OnListingChanged(_, created)
  if ns.IsTrue(created) then GB.FormStatus(L["Your group is listed in the game's group list."]) end
end

-- The game refused the listing (LFG_LIST_ENTRY_CREATION_FAILED).
function GB.OnListingFailed()
  GB.FormStatus(L["The game's group list didn't take the listing."])
end

-- Post in chat: the chat box opens with the line filled in; you pick the channel and press Enter. Nothing while the
-- board is off.
function GB.PostLine()
  if not GB.Active() then return end
  local util = type(ChatFrameUtil) == "table" and ChatFrameUtil.OpenChat
  local open = type(util) == "function" and util or _G.ChatFrame_OpenChat
  if type(open) == "function" then open(GB.FormLine()) end
  ns.Witness("33.1290")
end

-- The form -----------------------------------------------------------------------------------------------

-- A line of small text at y, across the form, wrapping.
local function formText(f, y, color)
  local fs = T.Text(f:CreateFontString(nil, "OVERLAY"), "small", color)
  fs:SetPoint("TOPLEFT", GB.FORM_PAD, -y)
  fs:SetWidth(GB.FORM_W - 2 * GB.FORM_PAD)
  fs:SetJustifyH("LEFT")
  return fs
end

-- Repaints what follows from the choices: the line under them.
function GB.FormChanged()
  local f = GB.formFrame
  f.line:SetText(GB.FormLine())
  for _, r in ipairs(f.roles) do r:Refresh() end
  f.pick:Refresh()
end

-- The dungeon row: its caption and the dropdown at the form's right.
local function dungeonRow(f, y)
  local label = T.Text(f:CreateFontString(nil, "OVERLAY"), "label", "text")
  label:SetPoint("TOPLEFT", GB.FORM_PAD, -(y + T.SPACE.tight))
  label:SetText(L["Dungeon"])
  f.pick = W.Dropdown(f, {}, function() return GB.form.dungeon end, function(v) GB.form.dungeon = v GB.FormChanged() end, GB.FORM_PICK)
  f.pick:SetPoint("TOPRIGHT", -GB.FORM_PAD, -y)
end

-- The getter and setter of role r's switch (GB.FORM_ROLES' entry).
local function roleAccess(r)
  return function() return GB.form.need[r[1]] == true end, function(v) GB.form.need[r[1]] = v GB.FormChanged() end
end

-- The roles' switches, one row each from y.
local function roleRows(f, y)
  f.roles = {}
  for i, r in ipairs(GB.FORM_ROLES) do
    local get, set = roleAccess(r)
    local row = W.Check(f, r[2], get, set, GB.FORM_W - 2 * GB.FORM_PAD)
    row:SetPoint("TOPLEFT", GB.FORM_PAD, -(y + (i - 1) * W.ROW_HEIGHT))
    f.roles[i] = row
  end
end

-- The two buttons along the bottom: List in the game's list (the main one) and Post in chat left of it.
local function formButtons(f)
  f.list = W.Primary(f, L["List in the game's list"], function() GB.ListGroup() end)
  f.list:SetPoint("BOTTOMRIGHT", -GB.FORM_PAD, GB.FORM_PAD)
  f.post = ns.DialogButton(f, L["Post in chat"])
  f.post:SetScript("OnClick", ns.Guard("click post group line", function() GB.PostLine() end))
  f.post:SetPoint("RIGHT", f.list, "LEFT", -T.SPACE.gap, 0)
end

-- Builds the form once: a dialog (its X and Escape close it): the dungeon, the roles, the line, the status, the buttons.
local function buildForm()
  local top = ns.DIALOG.head
  local rolesTop = top + T.CONTROL_H + T.SPACE.gap
  local lineTop = rolesTop + #GB.FORM_ROLES * W.ROW_HEIGHT + T.SPACE.gap
  local f = ns.Dialog("Vanguard_GroupForm", GB.FORM_W, lineTop + 2 * GB.FORM_LINE + T.BUTTON_H + 2 * GB.FORM_PAD, L["List my group"])
  dungeonRow(f, top)
  roleRows(f, rolesTop)
  f.line, f.status = formText(f, lineTop, "text"), formText(f, lineTop + GB.FORM_LINE, "text2")
  formButtons(f)
  return f
end

-- Every role but yours is needed, to start.
local function startNeeds()
  local mine = GB.MyRole()
  for _, r in ipairs(GB.FORM_ROLES) do GB.form.need[r[1]] = r[1] ~= mine end
end

-- The board's List my group button: the form, on the dungeon it starts on, with an empty status. The form is the
-- board's scope's, so it closes when the module stops.
function GB.OpenForm()
  GB.formFrame = GB.scope:Frame(GB.formFrame or buildForm())
  local choices = GB.FormChoices()
  GB.formFrame.pick.choices, GB.form.dungeon = choices, GB.FormDungeon(choices)
  startNeeds()
  GB.FormChanged()
  GB.FormStatus(L["Nothing is listed or sent until you press a button."])
  GB.formFrame:Show()
end
