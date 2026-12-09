# Design: making players' lives easier, and lining things up (ADR)

A decision record for what Vanguard should do next for the people who play with it, and for the alignment problems Cliff still sees. Written 2026-12-09 against `main` at `8f9caba` (0.9.17), three days before 1.0.0. Cliff asked: "i want my addon to make player's lives easier. Please research potential solutions to players problems and come up with an adr. In addition, i still feel like alignment is an issue in areas."

Research only: nothing here is built. A line marked [forum] comes from a WoW Forever forum thread (links in §9); [guide] from a guide or news site; [harness] from a scan of the addon's own frames in the headless client (§4); [in game] from Cliff's screenshots of 12-08 and 12-09; [inferred] is reasoning. Following the project's rule, no other addon or product is named here; where a post names one, it is described by what it does.

## 1. Status

- **Status:** Decided. Cliff took every recommendation in §7 (D1 to D8) on 2026-12-09 (decision card). A1 to A3 are built on PR #952 and go into 1.0.0 (Cliff, 2026-12-09, changing D2) (the alignment test, `scripts/tests/alignment.test.mjs`, with its baseline down from 103 lines to 2; the raid grid snap is left out because it runs on the secure path); E1 and E3 to one PR for 1.0.x after the 1.0.0 cut; E2, E4 and E5 to 1.1, after the Discord poll (D8).
- **Deciders:** Cliff.
- **Order of concern:** stability and safety, then polish, then features. Alignment (§4, §5) is polish and comes first.
- **Target:** 1.0.0 cuts Friday 2026-12-11 with the look frozen. The alignment test and the pixel fixes go into 1.0.0 (D1, and D2 as changed in §7); the features for 1.1 (early January), apart from the raid checks, which D4 offers as 1.0.x because raids opened on 12-09.
- **Builds on, not repeats:** the October QoL research (`/mnt/project-files/research/qol-improvements/`), whose picks are now all built (chat filter, sell list, dungeon card, Stack and Max, alt overview, mail Take all, bulk abandon), and the 12-07 competitor rating, whose open gaps were controller support, a tracked-aura tool and measured performance.

## 2. What players struggle with

Six weeks after launch, the Forever forums are mostly about game rules (layering, tagging, corpse runs, training costs), which no addon can change (§8). The addon-shaped complaints cluster into eight problems.

| # | Problem | Evidence | Vanguard today |
|---|---|---|---|
| P1 | **Everything is too big**, and the game's UI scale only goes down to 65%, which is barely smaller than off | "Everything is too big", "a ton of wasted space" [forum, 10-01, 3 likes]; UI scale broken, can't go smaller [forum, 10-09, 11 likes]; the 65% floor again [forum bug report, 12-06] | Setup's screen step and **Pixel-perfect** scale go below the game's floor. Only reachable through `/vg setup` |
| P2 | **Game windows are so big only one fits**; the map and quest log share half the screen | "so large you can't have more than one open at a time" [forum, 11-09]; "I just want a quest log" [forum, 10-01]; a window-move addon is #1 on a beginners' list [guide, 11-05] | Windows can be dragged; Vanguard's own quest log is separate. **No window size control** |
| P3 | **Where do I level next?** Zone order is unclear and players hit level dead zones | "Nowhere does it tell you to go to Darkshore at level 11"; "a weird deadzone of exp" [forum, 12-03]; levelling-route addons are among the most downloaded [guide, 11-05] | Quest guidance (New mark, quest-start pins, arrow) from client data. **Nothing says which zones fit your level** |
| P4 | **Raid and dungeon prep** without a journal: what to bring, resistances, attunement | Raids opened 12-09; guides list consumables, fire resistance for one raid, an attunement item, class reagents, repair gold [guide]; a dungeon-journal addon is #2 on the beginners' list [guide, 11-05] | Instance prep's card at the door (ammo, shards, reagents), the dungeon card. **No raid list: resistance, attunement, flask and food** |
| P5 | **Grouping without a dungeon finder**: the game's list shows only name, class, level and role, with no filters; chat channels are hard to read | [guide, Icy Veins]; LFG addons are a busy category [guide] | **Group board** reads chat. It does not read the game's own list |
| P6 | **Important buffs get hidden or lost**: consolidated buffs hide totems and auras; procs can't be tracked since the aura addon era ended | Consolidate buffs suggestion [forum, 10-12]; "show me procs, buffs etc." [forum, 11-09, 4 likes]; buffs hidden from addons in combat [forum, 11-12, 7 likes] | Your buffs and debuffs, Cooldown Manager additions. **No keep-visible list**; the tracked-aura tool is planned for 1.1 |
| P7 | **Small chores the game makes clunky**: can't equip in combat so an item lands in the bags; mailboxes hard to find in cities; the mail itself clunky | [forum, 11-12: "Mail system is clunky, mailboxes hard to find"; equip in combat, 2 likes] | Mail tools, vendor memory with places. **Nothing remembers where the mailbox or bank is; nothing equips after the fight** |
| P8 | **Hidden rules and confusing breakage**: more addon limits came after beta and "there's no public list of what's restricted" | [forum, 11-12, 7 likes]; addon overload threads: players drop addons after breakage and clutter [forum, 11-30, 12-03] | `/vg status` lists the game's restrictions; `/vg errors`. **In play, nothing says why a number went blank** |

Two findings matter more than any single row:

1. **Much of what players ask for is already in Vanguard, and they can't see it.** P1's fix (Pixel-perfect below 65%) is on one step of a wizard most players run once. The flight timer, the New mark on Forever quests, quest XP in the dialog, Take all, bulk abandon, the separate quest log and vendor-price protection at the auction house all answer posts made after launch. Discoverability is the cheapest win (§6, E1).
2. **Demand evidence is thin and second-hand.** Few posts get more than ten likes; Reddit and CurseForge comments gave nothing usable (Vanguard's own page has 753 downloads and no comments). The ranking in §6 is judgement on that evidence, not measurement. Cliff's Discord is the best place to confirm it (D8).

## 3. Decision drivers

- Fix what players hit every session before what they hit once.
- Use only the client's data and the player's own play: no third-party route, boss or loot databases (licence, and the "Questing: client data only" rule).
- Nothing protected in combat, nothing secret read (CLAUDE.md game rules). Several ideas below are bounded by these, and say how.
- Every action gets a control in its window (UI first).
- The look is frozen for 1.0.0. Pixel-level fixes that move nothing else are polish; anything that changes how a window looks is 1.1.

## 4. Alignment: what is off, measured

Cliff's sense that alignment is still off is right, and the reason it keeps coming back is that nothing measures it. Text fit has a test with a list that only shrinks (`scripts/tests/textfit.test.mjs`); alignment has none, so every hunt fixes misses by eye and new ones arrive with the next change.

**Method.** A one-off scan in the headless client (not committed; kept with this ADR in `/mnt/project-files/player-needs-adr/align-audit/`) opened the 47 preview scenes plus every options page (67 in all), collected what draws (controls, the ink of each text, bars) and reported near misses: things side by side whose centres differ by 0.75 to 4 pixels, things stacked whose left edges differ by that much, runs of three same-sized controls whose gaps differ, and, for Vanguard's own windows, controls that sit off the 4-unit grid the style guide promises (`docs/design/STYLE-GUIDE.md`, Alignment and spacing). It counts only close kin (a shared parent at most three levels up), so a nav button and a page row are never compared. Game windows were not scanned: the harness only approximates their layout.

**What it found [harness].** 51 raw findings, about 20 real once bar fills (a heal prediction starts where health ends, on purpose) are dropped:

| Where | Miss | How it shows |
|---|---|---|
| Options, every page (13 of 20 scanned) | The page title sits 2 px left of the tab strip under it | Also in Cliff's 12-09 shot of Town and gear [in game] |
| Options rows | The changed-setting reset arrow sits 4 units left of the row, outside the card's padding | In the same shot, by "Boat and zeppelin timer" [in game] |
| Options dropdowns (Bars and bags, Combat tools) | The open list sits 1 px right of its button | |
| Click casting page | Binding rows' buttons 2 px out of column with their labels; the add button 4 px off its section heading; list rows 4 px off | |
| Combat tools page | Two buttons 3 px out of column | |
| Action bar 1 | Buttons creep: by button 7 the slot sits 1.1 units off where 40-unit steps would put it, so some gaps are a pixel wider than others | Each button snaps to pixels on its own instead of the bar snapping once [inferred] |
| Auction Posting | "2 · 1 undercut" sits 2 px off the centre of "Cancel next undercut" on the same line | |
| Quest tracker | Gaps between quests are 4 and 6 units in one column | |
| Menu strip | A bag slot and its free count 1.5 px off centre | |
| Keep stocked window | The drop slot 4 px out of line with Clear | |
| Raid tools bar | Buttons 2 px out of column | |
| 20-player raid | Tile 19's health bar 3 to 3.7 px off tiles 18 and 20 | |
| Target of target | The power bar starts 4 px left of its percent | May be the inset on purpose; check |

**The grid [harness].** Counting controls whose left or top inset from their window is 1 to 3 units off a multiple of 4: options 48 of 68, quest log 11 of 13, setup 9 of 14, Keep stocked 9 of 13, the menu strip 15 of 15. Most come from sizes, not offsets: buttons 22 units tall and windows of odd heights put every footer anchored to the bottom off the grid, however clean its offset.

**Raw numbers in the code.** Of 1,223 `SetPoint` calls in `Core/` and `Modules/`, 326 take a `T.SPACE` step and 157 take a typed non-zero number; about 96 of those are off the 4, 8, 12, 16, 24 scale (2 appears 47 times, 3 seventeen, 1 sixteen, then 6, 5, 10, 18, 22). Each is a place where two neighbours can drift apart.

**What Cliff's screenshots show that the scan can't [in game].** Above the target's banner, the two rows of aura icons start at different x and their timers draw over the icons; the target of target's bar does not line up with the top of the target's banner; party tiles put their role and buff icons in different corners from tile to tile; the options "reload" tag floats in the middle of its row instead of beside its label or its switch. (The 25-player raid over the player banner, also in those shots, was fixed in #949.)

**Root causes.**

1. No check: misses are found by eye, so they return.
2. Offsets typed by hand instead of taken from the spacing scale.
3. Sizes off the grid, so bottom- and right-anchored parts land off it.
4. Pixel snapping per element instead of per row (the action bar creep).
5. Game windows keep the game's own offsets (known since 12-04; #919 fixed the worst seams).

## 5. Alignment options

- **A1 An alignment test (recommended, 1.0.1).** Turn the scan into `scripts/tests/alignment.test.mjs` with `scripts/lib/wow-align.lua` beside `wow-textfit.lua`: the same four rules, run on the same scenes, with an `alignment-baseline.json` that only shrinks, exactly as text fit works. New misses fail the suite; old ones are a to-do list. Medium effort (two days with tests, the scan already works). This is what stops the feeling that alignment is never done.
- **A2 Fix the measured misses (1.0.1).** The table in §4 plus the four in-game ones, each a nudge that moves nothing else. Small to medium; most are one anchor each. The aura rows and the target of target belong to the HUD layouts, so they need an in-game look after the fix.
- **A3 Snap rows once (1.0.1).** Action bars, aura rows and raid grids snap the row's start to a pixel and step by whole pixels, instead of snapping each button. Small, contained to the row builders.
- **A4 Put sizes on the grid (1.1).** Button heights 24 (not 22), row heights and window heights multiples of 4, and the 96 off-scale offsets moved onto `T.SPACE`. Medium to large and visible everywhere, so it waits for the look to thaw.
- **A5 Leave it to hunts.** No test, keep fixing by eye. Cheapest now; the same complaint returns.

## 6. Options for players, ranked

Impact is how many players hit the problem and how often (from §2); effort is S (a day or less), M (a few days), L (a week or more). All are original code on client data.

| Rank | Option | Problem | Impact | Effort | Risk and limits | When |
|---|---|---|---|---|---|---|
| E1 | **Fix-it page**: a "Common problems" card on the General page and the last setup step, each line a player problem in their words with the one switch or button that fixes it ("Everything is too big" → Fit my screen; "I want a quest log on its own" → Vanguard's quest log; "Where's the flight time?" → Flight timer). Also reachable from `/vg help` | P1, P2, P7, P8 and everything already built | High | S | None; only player text through `L[]` | 1.0.x (words and a card on an existing page; [DECIDE] D3 if that counts as a look change) |
| E2 | **Fit my screen** outside setup: one button on General that applies the screen preset or Pixel-perfect for the screen it detects, and a **Window size** slider under Game windows that scales the game's big windows (character, spellbook, talents, map) together, out of combat | P1, P2 | High | M | Scaling a game window: `SetScale` out of combat only, through `ns.OutOfCombat`; never a field on the game's frame (`ns.FrameState`). Which windows refuse it in combat needs a check [in game] | 1.1 |
| E3 | **Raid ready list**: grow Instance prep's door card into a raid list: resistance against the raid's school (the client's own resistance figure), the attunement item in bags, a flask or elixir and food buff, durability, class reagents, repair gold. Out of combat only | P4 | High this month | M | Reads the player's own auras out of combat only; item ids for attunement items are game facts, not a database. Raids opened 12-09 | 1.0.x if D4 says so, else 1.1 |
| E4 | **Where to level**: a card in the quest log listing the zones that fit your level (from the client's map level ranges), how many of your quests and quest-start pins are in each, and the flight point or boat that gets you there if Vanguard has seen it | P3 | High | M | Only if the Forever client gives map level ranges; `/vg questdata`-style probe first. No route data from anyone else | 1.1 |
| E5 | **Keep visible**: a short list of buffs that never hide (totems, auras, shields, chosen procs), shown on the buff row in the game's own aura containers | P6 | Medium-high | M | Bounded by secret auras in instanced combat: names known out of combat, shown by the client's containers in it. This is the 1.1 tracked-aura tool | 1.1 |
| E6 | **Places you've used**: remember where you opened a mailbox, bank, auction house, flight master and trainer (your own position at the moment the window opened), and offer the nearest one on the map and the arrow | P7 | Medium | S-M | The player's own play only; nothing sent anywhere | 1.1 |
| E7 | **Equip after the fight**: an item you try to wear in combat is held and put on when the fight ends, with a chat line; Escape or a second click lets it go | P7 | Medium | S | Whether the client allows the equip call from the fight-end event without a fresh press is unknown [in game]; if not, the fallback is a one-click "Wear it now" prompt after the fight | 1.1, behind the check |
| E8 | **Why is it blank?**: when the game turns on a restriction (combat, encounter), a small mark on the frames it affects, whose tooltip says in plain words what the game hides right now and that it comes back after the fight | P8 | Medium | S | Reads the restriction state Vanguard already reads for `/vg status` | 1.1 |
| E9 | **The game's group list on the board**: read the game's own Looking for Group list into the group board, with filters for role, level and dungeon | P5 | Medium | M | Only what the list API gives on Forever; probe first | 1.1 |
| E10 | **Controller support** | competitor gap; the game ships gamepad fixes | Medium, growing | L | Already planned for 1.1 | 1.1 |
| E11 | **Publish performance numbers**: `/vg perf` and memory measured on Cliff's client, written on the site | P8 (trust) | Medium | S | Needs one in-game run | Any time |

**Not recommended:** a levelling route guide (on hold by Cliff's call, and every source for routes is someone else's data), a dungeon or boss journal (third-party data), anything that changes loot, tagging or layering (game rules).

**Recommended set:** A1, A2 and A3 in 1.0.1 (the alignment test first, so the fixes stay fixed), E1 and E3 as soon as 1.0.0 is out, then E2, E4, E5 in 1.1, with E6 to E9 as small follow-ups that ride along with the next PR in their area.

## 7. Decisions for Cliff

All eight were decided on 2026-12-09: Cliff took the recommended choice on each. Later the same day Cliff moved D2 to Before 1.0.0, once stabilization shipped in 1.0.0.

- **D1 Alignment test in the suite?** Yes, with a baseline that only shrinks (**recommended**) / No, keep fixing by eye.
- **D2 When do the pixel fixes land?** 1.0.1, the week after 1.0.0 (**recommended**: they move nothing else, but the look is frozen for Friday) / Before 1.0.0 / With A4 in 1.1.
- **D3 Fix-it page (E1) in 1.0.x?** Yes, as a card on General and the last setup step (**recommended**) / 1.1 / No.
- **D4 Raid ready list (E3) now?** 1.0.x, while raid week is on (**recommended**) / 1.1.
- **D5 Window size for game windows (E2)?** One slider for all big windows (**recommended**: one setting, nothing to learn) / One per window / No.
- **D6 Where to level (E4)?** Build if the client has map level ranges (**recommended**) / No: it is close to the levelling guide you put on hold.
- **D7 Equip after the fight (E7)?** Build behind the in-game check (**recommended**) / No.
- **D8 Ask the Discord first?** Post the §6 list as a poll before building 1.1 (**recommended**: the forum evidence is thin) / Build on this ranking.

## 8. Not addable (don't plan)

Layering and shared tagging; corpse runs and graveyards; meeting stone summons; flight paths and training costs; the chat rate limit and manual guild invites; multi-looting overlapping corpses; hidden respawn timers; addons sending chat or copying to the clipboard without a press; the combat log closed to addons. Players raise these most [forum]. Vanguard's Fix-it page (E1) may say which are game rules, so players stop looking for an addon that can't exist.

## 9. Sources

- Forum, WoW Forever General Discussion and Bug Report: [death by a thousand cuts](https://us.forums.blizzard.com/en/wow/t/forever-is-heading-toward-death-by-a-thousand-cuts/2412607) (11-12); [please stop killing addons](https://us.forums.blizzard.com/en/wow/t/please-stop-killing-addons/2407409) (11-09); [addons ruined the playerbase](https://us.forums.blizzard.com/en/wow/t/addons-absolutely-ruined-the-playerbase/2437964) (12-03); [deleted all my addons](https://us.forums.blizzard.com/en/wow/t/i-deleted-all-my-addons-and-finally-started-having-fun/2433606) (11-30); [new UI is awful](https://us.forums.blizzard.com/en/wow/t/new-ui-is-awful/2367767) (10-01); [fix UI scaling](https://us.forums.blizzard.com/en/wow/t/fix-ui-scaling/2376784) (10-09); ["use UI scale" too restrictive](https://us.forums.blizzard.com/en/wow/t/use-ui-scale-too-restrictive/2441747) (12-06); [consolidate buffs](https://us.forums.blizzard.com/en/wow/t/quality-of-life-suggestion-for-the-consolidate-buffs-ui/2380363) (10-12); [recommended QoL changes](https://us.forums.blizzard.com/en/wow/t/recommended-qol-changes-for-wow-forever-that-help-the-game/2391617) (10-25); [more modern QoL](https://us.forums.blizzard.com/en/wow/t/i-think-i-was-expecting-some-more-modern-qol-with-the-old-world-backdrop/2442326) (12-07); [changes we need](https://eu.forums.blizzard.com/en/wow/t/changes-in-wow-forever-that-we-need-right-now/648441) (12-05).
- Guides and news: [Icy Veins, no dungeon finder](https://www.icy-veins.com/wow-forever/news/no-dungeon-finder-in-wow-forever/); [Icy Veins, pre-raid checklist](https://www.icy-veins.com/wow-forever/news/gear-gold-and-consumables-your-ultimate-wow-forever-pre-raid-checklist/); [Icy Veins, issues after launch](https://www.icy-veins.com/wow-forever/news/blizzard-is-already-working-on-a-few-issues-left-after-wow-forevers-launch/); [Mobalytics, top 10 for beginners](https://mobalytics.gg/wow-forever/guides/top-10-addons-for-wow-forever-for-beginners-redcloud) (11-05); [CurseForge blog, useful Forever list](https://blog.curseforge.com/wow-forever-usefull-addon-list/).
- The addon: README.md and `docs/features/*.md` at `8f9caba`; the scan in `/mnt/project-files/player-needs-adr/align-audit/`; Cliff's in-game screenshots of 12-08 and 12-09 (project uploads).
