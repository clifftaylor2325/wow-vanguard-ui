# Patterns

The canonical shape of the things CLAUDE.md's rules ask for, each in ten lines or fewer, taken from the code as it is. Copy these rather than the nearest file; when a file in `Modules/` disagrees with this page, this page is right and the file is the one to fix. The rules themselves are in CLAUDE.md; the reasons are in `docs/research/engineering-review.md`.

## A module

```lua
-- The game's always-on extras, put where they don't clutter the screen: what the player sees, in one paragraph.
local ADDON, ns = ...

local MS = ns.Module("MenuStrip", { defaults = { menu = "always", tracker = true } })

-- Module entry point (Core/Modules.lua): out of combat, since some of these hold secure buttons.
function MS.Enable(settings)
  MS.settings = settings
  ns.OutOfCombat(function() buildStrip() end)
end
```

`ns.Module` registers the name and defaults (the real `MenuStrip` has more of them and builds more in `Enable`); this one declares neither `live` nor `reload`, so it waits for a reload. `Enable(settings)` gets the profile's table with defaults filled in. Functions the module exports hang on `MS`; everything else is `local`. The file is listed in `Vanguard.toc` after any module it calls `ns.GetModule` on at load time.

## A module that goes on and off live

```lua
local GT = ns.Module("GroupThreat", { defaults = { show = false }, live = true })

-- Module entry point (Core/Modules.lua): everything goes through the scope, so switching it off needs no Disable.
function GT.Enable(settings, scope)
  if not settings.show then return end
  GT.panel = GT.panel or build() -- built once a session: a second Enable reuses it
  scope:Mover(GT.panel, "groupthreat", L["Group threat"], GT.SPOT)
  scope:On("UNIT_THREAT_LIST_UPDATE", GT.Dirty)
  scope:Every("group threat", GT.EVERY, GT.Tick)
end
```

`live = true` lets the registry start and stop the module mid-session, always out of combat (a switch made in a fight applies when it ends), and `requires = { "UnitFrames" }` names a module whose frames it needs (listed before it in `Vanguard.toc`). `reload = L["why"]` says why a module waits for a reload instead; a module that declares neither waits too, and its `Enable` gets no scope. Through the scope (`Core/ModuleScope.lua`) register events (`scope:On`, `scope:OnUnit`), tickers (`scope:Every`), frames of its own (`scope:Frame`) and movers (`scope:Mover`), and a frame built later, when a window first wants it, with `scope:Adopt(frame, key, label, default)` (it is the scope's again at every later start, mover included); the registry releases them all on stop: handlers off, tickers stopped, frames hidden with their visibility drivers released, movers out of unlock mode (their saved spots kept). A hook or listener the client can't take back goes through a gate, installed once a session and inert while the module is off (`scope:Point(key, fn)` points it elsewhere, or at nothing with nil; an install that can't hook yet returns false and is tried again at the next call):

```lua
scope:Gate("anchor", TT.Anchor, function(gate) hooksecurefunc("GameTooltip_SetDefaultAnchor", ns.Guard("hook anchor", gate)) end)
scope:Gate("theme", R.Paint, T.OnChanged)
```

Build frames once and keep them on the module table (a named frame made twice leaves an orphan), read `settings` from the argument each time, and never assume `Enable` runs at login. What the scope can't see (a CVar, events taken from a game window) goes in a `Disable`, which runs before the scope closes; `afterOff = L["..."]` is the line printed when the module stops with something left until a reload. A setting that changes the module's shape uses `O.RestartSetting(module, key)` (the module is built again, and its row needs no reload tag). Test it with `lifecycleCases(name, login)` from `scripts/tests/lifecycle-helpers.mjs`: off leaves what a login with it off leaves, late equals login, and three toggles make nothing new.

## A module for one client

```lua
local SW = ns.Module("SwingTimer", { clients = { forever = true }, defaults = { show = "auto" } })

-- WoW Forever only: on another client the module isn't registered and the rest of this file doesn't load.
if not ns.ClientAllows(SW) then return end
```

`clients` is `{ forever = true }` or `{ retail = true }`; without it the module is on both. `ns.ClientAllows(def)` is the one place that decides: on a client it leaves out, `ns.GetModule` gives nil, `ns.ModuleNames` skips it and it is never built. Wrap its options rows in `O.ModuleRows(name, rowsFn)` and add its `/vg` words to `WORD_MODULES` in `Core/Slash.lua`, so neither shows there. A file that other modules call into at load (`Modules/QuestGuide.lua`) skips the early return and loads as if switched off. Data that differs by client is one table read once, never an `if` in a handler:

```lua
-- A per-client table, read once at load (no module has one yet).
DC.DUNGEONS = ns.ClientData({ forever = VANILLA_DUNGEONS, retail = {} })
```

## A guarded callback

```lua
-- Sells the junk again after a moment, up to `tries` times.
C_Timer.After(MC.RETRY_AFTER, ns.Guard("timer sell junk", function() MC.SellJunk(tries - 1) end))

-- The same for a hook on a game function, a click, or a script on a frame.
hooksecurefunc("UIDropDownMenu_AddButton", ns.Guard("hook UIDropDownMenu_AddButton", dressDropdownRow))
button:SetScript("OnClick", ns.Guard("click sell", MC.Sell))
frame:HookScript("OnShow", ns.Guard("show window", GW.Light))
```

In a module that declares `live = true` a hook or a timer goes through its scope (`scope:Gate` for a hook, `scope:Every` for a timer; see A module that goes on and off live); the scan refuses the bare forms there.

A callback the game reads a result from (a chat filter) uses `ns.GuardResult(where, fn, fallback)` instead: it hands back `fn`'s results, or `fallback` (`false` for a chat filter, so the line goes through) when `fn` fails. Callbacks the game calls from its own code (`ChatFrame_AddMessageEventFilter`, `TooltipDataProcessor.AddTooltipPostCall`, `EventRegistry:RegisterCallback`) are guarded the same way as hooks.

`ns.Guard(where, fn)` runs `fn` under `ns.Try`, so a failure is kept for `/vg errors`, printed once, and handed to the game's error handler, and the other callbacks still run. The `where` text is the site name a tester will paste. Event handlers through `ns.On` are guarded already.

## State for a game frame

```lua
-- Per-frame state kept off the game's frames (Core/Events.lua, ns.FrameState).
local vgSkinned = ns.FrameState("vgSkinned")

-- Paints a game tooltip once; later calls are no-ops.
local function skin(tip)
  if vgSkinned[tip] then return end
  vgSkinned[tip] = true
  T.Panel(tip)
end
```

Never `tip.vgSkinned = true`: a field on a frame the game made taints it, and the harness fails the test. The side table has weak keys, so a frame the game drops is forgotten. Replace a game frame's script with `HookScript`, never `SetScript`.

## A read that may be secret

```lua
-- The quest's reward XP as a plain number, or 0 when the client hides it or lacks the call.
function DB.RewardXP(id)
  if type(GetQuestLogRewardXP) ~= "function" then return 0 end
  local xp = ns.PlainNumber(GetQuestLogRewardXP(id))
  return xp and xp > 0 and xp or 0
end
```

`ns.PlainNumber` returns the number or nil, never a secret; compare only after it. `ns.PlainText` and `ns.PlainTable` do the same for a non-empty string and a table (an info table the client may hide whole). `ns.IsTrue(v)` is true only for a plain `true` (a hidden value counts as no), so `ns.IsTrue(C_QuestLog.IsComplete(id))` is safe to test. `ns.PlainMouse(f)` gives a frame's click and motion switches, or nothing when the client holds them secret; read a frame's mouse through it before comparing it or handing it back to `SetMouseClickEnabled`. For any other boolean or a string, `ns.IsSecret` first. A secret may be handed to a widget (`bar:SetValue(v)`), not computed with. Unknown is never "readable": a call that errors counts as hidden.

Truthiness is a test too: `if v then`, `not v`, `a or b` and `a and b or nil` all test `v`, and the client raises an error when addon code tests a secret that way, so none of them is safe on a value that may be secret. Read the call into a local, check `ns.IsSecret` (or `ns.IsTrue`, `flag`) first, and only then test or default it; `type(fn) == "function" and fn(unit)` is fine because the test is on `type(...)`, not on the result. Pass the raw value to a widget. The harness raises on a truth test or `not` on a secret boolean and on `==` against any secret in the addon's code (`scripts/lib/lua-secret-ops.mjs`), but only on the paths a test drives with a secret, so the scan adds what it can: `secret-truth-test` counts a `Unit*`, `C_UnitAuras.*` or `GetAction*` call tested for truth, and `pcall-result-or` counts `ok and value or fallback` right after a pcall (both ratchets in `scripts/code-quality-baseline.json`). Review the rest by eye: grep for `or nil`, `or "` and `and ... or` on the direct result of a `Unit*` call. A secret keeps its type, so `type(v) == "number"` is no guard: read it through `ns.PlainNumber`.

A widget getter can answer with a secret too. A region that was given a secret through a setter (`SetAlpha`, `SetAlphaFromBoolean`, `SetVertexColor`, `SetText`, `SetValue`, `SetStatusBarColor`, `SetScale`) keeps that secret *aspect*, and the matching getter returns secrets from then on (`GetAlpha`, the colour getters, `GetText`, `GetValue` and `GetMinMaxValues`, `GetScale`; `IsShown` and `IsVisible` for the Shown aspect, for the frame and what hangs from it). Its size, points and string width are secret whenever its anchoring is (`IsAnchoringSecret`). Read a game region's anchor through `ns.PlainPoint(region, index or point name)`: it answers nothing while the anchoring is secret and plain-or-nil offsets otherwise, so its relativeTo may be compared. Nothing clears an aspect. So never read a state back from a region you, or the client, may have fed a secret (Cliff's 2026-11 `SetShown(shown and t:IsShown())` error): keep the value you set, or read the getter through `ns.PlainNumber` or `ns.IsTrue`, and never pass a secret to `SetShown`, `SetPoint` or `SetWidth`.

## Work that must wait for combat to end

```lua
-- Rebuilds the bar's buttons now, or as soon as the fight ends; a second call before then replaces the first.
function AB.Rebuild(bar)
  ns.OutOfCombat(function() rebuild(bar) end, "rebuild " .. bar:GetName())
end

-- From a PLAYER_REGEN_DISABLED handler (the lockdown has not started yet, so OutOfCombat would run at once), for example:
ns.On("PLAYER_REGEN_DISABLED", function() ns.AfterCombat(RF.Fit, "raidfit") end)
```

In a module that declares `live = true` the handler is registered through its scope (`scope:On`; see A module that goes on and off live), as the scan refuses a bare `ns.On` there. The key makes repeated calls collapse into one. Anything that calls `Show`, `Hide`, `SetPoint`, `SetSize` or `SetAttribute` on a protected frame goes through this; the harness blocks the call in combat and fails the test.

## A move that can't be undone

```lua
-- Sells the shown rows after a question; a Yes given after the merchant closed sells nothing.
ns.Irreversible({ question = MC.SellQuestion(rows), yes = L["Sell"], still = trading,
  gone = function() ns.Chat(L["Nothing sold: the merchant is closed."]) end,
  act = function() MC.SellRows(stillShown(rows), MC.RETRIES) end })
```

Gold spent, items sold, mail returned, an auction cancelled: one path (`Core/Dialog.lua`). It is refused in a fight, asks a danger question (Enter alone never answers it), and on Yes reads the target again (`still`) before `act` runs. A scenario checks what moved with `world.get("moves")` (scripts/tests/README.md).

## Events and timers

```lua
ns.On("PLAYER_TARGET_CHANGED", UF.UpdateTarget) -- one shared frame; handlers run under ns.Try
local sub = ns.OnUnit({ "UNIT_HEALTH", "UNIT_MAXHEALTH" }, UF.UpdateHealth, "player", "target")
ns.Every("action bar range", 0.2, function() each(updateRange) end) -- one shared OnUpdate; stops when unregistered
ns.Soon("layout", relayout) -- once, on the next frame, however often asked
ns.AfterStill("frame auras settle", 0.3, rebuild) -- once, 0.3 s after the last time it was asked for (a dragged slider)
```

In a module that declares `live = true` these go through its scope (`scope:On`, `scope:OnUnit`, `scope:Every`; see A module that goes on and off live); the scan refuses the bare forms there. No module makes its own event frame or its own `OnUpdate` loop. An event the client lacks is skipped and reported, not raised.

## Text a player reads

```lua
local L = ns.L                                                   -- once per file, beside `local ADDON, ns = ...`
fs:SetText(L["Experience bar"])                                  -- the English is the key; untranslated, it reads as itself
ns.Chat(ns.Format(L["{count} items sold for {money}"], { count = n, money = m })) -- named slots, never "..." .. n .. "..."
```

Every label, tooltip line, chat line and dialog text goes through `L[…]`, one whole sentence per key, so a translator can reorder it. Names the game supplies (spells, items, zones, classes) come from the client already translated and never go through `L`; nor do slash command verbs (a `/vg help` entry is `{ "syntax", L["what it does"] }`), saved-variable keys and the names saved under them (profile and preset names), profile strings, or the diagnostics pasted into a bug report: `/vg probe`, `/vg perf`, `/vg mem`, `/vg status`, `/vg report`, the `/vg errors` text, `/vg frame` and `/vg realm` (which is translated in part; `/vg factionart` is translated throughout). Text with a `|` in it that isn't an escape (command syntax such as `on|off`) is printed through `ns.Literal`, which doubles each pipe; otherwise the chat frame reads `|r`, `|c` or `|t` as an escape and eats it. Translations live in `Locales/<locale>.lua`, written by `node scripts/i18n.mjs import` from a CSV, never by hand.

Leave room for a translation about a third longer than the English. A label on a button is fitted (`T.FitText(fs, button)`: one line, shrinking a little when it runs long); a line in a window either has a width and wraps, with room kept below it for the lines it may take, or sits where nothing is beside it. `scripts/tests/textfit.test.mjs` opens the windows with every string a third longer and fails on text cut short, running out of its frame, or drawn over other text or a control.

## A notice

```lua
-- The card a module shows on its own (a panel it built once, hidden until called): through the notice lane.
local function showCard(rows)
  if not PR.Running() then return false end                     -- a turn that waited can come after the stop
  PR.Paint(rows)
  T.FadeIn(PR.card)
  ns.AutoHide(PR.card, PR.STAY)
  return true                                                    -- false: the lane goes on to the next notice
end
ns.Notices.Post({ key = "prepcard", frame = PR.card, show = showCard, args = { rows },
  title = L["Instance prep"], text = L["Short: 3"], link = "run:prep", asked = false })
```

Anything Vanguard puts on screen to tell the player something (a card, a toast) goes through `ns.Notices.Post` (`Core/Notices.lua`), never a mover and a timer of its own. The lane hangs the panel from its one spot (`ns.Notices.Anchor()`, the "Notices" handle in unlock mode), shows one notice at a time, holds every notice through a fight, and puts each on the session's list (`/vg notices`) with its `title`, `text` and `link`. A notice for the panel already on screen (a toast after a toast) takes its place at once; a waiting one with the same `key` or panel is replaced (so after a fight only the newest toast shows). `ns.Notices.Note(notice)` puts one on the list without showing it. A helper's chat line nobody asked for (a hint, a heads-up) goes through `ns.Notices.Say({ title, text, link })`: on the list, and printed with `ns.Chat` unless the setting is Quiet; a reply to a command or a click stays plain `ns.Chat`. `asked = true` (a click, a command) shows it at once whatever How much Vanguard tells you says. A sound plays only while `ns.Notices.Loud()` is true. `args` is unpacked into `show`; give `n` when one of them is nil. Chat watch's toast takes another module's alert with `CW.Notify(title, text, price, onClick, key, link)`.

## A line that opens

```lua
ns.Chat(L["Errands is off (/vg > Modules)."])                    -- "/vg > Modules" opens the Modules page
ns.Chat(L["Short right now: 3 (/vg prep shows them)."])          -- not linked: more words after /vg read as a sentence
ns.Chat(ns.Links.Text("run:town", L["Show"]))                    -- a link of your own: run:<command> or page:<key>[>row]
```

`ns.Chat` makes the "/vg ..." words of every line a link (`Core/Links.lua`): "/vg > Page[ > Row]" when Page is an options page's title, and "/vg word" when the word is a command on this client and ends the line or stands before ")", ".", "," or ";" (a bare command only: a link never carries an argument). Words another player wrote go through `ns.Links.Inert(text)` first, so none of their "/vg" words become a link. A click waits for the end of a fight. `ns.Links.Register(action, fn)` adds a target of your own. Tests read chat as the player sees it (`addon.chat()`); `addon.chatRaw()` keeps the link codes.

## A setting that changes shape

```lua
-- Every profile saved before "Automatic" held "dps", the old default, whether the player picked it or not:
-- once, it becomes Automatic, which still says DPS for a damage dealer.
ns.Migrate("GroupBoard", function(saved)
  if saved.autoRole then return end
  if saved.role == "dps" then saved.role = nil end
  saved.autoRole = true
end)
```

`ns.Settings` fills defaults by type: a saved value of the wrong type is replaced by the default, silently. So a setting never changes type without a migration, and the migration runs before the defaults are filled. A module may register more than one: they run in the order registered, and each must leave an upgraded table as it is, since they run again every session (`scripts/tests/core.test.mjs` runs every one twice).

## A harness scenario

```js
it("a buff on the player shows its icon in the player auras, and goes with the buff", () => {
  const addon = loggedIn();
  const icons = () => addon.frames('w.__kind == "Texture" and w.__texture == "TEST-ONLY-ICON-Arcane Intellect" and w:IsVisible()');
  addon.world.addAura("player", { name: "Arcane Intellect", duration: 3600, sourceUnit: "player" });
  expect(icons().length, "one icon, inside the player auras").toBe(1);
  addon.world.removeAura("player", "Arcane Intellect");
  expect(icons().length).toBe(0);
});
```

Set up the world, act as the player, inspect what was drawn. See `.claude/skills/add-harness-scenario/SKILL.md`.

## Things the rules do not say but the code assumes

- `pairs` order is undefined; anything the player sees sorted is sorted explicitly. The default harness engine is the game's Lua 5.1.5, but table addresses and insertion history still differ from a live client, so a test can pass by luck.
- No allocation in `OnUpdate`, `UNIT_AURA` or `UNIT_HEALTH` handlers: reuse tables, format text only when the value changed. `npm run bench` measures a 40-player raid.
- `select("#", ...)` to count varargs, never `#{...}`.
- `error(msg, 2)` so the stack points at the caller; a bare `pcall` that swallows an error is only right when the error is the answer (an API probe).
- Frames are never garbage collected: a frame made in response to an event is a leak unless it is pooled.
- `string.format("%d", x)` truncates a float in 5.1 and errors in 5.3; the harness shims this, but prefer `math.floor` where the value can be fractional.
