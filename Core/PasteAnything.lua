-- Paste anything: the import box (/vg import, Profiles → Import) takes any string Vanguard reads and sends it to the
-- feature it belongs to. Every Vanguard string names what it is in its header (VG1:<scope>:..., Core/Serialize.lua),
-- so a click-casting list, a talent plan or a weights string opens that feature's own import (its own questions
-- included), a guide site's weights string goes to gear upgrades, and anything else is a profile or module string,
-- which opens Safe try (Core/SafeTryPanel.lua). Plain text with no header is read too: lines of "name = value" are
-- settings said in words (Core/PlainSettings.lua), and lines that start with a plan's words ("go to", "take",
-- "reach level") are a plan (Modules/Plan.lua). Shopping list text has no header and stays with the auction house's own
-- box, so plain words are never taken for items.

local ADDON, ns = ...
local L = ns.L

local PA = {}
ns.PasteAnything = PA

-- The module a header's scope belongs to; each has ImportText, its import box's answer.
PA.SCOPES = { clickcast = "ClickCast", talents = "TalentPlanner", weights = "Upgrades" }

-- The scope a pasted string's header names (an old FUI1 header read as VG1), or nil.
local function scopeOf(text)
  local plain = tostring(text or ""):gsub("%s", "")
  return plain:match("^VG1:([%w_]+):") or plain:match("^FUI1:([%w_]+):")
end

-- The feature a pasted string belongs to, or nil for a profile or module string (and for text that is none at all).
function PA.Feature(text)
  local scope = scopeOf(text)
  if scope then return PA.SCOPES[scope] end
  local strings = ns.UpgradeStrings
  if strings and strings.Parse(text) then return PA.SCOPES.weights end
end

-- Says why a feature's string can't go in: the feature is off, or this client has none.
local function sayClosed(name)
  local info = ns.Options.MODULE_INFO[name]
  if not ns.GetModule(name) or not info then return ns.Chat(L["That string is for a part of Vanguard this client doesn't have."]) end
  ns.Chat(ns.Format(L["That is a {part} string: switch {part} on (/vg > Modules) to import it."], { part = info[1] }))
end

-- Sends plain text to what reads it: setting lines ("name = value") to Safe try (Core/PlainSettings.lua), a plan's
-- steps to Plan (Modules/Plan.lua); true when it went (or the plan was refused in chat), false when it is neither.
local function routePlain(text)
  if PA.Feature(text) then return false end
  if ns.PlainSettings.Looks(text) then ns.PlainSettings.Open(text) return true end
  if not ns.Plan.Looks(text) then return false end
  if ns.ModuleLive("Plan") then ns.Plan.Paste(text) else sayClosed("Plan") end
  return true
end

-- Sends a pasted string to its feature's import: true when it went (or was refused in chat, the box still open), false
-- when it is not a feature's string (the caller reads it as a profile string).
function PA.Route(text)
  if scopeOf(text) == nil and routePlain(text) then return true end
  local name = PA.Feature(text)
  if not name then return false end
  if ns.ModuleLive(name) and ns.GetModule(name) then ns.GetModule(name).ImportText(text) else sayClosed(name) end
  return true
end
