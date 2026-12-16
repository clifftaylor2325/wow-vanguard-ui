# Testing Vanguard without the game

`npm test` runs the addon's real Lua (every file `Vanguard.toc` loads) inside a
headless WoW client written for the tests: the game's Lua, 5.1.5, compiled to
WebAssembly (fengari, Lua 5.3 in JS, is the other engine), the frame API with real layout, a world model behind the game API,
and input. Each `scripts/tests/<area>.test.mjs` file is one area of the addon
and runs in parallel with the others under Vitest, one worker per core
(`VITEST_MAX_WORKERS=n` caps it); a worker compiles each Lua file once and
loads every later addon from the compiled chunks. The Lua project does not isolate
its files (`isolate: false` in `vitest.config.mjs`), so a worker keeps those chunks
and its warmed-up JIT from one file to the next. Do not mock a module or change
`process.env` in a case: the next file in that worker would see it. Files run at
one per worker, so the slowest file sets the wall time on a machine with many cores:
split a file by area when it passes about 45 s (`npm run timing` shows the per-file
times) and move its entry in `login-scope.json` with it.

Everything here is TEST-ONLY: nothing in `scripts/lib/wow-*.lua` ships in game.

**Two engines.** The default is real Lua 5.1.5, the game's Lua, compiled to WebAssembly
(`scripts/lib/lua-wasm.mjs`; the sources, the C shim and the build in `tools/lua51/`, built by
`node tools/lua51/build.mjs`; Cliff, 2026-11-11). `VG_LUA_ENGINE=fengari` runs the same tests on fengari (Lua 5.3 in
JS with 5.1 shims) instead. A client builds and logs in about ten times faster on the 5.1 engine and takes about a
quarter of the memory. Line coverage works on both (on the 5.1 engine the executable lines come from the 5.1
compiler); the profiler and `npm run bench` run on fengari only and put themselves on it
(`scripts/lib/engine-fengari.mjs`).
Write tests that read the same on both: fengari's `pairs` walks a table in insertion order and the game's walks it
in hash order, so don't depend on it (sort, or keep a list); `#` on a table with a gap may give either end; join Lua
chunks with a newline (5.1 reads `99ns` as a malformed number); and 5.1 words some errors differently
(`indexedNil` in `helpers.mjs` gives the running engine's text).

## The pieces

| File | What it is |
| --- | --- |
| `scripts/lib/lua-harness.mjs` | Loads the client and the addon into a Lua state; the JS scenario API below. |
| `scripts/lib/wow-widget-api.lua` | The allowlist of widget methods (anything else errors, as a wrong method would in game). |
| `scripts/lib/wow-stub.lua` | Frames, regions, scripts, events, the clock, Lua 5.1 shims, and the input drivers. |
| `scripts/lib/wow-text.lua` | Text metrics: rough (6 px a character, 14 a line) unless a test asks for the fonts' real widths. |
| `scripts/lib/wow-textfit.lua` | The text-fit audit and the pseudo-locale (see "Text fit" below). |
| `scripts/lib/wow-align.lua` | The alignment audit, `__wfgAlign(root)`: near misses in rows and columns (`scripts/tests/alignment.test.mjs`; `addon.align(ref)` runs it). |
| `scripts/lib/wow-layout.lua` | Anchors, sizes and scale resolved to screen rects (1920x1080, origin bottom-left). |
| `scripts/lib/wow-world.lua` | The world: units, auras, actions, spells, quests, bags, the map, timers, Blizzard frames. |
| `scripts/lib/wow-keybinds.lua` | Key bindings (the Default (a placeholder), Account and Character sets, `GetBinding(i)`, `CLICK`/`SPELL` bindings), the cursor swap on action slots, stances, level and modifier events, and `C_ClickBindings`. |
| `scripts/lib/wow-taint.lua` | Taint and combat rules: who owns each frame, field writes on the game's frames, protected calls blocked in combat, binding and placement calls refused in combat, secret arguments to aura calls, secret geometry. |
| `scripts/lib/wow-aspects.lua` | Secret aspects: a widget given a secret keeps that aspect and its getters answer the addon with secrets; widget setters that take no secret from addon code raise the client's error (see "Secret aspects" below). |
| `scripts/lib/wow-blackout.lua` | The blackout: the calls and events Blizzard's API docs say the client can hide answer the addon's code with secrets, one mark of the docs at a time or all at once, and the storm that drives every listener (see "The blackout run" below). |
| `scripts/lib/wow-args.lua` | The argument rules: a documented game call raises the client's usage error for addon code that leaves a required argument out or hands one of the wrong kind (see "Argument rules and the game's reference" below). |
| `scripts/lib/lua-secret-ops.mjs` | The VM's refusals Lua has no metamethod for: a truth test or `not` on a secret boolean and `==` / `~=` on any secret raise in the addon's code. On fengari only: the 5.1 engine's are in `tools/lua51/vg_hooks.h` and `shim.c`; change them together. |
| `scripts/lib/wow-inspect.lua` | A widget as a plain snapshot: what it draws, where, and its children. |
| `scripts/lua-engine.test.mjs` | The client's own tests (5.1 printing, layout, events, timers, input, inspectors). |
| `scripts/tests/smoke.test.mjs` | The harness cases of the fast local run (`npm run test:quick`, and the pre-push hook): load, login, unlock, lock and no errors, once as WoW Forever and once as Retail, then a fight with secret geometry and every game frame's aspects held secret (`secretAspects("strict")`). |
| `scripts/tests/snapshot.test.mjs` | The Forever snapshot (see "The Forever snapshot" below): the frames, events and modules the addon leaves after a login, unlock and lock, compared with `forever-snapshot.json`. Also a `npm run test:quick` case. |
| `scripts/tests/freeze.test.mjs` | The frozen surface (see "The frozen surface" below): saved settings, `/vg` words and API functions that a release shipped are all still there. A `npm run test:quick` case. |

## Writing a scenario

```js
import { expect, it } from "vitest";
import { loggedIn } from "./helpers.mjs";

it("targeting a hostile shows the target frame", () => {
  const addon = loggedIn();                                      // the addon, logged in on a finished-setup account
  addon.world.setUnit("target", { name: "Defias Pillager", hp: 640, maxhp: 800, reaction: 2 });
  expect(addon.frame("Vanguard_target.health")).toMatchObject({ visible: true, value: 640, max: 800 });
  expect(addon.texts("Defias Pillager").length).toBe(1);
  addon.world.removeUnit("target");
  expect(addon.frame("Vanguard_target").visible).toBe(false);
});
```

The pattern is: **set up the world, act as the player would, inspect what the
addon drew.** `scripts/tests/scenarios.test.mjs` has more.

### Loading the addon

- `createAddon({ savedVariables, client })` (from `../lib/lua-harness.mjs`): the
  addon files are run, SavedVariables Lua is run after them, nothing has fired
  yet. `client` is Lua run before the addon's files: `FOREVER_CLIENT` (the
  default: interface 16001, `WOW_PROJECT_ID` 18, `WOW_PROJECT_CAMELOT`) or
  `RETAIL_CLIENT` (Retail 12.1.5: interface 120105, `WOW_PROJECT_ID` 1, and the
  WoW Forever API Retail lacks gone: its functions nil, its events invalid).
  `loggedIn(env, { client })` passes it on.
- The Forever-only list is `scripts/lib/forever-only-api.json`, made from
  Blizzard's API docs of both clients by `node scripts/forever-only-api.mjs`;
  `scripts/forever-only-api.test.mjs` fails when the addon starts or stops using
  one, and running the command again fixes it. Never edit the list by hand.
- On Retail the harness then runs every `scripts/lib/wow-retail-<area>.lua` (name
  order) before the addon loads. A Retail-only API goes in its area's file, not
  in `wow-world.lua`; start one beside `wow-retail-core.lua`.
- Each client loads only the files the TOC's game-type tags allow it
  (`[AllowLoadGameType camelot] [ExcludeLoadGameType standard]` after a path:
  Forever is `camelot` and Retail `standard`, both `mainline`;
  `scripts/lib/toc.mjs`). A file kept to one client counts once towards the
  coverage floor, so that client's cases must cover it.
- `loggedIn(env)` (from `./helpers.mjs`): a finished-setup account, `env` Lua
  run before login, then `login()` fires ADDON_LOADED, PLAYER_LOGIN and
  PLAYER_ENTERING_WORLD (with six heavy modules off in most files; see
  "Scoped logins" below). To test an older or stricter client, nil out an API
  in `env` (`"C_Timer = nil"`) or call `addon.world.without("C_Timer")`.

### Scoped logins

A full login enables every module, and six of them (ActionBars, FrameAuras,
PlayerAuras, InstancePrep, UnitFrames and RaidTools) cost about three quarters
of it. So in a test file listed in `scripts/tests/login-scope.json`, `loggedIn`
leaves those six off (through `VanguardDB.profiles.Default.modules`, after your
`savedVariables`), except for the cases on that file's keep-full list, which get
the full login. The error guard judges a scoped login exactly as it judges a
full one.

- A file not in the data keeps the full login. So do the cross-module files
  (`smoke`, `scenarios`, `movers`; `FULL_FILES` in `scripts/lib/login-scope.mjs`)
  and a few single cases that check modules against each other (`FULL_CASES`
  there, each with its reason). `createAddon` is never scoped.
- The data is written by `node scripts/login-scope-probe.mjs --write`, never by
  hand. The probe runs the whole suite with every login scoped; a case that fails
  that way needs a heavy module and goes on its file's keep-full list. It takes a
  few minutes (`--workers <n>` caps Vitest's workers). Without `--write` it only
  prints how many cases of each file keep the full login. With file filters, or
  with `--report <file>` (a Vitest JSON report from a run with
  `VG_LOGIN_SCOPE=probe`, made through the test-slot wrapper on a small machine),
  `--write` replaces only those files' entries and keeps the rest.
- A new test file that calls `loggedIn(` must be in the data or on `FULL_FILES`:
  `scripts/login-scope.test.mjs` fails otherwise. The files still on the full
  login from before that check are listed there (`UNSCOPED_LOGIN_FILES`); scope
  one with the probe and take it off the list.
- `VG_LOGIN_SCOPE=full` runs every login full (the equivalence check);
  `VG_LOGIN_SCOPE=probe` runs every login scoped; any other value throws.
- A new case in a listed file that needs one of the six modules fails (frames
  missing, or an `expectErrors` marker that "never" matched). Rerun the probe and
  commit the JSON. If the case checks several modules together, add it to
  `FULL_CASES` with a reason instead, and rerun the probe; a test fails when a
  `FULL_CASES` title no longer exists in its file.
- A case that only asserts that something is absent can pass with a module off
  without testing anything. Coverage catches the lines this hides:
  `npm run coverage` must stay at 100%, and a line only a scoped case used to
  reach goes back on the full login through `FULL_CASES`.

### Module lifecycle

A module that declares `live = true` (Core/Modules.lua, `docs/design/MODULE-LIFECYCLE.md`) gets three cases from
`lifecycleCases(name, login)` in `scripts/tests/lifecycle-helpers.mjs`, where `login(saved)` logs the addon in with
`saved` appended to its saved variables: switched off, it leaves the footprint of a login with it off (no handler,
ticker, subscribed event, shown frame, state driver, mover or open gate of its own); switched on late, it has the
footprint of a login with it on, frames included; toggled three times, it makes no new frame, handler or gate, and
leaves the saved variables as they were.
`footprint(addon)` is the comparison, taken from `ns.HandlerCounts()`, `ns.ticker.vgJobs`, the addon frames in
`stub.frames`, `ns.MoverList()` and the modules' scopes. `scripts/tests/lifecycle.test.mjs` exercises the registry,
the scope, combat, the options rows and live profile switching with TEST-ONLY modules, which it runs as an addon
file (`@Modules/TEST-ONLY.lua`) so the taint rules count their frames as the addon's; it also stops every real live
module with work queued (in a fight too) and lets time and the game's events pass, and switches a profile live with
the real live modules. `scripts/tests/lifecycle-world.test.mjs` runs the three cases in a populated world (raid
tiles, the trainer, a merchant, the mailbox).

### Text fit

`createAddon({ textFit: true })` is a client for checking that text fits: font strings are measured with the
real advance widths of the addon's fonts (read from `Media/Fonts`) at their size and text scale, wrapped word by
word at their width, a line as tall as the font's size; and `ns.L` is a pseudo-locale, so every text it hands
out is a third longer (at least two more letters, padded with its own letters). Other clients keep the rough
metrics, so no other test changes.

`addon.textFit(ref)` audits the shown font strings under a frame (every frame the addon made, given `null`) and
returns what does not fit, `{ kind, text, place, other, size }` each (`text` in English):

- `cut`: pinned across its box (a width, or anchors on both sides), the text is wider than one line it can't
  wrap, needs more lines than its max lines, or is taller than a fixed height: the client cuts it short. Also
  `squeezed to no width` (or `height`): the text, or a frame it hangs on through its anchors, is pinned on both
  sides with its far edge on or before its near one, so none of it draws (H46-2-R1). A text hung on a 0 x 0 frame
  set that size on purpose is hidden, not squeezed, and is no finding.
- `spill`: the text is partly inside its parent frame and runs out over an edge (a caption wholly outside, beside
  a check box, is fine).
- `overlap`: the text draws over another text or a control (a button, check box, edit box or slider that shows
  something) in the same window and scroll view, other than its own.

Text faded out, hidden, or outside a frame that clips its children is skipped; a scroll frame's content counts
wherever it sits. Only drawn text is audited, laid out as the client lays it out: a frame with no width or height has no rect
and nothing anchored to it is drawn, but a font string has one even when empty, so text hung on an empty count
or label is audited too. `scripts/tests/textfit.test.mjs` is the suite's check; a new window goes in it as a case.

### Timing and profiling

- In an agent's shell Vitest picks its quiet reporter (failures, then the totals), so a full run
  would print nothing for most of an hour. There a line prints as each test file finishes,
  `[ 37/188] ok     35.2s  lua    scripts/tests/chat.test.mjs (152 tests)  12m04s in`
  (`scripts/lib/progress-reporter.mjs`); `VG_PROGRESS=1` asks for the lines anywhere and
  `VG_PROGRESS=0` turns them off. The longest files run first, so the count moves slowly at the
  start: the first third of the files is about three quarters of the time.
- `npm run timing` runs the suite on 2 workers (the hosted runner's size) and
  prints the total wall time, a per-file table and the test counts. `--workers <n>`
  changes the cap, `--budget <seconds>` the limit it fails over (default 300),
  and `--baseline <file>` fails when a case listed in the file (one `file|case`
  line each, written by `--cases-out <file>`) is missing, failed or skipped.
  Files named after the options run alone.
- `npm run profile -- <area>` runs `scripts/tests/<area>.test.mjs` under Vitest
  with a Lua sampler on, and `npm run profile -- login` profiles warm logins. Both
  print where the Lua goes, by file, function and line, and write
  `coverage/profile/<area>.json`. One sample is 1,000 Lua VM instructions; time
  inside the harness's JavaScript is not counted. Nothing is sampled unless
  `LUA_PROFILE` is set, which the command does.

### The world (`addon.world`)

The world starts as WoW Forever (interface 16001) with one level 60 human mage,
"Tester", out of combat, with no target, auras, actions, quests or group. Every
change fires the events the client would.

| Call | Effect |
| --- | --- |
| `setUnit(token, fields)` | Creates or changes a unit (`name, hp, maxhp, power, maxpower, ptypeName, reaction, level, class, isPlayer, controlled (a player's pet: `UnitPlayerControlled`), connected, dead, role, resist2` (fire resistance, and `resist3` to `resist6` for nature, frost, shadow and arcane: `UnitResistance`), ...`). A new target fires PLAYER_TARGET_CHANGED; changed fields fire their UNIT_* events. A `power` change fires UNIT_POWER_UPDATE and a `maxpower` change UNIT_MAXPOWER with the unit's power token (`ptypeName`), and a `combo` change UNIT_POWER_UPDATE with `COMBO_POINTS`, as the client always names one. |
| `removeUnit(token)` | The unit is gone (target lost, pet dismissed). |
| `UnitNameplateShowsWidgetsOnly(unit)`, `SetUnitCursorTexture(texture, unit)` | From the unit's `widgetsOnly` (its nameplate shows only a widget) and `cursorIcon` (the icon the client picks for it): the second puts that icon on the texture and answers true, or false for a unit with none. |
| `unit(token)` | The unit's fields, or null. |
| `combat(true/false)` | PLAYER_REGEN_DISABLED, then `InCombatLockdown()` turns true; `InCombatLockdown()` turns false, then PLAYER_REGEN_ENABLED (the client's order). |
| `addAura(unit, aura)` / `removeAura(unit, name)` | Auras (`name, duration, applications, isHarmful, dispelName, sourceUnit, icon, spellId`); containers refresh and UNIT_AURA fires. |
| `setAction(slot, fields)` | An action slot: `{ id: 133 }` is Fireball (world spells: 133, 1459, 116, 2136, 118), plus `cooldown: { start, duration }`, `usable`, `count`, `charges`, ... |
| `addQuest(quest)` | A quest in the log (`questID, title, level, watched, objectives: [{ text, finished, type }]`). |
| `world.setQuestTimer(questID, seconds)` (Lua, through `addon.eval`) | A quest's timer: `seconds` left on the clock (a `secret(n)` for one the client hides), `nil` to clear it; QUEST_LOG_UPDATE fires, as the log does. `C_QuestLog.GetQuestTimers` answers from `world.questTimers` with the remaining seconds as `{ questID, questTimer }` each, counting down with `advance`. |
| `world.trackRecipe(recipeID, tracked, isRecraft)` (Lua, through `addon.eval`) | Tracks a recipe (`tracked` true or nil) or untracks it (false) and fires TRACKED_RECIPE_UPDATE(recipeID, tracked); with `isRecraft` true it works on `world.recraftTracked` instead of `world.trackedRecipes`. `C_TradeSkillUI.GetRecipesTracked(isRecraft)` answers from the matching list; `C_TradeSkillUI.SetRecipeTracked(recipeID, tracked, isRecraft)` goes through it. |
| `world.vehicleBarIndex`, `world.overrideBarIndex`, `world.tempShapeshiftBarIndex` (Lua, through `addon.eval`) | The pages `C_ActionBar.GetVehicleBarIndex`, `GetOverrideBarIndex` and `GetTempShapeshiftBarIndex` answer, 16, 18 and 17 by default (the client's ActionBarType). Bar 1's page driver reads them once at load. |
| `learn(id, fields)` / `forgetAll()` | A spell in the spellbook (`name, icon, rank, helpful, passive, offSpec`; `C_SpellBook` reads them, `C_SpellBook.IsSpellKnown` and the older `IsPlayerSpell` answer from them, SPELLS_CHANGED fires), or an empty spellbook. |
| `openNpc(data)` | A gossip or quest giver window (`forceGossip = true` for an NPC that forces its gossip; the pick lands in `world.gossipChosen`, or `world.gossipChosenIndex` for `SelectOptionByIndex`). |
| `openAuctionHouse()` / `closeAuctionHouse()` | The auction house: `AuctionHouseFrame` (made on the first open, as the game loads it) shows and AUCTION_HOUSE_SHOW fires; AUCTION_HOUSE_CLOSED fires and it hides. `C_AuctionHouse` answers from `world.ah` (browse and search results, the replicate list, your auctions; see `scripts/lib/wow-world.lua`); the window has the game's pages (hidden frames by key, each display mode showing its own; `SetPostItem` shows the item or commodity sell page; `SelectBrowseResult` the listing pages; each page takes the mouse over the content area and `world.frameAt(x, y)` names the topmost frame a click there lands on, by strata, level and age; `scripts/tests/auctionworld.test.mjs`), and `ah.browseAll` (the house's whole browse answer) turns on browse paging (`ah.pageSize` rows a page, UPDATED and ADDED events); other queries are only recorded in `ah.queries`, so a test fires the result event itself (`fireAuctionEvents(key, id)` fires every one), and every restricted call (PostItem, PostCommodity, ConfirmPost*, CancelAuction, PlaceBid, StartCommoditiesPurchase) lands in `ah.restricted` with `clicked` (made inside a click) and `path` (the stack that made it); with `ah.buying` the purchase model answers the calls that buy, and `GetQuoteDurationRemaining()` counts its quote down from `ah.quoteLife` seconds (default 30, UNVERIFIED) on the test clock, 0 with none. |
| `openMailbox()` | The mailbox opens: MAIL_SHOW, then MAIL_INBOX_UPDATE. The inbox is `world.mail`, a list of mails in order (`sender, subject, money, daysLeft, firstItemQuantity, firstItemLink`, and `invoice = { type, itemName, bid, deposit, consignment, count }` for an auction invoice), read by `GetInboxNumItems`, `GetInboxHeaderInfo`, `GetInboxInvoiceInfo` and `HasInboxItem` (a mail's attachment slots: `slots`, a set, else 1 to `itemCount`). Empty by default. `TakeInboxMoney` and `TakeInboxItem` change it as the server does (noted in `world.taken`; the money goes to 0, the slot empties), and a mail left with nothing in it leaves the inbox, moving up the mails after it (not a `letter = true` one), then MAIL_INBOX_UPDATE fires. `world.mailPending = true` makes `C_Mail.IsCommandPending` true. |
| `postFromBag(bag, slot)` | A bag item clicked with the auction house open: the window's `SetPostItem` gets its `ItemLocation`. `world.cursor = { type = "item", id, bag, slot }` puts one on the cursor (`C_Cursor.GetCursorItem`). As on the client, `C_Item.GetItemID`, `GetStackCount` and `GetItemIcon` raise their usage error on a location with no item there (an emptied slot); `C_Item.DoesItemExist` and `ItemLocation:IsValid` answer without one, and `C_Item.GetItemIconByID` reads an icon by the item's ID. |
| `C_Container.PickupContainerItem(bag, slot)`, `C_Container.SplitContainerItem(bag, slot, count)`, `world.containerMoves` (Lua, through `addon.eval`) | Moving items between slots, bank containers included (`world.bags[6]` and on, as a test lists them for `C_Bank`): a pickup with an empty cursor lifts the slot's stack (a split lifts `count` of it) onto `world.cursor`, the slot keeping its items, locked, until they are put down; a pickup with an item on the cursor puts it down in an empty slot, onto the same item up to its `stack` (20 by default; the rest stays on the cursor) or back on its own slot, and fires BAG_UPDATE_DELAYED; on another item nothing happens. `ClearCursor` unlocks the slot. Each call is noted in `world.containerMoves` as `{ call, bag, slot, count }`. `C_Item.GetItemCount(id)` counts the bags you carry (0 to 5) and, with `includeBank`, the bank's containers too. |
| `finishPost(auctionID)` | With `ah.throttle = true`, a post the addon sends fires AUCTION_HOUSE_THROTTLED_MESSAGE_SENT, makes `IsThrottledMessageSystemReady` false and locks the posted bag slot (`isLocked`); `finishPost` is the house taking it: the units leave the slot, then AUCTION_HOUSE_AUCTION_CREATED, BAG_UPDATE_DELAYED and AUCTION_HOUSE_THROTTLED_SYSTEM_READY fire. Off (the default), the throttle stays ready. |
| `set("units.player.hit", n)` / `set("units.player.spellHit", n)` | The player's chance to hit from gear and talents, per cent, that `GetHitModifier` and `GetSpellHitModifier` report (0 when unset); `units.player.ratingBonus[cr]` is what `GetCombatRatingBonus(cr)` gives and `units.player.rating[cr]` what `GetCombatRating(cr)` gives; `units.player.expertise` (per cent) is `GetExpertise`'s and `units.player.defense = { base, bonus }` `UnitDefenseSkill`'s. |
| `set("realm", name)` | The realm `GetRealmName` reports (default "Forever Test"); `GetNormalizedRealmName` gives it without spaces or hyphens. The player's side is `units.player.faction`. |
| `openProfession(recipeID)` / `selectRecipe(recipeID)` / `closeProfession()` | The profession window: `ProfessionsFrame` (made on the first open, as Blizzard_Professions loads; ADDON_LOADED fires) shows on TRADE_SKILL_SHOW and its `CraftingPage.SchematicForm:Init({ recipeID })` is given the recipe; TRADE_SKILL_CLOSE fires and it hides. `C_TradeSkillUI.GetRecipeSchematic` answers from `world.recipes[recipeID]` (a CraftingRecipeSchematic: `name, outputItemID, quantityMin, quantityMax, reagentSlotSchematics = { { reagents = { { itemID } }, quantityRequired, reagentType } }`). |
| `world.screenshots`, `world.mouseFoci` (Lua, through `addon.eval`) | How many screenshots `Screenshot()` took (nil before the first), and the regions `GetMouseFoci()` answers, the topmost first (none by default: the mouse over the world); the topmost answers `IsMouseMotionFocus()` true. |
| `EnumerateFrames(current)`, `world.duelAccepted` (Lua, through `addon.eval`) | Every frame the test client made, in the order made, after `current` (the first with none), textures and font strings left out (a frame's `__mouseOver` says whether the mouse is over it); and whether `AcceptDuel()` was called. |
| `world.loaded` (Lua, through `addon.eval`) | The addons the client says are loaded, by folder name: `C_AddOns.IsAddOnLoaded(name)` is true for these. `{ Vanguard = true }` by default; a test adds one with `__wfgStub.world.loaded.SomeAddon = true`. |
| `UIPanelWindows` (Lua, through `addon.eval`) | The panel manager's list of the windows it lays out, by name (`{ area = "left", pushable = 3 }` each). Empty by default; a test lists the windows it opens (`UIPanelWindows.CharacterFrame = { area = "left" }`) and defines `UpdateUIPanelPositions` itself. |
| `world.spec`, `world.specGroup` (Lua, through `addon.eval`) | The specialization index `GetSpecialization` answers, and the talent group `C_SpecializationInfo.GetActiveSpecGroup` answers (1 Primary, 2 Secondary, WoW Forever's dual spec). Both nil by default, so spec profiles have no key until a test sets one; with `world.specGroup` set on the Forever client they follow the talent group (fire `ACTIVE_TALENT_GROUP_CHANGED(group, previous)` after changing it), else the specialization index. |
| `world.professions` | Your two primary professions, `{ name, skillLine, profession }` each (`profession` an `Enum.Profession`, Enchanting 9): `GetProfessions`, `GetProfessionInfo` and `C_TradeSkillUI.GetProfessionInfoBySkillLineID` answer from it. Empty by default. |
| `world.resting`, `world.newMail`, `world.lootRolls`, `world.recipeInfo` (Lua, through `addon.eval`) | `IsResting()` and `HasNewMail()` answer the first two (false by default); `GetLootRollItemLink(rollID)` answers `world.lootRolls[rollID].link`; `C_TradeSkillUI.GetRecipeInfo(recipeID)` answers `world.recipeInfo[recipeID]` (`canSkillUp, relativeDifficulty, numSkillUps`). A bag entry's `bound` is what `C_Item.IsBound` says of its location, a quest's `onUnits` (`{ party1 = true }`) what `C_QuestLog.IsUnitOnQuest` says, and a unit's `powerSecret` what `C_Secrets.ShouldUnitPowerBeSecret` says. |
| `world.skills`, `world.skillLines` | `world.skills[skillID] = { name, rank, maxRank }`: `C_SkillInfo.GetSkillLineInfoByID` answers from it (rank 0 for an unknown skill). `world.skillLines` is the skill list in order (`{ name, rank, maxRank, isHeader }` each): `C_SkillInfo.GetNumSkillLines` and `GetSkillLineInfo(index)` answer from it. Both empty by default. |
| `world.items[id].spell`; `world.inventory[slot].count`; a trainer service's `skill`, `skillRank` (Lua, through `addon.eval`) | The spell `C_Item.GetItemSpell` names (a `world.spells` id, its name and id; nothing without one); what `GetInventoryItemCount` gives for a slot (the ammo slot's arrows; 1 for anything else worn); what `GetTrainerServiceSkillReq(i)` gives (the skill, its rank, and whether one is asked). |
| `world.spellCooldowns[id] = { start, duration, gcd }`; `world.overlayed[id] = true` (Lua, through `addon.eval`) | What `C_Spell.GetSpellCooldown` gives for a `world.spells` id (ready, `0, 0`, without an entry; nothing for an unknown spell); the spells the game lights, for `IsSpellOverlayed` and `C_SpellActivationOverlay.IsSpellOverlayed`. |
| `world.trade` (Lua, `__wfgStub.world.trade`) | The trade window's two sides, `{ player = { [slot] = { id, count } }, target = { ... }, playerMoney, targetMoney }`: the old globals `GetTradePlayerItemLink`, `GetTradeTargetItemLink`, `GetTradePlayerItemInfo`, `GetTradeTargetItemInfo` (TradeFrame.lua's return order; the link and name are the item's in `world.items`), `GetPlayerTradeMoney` and `GetTargetTradeMoney` answer from it. Empty and no gold by default; a test fires the `TRADE_*` events itself. |
| `world.spellTargetsItem`, `world.spellTargeting` (Lua, through `addon.eval`) | A spell waiting on the cursor for an item to target (a poison, an enchant: `SpellCanTargetItem` and `SpellIsTargeting` are true) or for any target (`SpellIsTargeting` only). Off by default. |
| `SetBinding(key, command)` and the binding sets (`world.bindings`, `world.bindingSets`, `world.bindingSet`) | `SetBinding` writes the live bindings and answers false for a key the client doesn't take (`""`, lower case, `F25`, `SHIFT-SHIFT-A`); `SaveBindings(1 or 2)` keeps them in that set and `LoadBindings(0, 1, 2 or 3)` loads Default (the current set stays), Account, Character (a copy of Account the first time) or the current set, so a key nobody saved is gone after a load. A wrong set number raises `Usage: SaveBindings(which)`. `world.bindingsSaved()` says whether the live bindings are what the current set holds. UPDATE_BINDINGS fires on a write and on a load. |
| `GetBinding(i)`, `GetNumBindings()`, `world.registerBinding(command, category)` | The listed commands: 12 action buttons and two bag commands, plus whatever a test registers. `GetBinding` answers the command, its category and its first two keys. `SetBindingClick`, `SetBindingSpell`, `SetBindingMacro` and `SetBindingItem` bind `CLICK name:button`, `SPELL x`, `MACRO x` and `ITEM x`: `GetBindingKey` and `GetBindingAction` see them, `GetBinding(i)` doesn't, as in game. |
| `PickupAction(slot)`, `PlaceAction(slot)`, `C_ActionBar.PutActionInSlot(slot)` | The cursor swaps with the slot: the cursor's action goes in, the old action comes up on the cursor (nothing for an empty slot), an empty cursor changes nothing, and a slot outside 1 to 180 raises `Invalid action slot`. A picked-up action keeps its fields. `world.starterBars[class] = { [slot] = fields }` and `world.useStarterBar(class)` fill the slots a new character starts with (empty until the in-game check lists them). |
| `GetBindingText(key)` | The key as the player reads it, from the enUS client's key names (`BUTTON4` is "Mouse Button 4", `SPACE` "Spacebar"); the modifiers stay as written ("SHIFT-Mouse Button 4") and any other key keeps its own name. |
| `EnableKeyboard`, `IsKeyboardEnabled`, `SetPropagateKeyboardInput` | Whether a frame takes the keyboard (`w.__keyboard`) and whether the keys it takes go on to the game too (`w.__propagate`); `key()` fires OnKeyDown either way. |
| `world.keyPreimage()`, `world.discarded`, `world.combatAfterCalls(n)` | For tests of code that rewrites keys and bars: every bound key and its command (CLICK and SPELL keys too) to compare a restore with; the actions `ClearCursor` threw away after they came off a bar; and combat starting at the n-th guarded binding or placement call, to cut a sequence of writes in half. |
| `world.setKeys(held)` (what `keys()` calls), `world.levelUp(level)`, `world.pushSpellToActionBar(spellID, slot)` | MODIFIER_STATE_CHANGED(`LSHIFT`, 1 or 0) for each modifier that changes; UNIT_LEVEL then PLAYER_LEVEL_UP(level); a spell placed and SPELL_PUSHED_TO_ACTIONBAR(spellID, slot). |
| `world.setStances(forms)` | The stance strip, `{ icon, spellID, active, castable }` per form: `GetNumShapeshiftForms`, `GetShapeshiftFormInfo(i)` (icon, active, castable, spellID) and `GetShapeshiftForm` answer from it, and UPDATE_SHAPESHIFT_FORMS fires. |
| `C_ClickBindings`, `world.clickProfile` | The game's click profile: plain Left = Target and Right = Open menu by default; `GetProfileInfo` hands out a copy, `SetProfileByInfo` and `ResetCurrentProfile` change it, `GetBindingType`, `CanSpellBeClickBound` and the tutorial flag answer, and `ExecuteBinding` is recorded in `world.clickExecuted`. |
| `secret(n)` | A secret value (as the client hides numbers in instanced combat): `set("units.player.hp", secret(100))`. It raises on arithmetic, ordering comparison (`<`, `>`), concatenation, length, a call and any field read or write; in the addon's own code `==` and `~=` raise too ("attempt to compare a secret value"), and so do a truth test and `not` on a secret boolean (`secret(true)`: "attempt to perform boolean test on a secret value", "attempt to negate a secret value"), while a secret number or string tests true, as in game (scripts/lib/lua-secret-ops.mjs). Test and harness code compare and test secrets freely, and a test's plain `{ __secret = true }` stand-in is not checked this way; `issecretvalue` is the one way to look at one. `type()` answers the type of the value it hides (`"number"` for `secret(100)`, and for `secret()`), as the client keeps a secret's type, so a `type(v) == "number"` gate lets it through; the harness's own files read the raw type with `__wfgRawType`. A test's plain `{ __secret = true }` stand-in keeps `type()` `"table"`. |
| `secretGeometry(mode)` | Secret positions and sizes, as the client hides them: `"derived"` (a bar's fill while its value is secret, a font string showing secret text, and anything anchored to those), `"strict"` (those, and every frame of the game's but UIParent), or off (`null`). Geometry getters then answer with secrets. |
| `secretAspects(mode)` | `"strict"`: every frame of the game's but UIParent holds Shown, Alpha, Text and BarValue secret, so the addon reading one back (`IsShown`, `GetAlpha`, `GetText`, `GetValue`) gets a secret; `null` turns it off. |
| `world.holdSecret(widget, aspect, ...)` (Lua, through `addon.eval`) | The client holds a widget's aspects secret, as its own code does by handing their setters secrets: `"Shown"`, `"Alpha"`, `"Text"`, `"BarValue"` or any other `Enum.SecretAspect` name, or `"Anchoring"` for secret anchoring. The widget's values stay; only the addon's reads turn secret. |
| `secretReads` (Lua, through `addon.eval`) | A set of client reads that answer with `secret(0)` while on, as the client does in instanced combat: `__wfgWorld.secretReads.UnitOnTaxi = true`. Names: `UnitOnTaxi`, `UnitLevel`, `UnitXP`, `UnitIsDeadOrGhost`, `C_Map.GetPlayerMapPosition`, `C_QuestLog.GetDistanceSqToQuest`. Empty by default. A read the world lacks (`GetPlayerFacing`, `UnitPosition`) is stubbed in the test instead. |
| `units.<token>.guild`, `.guildRank`, `.guildRankIndex`, `.guildRealm` | What `GetGuildInfo(token)` answers for a unit: the guild's name, the unit's rank name and rank index (0 is the guild master; 0 when unset) and the guild's realm (nil for one of your own realm); nothing for a unit with no `guild`. A unit's own realm is `units.<token>.realm`, `UnitName`'s second answer (none by default). |
| `units.player.itemLevel`, `.itemLevelEquipped`, `.itemLevelPvp` | What `GetAverageItemLevel()` answers, in that order: your average item level, the equipped one (the overall one when unset) and the PvP one; 0 each when unset. |
| `units.<token>.tooltipLines` | The lines `C_TooltipInfo.GetUnit(token)` returns for a unit: `{ { type = Enum.TooltipDataLineType.QuestObjective, leftText = "..." } }` (none by default; a unit that does not exist gives nothing). The enum holds None, Blank, UnitName, UnitThreat, QuestObjective, QuestTitle and QuestPlayer. |
| `world.modifierBits`, `world.modifierNames` (Lua, through `addon.eval`) | What `GetStringFromModifiers(modifiers)` answers for a click-binding modifier mask: `{ alt = 1, ctrl = 2, shift = 4 }` and `{ alt = "ALT", ctrl = "CTRL", shift = "SHIFT" }` by default, joined as `ALT-CTRL-SHIFT-` (in that order, for the bits set, `""` for 0). The signature is documented, the bits and the text's format are not, so this is an unverified model and the addon reads the text by the key names; a test changes the names to try another format or language. |
| `GAME_CLICKS_LUA`, `GAME_ENGINE_LUA` (from `helpers.mjs`, run through `addon.eval` or a `client` string) | The game's click bindings: `GAME_CLICKS_LUA` is `C_ClickBindings` with the game's default profile (Target on Left, the menu on Right) in `__gameClicks`; `GAME_ENGINE_LUA` adds `__engineClick(frame, button, prefix)`, a model of what `SecureUnitButton_OnClick` does with a click. UNVERIFIED: only the order of its checks is from `SecureTemplates.lua`, and the modifier masks are the world's unverified `modifierBits`; `scripts/lua-engine.test.mjs` tests the model itself. |
| `get(field)` / `set(field, value)` | Any world field by path: `set("money", 12345)`, `set("build.interface", 120105)`. |
| `without(...names)` | Removes global APIs, as an older client would lack them. |
| `__wfgWorld.forbid(frame)` (Lua) | Closes one of the game's frames to addons, as the client keeps a friendly nameplate in an instance: it and every game widget under it answer `IsForbidden()` true, and every other method raises `Attempt to access forbidden object from code tainted by an AddOn` when addon code calls it (test and harness code still reach it). The addon's own frames under it stay open. The smoke test runs an instance with a dressed friendly plate closed this way. |
| `get("moves")` | Every call addon code made that moves gold, an item, a mail or an auction (`TakeInboxMoney`, `TakeInboxItem`, `ReturnInboxItem`, `DeleteInboxItem`, `AutoLootMailItem`, `SendMail`, `BuyMerchantItem`, `BuybackItem`, `C_Container.UseContainerItem`, the `C_AuctionHouse` cancel, post, bid and purchase calls), as `{ call, at }`, so a scenario can assert nothing moved. The calls are wrapped at login, a test's own stand-in set before login included; one set after login is not watched. |
| `addChatBubble(text, opts)` | A chat bubble over a speaker's head saying `text`: a frame in `world.bubbles` with one child panel holding nine `TEST-ONLY-ART` textures and the text (`panel.String`), listed by `C_ChatBubbles.GetAllChatBubbles`; CHAT_MSG_SAY fires. `opts.forbidden` makes its `IsForbidden` true (an instance's bubble), `opts.empty` leaves it without a panel, `opts.unkeyed` leaves its text without the `String` key, `opts.event` is the chat event that fires instead of CHAT_MSG_SAY (`"CHAT_MSG_RAID"`). Returns its index. |
| `CreateFont(name)` (Lua, through `addon.eval`) | A font object, as the client's: `SetFont`, `SetTextColor`, `CopyFontObject` and the font getters; named globally, never in `__wfgStub.frames`. A button's `SetNormalFontObject` and `SetDisabledFontObject` put that font object's face and colour on its label (`SetFontString`) at once and again on each `Enable` and `Disable`, as the client does; `SetHighlightFontObject` is only recorded (the stub has no mouse-over font). A game button made by a test has no font objects until it sets them. |
| `world.sentChat` (Lua, through `addon.eval`) | What the addon sent to chat channels through `C_ChatInfo.SendChatMessage`, `{ text, chatType }` each, in order. The old `SendChatMessage` global is not modelled (on Forever it is only a deprecation fallback); a test that needs it defines it. |
| `set("instance", true)` | The player is in an instance: `IsInInstance()` answers `true, "party"` (default `false, "none"`). |

The world's tables are open: `addon.eval("__wfgWorld.units.player.level = 10")`
is fine when no call covers a case. The client's font paths are plain globals,
`STANDARD_TEXT_FONT` and `DAMAGE_TEXT_FONT` (both `Fonts\FRIZQT__.TTF`, the enUS
values); a test that must tell them apart sets one in `env`.

### Input

| Call | Effect |
| --- | --- |
| `click(ref, button = "LeftButton")` | PreClick, OnMouseDown, OnMouseUp, OnClick, PostClick on a frame. |
| `__wfgStub.secureActs(frame, button, down)` (Lua, through `addon.eval`) | Whether a SecureActionButtonTemplate button of the addon's runs its action on that click phase, as the client's SecureActionButton_OnClick decides: the phase must be registered (`RegisterForClicks`), and the `useOnKeyDown` attribute, else the `ActionButtonUseKeyDown` CVar (read with `GetCVarBool`, as SecureActionButton_ShouldUseOnKeyDown reads it: on only when it is `"1"`, which `world.cvars` holds by default), or `pressAndHoldAction` makes the press act and the release do nothing. The stub's own clicks run OnClick whatever the phase. |
| `hover(ref)` / `hover(null)` | The mouse onto a frame (OnEnter, `IsMouseOver`), or off everything (OnLeave). |
| `wheel(ref, delta)`, `key(ref, key)` | OnMouseWheel (on the frame, or the nearest parent that takes the wheel, as in game), OnKeyDown. |
| `drag(ref, point, x, y)` | Drags a frame to a point on the screen and drops it. |
| `type(ref, text)`, `enter(ref)` | An edit box's text (OnTextChanged), and Enter in it (OnEnterPressed). |
| `keys({ shift: true })` | Modifier keys held (`IsShiftKeyDown()`...). |
| `mouse(x, y)` | The cursor at screen pixels (`GetCursorPosition`). |
| `slash("unlock")`, `chat()` | A `/vg` command, and the chat lines the addon printed. |
| `fire(event, ...)`, `update(dt)`, `advance(seconds)` | A raw event, one OnUpdate, or the clock forward (timers and OnUpdates run). |

A frame `ref` is a global name with optional fields (`"Vanguard_player.health"`),
a `ns` path (`"ns.GetModule('Minimap').frame"`) or a widget id from a snapshot.

### Inspecting

| Call | Returns |
| --- | --- |
| `frame(ref)` | A snapshot or null: `{ name, kind, parent, shown, visible, rect: { left, bottom, width, height, right, top }, text, textColor, font, texture, atlas, color, vertexColor, alpha, value, min, max, barColor, checked, enabled, cooldown, scale, strata, level, attributes, mouse, children }`. |
| `frames(predicate)` | Snapshots of every widget passing a Lua predicate on `w`: `frames('w.__kind == "Cooldown" and w:IsVisible()')`. |
| `screen()` | The visible top-level frames the addon made, with rects: for on-screen and overlap checks. A frame the world or test code makes is the game's ("Who owns a frame") and is left out, as it is from `textFit(null)` and the lifecycle footprint. |
| `texts(text)` | Every visible font string reading exactly `text`. |
| `find(pattern)` | The first visible widget whose name or text matches a Lua pattern. |
| `align(ref)` | The alignment audit's near misses under a frame (every shown top-level frame, given nothing): `{ rule, window, a, b, off, at }` each (`scripts/lib/wow-align.lua`). Use a client made with `createAddon({ fontMetrics: true })`, the real font widths with the English as written. |
| `eval(lua)` | Anything else, with `ns` (the addon's namespace) in scope; the first result comes back as JS. |

Rects are screen pixels on a 1920x1080 screen (`addon.eval("__wfgStub.setScreen(2560, 1440)")`
changes it). Text is measured at 6 px per character and 14 px per line.

### Errors

A Lua error throws in JS with the addon file and line it came from, and errors
the addon catches with `ns.Try` land in `ns.errors`. Numbers print as the
game's Lua 5.1 prints them (`3`, not `3.0`), so string assertions match the
game.

Every test is judged on this, with no switch to turn it off. After each test the
setup file fails it if any addon it built left an entry in `ns.errors` (entries
cleared with `ns.ClearErrors` count too), printing each entry's text, count and
stack. A test that causes an error on purpose names it:

- `expectErrors("<whole entry text>")` (from `./helpers.mjs`), or, where a line
  number or a counter varies, a RegExp anchored by `^` and `$` whose only
  variable parts are digit runs (`\d+`).
- `expectErrors` throws for any broader matcher (unanchored, empty or wildcard
  patterns, character classes, groups, alternation, `\w` or `\s`, the `g`, `m`
  and `y` flags, an empty string), so a marker cannot cover a class of errors.
- A marker that matches nothing fails the test too.
- `AURA_FALLBACK` (in `helpers.mjs`) names the deliberate aura-container
  fallback notice (D-06).

### Taint, combat, secret geometry and secret aspects

`scripts/lib/wow-taint.lua` holds the addon to rules the real client enforces and a
line-coverage run can't see. A broken rule is recorded and judged like a caught
error: the test fails unless `expectErrors` names it.

- **Who owns a frame.** A widget made by the addon's files (`Core/`, `Modules/`,
  `Libs/`), or made on one of the addon's frames (a group header's buttons), is the
  addon's. Everything else is the game's: what existed before the addon loaded,
  what the world makes, and what test code makes to stand in for the game.
- **Field writes.** Addon code that stores a field on a game frame is recorded
  (`field write: Modules/X.lua:12 stored the field vgFoo on the game's frame
  ChatFrame1`). Keep that state in `ns.FrameState("vgFoo")[frame]`; a test reads it
  the same way. Replacing a game frame's script with `SetScript` is recorded too
  (`script replaced: ...`): hook it with `HookScript`.
- **Combat lockdown.** In combat, addon code that calls a protected method
  (`Show`, `Hide`, `SetPoint`, `SetSize`, `SetAttribute` and the like) on a
  protected frame is blocked: nothing happens, ADDON_ACTION_BLOCKED fires and the
  call is recorded. Secure templates, the game's protected frames by name
  (`PlayerFrame` and the other unit frames, party and boss frames, compact raid
  and party members, arena frames, `ActionButtonN`, `MultiBar*ButtonN`,
  `PetActionButtonN`, `StanceButtonN`, possess, override and extra action
  buttons; `GAME_PROTECTED` in wow-taint.lua, never a frame the addon made), and
  anything marked with `__wfgStub.protect(frame)` are protected, and so is a
  frame holding one (a bar holding the game's buttons). A nameplate's
  `UnitFrame` is not: the client lets addons hide it in a fight. `ShowUIPanel` and `HideUIPanel` refuse any run with the
  addon's code on the stack, for every frame (the panel manager's
  CheckProtectedFunctionsAllowed), so a button that calls `ToggleWorldMap` or
  the like in a fight fails its test; `PANEL_OPENERS` in helpers.mjs gives the
  game's openers that reach them.
- **Binding and placement calls.** In combat, addon code that calls `SetBinding`,
  `SetBindingSpell`, `SetBindingMacro`, `SetBindingItem`, `SetBindingClick`,
  `SaveBindings`, `LoadBindings`, `PlaceAction`, `C_ActionBar.PutActionInSlot`,
  `C_Spell.PickupSpell` or the `C_ClickBindings` writes (`SetProfileByInfo`,
  `ResetCurrentProfile`, `ExecuteBinding`) is blocked: nothing happens, the call
  answers nothing, ADDON_ACTION_BLOCKED fires and `blocked in combat: ... called
  SetBinding(), which the client refuses addon code in a fight` is recorded. The
  wiki tags `SetBinding` and `PickupSpell` `#nocombat`; the rest follow them
  unverified, and the keybind phases' in-game probe settles them. Game and test
  code are never blocked. A call in tail position (`return SetBinding(...)`)
  reads as the code above it, so call, then return.
- **Secret arguments.** Addon code that passes a secret (a hidden aura instance
  id) to a `C_UnitAuras` call Blizzard documents as `SecretArguments =
  "AllowedWhenUntainted"` gets the client's error (`bad argument #2 to '?' (...
  Secret values are only allowed during untainted execution for this
  argument.)`), and so does asking `GetAuraDataByAuraInstanceID` for an aura
  `C_Secrets.ShouldUnitAuraInstanceBeSecret` calls hidden (`... Auras cannot be
  accessed when secret while tainted by 'Vanguard'`). A `pcall` only hides
  them. Pass a plain id (`ns.PlainNumber`) and ask `ns.AuraInstanceSecret`
  first. Game and test code may do either.
- **Secret geometry** is off unless a test calls `world.secretGeometry`, except for anchoring the client
  made secret (below), which is always on.
- **Secret aspects** (`scripts/lib/wow-aspects.lua`, from the flags in Blizzard's generated API docs). A
  setter the client lets addon code hand a secret (`SetAlpha`, `SetAlphaFromBoolean`, `SetVertexColor`,
  a font string's `SetText` and `SetTextColor`, a status bar's `SetValue`, `SetMinMaxValues` and
  `SetStatusBarColor`, the texture setters) gives the widget that aspect, and from then on the matching
  getter answers the addon's code with a fresh secret (`GetAlpha`, `GetVertexColor`, `GetText`,
  `GetValue`...). Every other widget setter (`SetShown`, `SetPoint`, `SetWidth`, `SetSize`, `SetScale`,
  `SetParent`, `SetFrameLevel`, a button's or edit box's `SetText`, `SetCooldown`...) raises the client's
  error when the addon's code hands it a secret: `Modules/X.lua:12: bad argument #1 to 'SetShown' (Secret
  values are only allowed during untainted execution for this argument.)`, through `pcall` too. Game and
  test code may hand any setter a secret: it gives the aspect (`SetShown` Shown, `SetScale` Scale...) and
  the stub keeps the plain value it hides. `IsVisible`, `GetEffectiveAlpha` and `GetEffectiveScale` are
  secret while the widget or any parent holds the aspect. A secret through a setter with no aspect
  (`SetTexture`, or the game's `SetPoint` and `SetSize`) makes the widget's anchoring secret: its geometry
  getters, and those of whatever anchors to it, answer with secrets until `ClearAllPoints`. Nothing clears
  an aspect. `HasSecretAspect`, `HasAnySecretAspect`, `HasSecretValues` and `IsAnchoringSecret` answer as
  the client does. Only the addon's own code reads secrets back; test and harness code read the plain
  value. `world.holdSecret` and `secretAspects("strict")` plant aspects as the client's own code would. `createAddon({ secretAspects: false })`
  leaves all of this out (the raid bench does, so its sampled instruction counts stay as they were).
- A test that wraps `CreateFrame` in its own Lua marks the wrapper with
  `__wfgStub.transparent[CreateFrame] = true` after defining it, so ownership is
  read from the code that called the wrapper.
- `world.combat(true)` fires PLAYER_REGEN_DISABLED before `InCombatLockdown()`
  turns true, as the client does: a handler there may still touch protected
  frames, and `ns.OutOfCombat` would run at once, so work for after the fight
  goes through `ns.AfterCombat`.

### The blackout run

`scripts/tests/blackout.test.mjs` is the worst case the docs allow, run on purpose: the addon logs in on WoW Forever,
stands in an instance with a party, a target, a focus, a pet, auras and a quest, a fight starts, and every value
Blizzard's API docs say the client can hide from addon code is hidden while a storm runs (every event the addon
listens for with the payload shapes the docs give, three seconds of frames, the mouse over each of its frames, the
fight's end). Nothing is typed by hand:

- `scripts/fixtures/forever-api-docs.json` is the digest of the Forever client's generated docs (every function, event
  and structure with its marks), written by `node scripts/patch-watch.mjs --write` (`scripts/lib/api-docs.mjs` reads the docs).
- `scripts/lib/blackout.mjs` keeps the calls and events the addon's own Lua uses that carry a mark that hides values
  (`SecretReturns`, `SecretWhen...`, `SecretIn...`, `SecretPayloads`, or `ConditionalSecret` on one return): the plan.
  A call the addon starts using is in the plan on its first run. A unit token and anything marked `NeverSecret` stay plain.
- `createAddon({ blackout })` (or `loggedIn(extra, { blackout })`) hands the plan to `scripts/lib/wow-blackout.lua`, which
  wraps each planned call the world has; `__wfgWorld.blackout({ "SecretWhenUnitAuraRestricted" })` turns marks on,
  `{ "all" }` all of them, no list none. Only the addon's own code is answered with secrets, as everywhere in the harness.

One pass hides one mark (so one error cannot hide another's), one hides what the client may hide of its own frames
(`secretGeometry("strict")`, `secretAspects("strict")`), and the last ones hide everything, without and with aura
containers. What a pass gets wrong that a calm pass (nothing hidden) did not is a finding, named by file and function
(`Core/AuraLegacy.lua untouched: attempt to perform boolean test on a secret value`), never by line.
`scripts/tests/blackout-baseline.json` lists the known findings per pass and only shrinks (the baselines check holds it
to the base branch): a new finding fails, and so does a fixed one still listed. Its `unmodelled` list is the planned
calls the world lacks (model one with the `add-game-api` skill and it leaves the list) and `unreached` the planned
calls and events the storm never handed the addon hidden (add what reaches them to the scene); both only shrink too.
`VG_BLACKOUT_WRITE=1 npm run test:slot -- --project lua scripts/tests/blackout.test.mjs` rewrites the file after a
fix and refuses a new line. A finding the game could never produce is fixed by guarding the read anyway
(`ns.IsSecret`, `ns.PlainNumber`): the guard costs nothing where the value is plain. What the run cannot see: a
value the client hides that the docs do not mark, and anything on Retail (the digest is Forever's).

### Argument rules and the game's reference

The stand-ins in `wow-world.lua` were written by hand, and most answer nil where the game raises an error. Two things
hold them to the game.

**The argument rules** need no game. `scripts/lib/arg-rules.mjs` reads what each call takes from the docs' digest
(`scripts/fixtures/forever-api-docs.json`), for every documented call the addon's own Lua names, and
`scripts/lib/wow-args.lua` checks it before the stand-in runs: addon code that leaves a required argument out, or hands
one of the wrong kind, gets the client's own error at its line
(`Modules/X.lua:12: bad argument #2 to '?' (Usage: local schematic = C_TradeSkillUI.GetRecipeSchematic(recipeSpellID, isRecraft [, recipeLevel]))`).
An argument the docs mark nilable or give a default may be left out; a number, text, an id-or-name, a table and a
callback are held to their kind (a numeric text passes for a number and a number for text, as in the client); a type
the rules do not know (a boolean, an enum) is only checked for being there; a hidden value is left to the secret rules.
The rules are WoW Forever's (a Retail world takes none), only the addon's own code is checked, and a `pcall` hides the
error as it does in the game. A stand-in a test's env puts in a ruled call's place is checked from login on. One trap:
a stand-in that ends in `return original(id)` is a tail call, so the original's check sees the addon's line as its
caller; hand every argument on (`return original(id, ...)`). `createAddon({ argRules: false })` leaves the rules out.

**The game's reference** is the game's own answers. With Test mode on, Vanguard makes a reference run about eight
seconds after a login, once for a version on a game build, and on its tab's **Run the reference check** button
(`Core/TestModeReference.lua`, `Core/TestModeMeasures.lua`; out of a fight and outside an instance only). It keeps, in
`VanguardDB.testMode.reference`: which of the calls, events, widget methods and scripts the code names exist (looked
up, never called; the names are the generated `Core/ReferenceNames.lua`, `node scripts/reference-names.mjs --write`),
how a list of read-only calls answer an awkward question (`R.EDGES`, `R.LOCATIONS`, and each read whose first argument
the docs call required, asked with nothing; the kind of each answer, never a value), and what the game measures for a
few texts and a rig of plain frames. To strike a call from the asked list, add it to `STRUCK` in
`scripts/lib/reference-names.mjs` with the reason and write the names again.

`node scripts/game-reference.mjs <Vanguard.lua>` reads the record from the saved file
(`WTF/Account/<account>/SavedVariables/Vanguard.lua`), makes the same run in the test client and lists where the two
differ; `--write` keeps the record as `scripts/fixtures/game-reference.json` and the differences as
`scripts/tests/reference-baseline.json` under the record's name. `scripts/tests/reference.test.mjs` runs the comparison
in the suite: a new difference fails (the test client moved away from the game), and so does a fixed one still listed
(`node scripts/game-reference.mjs --shrink` takes it off). The list only shrinks (the baselines check holds it to the
base branch) until a newer record starts a new one. The record also corrects the argument rules: a call the game
answered when asked with nothing takes nothing, so its arguments are all optional whatever the docs say
(`corrections` in the fixture). Until the first record is read in there is no fixture and the list is empty.

### Wander: random walks

`npm run wander` (`scripts/wander.mjs`, `scripts/lib/wander.mjs`) uses Vanguard the way a restless player would, at
random but repeatably: a seed picks each move among those whose condition holds now, and a step records its choices
(which page, which row, where a drag drops) so it replays without the seed. The moves: open the options window, show a
page, flip a check, choice or slider row on it (a click on the row, as a player's), press Escape, open a window with
`/vg` (setup, fix, what's new, quests, town...), unlock and lock, drag a frame's handle (unlocked, out of a fight),
start and end a fight, hide what the client may hide (the blackout run's `all` with secret geometry, in a fight, in an
instance, so never at the mailbox or the auction house; Forever only), target a mob or clear it, wait, reload (the
saved variables written at logout and carried into a new client, as is a reload the addon asks for), reload into
another language, switch profile, change the screen size, and walk up to or away from the mailbox and the auction
house. The conditions read the addon's state again after every step (`__wanderFacts`), never a model of it.

After each step the walk judges what the error guard judges (`caught` in `scripts/lib/error-guard.mjs`: `ns.errors`,
what `ns.ClearErrors` forgot, the rules the harness saw broken) on the client in use and on one a reload retired, and
an error thrown out of the addon into the walk. The first finding stops it. A failing walk then shrinks (`shrink`):
delta debugging over the steps, then single steps and, on a list of 12 or fewer, pairs (a window opened and shut again
only goes as a pair), replaying each candidate on a new client, until no step can go and it still fails with one of
its errors. A step whose condition fails on a replay, or whose row or frame is gone, is skipped and left out, so a
shrunk case keeps only the steps it needs.

- `npm run wander -- --walks 10 --steps 200` takes ten walks from a seed made from the clock (printed, so a walk can be
  taken again with `--seed n`; walk i takes seed n+i). `--retail` and `--locale deDE` start elsewhere, `--without
  hide,language` leaves moves out to look past a bug already saved, `--budget n` caps a shrink's replays (150) and
  `--no-shrink` prints the walk as it failed. A 200-step walk takes about 20 s on a 4-core machine, a shrink one to
  two minutes. It runs on demand and never on a pull request.
- `--save` writes the shrunk walk to `scripts/tests/wander-cases/seed-<n>.json` with its errors and an `open` line.
  `wander-cases.test.mjs` replays each case: an open one must still fail with the errors it saved (digits may differ,
  so a moved line keeps it), and fails once it no longer does, so the `open` line comes out with the fix and the case
  stays as a test that replays clean. Replace the `open` text with the issue or the reason before committing.
- A false alarm, an error a walk reaches that no player can meet, goes in `scripts/tests/wander-false-alarms.json` as
  `{ "error", "reason" }` (the error text; its digits may differ). The walk takes a named entry off the client, so the
  suite's error guard does not judge it either. Better still, give the move a condition that keeps
  the walk out of that state.
- The suite takes one 40-step walk from a fixed seed, which must end clean and replay to the same steps, finds and
  shrinks a bug it plants (`wander.test.mjs`), tests the shrinker alone (`wander-shrink.test.mjs`) and replays the
  saved cases. A new move goes in `MOVES` with its condition; if it changes what the fixed seed's walk takes, pick a
  seed again that still takes most kinds of move.

### Game windows

`WINDOWS_ENV` (in `helpers.mjs`) defines TEST-ONLY `__window(name)`, a frame shaped like the game's
ButtonFrameTemplate (an art texture marked `TEST-ONLY-ART`, `NineSlice`, `Inset`, `PortraitContainer`,
`CloseButton`, `TitleContainer.TitleText`, `<name>Button1-2`), and makes `MerchantFrame`, `StaticPopup1` and
`MirrorTimerContainer` (the breath bars' container: three unnamed timers with a `StatusBar`, and a `SetupTimer(i)`
that gives the i-th the game's bar texture back). `windowState(addon, name)` reads one back: `{ art, nine, portrait,
insetNine, panel, title, painted }`
(`art` is the marked texture's alpha; `panel` is whether Vanguard painted anything). The `windows-<area>.test.mjs`
files build on them; see `WINDOWS_ENV` and `windowState` in `helpers.mjs`, and [Writing a scenario](#writing-a-scenario) above.

### The frozen surface

`freeze.test.mjs` logs the addon in on WoW Forever and lists three things players and other addons rely on: every
`Module.key` the active profile saves, every word in Core/Slash.lua's `COMMANDS` table, and every function reachable
from the global `Vanguard` table. `frozen-surface.json` holds what earlier releases shipped. Adding a name never
fails; a frozen name that is gone fails until the file lists it under `retired` with its migration or reason
(docs/RELEASING.md, Version policy). `npm run freeze:update` adds today's names and keeps the rest; the release
skill runs it after each release, so a branch doesn't touch the file unless it retires something.

### The Forever snapshot

`snapshot.test.mjs` logs the addon in on WoW Forever, unlocks, locks and plays two seconds, then writes down what
it left: every frame whose name starts with `Vanguard` and every unnamed frame the addon made that is not a
texture or font string, under a label such as `(Button 3 of Vanguard_RaidTools)` (anchors, size, scale, alpha,
strata, level, shown and visible, its own text and the text of its font strings, and the text colour, font and bar
colour the frame itself carries), the game's frames the addon moved, hid, re-parented or
silenced (a game frame, with its parent and its events, whose record differs from what it was before the addon
loaded), each addon frame that listens for events with the events it listens for, and the module list with each
module's state. Numbers are rounded to two decimals, names are sorted, and no time or id
is written, so two runs on any machine give the same file. The test compares the live record with
`forever-snapshot.json` and fails with one line per difference: the frame, the field, what it was and what it is.

It is the fence for the retail work: a change to any of those on Forever shows up here. Textures (path, atlas,
vertex colour) and an unnamed font string's own font and colour are not recorded, so other tests cover them. A
label counts same-kind siblings in creation order, so a sibling added in the middle shows up as added and removed
lines for the ones after it. A pull request that should change nothing on Forever never touches the file.

- `npm run snapshot:update` (`node scripts/tests/snapshot.test.mjs --update`) rewrites the JSON. Read the diff
  before you commit it.
- **A pull request that rewrites `forever-snapshot.json` says why in its body**: which lines moved and which change
  of yours moved them. A rewrite with no reason is a regression waiting to be accepted.
- The test runs in `npm run test:quick` (the `quick` project in `vitest.config.mjs`), not in the `lua` project.

## Conventions

- Names, texts and icons a test makes up carry `TEST-ONLY` so a leak into the
  addon is obvious.
- A case asserts on what the player would see (visible, text, rect, color),
  not on how the addon got there; internal fields (`w.__shown`) are for the
  predicates in `frames()`.
- Coverage of the addon's Lua is enforced (`npm run coverage`, which runs
  every test with coverage on; run it on the branch before its pull request
  merges, since no pull request runs a test in CI: for now CI runs the suite
  only when it is started from the Actions tab): a new feature comes with the
  scenario that exercises it. `npm run test:quick` runs only `smoke.test.mjs`,
  `snapshot.test.mjs` and `freeze.test.mjs` from here.
- `npm run quality` applies to the tests too: every function has a comment
  above it and at most 10 lines of body code.
