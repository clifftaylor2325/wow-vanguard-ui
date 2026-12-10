-- The string table. Every player-facing text is looked up as L["English text"]:
-- the English is the key, so a text with no translation reads as itself and
-- the enUS client needs no locale file. Locales/<locale>.lua fills in the
-- active client's translations. Names the game supplies (spells, items,
-- zones, classes) come from the client already translated and never go here.

local ADDON, ns = ...

-- A key with no translation: the English key itself.
local function english(_, key)
  return key
end

-- Each translated text's English key, built on first use from the active locale's translations.
local englishOf

-- A translation written in: kept, and the English keys are read again on next use (a locale file loads after the
-- addon's first look, or a test adds one).
local function translated(t, key, text)
  rawset(t, key, text)
  englishOf = nil
end

ns.L = setmetatable({}, { __index = english, __newindex = translated })

-- The English key a translated text came from; the text itself when it is English or no translation's. Two keys
-- translated alike give back either one, so a caller reads only what both share (the options window: a reload
-- caption's translation keeps its bracket, which a plain caption's lacks).
---@param text string
---@return string
function ns.English(text)
  if not englishOf then
    englishOf = {}
    for key, translated in pairs(ns.L) do englishOf[translated] = key end
  end
  return englishOf[text] or text
end

-- The client's locale ("enUS", "deDE", ...); "enUS" when it can't say.
---@return string
function ns.Locale()
  local locale = type(GetLocale) == "function" and GetLocale()
  return type(locale) == "string" and locale or "enUS"
end

-- text with each {name} replaced by tostring(values[name]); a name values
-- lacks stays as written. Named slots let a translation reorder its words.
-- Never pass a secret value: tostring would read it.
---@param text string
---@param values table
---@return string
function ns.Format(text, values)
  local filled = text:gsub("{(%w+)}", function(name)
    local value = values[name]
    return value ~= nil and tostring(value) or nil
  end)
  return filled
end

-- Fills in one locale's translations when the client runs that locale; returns
-- the table, or nil on any other client so the locale file stops there.
---@param locale string
---@return table|nil
function ns.NewLocale(locale)
  if ns.Locale() ~= locale then return nil end
  return ns.L
end
