-- /vg (and /vanguard): unlock/lock, positions, theme, modules, profiles.

local ADDON, ns = ...
local L = ns.L

local T = ns.Theme
local chat = ns.Chat

-- The line /vg help starts with.
local HELP_INTRO = L["A from-scratch UI suite. /vg opens the options window; /vg <command>:"]

-- /vg help: each command as it is typed (never translated) and what it does.
local HELP = {
  { "setup", L["first-run setup again: layout, screen, look, then move things"] },
  { "fix", L["common problems and the setting that fixes each; Check my setup looks for the ones you have"] },
  { "whatsnew", L["what's new in this version of Vanguard; click a line to open its setting"] },
  { "unlock | lock", L["drag handles on every Vanguard frame; click one, then arrow keys nudge (Shift: 10 px)"] },
  { "reset <frame|all>", L["put a frame (or every frame) back at its default spot"] },
  { "frames", L["list the movable frames"] },
  { "what", L["point at anything on screen to see what it is and open its settings (Escape ends)"] },
  { "movein", L["point at each piece of your old UI and Vanguard's piece takes its spot and size (Escape ends)"] },
  { "postcard [ui]", L["a clean picture with a caption; ui keeps your UI with chat, gold and names hidden"] },
  { "changes [undo [n]]", L["the settings you changed in this profile, newest first; undo puts back the newest (or line n)"] },
  { "grid [size|on|off]", L["the unlock-mode grid; snap on|off   snapping while dragging"] },
  { "texelsnap [on|off]", L["still borders, fills and lines snap to the pixel grid (a test; off by default)"] },
  { "slug [on|off]", L["world text (nameplates, floating numbers) drawn with the SLUG font flag, at once (a test; off by default)"] },
  { "framebuffer [on|off]", L["windows drawn through a frame buffer while they open and close (a test; off by default)"] },
  { "nineslice [on|off]", L["shadows and glows as one nine-slice texture each, after a reload (a test; off by default)"] },
  { "icons [on|off]", L["menu strip icons drawn at their on-screen size, after a /reload (off by default)"] },
  { "cooldowns [setup]", L["the Cooldowns page (the game's Cooldown Manager, the gaps row, the buff glow); setup opens the step-by-step wizard"] },
  { "cdmkeys [on|off]", L["show the key for each Cooldown Manager spell on its icon (off by default)"] },
  { "cdmglow [on|off|<percent>]", L["glow a Cooldown Manager buff icon in its last part, 10 to 60 percent (off by default)"] },
  { "ornaments [on|off]", L["a brass rule or corner brackets on the options window, setup and quest log (off by default)"] },
  { "variant [default|contrast|vellum|classic|midnight|obsidian|moss|ember]", L["surfaces and text: Slate and brass, High contrast, Vellum and ink, Classic look, Midnight, Obsidian, Moss, Ash and ember"] },
  { "corners [square|rounded]", L["panel corners: rounded (default) or square, on every theme"] },
  { "gradient [on|off]", L["windows a shade lighter toward the top (off by default)"] },
  { "accent <rrggbb|name|class>", L["set the accent color (brass, arcane, jade, orchid, copper); accent reset"] },
  { "theme reset", L["every theme setting back to default"] },
  { "modules", L["list modules; enable|disable <module> (some need a /reload)"] },
  { "skins", L["addons skinned through Vanguard.RegisterSkin; skins <addon> on|off"] },
  { "profile [name]", L["show profiles, or switch this character to one"] },
  { "profile new|copy|delete <name>, profile reset", L["manage profiles"] },
  { "export [part ...|pick]", L["copy the profile as a string, or only some parts of it: layout, situations, global or a module's name; pick opens a panel with a switch for each part"] },
  { "import", L["paste a string from /vg export: Safe try shows what it would change, to try for 10 minutes or import all"] },
  { "preset [name]", L["presets on offer (healer, damage, tank, and any an addon registers); a name opens Safe try on it"] },
  { "spec [profile|off]", L["use a profile whenever you're in this specialization"] },
  { "copy", L["the recent chat of the shown tab as plain text, ready to copy"] },
  { "situation [record <name>|stop|clear [name]|list]", L["Situations: record a layout and settings for solo, party, raid, pvp, instance or resting (on Retail also mythicplus or delve)"] },
  { "watch [add|remove <phrase>|list|clear]", L["Chat watch: phrases that ring a sound and show a toast when said in chat"] },
  { "filter [on|off|tab|hide|add|remove <word>|clear]", L["Chat filter: gold selling, boosting, recruiting and repeat lines go to a Filtered tab (or are hidden)"] },
  { "history [on|off|whispers|nowhispers|clear]", L["Chat history: your chat comes back after a reload or the next login (off until switched on)"] },
  { "quests [history [n]]", L["open or close Vanguard's quest log (the game's quest log key does too); history lists the latest quests any of your characters turned in"] },
  { "probe [chat|fight|last|legacy|party|trade|inspect|journal|zones|groups]", L["one run out of combat asks the client the open questions (saved quest flag, threat secrecy, group listing, secure paging, realm format, secret predicates, restrictions, navigation, quest and map reads, party health and marks, bar defaults) and opens a copy box; in a fight it takes only the party, mark and boss reads; fight takes the secrecy reads in the next fight; last reopens the saved report; legacy lists what the client has for the Legacy window (read only); party asks what your party's mana, drinks, range and quests read as (run it in a dungeon group between pulls); trade asks what a trade window's items, money and partner read as (run it with a trade open); inspect asks whether your party members' equipped items can be read (out of combat, in a party); journal asks what the game's dungeon journal holds (run it inside a dungeon); zones asks for the level range of each zone on your continent; groups asks what the game's own group list gives (search once in its window first)"] },
  { "guide probe", L["what this client returns for the reads a levelling guide would use (chat only; changes nothing)"] },
  { "path", L["where next: the zones that fit your level, your quests there, the quests to pick up, the flight point and the dungeons in range"] },
  { "plan [clear]", L["show the plan you pasted (a card that ticks each step the game shows done); clear throws it away. Paste one into /vg import"] },
  { "questdata [questID]", L["what the client says about a quest (or the quests an open NPC offers and those you track), and whether it flags quests new in WoW Forever"] },
  { "lfg [probe]", L["open or close the group board: looking-for-more and looking-for-group posts from chat by dungeon, role and level; probe says what chat it has heard"] },
  { "plates [enemies on|off]", L["how many nameplates Vanguard drew and the game's enemy plate setting; enemies on|off sets it (out of combat)"] },
  { "town", L["Town run: the card with your reasons to go to town (the count on the info strip opens it too)"] },
  { "notices", L["what Vanguard told you this session, each with its Show link (the list keeps through a /reload)"] },
  { "stock [<item> <n>]", L["items to keep in your bags; a merchant tops them up (0 removes, clear empties)"] },
  { "junk [<item> | remove <item> | clear]", L["your sell list: items a merchant offers to buy from you with your grays (off until switched on under Town and gear, Merchants)"] },
  { "bag [add <name> <item>|remove <item>|delete <name>|top <name>|deposit <name>]", L["your own bag categories: a name and its items, shown under their own header above the built-in sections (first in the list wins)"] },
  { "sell <item>", L["at a merchant: sell every stack of an item in your bags, after a question"] },
  { "craft [add [n]|next|stock|cd|top|done|clear]", L["the craft queue: queue the recipe on display, open the next one, raise Keep stocked to fit, show cooldowns, rank recipes (off until switched on)"] },
  { "mail [words]|preset [add <name> <character> [words]|remove <name>]|send <name>|takeall|returnall", L["search the inbox; presets for sending items to your alts; take everything listed or return it (off until switched on)"] },
  { "rolls [clear]", L["the group's /roll results this session, newest first; clear forgets them"] },
  { "loot [on|off|add|remove|list|clear|focus|roster]", L["officer loot tools (off until switched on): a soft-reserve list flagged in the roll tracker; roster opens or closes the raid roster panel"] },
  { "fights", L["your DPS, length and place in each fight this session, newest first"] },
  { "meter [on|off|<kind>|<segment>|reset|report [channel] [lines]]", L["Vanguard's own meter: the top lines of the game's damage meter in a Vanguard panel (off until switched on); kinds dps hps damage healing taken interrupts dispels deaths, segments this overall previous"] },
  { "recap [say|party|raid|instance|guild]", L["the last fight's interrupts, dispels, damage taken and deaths from the game's damage meter, in your chat or sent to that channel"] },
  { "where <item>", L["where to get more of an item: bags, bank, your other characters, its merchant, the auction price"] },
  { "rules <item>", L["an item's rules in one window: sell list, Not for sale, Keep stocked, mail, bag group, price alert"] },
  { "want [item]", L["the wanted list: put an item on it or take it off (a link or its ID), or with none show the Wanted card"] },
  { "remembers", L["what Vanguard remembers: counts, how fresh, whose it is, and Forget for each"] },
  { "vendors [clear]", L["how many merchants Vanguard remembers (for tooltips and the stock list); clear forgets them"] },
  { "ranks [swap]", L["spell ranks: bar buttons holding an older rank than you know; swap puts the newest rank there (out of combat). Off until Spell ranks is switched on"] },
  { "trainers [next|clear]", L["what the trainers you've visited teach: how many services are remembered, what the next levels bring and where, or forget them (Remember what trainers teach off until switched on)"] },
  { "gear", L["your gear in chat: average item level, melee damage per second and the worn pieces missing an enchant (the character pane also shows item levels; see Game windows)"] },
  { "alts [<name>]", L["every character's level, money, rested XP and time played; with a name, that character's bags and bank"] },
  { "inventory [forget <name>|clear]", L["your characters remembered here and when their bags were read; forget drops one, clear forgets them all"] },
  { "weights [wizard|set <stat> <n>|reset|export|import]", L["the stat weights gear upgrades use for your class and role; the wizard walks you through them, or change one, go back to the defaults, or share them"] },
  { "prep [want <kind> <n>|setup|buffs]", L["the Instance prep card now: what you're short of (with Dungeon card on: the dungeon's level range, your quests for it and your keys); want sets how many food, bandages, potions, ammo or shards; setup opens the wanted-amounts window; buffs lists your buffs and which buff check each counts for"] },
  { "talents [plan|spend|clear|order|export|import]", L["Talent planner: the plan's summary; plan mode on or off, spend the planned points, clear the plan, order opens the list that sets what Spend planned buys first, share it as a string"] },
  { "ah [list <name>|add <list> <item>|rename <name>|duplicate|delete|export|import|recent|restock|ledger|scan|prices clear]", L["shopping lists (pick or make one, add an item: a link, an ID or a name; rename, copy, delete, export or import the list in use; recent: the last 20 items searched; restock: the list of what you're short of); ledger: the auction ledger's window, anywhere; scan the auction house (while it's open); forget the prices"] },
  { "way [zone] x y [title]", L["a waypoint on the map that the game's arrow points to (a zone by name, or #<map id>); way clear removes it; way recent lists the last eight and way recent <n> goes back to one"] },
  { "preview [party|10|25|40|off]", L["the raid frames filled with sample players, to check them without a group (not saved)"] },
  { "binds", L["this spec's click-casting and hover-key bindings (set them in /vg > Click casting)"] },
  { "keybind", L["keybind mode: hover an action button and press a key, a side mouse button or the wheel to bind it; Backspace clears, Escape leaves"] },
  { "status [windows]", L["version, profile, modules, skins, work waiting on combat, what the client has, game restrictions"] },
  { "factionart", L["which of the game's own faction pictures this client has"] },
  { "launch", L["prices, sales and characters saved from before launch (the beta); launch clear removes them once the game has launched"] },
  { "realm", L["your realm, ruleset, game rules (preset, self-found, game mode) and side as the client gives them, and the key your prices, sales and characters are kept under"] },
  { "frame <name> [deep]", L["what the client says about a frame now: shown, alpha, scale, size, its rect (or none), anchors and its parents; deep adds its textures and child frames (for a frame that draws empty)"] },
  { "errors [clear|resume]",
    L["opens the errors Vanguard caught this session, with stacks and counts, in the copy window (for a bug report); clear empties the list; resume runs parts paused after repeated errors again"] },
  { "report", L["one block to copy for a bug report: what /vg status and /vg errors say, ready to paste at vanguardui.com/feedback"] },
  { "feedback [bug|feature]", L["a bug report or feature request written here: the questions vanguardui.com/feedback asks, then one block to paste there (it fills the form)"] },
  { "bug [words]", L["note a bug in the saved bug log, with where you are and a screenshot; with no words, a box to type them"] },
  { "safe", L["start safe at the next reload: Vanguard's parts off, the game's own UI, and a card with the ways on (in a safe start, the card again)"] },
  { "gaps [add <item>|remove <item>|spell add <spell>|spell remove <spell>|clear]", L["Cooldown gaps (switch it on under Cooldowns): choose items such as a Healthstone or potion, and spells, to show beside trinkets, pet abilities and totems; no verb lists them"] },
  { "perf [cpu|watch|slow]", L["Vanguard's CPU (ms a frame) and memory now; cpu turns the game's script profiling on or off (reload) for the busiest functions; watch prints them every minute; slow lists the slowest handlers (slow reset starts over)"] },
  { "mem", L["prints the size of the saved files, then watches Vanguard's memory for a minute (out of combat), then says how much it grew and whether it kept any; again ends it early"] },
  { "graphics", L["checks this computer (the graphics card the game sees and the Graphics Quality the game recommends for it), your screen and your frame rate for 5 s (out of combat), then suggests a Graphics Quality and the sizes for your screen; again ends it early"] },
  { "graphics apply", L["sets what the check suggested (Graphics Quality as the game's slider does, render scale, your screen's sizes), out of combat"] },
  { "graphics undo", L["puts your graphics settings and UI scale back as they were before apply"] },
}

-- Prints each line.
local function printLines(lines)
  for _, line in ipairs(lines) do
    chat(line)
  end
end

-- The /vg words of modules some clients don't have (Core/Modules.lua, ns.ClientAllows), by word: where the
-- module isn't registered the word is unknown and /vg help leaves it out.
local WORD_MODULES = {
  ranks = "SpellRanks", trainers = "SpellRanks",
  talents = "TalentPlanner", lfg = "GroupBoard", questdata = "QuestGuide", path = "Path",
}

-- The /vg words that are no module's and only WoW Forever has (the beta data went with its launch).
local FOREVER_WORDS = { launch = true }

-- Whether /vg <word> is a command on this client.
local function wordHere(word)
  if FOREVER_WORDS[word] then return ns.IsForever() end
  local name = WORD_MODULES[word]
  return name == nil or ns.GetModule(name) ~= nil
end

-- /vg help: the intro, then each command this client has and what it does, the commands in one column.
local function helpCommand()
  chat(HELP_INTRO)
  for _, entry in ipairs(HELP) do
    if wordHere(entry[1]:match("^%S+")) then chat(ns.Literal(string.format("%-20s %s", entry[1], entry[2]))) end
  end
end

-- "on" / "off" in green / gray.
local function onOff(on)
  return on and T.Paint(L["on"], "good") or T.Paint(L["off"], "muted")
end

-- /vg unlock
local function unlockCommand()
  if ns.Unlock() then
    chat(L["Unlocked: drag the handles. /vg lock when done."])
  else
    chat(L["Not in a fight: try again after it."])
  end
end

-- /vg lock
local function lockCommand()
  ns.Lock()
  chat(L["Locked."])
  ns.Witness("3.2", ns.MoversAtSpots())
end

-- /vg reset <frame|all>
local function resetCommand(rest)
  if rest == "" then return chat(L["Usage: /vg reset <frame|all>"]) end
  local n = ns.ResetMovers(rest:lower() == "all" and "all" or rest)
  chat(n > 0 and ns.Format(L["Reset {count} frame(s)."], { count = n }) or ns.Format(L["No frame called {name}. /vg frames lists them."], { name = rest }))
end

-- /vg frames
local function framesCommand()
  local list = ns.MoverList()
  chat(#list == 0 and L["No movable frames yet (enable a module)."] or L["Movable frames:"])
  for _, m in ipairs(list) do
    chat(string.format("  %s  (%s)", m.key, m.label))
  end
end

-- /vg frame <name> [deep]
local function frameCommand(rest)
  local name, deep = rest:match("^(%S+)%s*(%S*)$")
  if not name then return chat(L["Usage: /vg frame <name> [deep]   (a global frame name; dots follow keys: MinimapCluster.Tracking; #3 is the third child frame)"]) end
  printLines(ns.Inspect.Lines(name, deep:lower() == "deep"))
end

-- /vg accent reset
local function resetAccent()
  T.ResetAccent()
  chat(L["Accent back to default."])
end

-- /vg accent class
local function classAccent()
  if T.SetClassAccent() then return chat(L["The accent follows your class colour."]) end
  chat(L["Your class colour isn't known yet."])
end

-- /vg accent <rrggbb> | <name> | class | reset
local function accentCommand(rest)
  if rest:lower() == "class" then return classAccent() end
  if rest:lower() == "reset" then
    return resetAccent()
  end
  local r, g, b = T.ParseColor(rest:lower())
  if not r then
    return chat(ns.Literal(L["Usage: /vg accent rrggbb | brass | arcane | jade | orchid | copper | class | reset"]))
  end
  T.SetAccent(r, g, b)
  chat(ns.Format(L["Accent set to {accent}."], { accent = rest:lower() }))
end

-- /vg grid [size|on|off]
local function gridCommand(rest)
  local o, word, size = ns.MoverOptions(), rest:lower(), ns.TypedNumber(rest)
  if size and size >= ns.GRID_SIZE.min and size <= ns.GRID_SIZE.max then
    o.grid, o.gridSize = true, math.floor(size)
  elseif word == "on" or word == "off" or word == "" then
    o.grid = word == "on" or (word == "" and not o.grid)
  else
    return chat(L["Usage: /vg grid [8-256 | on | off]"])
  end
  ns.RefreshGrid()
  chat(o.grid and ns.Format(L["Grid on, every {size} px."], { size = o.gridSize }) or L["Grid off."])
end

-- A switch command's word as the switch's new state: on, off (in any case), or nothing for the other of
-- current; nil for any other word, so the command prints its usage instead of guessing.
local function toggleWord(rest, current)
  local word = rest:lower()
  if word == "" then return not current end
  if word == "on" or word == "off" then return word == "on" end
  return nil
end

-- A switch command's handler: its word (on, off, or nothing for the other of the current state) is read through
-- toggleWord, written with spec.write, then spec.after (a refresh) runs and chat says spec.onText or spec.offText.
-- Any other word prints spec.usage.
local function switchCommand(spec)
  return function(rest)
    local on = toggleWord(rest, spec.read())
    if on == nil then return chat(ns.Literal(spec.usage)) end
    spec.write(on)
    if spec.after then spec.after() end
    chat(on and spec.onText or spec.offText)
  end
end

-- /vg snap on|off
local snapCommand = switchCommand({
  usage = L["Usage: /vg snap [on|off]"],
  read = function() return ns.MoverOptions().snap end,
  write = function(on) ns.MoverOptions().snap = on end,
  onText = L["Snapping on."], offText = L["Snapping off."],
})

-- /vg texelsnap [on|off]: pixel-grid snapping for still textures, for the A/B test (#226).
local texelSnapCommand = switchCommand({
  usage = L["Usage: /vg texelsnap [on|off]"],
  read = function() return T.Settings().texelSnap end,
  write = function(on) T.SetTexelSnap(on) end,
  onText = L["Texel snapping on: borders, fills, dividers and sheens snap to the pixel grid."], offText = L["Texel snapping off."],
})

-- /vg nineslice [on|off]: shadows and glows as one nine-slice texture each, after a reload (#236).
local nineSliceCommand = switchCommand({
  usage = L["Usage: /vg nineslice [on|off]"],
  read = function() return T.Settings().sliceRings end,
  write = function(on) T.Settings().sliceRings = on end,
  onText = L["Nine-slice shadows on after a /reload."], offText = L["Nine-slice shadows off after a /reload."],
})

-- /vg cdmglow [on|off|<percent>]: the Cooldown Manager refresh-window glow (#252), at once.
local function cdmGlowCommand(rest)
  local CG = ns.GetModule("CooldownGlow")
  if not ns.ModuleLive("CooldownGlow") then return chat(L["Cooldown Manager glow is off: turn the module on in the options first."]) end
  local percent = ns.TypedNumber(rest)
  if percent then CG.SetPercent(percent) end
  local on = percent ~= nil or toggleWord(rest, CG.settings.glow)
  if on == nil then return chat(ns.Literal(L["Usage: /vg cdmglow [on|off|<percent>]"])) end
  CG.SetGlow(on)
  chat(CG.settings.glow and ns.Format(L["Cooldown Manager glow on: under {percent} percent left."], { percent = CG.settings.percent }) or L["Cooldown Manager glow off."])
end

-- /vg cdmkeys [on|off]: key text on the Cooldown Manager's icons, at once.
local cdmKeysSwitch = switchCommand({
  usage = L["Usage: /vg cdmkeys [on|off]"],
  read = function() return ns.GetModule("CooldownKeys").settings.keys end,
  write = function(on) ns.GetModule("CooldownKeys").SetKeys(on) end,
  onText = L["Cooldown Manager keys on."], offText = L["Cooldown Manager keys off."],
})

-- /vg cdmkeys: the module must be on first (its settings exist only then).
local function cdmKeysCommand(rest)
  if not ns.ModuleLive("CooldownKeys") then return chat(L["The Cooldown Manager keys module is off. Turn it on under /vg > Modules."]) end
  return cdmKeysSwitch(rest)
end

-- /vg cooldowns [setup]: the Cooldowns options page, or its setup wizard.
local function cooldownsCommand(rest)
  if rest:lower() == "setup" then return ns.Options.CooldownWizard.Open() end
  ns.Options.Show("cooldowns")
end

-- /vg gradient [on|off]: floating windows' fills a shade lighter toward the top, at once (#259).
local gradientCommand = switchCommand({
  usage = L["Usage: /vg gradient [on|off]"],
  read = function() return T.Settings().panelGradient end,
  write = function(on) T.Settings().panelGradient = on end,
  after = function() T.Refresh() end,
  onText = L["Panel gradient on: windows run a shade lighter toward the top."], offText = L["Panel gradient off."],
})

-- /vg ornaments [on|off]: window ornaments, repainted at once (#238).
local ornamentsCommand = switchCommand({
  usage = L["Usage: /vg ornaments [on|off]"],
  read = function() return T.Settings().ornaments end,
  write = function(on) T.Settings().ornaments = on end,
  after = function() T.Refresh() end,
  onText = L["Window ornaments on."], offText = L["Window ornaments off."],
})

-- /vg icons [on|off]: line and menu icons baked at their on-screen size (#232), after a /reload.
local iconsCommand = switchCommand({
  usage = L["Usage: /vg icons [on|off]"],
  read = function() return T.Settings().sizedIcons end,
  write = function(on) T.Settings().sizedIcons = on end,
  onText = L["Sized icons on after a /reload."], offText = L["Sized icons off after a /reload."],
})

-- Why a variant change needs a reload: Safer colours turned on or off (assistChanged), the minimap waiting for its
-- shape (mapWaits), both in one line, or nil for neither.
local function variantReloadReason(assistChanged, mapWaits)
  if assistChanged and mapWaits then
    return L["Safer colours and the minimap's shape changed with this look; the debuff type colours on aura icons and the minimap follow after a reload."]
  end
  if assistChanged then return L["Safer colours changed with this look; the debuff type colours on aura icons follow after a reload."] end
  return mapWaits and L["The minimap takes this look's shape after a reload."] or nil
end

-- /vg variant [name]: a theme variant (#237), repainted at once; a reload is offered for what follows only after one
-- (Safer colours, the minimap's shape, or both in one offer).
local function variantCommand(rest)
  if rest == "" then rest = T.Settings().variant end
  rest = rest:lower()
  if rest ~= "default" and not T.VARIANTS[rest] then return chat(ns.Literal(L["Usage: /vg variant default|contrast|vellum|classic|midnight|obsidian|moss|ember"])) end
  local assistBefore = T.ColorAssist()
  T.Settings().variant = rest
  T.Refresh()
  chat(ns.Format(L["Theme variant: {variant}."], { variant = T.VARIANTS[rest] and T.VARIANTS[rest].label or L["Slate and brass"] }))
  local reason = variantReloadReason(T.ColorAssist() ~= assistBefore, ns.Options.MapShapeWaits())
  if reason then ns.OfferReload(reason) end
end

-- /vg corners [square|rounded]: panel corners on every theme, repainted at once (no argument shows the current one).
local function cornersCommand(rest)
  if rest == "" then rest = T.Settings().corners end
  rest = rest:lower()
  if rest ~= "square" and rest ~= "rounded" then return chat(ns.Literal(L["Usage: /vg corners square|rounded"])) end
  T.Settings().corners = rest
  T.Refresh()
  chat(ns.Format(L["Corners: {corners}."], { corners = rest }))
end

-- /vg slug [on|off]: the SLUG font flag on world text, repainted at once (#239).
local slugCommand = switchCommand({
  usage = L["Usage: /vg slug [on|off]"],
  read = function() return T.Settings().slugText end,
  write = function(on) T.Settings().slugText = on end,
  after = function() T.RefreshText() end,
  onText = L["SLUG text on for world text."], offText = L["SLUG text off."],
})

-- /vg framebuffer [on|off]: windows go through a frame buffer while they fade (#239).
local frameBufferCommand = switchCommand({
  usage = L["Usage: /vg framebuffer [on|off]"],
  read = function() return T.Settings().frameBuffer end,
  write = function(on) T.Settings().frameBuffer = on end,
  onText = L["Frame buffers on while windows open and close."], offText = L["Frame buffers off."],
})

-- /vg theme reset
local function themeCommand(rest)
  if rest:lower() ~= "reset" then
    return chat(L["Usage: /vg theme reset"])
  end
  chat(ns.Options.ResetTheme() and L["Theme back to defaults (reload to apply)."] or L["Theme back to defaults."])
end

-- /vg modules
local function modulesCommand()
  local names = ns.ModuleNames()
  chat(#names == 0 and L["No modules yet."] or ns.Literal(L["Modules (enable|disable <module>; some need a /reload):"]))
  for _, name in ipairs(names) do
    chat(string.format("  %s  %s", name, onOff(ns.ModuleEnabled(name))))
  end
end

-- The registered name that matches text, ignoring case, from a list of names (nil when none does).
local function matchName(names, text)
  for _, name in ipairs(names) do
    if name:lower() == text:lower() then return name end
  end
end

-- The line after a module switched on: it runs now (a live module that started), starts once a module it needs
-- is on, or waits for the reload (a reload-only module, or a live one whose reload-only parent is built then).
local function enabledLine(name)
  local def = ns.GetModule(name)
  if def and def.live and ns.ModuleLive(name) then return L["{module} enabled."] end
  if def and def.live and ns.ModuleMissingParent(name) then return L["{module} enabled. It starts once {parent} is on."] end
  return L["{module} enabled. /reload to apply."]
end

-- The line after a module's switch moved: a live module has gone on or off (or will when the fight ends); any
-- other waits for the reload.
local function switchedLine(name, on)
  local def = ns.GetModule(name)
  if ns.ModuleAwaitsFight(name) then
    return on and L["{module} enabled after the fight."] or L["{module} disabled after the fight."]
  end
  if on then return enabledLine(name) end
  return def and def.live and L["{module} disabled."] or L["{module} disabled. /reload to apply."]
end

-- /vg enable|disable <module>: the module's name may be typed in any case; with no name, the usage line.
local function setModule(on)
  return function(rest)
    if rest == "" then return chat(ns.Format(L["Usage: /vg {command} <module>. /vg modules lists them."], { command = on and "enable" or "disable" })) end
    local name = matchName(ns.ModuleNames(), rest)
    if not name then
      return chat(ns.Format(L["No module called {name}. /vg modules lists them."], { name = rest }))
    end
    ns.SetModuleEnabled(name, on)
    chat(ns.Format(switchedLine(name, on), { module = name, parent = ns.ModuleMissingParent(name) }))
  end
end

-- One line per registered skin.
local function listSkins()
  local list = ns.SkinList()
  chat(#list == 0 and L["No addon has registered a skin."] or L["Skinned addons:"])
  for _, s in ipairs(list) do
    chat(string.format("  %s  %s%s", s.name, onOff(s.enabled), s.error and ("  " .. ns.Format(L["error: {error}"], { error = s.error })) or ""))
  end
end

-- The names of the registered skins.
local function skinNames()
  local names = {}
  for i, s in ipairs(ns.SkinList()) do names[i] = s.name end
  return names
end

-- /vg skins [<addon> on|off]: only a registered skin, and only on or off, changes anything.
local function skinsCommand(rest)
  local typed, state = rest:match("^(.-)%s+(%S+)$")
  if not typed then
    return listSkins()
  end
  local name, on = matchName(skinNames(), typed), state:lower()
  if not name then return chat(ns.Format(L["No skin called {name}. /vg skins lists them."], { name = typed })) end
  if on ~= "on" and on ~= "off" then return chat(ns.Literal(ns.Format(L["Usage: /vg skins {addon} on|off"], { addon = name }))) end
  ns.Settings("skins")[name] = on == "on"
  chat(ns.Format(on == "on" and L["Skin for {addon} on. /reload to apply."] or L["Skin for {addon} off. /reload to apply."], { addon = name }))
end

-- Switches to a profile: at once when nothing waits for a reload (ns.PickProfile), else staged, with the reload that
-- applies it offered (naming what differs, when that alone waits; ns.OfferProfileReload takes it back with the
-- switch). No offer when the spec's own profile loads instead (ns.WarnSpecWins has said so).
local function switchTo(name)
  if ns.PickProfile(name) then return chat(ns.Format(L["This character now uses profile {profile}."], { profile = name })) end
  if name == ns.ProfileName() then return chat(ns.Format(L["This character already uses profile {profile}."], { profile = name })) end
  local why, wait = ns.Format(L["This character will use profile {profile} after the reload."], { profile = name }), ns.SwitchWaitText(name)
  ns.OfferProfileReload(name, wait and why .. " " .. wait or why)
end

-- The existing profile a typed name means: its exact name, else the first (in name order) that differs
-- only by case; nil when none does.
local function findProfile(name)
  if VanguardDB.profiles[name] then return name end
  for _, existing in ipairs(ns.ProfileNames()) do
    if ns.Lower(existing) == ns.Lower(name) then return existing end
  end
end

-- /vg profile <name>: switch to the profile (matched in any case), at once or after the reload (switchTo); a name that matches nothing
-- asks before making an empty profile (a typo would otherwise load all defaults).
local function useProfile(name)
  if not ns.ValidProfileName(name) then
    return chat(L["Profile names are 1-32 letters, digits, spaces, - or _."])
  end
  local found = findProfile(name)
  if found then return switchTo(found) end
  ns.Ask(ns.Format(L["Create a new profile named {profile}?"], { profile = name }), L["Create"], function() switchTo(name) end)
end

-- Asks, with the Profiles page's own warning, before a typed copy or delete runs.
local function confirmProfile(text, yes, run)
  ns.Ask(text, yes, run, nil, "danger")
end

-- /vg profile copy <from>: after asking, replaces the settings of the profile used after the reload.
local function copyProfile(name)
  name = findProfile(name) or name
  local into = ns.LoadingProfileName()
  if not VanguardDB.profiles[name] or name == into then return chat(ns.Format(L["No other profile called {profile}."], { profile = name })) end
  local warning = L["Replaces every setting in profile {into} with profile {from}'s. It can't be undone."]
  confirmProfile(ns.Format(warning, { into = into, from = name }), L["Copy here"], function()
    local copied = ns.CopyProfile(name, into)
    if not copied then return chat(ns.Format(L["No other profile called {profile}."], { profile = name })) end
    ns.Options.ProfileCopied(copied)
    ns.OfferReload(ns.Format(L["Copied {from} into {profile}."], { from = name, profile = copied }))
  end)
end

-- /vg profile delete <name>: after asking, deletes a profile that is neither in use, staged nor loaded next.
local function deleteProfile(name)
  name = findProfile(name) or name
  local refused = L["Can't delete that one (missing, or in use)."]
  local inUse = name == ns.ProfileName() or name == ns.SelectedProfileName() or name == ns.LoadingProfileName()
  if not VanguardDB.profiles[name] or inUse then return chat(refused) end
  local warning = L["Deletes profile {profile} for every character on this account. It can't be undone."]
  confirmProfile(ns.Format(warning, { profile = name }), L["Delete"], function()
    chat(ns.DeleteProfile(name) and ns.Format(L["Deleted profile {profile}."], { profile = name }) or refused)
  end)
end

-- profile subcommands: new, copy, delete, reset.
local PROFILE_ACTIONS = {
  -- /vg profile new <name>
  new = function(name) chat(ns.NewProfile(name) and ns.Format(L["Created profile {profile}."], { profile = name }) or L["That name is taken or not allowed."]) end,
  copy = copyProfile,
  delete = deleteProfile,
  -- /vg profile reset: asks and backs up first, as the Profiles page's Reset profile does
  reset = function() ns.Options.AskResetProfile() end,
}

-- /vg profile [new|copy|delete <name> | reset | <name>]
local function profileCommand(rest)
  if rest == "" then
    local later = ns.ProfileAfterReload()
    local text = later and L["Profile: {profile}; {next} after a reload   (all: {all})"] or L["Profile: {profile}   (all: {all})"]
    return chat(ns.Format(text, { profile = ns.ProfileName(), next = later, all = table.concat(ns.ProfileNames(), ", ") }))
  end
  -- A profile's exact name wins over a verb, so /vg profile Copy Raid switches to "Copy Raid".
  if VanguardDB.profiles[rest] then return switchTo(rest) end
  local action, name = rest:match("^(%S+)%s*(.-)$")
  local handler = PROFILE_ACTIONS[action:lower()]
  if handler then return handler(name) end
  useProfile(rest)
end

-- The words of a command's rest, in order.
local function words(rest)
  local list = {}
  for word in rest:gmatch("%S+") do list[#list + 1] = word end
  return list
end

-- /vg export [part ...|pick]: the whole profile, the parts named (layout, situations,
-- global, a module), or pick: the panel with a switch for each part.
local function exportCommand(rest)
  if rest:lower() == "pick" then return ns.ExportDialog() end
  local text, err = ns.ExportProfile(rest ~= "" and words(rest) or nil)
  if not text then return chat(ns.Format(L["Nothing to export: {reason}."], { reason = err })) end
  ns.ShowText(ns.ExportTitle(rest ~= "" and rest or nil), text)
  ns.Witness("4.3")
end

-- The import box's progress while a large string is read: "Importing… 40%" in its title.
local function importProgress(percent)
  ns.TextProgress(ns.Format(L["Importing… {percent}%"], { percent = percent }))
end

-- The reload an import needs: one that staged a profile is offered as that stage's (taken back with the switch);
-- a partial import's is owed whatever is staged.
local function offerImportReload(done, detail)
  if detail.profile then return ns.OfferProfileReload(detail.profile, done) end
  ns.OfferReload(done)
end

-- Why the pasted string can't be read: the box stays, to try again.
local function readFailed(why)
  ns.TextProgress(nil)
  chat(ns.Format(L["Import failed: {reason}."], { reason = why }))
  ns.Witness("4.2")
end

-- The end of /vg import: why it failed (the box stays, to try again), or the notes (fonts and
-- textures this client lacks, the backup), the UI scale question for a whole profile that
-- carries one, then the reload (when nothing needs one, what happened is said in chat at once).
local function imported(done, detail)
  if not done then return readFailed(detail) end
  ns.HideText()
  printLines(detail.notes)
  if not detail.reload then chat(done) end
  ns.OfferDisplay(detail.display, function() if detail.reload then offerImportReload(done, detail) end end)
end

-- Cancel, closing the box or text to copy opening in it stops a string that takes more than a frame
-- (ns.OnTextDismissed), so nothing is read or imported that the player walked away from; a job of false (another
-- import still running) is refused in chat.
local function watchJob(job)
  if not job then return chat(L["Import failed: an import is still running."]) end
  ns.OnTextDismissed(function() ns.CancelImport(job) end)
end

-- Imports the pasted string whole, as an import always did (Safe try's Import all).
local function importWhole(text)
  watchJob(ns.StartImport(text, importProgress, imported))
end

-- Sends a feature's string to that feature (Core/PasteAnything.lua); anything else is read and opens Safe try on it
-- (Core/SafeTryPanel.lua): nothing changes until Try or Import all.
local function startImport(text)
  if ns.PasteAnything.Route(text) then return end
  -- Safe try's Import all: the whole string, as before.
  local opts = { progress = importProgress, failed = readFailed, importAll = function() importWhole(text) end }
  watchJob(ns.SafeTry.Open(text, L["a pasted string"], opts))
end

-- /vg import: a box to paste into. A large string is read a frame's work at a time, with
-- its progress in the box's title (Core/ProfileStrings.lua's ns.StartImport). One still running is
-- refused here, before the box is asked for again (which would end it).
local function importCommand()
  if ns.ImportRunning() then return chat(L["Import failed: an import is still running."]) end
  ns.AskText(L["Paste a Vanguard string, setting lines or a plan, then Import"], startImport)
end

ns.ImportDialog = importCommand
ns.ImportDone = imported

-- /vg preset [name]: the presets on offer (Core/Integration.lua), or ask to apply one.
local function presetCommand(rest)
  local preset = ns.FindPreset(rest)
  if preset then return ns.AskPreset(preset) end
  chat(rest == "" and L["Presets (/vg preset <name> applies one):"] or ns.Format(L["No preset called {name}. Presets:"], { name = rest }))
  for _, p in ipairs(Vanguard.GetPresets()) do chat("  " .. p.name .. (p.info ~= "" and ("  -  " .. p.info) or "")) end
end

-- One /vg binds line: the key, what it does, and (in the warning colour) why it does nothing when the game won't run it.
local function bindLine(CC, b)
  local why = CC.WontRun(b)
  local note = why and ("  " .. T.Paint(ns.Format(L["(does nothing: {why})"], { why = why }), "warn")) or ""
  return "  " .. CC.KeyText(b.key) .. "  ->  " .. CC.ActionText(b) .. note
end

-- The /vg binds heading: the talent group's name where the lists are kept per group, else "this spec".
local function bindsHeading(CC)
  return CC.ListSentence({
    spec = L["Click casting (this spec):"],
    talents = L["Click casting ({talents}):"],
  }, CC.CurrentKey())
end

-- The /vg binds line for a list with nothing in it, named the same way.
local function noBindsLine(CC)
  return CC.ListSentence({
    spec = L["No click-casting bindings for this spec. /vg > Click casting to add some."],
    talents = L["No click-casting bindings for {talents}. /vg > Click casting to add some."],
  }, CC.CurrentKey())
end

-- /vg binds: this spec's (on WoW Forever, this talent group's) click-casting bindings, one per line.
local function bindsCommand()
  local CC = ns.GetModule("ClickCast")
  local list = CC.Bindings()
  if CC.UsesGame() then chat(L["The game's click bindings are in use; Vanguard's below rest until you switch back."]) end
  chat(#list == 0 and noBindsLine(CC) or bindsHeading(CC))
  for _, b in ipairs(list) do chat(bindLine(CC, b)) end
end

-- /vg spec [profile|off]
local function specCommand(rest)
  if not ns.HasSpecs() then return chat(L["This client has no specializations, so profiles don't switch by spec."]) end
  local spec = ns.SpecKey()
  if not spec then return chat(L["No specialization on this character yet."]) end
  if rest == "" then return chat(ns.SpecUsesLine(spec, ns.SpecProfile(spec) or L["the character's profile (no spec profile set)"])) end
  local off = rest:lower() == "off" and (rest == "off" or not VanguardDB.profiles[rest])
  local name = not off and findProfile(rest)
  if not off and not name then return chat(ns.Format(L["No profile called {profile}. /vg profile new {profile} first."], { profile = rest })) end
  ns.SetSpecProfile(name or nil, spec)
  chat(off and L["This spec no longer switches profiles."] or ns.SpecNowLine(spec, name))
  if name then ns.OfferSpecReload(name) end
end

-- The addon version from the TOC (Core/WhatsNew.lua reads it).
local function version()
  return ns.AddonVersion()
end

-- The first WoW Forever beta build that loads addon settings and runs secure
-- frames (raid frames, click casting, bar paging); older ones break both.
local FIXED_BUILD = 70009

-- "  ·  build 1.60.1 (70009)", with a warning on an older WoW Forever build; "" when the client can't say.
local function buildText()
  if type(GetBuildInfo) ~= "function" then return "" end
  local release, build = GetBuildInfo()
  local text = string.format("  ·  build %s (%s)", tostring(release), tostring(build))
  local old = ns.IsForever() and (tonumber(build) or FIXED_BUILD) < FIXED_BUILD
  return old and (text .. "  ·  update the game: this build loses settings at every launch") or text
end

-- The secure snippet part of the client line: what the probe found, or nothing before it ran.
local function snippetText()
  local has = ns.Client and ns.Client.has or {}
  if has.secureSnippets == false then return "  ·  secure snippets: no (hover keys off)" end
  return has.secureSnippets and "  ·  secure snippets: yes" or ""
end

-- The client line: which game and build, which aura backend, and whether aura values are hidden right now.
local function clientLine()
  local client = ns.IsForever() and "WoW Forever" or "Retail"
  local hidden = ns.AurasSecret() and "hidden right now" or "readable"
  return string.format("Client %s%s  ·  auras on the %s  ·  aura values %s", client, buildText(), ns.Auras.BackendName(), hidden) .. snippetText()
end

-- The text line: UI scale, Text size, and how tall chat text draws on this screen.
local function textLine()
  local CH, frame = ns.GetModule("Chat"), _G.ChatFrame1
  local size = (CH.settings and frame) and CH.TextSize(frame) or T.ScaledSize(T.ROLES.chat.size)
  local percent = math.floor((T.Settings().textScale or 1) * 100 + 0.5)
  return string.format("UI scale %.2f  ·  text %d%%  ·  chat %d (about %d px on this screen)",
    UIParent:GetScale(), percent, size, math.floor(size * T.PixelsPerUnit() + 0.5))
end

-- How many modules are on.
local function modulesOn()
  local enabled = 0
  for _, name in ipairs(ns.ModuleNames()) do
    enabled = enabled + (ns.ModuleEnabled(name) and 1 or 0)
  end
  return enabled
end

-- The restrictions line: the add-on restrictions the client has on right now, or "none".
local function restrictionLine()
  local active = ns.ActiveRestrictions()
  return "Game restrictions: " .. (#active > 0 and table.concat(active, ", ") or "none")
end

-- The game windows by state (Modules/Windows.lua, GW.Coverage), read once for a status line or list.
local function windowCoverage()
  return ns.GetModule("Windows").Coverage()
end

-- The windows left as the game draws them, each with what the client lacks: "ChannelFrame (no MemberList)".
local function missingWindows(names)
  local out, skipped = {}, ns.GetModule("Windows").SKIPPED
  for i, name in ipairs(names) do out[i] = string.format("%s (no %s)", name, skipped[name]) end
  return table.concat(out, ", ")
end

-- The game windows line of /vg status and the report: how many are in each state, and which ones a game patch left
-- without their skin.
local function windowsLine()
  local c = windowCoverage()
  local line = string.format("Game windows: %d dressed  ·  %d left as the game's  ·  %d replaced  ·  %d switched off  ·  %d not made yet",
    #c.dressed, #c.missing, #c.replaced, #c.off, #c.unseen)
  return #c.missing > 0 and (line .. "  ·  " .. missingWindows(c.missing)) or line
end

-- /vg status windows: every registered game window by state, one line a state.
local function statusWindows()
  local c = windowCoverage()
  chat(windowsLine())
  for _, state in ipairs(ns.GetModule("Windows").STATES) do
    if #c[state] > 0 then chat(state .. ": " .. table.concat(c[state], ", ")) end
  end
end

-- /vg status's client lines: the client and what it has.
local function clientLines()
  chat(clientLine())
  chat(ns.Client.Line())
end

-- /vg status [windows]
local function statusCommand(rest)
  if rest:lower() == "windows" then return statusWindows() end
  chat(string.format("Vanguard %s  ·  profile %s  ·  %d/%d modules on", version(), ns.ProfileName(), modulesOn(), #ns.ModuleNames()))
  chat(string.format("%d skinned addon(s)  ·  %d painted frame(s)  ·  %d change(s) waiting on combat", #ns.SkinList(), T.PaintedCount(), ns.QueuedCount()))
  clientLines()
  chat(restrictionLine())
  chat(textLine())
  chat(string.format("Game fonts: %d of %d standard font objects in the theme font", T.StandardFontCount()))
  chat(windowsLine())
  ns.Witness("1.3")
end

-- "16001": the client's interface version, or "?" when it can't say.
local function interfaceText()
  local iface = type(GetBuildInfo) == "function" and select(4, GetBuildInfo())
  return tostring(iface or "?")
end

-- How many times the caught errors happened, in all.
local function occurrences()
  local n = 0
  for _, e in ipairs(ns.errors) do n = n + e.count end
  return n
end

-- Text without the game's color codes (|cAARRGGBB and |r), which a pasted report can't use.
local function plain(text)
  return (tostring(text):gsub("|c%x%x%x%x%x%x%x%x", ""):gsub("|r", ""))
end

-- One caught error: its text and count, then each line of its stack, indented.
local function errorBlock(e)
  local out = { string.format("%s  (x%d)", e.text, e.count) }
  for line in tostring(e.stack):gmatch("[^\n]+") do out[#out + 1] = "    " .. line end
  return table.concat(out, "\n")
end

-- The paused sites (the error budget, Core/Events.lua) as lines: a heading, then each site and its failures.
local function pausedLines()
  if #ns.paused == 0 then return {} end
  local out = { string.format("Paused after %d failures (the Feedback page's Resume, /vg errors resume or /reload runs them again):", ns.ERROR_BUDGET) }
  for _, p in ipairs(ns.paused) do out[#out + 1] = "    " .. tostring(p.where) end
  return out
end

-- The calls the game blocked from Vanguard (Core/Events.lua) as lines: a heading, then each call and how often.
local function blockedLines()
  if #ns.blocked == 0 then return {} end
  local out = { "Calls the game blocked from Vanguard:" }
  for _, e in ipairs(ns.blocked) do out[#out + 1] = string.format("    %s  (x%d)", e.text, e.count) end
  return out
end

-- The /vg errors text: the version line, the client line, the paused sites and blocked calls, each caught error
-- with its stack, then what was left off because the client differs from what it was written against (ns.notes).
local function errorsText()
  local lines = { string.format("Vanguard %s  ·  interface %s  ·  %d error(s) caught this session (%d in all), newest last:", version(), interfaceText(), #ns.errors, occurrences()), clientLine() }
  for _, line in ipairs(pausedLines()) do lines[#lines + 1] = line end
  for _, line in ipairs(blockedLines()) do lines[#lines + 1] = line end
  for _, e in ipairs(ns.errors) do lines[#lines + 1] = errorBlock(e) end
  if #ns.notes > 0 then lines[#lines + 1] = "Left off this session:" end
  for _, note in ipairs(ns.notes) do lines[#lines + 1] = "  " .. note end
  return plain(table.concat(lines, "\n"))
end

-- /vg errors resume: runs the paused sites again.
local function resumeCommand()
  ns.ResumePaused()
  chat(L["Paused parts run again."])
end

-- /vg errors with nothing caught: chat says so and, when the bug log keeps entries from earlier sessions (this
-- session's list starts empty after every /reload and login), opens the log so what the player saw is still there.
local function nothingCaught()
  chat(L["No errors caught this session."])
  ns.Witness("1.4", true)
  local store = ns.BugLog.Store()
  local kept = store and #store.entries or 0
  if kept == 0 then return end
  chat(ns.Format(L["The bug log keeps {count} from earlier sessions, opened in the copy window."], { count = kept }))
  ns.BugLog.Show()
  ns.Witness("33.1159")
end

-- /vg errors [clear|resume]: the errors Vanguard caught this session, newest last, in the copy window with the
-- version, client and aura backend a bug report needs; clear empties the list, resume runs paused parts again.
local function errorsCommand(rest)
  local word = rest:lower()
  if word == "clear" then ns.ClearErrors() return chat(L["Cleared."]) end
  if word == "resume" then return resumeCommand() end
  if #ns.errors + #ns.paused + #ns.blocked + #ns.notes == 0 then return nothingCaught() end
  chat(ns.Format(L["{count} error(s), opened in the copy window."], { count = #ns.errors }))
  ns.ShowErrors(L["Vanguard errors: Ctrl+C to copy"], errorsText())
end

-- /vg report ----------------------------------------------------------------------------

-- The most a report holds, in characters, so it fits the feedback form's report box.
local REPORT_MAX = 8000
-- The most stack lines a report keeps for one error.
local REPORT_STACK = 8

-- The modules turned off, by name ("none" when every one is on).
local function modulesOff()
  local off = {}
  for _, name in ipairs(ns.ModuleNames()) do
    if not ns.ModuleEnabled(name) then off[#off + 1] = name end
  end
  return #off > 0 and table.concat(off, ", ") or "none"
end

-- The skinned addons, each marked "(off)" or "(failed)" where it is ("none" when there are none).
local function skinsText()
  local out = {}
  for _, skin in ipairs(ns.SkinList()) do
    out[#out + 1] = skin.name .. (not skin.enabled and " (off)" or skin.error and " (failed)" or "")
  end
  return #out > 0 and table.concat(out, ", ") or "none"
end

-- "Screen 1920x1080", or "Screen size unknown" when the client can't say.
local function screenLine()
  local d = ns.DisplayBlock()
  return d.width > 0 and string.format("Screen %dx%d", d.width, d.height) or "Screen size unknown"
end

-- The report's lines before the errors: the same facts /vg status and /vg errors print. The bug log keeps
-- them with each entry too (ns.ReportHead, Core/BugLog.lua).
local function reportHead()
  return { "### Vanguard report v1 ###",
    string.format("Vanguard %s  ·  interface %s  ·  profile %s  ·  %d/%d modules on", version(), interfaceText(), ns.ProfileName(), modulesOn(), #ns.ModuleNames()),
    clientLine(), ns.Client.Line(), restrictionLine(), textLine(), screenLine(), "Modules off: " .. modulesOff(), "Skins: " .. skinsText(),
    "Left off: " .. (#ns.notes > 0 and table.concat(ns.notes, "; ") or "none"),
    string.format("Errors: %d (%d in all)", #ns.errors, occurrences()) }
end

ns.ReportHead = reportHead

-- One caught error for the report: "[i] text  (xN)", then up to `depth` of its stack lines, indented.
local function errorLines(i, e, depth)
  local out = { string.format("[%d] %s  (x%d)", i, e.text, e.count) }
  for line in tostring(e.stack or ""):gmatch("[^\n]+") do
    if #out <= depth then out[#out + 1] = "    " .. line end
  end
  return out
end

-- The report with the paused sites and blocked calls (as /vg errors lists them), then the caught errors from `first` on
-- (newest last), each with `depth` stack lines.
local function reportText(first, depth)
  local lines = reportHead()
  for _, line in ipairs(pausedLines()) do lines[#lines + 1] = line end
  for _, line in ipairs(blockedLines()) do lines[#lines + 1] = line end
  for i = first, #ns.errors do
    for _, line in ipairs(errorLines(i, ns.errors[i], depth)) do lines[#lines + 1] = line end
  end
  lines[#lines + 1] = "### end ###"
  return plain(table.concat(lines, "\n"))
end

-- The whole /vg report text, at most REPORT_MAX characters: the stacks shrink to their top line
-- first, then the oldest errors go. The top line stays because the feedback form tells bugs that
-- share a message apart by it, so a shortened report still finds the issue a full one filed.
function ns.ReportText()
  local text = reportText(1, REPORT_STACK)
  for first = 1, #ns.errors do
    if #text <= REPORT_MAX then return text end
    text = reportText(first, 1)
  end
  return text
end

-- /vg report: one block, selected for copying, to paste into the feedback form on vanguardui.com.
local function reportCommand()
  ns.ShowText(L["Vanguard report: Ctrl+C, then paste at vanguardui.com/feedback"], ns.ReportText())
end

-- /vg feedback [bug|feature]: the feedback form (Core/Feedback.lua), on that kind when one is given.
local function feedbackCommand(rest)
  ns.Feedback.Open(rest)
end

-- /vg stock: the Errands module's stock list, which exists only while that module is on.
local function stockCommand(rest)
  local ER = ns.GetModule("Errands")
  if not ER.settings then return chat(L["Vanguard's Errands are off (/vg > Modules)."]) end
  ER.StockCommand(rest)
end

-- /vg junk and /vg sell: the Merchant module's sell list and sell-all, which exist only while it is on.
local function merchantCommand(method)
  return function(rest)
    local MC = ns.GetModule("Merchant")
    if not MC.settings then return chat(L["Vanguard's Merchant helpers are off (/vg > Modules)."]) end
    MC[method](rest)
  end
end

-- /vg quests [history [n]]: the quest log, or the latest turn-ins of all your characters (Modules/QuestHistory.lua).
local function questsCommand(rest)
  if rest:lower():match("^history") then return ns.GetModule("QuestHistory").Command(rest) end
  local QL = ns.GetModule("QuestLog")
  if QL.InUse() then QL.Toggle() else chat(L["Vanguard's quest log is off (/vg > Quests)."]) end
end

local COMMANDS = {
  -- /vg help
  help = helpCommand,
  -- /vg preset [name]
  preset = presetCommand,
  -- /vg options (also /vg with nothing after it)
  options = function() ns.Options.Toggle() end,
  config = function() ns.Options.Toggle() end,
  -- /vg setup: the first-run wizard again (after combat, if in it)
  setup = function() ns.Setup.Open() end,
  -- /vg fix: the Common problems tab of the General page
  fix = function() ns.Options.Fixes.Show() end,
  -- /vg whatsnew: the release notes for this version again
  whatsnew = function() ns.WhatsNew.Open() end,
  unlock = unlockCommand,
  move = unlockCommand,
  lock = lockCommand,
  reset = resetCommand,
  frames = framesCommand,
  -- /vg what: point at anything on screen to see what it is (Modules/WhatsThis.lua)
  what = function() ns.GetModule("WhatsThis").Toggle() end,
  -- /vg movein: Vanguard's pieces into your old UI's places (Modules/MoveIn.lua)
  movein = function() ns.GetModule("MoveIn").Start() end,
  -- /vg changes [undo [n]]: the change history (Modules/ChangeHistory.lua)
  changes = function(rest) ns.GetModule("ChangeHistory").Command(rest or "") end,
  -- /vg postcard [ui]: a clean picture with a caption (Modules/Postcard.lua)
  postcard = function(rest) ns.GetModule("Postcard").Command(rest or "") end,
  accent = accentCommand,
  grid = gridCommand,
  snap = snapCommand,
  texelsnap = texelSnapCommand,
  nineslice = nineSliceCommand,
  cdmglow = cdmGlowCommand,
  cdmkeys = cdmKeysCommand,
  gradient = gradientCommand,
  ornaments = ornamentsCommand,
  icons = iconsCommand,
  variant = variantCommand,
  corners = cornersCommand,
  slug = slugCommand,
  framebuffer = frameBufferCommand,
  theme = themeCommand,
  modules = modulesCommand,
  enable = setModule(true),
  disable = setModule(false),
  skins = skinsCommand,
  profile = profileCommand,
  export = exportCommand,
  import = importCommand,
  spec = specCommand,
  binds = bindsCommand,
  preview = function(rest) ns.RaidPreview.Command(rest) end,
  keybind = function() ns.GetModule("ActionBars").ToggleKeybindMode() end,
  copy = function() ns.GetModule("ChatExtras").ShowCopy() end,
  quests = questsCommand,
  plates = function(rest) ns.GetModule("Nameplates").Command(rest) end,
  stock = stockCommand,
  bag = function(rest) ns.GetModule("Bags").Command(rest) end,
  junk = merchantCommand("JunkCommand"),
  sell = merchantCommand("SellCommand"),
  craft = function(rest) ns.GetModule("CraftQueue").Command(rest) end,
  mail = function(rest) ns.GetModule("MailTools").Command(rest) end,
  rolls = function(rest) ns.GetModule("Rolls").Command(rest) end,
  loot = function(rest) ns.GetModule("OfficerLoot").Command(rest) end,
  fights = function() ns.GetModule("FightHistory").Command() end,
  recap = function(rest) ns.GetModule("FightHistory").RecapCommand(rest) end,
  meter = function(rest) ns.GetModule("Meter").Command(rest) end,
  vendors = function(rest) ns.GetModule("VendorMemory").Command(rest) end,
  -- Where to get it's ladder for an item.
  where = function(rest) ns.WhereToGet.Command(rest) end,
  -- Item rules' window for an item.
  rules = function(rest) ns.ItemRules.Command(rest) end,
  -- The wanted list: an item on or off it, or its card.
  want = function(rest) ns.Wanted.Command(rest) end,
  -- What Vanguard remembers, on the General page.
  remembers = function() ns.Options.Remembers.Show() end,
  ranks = function(rest) ns.GetModule("SpellRanks").RanksCommand(rest) end,
  trainers = function(rest) ns.GetModule("SpellRanks").TrainersCommand(rest) end,
  -- Town run's card, whatever the count.
  town = function() ns.GetModule("TownRun").Command() end,
  notices = function() ns.Notices.Report() end,
  inventory = function(rest) ns.GetModule("Inventory").Command(rest) end,
  gear = function() ns.GetModule("CharacterExtras").Command() end,
  alts = function(rest) ns.GetModule("Inventory").AltsCommand(rest) end,
  weights = function(rest) ns.GetModule("Upgrades").Command(rest) end,
  prep = function(rest) ns.GetModule("InstancePrep").Command(rest) end,
  talents = function(rest) ns.GetModule("TalentPlanner").Command(rest) end,
  watch = function(rest) ns.GetModule("ChatWatch").Command(rest) end,
  filter = function(rest) ns.GetModule("ChatFilter").Command(rest) end,
  history = function(rest) ns.GetModule("ChatHistory").Command(rest) end,
  gaps = function(rest) ns.GetModule("CooldownGaps").Command(rest) end,
  cooldowns = cooldownsCommand,
  lfg = function(rest) ns.GetModule("GroupBoard").Command(rest) end,
  questdata = function(rest) ns.QuestGuide.Command(rest) end,
  -- Path's Where next card (the quest log's Where next button opens it too).
  path = function() ns.Path.Show() end,
  -- Paste a plan's card; "clear" throws the plan away.
  plan = function(rest) if rest:lower():match("^%s*clear%s*$") then ns.Plan.Clear() else ns.Plan.Show() end end,
  guide = function(rest) ns.GuideData.Command(rest) end,
  probe = function(rest) ns.Probe.Command(rest) end,
  situation = function(rest) ns.GetModule("Situations").Command(rest) end,
  ah = function(rest) ns.GetModule("AuctionHelper").Command(rest) end,
  way = function(rest) ns.GetModule("Waypoints").Command(rest) end,
  factionart = function() ns.FactionArt.Report() end,
  realm = function() ns.Home.Report() end,
  launch = function(rest) ns.Home.Launch(rest) end,
  frame = frameCommand,
  status = statusCommand,
  errors = errorsCommand,
  report = reportCommand,
  feedback = feedbackCommand,
  perf = function(rest) ns.Perf.Command(rest) end,
  mem = function() ns.Perf.MemCommand() end,
  graphics = function(rest) ns.Graphics.Command(rest) end,
  -- /vg bug [words]: notes a bug in the bug log, or opens the box to type one (Core/BugLog.lua).
  bug = function(rest) ns.BugLog.Command(rest) end,
  -- /vg safe: Safe start's card in a safe session, else a safe start at the next reload (Core/SafeStart.lua).
  safe = function() ns.SafeStart.Command() end,
}

-- /vg entry point: no arguments opens the options window. A command runs under
-- ns.Try, so an error in it is kept for /vg errors like any other caught error.
local function handleSlash(msg)
  local cmd, rest = (msg or ""):match("^%s*(%S*)%s*(.-)%s*$")
  if cmd == "" then
    return ns.Try("slash options", ns.Options.Toggle)
  end
  local word = cmd:lower()
  ns.BugLog.Trail("/vg " .. msg)
  local handler = wordHere(word) and COMMANDS[word] or function() chat(L["Unknown command. /vg help"]) end
  ns.Try("slash " .. word, handler, rest)
  ns.Options.RefreshShown()
end

-- Whether a word is a /vg command on this client (a chat line's "/vg town" becomes a link only then, Core/Links.lua).
---@param word string
---@return boolean
function ns.IsSlashWord(word)
  return COMMANDS[word] ~= nil and wordHere(word)
end

SLASH_VANGUARD1 = "/vg"
SLASH_VANGUARD2 = "/vanguard"
SlashCmdList["VANGUARD"] = handleSlash
