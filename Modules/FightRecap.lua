-- Post-fight recap, part of the fight history (Modules/FightHistory.lua). After a fight the
-- game's damage meter is asked how many interrupts and dispels you landed, how much damage
-- you took and how many deaths there were. Out of combat only: the meter's figures are secret
-- in a fight, and anything it hides is left out of the line, not guessed. "Chat recap after
-- each fight" (off until switched on) puts the line in your own chat when a fight is
-- recorded; /vg recap shows it for the last fight, and /vg recap say|party|raid|instance|guild
-- sends it to that channel (your own command, out of combat; nothing is ever sent by itself).

local ADDON, ns = ...

local L = ns.L

local FH = ns.GetModule("FightHistory")

-- The meters read: the line's key, the Enum.DamageMeterType key, and its words around the figure. Deaths
-- counts the lines the meter lists (one per member who died).
FH.RECAP = {
  { key = "interrupts", meter = "Interrupts", label = L["Interrupts {value}"] },
  { key = "dispels", meter = "Dispels", label = L["Dispels {value}"] },
  { key = "taken", meter = "DamageTaken", label = L["Damage taken {value}"] },
  { key = "deaths", meter = "Deaths", label = L["Deaths {value}"], count = true },
}
-- The channels /vg recap sends to, by the word typed.
FH.CHANNELS = { say = "SAY", party = "PARTY", raid = "RAID", instance = "INSTANCE_CHAT", guild = "GUILD" }

-- Your line in a list, or nil. A line the client hides, or a hidden "is it you", is never read or compared:
-- it counts as someone else's (the meter's values can be hidden while the client restricts add-ons).
local function mine(sources)
  for _, source in ipairs(sources) do
    local line = ns.PlainTable(source)
    if line and ns.IsTrue(line.isLocalPlayer) then return line end
  end
end

-- One meter's figure for the last fight: your total, or for a count meter how many lines it lists
-- (and whether one is yours), nil when the list is empty (nobody died); nil where the client has no such meter or hides it, or hides its list.
local function figure(meter)
  local sources = ns.PlainTable(ns.GetModule("InfoStrip").MeterSources(meter.meter))
  if not sources then return nil end
  if meter.count then return #sources > 0 and #sources or nil, mine(sources) ~= nil end
  local line = mine(sources)
  return line and ns.PlainNumber(line.totalAmount) or nil
end

-- The last fight's figures by key ({} when the meter shows none); died is true when your name is
-- among the deaths.
function FH.ReadRecap()
  local out = {}
  for _, meter in ipairs(FH.RECAP) do
    local value, you = figure(meter)
    out[meter.key] = value
    if meter.count and you then out.died = true end
  end
  return out
end

-- One part of the line: "Interrupts 3", with a short figure for the big ones.
local function part(meter, value)
  local text = value >= 1000 and ns.GetModule("DataBars").Short(math.floor(value)) or tostring(value)
  return ns.Format(meter.label, { value = text })
end

-- The recap as one line, or nil when the meter gave nothing.
function FH.RecapText(recap)
  local parts = {}
  for _, meter in ipairs(FH.RECAP) do
    if recap[meter.key] then parts[#parts + 1] = part(meter, recap[meter.key]) end
  end
  if #parts == 0 then return nil end
  local line = table.concat(parts, "  ·  ")
  return recap.died and ns.Format(L["{recap} (you died)"], { recap = line }) or line
end

-- A fight was recorded: with the chat recap on, your own chat gets its line.
function FH.Announce()
  local text = FH.settings.recap and FH.RecapText(FH.ReadRecap())
  if not text then return end
  ns.Chat(ns.Format(L["Fight recap: {recap}"], { recap = text }))
  ns.Witness("7.6")
end

-- /vg recap [channel]: the last fight's recap in your chat, or sent to that channel.
function FH.RecapCommand(rest)
  local word = (rest or ""):lower():match("^%s*(%S*)")
  if ns.InCombat() then return ns.Chat(L["Not in combat: the game's damage meter is hidden until the fight is over."]) end
  local text = FH.RecapText(FH.ReadRecap())
  if not text then return ns.Chat(L["No recap to show: no fight yet, or the game's damage meter has nothing for it."]) end
  if word == "" then return ns.Chat(ns.Format(L["Fight recap: {recap}"], { recap = text })) end
  if not FH.CHANNELS[word] then return ns.Chat(L["Send the recap to say, party, raid, instance or guild."]) end
  ns.SendChat(text, FH.CHANNELS[word])
end
