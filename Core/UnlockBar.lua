-- Unlock mode's bar: a small bar at the top of the screen while the frames
-- are unlocked. Save and lock keeps every change; Exit without saving puts
-- every frame back as it was when unlock started (spot, links, size, scale
-- and opacity) and locks. Its note says how to move a frame. When unlock was
-- started from the options window, either button opens it again on the same
-- page. Not shown while the game's Edit Mode unlocked the frames: Edit Mode
-- has its own buttons, and closing it keeps the changes.

local ADDON, ns = ...
local L = ns.L

local T, W = ns.Theme, ns.Widgets

local bar
-- Per profile name, until the frames lock: { spots = a copy of every saved spot, layout = its HUD layout (nil is
-- Centered) } as they were the first time that profile was in use while unlocked (or when it was replaced since).
local snapshots
-- The profile in use when the last snapshot was taken or checked: a profile change under the same name is a replace.
local inUse
-- The options page unlock was started from, until the frames lock.
local fromPage

-- The bar's note and its spacing (units): the gaps around the note and between the buttons.
local BAR = { hint = L["Drag to move · right-click for anchor, scale, opacity · arrows nudge (Shift ×10)"],
  pad = 12, gap = 6, edge = 8, save = 110, exit = 140, height = 36 }

-- Remembers the spots and HUD layout of the profile in use now under its name.
local function remember()
  inUse = ns.ProfileName()
  snapshots[inUse] = { spots = ns.Copy(ns.Settings("positions")), layout = ns.Profile().hudLayout }
end

-- The snapshot of the profile in use, or nil while locked.
local function current()
  return snapshots and snapshots[ns.ProfileName()]
end

-- Puts back the spots and HUD layout of each remembered profile that is not in use now (one left by a switch that
-- applied at once), straight into its saved table, when that profile still exists.
local function restoreLeft()
  for name, snap in pairs(snapshots or {}) do
    local profile = VanguardDB.profiles[name]
    if name ~= ns.ProfileName() and type(profile) == "table" then
      profile.positions, profile.hudLayout = ns.Copy(snap.spots), snap.layout
    end
  end
end

-- Puts every saved spot back as it was when unlock started (in every profile used while unlocked), places every frame
-- again, tells what follows each one (ns.MoverChanged: linked frames, the raid grid's growth) once all are back, and
-- locks. Each frame runs under its own guard, so one that fails is reported and the rest go back and the frames still lock.
function ns.ExitWithoutSaving()
  local positions, movers, snap = ns.Settings("positions"), ns.MoverList(), current()
  if snap and ns.Profile().hudLayout ~= snap.layout then ns.RestoreHudLayout(snap.layout) end
  for key in pairs(positions) do positions[key] = nil end
  for key, spot in pairs(snap and snap.spots or {}) do positions[key] = type(spot) == "table" and ns.Copy(spot) or spot end
  restoreLeft()
  for _, m in ipairs(movers) do ns.Try("place " .. m.key, ns.PlaceMover, m.key) end
  for _, m in ipairs(movers) do ns.Try("mover changed " .. m.key, ns.MoverChanged, m.key) end
  ns.Lock()
  ns.Chat(L["Every frame is back where it was when you unlocked."])
  ns.Witness("3.7", ns.MoversAtSpots())
end

-- While unlocked: the key's saved spot as it is now becomes the one Exit without saving puts back (Situations
-- just put an override or the base there, and that is not a move the player made).
---@param key string
function ns.RememberUnlockSpot(key)
  local snap = current()
  if not snap then return end
  local spot = ns.Settings("positions")[key]
  snap.spots[key] = type(spot) == "table" and ns.Copy(spot) or spot
end

-- Whether the options window is open now.
local function optionsOpen()
  local window = ns.Options.Frame()
  return window ~= nil and window:IsShown()
end

-- Runs a bar button's action, then opens the options window again on the page unlock started from, if it did and
-- the window isn't open already (the action locks the frames, which forgets the page, so it is read first).
local function thenBack(action)
  return function()
    local page = fromPage
    action()
    if page and not ns.InCombat() and not optionsOpen() then ns.Options.Show(page) end
  end
end

-- The bar's two buttons, at its right: Save and lock, and Exit without saving left of it.
local function addButtons()
  local u = BAR
  bar.save = ns.WidenToLabel(W.Primary(bar, L["Save and lock"], thenBack(function() ns.Lock() end), u.save))
  bar.save:SetPoint("RIGHT", -u.edge, 0)
  bar.exit = ns.WidenToLabel(W.Button(bar, L["Exit without saving"], thenBack(function() ns.ExitWithoutSaving() end), u.exit))
  bar.exit:SetPoint("RIGHT", bar.save, "LEFT", -u.gap, 0)
end

-- The bar's note at its left.
local function addHint()
  bar.text = T.Text(bar:CreateFontString(nil, "OVERLAY"), "label", "text2")
  bar.text:SetPoint("LEFT", BAR.pad, 0)
  bar.text:SetText(BAR.hint)
end

-- Makes the bar as wide as its note and buttons need, at the text size in use now (a button widens to its label
-- again here, and never narrows), but no wider than the screen: a long translation wraps onto a second line.
local function fitBar()
  local u = BAR
  ns.WidenToLabel(bar.save)
  ns.WidenToLabel(bar.exit)
  local fixed = u.pad + u.pad + bar.exit:GetWidth() + u.gap + bar.save:GetWidth() + u.edge
  bar.text:SetWidth(math.min(bar.text:GetUnboundedStringWidth(), (UIParent:GetWidth() or math.huge) - fixed))
  bar:SetSize(fixed + bar.text:GetStringWidth(), math.max(u.height, bar.text:GetStringHeight() + 2 * u.edge))
end

-- The bar, built once: a raised panel at the top center, over the handles, with its note and buttons.
local function build()
  bar = T.Panel(CreateFrame("Frame", "Vanguard_UnlockBar", UIParent), { raised = true, shadow = true })
  bar:SetPoint("TOP", UIParent, "TOP", 0, -40)
  bar:SetFrameStrata("FULLSCREEN_DIALOG")
  bar:EnableMouse(true)
  addHint()
  addButtons()
end

-- A Text size or font change while unlocked (the options window opened again with /vg) fits the bar again.
T.OnChanged(function() if bar and bar:IsShown() then fitBar() end end)

-- Unlocks the frames from the options window's page `page`, which closes; the bar's buttons open it again there.
-- In a fight nothing unlocks, the window stays, and chat says why.
---@param page string
function ns.UnlockFromOptions(page)
  if ns.InCombat() then return ns.Chat(L["Not in a fight: try again after it."]) end
  ns.Options.Hide()
  ns.Unlock()
  fromPage = page
end

-- Remembers every saved spot (once per profile, until the frames lock) and makes the bar ready to show.
local function prepareBar()
  snapshots = snapshots or {}
  if not current() then remember() end
  if not bar then build() end
  fitBar()
end

-- Unlock started: remembers every saved spot and shows the bar.
function ns.UnlockStarted()
  prepareBar()
  bar:Show()
  ns.Witness("3.1")
end

-- Unlock started by the game's Edit Mode: remembers every saved spot, and the bar stays hidden (Edit Mode has its own buttons).
function ns.UnlockStartedForEditMode()
  prepareBar()
  bar:Hide()
end

-- A profile that is not in use was replaced, merged into or deleted while unlocked (Copy here or a partial import
-- lands in the profile that loads after the reload): what was remembered of it was the old settings', so it is
-- forgotten, and Exit without saving leaves that profile as the change made it.
---@param name string
function ns.UnlockProfileReplaced(name)
  if snapshots and name ~= ns.ProfileName() then snapshots[name] = nil end
end

-- The frames locked: what was remembered, for every profile, is forgotten (the changes stay) and the bar hides.
function ns.UnlockEnded()
  snapshots, inUse, fromPage = nil, nil, nil
  if bar then bar:Hide() end
end

-- The profile in use was switched or replaced while unlocked. Replaced under the same name (Reset profile, Copy here,
-- an import): the spots remembered were the old settings', so its snapshot is taken again from the new ones. Switched
-- (a switch that applied at once): the profile left keeps its snapshot for Exit without saving, and the new one gets
-- a snapshot the first time it is in use (switching back reuses the first).
ns.OnProfileChanged(ns.Guard("unlock spots after a profile change", function()
  if not snapshots then return end
  if ns.ProfileName() == inUse or not current() then return remember() end
  inUse = ns.ProfileName()
end))
