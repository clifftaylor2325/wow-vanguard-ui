-- Game windows, their size: the Window size slider (Game windows → Moving, 80% to 130%, 100% by default) scales the
-- game's big windows together: the character pane, the spellbook and talents, the friends and guild windows, the
-- group finder, collections and achievements (on Retail the Adventure Guide too). A window takes the size on top of
-- the scale the game gives it (the panel manager shrinks a window to fit a small screen): when it shows, after the
-- game sets its scale again, and when the slider moves. Scaling a window the game made is only ever done out of
-- combat (ns.OutOfCombat), so a window opened or the slider moved in a fight takes the size when the fight ends. At
-- 100% a window Vanguard never sized is never touched, and nothing is hooked until the size first leaves 100%.
--
-- Left alone: the world map (the game maximises and minimises it, and Modules/WindowsMap.lua dresses it to that
-- size), the auction house, the profession window, the mailbox and the merchant (Vanguard's helper panels stand
-- beside them at the screen's scale), the bags, popups, menus and the game menu.

local ADDON, ns = ...

-- Per-frame state kept off the game's frames (Core/Events.lua, ns.FrameState): the scale the game gave a window, the
-- scale Vanguard last set on it, and whether its show is hooked.
local vgGameScale = ns.FrameState("vgGameScale")
local vgSizedScale = ns.FrameState("vgSizedScale")
local vgSizeHooked = ns.FrameState("vgSizeHooked")

local GW = ns.GetModule("Windows")

-- The windows the slider sizes, by global name, on each client; one the client lacks (or hasn't loaded yet) is
-- skipped. Retail has its group finder (PVEFrame) and the Adventure Guide in place of WoW Forever's group finder.
GW.SIZED = ns.ClientData({
  forever = { "CharacterFrame", "PlayerSpellsFrame", "FriendsFrame", "CommunitiesFrame", "LFGParentFrame", "CollectionsJournal",
    "AchievementFrame" },
  retail = { "CharacterFrame", "PlayerSpellsFrame", "FriendsFrame", "CommunitiesFrame", "PVEFrame", "EncounterJournal",
    "CollectionsJournal", "AchievementFrame" },
})
-- The slider's range and step in per cent, and how near a window's scale must be to the one Vanguard set to count as
-- still Vanguard's (the client keeps a scale in single precision).
GW.SIZE = { min = 80, max = 130, step = 5, near = 0.001 }
-- The game's calls that set a window's scale again: one window's fit to the screen, and every open one's after a UI
-- scale change.
GW.SIZE_CALLS = { one = "UpdateScaleForFit", all = "UpdateScaleForFitForOpenPanels" }

-- The slider's size as a share (1 at 100%), kept to its range.
---@return number
function GW.WindowSize()
  local size = tonumber(GW.settings and GW.settings.size) or 100
  return math.max(GW.SIZE.min, math.min(GW.SIZE.max, size)) / 100
end

-- Sizes one window: the scale the game gave it (the one it has now, unless that is the one Vanguard set last) times
-- the slider's share. Nothing for a window whose scale the client hides, nor at 100% for one Vanguard never sized.
local function size(frame)
  local now, share, sized = ns.PlainNumber(frame:GetScale()), GW.WindowSize(), vgSizedScale[frame]
  if not now or (share == 1 and not sized) then return end
  if not (sized and math.abs(now - sized) < GW.SIZE.near) then vgGameScale[frame] = now end
  vgSizedScale[frame] = vgGameScale[frame] * share
  frame:SetScale(vgSizedScale[frame])
  ns.Witness("33.1199")
end

-- Sizes a window out of combat (in a fight, when it ends), then puts the moved windows back on their saved places,
-- which a new scale shifts (Modules/WindowsMove.lua keeps them in UIParent's units).
local function sizeLater(frame)
  ns.OutOfCombat(function()
    size(frame)
    GW.PlaceAll()
  end, "window size " .. frame:GetName())
end

-- A sized window the client has and lets addons touch, by name, or nil.
local function windowNamed(name)
  local frame = _G[name]
  if type(frame) ~= "table" or type(frame.HookScript) ~= "function" or GW.Forbidden(frame) then return nil end
  return frame
end

-- Hooks a window's show once, so it takes the size each time it opens.
local function hookShow(frame)
  if vgSizeHooked[frame] then return end
  vgSizeHooked[frame] = true
  frame:HookScript("OnShow", ns.Guard("show window size", sizeLater))
end

-- Sizes every sized window the client has now, and hooks its show (called again as parts of the game load windows).
function GW.ApplySize()
  for _, name in ipairs(GW.SIZED) do
    local frame = windowNamed(name)
    if frame then hookShow(frame) sizeLater(frame) end
  end
end

-- The game set one window's scale again (fitting it to the screen): one of the sized windows takes its size on top.
local function refit(frame)
  if type(frame) == "table" and vgSizeHooked[frame] then sizeLater(frame) end
end

-- Watches the windows once a session: as they load, and after the game's calls that set their scale (calls the client
-- lacks are skipped); a second call does nothing.
local function watch()
  if GW.sizeWatched then return end
  GW.sizeWatched = true
  ns.On("ADDON_LOADED", GW.ApplySize)
  local one, all = GW.SIZE_CALLS.one, GW.SIZE_CALLS.all
  if type(_G[one]) == "function" then hooksecurefunc(one, ns.Guard("hook " .. one, refit)) end
  if type(_G[all]) == "function" then hooksecurefunc(all, ns.Guard("hook " .. all, GW.ApplySize)) end
end

-- The slider moved (Core/OptionsGameWindows.lua), or the module starts with a size other than 100%: the windows are
-- watched from then on and take the size now.
function GW.SizeChanged()
  watch()
  GW.ApplySize()
end

-- Entry point, from GW.Enable: nothing at 100% (the windows stay as the game makes them until the slider moves).
function GW.WatchSize()
  if GW.WindowSize() ~= 1 then GW.SizeChanged() end
end
