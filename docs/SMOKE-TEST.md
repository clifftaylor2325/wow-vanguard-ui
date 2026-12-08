# Vanguard smoke test (for the owner)

The in-game checklist for Vanguard on WoW Forever (and Retail where a step says so). Every "Expect" line is what the code intends, read from the source when the step was written. What has really been seen lives beside it in [smoke-results.json](smoke-results.json): one entry per step and Vanguard version, with the date, `pass`, `fail`, `partial` or `skip`, and a note of what was seen. A step with no entry for a version has not been recorded for it, which is not the same as untried. A step that fails is the useful result: it tells us what to fix. A release refuses to publish while a step its changelog names has no entry for that version (`scripts/release-local.mjs`).

Written against the Forever client build 1.60.1.70170 (the Blizzard UI source the code was checked against). `/vg status` prints the build you are really on.

Things to know before you start:

- The checklist changes your saved settings (a throwaway profile, `/vg reset all`). Use a spare character, or run `/vg export` first and keep the string.
- Steps that need other players (party, raid, main tank, ready check) or an instance are marked "if you can". Do not block the report on them.
- Quote chat lines as they appear; a missing or different line is a finding.

## Run the probe first (one page, about ten minutes)

One command asks the client every open question the research left and writes the answers down. Nothing in it changes a setting or the game. Do it before anything else in this file, and again after a game patch.

1. Get ready, out of combat: stand in a town, have a quest in your log and super-track it (click its tracker), and target a mob or a critter (a training dummy is fine).
2. Type `/vg probe`. A copy box opens; press Ctrl+C and paste it whole. Chat says `Probe done: N present, N missing, N errors`. If the box is empty or a Lua error shows, paste `/vg errors` too. `/vg probe chat` also prints every line to chat.
3. Round trip, in two goes. Type `/reload`, then `/vg probe` again: the `earlier run:` line under SavedVariables says `from an earlier session` with `#1`. Then quit the game to the desktop (not just the character screen), start it, and run `/vg probe` once more: the same line says `#2` or higher. If it says `none saved`, SavedVariables did not survive; say which of the two goes failed.
4. In a fight: type `/vg probe fight`, pull any mob, and let it finish (a boss pull or a dungeon is best; if you can, do one in the open world, one in a dungeon and one in a battleground). Chat says `Probe: the fight report is ready`. Type `/vg probe last` and paste the box: it holds the last out-of-combat report and the fight reads taken as the fight starts and three seconds in.
5. In an instance if you can: stand at the entrance, out of combat, and run `/vg probe` once more, so the restriction states and `C_Secrets` lines are on record for a dungeon.
6. If you have a minute: set a map waypoint (`/way`) or super-track a quest on another zone's map and run `/vg probe` again, so the navigation lines show a distance and a next waypoint.

**Probe rows for the polish batch (session 0, about 15 minutes).**

These rows answer what the quest windows, raid marks, group frames and bars wait on. They are the report's "Quest and map reads", "Party, marks and bosses" and "Bars and strips" sections. [Needs in game: everything these rows print.]

1. In town: open the quest log and click a quest in it, talk to a flight master so the flight map opens, and close it. Untick the game's "Show numbers for cooldowns" box in its options, use a spell with a cooldown, and watch a faction on the reputation bar. Type `/vg probe` and paste the box. Expect: under Quest and map reads, `asked about: done quest <id>, selected quest <id>`, the two completed flags, the money, group size, failed and repeatable lines, and `last flight map: system number <n>, TaxiFrame shown` (or FlightMapFrame); under Bars and strips, the three `GetCVarDefault` lines, two `GetQuestLogRewardXP` lines (compare each number with the quest log's reward), the `bar button cooldown:` line, and `watched faction:` with its thresholds. Say whether Vanguard's bar buttons showed the countdown numbers with the box unticked.
2. In a dungeon with a party, out of combat: put a raid mark on a mob, target it, and type `/vg probe`. Expect under Party, marks and bosses: `in combat: false`, `UnitHealth(party1)` and `UnitHealthMissing(party1)` as a number or `hidden (<type>)`, and `GetRaidTargetIndex(target)` as a number or hidden.
3. Mid-pull, on trash: type `/vg probe`. Chat says `Probe: party, mark and boss reads taken in this fight.` Do it again just after pulling a boss.
4. After the fights: type `/vg probe last` and paste the box. Expect the report, then one `== In a fight (/vg probe), <time>` block per fight run, each with `in combat: true` and the same rows; after the boss pull `UnitExists(boss1)` reads true or false.
5. If you can, in a battleground: type `/vg probe` once inside. Expect `UnitHealth(raid2)` as a number, hidden, or an error line (an error is a raid-frames bug to report).

After the first run (2026-10-19, results in the project's `research/probe/probe-2026-10-19.md`), these are still open, in this order: step 3 (the round trip), step 4 (a fight with a mob targeted, for threat), step 5 (a dungeon), step 6 with a quest in another zone, and one run with a profession window open (the craft queue's recipe list was empty with it closed).

What each part of the report answers (read the section title in the box):

| Section | Question |
| --- | --- |
| SavedVariables round trip | Do saved settings survive a reload and a full exit on this build? |
| New-quest flag | Does the client flag quests new in Forever (the New mark and pins depend on it)? |
| Threat secrecy | Are threat values hidden, in the open world and in a pull (issue #215)? |
| Group listing | Does `C_LFGList` exist and answer, and is the group finder or raid list switched on? |
| Secure paging | Do secure snippets and a bar-paging state driver work on this build? |
| Realm and name format | What do the realm, ruleset and `Name-Realm` forms look like (`/vg realm`'s key)? |
| Game rules and seasons | What do `C_GameRules` and `C_Seasons` say? |
| Colour-blind mode CVars | Do the `colorblindMode` and `colorblindSimulator` CVars exist on Forever, and what do they read with the game's colour-blind mode off and on? (Safer colours follows `colorblindMode`; run once with the mode on, in the game's accessibility options.) |
| C_Secrets predicates | Which of the 27 predicates exist, and what they say out of combat and in the fight |
| Restrictions and lockdown | The six add-on restriction states and the chat lockdown flags |
| Navigation | Does `C_Navigation` give a distance and a next waypoint for the quest arrow? |
| Key setup spells | Does every key setup layout's spell ID name the spell it should (a `nil` name is an ID to fix)? One run on a character of any class checks all nine classes |
| Key bindings | Every bound command with its keys: on a fresh install, the game's default key map (key setup's pre-picks wait for it) |
| Action slots and stances | What each action slot holds (a new character's starter buttons) and the stance bar's forms in order (which button each stance key presses) |
| Undocumented on Forever | The roll tracker's old `C_LootHistory` reads (now replaced by the documented encounter calls), the craft queue's recipe and cooldown reads, and three new widget methods |

The report is also saved in `WTF\Account\<account>\SavedVariables\Vanguard.lua` under `probe`, so it can be read from the file if the chat is lost.

## Run order by crash risk

If time is short, do these first and stop after any step that throws a Lua error (paste the report block):

1. 1.1 to 1.4: install, first login, `/vg status` (read the real build from its client line) and `/vg errors` (its header has the interface number; put it in `Vanguard.toc` as the matching `## Interface` value before packaging).
2. 7 and 3.3: combat with auras, cast bars, nameplates and unlocked frames.
3. 9.4 and 14.9.5: open the auction house, then Post from the Posting tab. Run `/vg errors` right after.
4. 14: each skinned game window, opened once in combat and once out of it.
5. Everything else, in section order.
6. On Retail: 34.1 first (a login error stops the run), then 34.6 and 34.14 (a key and a raid pull), then the rest of 34.

## Core path (the 1.0 gate)

The steps every player meets, picked by how many players hit them rather than by area: what 1.0.0 promises was seen working. A major release (1.0.0, 2.0.0) refuses to publish until every step below has a `pass` for that version in [smoke-results.json](smoke-results.json) (`scripts/release-local.mjs`); `fail`, `partial` and `skip` all block. A step that can't pass for a good reason leaves this list in a commit that says why, and goes under Known issues in README.md. Other releases name their own steps in their changelog section, as before.

Run the sessions in order; within a session, top to bottom. Each line is a step below in this file, with its full Do and Expect. End every session with `/vg errors` and `/vg report`: an error there counts against every step of that session.

**Session 1: setup, options, moving frames and profiles (solo, in a town, about 45 minutes)**

- `1.2b` What's new after an update
- `1.3` Status
- `1.4` No errors yet
- `1.5` Memory over a minute
- `1.5a` Frame rate check
- `2.1` Every options page
- `2.1f` The options window's height, search and changed dots
- `2.1h` The fold on Raid frames
- `2.1d` Escape closes Vanguard's panels
- `2.2` The wizard, start to finish
- `2.2a` The role layouts look different
- `33.1084` One-click setup: Use recommended for my role
- `3.1` Unlock
- `3.2` Drag two frames and keep them
- `3.3` Combat while unlocked
- `3.4` Edit Mode
- `3.5` Reset
- `3.7` Exit without saving
- `4.1` Switch profile
- `4.3` Export
- `4.2` Import garbage
- `4.8` Reset asks first and keeps a copy
- `12.1` The Vanguard button
- `12.2` The game's own buttons still work
- `13.2` Every button works
- `4.7` Lost settings come back

**Session 2: questing and fighting (solo, open world, about 45 minutes)**

- `7.1` Target and focus auras
- `7.2` Cast bars
- `7.2i` Unit frames act like the game's: tooltips, tapped grey, Ghost, raid marks, quiet threat
- `7.2o` Unit frame sizes (A3-1)
- `7.2p` Health and power text formats (A3-1)
- `7.2q` Incoming heals, shields and status marks on the unit frames (A3-1)
- `7.3` Nameplates in a pull
- `7.3b` Your debuffs on a plate drawn mid-fight
- `7.5` Enemy nameplates (#377)
- `33.390` Nameplate aura icons in the open world (Forever)
- `33.390a` Nameplate aura rows the game holds back in a fight (Forever)
- `8.1` Quest dialog
- `8.3` Quest log
- `8.4` Quest tracker overflow
- `8.4a` Quest arrow
- `8.5` Levelling helpers
- `33.387` Quest item buttons in a fight (Forever)
- `10.3` Bar 1 pages with stances and forms
- `33.346` No empty stance boxes for a class with no forms (both)
- `10.4` Keybind mode on the action bars
- `9.1` Bag search
- `9.2` Merchant repair and sell
- `9.2a` Sell list, sell all and bulk buy
- `9.3` Trainer: Train all
- `15.6c` Chat windows
- `15.6e` Chat tabs
- `33.386` Close this tab on a Trade tab leaves it to the game's menu (Forever)

**Session 3: town services, click casting and the game's windows (solo, about 40 minutes)**

- `9.4` Lists and Posting tabs at the auction house
- `9.4a` Typing a price on the Posting tab
- `9.4b` The scan countdown, a refused scan, and deals kept through the mailbox
- `14.14.2` Mail window
- `2.3` The healing layout
- `6.4` Preview the party and raid frames alone
- `10.1` Make a binding
- `10.2` Use it
- `10.1h` Starter layouts on a low-level character, Undo and the better spells
- `14.1` Switches
- `14.4.2` Edit Mode
- `14.8.3` Inside the character pane
- `14.14.3` Quest and gossip windows
- `14.14.7` Spellbook and talents
- `14.10` Moving game windows
- `22.1` Bar notice and swap
- `18.1` Other addons
- `18.4b` With OpenMap installed

**Dungeon: one five-player run with party frames and nameplates on**

- `6.1` Party frames (if you can)
- `6.2b` Raid tiles in a fight: missing health, the tooltip, summons
- `33.344` Theme change with closed plate auras in a dungeon (Forever)
- `7.4` Nameplates in a crowd
- `7.6` Fight recap
- `28.1b` The glow in a dungeon fight
- `24.1` The dungeon card on the Instance prep checklist
- `15.6d` Chat while the game hides it (instanced fights)

After the first raid night, steps 6.2, 6.2a and 6.3 (raid frames, raid indicators and main tank tiles in a raid) join this list. Until then they are not part of the gate, so 1.0.0 can ship before Forever's raids open; the release after that raid night records them.

## Report block

For every failed step, paste all of this (steps below say "If it fails, paste:" for anything extra):

1. The step id (for example `3.3`).
2. The whole output of `/vg status`. Today it is eight lines: the version, profile and module count; the skinned, painted and waiting-on-combat counts; the client line (`Client WoW Forever`, the build, `auras on the engine` or `auras on the fallback`, `aura values readable` or `hidden right now`, and whether secure snippets work); a `Client has: ... lacks: ...` line; a `Game restrictions: none` (or the kinds that are on) line; the `UI scale ... text ... chat ...` line; a `Game fonts: ...` line; and a `Game windows: ...` line.
3. The `/vg errors` result: either `No errors caught this session.` in chat, or a copy window (text selected, Ctrl+C works) with a header with the version, interface number and error count, the client line, and each error with `(xN)` and its stack lines.
4. A screenshot (Print Screen; the files land in the game's Screenshots folder).

Shortcut: `/vg report` puts items 2 and 3 in one box, selected for copying (`### Vanguard report v1 ###` to `### end ###`): the version, interface number, profile and module count; the client, `Client has / lacks`, `Game restrictions` and `UI scale` lines; the screen size, the modules turned off, the skins, what was left off and the error count; then each caught error as `[i] ...  (xN)` with its stack lines. It has no skinned, painted, game fonts or game windows lines; those are only in `/vg status`. Press Ctrl+C and paste it whole; it is the same block the feedback form on vanguardui.com reads. `/vg feedback` (or Report a bug on the Feedback page in `/vg`, the last page in the list) goes one further: it asks the form's own questions in game and makes one block, the report inside it, that fills the form when pasted into it.

## 1. Install and first login

### 1.1 Link the addon

- Do: in a clone of the repository run `npm run link:wow -- --wow "<folder that has Interface/AddOns>"`, then `npm run link:wow -- --status`. (Or unzip a release into `Interface/AddOns/` and skip this step.)
- Expect: a message ending `/reload in game.`, and `--status` reporting the link. If a real Vanguard folder is already there, the message is `... is an installed copy. Add --replace to move it aside and link this clone.`
- If it fails, paste: the whole terminal output of both commands.

### 1.1a Slash commands in any capitalisation

- Do: type `/vg` with nothing after it, then `/vg disable actionbars` (then `/vg enable actionbars`), then `/vg skins SomeAddon maybe`.
- Expect: `/vg` opens (or closes) the options window; the module is found whatever the case and the chat line names it as it is spelled in `/vg modules`; the skins line answers `No skin called SomeAddon. /vg skins lists them.` and changes nothing. [Needs in-game check: the bare `/vg` still opens the window now that it runs under the error guard.]
- If it fails, paste: `/vg errors`.

### 1.2 First login opens the setup wizard

- Do: at character select open AddOns and tick Vanguard, then log in on an account that has never run it (or delete both `WTF/Account/<account>/SavedVariables/Vanguard.lua` and the character's `WTF/Account/<account>/<realm>/<character>/SavedVariables/Vanguard.lua` first; deleting only the account's file is the settings-loss check in 4.7).
- Expect: the setup wizard opens by itself with the caption `Step 1 of 9 · Layout` and Keep my current layout picked; the layout for your role says `your role`. If you log in during combat it waits and says `Setup opens when combat ends.`
- If it fails, paste: the Report block.

### 1.2a Closing early, Skip, and a new character

- Do: on that first login, close the wizard with the X, then `/reload`. Then click **Skip setup** and `/reload` again. Then `/vg setup` and click through to Done. Then log in on a character that has never run Vanguard, pick **A profile of its own**, Next, pick Centered: healing, Next, and finish. Log back to the first character.
- Expect: after the first reload the wizard is back (chat said `Setup opens again at your next login.`); after Skip it stays away and asks nothing. Finishing the rerun asks nothing either. The new character's wizard reads `Step 1 of 10 · Profile`; with a profile of its own, `/vg` → Profiles says `This character uses <its name>.` with no reload, and the first character's frames haven't moved.
- If it fails, paste: the caption you saw, the Profiles page text and `/vg errors`.

### 1.2b What's new after an update

- Do: on an account that has finished setup, install a build whose `## Version` has notes in `Core/WhatsNewNotes.lua` over an older one, and log in. Click the first line with a setting. Then `/reload`, and type `/vg whatsnew`.
- Expect: after login the window `What's new in Vanguard <version>` shows once, with its title centred, `Click a line to open its setting.` in small grey type under it and a close button at the top right, and its lines under module headings in small grey capitals; a line for something off by default ends in `(off by default)`. The click closes it and opens `/vg` on that line's page with its row marked. After the reload it doesn't come back by itself; `/vg whatsnew` opens it again (so does **What's new** under General → Layout).
- If it fails, paste: the version from `/vg status`, a screenshot of the window, and `/vg errors`.

### 1.3 Status

- Do: type `/vg status`.
- Expect: the lines described in the Report block. The client line says `Client WoW Forever` and `auras on the engine`. `auras on the fallback` means the client refused the aura container and Vanguard fell back; `/vg errors` should say so. The `Client has:` line and a `secure snippets: yes` part are present; `secure snippets: no (hover keys off)` means the client could not run secure snippets.
- Do also: in a dungeon, a battleground and in the open world, type `/vg status` and read the `Game restrictions:` line. [Needs in game: that it is `none` in the open world and names Chat, Encounter or ChallengeMode only where the game restricts add-ons, and that chat watch and the group board go quiet then without errors. Compare with `/vg probe`, section Restrictions and lockdown.]
- If it fails, paste: the whole `/vg status` output and `/vg errors`.

### 1.3a Game windows by state

- Do: after login type `/vg status` and read its last line, then `/vg status windows`. Open your character pane, the spellbook and the auction house (or any window that loads later), and type both again. Switch off a group under Game windows, `/reload`, and type `/vg status` once more.
- Expect: the last line reads "Game windows: N dressed · N left as the game's · N replaced · N switched off · N not made yet". "Left as the game's" is 0; if it is not, each such window is named with what it lacks, and that window looks stock. `/vg status windows` lists the names under dressed, missing, replaced, off and unseen (only the states that have any). Windows that load later move from not made yet to dressed once opened. A group switched off moves its windows to switched off. [Needs in-game check: which windows the real client reports as left as the game's or never made; compare with docs/design/RESKIN-COVERAGE.md.]
- If it fails, paste: both outputs and `/vg errors`.

### 1.4 No errors yet

- Do: type `/vg errors`.
- Expect: `No errors caught this session.` Anything else is the first bug report. Each entry shows a count and a stack.
- If it fails, paste: the whole `/vg errors` output.

### 1.5 Memory over a minute

- Do: stand still in a city out of combat, type `/vg mem`, and wait a minute without opening windows. Then repeat it once.
- Expect: first `Saved data (estimate): account file X of a 16.0 MB budget; largest: ...` and `This character's file: ...` (note both, and the real size of `WTF\Account\<name>\SavedVariables\Vanguard.lua` on disk, so the estimate can be checked); then the line `Measuring Vanguard's memory for 60 s`; after a minute two lines: `Vanguard's memory over 60 s: A MB to B MB (+N KB, +R KB/s), low L, high H MB.` and `After a garbage collection: A MB at the start, B MB at the end (+N KB); ...` (the game may hitch briefly as it starts and ends). If the line is instead a low-point verdict (`The low point held` or `The low point rose`), note it: the client refused the collection. A clean rise of a few hundred KB once is normal; one that rises on every run is not. Note the two clean figures for the report. In combat `/vg mem` says it can't read, and `/vg perf` says `memory: not read in combat`. Without `/vg perf cpu` set, `/vg perf` starts `CPU 0.xx ms a frame now (... on average, ... in boss fights, peak ... ms, N % of all addons; frames over 1 / 5 / 10 ms: N / N / N)`; note the line. If it says `CPU off` instead, the client has no always-on profiler. Then type `/vg perf slow`: expect `Vanguard's slowest handlers, timed through login and from your first /vg perf slow until you reload (calls over N ms):` and up to ten lines such as `1. event PLAYER_LOGIN  longest N ms, ...`; paste them into the report, they say what to make faster.
- If it fails, paste: both result lines of each run, what you did during the minute, and `/vg errors`.

## 2. Options window and wizard

### 1.5a Frame rate check

- Do: out of combat, where you usually play, type `/vg graphics` and wait five seconds. Open Options → Graphics and note which Graphics Quality is marked Recommended. Then do it once in a city. Then start it and pull a mob before it ends.
- Expect: `Checking this computer and your frame rate for 5 s: ...`, then four lines: `Frame rate: N fps on average over 5 s.`, `Graphics card: <your card> (dedicated)` (or `(built-in, low power)` on a laptop chip) `. Graphics Quality Q of 10 (the game recommends R for this computer), render scale S%.` (Q is the number on Options → Graphics → Graphics Quality; R is the one the game marks Recommended there), a suggestion (`Suggested: lower Graphics Quality to ...`, `Suggested: Graphics Quality ... this computer has room for it.` or `Your Graphics Quality suits this computer and screen.`) and `Screen W x H: setup suggests the 1440p sizes (UI scale 70%); ...` for your screen; on a 4K screen under 30 fps a fifth line suggests Render Scale 80%. A last line names `/vg graphics apply` and `/vg graphics undo`. Nothing in the game's settings changes. In combat the readings stop, so a check ended in a fight reports only the seconds before it.
- If it fails, paste: the lines it printed, your screen size and what the Graphics Quality slider shows.

### 1.5b Apply and undo the graphics suggestion

- Do: after 1.5a, note Options → Graphics (Graphics Quality, Shadow Quality, View Distance, Render Scale) and the UI Scale. Type `/vg graphics apply`, then open Options → Graphics again. Play a minute. Then type `/vg graphics undo` and open Options → Graphics once more. Try `/vg graphics apply` in combat too.
- Expect: apply prints `Set Graphics Quality N, ... your screen's sizes.` (with Render Scale 80% after the 4K tip), and the setup profile backup line when it changed Vanguard's sizes. Options → Graphics shows the new Graphics Quality and its detail settings match what moving the slider to N gives; the UI is resized for your screen. No error, no "blocked" message, no taint warning. Undo puts every one of those settings and the UI Scale back. In combat apply says it waits for the end of the fight and changes nothing.
- If it fails, paste: the lines apply and undo printed, which setting did not change or did not come back, and the `/vg errors` report.

### 2.1 Every options page

- Do: type `/vg`, then click each page in the left list in turn: General, Modules, Unit frames, Raid frames, Healing, Click casting, Talents, Action bars, Nameplates, Quests, Bars and bags, Map, Chat, Game windows, Cooldowns, Combat tools, Town and gear, Situations, Profiles and Feedback (20 pages in all). After each, type `/vg errors`.
- Expect: each page draws its rows with no Lua error popup, and `/vg errors` stays empty. All 20 entries fit in the list without running off the bottom, each with its own icon (the six that replaced Bars, map, chat have a laurel crown, a compass, a raven, a checked shield, a battle axe and a castle), and every icon and label starts at the same spot down the list, and a search for a setting that used to be on Bars, map, chat (say "Craft queue") lights the page that has it now.
- Also expect (switches): on any page, a switch is a pill track in the theme's inset colour with a thin outline and a round knob with a shade under its edge; on is the accent fill with the knob at the right, off the knob at the left, and the knob brightens under the mouse. Try the Accent and Theme settings: the on fill follows the accent. [Needs in game: the pill and knob art at 1x and at a larger UI scale.]
- Also expect (sliders): a slider's track is a pill in the inset colour with a thin outline, its fill runs in a quiet grey (not the accent) to a solid white round thumb with a dark outline and a shade under its lit edge (the thumb stays on top of the fill; the filled part reads as one solid grey bar, with the thin outline round the empty part), and the thumb moves as you drag. Under General → Layout, a size slider that is locked (Its width on a frame whose width matches another's) shows a grey thumb. Then switch the Theme setting: the switch and slider tracks take the new theme's colours with the panels around them. [Needs in game: the pill ends and the slider's outline at 1x and at a larger UI scale.]
- Also expect (Font picker): the Font picker under General lists Fira Sans Condensed and the game's font (and a font from another addon only while you use it); the Bar texture picker still lists the bars other addons share.
- If it fails, paste: the page name, a screenshot of it, and `/vg errors`.

### 2.1a Situations: Stop recording only while recording

- Do: type `/vg`, open Situations with Record for at Off, and look at **Stop recording and save**; click it. Then set Record for to Solo and look again; click Stop recording and save.
- Expect: with Record for at Off the button is greyed out and a click does nothing (no chat line). While recording it is bright and a click saves (`Solo: ... saved.` in chat), Record for goes back to Off and the button greys out again.
- If it fails, paste: a screenshot of the page, the chat lines and `/vg errors`.

### 2.1e Situations: Your situations

- Do: on the Situations page, record an override for Party (Record for: Party, move one frame, Stop recording and save) and one for the situation you're in. Look at **Your situations**, then click **Clear Party**, then clear the other one.
- Expect: the card lists each situation with what its override changes, "(now)" on the one you're in; Clear Party removes that row and says `Cleared the overrides for Party.`; with both gone the card reads "No overrides yet. Pick Record for to make one." While frames are unlocked the Clear buttons are greyed. [Needs in game.]
- If it fails, paste: a screenshot of the page and `/vg errors`.

### 2.1b Windows are opaque

- Do: stand where the world behind is bright (snow, sky, a lit city). Type `/vg` and open Situations and Talents (short pages); then open a merchant, your character pane and the quest log (L).
- Expect: no world shows through any of these windows, including the empty space under a short options page. Tooltips and menus may still be very slightly see-through (that is the theme's panel opacity, not a window).
- If it fails, paste: a screenshot of the window over the bright ground and `/vg errors`.

### 2.1f The options window's height, search and changed dots

- Do: type `/vg`. Note how tall the window is. Change Text size, then point at the small accent reset arrow by its caption. Type "move frames", then "square", then "a" in the search box. On the Modules page, find Vanguard meter. Then run `/vg setup`, change the UI scale on its Screen step, and open `/vg` again.
- Expect: the window is about three quarters of your screen tall (at least as tall as before). The dot's tooltip has a second line, "Default: 100%" or the like. "move frames" lists Move frames, and clicking that line only marks the button (frames do not unlock). "square" lists Corners. "a" lists eight and ends with "N more: type more words". Vanguard meter says "On, but its own switch is off (Combat tools)" beside its name until you switch the meter on under Combat tools. After the UI scale change the window is still tall and fits the screen.
- If it fails, paste: a screenshot of the window, your screen resolution and UI scale, and `/vg errors`.

### 2.1o The options list's long page names and Text size changes

- Do: in a non-English client (Italian, Spanish, Portuguese or Russian) type `/vg` and look at the list of pages on the left, changing a setting on a page with a long name (Combat tools, Town and gear) so its dot shows. Then open Modules, Unit frames and Combat tools, set Text size to 130% under General, and open those pages again.
- Expect: each page name ends before the page's dot and the list's edge (a name too long is cut short), never over them. After the Text size change, each page you reopen is laid out for the new size: a module's description sits wholly inside its row, a "reload" tag sits after its caption without touching it, and a switch with a wrapped caption has the switch centred on the caption. [Needs in-game check: how far a real translation runs depends on the font's real widths.]
- If it fails, paste: a screenshot of the list and the page, the client language, and `/vg errors`.

### 2.1i Title sizes: windows, pages and card headings

- Do: type `/vg` and look at the page's name along the top, a card's heading and a row under it. Open Profiles and click Import (a dialog), then `/vg whatsnew`, then the quest log (L). Set Text size to 130% under General and look at the same windows again. With Dungeon card on (Town and gear), type `/vg prep` with a dungeon quest in your log.
- Expect: each window's title and the options page's name are the largest text in their window (18 points at Text size 100%), a clear step above card titles and rows. No title is cut short, runs under its close button or out of its window, at 130% either; a long dialog title wraps short of the X. Card headings in the options are small grey capitals, and so are the prep card's "DUNGEON QUESTS IN YOUR LOG" (or the dungeon's own line at its door) and "YOUR QUESTS HERE". [Needs in-game check: how the larger titles sit on the close button's line in the real font.]
- If it fails, paste: a screenshot of the window, your Text size and client language, and `/vg errors`.

### 2.1j The options window's header and footer

- Do: type `/vg` and look at the header and the footer. Set Font to the game's font, then pick another Theme variant, then set Faction look to Off and back. Set Text size to 130%. If you can, look at it on a 4K screen too.
- Expect: the header shows Vanguard's painted shield about 40 units tall, sharp (not blurred or blocky), with "Vanguard" beside it in a serif face in pale gold, larger than any other text in the window; neither touches the search box, and both stay as they are when the font or the variant changes. Your faction's mark (crossed swords or axes) is at the left of the footer with the version line right of it; with Faction look Off the mark goes and the version line moves to the footer's left edge. [Needs in-game check: the crest's sharpness at 40 units, the serif face's weight beside the crest, and the gold over each variant's header.]
- If it fails, paste: a screenshot of the window's top and bottom, your resolution and UI scale, and `/vg errors`.

### 2.1k The class-colour accent

- Do: type `/vg`, open General and point at the swatch left of the five accent presets, then click it. Look at the switches, the selected page's rail, the sample button's glow and a unit frame's target edge. Click the jade swatch, then type `/vg accent class`. Log in on a character of another class that uses the same profile.
- Expect: the swatch is in your class colour, set a little apart from the presets, and its tooltip says "Your class colour". Clicked, it carries the check, the hex box shows your class colour, and everything accent-coloured changes at once, with dark marks on accent fills still readable (a Priest's white and a Rogue's yellow are the hardest). Jade moves the check to jade; `/vg accent class` prints "The accent follows your class colour." and moves it back. The other character gets its own class colour at login. [Needs in-game check: text contrast on each class colour, and that no class colour reads as a warning or an item quality where the accent is used.]
- If it fails, paste: a screenshot of the General page, your class, and `/vg errors`.

### 2.1l The theme font on the game's own text

- Do: log in with Font on Fira Sans Condensed. Open windows Vanguard does not skin or only partly dresses (the barber shop, item socketing, a help tip, an achievement toast, the game's Settings window) and any other addon's window. Type `/vg status`. Fight something with those windows closed, then open one mid-fight. Under General set Font to the game's font, look again, then set it back. On a Korean or Chinese client, only log in and type `/vg status`.
- Expect: text in those windows is in Fira Sans Condensed at the game's own sizes, and nothing is cut short, overlaps or spills out of its box that did not before. Number text (stack counts, cooldowns), quest titles in the game's serif and mail text keep their own faces. `/vg status` says "Game fonts: N of M standard font objects in the theme font" with N above 0. No "action blocked" message and no error in or after the fight. With the game's font chosen, the game's face is back at once and N is 0. On a Korean or Chinese client N is 0 and every game font is as without Vanguard. [Needs in-game check: all of it. The list of font objects is written from the game's shared font files, not seen in this client; whether a changed parent reaches the fonts that inherit from it, and how Fira's narrower letters sit in the game's layouts, only the game can show.]
- If it fails, paste: a screenshot of the window, `/vg status`, your client language, and `/vg errors`.

### 2.1m An empty Modules list and the page fade

- Do: type `/vg`, open Modules and set Show to Off (with every module on) and click Show all modules. Click through four or five pages in the list, then press Up and Down. Turn Reduce motion on under General and click through the pages again. Then do the same in a fight.
- Expect: with nothing to list the page says "No module is switched off." in grey above a Show all modules button, and the button brings every module back. Each page's card fades in quickly (about a tenth of a second) while its name, tabs and the list's mark change at once; nothing flickers, and no card is left faint. With Reduce motion on, and never longer than 0.15 s in a fight, the page is simply there. [Needs in-game check: that the fade reads as polish and not as lag, and that a fast run of Up and Down leaves the last page fully opaque.]
- If it fails, paste: what you saw (a short clip if you can) and `/vg errors`.

### 2.1n The reload notice names what waits

- Do: type `/vg` → Modules. Switch Chat off, then Bags off, then Minimap off. Look at the footer. Switch all three back on. Then on Map switch Clock off and back on. Then pick another profile in the header's picker.
- Expect: after Chat the footer says "Waiting for a reload: Chat" beside Reload now; after Bags "Waiting for a reload: Chat, Bags"; after Minimap it adds "and 1 more" (the text stays left of the button and clear of the error line). Switching all three back on takes the notice and the button away, and so does Clock off and on again. Picking another profile shows "Some changes need a reload", which stays until the reload. No error. [Needs in-game check: the wording and the notice clearing are the only change a player sees.]
- If it fails, paste: a screenshot of the footer and `/vg errors`.

### 2.1h The fold on Raid frames

- Do: type `/vg` → Raid frames. Count the rows, then press the **More settings** line, press it again, then press it open and change Power bar. Fold it, and look at the line. Reset Power bar with its accent arrow. Type "leader" in the search box and press Enter on the first hit. Then `/reload`, open Raid frames again, press Tab until the line is marked and press Enter. Repeat at Text size 130% and in a non-English client if you have one.
- Expect: the first tab opens on seven rows (Sort by role, Groups as, Stack big raids, Hide the default raid frames, Style, Width, Height) and a **More settings** line with 15 beside it; the other rows (party and self options, the auras, the marks) appear below the line when it is pressed, the card growing with them and the page scrolling only as needed, and go again when it is pressed again. With Power bar changed and the fold shut, an accent dot sits at the right end of the line, and the Raid frames tab and page dots show too; the arrow clears all of them. The search hit opens the fold and marks Leader and assistant marks. After the reload the card is folded again; Tab reaches the line, and Enter opens it. The line's text and count stay inside the card at 130% and in a longer language. The Unit frames page no longer has a Calm HUD switch (General → Calm HUD does). No error. [Needs in game]
- If it fails, paste: a screenshot of the page, the client language, and `/vg errors`.

### 2.1g The addons button's tooltip and the AddOns list heading

- Do: point at the addons button by the minimap without clicking. Then open the game's AddOns list from the character select screen or the game menu.
- Expect: the tooltip reads "Vanguard" and the version, then "Left-click: options · Right-click: move frames (out of combat)", and a red line with the count when errors were caught this session; it goes when the mouse leaves. In the AddOns list Vanguard sits under a "UI Overhaul" heading. If the client shows no headings there, nothing else changes (note it, and the line is dropped after launch).
- If it fails, paste: a screenshot of the tooltip or the AddOns list, and `/vg errors`.

### 2.1c Options and questions let go of the mouse and keyboard when they close

- Do: `/vg`, press and hold the mouse on any slider's track, and while holding press Escape; open the window again and move the mouse over the track without clicking. Then click a key button (Click casting, or a bar button's key), and while it says "Press a key..." close the window with Escape; reopen it and press a movement key. Finally start a fight, and during it open a question (`/vg` > Profiles > Reset profile; answer No afterwards) and try to move and use your action bar keys; end the fight.
- Expect: the slider does not follow the mouse or change its value after the window closes; the key button shows its normal caption again and the movement key moves you instead of binding; during the fight the question shows but your movement and action bar keys still work, and after the fight, with a question up, Enter presses its confirm button again. `/vg errors` is empty. [Needs in-game check: whether the client delivers the mouse-up to a slider hidden mid-drag, and that a question opened in combat passes keys on.]
- If it fails, paste: which control, what it did, and `/vg errors`.

### 2.1d Escape closes Vanguard's panels

- Do: with the meter on, click a meter line so its spell panel opens, then press Escape. Type `/vg prep`, press Escape. Open `/vg`, press Escape. Open the quest log (L) and the group board, press Escape once. Start a fight, click a meter line, press Escape, then press Escape again and use a movement key and an action bar key; end the fight. Finally open a mailbox and the Find mail panel, press Escape.
- Expect: each press closes the panel that is open (the spell panel, the Instance prep card, the options window; one press closes the quest log and the group board together, like the game's windows). In the fight the first Escape closes the spell panel, the second does what Escape does with nothing open (the game's own), and movement and the action bar keep working. The bars, unit frames, meter, trackers and strips stay up. The mailbox and its Find mail panel close together. `/vg errors` is empty. [Needs in-game check: all of it.]
- If it fails, paste: which panel stayed open (or what key stopped working) and `/vg errors`.

### 2.2 The wizard, start to finish

- Do: drag a frame with `/vg unlock`, then open `/vg` → General → **Run setup**. Click Next eight times, then Done.
- Expect: `Step 1 of 9 · Layout` with six choices (Centered: damage, Centered: tanking, Centered: healing, Versus deck, Like the game's, Keep my current layout), Keep picked; the choices rest flat on the panel, each lifts only under the mouse, and the picked one alone carries the thin accent rail on its left over a lighter fill (its text stays the plain colour), the same on the Profile and Screen steps [Needs in game]; the frame you dragged stays where it is at the end. Next goes to `Step 2 of 9 · Screen`, with a choice per screen size (1080p, 1440p, 4K, Ultrawide), the one for your screen marked `your screen`, `Pixel-perfect (sharpest)` and `Keep my current sizes` (picked); under them the hint names who sets your UI scale now (`the game's UI Scale slider` or `Vanguard's pixel-perfect scale`), in full and inside the window, and clicking a preset shows a two-line hint that it moves the game's UI Scale slider; Next goes to `Step 3 of 9 · Look` (the accent swatches and the raid frame style; Calm HUD is on the Comfort step); Comfort and the steps up to Move things are in the line below; `Step 8 of 9 · Move things` has every frame's handle showing, then `Step 9 of 9 · All set` says Done on its button, and Done hides the handles and the wizard and offers no reload, and no profile backup is mentioned in chat, since nothing changed. Escape and the close button close it too. After `/reload` the wizard does not come back by itself.
- Also after Look: `Step 4 of 9 · Comfort` has the switches **Larger text (115%)**, **Colour vision: Safer colours**, **Calm HUD** and **Reduce motion**, all off, and **Shield HUD look** on and marked `· recommended` (33.471), all inside the window, and a **Use recommended** button under them. Switch Larger text on and press Next: the wizard's own text gets bigger as you leave the step (a switch only picks until then); Back, Off and Next put it back. Safer colours moves hostile and friendly bars apart after the reload. Each first change says where the backup profile went. Steps 5 to 7 (Game settings, Helpers, Combat) are 33.456; Move things is step 8 and All set step 9.
- If it fails, paste: the step id, the caption you saw, and `/vg errors`.

### 2.2a The role layouts look different

- Do: target a mob or another player and keep it targeted. Run `/vg setup`, pick **Centered: damage**, click through to Done and look at the target frame; then the same with **Centered: tanking** and **Centered: healing**. For Healing, also type `/vg preview party`, look, then `/vg preview off`.
- Expect: Damage: the target frame is a little taller than your player frame. Tanking: it is taller still, and nothing above it (its buffs, the target cast bar) overlaps. Healing: your frame and your target's are the same height and a little smaller than before, and the party preview's tiles are larger than with Damage.
- If it fails, paste: a screenshot of the bottom centre for each and `/vg errors`.

### 2.3 The healing layout

- Do: type `/vg setup`, pick Centered: healing, click Next once, then close the wizard. Open `/vg` and look at Click casting.
- Expect: chat says `Profile <name> as it was before setup is saved as profile <name> backup.`, and `/vg` → Profiles lists that backup. The raid frames sit centred above the cast bar, growing upward; click casting is on. Under Raid frames, Sort by role, Power bar, Show your HoTs and Incoming heals are ticked and Debuff icons is 3; under Nameplates, Threat colors is off and Your debuffs shown is 2. Picking Centered: damage and tanking instead unticks Sort by role, Power bar, Show your HoTs and Incoming heals, sets Debuff icons to 2, and turns threat colours on with 6 debuffs. Closing the wizard offers a reload (`Setup turned on a module that was off.` if Raid frames or Click casting were off before, else `The layout's raid frame, raid aura and nameplate settings show after a reload.`).
- If it fails, paste: a screenshot and `/vg errors`.

## 3. Unlock, dragging and Edit Mode

### 3.1 Unlock

- Do: type `/vg unlock`, then `/vg frames`.
- Expect: the chat line `Unlocked: drag the handles. /vg lock when done.`, labelled handles on the Vanguard frames, and `/vg frames` listing keys such as `minimap`, `infostrip`, `menustrip`, `bagstrip`, `raid` and `questtracker`.
- If it fails, paste: the chat output and a screenshot.

### 3.1b A selected handle's numbers

- Do: type `/vg unlock`, then click the XP bar's handle (a thin one), a taller handle (the minimap's), and the vehicle exit's handle if it shows.
- Expect: the selected thin handle shows its name and point and offsets on one line, inside itself; the taller one shows them on two lines; the vehicle exit's (40 wide) shows its name only. Nothing spills out of a handle. [Needs in-game check: the text's size against the handle.]
- If it fails, paste: a screenshot of each handle.

### 3.2 Drag two frames and keep them

- Do: drag the Minimap and Info strip handles somewhere new, type `/vg lock`, then `/reload`.
- Expect: `Locked.` and, after the reload, both frames where you left them.
- If it fails, paste: which frame moved back and `/vg errors`.

### 3.2a A window closed while you drag it

- Do: out of combat, open the merchant (or your character pane), start dragging it by its title bar, and without letting go press Escape (or walk out of range). Let go, open it again, drag it somewhere else, then close it and open it again.
- Expect: the window is gone while you drag, nothing sticks to the mouse, and the next time it opens it is where it was let go; after the second drag it comes back at the new spot every time, also after another window opens and shuffles the panels. `/vg errors` is empty. [Needs in-game check: whether the client sends the drag's end to a drag area that is hidden mid-drag; Vanguard now ends the drag itself when the window hides.]
- If it fails, paste: which window, where it came back, and `/vg errors`.

### 3.2c A dragged window at the screen's edge

- Do: out of combat, open the merchant (or the mailbox, with its Inbox and Send Mail tabs under it) and drag it by its title bar as far down and to the left as it goes. Then open the combined bag and drag it to each edge too.
- Expect: the window stops about 12 units short of the left, right and top edges, so its panel border shows whole, and about 44 units short of the bottom edge, so the page tabs under it stay in view; the combined bag still opens at its spot and nothing in `/vg errors`. [Needs in-game check: that the sign of the clamp insets keeps the window inside, and that no listed window (the combined bag especially) sets insets of its own that this replaces.]
- If it fails, paste: which window, which edge, and where its edge ended.

### 3.2b Move frames from the options, and back

- Do: `/vg` → General → **Move frames**. Read the bar at the top, move a frame, click **Save and lock**. Again **Move frames**, then **Exit without saving**. Again **Move frames**, then `/vg lock`.
- Expect: the bar's note reads in full ("Drag to move · right-click for anchor, scale, opacity · arrows nudge (Shift ×10)") with nothing over the buttons at your resolution (on a 4:3 or 5:4 screen, or at 130% text, the note wraps onto a second line and the bar stays on screen); Save and lock and Exit without saving each lock and open `/vg` again on General; `/vg lock` just locks. [Needs in game: the bar's width at your resolution.]
- If it fails, paste: a screenshot of the bar and `/vg errors`.

### 3.3 Combat while unlocked

- Do: type `/vg unlock`, then start a fight with a mob. During the fight type `/vg unlock` again, and after it ends once more, then type `/vg lock` so the frames are locked again.
- Expect: `Locked for combat. /vg unlock again afterwards.` and the handles gone when the fight starts; during the fight `/vg unlock` prints `In combat. Try again once combat ends.`; after the fight `/vg unlock` works again.
- If it fails, paste: the chat lines and `/vg errors`.

### 3.4 Edit Mode

- Do: make sure the frames are locked (`/vg lock`), press Escape, click Edit Mode, look, close Edit Mode. (If `/vg unlock` had the handles up already, closing Edit Mode leaves them up; that is intended.)
- Expect: Vanguard's labelled handles appear too, with a note under the Edit Mode window reading `The labeled handles are Vanguard's frames: drag them here too (right-click one for more).` Edit Mode's window and its settings dialog stay on top of every handle (the quest dialog's too: try the layout dropdown over it): drag the window over a handle and it covers the handle, never the other way round. On closing, the handles hide and the Blizzard frames Vanguard pins (minimap, strips, tracker) return to their Vanguard spots. With Text size at 130% (`/vg` → General) the note under the window still shows both lines of its text. [Needs in-game check: the note's height against the client's line height.]
- If it fails, paste: a screenshot while Edit Mode is open and `/vg errors`.

### 3.5 Reset

- Do: type `/vg reset all`.
- Expect: `Reset N frame(s).` with N above zero, and the frames back at their default spots. Then `/vg unlock` and look: handles of frames that can show together don't overlap at the defaults (known exceptions: the quest log and quest dialog windows, the raid frames' full footprint, the two thin data bars, and the Instance prep card once it has shown a list, since its handle keeps that height). Action bars 1, 2 and 3 touch with no gap between the rows, and still touch after you scale one of them down from its handle (right-click it): the bars above it come down onto it; the quest arrow, flight timer, chat alert and the big boss timers stack down the top centre; the talking head sits at the top left under the raid tools and main tanks; group threat under the boss frames; the boat timer on the flight timer's spot (they never show together); at the bottom right the fight history, damage meter and tooltip stack clear of each other under the quest tracker; loss of control under the Instance prep card above your character.
- If it fails, paste: the chat line.

### 3.6 Anchor the cast bar under the player frame

- Do: type `/vg unlock`, right-click the Player cast bar handle, set **Anchor to** to Player and **Side** to Bottom, type `-4` in Y offset and press Enter, click **Save and lock** on the bar at the top. Change spec (if your character has one), `/reload`, then turn Unit frames off under `/vg` → Modules, `/reload`, turn them on again and `/reload`.
- Expect: the popover title reads `Player cast bar  ·  Below Player`, the cast bar sits 4 px under the player frame's bottom edge and stays there after the spec change and the reload; with Unit frames off it stays where it was (on screen), and with them on again it is under the player frame. No error.
- If it fails, paste: a screenshot of each step that went wrong and `/vg errors`.

### 3.6b The anchored cast bar after a UI scale change

- Do: with the cast bar still anchored to the player frame (3.6), change the game's UI scale slider (or turn **Pixel-perfect** on under `/vg` → General).
- Expect: the cast bar stays against the player frame's bottom edge (it used to stay at its old screen spot). [Needs in-game check: the client moving the player frame when the canvas changes.]
- If it fails, paste: a screenshot of the cast bar and the player frame, and `/vg errors`.

### 3.6c The popover's refusal line at a large text size

- Do: at 130% text, `/vg unlock`, right-click the Player frame's handle and set its **Anchor to** to the Player cast bar (still anchored to the player frame, so the popover refuses the circle).
- Expect: the red line saying it would go round in a circle sits clear of the Reset and Done buttons, the popover having grown taller to hold it. [Needs in-game check: the line's height against the client's font.]
- If it fails, paste: a screenshot of the popover.

### 3.7 Exit without saving

- Do: type `/vg unlock`, drag two frames somewhere new, then click **Exit without saving** on the bar at the top of the screen.
- Expect: the chat line `Every frame is back where it was when you unlocked.`, both frames back where they were, and the handles and the bar gone.
- If it fails, paste: which frame stayed moved and `/vg errors`.

## 4. Profiles and import

### 4.1 Switch profile

- Do: type `/vg profile Smoke`, click Reload in the dialog, then after the reload type `/vg profile`.
- Expect: a dialog saying `This character now uses profile Smoke. Reload the UI now to apply it?` with Reload (in the accent) and Later; the close button and Escape mean Later; Reload reloads the UI; afterwards `Profile: Smoke   (all: Default, Smoke)`. If Reload does nothing, type `/reload` yourself and say the button was dead.
- If it fails, paste: whether the button reloaded, and `/vg errors`.

### 4.2 Import garbage

- Do: type `/vg import`, paste `garbage`, click Import. Then export (step 4.3), cut the string in half, and import that.
- Expect: `Import failed: not a Vanguard profile string.` for the garbage, and `Import failed: the string is incomplete (was it cut off when pasting?).` for the cut string; no error popup either time.
- If it fails, paste: the chat lines and `/vg errors`.

### 4.2a A position that is not a sane number

- Do: type `/run VanguardDB.profiles.Default.positions.uf_player.x = math.huge`, then `/reload`. (A profile string holding `1e999` is refused on import with an "Import failed" line.)
- Expect: the player frame loads at most 5000 units from its anchor, with no error popup and nothing in `/vg errors`; `/vg reset uf_player` puts it back.
- If it fails, paste: `/vg errors`.

### 4.3 Export

- Do: type `/vg export`.
- Expect: a text box titled `Vanguard export (profile Smoke)  Ctrl+C to copy` holding one long string, with a close button at its top right, a thin scroll thumb in its right margin when the string is long, and a plain Close button at the bottom (an import box has Import in the accent and Cancel instead).
- If it fails, paste: a screenshot.

### 4.4 Export only the layout

- Do: type `/vg export pick`, click None, switch on Layout (positions and movers) and click Export; copy the string. On another character (or after `/vg profile new Other` and a reload), move one frame with `/vg unlock`, change the accent with `/vg accent jade`, then `/vg import` the string and reload.
- Expect: the panel lists Layout, Situations overrides, Global settings and your modules, all on at first; the box is titled `Vanguard export (layout)  Ctrl+C to copy` and its string starts `VG1:parts:`. The import says `Imported layout settings into profile <name>.` and `Profile <name> as it was before this import is saved as profile <name> backup.`; after the reload the frames sit where the string put them and the jade accent is still there.
- If it fails, paste: the chat lines, a screenshot after the reload, and `/vg errors`.

### 4.5 Import a large string

- Do: on a profile with many modules set up, type `/vg export`, copy the string, then `/vg import`, paste it and click Import.
- Expect: no freeze; for a large string the box's title counts up (`Importing… 40%`) before it closes. Your own unchanged export says `This string matches profile <name>, which this character already uses: nothing new to import.` and makes no `Imported` profile.
- If it fails, paste: how long the game froze, the chat lines and `/vg errors`.

### 4.6 Import a font this client lacks

- Do: with another addon's font picked under General → Font, `/vg export` the profile; disable that addon (or use a client without it), reload, and `/vg import` the string.
- Expect: chat names it: `Font not found: <name> (no addon here shares it). Vanguard uses its default font instead.`, and the text is drawn in Fira Sans Condensed.
- If it fails, paste: the chat lines and a screenshot of some text.

### 4.7 Lost settings come back

- Do: change the accent (`/vg accent jade`), then log out to character select and quit the game. Rename `WTF/Account/<account>/SavedVariables/Vanguard.lua` to `Vanguard.lua.bak` (keep the character's own file), start the game and log in on the same character. Click Restore, then Reload. Afterwards quit, put the `.bak` file back under its own name if you want the old file, and also try once with the character's file renamed instead of the account's.
- Expect: chat says `Vanguard's saved settings didn't load this session (the account file came back blank). This character kept a backup.`, a question asks `Vanguard's saved settings didn't load. Restore profile <name> from this character's backup?`, the setup wizard stays shut, and `/vg` → General starts with the notice. After Restore and the reload the jade accent is back and nothing is asked again. With only the character's file renamed, chat says `This character's saved Vanguard settings didn't load; it uses profile <name> again.` and setup stays shut.
- If it fails, paste: the chat lines, whether the question showed, and `/vg errors`.

### 4.8 Reset asks first and keeps a copy

- Do: `/vg accent jade`, then `/vg` → Profiles. Hover **Delete** and **Copy here** on another profile's row (make one with `/vg profile new Spare` if there is none). Click **Reset profile**, then No; click it again, then Reset.
- Expect: the tooltips say what each loses (`Deletes profile Spare for every character on this account. It can't be undone.`, `Replaces every setting in profile <yours> with profile Spare's. It can't be undone.`). Reset asks `Reset this profile? Every setting in profile <yours> goes back to Vanguard's defaults, for every character that uses it. A copy is kept as profile <yours> backup.`; No changes nothing; Reset says `Profile <yours> as it was is saved as profile <yours> backup.` and the list shows that backup. After the reload the accent is brass again, and **Copy here** on the backup (answer Yes) brings jade back.
- If it fails, paste: the question's text, the chat lines and `/vg errors`.

### 4.8a Delete asks a question that does not wait for later

- Do: `/vg` → Profiles, click **Delete** once on a spare profile's row, leave the question up, close the window, open it again on Profiles.
- Expect: the question is a danger question (Enter does not answer it); the row still reads `Delete`; answering Yes deletes the profile and No keeps it.
- If it fails, paste: a screenshot of the row and `/vg errors`.

## 5. Pixel borders

### 5.1 Border width at 1440p

- Do: set the game to 2560x1440 and UI scale 1.0 (the game's UI Scale setting, usually under Options, System, Advanced; confirm the path in your client). Take a screenshot of the player frame's edge and zoom in. Type `/vg status`.
- Expect: the border exactly 1 screen pixel wide, and `UI scale 1.00` in the status text line.
- If it fails, paste: the zoomed crop, your resolution, and the `UI scale` line.

### 5.2 Pixel-perfect preset

- Do: `/vg setup`, Next, pick **Pixel-perfect (sharpest)**, then finish. Screenshot the action bars, the player frame and the `/vg` window's close button, and zoom in. Then drag a frame's scale slider in unlock mode to 150% and screenshot it again.
- Expect: the hint under the choices starts `Sharpest: every line on whole screen pixels.` Every border, button edge and gap between action buttons is a whole number of screen pixels, with no blurred or doubled line; the close button's cross sits centred on its button with no tile behind it at rest; under the mouse a grey tile with round corners and a thin light line appears behind it and the cross turns vermilion (maximize and minimize get the same grey tile, their glyph brighter); held down, the tile goes darker and the glyph drops one pixel. On a 4K screen each UI unit is two pixels. After the scale change, borders are still sharp.
- If it fails, paste: the zoomed crops, your resolution, `/vg status` and `/vg errors`.

### 5.2a Shield corners

- Do: look at your player and target frames, at your usual UI scale and at Pixel-perfect. Lose some health and mana. Then `/vg` → General → Look, switch off **Shield corners on unit frames**, and switch it on again, several times. Then `/vg errors`.
- Expect: each frame's four corners are cut at 45 degrees, about eight pixels across, with a sharp one-pixel cut line (not a blurred dark wedge) the same colour and weight as the straight edges, joining them with no gap or overlap. The health and power fills stop inside the cut line (no colour pokes past it), also while a bar is nearly empty or full. Switching it off makes them square at once, on again cuts them at once. No error, and `/vg errors` has no `AddMaskTexture` line (#421 put four masks on a bar and the game allows three).
- If it fails, paste: a close screenshot of one corner (zoomed) and `/vg errors`.

### 5.3 Hover, press, focus and window motion

- Do: open `/vg` and move the mouse slowly over a few buttons (Run setup, Move frames); hold the mouse button down on one, then let go away from it. Press Tab a few times. Close `/vg` and open it again. Then start a fight (a training dummy) and open `/vg` during it.
- Expect: a button eases to a lighter fill with a thin light line along its top as the mouse comes over, and eases back as it leaves; a disabled button shows no hover and its label is grey. Held down, a button goes a shade darker and its label sits a pixel lower; it comes back when you let go. Tab puts a thin accent ring, with a dark gap, around the marked row and moves it to the next. The window rises a few pixels into place as it fades in and ends sharp, not blurred; it closes quickly. In combat it opens at once. With Reduce motion on, all of it is instant.
- If it fails, paste: a short video or two screenshots, and `/vg errors`.

### 5.3a Control rows: calendar Filters, pane arrow, finder gear

- Do: open the calendar (click the info strip's calendar button), the character pane (C) and the group finder. Look at each window's top-right corner.
- Expect: on the calendar the Filters button ends a small gap left of the close button, level with it, not touching it. The character pane's arrow (beside its close button) and the group finder's gear have no tile at rest and light up under the mouse with the same round-cornered grey tile as the close button, their icons inside it.
- If it fails, paste: a zoomed screenshot of the window's top-right corner and `/vg errors`.

### 5.4 Safer colours and state glyphs

- Do: target a hostile mob, then a neutral one, then a friendly NPC. Tick Safer colours under `/vg` → General → Look and reload, then target the same three. On a hunter, look at the pet frame's top-right corner.
- Expect: before, red, yellow and green health bars; after, vermilion, yellow and blue. The pet's mood is a check (happy), a triangle (content) or a cross (unhappy), in green, amber or red.

- If it fails, paste: screenshots and `/vg errors`.

### 5.4a Safer colours and the colour-blind filters

- Do: turn on the game's own colour-blind mode (Options → Accessibility) and reload with Safer colours unticked; target a hostile, a neutral and a friendly unit; in a group look at debuffs of each type; then pick Protanopia, Deuteranopia and Tritanopia in the game's filter list and look again; finally untick "Follow the game's colour-blind mode" and reload. If the game has no such switch, or nothing follows it, note what Accessibility offers: the CVar name `colorblindMode` is unchecked on Forever.
- Expect: with the game's mode on, the bars are vermilion, yellow and blue and the Magic, Curse, Disease and Poison borders are blue, pink, amber and mint; under each filter the three bars and the four types can still be told apart; with the follow switch off the bars are red, yellow and green again.
- If it fails, paste: screenshots under each filter and `/vg errors`.

## 6. Party and raid

### 6.1 Party frames (if you can)

- Do: join a party. Then, under Raid frames, untick "Use them for your party too", `/reload`, and with the party look again; as leader, convert to a raid (the Raid button on the raid tools bar).
- Expect: party frames just above the player frame, growing upward, and the game's own party frames gone. With the switch off, Vanguard's separate party frames show in the party and hide once it is a raid, leaving only the raid frames (no tiles on top of each other); `/vg unlock` still shows the party frames' handle.
- If it fails, paste: a screenshot and `/vg errors`.

### 6.2 Raid frames (if you can)

- Do: as leader or assistant, press the Raid button on the raid tools bar (top left) to convert to a raid, then press Ready on the same bar. With the game's "Cast action keybinds on key down" setting on, click a world marker button on that bar, then right-click it.
- Expect: raid frames in groups, 100x48 tiles at 10 members or fewer and smaller above that; the ready check starts. The world marker is placed on the click and removed on the right-click. A debuff you can dispel shows its type's letter (M, C, D or P) and a small mark beside it (diamond, circle, square or triangle) in the icon's top-left corner, 12 units wide at the least, in combat in an instance too. With a Priest in the group, the Priest's bar is a light gray (not white) and its white name reads clearly on it, full health or hurt.
- If it fails, paste: a screenshot and `/vg errors`. In an instance during combat `/vg status` should say `aura values hidden right now` while the bars still fill; paste that line if the bars do not fill.

### 6.2a Raid indicators (if you can)

- Do: in a group, open `/vg` → Raid frames, set Right edge, top to "Your buffs" and Right edge, second to "Crowd control", reload, then buff a member and let a mob crowd-control another.
- Expect: a small icon of the buff on the right edge of that member's tile, under the missing-buff mark, and the crowd control's icon below it (or beside it on a short tile). Empty slots show nothing, and offline or dead members show none. Nothing errors in combat.
- If it fails, paste: a screenshot and `/vg errors`. A filter word the game rejects is reported once in `/vg errors` as `aura filter ...`.

### 6.2b Raid tiles in a fight: missing health, the tooltip, summons

- Do: open `/vg` → Raid frames and read the indicator captions and **Mark resurrections and summons**. In a party, let a member lose some health, out of combat and then in a dungeon fight; let them heal to full. Point at a tile out of combat, then pull with the pointer on it. With a warlock, summon a member who is away, and have them accept once and decline once. Then turn **Incoming heals** off under Healing while a heal is on its way to a shielded member.
- Expect: the captions read "Right edge, top (reload)", "Right edge, second (reload)" and "Right edge, third (reload)" with a note above them, and the choices start with a capital. The missing health reads like "-1234" both out of and in combat, and is blank at full health. The tooltip shows the player out of combat and goes on the pull; in the fight none shows. The summon icon shows on the tile while the summon is pending and changes when they accept or decline. The shield starts at the health edge once the heal bar is off. `/vg errors` stays empty. [Needs in-game check: all of it.]
- If it fails, paste: a screenshot of the tile, `/vg errors`, and whether you were in an instance.

### 6.3 Main tank tiles (if you can)

- Do: in a raid, mark a main tank.
- Expect: a small tile for that player at the top left, beside the raid tools, with health in their class colour.
- If it fails, paste: a screenshot and `/vg errors`.

### 6.2c Raid tiles follow their own members' heals, shields, threat and buffs (if you can)

- Do: in a party or raid with Vanguard's raid frames on, have a healer cast a slow heal on one member, shield another, let a third take aggro, and give or cancel your class buff on a fourth. Then have two members swap groups and repeat one of them. Run `/vg perf slow` after a fight with many nameplates up.
- Expect: each tile's incoming-heal bar, shield stripes, threat strip and missing-buff mark change within a moment of the event, as before, and still do after the swap (the tile follows its new member). `/vg perf slow` lists no `event UNIT_AURA` line with calls over 5 ms.
- If it fails, paste: which mark lagged or stuck, on which tile, and the `/vg perf slow` lines.

### 6.4 Preview the party and raid frames alone

- Do: on a profile whose frames you haven't moved (for example a new one from `/vg` → Profiles), out of a group and out of combat, type `/vg preview party`, then `/vg preview 25` and `/vg preview 40`. Open `/vg` → Raid frames, change Width, Height, Style, Sort by role and Groups as, then pick Off under Preview. Turn it on again and attack a training dummy.
- Expect: five sample tiles in a column just above your player frame, centered on it (one Dead, one Offline, a shield and a cross before the tanks' and healers' names), then 10 the same, with two groups side by side; 25 and 40 drawn smaller, at the left of your character with their groups stacked as rows (five across, one group above the next), clear of your pet, focus and player frames and, on a 1366 x 768 screen at UI scale 1, of the roll tracker at the left edge (roll a few times to see it); **Stack big raids at the left** off puts them back over your player frame in columns; each settings change shows on the preview at once. Off hides it, and combat hides it with a chat line. Each of those changes also shows on your real raid tiles at once, out of combat, with no reload tag. [Needs in game: that resizing the secure tiles from the options window re-lays the header's grid at the new size, that a tile's icons stay on its bottom and top-right edges, and that a size changed in a fight applies when it ends.]
- If it fails, paste: a screenshot, `/vg errors` and `/vg frame Vanguard_RaidPreview`.

### 6.5 Raid readiness on the ready-check card (batch 2)

- Do: `/vg` → Town and gear → Instance prep, switch on "Buff checks on the card" (and "World buffs among them"). Out of combat, without a flask, food buff, weapon oil or poison, or your class's raid buffs, type `/vg prep`. Then get each one and type `/vg prep` again; then start a ready check in a group, type `/vg prep buffs` (with a flask, a food buff and a raid buff on, and one unrelated buff), and finally type `/vg errors`.
- Expect: the card lists Flask, Food buff, Fortitude, Mark of the Wild, Arcane Intellect, a weapon row and (with a weapon in the off hand) an off-hand row, each "missing" in red; each row goes when you have the buff. World buffs shows only while you have none. In an instance during combat no buff row appears; `/vg status` saying `aura values hidden right now` also means none. `/vg prep buffs` prints each of your buffs as `name -> Flask` (or Food buff, Fortitude, ...) or `-> no check`, then the names each check looks for, as your client names them; note any buff that should count and says `no check`, and any check whose list looks wrong: those are spell ids to fix. No Lua error.
- If it fails, paste: a screenshot, `/vg errors`, the `/vg prep buffs` lines, and the names of the buffs you have (the spell ids in the code are from the classic database and unchecked on Forever).

### 6.5b Wanted amounts window

- Do: `/vg` → Town and gear → Instance prep → **Set wanted amounts...** (or `/vg prep setup`), out of combat. On step 1 drag the food slider, click **Use suggested**, then Next through to Done. Try `/vg prep want potions 7` afterwards, and `/vg prep`.
- Expect: step 1 has Food & drink, Bandages and Potions sliders; hunters and warlocks get a second step with Ammo or Soul shards; the last step lists your amounts and whether anything is short; Esc, the close button and Done close it; the step caption is small grey type under the title; the amounts take effect at once, and `/vg prep` shows rows against them. No Lua error.
- If it fails, paste: a screenshot and `/vg errors`.

### 6.5c The door card once per visit, a /reload inside included

- Do: with something short (no bandages, say), walk into a dungeon and let the card fade. Type `/reload` inside. Then leave and walk back in.
- Expect: the card shows at the first entry, not after the `/reload`, and again after you leave and walk back in. [Needs in game: that PLAYER_ENTERING_WORLD on Forever reports a `/reload` as one (its second argument true).]
- If it fails, paste: whether it showed after the reload and `/vg errors`.

### 6.6 Group threat panel (batch 2)

- Do: `/vg` → Unit frames, switch on "Group threat panel". In a party with a tank, target a hostile mob out of combat, then pull it. In the open world, then a dungeon, then on a boss, watch the panel; at the same moment type `/run print(C_Secrets.ShouldUnitThreatValuesBeSecret("player", "target"))` and `/vg errors` (this is the threat test).
- Expect: the panel lists the group by threat on your target, highest first, with the tank at the top; it hides when you drop the target or leave the group. If the game prints `true` (threat hidden), the panel must be hidden during the fight, and there must be no Lua error either way. `/vg unlock` lets you move it.
- If it fails, paste: a screenshot, the printed line, which place you were in (world, dungeon, boss), and `/vg errors`.

## 7. Combat visuals: auras, cast bars, nameplates

### 7.1 Target and focus auras

- Do: target a mob that has a buff, put a damage-over-time debuff on it, then type `/focus` with it targeted.
- Expect: debuffs under the target and focus frames, buffs above them, wrapping at the frame width, with timers off by default.
- If it fails, paste: a screenshot, `/vg status` and `/vg errors`. A rejected aura filter word is listed in `/vg errors`.

### 7.1a Weapon enchant sweeps when one runs out

- Do: as a rogue or shaman, put a poison or imbue (or a sharpening stone or oil) on both weapons, the main hand's a few minutes before the off hand's. Watch the two enchant cells left of your buffs as the main hand's runs out.
- Expect: when the main hand's enchant ends, the off hand's cell moves into the first place and its dark sweep keeps the share of time it showed before (it does not jump back to full). Putting an enchant on again starts its sweep full. `/vg errors` stays empty.
- If it fails, paste: a screenshot before and after the main hand's enchant ends.

### 7.1b Target and focus aura sliders (A3-3)

- Do: target a mob that has a buff and carries one of your debuffs, and `/focus` it. Open `/vg` → Unit frames → Target and focus auras. Drag "Aura icon size" to 30, then let go. Set "Debuffs shown" to 3 and "Target's buffs shown" to 0, then back to 8. Untick "Only your debuffs". Set "Target's buffs" to Important, then Yours, then All. Tick "Timer numbers on the icons". Then pull the mob and, during the fight, drag "Aura icon size" back to 20.
- Expect: none of the rows carries a reload tag and the Reload button never shows. About a third of a second after each change holds still, the rows under and over the frames are redrawn with it: larger icons (the focus's 2 smaller), three debuffs at most, no buff row at 0, other players' debuffs dimmed once "Only your debuffs" is off, timer numbers on the icons. A change made in the fight does nothing until the fight ends, then applies; `/vg errors` stays empty throughout. [Needs in game: that a row put away (hidden, on no unit) draws nothing beside the new one; that Important shows anything on a WoW Forever target (the client classes the buffs; none may be classed on vanilla spells); how a large buff row sits against the target cast bar above it.]
- If it fails, paste: a screenshot of the target frame with its rows, the settings you had, and `/vg errors`.

### 7.2 Cast bars

- Do: cast a spell with a long cast time, and have a mob cast at you.
- Expect: your cast bar between the player and target frames with a spark and the seconds left, and a latency segment at the end of your own cast; a gray edge on a cast that cannot be interrupted. Then in `/vg` → Action bars set bar 1 to 6 buttons per row (or turn on bar 6) and cast again: the cast bar now sits just above the taller bar stack, fully visible, never under the buttons.
- If it fails, paste: a screenshot during a cast and `/vg errors`.

### 7.2a Calm HUD

- Do: `/vg` → General → Calm HUD, switch on **Calm HUD** and leave each part on its default. Stand in town with no target, then hover your player frame, your buffs and the XP bar, then target a hostile mob, then pull it and kill it. Click your dimmed player frame and right-click it. Press a key bound to action bar 1 and click a dimmed button.
- Expect: with no fight and no hostile target your player, pet, target of target and focus frames, the action bars, your buffs, the info strip, menu bar and broker strip and the damage meter are faint (about a third), and the XP and reputation bars are gone; the minimap is unchanged. Under the mouse the hovered part is at full strength at once (the XP bar shows again). Targeting a living hostile mob or entering combat brings everything up at once and it stays up through the fight; after the fight with no hostile target it goes quiet again. A friendly target leaves it quiet. Clicking a faint frame still targets, right-clicking opens the menu; the bound key and a click on a dimmed button both cast. Switching Calm HUD off brings every part back to full at once. No error.
- If it fails, paste: a screenshot and `/vg errors`.

### 7.2s Calm HUD choices

- Do: with Calm HUD on, set **Action bars** to Hide and **Minimap** to Dim on the Calm HUD card, then stand out of combat. Press a key bound to action bar 1. Hover where bar 1 is. Then set the info strip's own visibility (`/vg` → Map, Strip visibility) to In combat. Then click the reputation bar while it shows.
- Expect: the action bars are gone and come back under the mouse; the bound key still casts with the bar gone. The minimap is faint, and full under the mouse; clicking it still pings. The info strip follows In combat (hidden out of combat), not the Calm HUD. The reputation list opens from the bar. No error.
- If it fails, paste: a screenshot and `/vg errors`.

### 7.2b Versus deck

- Do: `/vg` → Unit frames, switch on **Versus deck**. Target a mob, cast something, then switch Calm HUD on and stand out of combat. Then run `/vg setup`, pick **Versus deck**, and click through to Done.
- Expect: one dark panel with rounded corners and an accent-coloured border runs from your player frame's left end to your target frame's right end, behind the cast bar, swing timer and cooldown icons between them (all still visible over it); the Vanguard crest sits centred on the panel's top edge; your target's health and power bars fill from the right. The player and target frames have rounded corners too, with no bar colour showing past the curve (no cut corners anywhere on the deck); switching the deck off gives them their cut shield corners back. With Calm HUD on, the panel dims with the frames. Switching it off removes the panel and the target's bars fill from the left again, at once. In setup, Versus deck turns it on with your role's layout (a healer gets the healing layout and click casting); picking another layout turns it off. No error.
- If it fails, paste: a screenshot of the bottom centre and `/vg errors`.

### 7.2t Pet cast bar

- Do: as a warlock with the Imp out (or any pet that casts), let it cast Firebolt at a mob. Dismiss the pet and summon another. Then `/vg unlock` and look for the pet cast bar's handle.
- Expect: a small cast bar just left of the pet frame (between the combo points' spot and the focus's debuffs) fills with each of the pet's casts, with the spell's name and icon and no interrupt diamond, and goes when the cast ends or the pet goes; in unlock mode it has its own handle, "Pet cast bar". No error.
- If it fails, paste: a screenshot during a pet cast and `/vg errors`.

### 7.2c Cursor ring

- Do: `/vg` → Unit frames, tick **Cast ring at the cursor** (nothing needs a reload). Move the mouse around, then cast an instant spell, then a spell with a long cast time, then a channel, and click and hover things under the ring (a button, a unit frame, a world object). Untick the switch.
- Expect: two thin rings with a faint full circle behind them centred on the mouse pointer at every UI scale, following it without lag; the outer ring sweeps away for the length of the global cooldown after the instant spell; the inner ring fills as the long cast goes and empties for the channel, and clears when the cast ends or is interrupted; the sweeps have no numbers, no edge line and no flash; the ring does not stop clicks or tooltips, also in combat; with the switch off it is gone and the pointer is plain. [Needs in-game check: that the global cooldown shows on the outer ring on WoW Forever, and which way each sweep turns.]
- If it fails, paste: a screenshot with the ring in view, `/vg status` and `/vg errors`.

### 7.2d Interrupt mark

- Do: on a class with an interrupt (Rogue Kick, Warrior Pummel or Shield Bash, Mage Counterspell, Shaman Earth Shock, Priest Silence), target a mob that casts and watch the target cast bar. Cast on a mob that can't be interrupted if you can find one, press your interrupt on a cast, then watch the next cast while the interrupt recovers. Do the same with `/focus`. In `/vg` → Unit frames untick **Interrupt mark on cast bars**.
- Expect: a small diamond to the right of the target's bar and the focus's bar during a cast you can interrupt: filled and bright (accent) while your interrupt is ready, hollow and dim (darkened like a cooldown sweep that clears clockwise) while it recovers, ignoring the global cooldown; no mark on a cast with the gray edge, on your own bar, when you know no interrupt, or when the switch is off (gone from a cast on screen at once); it goes with the bar when the cast ends. [Needs in-game check: the spell IDs per class on WoW Forever, that the global cooldown is left out, and which way the sweep turns.]
- If it fails, paste: a screenshot of the bar during a cast, your class and spec, `/vg status` and `/vg errors`.

### 7.2e Low-health vignette

- Do: `/vg` → Combat tools, switch on **Low health: a soft tint round the screen edge**. At full health look at the screen edge, then let a mob (or a fall) take you under half health, then under a fifth, then heal up. Also try it with Reduce motion on, and die once.
- Expect: at full health nothing shows; under half health a soft vermilion tint appears round the edge and grows stronger as health drops, with no pulse and no flicker, in a fight too (including an instance fight, where health is hidden); healing clears it; while dead or a ghost it is gone; it never blocks a click. Switching it off clears it at once. No error.
- If it fails, paste: a screenshot and `/vg errors`.

### 7.2f Status chip (off until switched on: /vg > Unit frames > Readouts)

- Do: tick **Status chip beside your frame** under Unit frames, reload. Out of combat eat some food, then drink, then eat a food that gives Well Fed; wait until each buff ends. Then tick Instance prep's buff checks (`/vg` > Town and gear) and look at the chip with no flask or raid buffs. Start a fight with the chip showing.
- Expect: left of the player frame, level with it (in the Like the game's layout, or on a screen with no room left of the frame, just above the frame's left end instead, clear of its level and name), a small panel with the buff's own icon and Eating, Drinking or Well Fed while that buff is on you (Well Fed in the good color), going when the buff does; with the buff checks on and nothing of those, a warning triangle and Missing: and the first missing buff and how many more, in the warning color, matching `/vg prep`'s buff rows. It is gone the moment a fight starts and back after it, and gone while you are dead. If the buff names are wrong for this client (the chip stays hidden while you eat), paste the aura names from `/dump C_UnitAuras.GetAuraDataByIndex("player", 1, "HELPFUL")`. No error.
- If it fails, paste: a screenshot and `/vg errors`.

### 7.2g Energy spark stops when no tick comes

- Do: on a rogue or a cat-form druid with the spark on (`/vg` > Unit frames), stand still at full energy for ten seconds, then spend some energy and watch the spark.
- Expect: at full energy the spark is gone after about six seconds and stays gone (no spark crossing a bar that is not regenerating); after you spend energy the next tick starts it again and it crosses the power bar every two seconds. [Needs in-game check: that energy ticks keep it going, and whether abilities that give energy nudge its timing (not changed here).]
- If it fails, paste: the class, form and what the spark did.

### 7.2h Right-click destroys a totem

- Do: on a shaman with Vanguard's unit frames on, type `/dump GetCVar("ActionButtonUseKeyDown")` (it should print 1, the game's "Cast action keybinds on key down"). Drop two totems, then right-click one of the cells under the player frame. Do it once more in a fight.
- Expect: the totem you right-clicked is destroyed on the release of the button and its cell clears; the other stays. A left-click does nothing. No error, in combat too. [Needs in-game check: the key-down phase rule was read from the game's SecureTemplates.lua and modelled in the harness, not watched in game.]
- If it fails, paste: what the CVar printed, what happened to the totem and `/vg errors`.

### 7.2u State cues

- Do: `/vg` > General > Motion and sound shows **State cues** ticked. Pull a mob and watch the player frame as the fight starts; on a class with a proc (Mage Hot Streak, Warrior Execute) watch the button as the proc lights and goes; use an ability with a cooldown of several seconds and watch its button when the cooldown ends (also a global-cooldown-only ability); take damage below a third of your health. Repeat with State cues unticked, then with Reduce motion ticked.
- Expect: a brief brass edge pulse round the player frame at the pull; the proc button's glow ring breathing about once a second while the proc lasts; one short flash on the button when its cooldown ends and none at the end of the global cooldown; a slow vermilion pulse round the player frame under a third of your health (in an instance too, where health is hidden), gone when you heal or die. With either switch off none of the four moves (the proc ring still shows, still). [Needs in-game check: all of it; whether `isOnGCD` is plain for action slots in a fight.]
- If it fails, paste: which cue, a screenshot, `/vg errors`.

### 7.2i Unit frames act like the game's: tooltips, tapped grey, Ghost, raid marks, quiet threat

- Do: hover your player, target, target of target, focus and pet frames (a hunter's pet too), then hover the target and a boss frame during a dungeon boss fight. Target a mob another player has tagged. Die, release, and look at your frame (or a released party member's). Put a raid mark on your target (and on a party member). Fight a mob solo with no pet, then with a pet or in a group.
- Expect: each frame shows its unit's tooltip where your tooltips usually sit, and it goes when the mouse leaves; a hunter's pet tooltip adds a line like "Happy: 125% damage" in the mood's colour; in a fight too, unless **Hide unit tooltips in combat** (Tooltips) is on, and `/vg errors` stays empty. The tagged mob's health bar is grey, as on the game's frames and Vanguard's plates. A released player reads Ghost (red on raid tiles too), a feigning hunter in your group does not read Dead. The mark sits centred on the top edge of every frame whose unit carries it, comes and goes at once, and **Raid target icons** (Raid frames page) turns them off. Solo with no pet the threat number above the target frame stays away; with a pet or in a group it shows.
- If it fails, paste: a screenshot of the frame, `/vg errors`, and `/run local i=GetRaidTargetIndex("target") print(type(i), issecretvalue(i))` on a marked mob.

### 7.2j Swing timer dims out of reach, and auto for every class that swings

- Do: on a warrior or rogue with Vanguard's swing timer on, auto-attack a mob, then step out of melee range and back in, swap weapons out of range, and target nothing. Then on a paladin, shaman or druid (Swing timer left on auto), stand idle, then auto-attack a mob.
- Expect: while the target is out of melee range the swinging rows dim (to about 40%) and come back at full strength when you step in, also right after the weapon swap; with no target they are never dim. The paladin, shaman or druid sees no rows at rest and the rows while swinging. `/vg errors` stays empty.
- If it fails, paste: a screenshot in and out of range, your class, and `/vg errors`.

### 7.2k In-combat mark on your frame and your target's

- Do: out of combat, look at your player frame. Target a mob that is not fighting, then pull it, fight it to the end and stand still until combat drops. Target a mob already fighting another player. Do the same with the Versus deck on (`/vg` → Unit frames). Then, in a fight, untick "In-combat mark" on the Unit frames page, and tick it again.
- Expect: out of combat the frames keep their usual edges and no swords show; your health text (100%) ends a little left of the frame's top-right corner. The moment the fight starts small vermilion crossed swords sit on your frame's top-right corner (clear of the pet frame above) and your frame's edge turns vermilion; your target's edge turns vermilion once it is fighting (the mob fighting the other player shows it at once). Both go when combat drops. With the deck on the edges still change, on the rounded frames. Unticking takes the marks off at once, mid-fight, and ticking brings them back. `/vg errors` stays empty. [Needs in game: that the one-pixel edge reads at 1440p, and that `UNIT_FLAGS` comes for the target as it starts and stops fighting.]
- If it fails, paste: a screenshot of the two frames in and out of the fight, and `/vg errors`.

### 7.2l Tooltips: a player's guild and rank, realm and role, and your own item level

- Do: hover a player in a guild (in the world, then on their unit frame), a player from another realm if you can find one, and a party member with a role (in a dungeon group); hover a guildless player and a mob; hover your own player frame with the character pane open. Then `/vg` → Game windows → Tooltips: untick **Guild and rank**, open More settings and untick **Realm, for players of another realm**, **Group role** and **Your own item level**, hovering the same player (or yourself) after each, and tick them again.
- Expect: under the game's own lines the tooltip adds the guild with the rank ("Guild: Night Watch (Officer)"), or only "Guild rank: Officer" when the game's tooltip already names the guild; "Realm: Emberfall" only for a player of another realm, and not when the name line already carries the realm; "Role: Tank", "Role: Healer" or "Role: DPS" for a player with a group role; all in the quiet text colour, above "Target: ...". The guildless player and the mob get none of them. Your own tooltip ends its player lines with "Item level N", the same whole number as the character pane's item level, and no other player's tooltip has that line. Each switch takes its line off on the next hover, with no reload asked for, and brings it back. `/vg errors` stays empty. [Needs in game: whether WoW Forever's own tooltip already shows the guild and the realm, so which wording shows; that no line is doubled; that `GetAverageItemLevel` answers on WoW Forever as the character pane reads it.]
- If it fails, paste: a screenshot of the tooltip, `/run print(GetGuildInfo("mouseover"))` and `/run print(UnitName("mouseover"))` while hovering the player, `/run print(GetAverageItemLevel())`, and `/vg errors`.

### 7.2m Tooltips: item, spell and aura IDs behind one switch

- Do: with a profile where **Item IDs** was ticked before this version, log in and hover an item, a spell on an action bar, a spell in the spellbook and one of your buffs. On a fresh profile do the same. Then `/vg` → Game windows → Tooltips → More settings: tick **IDs on item, spell and aura tooltips**, hover the same four, a debuff on a target and a buff on a raid tile, and untick it again.
- Expect: the older profile shows the IDs at once (its switch is ticked); the fresh one shows none. With the switch on, the item's tooltip ends with "Item ID N", the spell's and each buff's or debuff's with "Spell ID N" in the quiet text colour, once per tooltip; with it off the lines are gone on the next hover, with no reload asked for. A macro's tooltip gets no ID. `/vg errors` stays empty, in a fight too. [Needs in game: that the aura tooltips Vanguard's own buff icons show go through the game's aura tooltip data, so they get the line; that no tooltip shows the line twice.]
- If it fails, paste: a screenshot of the tooltip, what you hovered, and `/vg errors`.

### 7.2n Tooltips: a position for each kind

- Do: `/vg` → Game windows → Tooltips. Set **Unit tooltips in the world** to "at the cursor", **Unit tooltips on frames** to "client default" and leave **Tooltip position** on "corner (movable)". Hover a mob and a player in the world, your target frame, a party or raid tile, a spell on an action bar, a mailbox, and an item in your bags. Then `/vg unlock`, drag the **Tooltip** handle, lock, and hover the bar spell again. Try the other choices on each row, and hover a buff on a friendly nameplate in a dungeon.
- Expect: the world mob's and player's tooltips follow the cursor; the unit frames' and tiles' tooltips sit where the game puts its tooltips; the bar spell's and the mailbox's sit in Vanguard's corner, and move with the handle. The bag item's tooltip stays beside its slot whatever is chosen. Each choice takes effect on the next tooltip, with no reload asked for. A profile from an earlier version shows its one position on all three rows. `/vg errors` stays empty, on the nameplate buff too. [Needs in game: that "mouseover" already names the unit when the game anchors a world unit's tooltip and a unit frame's, so each lands on its own row's choice; raid tiles and party frames count as unit frames.]
- If it fails, paste: which hover landed where, the three rows' choices, and `/vg errors`.

### 7.2o Unit frame sizes (A3-1)

- Do: `/vg` → Unit frames → Frame sizes. Drag Player: width, Target: height, Party: width and Pet: height, then the same sliders to their ends. Do it with the HUD look on Shield, then Tabs, then Plain, with the Versus deck on and off, and with a party of two or more. In a fight drag one, then leave the fight. `/vg errors`.
- Expect: each frame takes the new size as the slider moves, without a reload: the shield points, the name tab, the texts and the bars follow, the Versus deck's panel keeps its border clear of both frames, the party column stays stacked, and the target's debuff row wraps at the new width a moment after the slider holds still. The old sizes (240 by 36 player and target, 120 by 24 target of target and pet, 160 by 30 focus, 160 by 32 party) are on the sliders. In the fight nothing moves; after it the last value applies. `/vg errors` is empty. [Needs in game: all of it.]
- If it fails, paste: a screenshot of the frames and `/vg errors`.

### 7.2p Health and power text formats (A3-1)

- Do: `/vg` → Unit frames. Set **Health as** to Value, Percent, Both and Missing in turn, and **Show power as** to Value, Percent, Both, Missing and Off, looking at your player and target frames and a party member at full and at lower health. Shrink Player: height to its least, then back. Do it once in a dungeon or other place where the game hides health values, with a target selected.
- Expect: the health text follows the choice at once, with no reload: `84%`, `42.8K`, `42.8K  84%` and `-7.1K` (nothing at full health). The power text sits small and outlined at the bottom of the health bar's inner end with the health text on the top line; on a frame too short for both lines it is not drawn, and on a Hairline frame it is mid-bar. Where the game hides the numbers, Both shows the percent alone, Missing shows the amount without its minus sign and a power percent or missing shows the value; nothing errors. Dead and Offline frames show no power text. `/vg errors` is empty. [Needs in game: all of it, above all the hidden-value fallbacks (`UnitHealthMissing`, `UnitHealthPercent`).]
- If it fails, paste: a screenshot and `/vg errors`.

### 7.2q Incoming heals, shields and status marks on the unit frames (A3-1)

- Do: in a party with a healer, have them cast a heal on you and on a party member (and a shield, if a priest is there). Target someone being healed. Look at your player, target and party frames; then `/vg` → Unit frames → Heals, shields and status marks and untick **Incoming heals on your frames**, **Shields on your frames** and **Leader, role, resting and PvP marks** in turn. Repeat on the Shield, Tabs and Plain looks and with the Versus deck on. Be group leader, stand in a city or inn, and flag for PvP (`/pvp`). In a dungeon, look at the bars while the game hides health values. `/vg errors`.
- Expect: a green bar grows from the end of the health fill for the heals on their way, a striped one after it for the shield, on the player, target and party frames only; they fill the same way the health does (toward the character under Shield and the deck, mirrored on the target), the names, numbers and marks stay readable over them, and each switch hides its bar at once. A small crown, tank shield or healer cross, "Zzz" (player frame, resting) and "PvP" row stands over the frame's outer top corner (over the name tab under the Tabs look, inside the party column's gaps), following each change without a reload and moving only out of combat. Nothing overlaps the raid target icon, the combo points or the target's buff row badly (report where it does). `/vg errors` is empty. [Needs in game: all of it, above all the bars at the shield point corners and the row's room.]
- If it fails, paste: a screenshot of the frames with a heal incoming and `/vg errors`.

### 7.2r Portraits and the focus target frame (A3-1b)

- Do: `/vg` → Unit frames → Portraits. Set **Player portrait** to 2D portrait, **Target portrait** to Class icon and **Focus portrait** to 2D portrait. Cycle General → **HUD look** through Shield, Hairline, Rimmed, Tabs and Plain, with the Versus deck on and off, and target a player and a mob. Set a focus that has a target, then clear its target and your focus. Drag Focus target: width and height (under More settings) and unlock to move the frame.
- Expect: no portrait under Shield, Plain with the shield corners on, or the Versus deck, with the bars at their plain width and the row's tip naming them; under Hairline, Rimmed and Tabs a square portrait stands at each frame's outer end (left on the player and focus, right on the target) and the bars step in from it, at once and with no reload. A player target shows its class icon, a mob its portrait. The focus target frame shows beside the focus while the focus has a target, follows it, vanishes when it has none, takes the sliders and has its own handle in unlock mode.
- If it fails, paste: a screenshot of the frames, the three rows' choices, the HUD look, and `/vg errors`.

### 7.3 Nameplates in a pull

- Do: pull three or more mobs.
- Expect: plates coloured by reaction and threat with the level shown, your debuffs on them, and your target's plate with an accent border and diamond. A plate first drawn during the fight uses Vanguard's own icons and switches to the client's after the fight.
- If it fails, paste: a screenshot taken during the pull and `/vg errors`.

### 7.3a Quest marks on nameplates

- Do: take a quest that wants kills or items from mobs (for example "Kill 8 Wolves"), stand where those mobs are with enemy nameplates on, and look at their plates. Kill one, finish the quest's count, then abandon the quest. Target one of the mobs and type `/vg guide probe`.
- Expect: a small gold `!` right of the name on the plates of mobs the quest needs, and none on other mobs; it follows the count (within a moment of a kill's progress) and goes when the quest is done or abandoned. The probe's `C_TooltipInfo.GetUnit` line reads `present, tooltip data, N lines` with a target, `not called (no target)` without. Under `/vg` → Nameplates, "A gold ! by units your quests need" off hides the marks at once. [Needs in game: whether Forever returns quest title and objective lines in the unit's tooltip data (`C_TooltipInfo.GetUnit`) on nameplate units, in and out of combat, and whether a finished objective still carries its line (the mark would stay until the quest is handed in); the game's own `C_QuestLog.UnitIsRelatedToActiveQuest` answer is used first when it says yes.]
- If it fails, paste: a screenshot with the mob's plate and its tooltip, the probe line, and `/vg errors`.

### 7.3b Your debuffs on a plate drawn mid-fight

- Do: in a dungeon, pull a big pack so that more than 40 plates have been drawn (or come back to a pull after a long run), and put your damage-over-time debuff on a mob whose plate appeared during the fight and that already carries another player's or the mob's own debuffs.
- Expect: your debuff shows on that plate (Vanguard's own icons) even when the game hides the debuffs before it, and `/vg errors` stays empty. [Needs in game: whether the client refuses a hidden aura's read one aura at a time (then later auras still show) or for the whole unit (then the plate shows none until the fight ends, as before).]
- If it fails, paste: a screenshot of the plate and `/vg errors`.

### 7.4 Nameplates in a crowd

- Do: in a capital city with friendly player plates on, stand where several players' plates overlap. Click the bar or name of four or five plates in turn, and move the mouse slowly across them. Then turn on the game's option to show only names on friendly players' plates and click one again. Find a player with a defensive cooldown up, or buff a friend yourself.
- Expect: each click targets the player whose bar or name you clicked (not a neighbour), and the name-only option doesn't stop the click. The plate under the mouse has a faint white wash that goes when the mouse leaves. A player's buffs show right of the bar, past the target diamond: their defensives, and on friends the buffs you cast. Mobs show none.
- If it fails, paste: a screenshot with the mouse over the plate you clicked, the name of who got targeted, and `/vg errors`.

### 7.5 Enemy nameplates (#377)

- Do: log in on a character, stand near a hostile creature and look for its plate. Type `/vg plates`. Open `/vg` > Nameplates, untick Enemy nameplates, then tick it again; do the same with Friendly players' and Friendly NPCs' nameplates. Press V, `/reload`, and check that the plates stay as V left them.
- Expect: with the game's enemy nameplates on, hostile creatures in range have a Vanguard plate (a new character is asked once whether to turn them on: step 33.422). `/vg plates` gives plates drawn, how many are attackable, and Enemy on. Each switch hides and shows that kind of plate, and the Enemy switch follows V. After the reload Vanguard does not turn enemy plates back on. [Needs in game: that nameplateShowEnemies, nameplateShowFriendlyPlayers and nameplateShowFriendlyNPCs are the Forever 16001 CVar names (nameplateShowFriends is not: GetCVar gives nil) and that the client keeps them after a reload.]
- If it fails, paste: the `/vg plates` line, a screenshot, and `/vg errors`.

### 7.5a Health numbers on enemy plates

- Do: stand near hostile mobs and a friendly NPC with plates on. Open the game's options → Nameplates → Info display and tick Current health percent; look at the plates. Tick Current health value too, then untick the percent. Open `/vg` → Nameplates and untick "Health value on enemy plates". Tick "Health percent on enemy plates" during a fight and watch the plates when it ends. Drag Height to 8 on the same page.
- Expect: each box shows its number at the right end of every enemy plate's bar, small and outlined (the value left of the percent when both are on), following the mob's health as you hit it; the friendly NPC's plate shows none. Vanguard's two rows tick and untick with the game's boxes, and the game's boxes follow Vanguard's rows; a row ticked in a fight takes effect when it ends. At height 8 no numbers show. [Needs in game: that the percent reads right on a mob whose health the client hides (it formats the hidden number, which the harness can't), that `CVAR_UPDATE` fires when the game's box changes so the plates follow at once, and how the numbers fit a 10-high bar.]
- If it fails, paste: a screenshot of a plate and `/vg errors`.

### 7.5b Nameplate sliders (A3-3)

- Do: stand near three or more mobs with enemy plates on, one of them carrying your debuff, and open `/vg` → Nameplates. On the Size tab drag Width from end to end, then Height, then "Name text size" and "Health text size" (with the game's Health percent box ticked). On the Auras tab drag "Aura icon size" to 26 and let go, set "Your debuffs shown" to 1, then 6, set "Buffs on players" to 0 near a friendly player with a buff of yours, then to 4, and untick then tick "Timer numbers on your debuffs". On the Display tab untick "Cast bar" while a mob casts, then tick it. Pull the mobs, and during the fight drag Width to 200 and "Aura icon size" to 14; watch the plates when the fight ends. `/reload` and look again.
- Expect: no row on the page carries a reload tag and the Reload button never shows. The bars follow the Width and Height sliders while you drag; the click area and the cast bar follow the bar. The name and level grow and shrink with "Name text size", the debuff row moving up to stay clear of the name, and the numbers on the bar with "Health text size"; at 100% both are as before. About a third of a second after an aura slider holds still, the icons on every plate are redrawn at the new size or count, with no leftover icons beside them and no hitch; the soft-target icon stays clear of the debuff row. The cast bar goes at once and comes back on the next cast. In the fight nothing changes until it ends, then every plate takes the last values. After the reload the plates look the same as before it. `/vg errors` stays empty throughout. [Needs in game: that a row put away (emptied, hidden) draws nothing; that moving a client aura container out of combat raises nothing; how long remaking the rows of 40 plates takes (`/vg perf`); that a plate first shown again after a change, in and out of combat, ends at the new size; and, in a dungeon with friendly plates the game keeps for itself, that changing a slider raises no forbidden-object error.]
- If it fails, paste: a screenshot of the plates, the slider values, `/vg perf` if it hitched, and `/vg errors`.

### 7.5c Target plate size (A3-3)

- Do: with several enemy plates up, set `/vg` → Nameplates → Size → "Target plate size" to 130%. Target one mob, then another, then nothing (Escape); do the same during a fight. Untick "Mark your target's plate" on the Display tab and target a mob again. Click the larger plate's name and bar, and a plate that overlaps it.
- Expect: the plate of your target is drawn about a third larger than the others (name, bar, debuff icons and cast bar together), growing around its centre, and the plate you leave goes back to the common size at once, in a fight too. Its border is still one crisp pixel and its debuff icons' edges are not thick or blurred. With the mark off the plate is still larger, without the accent border, glow and diamond. Clicks land on the plate you click. `/vg errors` stays empty. [Needs in game: that the client lets an addon rescale its frame on a plate in combat, as it lets it show and move one; how the larger plate stacks against its neighbours (the client stacks by Vanguard's box); that icons keep crisp edges at 115% and 130%.]
- If it fails, paste: a screenshot with a target selected, the slider's value, and `/vg errors`.

### 7.5d Names only on friendly plates (A3-3)

- Do: in a city with Friendly players' and Friendly NPCs' nameplates on, tick `/vg` → Nameplates → Display → "Names only on friendly plates". Look at players, NPCs and a hostile or attackable unit (a training dummy, a duel partner before and after the duel starts). Click a friendly name. Walk so a friendly player is behind a wall. Untick the switch.
- Expect: friendly players and NPCs show only their name, players in their class colour and NPCs in the friendly green, with no bar, level, border, buffs or cast bar; a quest `!`, a raid target icon and the game's soft-target icon (the speech bubble) still show. Attackable units keep the whole plate, and a duel partner gets the bar when the duel starts and loses it when it ends. A click on the name still targets the unit. Unticking brings every bar back at once, and no reload is asked for. `/vg errors` stays empty. [Needs in game: that a font string told to ignore its parent's opacity draws while Vanguard's frame is at zero opacity; whether the name then ignores the game's own fading of far or hidden plates (expected: yes, it reads at full strength); where the raid target icon sits without a bar; that the click area is unchanged.]
- If it fails, paste: a screenshot of friendly and hostile plates side by side, and `/vg errors`.

### 7.6 Fight recap

- Do: under Combat tools tick "Recap in chat after each fight". Fight a mob for a few seconds (in a group, interrupt or dispel something if you can). Type `/vg recap`, then `/vg recap party` in a group. In the fight's first seconds type `/vg recap`. Then type `/run for _, k in ipairs({"Interrupts","Dispels","DamageTaken","Deaths","AvoidableDamageTaken"}) do print(k, Enum.DamageMeterType[k]) end` and paste what it prints.
- Expect: half a second after the fight a chat line "Fight recap: Interrupts 1  ·  Dispels 0 ..." with only the parts the meter had; the same for `/vg recap`; `/vg recap party` sends that one line to party chat; during the fight `/vg recap` says the meter is hidden until the fight is over. [Needs in game: that those Enum.DamageMeterType keys exist, that a session of each has combatSources with isLocalPlayer and totalAmount, that Deaths lists one line per member who died, and that SendChatMessage to party works from a slash command.]
- If it fails, paste: the `/run` line's output, the recap line and `/vg errors`.

### 7.6a Chain pull (fight history and recap)

- Do: with Fight history and the recap on, kill a mob and pull the next one at once (within half a second: a ranged pull or an add already on its way). After the second fight, hover the fight history strip and type `/vg fights`.
- Expect: both fights are listed, the first with its own length and DPS; a recap line for the first fight appears as the second begins. [Needs in game: that the game's meter has finished the first fight's figures when the next pull starts; if its DPS or length looks short, say so.]
- If it fails, paste: `/vg fights` and `/vg errors`.

### 7.6b The game's damage meter lines stay flat

- Do: with the game's damage meter shown (its own setting) and "Damage meter in the Vanguard look" on under Combat tools, fight two or three mobs one after another, then look at the meter's lines, and scroll its list if it has more lines than fit.
- Expect: every line is a flat theme bar over a dark inset after each fight, with no gradient or shaded background behind it, including lines that appear only after the first fight. [Needs in game: that the game's own background art never comes back on a line.]
- Also expect (header and breakdown): the meter's minimise button is a small Vanguard control showing two arrows pointing in; click it and the meter folds and the arrows point out (expand), then click it again. Log out with the meter folded and back in: it shows expand. The cog sits on a flat plate, the segment drop-down (Current) is flat, and the meter type keeps its text with a theme arrow. In a fight, click a line: the breakdown opens as a flat panel with flat lines, a thin scroll bar and the Vanguard cross, with no error. [Needs in game: that every click (minimise, cog, drop-downs, close) still works, and that nothing errors in combat.]
- If it fails, paste: a screenshot of the meter after the fight in which the shading came back, and `/vg errors`.

### 7.7 Vanguard meter (off until switched on: /vg > Combat tools > Vanguard meter)

- Do: type `/vg meter on` and fight a mob for a few seconds (in a group if you can); click the panel's title; type `/vg meter hps`, then `/vg meter dps`. Then type `/run for _, k in ipairs({"Dps","Hps"}) do print(k, Enum.DamageMeterType[k]) end` and paste what it prints.
- Expect: a flat panel at the bottom right, just left of the bags and menu bar, clear of the tooltip when you hover a player (move it with `/vg unlock`; turn the game's meter off in its settings to see only this one), "Damage per second", with up to eight bars in class colors, each with a number, a name and a figure, yours in the accent; the figures update during the fight and stay after it; the title switches to "Healing per second" and back. In an instance, if the game hides values, lines may be blank or "No damage yet this fight", never an error popup. [Needs in game: that the two Enum.DamageMeterType keys exist, that a session's combatSources lines carry name, classFilename, amountPerSecond and isLocalPlayer, that SetValue, SetMinMaxValues and SetText accept the hidden values in combat, that AbbreviateNumbers does too, and that the panel is wide and tall enough to read. `/vg errors` must stay empty.]
- If it fails, paste: the `/run` line's output, what the panel shows in combat and `/vg errors`.

### 7.7a Meter kinds, segments, spell panel and report

- Do: with the meter on after a fight with a group (or alone): click the meter's title several times, then right-click it; click your own line; click it again; click another line; click the spell panel's title; click the Report and Reset buttons on the meter's title row; after a fight look at the percentages on the lines and in the spell panel; under General → Layout pick the Vanguard meter frame and drag Its width wider and narrower. On the Deaths view click a line: the chat should get "Death recap:" with a link that opens the game's recap. Out of combat type `/vg meter report`, `/vg meter report party 3`, `/vg meter overall`, `/vg meter interrupts`, `/vg meter reset`. Paste the output of `/run for _, k in pairs(Enum.DamageMeterType) do print(k) end` and of `/run for _, k in pairs(Enum.DamageMeterSessionType) do print(k) end`.
- Expect: each left click moves the title through Damage per second, Healing per second, Damage done, Healing done, Damage taken, Interrupts, Dispels, Deaths and round; a right click through this fight, Overall ("... · Overall") and Previous fight; a click on a line opens a panel left of the meter (right of it once you move the meter to the screen's left edge) titled with the player's name and listing their spells (name, bar, total), top first; clicking the same line again or the panel's title closes it; the report prints one line "Damage per second: 1. Name 12.3K  2. ..." (and to the party with a channel); `reset` says the game's meter was reset and the lists empty. [Needs in game: that every kind and segment key exists in the enums, that GetCombatSessionSourceFromType takes a line's sourceGUID and returns combatSpells (spellID, totalAmount) already sorted, that C_Spell.GetSpellName takes a spell ID, that Overall and Expired mean "all fights" and "the previous fight", what the total of Interrupts, Dispels and Deaths lines means, and that the panel's spell list is empty rather than an error in combat. `/vg errors` must stay empty.]
- If it fails, paste: the two `/run` outputs, the title after each click, `/vg errors`.

### 7.8 Personal resource display

- Do: turn on the game's personal resource display (Options → Combat → Personal Resource Display, or `/console nameplateShowSelf 1`), stand still and look under your character; take a hit and spend some mana, rage or energy. Then turn the Nameplates module off under `/vg` → Modules, reload and look again.
- Expect: the health and power bars under your character are flat bars in the theme's bar texture on thin slate panels, with no grey rounded backdrop behind them; their colours (class or green health, the power's colour) and values are the game's, they fill and empty as the game's did, any numbers on them are in the plates' outlined font, and they sit where Edit Mode puts them. With the module off they are the game's own again. [Needs in game: that `PersonalResourceDisplayFrame` is the display on Forever (its addon is gated to mainline, which Forever matches) and that the client makes no nameplate for "player" there; if it does, Vanguard draws its own plate on it as on any other.]
- If it fails, paste: a screenshot under your character and `/vg errors`.

## 8. Quests

### 8.1 Quest dialog

- Do: under `/vg > Quests` tick Accept quests and Turn in finished quests (they are off by default). Talk to a quest giver who offers three or more quests. Press a number key, Space and Escape in turn. Then talk to a quest giver again without Shift (a quest is accepted for you), and once more holding Shift.
- Expect: Vanguard's dialog at the bottom centre, the NPC's name at the top in the window-title type (there is no close button: Goodbye and Escape end the talk), with numbered lines in difficulty colours, each led by a gold `!` (a quest you can take), a gold `?` (ready to turn in) or a grey `?` (in progress); Goodbye sits alone at the far left of the buttons; the number picks a line, Space or Enter presses the main button (Accept, Continue or Complete; with only Goodbye on the page, that), Escape says goodbye; in combat number keys, Space and Enter go to the game (Escape still says goodbye); without Shift the ticked automation runs; with Shift held, no automation runs and the dialog stays open for you.
- Also expect (a fight with the dialog open): talk to a quest giver, pull a mob that reaches you (or get hit) with the dialog still open, and finish the fight without closing it. During the fight Space moves or jumps as usual; once the fight ends, Space and the number keys work in the dialog again without you clicking anything or turning a page. [Needs in game: that the keys come back on PLAYER_REGEN_ENABLED, and that Escape closes the dialog during the fight.]
- Also expect (the game's windows, no reload): under `/vg > Quests` tick `Use the game's quest windows for now`, then talk to a quest giver: the game's own gossip and quest windows open, and Vanguard's dialog does not. Untick it and talk again: Vanguard's dialog is back. With the dialog open, tick it: the talk moves to the game's window. Then set `Hold a key to open the game's windows` to Ctrl, hold Ctrl as you talk to a quest giver and choose a quest in the game's gossip window: all of that talk is the game's; the next talk without the key is Vanguard's. [Needs in game: that the game's window handlers show their window when run from Vanguard's event handler, that a talk handed back mid-way shows the right page, and that nothing is reported under `/vg errors`.]
- Also expect (a flight master): talk to a flight master with no quests for you. The flight map opens at once, with no Vanguard dialog in between, as with the game's own windows. An NPC with several options, or a quest as well, still opens the dialog. [Needs in game: which NPCs the client flags `selectOptionWhenOnlyOption` on Forever, and that `C_GossipInfo.SelectOptionByIndex` opens the flight map from an addon.]
- Also expect (reward captions): open a quest that offers a choice of rewards and also gives something anyway, then hand it in, and open the same quest in the quest log. Before you take it, the choices sit under `You will be able to choose one of these rewards:` and the rest on its own row under `You will also receive:`; on the hand-in page the first caption reads `Choose one of these rewards:`; a quest with one reward item reads `You will receive:`; a quest that needs items handed in shows them under `Required items:`. The quest log shows the same captions as the first page. Of two or more choices, the one that sells for most has a small gold crown in its top-right corner (hover each to compare the sell prices); two choices at the same price show no crown; the upgrade arrow, when there is one, stays at the icon's top-left. [Needs in game: the client's wording of each caption, and that no caption overlaps a card.]
- Also expect (needs and failed): take a quest that suggests a group (an elite quest). The dialog shows `Suggested Players [n]` in grey under the objectives, and the quest log shows the same line under the objective rows. A quest that costs money to hand in shows `Required Money:` with the cost on that line in the log, red while you carry less. A failed quest (let a timed or escort quest run out) shows a red `Failed` where its objectives were. [Needs in game: the wording, and that C_QuestLog.GetRequiredMoney and GetSuggestedGroupSize answer on Forever.]
- Also expect (a quest that costs money to hand in, if you find one): with Turn in finished quests ticked, talk to its NPC. The dialog stays open for you (automation leaves it alone), the hand-in page reads `Costs 5g 0s 0c` (the quest's price) at the bottom left, and Complete asks `Completing <title> costs ... Complete it?`: No ends the talk and keeps your gold, Complete takes the reward and the money. [Needs in game: which Forever quests cost money, and `/dump GetQuestMoneyToGet()` on the hand-in and reward pages of one.]
- If it fails, paste: a screenshot and `/vg errors`.

### 8.2 Long quest text

- Do: open a quest with a very long description.
- Expect: the text fits or scrolls inside the panel, with no overflow outside it; when it scrolls, a thin grey thumb shows in the panel's right margin and soft edges fade the text at the top and bottom.
- If it fails, paste: a screenshot and the quest name.

### 8.3 Quest log

- Do: fill the quest log (as many quests as it lets you take; the limit on Forever is not confirmed), then press the quest log key and type `/vg quests`.
- Expect: Vanguard's log, titled `Quest log` with your quest count (`12 quests`) beside the title, with quests under their zones (each zone a small grey capitals header with a chevron, down while open and right while folded: click it to fold the zone), `[12] Title` lines in difficulty colours, the chosen quest marked by an accent bar along its left edge and a faint wash, a thin scroll thumb beside a list or quest text longer than its column, and Track or Untrack, Share and Map along the right, and Abandon (red label) alone at the far left, for the chosen quest. Click Track or Untrack, then Shift-click another quest: the button flips each time and the tracker follows; if the game refuses, chat says `The game didn't track ...` with the count tracked. Hover a reward card (a quest with an item reward): the item's tooltip shows beside it and goes when you leave. [Needs in game: the tooltip must show for both choices and fixed rewards.] Ctrl-click two quests: both look chosen and the red button reads `Abandon 2`; Ctrl-click one again to unmark it. Click Abandon: a question names the marked quests; No leaves them, Abandon removes them from the log. Abandon a quest that gave you a quest item (a sack or a letter you carry): the game's confirmation names that item. [Needs in game: that C_QuestLog.AbandonQuest exists and works after SetAbandonQuest, several in a row, and that `C_QuestLog.GetAbandonQuestItems` lists a vanilla quest's items on Forever.] If it is off, `/vg quests` says `Vanguard's quest log is off (/vg > Quests).`
- Also (objective rows): choose a quest with a counted objective (kill or collect) and one without a count (explore, talk to). Expect an `Objectives` header and one 28 px row each: a count at the right edge (`3/8`) with a thin accent bar under the row while it is open; a plain objective with no count and no bar; a done one with a check mark and muted text. Kill one more and the count and bar follow. [Needs in game: that objective text ends or starts with `x/y` on Forever; if it reads another way the row shows the whole text and no count.]
- If it fails, paste: a screenshot and `/vg errors`.

### 8.3b Quest log on a narrow window

- Do: with the game in a windowed or 4:3 resolution under 1040 units wide (for instance 1024x768 at UI scale 1), open the quest log with `/vg quests` without having moved it.
- Expect: the whole window is on the screen, its quest list column included (nothing cut at the left edge). [Needs in-game check: that the client moves the clamped, centre-anchored window fully on screen.]
- If it fails, paste: a screenshot and `/vg frame Vanguard_QuestLog`.

### 8.3c Zones you fold in the game's quest log

- Do: under `/vg` → Quests switch **Open folded zones in the quest log** off (no reload). Open the world map's quest list, fold a zone by its header, close the map, then zone (a boat, a hearth or an instance door) and open the map's quest list again. Then open Vanguard's quest log. Switch the row back on and zone again. Last, switch Vanguard's quest tracker and Vanguard's quest log both off, reload, fold a zone in the game's quest log and zone.
- Expect: with the row off the zone you folded is still folded after closing the map and after zoning, and its quests are missing from the tracker's `Quests: N% of the XP to level` line until you open it; opening Vanguard's quest log opens every zone. With the row on again every zone is open after the next zone-in. With the tracker and the quest log both off the game's quest log stays exactly as you fold it, whatever the row says.
- If it fails, paste: which zone opened and when, the state of the three switches, and `/vg errors`.

### 8.3a Quest history

- Do: turn in a quest on one character, then log in on another character on the same account and talk to a quest giver offering that quest (or open it in the quest log if you have it). Type `/vg quests history` and `/vg quests history 3`. Under `/vg` → Quests, switch off "Remember who finished each quest" and turn in another quest.
- Expect: in Vanguard's quest dialog on the quest's details page, a muted line under the text and objectives, `Done on Name-Realm · today` (then `yesterday`, `3 days ago`; a quest turned in during the evening still says `today` until your computer's midnight, even past midnight UTC); the same line under the objectives in the quest log. For a repeatable quest turned in on the same character, `Done on this character`. `/vg quests history` prints `Latest N quest turn-in(s), of M remembered:` and a line per quest, `Title · Name-Realm · today`, newest first, at most the number you gave (25 at most). Switched off, the lines are gone, nothing new is remembered and the command says `Quest history is off (/vg > Quests).` [Needs in game: that `QUEST_TURNED_IN` fires on Forever with the quest's id first, that a quest's title is still known to `C_QuestLog.GetTitleForQuestID` after it is turned in (else the list reads `Quest 12345`), and how the muted line reads under a long quest text.]
- Also expect (quests done before Vanguard, and the button): on a character that finished a quest before Vanguard was installed, if the game offers it again (a repeatable one, say), its details read `Done on this character`; say if you never see a quest the game offers again. Under `/vg` → Quests → Quest history, press `List latest turn-ins`: chat prints the same list as `/vg quests history`; switch history off and the button greys. [Needs in game: that `C_QuestLog.IsQuestFlaggedCompleted` is true there, and whether a repeatable quest stays flagged after its reset.]
- If it fails, paste: a screenshot and `/vg errors`.

### 8.4 Quest tracker overflow

- Do: watch more quests than fit under the info strip, then click the QUESTS header at the top of the tracker, and again.
- Expect: the tracker's header reads `QUESTS` in small grey capitals with the number of quests you watch after it and a chevron before it; clicking it folds the tracker down to that header (the brass line stays under it) and clicking again opens it. A `+N more` line at the bottom of the tracker. Click it: the tracker grows to at most 10 quests, ending in `Show fewer` (with `· +N more` past ten). `/reload`: it is still expanded. Click `Show fewer` to fold it.
- Also expect (Legacy challenges): with a challenge tracked in the game (its Legacy window), a `Legacy challenges` heading sits under the quests with the challenge beneath it, its criteria as rows (`…` at the left, `2/3` at the right edge) and `Complete` once done. Right-click the challenge: it leaves the tracker. With none tracked, no heading. A heading never shows alone: when no challenge fits under it, it is left out and the `+N more` line counts the challenges. [Needs in game: how a Forever client tracks a challenge, and that its criteria text reads as above.]
- Also expect (timed quests): take a timed quest (an escort, or one that says "Hurry!") and watch it. Under its title, above its objectives, a gray `Time left 4:32` line counts down once a second; it goes when the quest is done or abandoned, and no countdown shows anywhere else on the screen. [Needs in game: that the Forever client reports the timer to addons (`C_QuestLog.GetQuestTimers`); if the line never shows while the quest is timed, say so.]
- Also expect (tooltips and failed quests): hover a quest title in the tracker. It lights with a faint wash and a tooltip shows its title, its objectives in full and a muted line `Click: open · Shift-click: point the arrow · Right-click: stop watching`; a challenge's says `Right-click: stop tracking`, and the `Legacy challenges` heading shows nothing. In a fight, no tooltip. Let a timed quest run out (or fail an escort): its block reads `Failed` in red in place of its objectives. [Needs in game: that `C_QuestLog.IsFailed` is true for a failed quest on Forever.]
- Also expect (recipes): open a profession window and track a recipe (its track checkbox or Shift-click as the game offers). A `Recipes` heading sits after the quests and challenges with the recipe beneath it and a row per reagent, `Linen Cloth` with `2/4` at the right edge, gray until you have enough, then muted gray with a check; buy or craft a reagent and the count follows. Left-click the recipe: the profession window opens on it. Right-click: it leaves the tracker, and the heading goes with the last one. [Needs in game: that a reagent the client hasn't cached joins the list a moment later.]
- Also expect (objective rows and the followed quest): each objective in the tracker is a row: its name at the left (no `- ` before it) and its count such as `3/8` at the right edge, lined up down the tracker. Finish one: it turns muted gray with a small check before its name, rather than turning green. The quest the arrow names has a thin brass line down its left edge; walk until the arrow moves on to another quest and the line moves with it within a second or so; Shift-click another and the line goes to it at once, with its step line. A quest item button beside a quest still sits just left of its block and works in and out of combat, and the line does not cover it. [Needs in game: that long objective names cut short before the count rather than run under it, and that the line reads as one quest's mark, not a divider.]
- If it fails, paste: a screenshot.

### 8.4a Quest arrow

- Do: watch two or three quests with unfinished objectives in the zone you are in, stand still, and turn your character slowly round. Then walk toward the quest the arrow names, finish one quest's objectives, and Shift-click a different quest in the tracker. Type `/vg unlock`, drag the arrow, `/vg lock`.
- Expect: a small panel at the top centre with an accent arrow, the quest's title and `230 yd` under it. The arrow points at the quest's area on the ground and turns as you turn (up means straight ahead). The distance falls as you walk. When a quest is ready to turn in, the arrow moves to its turn-in unless another objective is much nearer, and chat says `Arrow: <title>.` when it moves on from a finished quest. A Shift-clicked quest holds the arrow until it leaves the log. Watch a quest in another zone and stand where the game's own pin points you toward it: the arrow points the same way (the zone exit or a boat), or, if the client gives no next waypoint, reads `yd, no direction` with a faint arrow; `/vg guide probe` lines `GetNextWaypointForMap` say which the client has. The panel moves with the other handles. [Needs in game: that the arrow points the right way (the sign of the turn), that distances match the game's own pin, and how it reads in an instance.]
- Also expect (arrival, turn-in and the Pin button): walk right up to an objective's area: under about 15 yards the distance reads `Here` in green and the arrow goes faint (report the yards if it comes too early or late; on a flight it keeps the distance). Finish a quest: the arrow turns gold and reads `Turn in · 230 yd`. Shift-click a quest in the tracker: a small pin tile shows at the panel's right edge; hover it (`Pinned (Shift-click in the tracker)`, `Click: follow the nearest quest.`) and click it: chat says `Arrow: nearest quest.`, the arrow goes back to the nearest quest and the tile goes. Set a `/way 50 50` first, then pin and un-pin: the waypoint stays. Clicking or turning the camera over the rest of the panel works as if it weren't there. [Needs in game: that `C_SuperTrack.SetSuperTrackedQuestID(0)` lets the game's own marker go, and the right "Here" distance.]
- If it fails, paste: a screenshot with the arrow and the quest on the map, and `/vg errors`.

### 8.4b Questing conveniences

- Do: with a quest or two in the log that give XP and a level below the cap, look at the foot of the tracker and open the quest log. Under `/vg > Quests` switch off the line under the quests, then each quest's XP in the quest log list, then tick them again. Accept a new quest from an NPC with Watch a quest when you accept it on, and again with it off. Then tick Accept shared quests, have a party member share a quest (their Share button), and repeat it holding Shift.
- Expect: a muted `Quests: 62% of the XP to level` line under the last quest (above `+N more` when that shows), which follows the quests you take and abandon and is gone at the level cap or when no quest gives XP; each quest line in the quest log shows `1,250 XP` in muted type at its right edge with the title cut short, not overlapped; the switches take effect at once. A newly accepted quest appears in the tracker without you watching it (off: it does not, unless the game's own auto-watch does). A shared quest is accepted for you with `Accepted: <title> (shared by <name>)` in chat and no dialog; with Shift held, or the switch off, the dialog opens as usual. With Turn in and the best-seller switch on, handing in a quest with a choice of rewards says `Turned in: <title> (took <item>: sells for most)`. With Accept quests on and a full quest log, an offered quest is not reported as `Accepted`; with no quests at all the quest log list reads `No quests yet. Quest givers show a ! over their heads.` [Needs in game: that the XP numbers match the quest dialog's, that QUEST_ACCEPTED arrives with the quest id in the log, that the game refuses a watch past its limit quietly, and that the quest dialog's `npc` unit is the sharing player for a shared quest.]
- If it fails, paste: a screenshot and `/vg errors`.

### 8.4d Quest spots on the minimap

- Do: with quests in your log in the zone you are in, look at the minimap, walk toward one quest's area and away from another, then turn on the game's Rotate Minimap option and turn round.
- Expect: a small dot in your accent on the minimap over each quest's area (the same spots as the world map's quest blobs), a gold `?` for a quest ready to turn in, drawn over any dot it overlaps; Shift-click a quest in the tracker and its mark grows a size; a quest farther than the minimap shows sits faint on its edge in its direction and slides in as you approach. With Rotate Minimap on, the marks turn with the map. `/vg guide probe` shows `C_Minimap.GetViewRadius: present`. [Needs in game: that the marks sit on the right spots at every zoom, and that the dot reads clearly on busy ground (grass, snow, desert, a city) on both the square and the round minimap.]
- If it fails, paste: a screenshot of the minimap and the world map, and `/vg errors`.

### 8.4e The quest arrow and the minimap spots in a fight

- Do: with the quest arrow showing and quest spots on the minimap, pull a mob and run about 50 yards while still in combat, turning as you go. Kill a mob a watched quest counts while still in combat. Then leave combat and stand still for two seconds.
- Expect: while you run in combat the arrow keeps the turn and distance it had and the minimap spots stay where they were; the kill that changes the quest log redraws the arrow at once; within a second of the fight's end the arrow points the right way with the right distance and the spots are in the right places. No stutter and no Lua error. Say if the held arrow is misleading while you run: the rest in a fight is new in this build and can be limited to the heavier once-a-second work.
- If it fails, paste: what the arrow and the spots showed and for how long after the fight, and `/vg errors`.

### 8.4f Best-selling reward never picked over an upgrade

- Do: with Turn in finished quests, Pick the reward that sells for most and Gear upgrades all on, hand in a quest whose reward choices include a piece with the green upgrade arrow that is not the one that sells for most. Then hand in one whose choices have no arrow.
- Expect: with an arrow among the choices the reward page stays open for you to choose and nothing is taken; without one the best seller is taken and chat says `took <item>: sells for most`.
- If it fails, paste: the rewards, which had the arrow, the chat line, and `/vg errors`.

### 8.5 Levelling helpers

- Do: watch a quest worth XP, hover the XP bar, kill a few mobs that give XP, turn in nothing yet, then let your food fall under the wanted count (`/vg prep want food 20`) by using or selling some.
- Expect: the quest's XP under its objectives in the tracker; the XP bar's tooltip lists what is left, how far through, rested, `Kills to level` (after your first kill, and not changed by a quest turn-in) and `XP in finished quests` (only quests ready to turn in); one `Running low: Food & drink n / 20.` line in chat when food drops under the count, nothing further until it has been back at 20 and drops again, and nothing during a fight (it appears after).
- If it fails, paste: a screenshot, the chat line and `/vg errors`. Say which came first in chat: the XP message for a kill or the XP bar moving.

### 8.5a XP and reputation numbers centred

- Do: while levelling, hover the XP bar with no faction watched. Then watch a faction (Escape → Reputation → Show as experience bar). In `/vg` → Bars and bags set Numbers to "always" (it needs a reload). Look at the two bars at the bottom, then set Text size under General to 130% and look again.
- Expect: the XP numbers ("Level 9  3.1K / 6.5K (47%)") in the middle of the XP bar, not at its left end. With a faction watched, the reputation numbers centred just above the reputation bar, both lines readable and not on top of each other, at both text sizes. [Needs in-game check: how far apart the two lines sit at 100% depends on the font's real line height.]
- If it fails, paste: a screenshot of the two bars.

### 8.5b Reputation bar tooltip and click

- Do: watch a faction and hover the reputation bar; click it; close the character window, start a fight (a training dummy) and click the bar again. If a character has a faction at Exalted, watch that one.
- Expect: the bar's numbers start with the standing (for example "Darnassus  Friendly  1.2K / 6.0K (20%)"); the tooltip shows the faction, Standing, "To Honored" with what is left, how far through and "Click: the reputation list"; the click opens the character window on its Reputation tab; in the fight nothing opens and chat says to try after it. An Exalted faction shows a full bar reading "Name  Exalted" with no numbers, and its tooltip only the standing.
- If it fails, paste: a screenshot of the tooltip, `/vg probe`'s `watched faction:` line and `/vg errors`.

### 8.5c Reputation bar at the level cap

- Do: on a character at the level cap (or with the XP bar turned off under Modules → XP and reputation), watch a faction and look at the bottom of the screen. If you can, ding the cap with a faction watched.
- Expect: the reputation bar sits just above the screen's bottom edge, in the XP bar's spot, with no empty gap under it; at the ding it moves down (after the fight, if you ding in one). A reputation bar you dragged in `/vg unlock` stays where you put it.
- If it fails, paste: a screenshot of the bottom of the screen.

### 8.6 Quiet the game

- Do: `/vg` → Game windows → "Quiet the game". Switch on "Hide the red error line", then press a key that fails (jump into a wall of mobs' "Not enough mana", or use an ability on cooldown). Switch on "Hide the zone names that fade in", then walk into a new zone and subzone. Pick a "Furthest camera zoom (the game's setting)" value and scroll out. Have a stranger (or an alt) invite you to a group and to a guild with "Decline group invites..." and "Decline guild invites" on, then once from a friend. Die in a battleground with "Release at once..." on, then once more with a soulstone on you (or as a shaman with Reincarnation ready).
- Expect: no red error text; no zone or subzone name fades in (switching either off brings it back without a reload); the camera zooms out further than the game's default; a declined invite closes its prompt (the guild invite window too: it does not stay up with its Join button) and says `Declined a ... from <name>.` in chat, a friend's or guildmate's group invite still shows; you release at once in a battleground and not in an arena or a dungeon; with a soulstone or Reincarnation ready the game's death dialog stays and offers it. [Needs in game: that `C_DeathInfo.GetSelfResurrectOptions` lists the soulstone with `canUse` true at PLAYER_DEAD.]
- If it fails, paste: which switch, what you did, and `/vg errors`.

### 8.6a The error line keeps quest progress

- Do: with "Hide the red error line" on, kill a mob for a quest objective (or loot a quest item) and, while its yellow progress line is still up, cast at a target out of range. Then try to open the keyring (a red line the game adds outside the error event). Then, with full bags, loot an item; and cast out of range again while "Inventory is full" is still up. If you can, also try a 26th quest with a full log, and loot a corpse a party member just emptied.
- Expect: the yellow progress line (`<mob> slain: 3/10`) stays on screen for its usual time, the out-of-range and keyring red lines never show, and the error voice and sound play as they do without Vanguard. "Inventory is full" (and "Your quest log is full", "Already looted", "You can't carry any more of those") stays, also when an out-of-range error comes after it (then it may stay up to twice its usual time, never on and on). With the switch off, every line shows. [Needs in game: that those four come through the error event with their message type, not added outside it; if "Inventory is full" is hidden, say so.]
- If it fails, paste: a screenshot of the top of the screen and `/vg errors`.

### 8.6b Camera zoom back to the game's setting

- Do: with "Furthest camera zoom (the game's setting)" on "The game's setting", scroll the camera all the way out and note how far it goes. Pick "2.6 x (furthest)" and scroll out, then pick "The game's setting" again and scroll out. Try picking "The game's setting" during a fight too.
- Expect: 2.6 x zooms out further; back on "The game's setting" the camera stops where it did at first (in a fight, only once the fight ends), and it stays that way after `/reload`.
- If it fails, paste: `/dump GetCVar("cameraDistanceMaxZoomFactor")` before and after, and `/vg errors`.

### 8.6c A summon in a fight, and repeated declines

- Do: on Game windows, "Auto-accept", switch on "Accept summons" and "Decline duels", and under "Quiet the game", "Decline group invites from strangers". Have a warlock summon you while you are fighting a mob, and finish the fight before the summon runs out. Then have someone who is not a friend or guildmate invite you to a group three times in a row, and ask you to duel three times.
- Expect: the summon prompt stays up during the fight; when the fight ends you are taken to the summoner and one chat line says from whom and to where. If you die in the fight, or the summon runs out first, you are not moved. [Needs in game: that the game lets you teleport the moment the fight ends; if the prompt stays up instead, say so.] Each invite and each duel is declined, but chat says "Declined a group invite from <name>." and "Declined a duel from <name>." once each, not three times; after 5 minutes a new one says it again.
- If it fails, paste: the chat lines and `/vg errors`.

### 8.6d A stranger you whispered may invite you

- Do: with "Decline group invites from strangers" on, whisper a player who is not a friend or guildmate (answer a group advert, say) and have them invite you within ten minutes. Have another stranger you did not whisper invite you. Wait more than ten minutes and have the first invite you again.
- Expect: the first invite stays up for you to answer; the second is declined with one chat line; after ten minutes the first player's invite is declined again.
- If it fails, paste: the chat lines, how long after the whisper the invite came, and `/vg errors`.

### 8.6e Combo points and the cooldown gaps row keep up in a fight

- Do: on a rogue or a cat-form druid, fight a target dummy: build and spend combo points several times while energy ticks, then switch targets. With the Gaps row on (`/vg` → Cooldowns), use a trinket, a potion and a pet ability in quick succession.
- Expect: each pip lights the moment its point lands and clears when spent, as before, with no pip a tick late or stuck; the gaps row's icons start their sweeps at once (within a frame). `/vg errors` is empty.
- If it fails, paste: what the pips or the row showed, the class and form, and `/vg errors`.

### 8.6f HUD text font has its own switch

- Do: `/vg` → Modules: switch Merchant helpers off and reload; cause a red error line (cast with no target), walk into a new subzone, and hit a mob with floating damage numbers on. Then switch HUD text font off (Map and info) and reload, and do the same. Switch both back on.
- Expect: with only Merchant helpers off, the error line, the zone names and the damage numbers are still in Vanguard's font. With HUD text font off they are in the game's own font. The damage numbers follow after a relog if a reload alone does not change them.
- If it fails, paste: which text was in which font after each step, and `/vg errors`.

### 8.6g A weapon enchant gained or lost in a fight

- Do: with Vanguard's buffs block showing, apply a weapon oil, poison or imbue while in combat (or let one run out in combat), then leave combat. On Retail, hover an upgraded item's slot on the character sheet.
- Expect: no `Interface action failed because of an AddOn` message. In combat the enchant's cell shows at once and may lie over the first buff; when the fight ends the buffs move over to make room. The character sheet's number on an upgraded item is the level its tooltip shows.
- If it fails, paste: the message text, a screenshot of the buffs block in and after the fight, and `/vg errors`.

## 9. Bags, merchant, trainer

### 9.1 Bag search

- Do: open your bags and type in the search box.
- Expect: the combined bag in the Vanguard look; items that do not match dim as the game dims them; the search box is themed; a Sort button is present if this client can sort bags.
- If it fails, paste: a screenshot and `/vg errors`.

### 9.1a Bag groups (buttons on the search row)

- Do: open your bags. Click **Groups** → New group..., type `Potions`, Create. Pick a potion up (it stays on the cursor), click **Groups** → Put held item in Potions. Make a second group and file another item. Then **Groups** → Make <group> first, Delete <group>. Click **Filter** → Epic or better, then Group: Potions, then Show everything.
- Expect: Filter and Groups sit between the search box and Sort, each button as wide as its label and the whole word showing (not "Fil..."), the box narrower, nothing overlapping at the window's edges. A POTIONS header over the potion, above Quest items; Make first reorders; Delete drops the header and the item falls back to its built-in section; Filter lights the matching items and dims the rest and Show everything clears it. The bag lays out again each time without a reload. The menus are readable (not cut off) and `/vg bag` lists the same groups.
- If it fails, paste: a screenshot, the output of `/vg bag` and `/vg errors`.

### 9.1b Bag search words and bank deposit

- Do: with bags open, type `ilvl>20`, then `q:epic`, `type:armor bind:boe`, `cat:<a group of yours>` in the bag's search box, then clear it. At the bank, click **Groups** → Send <group> to the bank; then once in a fight.
- Expect: items that match every word stay lit and the rest dim as with a normal search; a plain word still works the game's way; clearing the box lights everything again. Send moves that group's stacks to the bank and says how many; in a fight, or with no bank open, it says to open the bank and moves nothing.
- If it fails, paste: a screenshot, `/vg probe` (the SetItemSearch and UpdateSearchResults lines) and `/vg errors`.

### 9.1c Bank search words, the Junk value, taking an item out of a group

- Do: at the bank, with a green or better item in the bank, type `ilvl>20`, then `q:epic` (or `q:unc`) in the bank's search box (or the bag's: the game copies the text). Move an item in the bank and turn a bank page. Do the same in your bags. Then look at the bag's Junk header with gray items in your bags, and open a merchant. Then file an item in one of your groups, pick it up, and click **Groups** → Take held item out of its group.
- Expect: only matching items stay bright in the bank and the bags, and the match holds after the move and the page turn (the bank never goes all grey). The Junk header reads "JUNK · 12s 40c" (or similar), the same amount the merchant pays for your gray items (a Junk section only two slots wide may leave it off rather than run into the next header: note which). The taken-out item goes back to its normal section, its group's header goes if the group is now empty, and chat says it is in no category; with an item that is in no group held, chat says so and the item stays in hand.
- If it fails, paste: a screenshot, the search text, the Junk header and the merchant's line, and `/vg errors`.

### 9.2 Merchant repair and sell

- Do: with damaged gear and gray items, open a merchant who repairs.
- Expect: `Repaired for <money>.` (or `Not enough gold to repair (<money>).`) and `Selling N junk item(s).` in chat; the gray items vanish over a few seconds.
- If it fails, paste: the chat lines and `/vg errors`.

### 9.2g The error switch under Quiet the game

- Do: /vg > Game windows > Quiet the game; find "Hide errors the action bar already shows (reload)"; then Town and gear > Merchants.
- Expect: the switch is on under Quiet the game, beside "Hide the red error line", and no longer on the Merchants card; with it on (after a reload) casting before a cooldown ends shows no red line, and switched off (and reloaded) it does.
- If it fails, paste: a screenshot of both cards.

### 9.2a Sell list, sell all and bulk buy

- Do: `/vg junk` with a shift-clicked cheap item you own, then Town and gear → Merchants → "Offer to sell your sell list"; open a merchant. Then `/vg sell` with a shift-clicked item of which you hold several stacks. Then shift-click an item for sale (a stackable one, with a few bag slots free) and press Stack, then Max.
- Expect: a question listing the item(s) and what they fetch; answering Sell sells them within a few seconds and the Buyback tab holds them; pressing Enter while the question is up does not answer it (click Sell); an item in an equipment set is not offered; Stack and Max and a "Max N for <money>" line sit under the quantity window for a merchant's item and not for an item in your bags; Max above one stack asks first; the buys finish with `Bought N × <item> for <money>.` and no error; an item that costs tokens or honor shows no buttons.
- If it fails, paste: the chat lines and `/vg errors`.

### 9.2b Junk stops with the merchant; keep stocked buys for gold only

- Do: with gray items that equip (grey armour or a weapon), click "Sell junk" or open a merchant and at once walk away (or close the window). Then `/vg stock <item a merchant sells for honor or tokens> 5` and open that merchant; then `/vg stock <an item for gold> 1000` with bags full and open a merchant who sells it; last, empty some bag room, open that merchant and at once right-click a different merchant standing next to it.
- Expect: once the merchant window is gone no gray item is equipped or used; nothing is bought for an item that costs honor, badges or other items; with full bags the run stops after one try with `Stopped buying <item>: the last purchase did not arrive in full ...` and no `Bought` line for what did not arrive; switching merchants mid-run ends the run with a `Bought` line for what arrived and buys nothing from the second merchant that is not on your list. [Needs in game: that a right-click on a bag item with no merchant open equips or uses it; that GetMerchantItemCostInfo (or the item table's hasExtendedCost) is set for such items; and that C_Item.GetItemCount shows a purchase within the 0.2 s wait. If a run stops early on a slow server, say so.]
- If it fails, paste: the chat lines and `/vg errors`.

### 9.2h Item tooltip lines with Tooltips off

- Do: turn the Tooltips module off under `/vg` > Modules (and reload if asked); keep Vendor memory and Auction helper on; hover an item you saw at a merchant, or one with an auction price from a scan.
- Expect: the item tooltip still shows the "Sold by ..." line and the "AH: ..." line (and "Upgrade +N% (estimate)" where it applies), in the game's own tooltip; there is no "Sells for ..." or "You have ..." line from Vanguard, and no unit-tooltip changes. Turn Tooltips back on: those two lines come back, with no line shown twice. [Needs in-game check: the lines on the client's tooltip, with the module off.]
- If it fails, paste: which line is missing or doubled, and `/vg errors`.

### 9.2d A Buy question left open past its merchant

- Do: at a merchant selling a cheap stackable item, open its quantity window (Shift-click it) and click Max so it asks "Buy N × <item> for <money>?". Leave the question up, walk away until the merchant window closes, then click Buy. Then stand between two merchants, ask for Max of several stacks at the first, answer Buy, and at once right-click the second merchant.
- Expect: nothing is bought, and chat says `Nothing bought: the merchant closed or changed what it sells.` Asking again at the merchant and answering Buy at once still buys as before. Between two merchants, buying stops when the first merchant's window closes (the `Bought` line counts only what came from it); nothing is bought from the second merchant.
- If it fails, paste: the chat lines and `/vg errors`.

### 9.2c Character sheet extras

- Do: open the character pane with gear worn. Then `/vg` → Game windows → Character sheet extras: tick "Mark worn pieces missing an enchant", and look at a chest, legs, boots, bracers, gloves, cloak or weapon of green quality or better without an enchant. Press "Show my gear summary in chat" (or run `/vg gear`).
- Expect: each worn slot shows its item level along the top edge (durability stays along the bottom); an unenchanted piece of those slots shows a `!` in the top-right corner, and not a held off-hand item (a shield does get one; see 9.2f); unticking a switch removes its labels at once; `/vg gear` prints the average item level, a melee damage-per-second line (with the swing time) and the pieces missing an enchant.
- If it fails, paste: a screenshot of the character pane, the `/vg gear` lines and `/vg errors`.

### 9.2e Keep stocked is each character's own

- Do: on a character whose stock list you set before this update, type `/vg stock`. Log in a second character that uses the same profile and type `/vg stock`; on it, `/vg stock <an item a merchant sells> 5`, then visit that merchant. Log back in on the first character, type `/vg stock`, and visit the same merchant.
- Expect: the first character to log in after the update lists the old list; the second starts with `Your stock list is empty. ...` and buys only its own 5; back on the first, its list is unchanged and the merchant buys nothing for the second character's item. A profile export (`/vg` → Profiles) carries no stock list. [Needs in game: that the list survives a logout on each character (it lives in the character's saved file).]
- Also expect (the window): `/vg` → Town and gear → Errands → **Edit list...** opens "Keep stocked" with one row per item (icon, name, where to buy it, the amount, Remove). Drag a bag item onto the + slot: it joins the list with one stack (Arrows 200, Water 20). Type a new amount, click away and type `/vg stock`: it lists the new amount. Clear an amount and click away: the row goes. Clear list asks first, then empties the window. [Needs in game: that a drag onto the slot is received (OnReceiveDrag), that GetItemIconByID and the stack size answer on Forever, and that typing in a box never moves your character.]
- If it fails, paste: both characters' `/vg stock` output and `/vg errors`.

### 9.2f Missing-enchant mark on a shield

- Do: with "Mark worn pieces missing an enchant" ticked, wear a green-or-better shield with no enchant and open the character pane; run `/vg gear`. Then wear an enchanted shield, then a held off-hand item (an orb, a tome or a lantern) of green or better.
- Expect: the unenchanted shield's off-hand slot shows the `!` and `/vg gear` lists `Off hand` among the pieces missing an enchant; the enchanted shield and the held item show no `!` and are not listed.
- If it fails, paste: a screenshot of the character pane, the shield's link in chat (shift-click it) and the `/vg gear` lines.

### 9.3 Trainer: Train all

- Do: at a class trainer with skills to learn, hover Train all before clicking it, then click it. Try it again in combat if you can. If you can, visit one with more skills than you can pay for, and one with none you can afford.
- Expect: a button reading `Train all (N)` on the trainer window, clear of your money line, where N is how many your gold covers; its tooltip reads `M skill(s) for <money>` and, when you can't pay for all, `; you can afford N (<money>)`; clicking it learns N and prints `Trained N skill(s) for <money>.` with the tooltip's figure; greyed out, its tooltip still shows and reads `Not enough gold for any: the cheapest is <money>.`; in combat it does nothing. [Needs in game: that the count and cost match what the click buys.]
- If it fails, paste: a screenshot of the trainer window and `/vg errors`.

### 9.4 Lists and Posting tabs at the auction house

- Do: talk to an auctioneer; click the Lists tab, then Posting, then the game's Buy; on Lists click a list in the Lists pane, then a row of it (its listings), then Back; click Scan the auction house, then the pane's Deals and Upgrades entries; on Posting drop an item on the sell slot, click Your history and Up now on the card at the top right, then click the same item in a bag.
- Expect: two tabs, Lists and Posting, after the game's Buy, Sell and Auctions, in the same look as the game's; the window's title says Lists or Posting while one is open. Lists: the Lists pane on the left (your lists with their counts, Recent, Deals, Upgrades; six buttons under them; the scan button at the bottom), the list picked on the right as a table with headings (Item, Unit price, Up, Max) under a toolbar (+ Add, Search list, Restock), about twenty rows; a row's listings replace the table with Back and the item above sortable columns; after the scan, Deals shows its rows (Unit price, Under by, Judged against) and Upgrades its rows (Slot, Gain, Unit price) with the counts beside the entries, or a line saying none were found. Posting: the Sell card on the left with one field a row, Up now at the top right (the item's listings, yours flagged; Your history in its place on the toggle), Your auctions at the bottom right with Check undercuts and Cancel next undercut on its heading line; every card inside the window. A listing, deal or upgrade clicked switches to the game's Buy page with the item in its list, and Lists brings back the view where it was; the sell slot takes the dropped item; a bag click with Posting open keeps the window on Posting with the item on the Sell card (from the game's own tabs it shows the game's Sell page, and the item is on the Posting card too). If you know Enchanting, a green or better weapon or armour tooltip shows a "Disenchant: ~" line once its materials are priced (it follows Enchanting from your skills where the game has no profession list).
- If it fails, paste: a screenshot of each tab and `/vg errors`.

### 9.4a Typing a price on the Posting tab

- Do: on the Posting tab drop an item on the Sell card. In the Price box type `1e5`, then `0x10`, then `99999999`, then `1g 50s`; switch the button beside it to per stack and type `55c` with a stack size of 10.
- Expect: the first three are not taken as prices (the box goes back to the suggestion; nothing posts at 100,000 gold or 16 gold); `1g 50s` is the price. With per stack on, `55c` for a stack of 10 shows `60c` in the box (6c a unit, rounded up) and the stack posts at 60c, never under the 55c typed. [Needs in-game check: what the client does with a posted price near the highest it takes.]
- If it fails, paste: a screenshot of the Sell card and `/vg errors`.

### 9.4b The scan countdown, a refused scan, and deals kept through the mailbox

- Do: on the Lists tab, Scan the auction house and let it finish; close the auction house and open it again. Within 15 minutes, open the auction house on a second character (or, with another auction addon, run its full scan first) and look at the Scan button; if it can be pressed, press it and wait two minutes. Back on the first character, after a scan with deals found, walk to the mailbox, then come back and open Deals and Upgrades.
- Expect: the Scan button is greyed and reads "Next scan in N min", counting down, with "Scanned N min ago · N items" under it. On the second character the button is greyed too (the 15 minutes are the account's); if the game refused a scan, after about 90 seconds chat says another character or auction addon may have scanned, the button counts down 15 minutes from the try, and nothing is stuck at "scanning 0 of 0" (the line under the button is never in the warning colour while a scan runs). Note how long a full scan took. The deals and upgrades are still listed, the heading reading "N found, the oldest N min ago" and each tooltip "Found N min ago."
- If it fails, paste: a screenshot of the Lists tab, the chat lines and `/vg errors`.

### 9.5 Sort clear of the backpack icon

- Do: without a gamepad, open your bags (combined bag on) and look at the top row. Click Sort, including on its right half. Close and open the bags, then `/reload` and open them again.
- Expect: the search box, then the whole word `Sort` on its button ending just inside the window's right edge; no backpack icon in the top-right corner (the backpack stays on the bag bar by the menu). Every click on Sort sorts your bags.
- If it fails, paste: a screenshot of the bag's top row, and with the icon still there, a screenshot of `/fstack` while hovering it; and `/vg errors`.

### 9.6 Items drag out of the bag under the quest tracker

- Do: with some quests watched, open your bags so the window covers the quest tracker on the right. Click and drag items from every part of the window, including the slots under where the tracker sits: onto an action bar, into another slot, and out onto the ground.
- Expect: the bag window draws over the tracker (no quest text shows through it), and every item picks up and drops. Quest item buttons beside the tracker are also under the window.
- If it fails, paste: a screenshot of `/fstack` while hovering a slot that won't drag, and `/vg errors`.

### 9.6a Boat and zeppelin timer (off until switched on)

- Do: under Town and gear tick "Boat and zeppelin timer (reload)" and `/reload`. Board a boat or zeppelin and ride it to the other dock. Board the same one from the same dock again. Afterwards type `/run print(C_Map.GetPlayerMapPosition(C_Map.GetBestMapForUnit("player"), "player"))` once while standing on a boat and paste what it prints.
- Expect: about three seconds after you board, a bar at the top centre (the flight timer's spot) says "Timing this ride"; stepping off hides it and saves the time under "where you boarded > where you got off". The second ride from that dock counts down from the saved time, with the place you landed last time. [Needs in game: that the client gives no map position for you on a boat or zeppelin (the code takes that as being aboard), that the sub-zone names at the docks differ from each other, and that the position comes back as soon as you step off.]
- If it fails, paste: the `/run` line's output, the dock names, and `/vg errors`.

## 10. Click casting

### 10.1 Make a binding

- Do: type `/vg`, open Click casting, click Set key and press Shift+Q (a hover key) or Shift and left-click, set Action to Spell, type a spell name, and click Add binding. Then type `/vg binds`.
- Expect: the key text `Shift + Q (hover)` or `Shift + Left click` in the editor and a row in the list below; `/vg binds` prints `Click casting (this spec):` and then `  Shift + Q (hover)  ->  <spell>`.
- If it fails, paste: the `/vg binds` output and `/vg errors`.

### 10.1a Hover keys card on a fresh character

- Do: on a character with no hover keys, type `/vg` and open Click casting. Scroll just far enough to see the "KEYS WHILE HOVERING A FRAME" card's title.
- Expect: right under the title, an **Add key** button with "No hover keys yet. Add one, press the key, pick the spell." beside it in grey body-size text (wrapped inside the card); the card's title is a small grey capitals header. If `/vg status` says `secure snippets: no`, the line "This client can't compile the secure code hover keys need; mouse bindings still work." sits there instead. Keys you add list under that line.
- If it fails, paste: a screenshot of the card, `/vg status` and `/vg errors`.

### 10.1b Import is checked first, and the test tile lets Escape through

- Do: with a few bindings set, `/vg` > Click casting > Export, copy the string. Click Import and paste "VG1:clickcast:" followed by junk, then paste a string from another character, then the string you exported. Then hover the sample tile, press a number key that is on your action bar, press Shift alone, then Escape.
- Expect: the junk is refused in chat ("Can't import: ...") and your bindings stay; the other character's string replaces them in one go, with no stall; the exported string brings your own back. On the tile, the number key shows "<key> -> ..." and does not trigger the action bar button; Escape closes the options window. [Needs in-game check: that the number key is kept from the game while the pointer is on the tile, and that Escape still closes the window.]
- If it fails, paste: the chat lines, what the key did, and `/vg errors`.

### 10.1c A fight closes the spell picker

- Do: `/vg` > Click casting, click a grid cell to open the spell picker, leave it open and start a fight (attack a training dummy). Press a movement key and an action bar key.
- Expect: the picker closes as the fight starts, and you move and cast as usual without pressing Escape. [Needs in game: that no key is swallowed while the options window stays open in the fight.]
- If it fails, paste: whether the picker stayed open, what the keys did, and `/vg errors`.

### 10.1d A Target or Unit menu binding the game won't run says so

- Do: with "Use the game's click bindings" off (the switch exists only where the game has click bindings of its own), `/vg` > Click casting, pick **Starter layout...** > Healer: click to select (on another client: your class's healing layout), then click the Middle / Plain cell and pick Unit menu, and add Unit menu to a hover key (Add key, Shift+Q, Unit menu). Hover the Middle / Plain cell. Type `/vg binds`. Then middle-click a party or raid tile and hover a tile and press Shift+Q.
- Expect: the Middle / Plain cell's "Unit menu" is in the warning colour and its tooltip says "Does nothing: the game runs it only on a click its own Click Casting window binds."; the Shift + Q row says "does nothing: the game won't run it from a key"; `/vg binds` adds "(does nothing: ...)" with the same reasons to those two lines, and not to Left click (Target) or Right click (the layout's Unit menu). Middle click and Shift+Q open no menu (the warning is right). [Needs in game: that the game's default profile binds only plain Left and Right, and that a Target or Unit menu click it covers still works.]
- If it fails, paste: the `/vg binds` output, what the clicks did, and `/vg errors`.

### 10.1e Each talent group keeps its own click bindings

- Do: on WoW Forever with dual spec, first (on a character that used click casting before this version) type `/dump GetSpecialization()`, `/dump C_SpecializationInfo.GetSpecialization()`, `/dump GetNumSpecializations()` and `/dump C_SpecializationInfo.GetActiveSpecGroup()`, one per line, and paste what each prints (the old list was kept under the specialization index the client answers, else 0). Then `/vg` > Click casting on your Primary talents and bind a spell to Ctrl + Right click; look at the line over the grid. Switch to your Secondary talents (out of combat), look at the grid, bind a different spell to Ctrl + Right click, and click a raid or party tile with Ctrl held. Switch back to Primary and click a tile again. Then, still on Primary, open **Copy to...** under Share and pick the other group (it asks "Replace the bindings of Secondary talents with these?" when that group has bindings: say No once, then Replace); `/vg binds` on each group.
- Expect: the line reads "Bindings for Primary talents on this character..." (and "Secondary talents" on the other group); the Secondary grid starts with its own list (empty, or a copy of what you had before this version on a character that used click casting first), and each group casts its own spell; **Copy to...** offers only the other talent group ("Copy to Secondary talents"), chat says "Click-casting bindings copied to Secondary talents.", and `/vg binds` then lists the same bindings on both. [Needs in game: that `/vg spec`'s talent group is what the client reports on each swap, and that a character that had bindings before shows them on both groups the first time. Also whether the client names the group at login: the `/dump` above runs after the loading screen, so it can't say what it answered at login. The addon copes if it is nil then, by using the group it remembered; note whether the lists on a fresh login are the ones of the group you were on when you logged out. Spec profiles (`/vg spec`) read the group the same way and have no such fallback: say if they pick the wrong profile at login.]
- If it fails, paste: `/vg binds` on each group, `/vg spec` and `/vg errors`.

### 10.1f A binding the game's own Spell click runs over says so

- Do: `/vg` > Click casting, bind a spell (say Renew) to Shift + Right click. Open the game's Click Casting window (the page's **Open the game's click bindings** button), bind a spell or macro to Shift + Right click there, save, and come back to `/vg` > Click casting. Hover the Shift / Right click cell and type `/vg binds`. Then in the game's window move that binding to another button or clear it, and look again; click a raid or party tile with Shift + Right once with the game's binding in place.
- Expect: with the game's binding in place the cell is in the warning colour and its tooltip says "Does nothing: the game's own Click Casting window binds a spell or macro to this click, and that runs instead."; `/vg binds` adds "(does nothing: ...)" with that reason to the Shift + Right click line; the click casts the game's spell, not Vanguard's. After moving or clearing it the warning goes. On the game's default profile (Target on Left, the menu on Right) none of your bindings carry it. [Needs in game: that `GetStringFromModifiers` gives text made of the Alt, Ctrl and Shift names for the game's modifier masks (type `/run print(GetStringFromModifiers(1), GetStringFromModifiers(2), GetStringFromModifiers(4), GetStringFromModifiers(7), ALT_KEY_TEXT, CTRL_KEY_TEXT, SHIFT_KEY_TEXT)` and paste what it prints; the last three are the key names the addon also looks for in that text, and may print nothing if the client lacks them), and that the game runs its own Spell binding over a frame attribute on a Forever raid tile.]
- Also try: in the game's window move **Open menu** to Middle click and bind a spell to another click; the Middle / Plain cell, and any Vanguard binding on a click where the game moved Target or the menu, show "the game's own Click Casting window puts the unit menu on this click, so it runs your Right click binding instead" (or Target and Left click).
- If it fails, paste: the `/run` line's output, the `/vg binds` output and `/vg errors`.

### 10.1g The healing layout's menu works, and the old layout's notice

- Do: on a healer (Priest, Druid, Paladin or Shaman), `/vg` > Click casting, pick **Starter layout...** > Healer: click to select and look at the grid; right-click a raid or party tile, then middle-click one. Then make the old shape by hand: bind your main heal to Right click and Unit menu to Middle click (click each cell, pick the spell, pick Unit menu), and look at the top of the page. Click **Dismiss**, `/reload`, reopen the page. Then bring the notice back with `/run VanguardCharDB.clickcastStamps.menuNotice = nil` and `/reload` (do not clear the other stamps, they keep the one-time copy of your old list from running again), and click **Swap them**. Middle-click and right-click a tile again.
- Expect: the layout puts Target on Left, Unit menu on Right and the main heal (say Flash Heal) on Middle; right-clicking a tile opens its menu, middle-clicking it casts the heal. With the old shape the page shows, above the layout row, "Middle click can't open the unit menu on your raid frames: the game only runs it on a click its own Click Casting window binds. Put the menu on Right click and what is on Right click now on Middle click?" with **Swap them** and **Dismiss**, and the Middle / Plain cell is in the warning colour; middle-click opens no menu. Dismiss removes the notice and it stays gone after the reload (nothing in the grid changes); Swap them puts Unit menu on Right click and the spell on Middle click, the notice goes and the right-click now opens the menu. In a fight Swap them is kept and the clicks change when the fight ends. A healer with the old shape is also told once in chat at login ("Click casting: Middle click can't open the unit menu on your raid frames..."); clear `VanguardCharDB.clickcastStamps.menuNoticeTold` to see it again. The notice is silent on a client or profile where Middle click does open the menu. [Needs in game: that the game's default profile covers only plain Left and Right, and that a Target or Unit menu click it covers works on a Vanguard raid tile.]
- If it fails, paste: `/vg binds`, what each click did, and `/vg errors`.

### 10.1h Starter layouts on a low-level character, Undo and the better spells

- Do: on WoW Forever, on a healer under level 10 (a priest is easiest), bind one spell of your own to Ctrl + Right click and add a hover key, then `/vg` > Click casting > **Starter layout...** > Healer: click to select. Look at the grid, middle-click and right-click a party or raid tile (or your own frame with "Also on player, target and focus" on), Alt + middle-click and Ctrl + Shift + middle-click a tile. Say Replace when it asks about your own bindings. Then click **Undo** on the "These bindings came from the starter layout" row (say Undo again in the question). Pick the layout again, train a better heal at your trainer (Heal at 16 for a priest) and look at chat and the page; click **Use Heal**. On a second class, pick Damage or tank.
- Expect: Middle click is your best heal (Lesser Heal at level 1), Left is Target, Right opens the menu, Alt + Middle sets focus and Ctrl + Shift + Middle assists; the Ctrl + Shift columns show on the grid without pressing More modifiers; clicks whose spells you haven't learned stay empty, and your hover key is still there. Undo brings back your Ctrl + Right click spell exactly as it was. On learning the heal, chat says once "Click casting: you can put Heal on Middle click now. /vg > Click casting offers it." and the page shows "Middle click could cast Heal instead of Lesser Heal." with **Use Heal** and **Keep as it is**; Use Heal puts it on Middle and the row goes. Damage or tank keeps Target and the menu and adds only the class's helpful clicks. [Needs in game: that every spell id is the one Forever uses (see 10.1k), that the spellbook lists a trained spell by the time the chat line comes (it waits for the spellbook to change), and that Focus and Assist work from a raid tile.]
- If it fails, paste: `/vg binds`, the chat lines, a screenshot of the page and `/vg errors`.

### 10.1i Click to heal and its guide

- Do: on WoW Forever, on a healer, `/vg` > Click casting > **Starter layout...** > Healer: click to heal. Read the guide that shows, click **Open the game's window**, and there bind Target to Shift + Left click and Open menu to Shift + Right click; save, close it and type `/vg` again. Click **Put heals on Left and Right**. Left-click, right-click, Shift + left-click and Shift + right-click a raid or party tile. Then, with Target and Open menu still only on Shift in the game's window, pick Healer: click to select: the same guide shows for plain Left and Right; put them back there in the game's window and click **Put the layout on**.
- Expect: before you bind them, the guide lists "Still to bind in the game's window: Target on Shift + Left click." and the same for Open menu, and no binding changes; after binding them and reopening the page, it says "Both are bound in the game's window.". Put heals on Left and Right puts your main heal on Left and the next on Right; Shift + Left targets the tile and Shift + Right opens its menu. Cancel would have changed nothing. [Needs in game: that the game's Click Casting window can bind Target and Open menu to Shift clicks on Forever, and that the engine then runs Vanguard's Shift + Left Target and Shift + Right menu on its raid tiles. Also that Vanguard reads the Shift clicks: if the guide says "Vanguard can't read what the game's window binds to Shift + Left click" after you bound them, paste the `/run` line's output from 10.1f.]
- If it fails, paste: `/vg binds`, a screenshot of the game's Click Casting window, what each click did and `/vg errors`.

### 10.1j Another raid frame or click-casting addon

- Do: with a raid frame or click-casting addon from Coexist's list enabled beside Vanguard, `/vg` > Click casting.
- Expect: the page says "You use <addon> for raid frames. Vanguard's click casting works only on its own frames, so no starter layout is offered." (or "for click casting" for a click-casting addon), and there is no Starter layout dropdown; the grid still works on Vanguard's own frames. [Needs in game: the addons' folder names, as in 18.1.]
- If it fails, paste: the addon's folder name and a screenshot of the page.

### 10.1k The starter layouts' spell ids

- Do: on WoW Forever, any class, type `/vg probe` and find the section "Click-casting starter layout spells".
- Expect: one line per spell id, "spell 2061: present, Flash Heal", or "spell 50769: missing" for an id this client doesn't know. Paste the whole section: it settles which ids are right on Forever (the ids are the classic database's, and Revive's a later client's). [Needs in game.]
- If it fails, paste: the section and `/vg errors`.

### 10.2 Use it

- Do: out of combat, hover a party or raid tile (or your own frame) and press the key or click.
- Expect: the spell is cast on that unit. If `/vg status` says `secure snippets: no`, hover keys are off on purpose and only mouse bindings work; paste that status line.
- If it fails, paste: `/vg binds`, `/vg status` and `/vg errors`.

### 10.3 Bar 1 pages with stances and forms

- Do: on a warrior, druid or rogue, change stance, form or stealth out of combat, then again in a fight; also press Shift+2 and Shift+1.
- Expect: bar 1's icons change with each stance, form or stealth and with Shift+number, in and out of combat, and the button casts what it shows. This holds whether `/vg status` says `secure snippets: yes` or `no` (with `no`, bar 1 pages through the game's own page attribute).
- If it fails, paste: your class, what you changed, what the bar showed, `/vg status` and `/vg errors`.

### 10.3a The range tint after a page change

- Do: with a ranged attack or spell on bar 1 button 1 on both pages, stand out of its range of a target so the icon is red, then change stance, form or stealth (or press Shift+2) so bar 1 shows another page, walk into range on the new page's spell, and change back.
- Expect: each page's icon is red only while its own action is out of range, right after the page changes; coming back does not keep the other page's red. `/vg errors` stays empty. [Needs in game: that IsActionInRange answers for the new page's slot at once, in combat too.]
- If it fails, paste: your class, the spells, what the icon showed, and `/vg errors`.

### 10.3b Red when out of range, switched

- Do: stand out of range of a target so a bar icon is red, then untick `/vg` → Action bars → **Red when out of range**, and tick it again, without moving.
- Expect: the icon loses its red the moment you untick and turns red again the moment you tick; nothing waits for a reload or a step. No error.
- If it fails, paste: what the icon showed and `/vg errors`.

### 10.3c Macro names, key text and spacing, live

- Do: put a macro on a bar 1 button (`/macro`, make one named "Burst", drag it onto the bar) and a potion or reagent spell on the next. Open `/vg` → Action bars, untick **Macro names**, then **Key text**, then tick both again; move **Button spacing** to 0, then 10, then back to 2, out of combat; then start a fight, move the slider again and end the fight. Rename the macro.
- Expect: "Burst" along the bottom of its button on one line, cut at the button's edge; the potion shows its count, no name. Unticking Macro names or Key text takes those texts off every button at once (in a fight too), ticking brings them back; the keys still cast while Key text is off. The spacing changes at once out of combat and the bottom bars stay stacked with no overlap; moved in a fight it waits and applies when the fight ends. The renamed macro's new name shows. No reload is asked for and `/vg errors` stays empty. [Needs in game: that `C_ActionBar.UsesActionText` and `GetActionText` answer for a macro on this client, and that the name and the count don't cover each other on an item macro.]
- If it fails, paste: a screenshot of the two buttons, the slider value, and `/vg errors`.

### 10.3d Auto-attack and Auto Shot flash

- Do: put Attack on a bar button and start auto-attacking a target dummy or mob, then stop (Escape or move away). On a hunter, put Auto Shot on a button, start shooting, then stop. Turn on General → **Reduce motion** and attack again.
- Expect: while you auto-attack (or Auto Shot repeats) its button blinks a vermilion wash over the icon on and off about every 0.4 s, as the game's own buttons do, and stops at once when the attack stops; other buttons don't blink. With Reduce motion on the wash stays lit without blinking. `/vg errors` stays empty. [Needs in game: that `C_ActionBar.IsAttackAction` marks the Attack button and that `PLAYER_ENTER_COMBAT`, `PLAYER_LEAVE_COMBAT`, `START_AUTOREPEAT_SPELL` and `STOP_AUTOREPEAT_SPELL` fire on this client.]
- If it fails, paste: your class, the button's action, what it showed, and `/vg errors`.

### 10.4 Keybind mode on the action bars

- Do: out of combat, type `/vg keybind`. Hover an empty slot on bar 1 and press Shift+Q; then, still over it, press mouse button 4, roll the wheel down, and press Backspace. Hover a button that has a key and press W. Hover a button and left-click it. Press Escape.
- Expect: a banner at the top, and a tooltip over each button naming it and its keys. Shift+Q, the side button and the wheel each bind in turn (the hotkey text shows SQ, M4, WD) and chat says so; Backspace clears the key and chat says what it was; W binds and chat says it was taken from Move Forward; the left click binds and casts nothing. Escape closes the banner and the tooltip; the keys still work and survive `/reload`.
- If it fails, paste: what you pressed, what chat said, the key's hotkey text, and `/vg errors`.

### 10.4a Short key names on the buttons

- Do: in the game's Key Bindings (Escape → Options → Keybindings → Action Bars), bind Backspace, Shift+Backspace, Numpad + and Numpad 1 to four bar 1 buttons, and (on a Mac) Command+4 to another and mouse button 4 to one more. Close the window and look at the buttons.
- Expect: the hotkey texts read Bs, SBs, N+, N1, Cmd4 and M4, each one different, none cut to a half word. No error.
- If it fails, paste: a screenshot of the bar and the keys you bound.

### 10.4c Your keys view

- Do: open /vg, Action bars, the Your keys tab. Hover a key with a spell on it and a key with none. Hold Shift, then Ctrl, then Alt, then let go. Click each tab. Put a spell on a key, bind another key to a game command (for example B for the bags), reopen the tab. On an AZERTY or QWERTZ keyboard, look at which cap lights for the keys you press. Open the tab during a fight.
- Expect: icons and short key names on bound keys, tooltips with the place ("Bar 2 button 1") and the spell; the tabs follow the held modifier; the list under the keyboard matches the caps; nothing is written (check Key Bindings is unchanged); the tab stays open in combat; no error.
- If it fails, paste: a screenshot, your keyboard layout, and `/vg errors`.

### 10.4d Your keys: function row, number pad and layout

- Do: open /vg, Action bars, the Your keys tab. Bind a spell to F5 and to a number pad key (for example 7), reopen the tab. Open the dropdown at the right of the tabs and pick QWERTZ, then AZERTY, then Automatic. Hold Shift.
- Expect: a row of F1 to F12 over the number row and the number pad right of the letters, all inside the card; F5 and the pad key show their icon and name; QWERTZ swaps Y and Z, AZERTY moves A, Z, Q, W and M as on a French keyboard; Automatic matches your client's language; every key still shows what is on it and the Shift tab repaints them; no error.
- If it fails, paste: a screenshot, your keyboard layout, and `/vg errors`.

### 10.4b Long keys stay on one line

- Do: bind Page Up, Insert, Caps Lock and Shift+Ctrl+Alt+Delete to four bar 1 buttons in the game's Key Bindings, then look at the buttons at your smallest button size.
- Expect: the hotkey texts read PU, Ins, Cap and ACSDel (or as much as fits), on one line in the button's top right corner, never wrapping onto a second line or running past the button's edge.
- If it fails, paste: a screenshot of the bar.

### 10.4e Equipped items are ringed

- Do: put a weapon or trinket you are wearing on a bar 1 button (drag it from the character window), and another you are not wearing on the next one. Swap the two in the character window.
- Expect: a thin green ring inside the edge of the worn item's button only; after the swap the ring moves to the other one. With a button-skinning library skinning the bars, Vanguard draws no ring.
- If it fails, paste: a screenshot of the two buttons and `/vg errors`.

### 10.4f Keybind banner says what happened

- Do: type `/vg keybind`. Hover an empty bar 1 button and press Shift+Q, then press W over it (W moves you forward), then press Backspace twice. Click the banner's **Done** button.
- Expect: the banner's second line reads "Nothing bound yet." at first, then each result as chat gets it ("SHIFT-Q bound to …", then in the warning colour "W bound to …, taken from Move Forward.", then "… unbound (was W)." and "… has no key."). Done closes the banner like Escape, and W stays bound to the button.
- If it fails, paste: a screenshot of the banner and `/vg errors`.

## 11. AFK

### 11.1 AFK card

- Do: standing still out of combat, type `/afk`. Move. Type `/afk` again, then click or press a key.
- Expect: the screen dims to a card with your name in your class colour, level and class, the zone, time away, the clock and an XP bar, and under the card your faction's passage (Varian's letter for Alliance, the Blood Oath for Horde; in Cinzel or Metamorphous with the faction look on Crest and heading font, otherwise in Fira Sans) in the crest colour; moving removes it; a click or key removes it until you are next away; it never shows in combat.
- If it fails, paste: a screenshot and `/vg errors`.

### 11.1a AFK card gives way to what needs you

- Do: in a group, type `/afk` and have someone start a ready check; type `/afk` twice again and have someone invite you to a group (or trade you). Then `/afk` while casting Hearthstone, and `/afk` inside a dungeon.
- Expect: the ready check and the invite each put the card away at once, and your first click lands on the prompt's button. While you cast, the card doesn't show; about 30 seconds later, if you're still away, it does. Inside the dungeon it never shows. [Needs in game.]
- If it fails, paste: which prompt, a screenshot and `/vg errors`.

### 11.1b Errors window buttons

- Do: with an error caught (or after `/vg errors` shows at least one), open `/vg errors`; click **Report a bug**. Open `/vg errors` again and click **Clear**.
- Expect: Report a bug closes the errors window and opens the feedback form on Bug with the report attached; Clear closes the window, chat says "Errors cleared.", the addons button's count goes, and `/vg errors` then says none were caught. Other copy windows (export, report) show Close only. [Needs in game.]
- If it fails, paste: a screenshot of the window and `/vg errors`.

### 11.1c AFK scene

- Do: on an Alliance character, then a Horde one, type `/afk`. Then open `/vg` → General → Look, untick **AFK scene**, and `/afk` again.
- Expect: Alliance gets the stone keep by the lake, Horde the red canyon (a neutral character, the night camp), the whole picture filling the screen edge to edge (nothing cut off at the sides, not blurry, and not noticeably squashed), under a light dim; the card, the passage under it and the XP bar stay easy to read on it. With the switch off, only the darker plain dim. [Needs in game.]
- If it fails, paste: a screenshot, your screen resolution and `/vg errors`.

## 12. Game menu

### 12.1 The Vanguard button

- Do: press Escape, look at the menu, click the Vanguard button.
- Expect: the Vanguard button first, above Options, with a gap under it; clicking it closes the menu and opens the options window.
- If it fails, paste: a screenshot of the menu and `/vg errors`.

### 12.1a The Vanguard button and the quest log button in a fight

- Do: in combat (a training dummy will do), press Escape and click the Vanguard button; press Escape again. Still in combat, click the quest log button on the menu bar twice. Do both again out of combat.
- Expect: in combat the options window opens and the game menu stays up until Escape closes it; the quest log button opens Vanguard's quest log with the game's own window left open behind it, and the second click closes both. No `Interface action failed because of an AddOn` message at any point. Out of combat the menu closes on the click and only Vanguard's quest log shows, as before.
- If it fails, paste: that message text, which button it followed, and `/vg errors`.

### 12.2 The game's own buttons still work

- Do: from the game menu click Edit Mode, Options, Macros and AddOns in turn, out of combat and then in combat.
- Expect: each opens, and no `Interface action failed because of an AddOn` message appears.
- If it fails, paste: that message text, which button and whether you were in combat, and `/vg errors`.

## 13. Menu and bag strips

### 13.1 Placement

- Do: look at the bottom-right corner at UI scale 1.
- Expect: one bar with the bag buttons over the menu buttons on dark framed slots (the menu row's taller, each game icon filling its slot, sharp and whole (not a blurred piece of it), with no grey plate around it, the same size when a window it opens is open, nothing crossing the divider; no accent edge on a slot until the mouse is over it), an accent line between the rows, no brass box; it is always shown by default (Bags and game menu under Bars and bags changes that). [Before the row anchors were given a size, the bar drew its panel and divider with nothing in it: the client gives a zero-sized frame no rect, and draws nothing anchored to one.]
- If it fails, paste: a screenshot of the corner, and the output of `/vg frame Vanguard_MenuStrip deep`, `/vg frame BagsBar deep` and `/vg frame MicroMenu deep` (`/vg copy` gives the chat as text).

### 13.2 Every button works

- Do: click every micro button the Forever menu has (Character, Spellbook, Talents, Achievements, Quest log, Guild or Social, group finder, Collections, Adventure guide, Shop, Game menu) and every bag button, including the key ring button if there is one.
- Expect: each opens its window or bag.
- If it fails, paste: which button, a screenshot and `/vg errors`.

### 13.2a Bags nearly full

- Do: fill your normal bags until 4 slots are free, then until none are; hover a bag (not the backpack) on the bag bar. A warlock or hunter: fill a soul bag or quiver too.
- Expect: the backpack's count and the info strip's "free" turn amber at 4 and red at 0, together; a soul bag's or quiver's slots don't count towards either. The bag's tooltip ends with a line such as "9 of 16 free" for that bag alone.
- If it fails, paste: a screenshot of the bag bar and strip, and `/vg errors`.

### 13.2b Strips at Text size 130 %

- Do: in the game's clock window untick 24-hour mode; under `/vg` → General set Text size to 130 %; with an addon that shares broker feeds, pick two feeds under Map → Data from other addons. Then set Text size back to 100 %.
- Expect: at 130 % the info strip is wider and its rows taller; no block's text runs into its neighbour (the 12-hour time, the date and the calendar button share their row), and nothing spills past the strip's edge. The broker strip is taller, its icons larger, each slot as wide as its text; a feed's tooltip opens below the strip at the top of the screen (move the strip near the bottom with `/vg unlock`: it opens above). The quest tracker starts just under the info strip's last row, clear of it. Back at 100 % both strips return to their usual size (a broker slot widened at 130 % narrows again) and the tracker moves back up.
- If it fails, paste: a screenshot of both strips at 130 %, and `/vg errors`.

### 13.2c Session rates through a reload

- Do: while levelling, kill a few mobs until the strip shows XP per hour; note it, type `/reload`; then log out to the character list and back in.
- Expect: after the reload the XP per hour, time to level and gold per hour show again at once, near the same figures; after logging back in they start again (hidden for the first minute).
- If it fails, paste: the figures before and after, and `/vg errors`.

### 13.2d Info strip tooltips

- Do: with some gear worn down, a soul bag or quiver if you have one, and some gold earned and spent since logging in, hover each number on the info strip under the minimap. Hover fps and latency once in a fight too.
- Expect: durability lists each item under 100 % (for example "Chest 23%"), most worn first; the free count lists each bag's slots used of its total, a soul bag or quiver named; gold shows earned and spent this session; fps and latency shows home and world latency and Vanguard's memory (in a fight, no memory line); the XP and gold rates and time to level show the session's length, XP gained and gold; your DPS (if switched on) shows the last fight's length. Each tooltip goes when the mouse leaves.
- If it fails, paste: a screenshot of the tooltip, and `/vg errors`.

### 13.2e Info strip clicks

- Do: out of a fight, click the info strip's durability, then its free count, then its gold. Right-click the XP per hour. Then open your bags from the strip's free count, start a fight (a training dummy) and drink a potion or use a bag item in it. In the fight, click the free count once more.
- Expect: durability opens the character window; the free count and gold each open (and, clicked again, close) your bags; the right-click hides the rates and they come back about a minute later counting from then. Using the item in the fight works, with no "Interface action failed because of an AddOn" line and no blocked-action error. The click in the fight opens nothing and chat says `The bag window doesn't open from Vanguard in a fight. Try again after it.`; the free count's tooltip then ends with "(after the fight)". If the item use shows a blocked message, the bag clicks are to be dropped: say so.
- If it fails, paste: a screenshot, and `/vg errors`.

### 13.3 Move the strips

- Do: type `/vg unlock`, drag the Bags and Game menu handles apart, type `/vg lock`, then `/reload`.
- Expect: both strips stay where you put them.
- If it fails, paste: a screenshot after the reload.

### 13.4 Minimap drawer and zone hints

- Do: hover the minimap's zone name. Then, with an addon that has a minimap button (LibDBIcon kind), log in; then turn on another addon's minimap button from its own settings (or load one on demand) without reloading, once out of a fight and once in one.
- Expect: the zone tooltip ends with "Click: world map" and "Wheel: zoom" in the muted colour. The new button goes into the drawer at once (in a fight, as soon as it ends), not onto the map.
- If it fails, paste: the addon's name, a screenshot of the minimap, and `/vg errors`.

### 13.5 Minimap drawer: order, count, Escape and side

- Do: with three or more addon buttons, hover the "..." toggle, open the drawer, press Escape; drag the minimap (`/vg unlock`) to the screen's left edge and to the bottom, and open the drawer at each; right-click a drawer button that has a menu.
- Expect: the toggle's tooltip reads "Addon buttons (N)"; the buttons sit in name order; Escape closes the drawer; at the left edge it opens right of the map, near the bottom it stays on screen; a button's right-click menu stays open.
- If it fails, paste: the addon's name, a screenshot of the minimap, and `/vg errors`.

## 14. Game windows, by area

Each stream of `docs/handoff/RESKIN-PLAN.md` adds its steps here as `###` subsections with fixed numbers, so parallel streams never collide: 14.2 mail, guild, channels, friends (S1); 14.3 stable, trainer, bags, loot and item dialogs (S2); 14.4 game options, Edit Mode, keybinding and help (S3); 14.5 world map, group finder, calendar and Legacy (S4); 14.6 menus and tooltips (S5); 14.7 the game's swing timer, aura frames, crafting cast bar, possess bar and zone text (S6); 14.8 tabs and the inside of the character pane (S7); 14.9 battleground windows (S8). For every window: it has the flat panel with the theme's close button and title, its buttons and tabs still work, and `/vg errors` stays empty.

### 14.1 Switches

- Do: under `/vg` → Game windows, untick one group (say "World map and calendar windows"), reload, open the world map.
- Expect: the map is the game's own again; the other groups' windows keep the Vanguard look.
- If it fails, paste: a screenshot and `/vg errors`.

### 14.2.1 Open a letter

- Do: at a mailbox, open a letter that has text and, if you can, one with an attachment or money (an auction invoice works).
- Expect: the letter window is a flat panel with no parchment behind the text; the text and any headings are light (not gold); Reply, Delete, Cancel and Report Spam are flat buttons; the page behind the text is a flat sunk box; the subject and sender are light, not gold; the attachment and money buttons have a thin border in the item's quality color; open a second letter and the text is still light. Open an auction invoice (a sold or won item): its labels (Item sold, Purchased by, Sale price, Deposit, Auction house cut, Amount received) are light on the dark page, the + and - beside the deposit and the cut are visible, the prices are in the Vanguard font with their coins, and the sum line is one thin line.
- If it fails, paste: a screenshot of the open letter and `/vg errors`.

### 14.2.2 Guild window and its pages

- Do: open the guild window (the Guild or Social menu button, or `J`), then click each page: Chat, Roster, Guild Info, the benefits page, Preferred Play Settings (if your guild window has it), then the maximize/minimize button. On Roster, tick Show Offline Members.
- Expect: every page shows on flat dark panels (list, roster, chat, benefits, info, preferred play settings) with no marble or portrait art and nothing showing through behind the settings page's dropdowns; the stream dropdown is a flat button that keeps its arrow; the maximize and minimize buttons still show their symbol; switching pages keeps the look; the side tabs are still the game's. On Roster, rank names show in full (the Rank header lines up over them), online members' names, zones, ranks and notes are bright (no dark film over the rows), and offline members are a lighter grey you can read at a glance, still unlike online members. The same goes for the community list on the left and the Chat page. The community list rows have no blue plates or gold rings (their avatars and a guild's banner stay), wash lighter under the mouse and the open community has a bright rail on its left; community names are light text (not green) and the Join or Create Community plus is grey; Invite Member and View Log have light labels, not gold; the roster's rows have no brown stripes (the class icons stay), the column headers (Level, Name, Zone, Rank, Note) are flat buttons that still sort, Show Offline Members is a flat check box with a light label, and a profession header bar (if your guild shows professions) is a plain row with its fold sign, icon and name in the light text colour; the Chat page's input is a dark box, the Jump to Unread button, the member-list and community dropdowns, Add to chat, Invite, Guild Log and the Settings, Guild Control and Recruitment buttons at the bottom are flat themed buttons, the calendar button keeps its icon on a small tile, and the guild emblem in the window's top-left corner is still there without its gold ring. On the benefits page, the Perks and Rewards lists have no bronze frames or plates, each perk and reward keeps its icon (and a lock on one you have not earned), a reward's name stays gold, its coins read in the number font, rows wash lighter under the mouse, and the guild reputation bar sits in a flat dark box with its coloured progress still showing. On Guild Info, the page title is light text, Challenges and Message of the Day are small grey capitals, the counts and the Edit links are light, and the Guild Information box shows your guild's information, or "No guild information yet." if it has none. On Guild News (the Guild Info page's news half), the title is light, the Guild News head is small grey capitals, Set filters is a light link, news lines wash lighter under the mouse with their icons kept, and clicking a boss kill (if your guild has one) opens a flat panel whose text sits in a dark box. On Preferred Play Settings, the title and the Locale and Datacenter labels are light, both dropdowns are flat buttons that keep their arrows, and unless you are the guild master the Apply buttons have the disabled look (greyed label, no hover) and do nothing.
- If it fails, paste: a screenshot of the page that looks wrong and `/vg errors`.

### 14.2.2a Community avatars after the list redraws

- Do: open the guild window with at least one community besides your guild, so the list holds the community rows and Join or Create a Community. Click each row, then close and reopen the window, join or leave a community if you can, and look at every row's icon.
- Expect: the Join or Create a Community plus is grey; every community's avatar keeps its own colours (never greyed or tinted toward the text colour), however often the list redraws. `/vg errors` is empty.
- If it fails, paste: a screenshot of the list and `/vg errors`.

### 14.2.3 Guild dialogs

- Do: from the guild window open the guild log, the news filters (Guild News, Set filters), the settings dialog (as a guild leader), the invite manager (the community's invite button), the notification settings (a community's channel menu), a channel's edit dialog and a member's detail pop-up (click a roster name); have someone invite you to a guild if you can, and open a community invitation if you have one.
- Expect: each is a flat panel; text buttons (Close, Accept, Cancel) keep their words and are not covered by an X, and the log's and the text editor's X is the close cross in the corner; the log's and text editor's text sits in a sunk box under a light title; the news filters open as a flat flyout tabbed onto the guild window's right edge (not at the top right of the screen), their seven boxes are flat check boxes, and the flyout closes when the guild window does; the guild invite keeps the guild's tabard and its Join and Decline buttons and guild name are themed; the settings dialog's name boxes, message and description areas and item level box are dark input boxes, its five options are flat check boxes, its three dropdowns flat buttons with their arrows, its labels light and the community's avatar still shows; the avatar picker and the notification settings have no nine-slice frame, only flat Okay and Cancel buttons, and the notification settings' None, All and quick join controls and each channel's hide and show choices are themed (the choices round rings with a dot on the chosen one, a thin line under each heading); the invite manager's list has no marble or bronze corners, flat column headers and rows with no stripe whose copy and revoke buttons still work (the red cross stays); the channel edit dialog's boxes, type check and description area are themed; the member pop-up has no dark frame, its labels and name are light, its two note boxes are sunk, and Remove, Group Invite and the rank dropdown are flat; a community invitation page has no wide backdrop, its text is light, its avatar stays and Accept and Decline are flat buttons; if your guild or community has had its name reported, the overlay over the window is a flat opaque panel with the close cross, a flat button and a dark name box (its red warning stays red) and the small alert button above it has no glowing frame.
- If it fails, paste: a screenshot of the dialog and `/vg errors`.

### 14.2.4 Channels window and a channel dialog

- Do: type `/join test`, then open the channels window (the chat channels button, or `O`), click a channel, hover the others, and click Create Channel.
- Expect: the channels window and the create-channel dialog are flat panels with themed buttons and input boxes, and you are in the channel; in the channels window Add and Settings are flat buttons, the channel list and the roster sit on sunk boxes without the marble, the channel rows and category headers have no plate (a header keeps its plus or minus sign), wash lighter under the mouse and the open channel is lit with the accent rail (and the rail moves when you pick another channel, even right after the game redraws the list), the roster's names wash lighter under the mouse with their rank icons and mute buttons kept, and its heading and member count are light text, not gold; the create-channel dialog's title, Channel Name and Password labels are light text (not gold) and its voice chat option, when shown, is a flat check box.
- If it fails, paste: a screenshot and `/vg errors`.

### 14.2.5 Invite a friend

- Do: open the friends list, click Add Friend, type a character name; then, if you can, send a Battle.net battletag request and open Friends of Friends.
- Expect: the add-friend window is a flat panel; its name box and buttons (and the Okay button on its info page) are themed and still work, and its titles (Add a friend, Battle Tag, Character friend and the info page's two) are light text rather than gold; the Battle.net invite window is a flat panel with the invitee's name in light text; Friends of Friends is a flat panel whose list sits in a sunk box.
- If it fails, paste: a screenshot and `/vg errors`.

### 14.2.6 Guild registrar and petition

- Do: visit a guild registrar and read the greeting, click to buy a charter; open a charter you hold or are asked to sign, and open the tabard designer from the tabard vendor.
- Expect: the registrar, petition and tabard windows are flat panels with no parchment; the registrar text, "Available services", the cost label, charter names, signatures and headings and the tabard vendor's name are light (not gold or black); the registrar's options (Purchase a guild charter, Register) are readable rows that wash lighter under the mouse and keep their little quest icon; the charter's price is in the Vanguard font; on the tabard window the five pickers (emblem, colours, border, background) are flat sunk boxes with a small arrow each side that still page through the choices, the cost box and the money strip at the bottom are flat sunk boxes with the price in the Vanguard font, and the tabard model and its rotate buttons look as the game draws them.
- If it fails, paste: a screenshot and `/vg errors`.

### 14.2.7 Role check popup

- Do: in a group, as leader, start a role check (the raid tools, or the group menu's Initiate Role Poll); also queue for a dungeon and let an invite popup show if you can.
- Expect: the role poll popup is a flat panel with themed Accept and close buttons; the role buttons still show their icons and still check when clicked, and the little round button under each icon is a dark ring with a brass dot on the chosen role (one role at a time); the dungeon invite popup looks the same, except that the small box under each role icon is Vanguard's check box (several roles can be ticked).
- If it fails, paste: a screenshot and `/vg errors`. [Needs the game: tagged VERIFY IN GAME.]

### 14.2.8 Raid tab

- Do: in a party, open the raid tab (the friends window's Raid tab), then convert to a raid and look again.
- Expect: the eight group boxes are flat panels with their "Group n" captions in light text (not gold), the member buttons are flat and keep each name's class colour, the class count buttons along the tab's edge are small raised tiles that keep their class icon and count, Raid Info and Convert to Raid are themed buttons, the All assist box is Vanguard's check box (grey, with its label, when you are not the leader or an assistant); nothing changes while you are in combat and it catches up after. Click Raid Info (a pop-out listing saved instances): it is a flat panel with the close cross in its corner, flat column headers, a sunk list with the instance names in light text, and flat Extend and Close buttons.
- If it fails, paste: a screenshot of the tab and `/vg errors`.

### 14.2.9 Social window (Forever's friends list)

- Do: open the friends list (O); click each side tab (friends, recent allies, quick join, requests, raid); type in the search box and open Filter; open the Battle.net menu (the button right of your battletag) and choose Ignore list and Edit broadcast.
- Expect: the window is a flat panel with the theme's close button and title; the Battle.net bar's blue band is gone (the status dropdown and menu button are flat, the dropdown keeps its arrow and the menu button its icon); the status dropdown shows your status in words after its dot (Available, Away, Busy or Appear Offline), changes when you pick another, and the battletag beside it is not covered; the side tabs are flat with their icons, the selected one raised, the others greyed; the search box is a dark input box with its magnifier, Filter and Add New Friend are themed buttons, the list scrolls; the ignore list and broadcast windows beside it are flat panels with themed buttons. Also on each tab: the list sits on a sunk dark box and its cards (friends, recent allies, quick join, requests, recruits) have no blue plates, wash lighter under the mouse and light with the accent rail when you click one (the presence dot, game icon, class or role icon stay); on the friends and recent allies tabs each card's presence dot sits left of the names, centred on them top to bottom, not above the first name, and the names start just past it without touching it, also after you change the game's text size; the little square invite-to-group and summon buttons on a card sit on grey tiles with their icon; Accept on a friend request is a flat button; quick join group names are light text, not gold; on the recruit tab the reward card above the list is a flat panel (its watermark stays) with the claim button flat and its month count and next reward name light; on the raid tab (in a raid) the All assist box is Vanguard's check box with its raid assist icon, the not-in-raid text is light, the eight group cards are sunk boxes and each member button is flat (they catch up after a fight); the Battle.net unavailable notice has a light heading, the saved instances window beside the raid tab has its list in a sunk box with light instance names, and the ignore list's names are light.
- If it fails, paste: a screenshot and `/vg errors`.

### 14.2.9a Side windows clear of the side tabs

- Do: open the friends list (O), open the Battle.net menu (the button right of your battletag) and choose Ignore list, then Edit broadcast; in a raid, open the raid tab and click Raid Info.
- Expect: each side window opens to the right of the side tabs with a small gap between them, as without Vanguard; no tab is covered by the ignore list's panel or edge, and no side window's edge runs under a tab. With the tabs switch off (Game windows), the tabs sit at the window's edge and the side windows still clear them. Open the friends list in a fight for the first time after a reload: the side windows may sit under the tabs until the fight ends.
- If it fails, paste: a screenshot with the ignore list open and `/vg frame SocialUIFrame.IgnoreListFrame`.

### 14.2.10 Battle.net and time-played toasts

- Do: have a Battle.net friend log in or out (or send you an invite) so the toast slides in at the bottom-left, and if you can, a second friend right after, while the first toast is still up; hover it; then stay logged in long enough for the time-played alert, or `/played` where it is shown as a toast.
- Expect: the toast is a flat, slightly see-through slate panel with a soft shadow instead of the game's framed box; the friend's name keeps its Battle.net blue, the grey detail line under it (and the grey single line of an invite toast) is in the theme's lighter secondary text, the Battle.net icon on the left is still there and the game's glow still flares as the toast arrives; the X in its top-right corner is the theme's cross on a red tile under the mouse and closes the toast; hovering the toast shows its tooltip as a flat panel; the time-played toast is the same panel with its one line of text.
- If it fails, paste: a screenshot of the toast and `/vg errors`.

### 14.2.11 Guild rename window

- Do: if your guild has been flagged for a name change, talk to the guild registrar or open the rename window the game offers (the guild master's Rename option); otherwise skip.
- Expect: the rename window is a flat panel; its two options (rename, refund) are plain rows that wash lighter under the mouse and keep their little icon; the descriptions and the cost label are light text (not black); the new-name box is a dark input box; the cost and your money are in the Vanguard number font; the button at the bottom is a themed button and still works.
- If it fails, paste: a screenshot and `/vg errors`.

### 14.2.12 Guild control window

- Do: as a guild master (an officer sees only the Discord page), open the guild control window (the Guild Control button in the guild window, or `/script GuildControlUI_Show()`). On Guild Ranks add a rank, rename it, move it up and down and delete it; on Rank Permissions pick a rank in the dropdown and tick a few boxes and the gold-per-day box; on Bank Tab Permissions tick View and Deposit on a tab and type a withdrawal number; if the Discord page is offered, open it. Close it.
- Expect: the window is a flat dark panel with a Vanguard close button and a title in the same size and light text as the other windows, with one thin line under the header (no rock texture, no carved bar) and the page dropdown a flat button with its arrow. The rank rows have a dark name box, a light "Rank n:" caption, flat up and down arrows that grey out when a rank cannot move, and a flat delete button with its cross; New rank is a flat button; a new rank's row is dressed the moment it appears. The permission boxes are Vanguard check boxes (a greyed Authenticator box with its label grey), the gold-per-day box is a dark edit box, the officer list is light text and the Bank heading small grey capitals. The bank tab list sits in a dark inset with each tab's name light, its two check boxes, its withdraw box and, on the tab you can still buy, the price in the Vanguard font and a flat Purchase button. Every change still saves as before.
- If it fails, paste: a screenshot of the page that looks wrong, and `/vg errors`.

### 14.2.13 Voice chat prompts

- Do: with voice chat enabled in the game's options, join a party (or a raid) so the game offers to join its voice channel; then click Join.
- Expect: the offer is the same flat slate panel as a Battle.net toast, its icon and text kept (the text light), its Join button a Vanguard button and its X the theme's cross; after you join, the short note that voice is on has the same panel, its second line keeping the game's colour on the channel's name; nothing else about voice chat changes.
- If it fails, paste: a screenshot of the prompt and `/vg errors`. If you never get a prompt (voice chat off), mark this step skipped.

### 14.3.1 Stable (a hunter)

- Do: with a hunter, talk to a stable master.
- Expect: the stable window is a flat dark panel; the pet model sits on a dark box without the game's frame and the pet's shadow still shows under it; the strip along the bottom (slots, Purchase, money) is a darker box; the three pet slots are flat tiles with no wooden rims, each keeps the pet's icon (a locked slot its lock), the current pet's glow and the mark on the pet shown, and a thin accent edge lights up on a slot while the mouse is over it; the zoom, rotate and reset buttons over the model are flat with their pictures; the two rules across the window are single thin lines, not the carved ones; the pet experience bar is a flat bar on a dark track with its numbers in the Vanguard font; the pet's level line, the slot captions and the Costs label are in the light text colour, not gold; your money at the bottom sits in a dark box with its coins, and the slot's price beside Costs is in the Vanguard font; the Purchase button is a Vanguard button; clicking a stabled pet and Purchase still work.
- If it fails, paste: a screenshot and `/vg errors`.

### 14.3.2 Trainer

- Do: talk to your class trainer; open the filter; click a skill; collapse and expand a category if the list has them; click Train.
- Expect: flat panel, no parchment behind the list and a dark box under the Train button; each skill row has no plate or hover strip but keeps its icon (a lock or the grey shade over a skill you cannot learn stays), with its name, requirements and cost in the Vanguard font; the row you click shows the one selected look (a thin accent rail and tint along its left edge), which moves when you click another skill, and rows wash lightly under the mouse; a category heading (if the list has them) is small grey capitals with no plate and stays that way when the mouse is over it; the scroll bar is a thin line; your money at the bottom is in the Vanguard font; a profession trainer's rank bar is a flat bar on a dark track in the accent colour with its numbers in the Vanguard font (a hunter's pet trainer shows training points in the light text colour); the filter button works (note whether its arrow is visible); Train works and Vanguard's Train all sits beside it. The skill names keep the colour the game gives them (not changed on purpose).
- Also: with nothing picked (or a skill you can't learn yet), look at Train; click a skill you can learn and look again, then hover Train. Expect: greyed out, Train's label is grey like a greyed-out Train all; once it can be used its label is the same light text colour as Train all's (not the game's gold), and stays light under the mouse and after you train. [Needs in game: the label's face and size match the game's own, on WoW Forever and Retail.]
- If it fails, paste: a screenshot with a row selected and one with the mouse over a category heading, and `/vg errors`.

### 14.3.3 Shift-click a stack

- Do: shift-click a stack of items in a bag, then use the arrows, type a number and press Okay; open the side dress-up window by control-clicking an item at a merchant or the auction house.
- Expect: the stack split window is a small flat panel with the amount in the Vanguard font and visible arrows, a thin border round the amount between the arrows and the "x / y" count line under it in the light text colour (not gold); Okay and Cancel are Vanguard buttons and work; the dress-up window is flat with a Reset button and its model on a dark box without the game's frame, the zoom and rotate buttons still over it.
- If it fails, paste: a screenshot (note whether the amount is readable inside its border) and `/vg errors`.

### 14.3.4 Coins from the money frame

- Do: click your gold in the backpack's money line (a plain click picks coins up and opens the amount window).
- Expect: the coin amount window is a flat panel; its coin icon and arrows are visible; the typed figure and the letter beside it are in the Vanguard font with a thin border round the figure; Okay and Cancel work. Your money at the bottom of the backpack (or of the combined bag) sits in a flat dark box, not the gold-edged one, with its figures in the Vanguard font and its coins.
- If it fails, paste: a screenshot of the window and of the bag's foot, and `/vg errors`.

### 14.3.5 Separate bags

- Do: in the game's options turn Combined bags off (or Vanguard's setting under Bags), `/reload`, and open each bag with its bag button.
- Expect: every bag window is a flat panel and each item slot is a square with a thin border in the item's quality color; the bag still sorts, searches and holds items as before.
- If it fails, paste: a screenshot of two open bags and `/vg errors`.

### 14.3.6 Master loot (in a group)

- Do: in a group set to master looter, kill something and right-click an item to assign it (the player list), then close it.
- Expect: the candidate list is a flat panel with flat player buttons in class colors; selecting a name assigns the item; the loot history window (the group loot history button, if your client has it) is flat with a working close button, the encounter picker a flat button with its arrow, the countdown under it a flat bar on a dark track with its fill showing, a thin scroll bar, and each roll card without its parchment plate: the item is a square with a thin border in its quality colour, the item's name keeps its quality colour, the winner or current leader line is in the light text colour (the winner's name in the class colour), and the "Passed" heading is in the light text colour, not gold; the "no loot" message is light too; hover and click on a card still show the tooltip.
- If it fails, paste: a screenshot of the history window with several rolls (blur names), and `/vg errors`.

### 14.3.7 Macros and icon pickers

- Do: type `/macro`, click Change Name/Icon; open the equipment manager and make a new set (its icon picker); open the guild bank's tab icon picker if you have one.
- Expect: the macro window and each icon picker are flat panels; the name box is a dark input box; the macro window's "Create macros" heading and the selected macro's name are light, not gold; the selected macro and every macro in the grid are flat tiles without the old slot art (each keeps its picture, and a thin accent edge shows under the mouse, the game's own selected mark still shows on the one you picked); the macro text sits on a dark flat box in the Vanguard font; both scroll bars are thin lines; in a picker the "Current icon" heading is light, the selected icon and every icon in the grid are the same flat tiles, the icon type dropdown is a flat button with its arrow; picking icons, Okay and Cancel work.
- If it fails, paste: a screenshot of the macro window and a picker (hover one tile), and `/vg errors`.

### 14.3.8 Stopwatch

- Do: type `/stopwatch`; press play, pause and reset; close it.
- Expect: a small flat panel with a title, the time digits and visible play and reset pictures; the three buttons work.
- If it fails, paste: a screenshot and `/vg errors`.

### 14.3.9 Small dialogs

- Do: die and look at the return-to-graveyard button; open the addon list (`/addons` or the game menu) and change an addon that is out of date, if one is; trigger a message box (for example `/run BasicMessageDialog.Text:SetText("test") BasicMessageDialog:Show()`).
- Expect: the graveyard button is a flat button with its icon and its text in the light text colour, not gold (nothing changes while you are in combat); the addon confirmation and the message box are flat panels with flat buttons, the addon confirmation's message in the light text colour, not full-screen dimmers of a different shade.
- If it fails, paste: a screenshot and `/vg errors`.

### 14.3.10 Loot window rows

- Do: with auto-loot off, kill something that drops several items (one of them a stack, one green if you can) and open the loot window; hover a row, take one item, then loot something else.
- Expect: the loot window is a flat panel and its rows have no item card behind them: each row is a square slot with a thin border in the item's quality colour (none for white items), the stack count on it, the item's name and its rarity word in the Vanguard font in the game's quality colours; the row still lights up under the mouse and a quest item keeps its mark; clicking a row still loots it; the next corpse's rows look the same.
- If it fails, paste: a screenshot of the open loot window and `/vg errors`.

### 14.3.11 Merchant rows, buttons and money

- Do: with damaged gear, open a merchant who repairs and sells more than ten items (a general goods vendor); turn the page with the arrows and the mouse wheel; open the Buyback tab after selling something; hover and click the repair, repair-all and sell-junk buttons; open the filter dropdown.
- Expect: no dark-red plates behind the item names and no round slot art: each item is a square slot with a thin border in its quality colour, its name and price in the Vanguard font (a price you can't pay still red, the icon still greyed), the buyback slot and the Buyback tab's rows the same; the repair buttons and the sell-junk button are flat tiles that keep their icons (greyed when there is nothing to repair or sell), the page arrows keep their arrows with Prev and Next in the Vanguard font and the light text colour (not gold), the page count too; the gold bar at the bottom right is a dark box with your money in the Vanguard font beside its coins; every button still does what it did, and the second page looks like the first.
- If it fails, paste: a screenshot of the merchant window and `/vg errors`.

### 14.3.12 Currency transfer

- Do: with a warband currency you can move between characters, open the currency tab, click a currency's transfer action, open the source dropdown, type an amount and press Max.
- Expect: the transfer window is a flat panel; the source dropdown is a flat button with its arrow; the amount box is a dark edit box; Max, Confirm and Cancel are Vanguard buttons; a thin one-pixel line (no game ornament) runs above the transaction; the four captions (source, amount, and the two balance lines) are light, not gold; the transfer works as before.
- If it fails, paste: a screenshot of the window and `/vg errors`.

### 14.3.13 Auction house multi-stack sale progress

- Do: at the auction house, post a sale of several stacks at once (a quantity of more than one stack on the Sell tab), and watch the bar that appears at the bottom of the screen; click its cross on a second sale to cancel.
- Expect: the bar is on a flat panel with no brass end caps or parchment; its track is flat with the theme's bar fill, the item's icon beside it is square-cropped, the "Creating 1/5" text is light, and the cancel cross sits on a grey tile with its picture; it fades out when the sale finishes, and cancelling still stops the sale.
- If it fails, paste: a screenshot of the bar and `/vg errors`.

### 14.4.1 Game options

- Do: press Escape, click Options. Look at the window, click through Game and AddOns, type in the search box, change a setting, click Apply, then Close.
- Expect: a flat slate panel with the theme's close button; the Game and AddOns tabs with the one you are on raised (lighter than the other) and each label centred in its tab; the category list and the settings list on darker panels with the theme's thin scroll bars (scroll both); the group names in the category list small grey capitals and the entry you are on marked with the accent rail while the one under the mouse gets a light wash (no brass plates); a thin line under the page title; flat Defaults, Apply and Close buttons and search box; on a page with check boxes, sliders, dropdowns and buttons (Graphics, Sound) the check boxes are Vanguard's, the sliders a dark track with a round knob and small arrows, the dropdowns and the buttons flat (scroll a long page: rows that come into view are dressed too); on Graphics, the Graphics Quality box starts at the left edge of its title, its top edge runs along the bottom of the Base and Raid and Battleground tabs, which sit on its top-right corner with their labels centred, and nothing in the box is dimmed. Every settings page still draws and works, the sliders still move the value, and the title is still readable.
- If it fails, paste: a screenshot of the window and `/vg errors`.

### 14.4.2 Edit Mode

- Do: press Escape, click Edit Mode. Look, click a Blizzard frame (say the chat window) so its settings dialog opens, change a setting, click Revert on the dialog, click Save in the main window, then close Edit Mode.
- Expect: Edit Mode's window and its settings dialog on flat panels with the theme's buttons and title, the Layout dropdown a flat button that keeps its arrow, the Show Grid, Snap and Advanced options switches and every box in the options list Vanguard's check boxes, the grid spacing slider a dark track with a round knob and small arrows (and still moving the grid), the list of options on a darker well with the theme's scroll bar and no gold ring, its Frames, Combat and Misc headings small grey capitals, and a thin line over the expander (click Advanced options to see both); in the settings dialog the check boxes, dropdowns and sliders are the theme's (change a setting that has each: a checkbox, a dropdown, a slider such as Opacity or Icon Size; they must keep working and the dialog must still resize to fit), and the line between Revert and any extra buttons is one thin line. Vanguard's note (`The labeled handles are Vanguard's frames...`) still sits under the main window; the settings dialog still resizes to its settings; Save works and nothing reports a blocked action (`/vg errors` empty, no "Interface action failed because of an AddOn" popup). Open the layout menu and pick New layout, Import layout and close without saving: their dialogs match, with the Character specific box a Vanguard check box, the labels light (not gold), and in Import layout the paste box on a dark inset with the theme's scroll bar once you paste enough text to scroll.
- If it fails, paste: a screenshot while Edit Mode is open and `/vg errors`.

### 14.4.3 Addon list and chat settings

- Do: press Escape, click AddOns (or open the AddOns tab from the game menu), type in its search box, then close it. Right-click a chat tab and choose Settings, click through two categories, then Okay.
- Expect: both windows on flat panels with themed buttons and search box; the addon list has the theme's scroll bar and a flat character dropdown that keeps its arrow, and its Performance heading is small grey capitals over a thin line; each addon row's box and the Load out of date box are Vanguard's 16 px check boxes with a check mark (rows that scroll into view too; Enable All and Disable All move the marks; a greyed row's box and label are grey, not faded); in the chat settings the category list and the settings area sit on darker boxes, every box on a page (Chat, Channels, Other, Combat) sits on a darker panel with no gold border and its heading (and the Color heading) in small grey capitals, every check box is Vanguard's (those in a category you open later too; a tab or category entry must not have turned into a box) and still works, no gold ring is left round a row, and the color swatches stay. Open Combat, then Colors: Color entire line by source or by target are round radios with a dot in the one chosen (clicking moves the dot). In Combat, the filter list has the theme's scroll bar, Add Filter, Copy Filter and Delete are flat buttons, the two move arrows are flat buttons with an up and a down arrow, and the filter name box is a dark edit box. The tabs along the top (one for each chat window) are flat with the current window's raised, and clicking one moves that.
- If it fails, paste: a screenshot of each window and `/vg errors`.

### 14.4.3a Addon rows that come into view later

- Do: with enough addons installed that the addon list scrolls, open it, scroll to the bottom and back, and collapse and expand a category (if your list groups addons into categories).
- Expect: every addon row's box is Vanguard's 16 px check box with its check mark, also on the rows that came into view as you scrolled or expanded; none shows the game's gold box. `/vg errors` is empty.
- If it fails, paste: a screenshot of a row with the game's box and `/vg errors`.

### 14.4.4 Keybinding, Cooldown Manager settings and click bindings

- Do: press Escape, click Options, Keybindings, then Quick Keybind Mode; press Escape to leave it. Open the Cooldown Manager settings from the game's Options (Gameplay Enhancements). In that window add or edit an alert on a cooldown (a sound alert) and on a group buff (a visual alert) to open the two alert dialogs. Open the click-casting page in Vanguard's options and click its button that opens the game's click binding window (or open it from the spellbook).
- Expect: the quick keybind banner on a flat panel with its three buttons themed and its character-specific box a Vanguard check box (the text stays white); the Cooldown Manager settings window and the click binding window on flat panels with themed buttons, search box (magnifier kept) and list background; in the Cooldown Manager window the scroll bar, the layout dropdown, the gear button on a grey tile, the Revert changes button and each category's header bar are the theme's; the two alert dialogs have a flat panel, no dark border, a theme close button, title and Add button, the cooldown's name in light text, small grey capital heads over their dropdowns (themed) and the spell icon as drawn; in the click binding window the scroll bar, the mouseover cast check box and key dropdown (its label light) are the theme's, each binding row has no brass plate and lights a little under the mouse with the red delete cross on a grey tile, and the tutorial card on first open is a flat panel with its picture; the keybind mode still binds keys, and nothing reports a blocked action (open the banner both out of and just after combat).
- If it fails, paste: a screenshot of the window and `/vg errors`.

### 14.4.5 Help, report and colour picker

- Do: press Escape, click Support (or the help button), look, close it. Open a color swatch (Chat Settings, any color swatch), drag in the wheel, then click Cancel. Right-click a player in a group and open Report if you can. Open the zone map (Shift-M), right-click its tab and pick Opacity.
- Expect: the help window, the report window and the color picker on flat panels with themed buttons; the help page sits in a dark frame with no bronze ring; the report window's reason dropdown is a flat button with its arrow, its labels light (not gold), the comment box dark with the theme's scroll bar, and each reason under it is a plain row that lights a little under the mouse and shows the accent rail when ticked (ticking and unticking still works); the # beside the color picker's hex box is grey; the zone map's small opacity window is a flat panel, its vertical slider a dark track with a round knob, OPACITY in light text and the + and - grey (dragging still changes the map's opacity); the color wheel, the value and alpha bars and the swatches look exactly as the game draws them, and picking a color still works. If you have an open support ticket, its small status box keeps its icon.
- If it fails, paste: a screenshot and `/vg errors`.

### 14.4.6 Death recap and the combat log bar

- Do: on a test character, die to a mob and click the Death Recap button on the release popup. Then open the Combat tab of your chat and click two of its filter buttons.
- Expect: the death recap on a flat panel with a themed Close button and title, the damage rows on a darker inset with the theme's scroll bar (as the game draws them), a thin line under the title; the combat log's filter bar on a darker strip with flat filter buttons and a flat arrow button on the right, still switching filters and opening the filter menu when clicked (the green progress bar that shows while a filter applies is the accent color).
- If it fails, paste: a screenshot and `/vg errors`.

### 14.4.7 Movement pad

- Do: in the game's Options, Controls, tick "Enable Movement Pad"; click its forward arrow, then click it again; hold the pad's jump button; click the small gear on the pad; drag the pad by its edge (unlock it from the gear if it is locked).
- Expect: the pad is a dark panel with no tooltip border; its seven buttons are flat with their arrows and jump picture showing, lighting under the mouse; a direction the game has on (forward after the first click) shows the accent selected look until you click it off, instead of the game's glow; the gear is on a grey tile; moving, jumping and locking work as before.
- If it fails, paste: a screenshot of the pad and `/vg errors`. If you cannot enable the pad in this client, mark this step skipped.

### 14.4.8 Lua error window

- Do: turn on "Display Lua Errors" in the game's Options (Gameplay, Game Options), then cause an error (for example `/run error("test")`) and click the arrows, Reload and Close buttons.
- Expect: the error window is a flat panel with a theme title, a theme close cross, flat Reload and Close buttons, flat previous and next arrows with the "1 / 2" count in light text and a themed scroll bar; the error text itself keeps the game's colours; the window stays in the middle of the screen and still pages, scrolls and closes.
- If it fails, paste: a screenshot of the window and `/vg errors`.

### 14.5 World map, group finder, Legacy and calendar

- Do: hover the zone name on the minimap's top band, click it, then click it again; press `M` for the world map, then use its minimise and maximise button, click a few zones, open the quest panel on its side and click a quest; hover the group finder eye by the minimap, then click it to open the group finder; open the Legacy window from its button on the menu bar; type `/calendar`, open a day with an event and the "Create event" dialog. Look at the info strip under the minimap, then click the small calendar button at the right end of its date row.
- Expect: the minimap's zone tooltip names the zone, its subzone and whose territory it is, the first click opens the world map and the second closes it; each window has Vanguard's flat dark panel, close button and buttons and no game border; the map itself stays fully visible with no dark box over it (also after minimising and maximising), the coordinate line still shows along its bottom, the nav bar's crumbs follow you into each zone, the calendar's days are dark tiles with event icons still showing, its filter button and class buttons are flat tiles with the class icons still showing (a button this client lacks is simply absent), and the Legacy talent nodes and side tabs are untouched. The info strip reads in two columns with nothing running together (durability beside free bag slots, gold on its own row, fps beside ammo); its fourth row reads the time and then the day and date beside it (for example "21:04  Tue 13 Oct"; the date moves to the left edge with the clock switched off) with a flat calendar button at its right end; the button's tooltip says Calendar, it lights in your accent under the mouse, and a click opens (and, clicked again, closes) the calendar. With a calendar event a few minutes ahead (create one with a reminder), its reminder line comes up in chat in the system colour when it is due, though the game's calendar button is put away. Have a guildmate invite you to a calendar event: the strip's calendar button shows a small "1" in its corner and its tooltip says "1 invite waiting"; accept or decline it and the count goes. In a fight (hit a training dummy), click the zone name and the calendar button: chat says `The world map doesn't open from Vanguard in a fight. Try again after it.` (and the same for the calendar), nothing opens, and no "Interface action failed because of an AddOn" line or blocked-action error shows; click the quest log's Map button and a quest title in the tracker with Vanguard's quest log off, and the Click casting page's "Open the game's click bindings" button, for the same line and no error.
- Also expect (calendar today and holidays): today's day has a thin accent outline exactly on its cell, not spilling into the next row or out of the grid, and it stays on today after you change month and come back. During a holiday (Hallow's End, say) the day cells show no bat or other holiday border art, only the event icons. A holiday's popup (click "Call to Arms" or a holiday) is a flat panel with no ornate border or picture behind its text, and Vanguard's close button.
- Also expect (calendar dialogs): open a day's event (or the "Create event" dialog): its description box and invite list are dark inset panels, and the thin gold rule under the header is gone. The event's icon stays. [Needs in game: the description box's own text field keeps its look.]
- If it fails, paste: a screenshot of the window, which of these steps broke, and `/vg errors`.

### 14.5.1 Group finder search page and Legacy challenges

- Do: open the group finder and go to its search page (the who list, with the player search box); look at it before searching, search for a name nobody has, then for a name that is online; go to the browse page and look at its top right corner. Then open the Legacy window's Challenges page and look at the right-hand pane before picking a category, after picking one, and on a category with no challenges.
- Expect: the search page has the flat panel like the listing and browse pages, with no brass border, and its list sits on a flat inset panel. While the list is empty, a grey line in its middle says the game's "No groups found" line (the game's own words, so it says groups on a player search). The line also shows before the first search, and it goes away when the list has names. The settings gear sits in the title row just left of the close button, not on it. The Legacy challenge pane says "Select a category to view its challenges." until you pick one. On a category with nothing in it, it says the game's line, or "No challenges to show here.". No world or game art shows through any Legacy page.
- If it fails, paste: a screenshot of the page that is wrong, the step that broke, and `/vg errors`.

### 14.5.2 The game's durability figure stays away

- Do: with damaged gear, under `/vg` → Map untick the info strip's Durability block and `/reload`; then switch the whole Info strip module off and `/reload` again (switch both back after).
- Expect: with the block off, the strip has no durability line and the game's armoured-man figure still does not appear beside the minimap (the character pane's gear slots still show each item's percent); with the module off, the game's armoured man is back in its own spot.
- If it fails, paste: a screenshot of the minimap's corner and `/vg errors`.

### 14.5.2a Info strip ammo follows your ranged weapon

- Do: on a hunter, warrior or rogue, equip a bow or gun (ammo in the quiver slot), then a thrown weapon or none; watch the strip's ammo figure. Run `/vg errors`.
- Expect: "ammo N" shows while the weapon needs ammo (red at 0) and is gone when it doesn't (Forever's `C_PaperDollInfo.AmmoNeeded`, unobserved so far); any class whose ranged weapon needs ammo gets it.
- If it fails, paste: what you had equipped, the strip's corner and `/vg errors`.

### 14.5.3 World map, quest panel and queue status insides

- Do: with Vanguard's quest log switched off (under `/vg` → Quests), press `M` for the world map and look at the nav bar above it, the dropdown at the map's top left (floors, in a dungeon or a multi-floor zone), the two small buttons at its top right (tracking filter and tracking pin) and the arrows of the quest panel's toggle; open the quest panel, look at the search box, the gear above it and the quest count box, hover and click quest rows, tick a quest's track box, and look at the lines between quest groups; open a quest's details (also with Vanguard's quest log on: its Map button) and look at the flat background, the Rewards heading, the reward and XP tiles, and the Abandon (red label), Share, Track and Back buttons; open a quest in the pop-out window (right-click its row, or the quest log's pop-out) and look at its text area and Show Map button; open the battlefield map's tab (in a battleground); queue for something and hover the group finder eye to open the queue panel.
- Expect: the crumb labels are light, not gold, and each crumb's small dropdown arrow is still there on a flat button; the floor dropdown is a flat button with its arrow; the tracking filter and pin light the control tile under the mouse, the pin without its gold ring and brown disc; the quest toggle's arrows sit on flat buttons that light under the mouse. The search box is flat and dark with its magnifier, the gear keeps its icon and lights the control tile under the mouse, the count box is flat; a quest row shows a soft white wash under the mouse and no yellow glow, its track box is a flat square with a brass tick while tracked (the tick follows the game's own tracking), its quest-type, storyline and task pictures stay; the rules between groups are one thin line. The Rewards heading is light. The pop-out's text sits on a dark inset and Show Map keeps its map picture with a light label. The battlefield map's tab label is light. The queue panel's lines between entries are one thin line. [Needs in game: where exactly the one-pixel group rule and the queue rule sit against the game's ornate divider space; whether the floor dropdown is among the map's direct children as found; the tracking pin's look without its ring.]
- If it fails, paste: a screenshot of the part, the step that broke, and `/vg errors`.

### 14.5.4 Group finder pages

- Do: open the group finder and look at the listing page (alone, then in a group), then pick a category and look at the activity list; tick a role and some activities; open the play style and voice chat dropdowns; go to the browse page, pick a category and activity, use the refresh button, hover and click a few groups; go to the search page, search for a name and hover and click a result.
- Expect: the listing's role buttons are small tiles with their role icons and a flat check box each (ticking one fills it with a brass tick); the roles strip is separated from the list by one thin line; the category buttons are flat tiles with their pictures and a light name (no gold, no stone frame); the activity rows have flat check boxes and keep their plus and minus marks; the dropdowns on all three pages are flat buttons with their arrows. On the browse and search pages the rows have no plate or yellow, blue or brown glow: a soft white wash under the mouse and a brass edge on the selected one; the leader, class and newcomer marks and the plus and minus on group headers stay; the refresh, search, remove-from-list and invite buttons are flat with their pictures; the search page's filter label and total line are not gold. [Needs in game: the role tile's size against its 80-pixel plate; that the selected row's edge follows a click; the category tile's look behind its picture.]
- If it fails, paste: a screenshot of the page, the step that broke, and `/vg errors`.

### 14.5.5 Legacy window and calendar

- Do: open the Legacy window (Adventure, Professions and Progression trees); click each tree card and look at the Apply, Reset and Undo buttons and the tree search box; go to the challenges page, type in its search box, open the filter, click a category (and a parent category to fold and unfold it), then click a challenge to open it and tick its Track box; go to the reward page and look at the bar and the cards. Open the calendar with `/calendar`, click the month arrows, click a day, open a holiday or raid event, an ordinary event and the new-event window (try each dropdown and the lock and auto-approve boxes), the mass invite window, the event picker and the picture picker; hover and click invites in an event's invite list and the rows in the pickers.
- Expect: on the tree page each tree card is a small raised tile with its round icon and ring, and the tree you picked shows the selected look (a bright rail on its left and a lighter fill) that moves when you pick another, and a card washes lighter under the mouse; the points badge is a flat strip; Apply, Reset and Undo are flat with their pictures; the search box is flat with its magnifier; the line between the list and the page is one thin line, not gold. On the challenges page the filter and search box are flat, the category rows have no yellow bar, show a soft wash under the mouse and the selected look on the one picked, and their plus and minus are the light text colour (and the unseen-challenges dot stays); each challenge is a flat card (no parchment, ribbon or glow) with the selected look (the bright rail and lighter fill) while it is open, its objective rows and progress bars are flat tracks with the fill showing, and the Track box is a flat check box. The reward page's bar is a flat track and each reward card a raised tile with its icon and earned tick. In the calendar the month arrows and class buttons are flat buttons with their pictures, the weekday names, the year and the filter label are light (not gold or pale yellow), the day grid is unchanged from before; the holiday and raid text sits on a dark panel; an event's name is light and its lines under it grey; the new-event dropdowns are flat buttons with arrows; the lock and auto-approve boxes are flat check boxes; the invite list's Name, Class and Status headings are small grey text and keep their sort arrow; invite rows and picker rows show a soft wash under the mouse and the selected look on the picked one; the line under an event's buttons is one thin line. [Needs in game: that the reward cards' level number still reads where the game's diamond was; that the sort headings stay grey when you hover them; that a picked invite or picture stays lit after you click away and back; that a category row's text colour looks right on the selected row.]
- If it fails, paste: a screenshot of the window, the step that broke, and `/vg errors`.

### 14.6 Menus and tooltips

- Do: (1) in a party, right-click a party member's frame and use Whisper, then right-click it again for Set Focus (once out of combat, once in combat), then right-click yourself for Leave Party; (2) click the minimap's tracking button; (3) right-click a chat tab; (4) at the auction house, open a dropdown (the category or sort filter); (5) open the guild window's Preferred Play Settings and its language dropdown, if your guild window has it (the game's last old-style dropdown); (6) type `/w ` and the first letters of a friend's name in chat; (7) click an item link in chat and hold Shift over the tooltip that opens, to compare it with what you wear.
- Expect: every menu and dropdown in (1)–(5) is a flat dark panel with a soft shadow and a thin border (no parchment or grey art behind it), its rows and hover highlight as the game draws them (the highlight is not tinted); in an old-style dropdown (5) a heading row, if there is one, is in the light text colour, not gold, a ticked row's tick is in the accent colour and an unticked row's empty box a quiet grey, a row with a coloured icon of its own keeps its colours; a menu long enough to scroll (the minimap tracking menu, or (4)'s filter on a small screen) shows a thin scroll bar, not the game's track and arrows; every action in (1) does what it says, in and out of combat (an entry the game itself greys out in combat may stay grey), and no `Interface action failed because of an AddOn` message appears; the name suggestion box in (6) and the comparison tooltips in (7) are flat Vanguard tooltip panels. With "Menus, dropdowns and tooltips" unticked and a reload, all of them are the game's own again.
- If it fails, paste: the step number, a screenshot of the menu or tooltip (the scroll bar and a ticked dropdown row in particular), the exact message text if one appeared, and `/vg errors`.

### 14.7.1 The game's swing timer

- Do: type `/console showSwingTimer 1` and reload. On a warrior or rogue (Vanguard's swing timer on), auto-attack a mob. Then set **Swing timer (reload)** under `/vg` → Unit frames → Combat timers to Never, reload, and auto-attack again, stepping in and out of melee range.
- Expect: the first time only Vanguard's swing rows show, the game's bars nowhere (and no Edit Mode handle for them). With Vanguard's off, the game's bars show where Edit Mode puts them as thin flat bars in the theme's bar texture (main hand in the accent color), the hand's name and the seconds in the theme font, with no gold frame and no dark band behind the name; out of range their text turns red as the game's does and the gold frame still doesn't come back.
- If it fails, paste: a screenshot of each case and `/vg errors`.

### 14.7.2 Mind control: the possess bar

- Do: as a priest, cast Mind Control on an enemy, then click the possess bar's buttons (the controlled unit's attack, and the cancel button).
- Expect: the possess bar's two buttons look like Vanguard's pet buttons (art gone, icon cropped, a thin themed border); both work, nothing says an action was blocked, and the restyle is still there the next time you mind-control.
- If it fails, paste: a screenshot while controlling and `/vg errors`.

### 14.7.3 Crafting: the cast bar over the professions window

- Do: open a profession (First Aid, say) and craft several of something with a cast time.
- Expect: the cast bar over the professions window is a flat bar in the theme's bar texture in the cast color, green when each craft finishes, with no gold frame or end-of-cast glow; it shows again for each craft and goes away as the game's does; Vanguard's own cast bar works as before.
- If it fails, paste: a screenshot during a craft and `/vg errors`.

### 14.7.4 Zone text and the error line

- Do: ride into a new zone and a new subzone; then cast a spell at a target out of range; then change Text size under `/vg` → General and enter another subzone.
- Expect: the zone and subzone names in the middle of the screen and the red error line at the top are in Vanguard's font, with a soft shadow, and easy to read over the world; after the Text size change they are drawn at the new size.
- If it fails, paste: a screenshot of the zone name and of the error line, and `/vg errors`.

### 14.7.5 Defensives others cast on you

- Do: have another player cast a defensive spell on you (a paladin's Blessing of Protection or Blessing of Sacrifice, say).
- Expect: it shows in Vanguard's buff row only; the game's external defensives frame (an extra icon near the buffs) never shows.
- If it fails, paste: a screenshot and `/vg errors`.

### 14.7.6 Chat side buttons

- Do: look at the buttons beside the main chat window (stacked down from its tab bar's top: the chat menu, then Quick Join, the voice channel, deafen and mute buttons, and text to speech, each only when this client shows it); scroll the chat up a few lines; hover each button; click the chat menu. Drag a second window out of the dock and look at its minimize box.
- Expect: every one of those buttons sits on a small flat slate tile instead of the game's round art, the stack starting level with the tab bar's top, a tile's width apart, with no gap where a hidden button would be (no voice chat: text to speech follows Quick Join); the chat menu, minimize box and Quick Join show a quiet glyph that turns white on an accent tile under the mouse; the voice and text-to-speech buttons keep their own icon on the tile; scrolled up, a down-arrow glyph on a tile appears at the window's bottom-right, a thin accent-coloured edge round the tile while the game flashes it for a new line below (gone once you are back at the bottom), and a click on it returns to the newest line; the chat menu still opens and the floating window's minimize box still collapses it. [Needs in game: that the stack holds after a Quick Join toast and after the chat menu's Move buttons to the right, which mirrors it to the panel's right edge.]
- If it fails, paste: a screenshot of the chat column and `/vg errors`.

### 14.7.6a Chat typing box channel name

- Do: press Enter to type in chat, then switch channel with `/g` (or `/1` for a numbered channel), and set Chat text size to Small and Large in turn.
- Expect: the channel name before your text (`Guild:`, `1. General:`) is in the same face as the text you type, in the channel's colour; your text still starts clear of it. [Needs in-game check: the header's size against the typed text (both use the chat role's size, not the Chat text size), and that no overlap appears with a long channel name.]
- If it fails, paste: a screenshot of the box and `/vg errors`.

### 14.7.7 Chat bubbles

- Do: with chat bubbles on in the game's options (Options → Interface → Social → Chat Bubbles), say something in /say out in the world, then have a party or raid member or an NPC speak near you; then enter a dungeon and say something there. Afterwards tick Text-only bubbles (reload) under `/vg` → Chat, reload, and say something in the world again.
- Expect: in the world, each speech bubble is a flat, slightly see-through slate panel with no sheen line and no soft shadow (the same flat material as the chat window) instead of the game's rounded white bubble, its text in Vanguard's font, light on the dark panel, and the bubble's tail (the pointer toward the speaker) is gone with the rest of the game's art; with Text-only bubbles on, no panel at all: the text alone floats over the speaker; the bubble appears and goes as before; inside the dungeon the bubbles keep the game's own look (the engine does not let addons touch them there) and `/vg errors` stays empty.
- If it fails, paste: a screenshot of a bubble and `/vg errors`.

### 14.7.8 Combat text and floating damage numbers

- Do: turn on the game's scrolling combat text (Options → Combat → Show Combat Text, or `/console enableFloatingCombatText 1`), fight a mob and take a hit, watching the text over your character and the damage numbers over the mob. Then set Font under `/vg` → General to the game's font, reload and fight again.
- Expect: the text over your character (damage taken, heals, energy gains) is in Vanguard's font at the game's own sizes and colours, with a critical hit (the number that grows and shrinks) as sharp as the rest, and the damage numbers over the mob are in Vanguard's font too. After the reload with the game's font chosen, both are the game's own. [Needs in game: that the engine reads `DAMAGE_TEXT_FONT` after Vanguard's ADDON_LOADED, so the numbers over the mob change (if they stay the game's, the path must be set when the file loads instead), and that `enableFloatingCombatText` is the switch's CVar on Forever.]
- If it fails, paste: a screenshot of each kind of number and `/vg errors`.

### 14.7.9 Raid warning, screenshot and frame rate text

- Do: in a group, have a leader or assistant send a raid warning (`/rw Pull in 5`), or type it yourself as the leader; press Print Screen; press Ctrl+R to show the frame rate and press it again to hide it. On a Hardcore realm, wait for a death notice if one comes.
- Expect: the raid warning line at the top center is in Vanguard's font (bold), the same size and colour as before and still growing and fading as the game does it; the line that says a screenshot was taken in the middle of the screen is in Vanguard's font and still gold; the frame rate readout in the bottom-right corner (FPS and the number) is in Vanguard's font at the game's size. A Hardcore death notice is red in the title font. Changing the font or Text size in the options window changes all three at once.
- If it fails, paste: a screenshot and `/vg errors`.

### 14.8.1 Character pane side tabs

- Do: press C, then click each side tab in turn (Character, Reputation, Skills, Honor, Currency, Statistics).
- Expect: each tab is a flat dark tile with its icon still showing (none blank), the selected tab raised (lighter) and the others sunk, the raised one moving with every click, and a faint wash under the mouse. [Needs in game: the tab art is faded by T.Tab, including its icon mask; if an icon is missing, paste a screenshot.]
- If it fails, paste: a screenshot of the pane with the tabs, the tab that is wrong and `/vg errors`.

### 14.8.2 Tabs on the other windows

- Do: open the friends window (O) and click each tab; at a mailbox click Inbox and Send Mail; at a merchant click Merchant and Buyback; inspect another player and click each tab; open the spellbook (P) and click its tabs and its category tabs; open the guild window and click its side tabs; open the group finder and the Legacy window and click their tabs.
- Expect: every tab is a flat dark tile with its text, the selected tab is the only raised one and follows every click, the spellbook's category tabs (the row of icons at its top) are squares whose icons fill them right up to a thin border with no rounded corners, gaps or overhang, the unselected ones greyed, tabs that the game shows later (a new profession, talents after learning them) look the same, and every tab still switches its page.
- If it fails, paste: which window and tab, a screenshot and `/vg errors`.

### 14.8.3 Inside the character pane

- Do: on the Reputation tab look at the list and click a header; on Skills look at a skill and click it; on Currency click a header; on the Character tab scroll the stats; hover a gear slot's flyout arrow (the equipment flyout) and look at the Honor tab.
- Expect: the reputation, skills and currency lists have a thin one-pixel line above and below them (no game ornament); reputation and skill bars sit in a flat dark box with the game's colored fill unchanged, headers are flat buttons with a thin chevron instead of the gold plus/minus (pointing right while folded, down while open) and still open and close, the stat category titles sit in flat boxes, the flyout is a flat panel with item borders in quality colors and thin theme arrows for its page buttons, the honor tab's ring and badge show (only its decoration is dimmed), and each gear slot still shows its durability percent.
- Also expect: on the Character tab, each gear slot (shirt, tabard and ammo too) is a flat square around its icon with no bronze frame, its border in the item's quality color when it has one; the model stands on a flat panel under a plain strip with the level and race text, and the model still turns when you drag it. [VERIFY IN GAME]
- If it fails, paste: a screenshot of the tab that is wrong and `/vg errors`.

### 14.8.4 Scroll bars

- Do: on the Reputation tab drag the scroll bar's thumb, try to click where its arrows were and mouse over the thumb; then scroll the friends list and the quest or mail list if they have bars.
- Expect: no track and no arrows: one thin grey line (4 units wide) runs down the middle of the thumb, half bright at rest and full bright while the mouse is over the thumb or you drag it; where an arrow was there is nothing to click, and the list scrolls as before. [Windows whose scroll bars are not the game's newer ones keep their own. Needs in game: that the line sits in the middle of the thumb and that the faded arrows take no clicks.]
- If it fails, paste: a screenshot of the bar and `/vg errors`.

### 14.8.5 Switch

- Do: under `/vg` → Game windows untick "Tabs and the character pane", `/reload`, open the character pane and the friends window.
- Expect: the tabs, the pane's lists and the scroll bars are the game's own again; the windows keep their Vanguard panels.
- If it fails, paste: a screenshot and `/vg errors`.

### 14.8.6 The small square tabs on the Character tab

- Do: press C on a character that knows one title or none, and look at the small square tabs at the top of the stats half (stats, equipment manager, titles). Then do the same on a character with two or more titles and click the third tab.
- Expect: with one title or none, the third tab (Titles) is dimmed and grey and does nothing. The game itself disables it. The tabs are flat dark tiles with their icons, the selected one raised and the others' icons greyed, with no bronze plate behind them. With two or more titles it shows its icon and opens the title list. [Needs in game: that the unkeyed plate behind each icon is faded and the checked texture's glow with it.]
- If it fails, paste: a screenshot of the tabs, how many titles the character knows, and `/vg errors`.

### 14.8.7 Character pane backdrops, currency and the arrow

- Do: press C and click the arrow in the title row to hide the stats half, then click it again. Open Reputation and Skills. Open Currency on a new character that has no currencies, then on one that has some.
- Expect: no wooden or stone backdrop shows behind any tab, and each list sits on a flat dark inset panel. The arrow sits in the title row just left of the close button, level with the title and not over the close button, with a thin chevron like the close button's cross and the same grey tile under the mouse (no gold or blue page-arrow art), pointing left while the stats half shows and right while it is hidden, lighting up under the mouse; it still hides and shows the stats half. The empty currency list says "You have no currencies yet." in grey in its middle; the line is gone when the list has currencies.
- If it fails, paste: a screenshot with the stats half shown, one with it hidden, one of the Currency tab, and `/vg errors`.

### 14.8.8 Appearances

- Do: open the collections window (Shift+P) on the Appearances tab. Click a slot where you have nothing collected (a tabard on a new character, say), then a slot that has appearances, then open the Sets tab.
- Expect: no leather backdrop. The item grid, and the sets tab's list and preview, sit on flat dark inset panels with the models still showing. The empty slot says "No appearances to show for this slot." in grey; the line is gone on a slot that has appearances.
- If it fails, paste: a screenshot of the empty slot, one of the Sets tab, and `/vg errors`.

### 14.8.9 Side tabs on the professions, collections, guild bank and inspect windows

- Do: open the professions window and click its tabs, then the collections window (Shift+P) and click each of its tabs, then the guild bank and click its tabs (as a guild member with tabs), then inspect a player and click Character, PvP and Guild, then open the cooldown settings window and click its three tabs, then open the Appearances page and click Items and Sets.
- Expect: each side tab is a flat dark tile with its icon still showing, the selected one raised (lighter) and the others' icons greyed, a faint wash under the mouse, and it sits against the window's panel edge with no gap and no overlap; the guild bank's tabs keep their item icon (and the search's dark film while you search) and lose their bronze plate; Items and Sets are flat tabs with the one you are on raised. Every tab still switches its page. [Needs in game: the names the collections tabs have on Forever; whether the guild bank tabs line up with the panel's edge.]
- If it fails, paste: which window and tab, a screenshot and `/vg errors`.

### 14.8.10 The character pane's side panes and stat boxes

- Do: open the character pane (C) and click the Reputation, Skills, Currency and Honor tabs in turn; expand and fold a header on each list, tick "Show as experience bar" or "Inactive" on a reputation, and hover a row. Then show the stats half and look at the stat boxes (and the item level line).
- Expect: each pane's title is small text in the text colour, not gold, and its gold rule is gone; the list rows lose their wooden or stone plate and their labels read in the text colour (a row the game colours, such as a reputation standing, keeps its colour); each row's icon sits on a flat square slot; the check boxes are Vanguard's, the standing bar is a flat bar and the pane's buttons are flat; a row under the mouse shows the faint theme wash and the reputation you clicked the one selected look (the accent rail), with no rounded grey highlight; a faction you are at war with keeps a red band, square-edged; the stat boxes sit on flat inset panels with a flat title box and no wooden art, and the honor texts read in the text colour. Scrolling a long list or folding a header never leaves a row with the game's plate. [Needs in game: the names of the side-pane and stat-box parts on Forever.]
- If it fails, paste: which pane, a screenshot with a row or two on screen and `/vg errors`.

### 14.8.11 The paper doll's lists, buttons and slots, and the appearances page

- Do: open the character pane (C) on the Character tab. Click the Titles and Equipment Manager buttons under the model, hover and pick a title and a set, then click Equip, Save and New set. Look at each gear slot (the ammo slot too, as a hunter), and at your level line over the model (a hunter with a pet: the pet's page too). Click a gear slot with several items to open the flyout and its page arrows. Then open the collections window (Shift+P), go to Appearances, use the search box, the filter and class dropdowns (and the weapon dropdown on a weapon slot), turn the pages, and open the Sets tab, pick a set and its variant dropdown.
- Expect: the titles and sets lists sit on flat dark inset panels with no bronze edge, stripe or card plate; titles and set names read in the same light text as the rest of the window; hover washes a row and the picked title or set shows the one selected look (a thin accent rail and a faint fill) instead of the game's own highlight or card art, and it moves when you pick another or scroll the list; a set with items missing keeps its red name; Equip, Save and New set are flat buttons with the plus beside New set; the pet's experience bar is a flat box with its green fill; the level line is small light text; the gear slots show a flat square with the item's quality border and no bronze frame. The appearances search box and dropdowns are flat with their arrow and magnifier, the page arrows (there and on the flyout) are flat buttons with their arrow pictures, and the sets list has no row plate (the set's name keeps its gold, green or grey), its picked set shows the same accent rail and its progress line stays, nor the plate behind the set's icons. Everything still works as before. [Needs in game: the real names of all these parts on Forever; whether a recycled title, set or sets-list row ever shows a stale rail, plate or name colour after scrolling, picking another row or after you gain or lose an item; whether the sets list's rail follows a variant pick.]
- If it fails, paste: a screenshot of the character pane with each list open, one of the appearances page and Sets tab, and `/vg errors`.

### 14.8.12 Statistics and the group headers inside lists

- Do: press C and click the Statistics tab (the last side tab). Fold and open Character, Player vs. Player and Combat, then open and fold Wealth and Battlegrounds; hover a few lines. Then click the Reputation tab and fold and open a group with its own standing (a sub-header such as Steamwheedle Cartel's members, where the client has one).
- Expect: the Statistics list sits on the same flat inset panel as Reputation, with thin one-pixel lines above and below. Character, Player vs. Player and Combat are flat dark buttons with light text (no brown and gold bar) and a thin chevron on the right instead of the gold minus, pointing down while open and right while folded. Wealth, Consumables, Battlegrounds and the other smaller groups have a thin chevron on the left instead of the red plus and minus squares, turning with each click. A line under the mouse gets the faint square theme wash, not a rounded grey highlight. Folding and opening still work. [Needs in game: the statistics list's frame names on Forever (StatisticsFrame from Blizzard_Statistics), and that the chevron follows a fold done by clicking the group's name as well as its button.]
- If it fails, paste: a screenshot of the Statistics tab with one group open and `/vg errors`.

### 14.9.1 Battleground queue dialogs

- Do: queue for a battleground (alone, then in a group if you can) and wait for it to pop; on the role check pick a role and accept; if you can, get a war game or arena invite.
- Expect: the role check, the group's ready popup, the "enter battle" dialog and the invite are flat panels with a soft shadow and no gold dialog border; Accept, Decline, Enter Battle and Leave Queue are flat buttons that still work; the battleground's picture on the enter dialog, the invite's icon and ring and the role icons still show; the close (or hide) button is the theme's, and on the enter dialog, the ready popup and the invite it carries the minimize glyph (a dash) on a grey tile that turns lighter, not red, under the mouse; the enter dialog has no painted rule under the battleground's name, and its name, the status line and your role's name are in the light text colour, not gold; the role check's three role boxes are flat check boxes with the accent tick, the role icons still show. Clicking the hide button hides the dialog and you stay in the queue. Enter Battle takes you in with no "Interface action failed because of an AddOn". [Needs in game: none of these was seen in the game.]
- If it fails, paste: a screenshot of the dialog and `/vg errors`.

### 14.9.2 Scoreboard and match results

- Do: in a battleground press H (or open the scoreboard), click its tabs (All, Alliance, Horde), scroll the table, then finish the match and look at the results window; click Leave (on Retail, or Queue again).
- Expect: both windows are a flat panel with the theme's close button, the table on a darker inset with the rows, column headings and team colour unchanged, a flat scroll bar, flat tabs, and a flat Leave button that works (Retail: and a flat Queue again button); the title (Victory or Defeat) is in the theme's heading font in the light text colour at its big size. Retail only: the reward band under the table has no backdrop art but its burst of light still plays when rewards come in; the faction banner the game hangs over the top edge in a faction match is gone; the Rewards and Progress headings and the matchmaking line under the table (Matchmaking rating, in both windows) are light, not gold; each reward item is a square tile without its round shadow and spec ring that keeps its picture and quality ring, with a thin accent edge under the mouse. [Needs in game: the faction border the game lays on at the start of a match must stay faded.]
- If it fails, paste: a screenshot of each window and `/vg errors`.

### 14.9.3 Objectives and the countdown

- Do: enter a battleground with flags or bases (Warsong Gulch, Arathi Basin) before it starts; watch the countdown; look at the scores at the top of the screen and anything under the minimap.
- Expect: the countdown bar uses the theme's bar texture on a flat panel with its time in the theme font, and the big numbers are the game's; the scores at the top (and capture bars under the minimap) sit on one flat panel that disappears when they go; the panel never stays behind as an empty square. (The banner shown as you enter a battleground on Retail is step 33.298; WoW Forever never shows it.) [Needs in game: the panel's place and size around the widgets.]
- If it fails, paste: a screenshot of the top of the screen and `/vg errors`.

### 14.9.4 Honor tab and switch

- Do: press C, open the Honor tab and its rank details; then under `/vg` → Game windows untick "Battleground windows", `/reload`, queue again and open the scoreboard.
- Expect: the rank details have no divider line and a flat scroll bar if the text scrolls; with the switch off every window above is the game's own again and the scores at the top have no panel.
- If it fails, paste: a screenshot and `/vg errors`.

### 14.10 Moving game windows

- Do: open the character pane (C), drag it by its title bar to the middle of the screen and close it; open it again, then open the spellbook (P) beside it and close that. Open your bags (B) and drag the combined bag by its top edge; close and reopen them. Drag the game menu (Escape) by its header, the guild window, the group finder, the Legacy window and the auction house by their title bars. `/reload` and open the character pane and the bags again. Then start a fight, open the character pane, and leave combat. Then open the calendar and drag it by the empty strip along its top edge (not on the month arrows), and drag the friends window the same way; close and reopen both. Last, `/vg` → Game windows → Reset window positions, and open the character pane.
- Expect: each window follows the mouse and stays where it is dropped; it opens there again, after opening another window beside it and after the reload too; the close and minimize buttons, the calendar's month arrows and the bag's portrait button still work (the drag area stops short of them, and the top-edge drag only starts on an empty spot). In the fight the pane may open where the game puts it and jumps to your spot when combat ends, never moving while you fight. `/vg` itself can be dragged by its header and reopens there. After Reset window positions the options window is in the middle and the character pane opens where the game puts it. [Needs in game: the drag itself, by the title bar and by the top edge; which windows have mouse enabled on their own frame (a window that doesn't can only be dragged by its title bar); that no window jumps back while you hold it; whether the game refuses any of them.]
- If it fails, paste: the window's name, a screenshot after the drop and after reopening, and `/vg errors`.

### 14.10a A drag still held as a fight starts

- Do: open the collections window (Shift+P), start dragging it by its title bar and keep the mouse button down while a mob attacks you (or you attack a training dummy). Let go during the fight, then leave combat and open the window again. Repeat with the calendar, dragged by the empty strip along its top edge.
- Expect: as the fight starts the window stops following the mouse and stays where it was; nothing sticks to the mouse after you let go; it opens at that spot after the fight. No "Interface action failed because of an AddOn" message, and `/vg errors` is empty. [Needs in-game check: the harness models StartMoving and StopMovingOrSizing as protected on a window that holds secure buttons, from Forever's API docs.]
- If it fails, paste: the window's name, where it ended up, and `/vg errors`.

### 14.10b Reset moved windows, and five more windows to drag

- Do: open the character pane and the mailbox, open a letter, and drag the pane and the letter away. `/vg` → Game windows → **Reset window positions** with both still open. Drag them away again, start a fight, click Reset, and leave combat. Then open the clock (the strip's time, or the minimap clock), chat channels (`/chatconfig` → Channels, or the social window's Chat Channels), Options → Game settings (Escape → Options), chat settings (right-click a chat tab → Settings) and guild control (guild window → Guild Control, if you can), and drag each.
- Expect: Reset puts the open character pane where the game opens it and the letter back beside the mailbox at once, with no `/reload`. In the fight the chat says "Moved windows go back once the fight ends." and nothing moves; after the fight both go back, with no `/vg errors`. The clock and chat channels drag by their title bar; game settings, chat settings and guild control drag by an empty spot along their top edge, and every button, tab and box in all five still takes its click. After a Reset, open and close the collections window and the spellbook in a fight: no "blocked" message. [Needs in game: the letter's spot after Reset, that no button in the five new windows lost its click, and that Reset's call to the game's window layout leaves no blocked action later.]
- If it fails, paste: which window, a screenshot after Reset, and `/vg errors`.

### 14.11 Breath and fatigue bars

- Do: swim under water until the breath bar shows and stay down a few seconds; surface. Then swim out to sea until the fatigue bar shows, and swim back.
- Expect: each bar at the top center is a flat bar in the theme's bar texture on a slate panel that hugs it, with no gold frame and no dark band behind its label; it runs down as the game's does and goes when you surface (or turn back). The second time it shows, it looks the same.
- If it fails, paste: a screenshot while the bar shows and `/vg errors`.

### 14.12 Window titles

- Do: open the character pane (C), the game menu (Escape), the world map (M), the group finder, the calendar, the game's Options and a small dialog (the report-cheating one, or a guild dialog).
- Expect: every window's and dialog's title is the same size and light text colour (not gold), still where the game centres it; the game menu's title sits inside its panel.
- If it fails, paste: a screenshot of the window whose title differs and `/vg errors`.

### 14.13 Window insets

- Do: open the merchant, the class trainer, the macro window and the addon list (Escape → AddOns).
- Expect: the list or content area of each is a darker flat panel with the thin edge, set into the window's panel; no bronze frame or dark tile of the game's around it.
- If it fails, paste: a screenshot of the window and `/vg errors`.

### 14.14.1 Trade window

- Do: start a trade with another player (or a friend's alt). Put an item in a slot on each side, type a gold amount in your offer, and look at the Trade button when the other player has something in a slot.
- Expect: the item columns and the two money lines sit on darker flat panels; each item slot is a square with a thin border in the item's quality colour and no gold or bronze slot plate or name plate (an enchant slot keeps its icon); your gold, silver and copper boxes are flat dark boxes that keep their coin pictures; the other player's money has no gold-edged plate; the two names over the columns are light text, not gold; the Trade button keeps its warning icon when the game shows it. Trade and Cancel still work. [Needs in game: all of it.]
- If it fails, paste: a screenshot of the window and `/vg errors`.

### 14.14.2 Mail window

- Do: open a mailbox with some mail in it (some read, some with items, one cash on delivery if you have one). Look at the inbox, hover a row, then click the Send Mail tab, type a name and a subject, write a line in the letter, drag an item onto an attachment slot, and click Send money and C.O.D. in turn.
- Expect: the inbox has no parchment and the rows have no brown plates; each row's item is a square with a thin border in the item's quality colour (read mail's border greyed); the sender and subject are in the theme font with the game's colours; the Previous and Next arrows are flat tiles with the theme's arrow and a light caption. On the Send Mail tab the letter sits on a darker flat panel and your text is light, not dark brown; To and Subject are flat dark boxes with light labels; the amount boxes are flat with their coins; the two choices are round radios that fill with the accent when picked; the money well at the bottom left is a flat panel; the two bronze bars are thin lines; the attachment slots are squares that show the item's picture. Cancel and Send are themed buttons. [Needs in game: all of it, most of all that the letter text is readable.]
- Also: look at the inbox's **Open All** button, the Send Mail page's **Send** and **Cancel**, a quest giver's **Accept**, and the game settings' **Close** at the bottom right; hover each, and with an empty inbox look at Open All greyed. Expect: every one of those labels is the theme's light text colour, not the game's gold, the same under the mouse; a button the game greys out has a grey label, and its light label comes back when the game enables it again. A popup that destroys something still shows its confirm label in red. [Needs in game: the label's face and size match the game's own.]
- If it fails, paste: a screenshot of each tab and `/vg errors`.

### 14.14.3 Quest and gossip windows

- Do: switch off the quest dialog (`/vg` → Quests → the quest dialog switch). Talk to a quest giver with a quest to accept, then one with a quest to turn in that needs an item and some money, and to someone who has only gossip lines (an innkeeper). Look at each page.
- Expect: no brown parchment behind the text on any page; the text sits on the window's darker flat panel and stays readable (light text, light headings); on the turn-in page each required item is a square with a thin quality-coloured border and no gold name plate, the required money is in the theme font; Accept, Decline, Complete Quest, Continue, Cancel and Goodbye are themed buttons; the gossip window's list sits on the flat panel and its Goodbye button is a themed button. With the dialog switched on, the game's own windows are not used.
- If it fails, paste: a screenshot of the page and `/vg errors`.

### 14.14.4 Popups, ready check, loot close button and breath caption

- Do: open a popup with a text box (rename a guild rank or the delete-an-item confirmation that asks you to type), one with a dropdown or money boxes if you can find one (inviting to a guild bank tab, a group-finder role check), and look at the warning icon on a popup that has one (leave a group while queued). In a group, start a ready check (or have a friend do it). Open a loot window on a corpse and look at its top corner. Swim under water and look at the breath bar's caption.
- Expect: a popup is a flat slate panel with no dark game tile or ornate border behind it; its warning icon and a progress bar's fill still show; the text box and money boxes are flat dark boxes; buttons are the theme's. The ready check is a flat panel with a light title and prompt, themed Ready and Not Ready buttons, the caller's portrait still showing and no game border. The loot window's close button is the same square as other windows' (red under the mouse). The breath bar's caption is small, light, outlined text on the bar. [Needs in game: whether a popup keeps any game border or corner art; if it does, paste a screenshot.]
- If it fails, paste: a screenshot of the popup or ready check and `/vg errors`.

### 14.14.4a A popup's height

- Do: open a few popups of different sizes (delete an item from your bags, leave a group, abandon a quest, one with a text box such as renaming a guild rank).
- Expect: the space under a popup's buttons is about the same as the space above its text; there is no empty band of panel under the buttons. Popups that the game gives a fixed height are unchanged.
- If it fails, paste: a screenshot of the popup and `/vg frame StaticPopup1`.

### 14.14.4b Danger popups

- Do: delete a grey item from your bags (drag it out and confirm), then delete a green or better one (the popup that asks you to type DELETE): look at the confirm button before typing, after typing DELETE, and with the mouse on and off it. Then abandon a quest, and open an ordinary popup (leave a group, or `/camp`) right after.
- Expect: on each delete and abandon popup the confirm button's label (Yes, Okay, Accept) is red, the danger colour of Vanguard's own Abandon button, and stays red under the mouse and after you type DELETE (before typing it is the game's grey disabled label); the leave-group or camp popup that follows on the same spot has the game's gold label again, gold under the mouse too. [Needs in game: that the game's hover and enable changes run before the hooks that paint the red back, so it never flashes gold; if it flashes, say so.]
- If it fails, paste: a screenshot of the popup and `/vg errors`.

### 14.14.5 Roll windows, dressing room, books and the game menu header

- Do: roll on an item in a group (or loot with a friend), and look at the roll window. Open the dressing room (Ctrl-click an item), open the outfit dropdown and the details toggle. Read a book or a letter and turn a page; read a timed book if you know one. Press Escape and look at the top of the game menu.
- Expect: the roll window has Need, Greed, Pass (and Transmog when offered) on the same small tiles as the window controls elsewhere, with their dice and coin icons; its countdown is a flat bar on a dark track that runs down; the item icon is a square with a thin border and no game ring, the item name keeps its colour. The dressing room's model sits on a flat darker panel; Close, Reset and Link are themed buttons, the outfit dropdown keeps its arrow, and the side panels that open beside it are flat. The book's page area is a flat darker panel with the page arrows as flat tiles and the page count small; a timed book's bar is flat. The game menu has no gold plate behind its title; its title is still readable and inside the panel.
- If it fails, paste: a screenshot of the window and `/vg errors`.

### 14.14.6 Time manager

- Do: click the clock on the minimap (or the info strip's clock) to open the time manager. Tick and untick Alarm enabled, 24-hour mode and Local time; open the hour, minute and AM/PM dropdowns; click in the alarm message box and type; tick the stopwatch switch to open the stopwatch.
- Expect: the three check boxes are flat squares with an accent tick; the dropdowns are flat buttons that keep their arrows; the message box is a flat dark box; the captions (Alarm time, Alarm message, Show stopwatch) and the window's title are light, not gold; the stopwatch switch keeps its clock icon on a small tile; the globe at the window's top left still shows; the stopwatch's title is light text. With the info strip's time on (the default, which puts the minimap clock away), a click on the strip's time opens and closes the clock window; set an alarm a minute ahead, and a click on the time while it rings turns it off. Untick 24-hour mode: within a second the strip's time reads as the game's clock does (for example "9:04 PM"); tick Local time on and off and it follows. Hover the strip's time: its tooltip lists Realm time and Local time, and "Click: the game's clock and alarm".
- If it fails, paste: a screenshot and `/vg errors`.

### 14.14.7 Spellbook and talents

- Do: press P to open the spellbook; turn a page; type in the search box; open the settings button (top right) and the category tabs. Open the Talents tab, move the mouse over the search box, the options and loadout dropdowns, Apply, reset and undo; spend a point if you can, then apply it; watch the tree for a few seconds. Open the Specialization tab and a hero talent choice.
- Expect: the spellbook has no parchment, top bar or bookmark: the pages are a flat dark panel; the page arrows are flat tiles with the theme's arrows and the page count is small grey text; the search box is a flat dark box with its magnifier; the settings button is a flat button with its picture. Spell names and headings are readable (if they are dark on the dark pages, paste a screenshot). The talent tree has no painted backdrop, bronze frame or gold dividers but still shows the clouds and, when you apply, the burst; its buttons and dropdowns are flat with their arrows; the points count has no bronze plate. Specialization cards and hero talents look as the game draws them.
- If it fails, paste: a screenshot of the spellbook and of the talents, and `/vg errors`.

### 14.14.8 Professions and the linked recipe

- Do: open a profession (K, or the profession button); use the filter and the search box; click a recipe, then another; scroll the list; look at the skill bar, the quantity box, the Create and Create All buttons, the link button and the gear slots; tick Track recipe; open a recipe with reagents and an optional or finishing slot. Link a recipe in chat to yourself and click it to open the inspect window.
- Expect: the recipe list and the recipe form are flat dark panels with no bronze frame or parchment; the filter is a flat button with its arrow, the search box a flat dark box with its magnifier; the recipe you click shows the selected look (a rail and fill, not the gold bar) and the one you leave loses it, and hovering a row washes it; the skill bar is a thin bar in a dark box with the game's fill; the quantity box and buttons are flat; the link button keeps its picture; the gear slots and each reagent slot are squares with a thin border in the item's quality colour; Track recipe has a flat check box with a small label; the gold notes (what it makes, the first-craft bonus, "not learned") read in the light text colour. The inspect window shows the same form. Category headers stay as the game draws them.
- Also: pick a recipe you have the reagents for, then one you don't. Expect: Create and Create All read in the same light text colour as Vanguard's buttons (not the game's gold) while they can be clicked, also under the mouse, and grey while greyed out. [Needs in game: the label's face and size match the game's own.]
- If it fails, paste: a screenshot of the window with a recipe selected, and `/vg errors`.

### 14.14.9 Inspect window and flight map

- Do: inspect another player (right-click their portrait, Inspect) while in range; look at the model, the gear slots, the View in Dressing Room button and the lines over the model; click the Guild and PvP tabs. Then talk to a flight master and open the flight map.
- Expect: the model sits on a flat dark panel with no bronze corners or painted backdrop; the gear slots are squares with a thin border in the item's quality colour and no bronze slot frames; the View button is flat; the level line is light text and the title and guild lines (when shown) small grey text. The flight map has no bronze frame, portrait or dark underlay: a thin edge round the map, a themed title and a close button at the top right that works. [Needs in game: the close button's place on the flight map, and that the map stays fully visible.]
- If it fails, paste: a screenshot of the inspect window and of the flight map, and `/vg errors`.

### 14.14.10 Guild bank

- Do: open the guild bank at its vault; look at the slots, the money line at the foot, the tab name over the grid; type in the item search box; open the Log, Money Log and Tab Info tabs (the last one as an officer if you can); if a tab can be bought, look at the purchase line.
- Expect: no red marble, slot-grid art or gold-edged plate: the columns are flat dark panels with square item slots and a thin border in each item's quality colour; the money lines and the withdrawal limit are in the theme font and the plate behind them is flat; Deposit and Withdraw are flat buttons; the search box is a flat dark box with its magnifier and dims tabs that do not match; the log and the tab info text sit on flat dark panels; the tab name is light heading text and the limit and cost labels small grey text. The guild emblem beside the portrait looks as the game draws it.
- If it fails, paste: a screenshot of the bank on the first tab and on the Log tab, and `/vg errors`.

### 14.14.11 Collections journals

- Do: open the collections window (Shift+P) and visit each tab the window shows (mounts, pets, toys, heirlooms, appearances); type in each search box, open each filter dropdown, turn the pages of the toy box, heirlooms and appearances; select a mount or pet and look at the Mount or Summon button.
- Expect: no bronze frames round the lists and displays and no leather backdrop behind the toy and heirloom icons: they sit on flat dark panels; the "collected" count plates and bars are flat (the bar's fill keeps its green); search boxes and dropdowns are flat with their magnifier and arrows; Mount and Summon are flat buttons; the page arrows are flat tiles with the theme's arrows and the page count is small grey text. The mount and pet list rows look as the game draws them. [Needs in game: which of these tabs Forever shows.]
- If it fails, paste: a screenshot of each tab that looks wrong, and `/vg errors`.

### 14.14.12 Achievements

- Do: open the achievements window (Y). [Needs in game: Forever may open the Legacy window instead; if so, this step only checks that nothing broke, and the window below never shows.] If it opens: click through the categories, the Guild and Statistics tabs, open an achievement card and tick Track, use the search box (a preview list drops down), press Enter for the full results, and compare with a player if you can.
- Expect: no bronze header plate, wooden frame or parchment, and the title and points ("Achievement Points 1,234" and the small shield) on one line inside the window's top edge, level with the close button, not above the window: the category list, the achievements, the statistics, the summary and the comparison each sit on a flat dark panel with no gold border; an achievement card has no parchment or border (its icon, shield and the +/- mark stay) and its description is light even when completed (if completed descriptions or criteria text are black, paste a screenshot); the category you pick shows the selected look; Track is a flat check box; Back, the filter and the search box are flat; the search preview is a small dark panel; the summary's two headings are small grey capitals over flat bars filled in a dim accent (a darker brass by default, not bright green), each bar's name and count in light text centred on the bar, not riding its top edge; the full results are a framed panel with a themed title and a close button.
- If it fails, paste: a screenshot of the tab that looks wrong, and `/vg errors`.

### 14.14.13 Auction house, the game's own pages

- Do: open the auction house with Vanguard's Auction Helper page on, and again after turning it off (Auction helper, "Lists and Posting tabs on the auction house") and reloading. On the game's Buy tab, search for something (type in the box, click Search, open the filter dropdown, click the favourites star), pick a category and a sub-category, click a result and click Back; on Sell, drop an item in and look at the form (quantity, price, duration, the buyout check box); on Auctions, click the Auctions and Bids sub tabs and pick a line; start a purchase so the confirm dialog shows.
- Expect: no bronze frames or dark tiles: the money line at the foot, the categories, the result lists, the sell form and the item headers sit on flat dark panels; the search box, Search, filter, favourites, column header, Post, Buy, Bid, Buyout, Back, Cancel and Max buttons are flat (the sort arrow, the star and the red clear cross keep their pictures); the price and bid boxes are dark edit boxes with their gold, silver and copper coins; the duration is a flat dropdown; the buyout check box is Vanguard's; the Auctions and Bids tabs are flat tabs, the one you are on raised; a category or result line you pick shows the accent rail and light fill (the same look as every other list) and a hover gives a light wash; no gold category names (they are light, and stay light after the mouse leaves); "Create Auction" is a small grey capital; the money figures are in the theme font; the confirm dialog is a flat panel with a shadow and three flat buttons. With the Helper page on, its Lists and Posting tabs look and work as before. Check the Sell and Auctions tabs in particular (Cliff's 2026-10-18 screenshots showed them in the game's art): no parchment, no gold labels, no red Max button. The Filter label has room under it, the money figures at the foot have room on every side, and the bottom tab labels (Buy, Sell, Auctions, Lists, Posting) are light, not gold, on every tab.
- If it fails, paste: a screenshot of the page that looks wrong, which tab it was on, and `/vg errors` (a part that fails is now named there as "auction house" and its path).

## 15. Talent planner

### 15.1 Bar and plan mode

- Do: open the talents window (N). Look along its foot, left side. Tick **Plan**, then left-click an unbought talent twice and right-click it once; hover it.
- Expect: a bar with Plan, Spend planned (greyed with no points to spend) and a summary line ("7 planned, 7 bought, 0 to buy": what is bought counts as planned). In plan mode the clicks buy nothing: the talent shows a badge "1" in your accent at its top right after the clicks, the summary says "8 planned", and the tooltip shows the talent with "Planned: 1 of 5 (0 bought)" and the click hint. [Needs in game: that the planner finds the window's talent buttons; if no badge shows, paste `/vg talents` and a screenshot.]
- If it fails, paste: a screenshot of the window's foot and of the talent, `/vg talents` and `/vg errors`.

### 15.2 Order, ring and unreachable ranks

- Do: in plan mode, plan a talent in a lower row of a tree without planning the row above it (fewer points planned in that tree than its row needs), and plan one in the top row.
- Expect: the top-row talent wears an accent ring (the next pick); the lower talent's badge is red and the summary says "1 unreachable". Plan the rows above it until the points reach: the badge turns to the accent and the count goes.
- If it fails, paste: a screenshot and `/vg talents`.

### 15.3 Spend, level-up and sharing

- Do: with a point to spend and a plan, click **Spend planned** (or `/vg talents spend`); then `/vg talents export`, `/vg talents clear`, `/vg talents import` and paste the string. Gain a level with a plan set.
- Expect: the next pick is bought and applied (the game's Apply Changes is not needed), chat says what was spent, and the window repaints; the export box shows a VG1:talents string, clear asks first (No, and a Clear button with a red label; the question names the planned points and says it can't be undone) and Clear empties the plan, import brings it back with its point count in chat. At the level-up (a second later, out of combat) chat says how many points wait and the next pick; with "Spend planned points at a level-up" ticked under `/vg` → Talents it buys them instead.
- If it fails, paste: chat and `/vg errors`.

### 15.4 Switch

- Do: under `/vg` → Modules switch Talent planner off, `/reload`, open the talents window.
- Expect: no bar, no badges; the window is the game's (with Vanguard's panel). `/vg talents` says the planner is off.
- If it fails, paste: a screenshot and `/vg errors`.

### 15.5 A long summary stays clear of Apply Changes

- Do: tick **Plan** and plan many talents, including one in a lower row whose row above is not planned, so the summary names the next pick and an unreachable rank. Look along the window's foot, then hover the summary.
- Expect: the summary ends before the game's Apply Changes button (at most two lines, the rest cut short) and never runs over it or the buttons beside it; hovering it shows a "Talent plan" tooltip with the whole summary.
- If it fails, paste: a screenshot of the window's foot and `/vg talents`.

### 14.9.5 Post from the Posting tab

- Do: on Posting, click a stack of cloth (a commodity) in a bag (the window stays on Posting), set Stack to 5 and Quantity to 10, and click Post twice, the second time as soon as Post lights again; then drop a piece of gear on the sell slot, type a bid under its price and click Post.
- Expect: the guide under Post lights 1 Item, then 2 Price ("Checking what it sells for..."), then 3 Post ("Click Post to list stack 1 of 2."). Each click says "Post: sending stack 1 of 2 (5 at ... each, ...)" in chat and puts one stack up (the game's "Auction created" line in chat); the guide says "Stack 1 sent: waiting for the auction house..." until the game is ready, then "Click Post to list stack 2 of 2." with Post lit; after the second the card empties, the count keeps "posted 2 of 2" and the guide says "Finished: ...". The gear goes up with its bid and price (both in whole silver if the game takes no copper). If the game asks to confirm a price, Post reads Confirm and the next click lists it. Post never stays lit without posting: when it is off the guide says why. `/vg errors` stays empty.
- If it fails, paste: a screenshot of the Posting tab, every chat line starting "Post:" (none at all after a click means the click never reached Post), and `/vg errors`.

### 14.9.5a A price changed after the game asks to confirm

- Do: on Posting, drop an item the game asks you to confirm (a price far from what it usually sells for), click Post so it reads Confirm, then type a different price in Price (or click a listing on Up now, or pick another auction length) before clicking again.
- Expect: as soon as you change the price or length, Confirm reads Post again and the guide says "Click Post to list stack 1 of 1."; the next click says "Post: sending stack 1 of 1 (... at <the new price> each, ...)" and the item goes up at the new price (the game may ask to confirm again). It never lists at the price you had before the change. [Needs in-game check: that the game takes a second Post after a confirm it was never sent.]
- If it fails, paste: every chat line starting "Post:", the auction's price on the game's Auctions tab, and `/vg errors`.

### 15.6 Legacy probe

- Do: type `/vg probe legacy` before opening the Legacy window, open it (the Legacy button on the menu bar), click each of its three tabs, and type `/vg probe legacy` again. Paste the second probe's whole output.
- Expect: the first probe says LegacySystemFrame is not loaded; the second lists TreePage, ChallengesPage and RewardTrackPage with their keys, a "perk panel" line with ids and a node count (or "not found on TreePage"), and the globals with Legacy in the name. [Needs in game: everything the probe prints.]
- If it fails, paste: the probe's output and `/vg errors`.

### 15.6a Chat filter (off until switched on)

- Do: `/vg filter on`, then wait for (or say in a test channel) a Trade line that sells gold with a web address, one that sells a boost, a guild recruiting line, and the same line twice in a minute. Type `/vg filter add test word` and say a line holding it. Open the Filtered tab, click the web address in the gold line, then click a sender's name. Type `/vg filter hide`, then `/vg filter tab`, then `/vg errors`. Walk into a dungeon and read Trade.
- Expect: a Filtered chat tab appears, and the caught lines are in it, each starting with why ("Gold selling", "Boosting", "Recruiting", "Your word", "Repeat"), none in the main chat; the tab's name counts them, "Filtered (4)". The web address is an accent link that opens the copy box, as it does in the main chat. Clicking a sender's name says their lines show in chat again, and their next line stays in the main chat. With hide, caught lines show nowhere. Normal Trade lines, your own lines, whispers and guild chat are never caught. `/vg errors` is empty; in the dungeon nothing errors and chat passes through. The tab looks like the other chat tabs on both rounded and square corners, and is still there, with its count starting over, after `/reload`. [Needs in game: that the client lets an addon open a chat window (`FCF_OpenNewWindow`) and name it, that a click on the sender's link reaches Vanguard, that the game hands the chat filter the line with the web-address link already in it, and that the tab text keeps the count.]
- If it fails, paste: `/vg errors`, one line it caught or missed, and what the Filtered tab shows.

### 15.6b Chat history (off until switched on)

- Do: `/vg history on`, say a few lines in /say and have a group or guild line arrive, let someone whisper you (or whisper an alt), then type `/reload`. Type `/vg history`, then `/vg history whispers`, whisper again, `/reload`. Then `/vg history clear`, click No, `/vg history clear` again, click Clear, and `/reload`. Last, with it on, log out and in; open `/vg` → Chat and set Lines kept to 100.
- Expect: after the reload each window shows a grey dash rule reading `—— Chat from your last session (N lines, until ...) ——`, its earlier lines in the colours they had (say white, guild green, party blue), then a grey `—— End of the earlier chat ——` rule (the dashes join into a line in the addon's font; the game's font shows them as dashes); your whisper is not among them the first time, and is the second time; a tab you had set up for another channel gets its own lines back, not the main window's. `/vg history` says it is on and how many lines are saved in how many windows. Clear asks first (No, and a Clear button with a red label; the question names the saved lines and windows and says it can't be undone), and No keeps everything. After Clear and a reload nothing comes back and chat says `Saved chat history cleared.` `/vg errors` is empty. In a dungeon or raid boss fight, chat the game hides is not kept. [Needs in game: that a hook on each ChatFrame's AddMessage sees the finished line and its colour, that whispers carry `:WHISPER:` in their player link (the other way the addon tells), that `date` and `time` work as in the client, and that AddMessage keeps the colours.]
- If it fails, paste: `/vg errors`, `/vg history`, a screenshot of the restored chat and which window it was in.

### 15.6c Chat windows

- Do: open `/vg` → Chat. Drag the Width and Height sliders under Chat windows for the General tab, then `/reload`. With General selected, tick Lock chat windows, click another docked tab (Combat Log) and try to drag it out, untick it. Pull a tab out into its own window, tick Movers for floating windows, `/reload`, then `/vg unlock` and drag its handle.
- Expect: the window resizes live and keeps its size after the reload; locked windows do not drag, the docked tab that was hidden when you ticked it too; the floating window has a `Chat: <name>` handle and stays where you put it, also after a layout change. `/vg errors` is empty. [Needs in game: that FCF_SetLocked and FCF_SavePositionAndDimensions exist and keep the size, that GetChatWindowInfo returns locked and docked as 8th and 9th values, and that a docked tab is not offered as a handle.]
- If it fails, paste: `/vg errors` and what the window did.

### 15.6d Chat while the game hides it (instanced fights)

- Do: with Chat extras links on (the default) and the Chat filter on, join a group in an encounter, a Mythic+ key or a rated battleground and let party or raid chat run during the fight. Type `/vg errors` after it.
- Expect: every group chat line appears in its window for the whole fight, and no error popup appears. Lines the game hides from addons show as the game gives them (no link on a web address in them, not shortened, not in the Filtered tab). `/vg errors` has no `chat filter` or `chat filter links` line. [Needs in game: whether comparing a hidden chat line raised before this change; the early return makes the question moot, but the fight is the proof.]
- If it fails, paste: `/vg errors` and which chat event went quiet.

### 15.6e Chat tabs

- Do: `/vg` → Chat → Chat tabs. Click New chat tab; then right-click the main chat tab, choose Create New Window, name it `Loot`, and reopen the page. With Loot picked, tick Show Loot and untick Show Say; loot something and say something. Click Rename this tab, type `Drops`. Pick General, try Close this tab. Pick Drops and click Close this tab, then close it from its own right-click menu, Close Chat Window.
- Expect: New chat tab says in chat to right-click the main chat tab and choose Create New Window; the new tab is in the Tab choice; it shows loot and not say; the rename shows on the tab; closing General does nothing and says so in chat; Close this tab on Drops makes no change and says to right-click its tab and choose Close Chat Window, which closes it. `/vg errors` is empty. [Needs in game: FCF_SetWindowName, ChatFrame_AddMessageGroup / RemoveMessageGroup / ContainsMessageGroup behave as used, and the group names (SAY, YELL, GUILD, PARTY, RAID, WHISPER, LOOT, SYSTEM) match.]
- If it fails, paste: `/vg errors` and what the tab did.

### 15.6f Chat search

- Do: say a few lines with the same word in /say and have a link or two appear in chat. Click Find in the chat's tab bar (left of Copy), type the word in the field at the top of the box, press Enter; type another word in the same field and click Find; search for a word said only in another docked tab (Loot or Trade) while General is the tab shown. Then `/vg` → Chat → Find in chat and search for a word that was only in the chat before your last `/reload` (with Chat history on). On the same page untick Find button in the chat's tab bar, look at the tab bar, tick it again; under Chat extras do the same with Copy button in the chat's tab bar. Then drag the find box aside and click Copy; drag the copy box and click Find.
- Expect: the find box opens titled Find in chat with the word field at its top and a Find button at the field's right end; after Enter the title says `Chat: N lines with "word"` and the matching lines list under the field as plain text (links show as their words) with every match in your accent colour; the second word searches again in the same box, a line from a docked tab you are not looking at is found too, and Close or Escape shuts it. An empty search says `Type something to find.` in chat and leaves the last lines. Each button goes from the tab bar as its switch is unticked and comes back when ticked, with no reload. `/vg errors` is empty. [Needs in game: that the Find button sits clear of Copy in the tab row, that GetNumMessages/GetMessageInfo return every line the window holds, that the edit box under the field draws the accent colour codes as colour (Ctrl+C from it carries the codes), and that hiding Copy leaves Find and the tab dock where they are (they anchor to it) rather than a gap worth closing.] Only one box shows at a time: each click closes the other and opens in its spot, with one title and one Close. [Needs in game: that a dragged box hands its spot over.]
- If it fails, paste: `/vg errors` and a screenshot of the tab row.

### 15.6g Chat tab look and frame

- Do: look at the chat window's frame; then with two chat tabs, click between them; have a friend whisper or say something into the tab you are not looking at, then `/vg accent` another colour. Press Enter, type `/g ` then `/s `, then Escape. Open the chat menu (the top side button), make a New window and dock it; set the game's whispers to open in a new tab and have someone whisper you. Click the Combat Log tab, then drag it out of the dock and back in; then `/reload`.
- Expect: one rounded panel round the text, the scroll bar and the tab bar on its top band, with a one-pixel rule under the bar: the tabs are 20 tall, rounded and centred in the bar, their names centred, drawn over the panel at full strength with the mouse away (no fade, not dimmed under it, none sitting above the bar), and the Find (magnifier) and Copy (two sheets) tiles sit at the bar's right end, 20 x 20 like the side buttons' tiles and 48 units wide together, not over any tab, each naming itself under the mouse and turning white on a lit tile. The new window's tab joins the row at the same height and look, so does the whisper's tab (its window has the same panel, font and edit box), and after the reload every tab is still in the row. The Combat Log shows the same panel, bar and rule as General with its tab in the same row, and its filter buttons sit in a darker band under the rule, two units in from the panel's edges, with no box of its own; pulled out of the dock, the band sits under the log's own bar, and back in the dock it lines up again. The shown tab is raised with a thin lighter line along its top edge; the other is just its name on the bar (no box or border of its own) with a soft hover; a tab with new lines flashes in the accent colour (at the game's own pace), and the flash follows the accent. The typing box sits a small gap under the panel, as tall as the tab bar and as wide as the panel, faint until Enter brings it to full in a blink, with a thin rail down its left edge that turns guild green on `/g ` and say white on `/s `, the "Guild:" header in the same colour, and Escape drops it back to faint at once. [Needs in game: that the game does not move the typing box back to its own spot (ChatFrameUtil re-anchoring on a window resize), that its focus art does not show a second border round the panel's, that the glow tint holds while the game animates it, that the docked tabs sit centred in the bar with their names centred and spare tabs go to the game's overflow menu rather than under Find and Copy, that a window dragged out of the dock gets its tab on its own bar, that the whisper window is ChatFrame11 or later and listed in CHAT_FRAMES when FCF_OpenTemporaryWindow returns, that the panel's arcs meet the rule and the border cleanly at every UI scale, that the Combat Log's dock update (which the panel follows) runs as the log loads and when it docks or undocks, that its filter arrow button (28 tall on the 24 band) sits well in the band, and that the band's right end over the scroll column clears the scroll bar.]
- If it fails, paste: `/vg errors` and a screenshot of the tab row.

### 15.6h Chat extras: short channel names and the wheel

- Do: with a fresh profile (or Reset this page on Chat), have lines arrive in Trade, General and guild chat, and click a short channel tag. Untick Short channel names under Chat extras and let another line arrive. With forty or more lines in the window, roll the wheel up one tick, then with Ctrl held, then down the same way.
- Expect: `[2. Trade - City]` shows as `[2]`, `[1. General - Elwynn Forest]` as `[1]` and `[Guild]` as `[G]`, each in the channel's own colour with the rest of the line untouched; clicking the short tag still opens the channel. Unticked, the next line shows the game's full channel name. One plain tick moves four lines (count them against a fixed line), Ctrl goes to the oldest line, and each the other way down (to the newest). `/vg errors` is empty. [Needs in game: that the window's TransformMessages rewrites the line the AddMessage hook just saw, on the Forever client too; that the game's wheel handler moves three lines a tick (ScrollUtil's), so a plain tick is four lines and not more.]
- If it fails, paste: `/vg errors` and one line as it shows, or how many lines a tick moved.

### 15.6i Chat extras: Copy on another tab, and bare and guild links

- Do: with a second docked tab (Trade, say) that has lines, click it and press the Copy tile, then Ctrl+C and paste into the chat box. Have a guild message of the day that holds an address ("discord.gg/abc") and `/reload`. Say "join discord.gg/abc, and see [an item link]" with a real item link, and "lvl 1.5 e.g. test".
- Expect: the copy box is titled "Copy Trade (Ctrl+C)", holds that tab's lines (not General's), and opens scrolled to the newest line with all of it selected, so the paste holds every line. The guild message of the day shows "discord.gg/abc" as an accent link; in the said line "discord.gg/abc" is a link with the comma after it plain, the item link still shows its tooltip on click, and "1.5" and "e.g." stay plain. Clicking either address opens it in the copy box. `/vg errors` is empty. [Needs in game: that SetCursorPosition then HighlightText keeps the whole text selected and the box scrolled to the end on the Forever client; that the game adds the message of the day through the window's AddMessage with GUILD_MOTD_TEMPLATE's text.]
- If it fails, paste: `/vg errors` and a screenshot of the copy box or the line.

### 15.6j Chat page order and the Chat filter card

- Do: open `/vg` → Chat and scroll the page. Switch the Chat filter on and stand in a capital city until some Trade spam is caught; open the Filtered tab and click one sender's name; open the Chat page again and press **Filter them again**. Set Caught lines to Are hidden and look at the card.
- Expect: the cards run Chat, Chat tabs, Chat extras (Copy, Find in chat and the Find switch together), Chat watch, Chat filter, Chat history, Chat windows, then Group board, each looking as before. With no phrases or words, Chat watch and Chat filter say so. The filter card reads "Caught this session: N (Gold selling …, Repeat …)"; after the click it lists "Let through: Name", and Filter them again says "Every sender is filtered again." in chat and that sender's next spam goes to the tab. Hidden: the card says the Filtered tab is where lines can be seen and let through. A guild post such as "pays gold for herbs, discord.gg/xyz" is not caught. The Filtered tab (made fresh: close it first if you have one) holds only caught lines, never live Trade or Say. `/vg errors` is empty. [Needs in game: that FCF_OpenNewWindow's second argument leaves the new tab with no message groups or channels on Forever, now that Vanguard no longer removes them itself.]
- If it fails, paste: `/vg errors` and a screenshot of the Chat filter card.

### 15.6k Officer and Emotes on a chat tab

- Do: on a tab other than General, tick Show Officer and Show Emotes under Chat → Chat tabs (have an officer line and a `/wave` arrive). Then, with no reload, enter a dungeon and pull a few packs while chat lines arrive.
- Expect: officer lines and emotes show on that tab; untick them and they stop. No Lua error from the game's chat code in the dungeon, and `/vg errors` is empty. [Needs in game: that adding the OFFICER and EMOTE message groups from Vanguard's rows taints nothing the game reads in an instance, as the eight existing rows don't.]
- If it fails, paste: `/vg errors` and any Lua error text.

### 15.6l Chat watch: all the words, marked, and held in a fight

- Do: under Chat → Chat watch, add the phrase "lfm brd". Wait for (or have a friend say in a watched channel) "LFM tank for BRD", then a long line that ends with BRD and LFM. Then start a fight with a mob and, during it, have the line said again; finish the fight.
- Expect: both lines ring and toast (the words in any order). On the toast the line is plain text with LFM and BRD in the accent colour; the long one starts at "…" a few words before the first of them. During the fight no sound and no toast (the chat line still shows); when it ends, one sound and one toast for the newest line. Adding a phrase with a | in it says it can't. [Needs in game: that the word-start match (Lua's %f frontier) behaves the same in the client.]
- If it fails, paste: a screenshot of the toast and `/vg errors`.

## 16. Realm and ruleset

### 16.0 Data from the beta

- Do: after launch, log in and read the chat line "Still saved from the beta: ..."; then open /vg > Town and gear, go to the bottom "Data from the beta" card and press "Clear data from before launch...", answer No, then press it again and answer Yes. `/vg launch` lists what is left.
- Expect: the line appears once per account (not on later logins) and only when prices, sales or characters stamped before 4 November 2026 15:00 PST are saved. The button is greyed before launch. No clears first; Yes removes only the beta-era prices, sales and characters (what you saw after launch stays) and the Deals list no longer compares against beta prices. [Needs in game: that the beta and live game share the saved file at all, and which of them wrote the old entries.]
- If it fails, paste: `/vg launch` and `/vg errors`.

### 16.1 Realm, ruleset and names

- Do: type `/vg realm` on two characters, in two rulesets if you have them (one Hardcore, if you can), and again after switching the Classic or Enhanced (the game's Modern) experience preset if the game lets you (a chat line says when that moves the data key). [Needs in game: that the preset call answers, and whether switching it changes any other line.] On one of them, have a friend on another realm or ruleset say a Chat watch phrase in a channel.
- Expect: five lines: `Realm: <name> (as in names: <name without spaces>)`, `Ruleset: ...` (a season or `hardcore` where the game names one, else `none named by the client`), `Rules: preset Classic or Enhanced (the game's Modern) · self-found ... · game mode N` (what the game's `C_GameRules` says; the preset does not join the data key until you have pasted this on the beta and launch builds), `Side: ... Data key: ...`, and `Your name in chat: ...`. The toast shows your friend's name with their realm, and a click whispers them. Characters and auction prices from before still show on tooltips.
- If it fails, paste: all five lines from both characters, and how your friend's name appeared in chat.

## 17. Situations

### 17.1 The editing banner and settings an override can't hold

- Do: type `/vg situation record raid`, then `/vg` and `/vg unlock`. Look above the options window and at the top center of the screen. On the Nameplates page point at "Cast bar", then at "Threat colors while you have aggro". Click **Stop and save** on either banner. Then record again, `/vg unlock`, and pull a mob (or `/vg lock`).
- Expect: while recording, a strip with an accent border sits along the top edge of the options window and another at the top center of the screen (while the frames are unlocked), each reading "Editing as: Raid · changes apply only in Raid" with a **Stop and save** button. "Cast bar" is dimmed and its tooltip says "Not recorded for Raid: this setting changes your base profile."; "Threat colors while you have aggro" is not dimmed and has no tooltip. Stop and save ends the recording: chat says what was kept ("Raid: ... saved."), both strips go, and your own layout is back. Entering combat (or locking) removes the screen strip. The Situations page lists what an override can hold, under "What an override holds". [Needs in game: that the strips sit clear of the window's header and the handles, and that the tooltip shows.]
- If it fails, paste: a screenshot of the window and of the screen top, and `/vg errors`.

## 18. Other addons, quest guidance and the group board

### 18.1 Other addons

- Do: install one bag addon you use (or a whole-UI suite, which asks about the action bars, or an auction addon, which asks about the Auction helper) beside Vanguard and log in. Open `/vg` → Modules. Click **Keep both**, `/reload`, and open Modules again. Then type `/dump C_AddOns.GetAddOnInfo("<the addon>")` and note the folder name it prints.
- Expect: one chat line at login, `<addon> also does bags. Choose which one does under /vg > Modules (nothing changes until you do).`; an **Other addons** card at the top of the Modules page with **Turn off Bags** and **Keep both**; after Keep both, no card and no chat line. The folder name matches the one Vanguard looks for (`Modules/Coexist.lua`, `CX.OVERLAPS`); a different name is a finding.
- Also, for an all-in-one suite that is on Forever: run `/dump C_AddOns.GetNumAddOns()` and list its folders (`/dump C_AddOns.GetAddOnInfo(i)` for each) and paste the ones that share its prefix. Vanguard looks for the folder names in Coexist's table (retail names, unconfirmed on Forever); a different name is a finding.
- If it fails, paste: the folder name, a screenshot of the Modules page and `/vg errors`.

### 18.1a Other addons you pair with Vanguard

- Do: install one Forever add-on people pair with Vanguard (a nameplate addon or a window mover is enough; a window skinner if you have one) and log in. Open `/vg` → Modules, click **Turn off …** on its row, take the reload, then open Modules again and click **Turn … back on**.
- Expect: the card's button names what it turns off (**Turn off Nameplates** for a nameplate addon; **Turn off Vanguard's window moving** for a window mover, **Turn off Vanguard's window looks** for a skinner); the reload comes up; after it the card still shows the addon with **Turn … back on**, and that button puts it back (with another reload). With a window skinner, after the reload only one skin shows on the character window, popups and menus, and the windows still drag and show durability. With a window mover, only that addon moves windows (no snap-back). `/dump C_AddOns.IsAddOnLoaded("<folder>")` prints true for the folder name Vanguard looks for; false is a finding. [Needs in game.]
- If it fails, paste: the addon's folder name, a screenshot of the Modules page before and after the reload, and `/vg errors`.

### 18.2 Group board

- Do: in a capital city, type `/vg lfg` and leave it open for a few minutes while people post in Trade and LookingForGroup. Hover a row, then click one. Do not press Enter unless you want to send it. Then click the filter button twice and switch **Only dungeons for my level** off and on. Finally post `LFM SFK need heals` yourself in a channel.
- Expect: the board has a title with its count, a close button at the top right, and Escape closes it; rows appear as people post, newest first, each with a faint wash under the mouse and LFM or LFG, a dungeon and its range (or "Any dungeon"), the roles named, the sender's name without its realm or ruleset part and the age; the tooltip shows the whole line and the full name. The click opens the chat box with `/w <full name> Hi! ...` filled in and sends nothing. Your own post does not appear. The whisper reaches the player when you send it (a two-part name that fails is a finding). Inside a dungeon nothing new appears and `/vg errors` stays empty.
- If it fails, paste: a screenshot of the board and the chat box, the line that was misread, and `/vg errors`.
- Do also: on a healer whose role was never picked, open `/vg` → Chat → Group board and read **Your role, for the whisper** (it should read **Automatic**); then on the board click the filter button until it reads **Needs my role**, and click an LFM row with the healer role assigned in a group and with none. Every post should be listed, the LFM posts asking for heals (or naming no role) first, newest first, and the rest below them in grey; the whisper should say `(Healer)` with the healer role and `(DPS)` with none, and `/vg errors` stay empty. [Needs in-game check: all of it.]
- Do also: on a German client, then a Russian one, post in a numbered channel "Suche Tank und Heiler für SFK" (German) or "Ищем хила и ДД в SFK" (Russian), then open the board and the Chat filter card. The post should be an LFM row for Shadowfang Keep with its roles; on a client in a language with no filter lists the card shows no Gold selling, Boosting or Guild recruiting switch and says why. Then rename the Filtered tab in the game's chat settings, send a spam line, and check no second Filtered tab is made. [Needs in-game check: all of it, and that the word lists match how players write.]

### 18.3 Quest guidance

- Do: talk to a quest giver with a quest you don't have, then type `/vg questdata`. Type `/vg questdata <id>` for one quest you know is new in WoW Forever and one you know is from 2004. Open the world map on a zone with quests you haven't taken; hover a "!" pin and click it. Shift-click a quest in Vanguard's tracker. Under `/vg` → Quests → Finding your way set Shift-click points to "A map waypoint" and Shift-click again.
- Expect: the first chat line says `New-quest flag: none on this client (...)` or names one; the lines for the two quests differ in some field (that field is the flag to use; a New mark on the new quest means Vanguard found it). Pins sit on quest givers, or Vanguard draws none because the game's own map shows its quest offers there (either is fine; two "!" on one spot is a finding). The click puts a waypoint there and the game's arrow points at it. Shift-click says `Arrow: <quest>.` and the game's arrow follows the quest; with the waypoint setting the arrow points at its next waypoint or objective area. When the game gives a next step, the tracker shows it in the accent above the objectives.
- Also expect (the Quests page): `/vg` → Quests shows its cards in this order: Quest windows, Quest tracker, Finding your way (the arrow, Shift-click points, the step line, quest-start pins, the New mark and quest spots on the minimap, under one note), Quest history, Automation; Shift-click points offers "The game's quest marker" and "A map waypoint".
- Also expect (pin tooltips): hover a quest-start pin: under its name, `Level 24` in the quest's difficulty colour, and `Repeatable` for a quest that repeats. [Needs in game: that `C_QuestLog.GetQuestDifficultyLevel` and `IsRepeatableQuest` answer for a quest you haven't taken.]
- Also expect (pin size): open the world map windowed, then maximized, then scroll-zoom into a zone: the quest-start `!` pins stay the same small size and stay on their spots at every zoom, and a pin's tooltip and click still work. [Needs in game: that the canvas's scale is what `GetCanvasScale` reports and that the pin's offset keeps its spot (if a pin drifts when zoomed, the offset scaling is wrong).]
- If it fails, paste: the whole `/vg questdata` output for both quests, a screenshot of the map and the tracker, and `/vg errors`.

### 18.4 /way and the floating waypoint pin

- Do: type `/way 45 61`, then open the world map and supertrack a quest (click its pin or its entry in the quest panel), then `/way clear`. In a group, let the game track a party member (the group finder's "track" on their frame, where offered); on a corpse run, look at the pin while you are a ghost. Then untick **Vanguard look on the waypoint pin** under `/vg` → Map, `/reload`, and `/way 45 61` again.
- Expect: the floating marker in the world is Vanguard's teardrop pin in your accent colour, the distance under it (`12 yds`) in the theme's outlined font, and it still fades as you look away from it and when you reach the spot; a supertracked quest shows the same pin. A party member's portrait and the ghost's tombstone are the game's own, untinted. With the switch off, the game's own pin art and gold text come back. [Needs in game: the pin's size against the game's, its look after `/way` and on a supertracked quest, and that the game's `SuperTrackedFrame` is present on Forever.]
- If it fails, paste: a screenshot of the pin, which step broke, and `/vg errors`.

### 18.4a Ctrl-click waypoint, Clear button and recent waypoints

- Do: open the world map, hold Ctrl and click a spot; then click another spot, then press **Clear waypoint** on the map's bottom edge. Open `/vg` → Map → Waypoints and Recent waypoints; press a "Go to ..." button. Type `/way recent` and `/way recent 2`. Untick "Arrow to a Ctrl-clicked waypoint" and Ctrl-click again.
- Expect: with the switch on, the floating pin and its distance appear at once after each Ctrl-click; the Clear waypoint button shows only while a waypoint exists and removes it and the pin; the Map page lists up to eight spots, newest first, and each button puts that spot back with the pin; `/way recent` prints the same list; with the switch off the click only drops the map pin and the arrow stays off. [Needs in game: that the event is `USER_WAYPOINT_UPDATED`, that `C_Map.GetUserWaypoint` returns the position on Forever, and the Clear button's place on the map.]
- Also expect (titles): type `/way 42 65 Inn`, then open `/vg` → Map → Waypoints: the first button reads `Go to Inn · <zone> 42.0, 65.0` and `/way recent` prints `1. Inn · <zone> 42.0, 65.0`; Ctrl-click the same spot on the map and the title stays. The card says `Shift-click the pin on the map to share it.`: Shift-click the map pin with chat open and the game puts a link in chat.
- If it fails, paste: which step broke and `/vg errors`.

### 18.4b With OpenMap installed

- Do: install OpenMap from CurseForge, `/reload`, and open the world map. Zoom out to the continent and back in. Ctrl-click a spot. Open `/vg` → Map. Then turn OpenMap off in the AddOns list, `/reload`, and open the map again.
- Expect: with OpenMap on, the map's frame still has Vanguard's look; the line along the bottom shows only "You x, y" (no Cursor part); Vanguard's gold "!" quest-start pins don't show; Ctrl-click still drops a waypoint and the Clear waypoint button still works; the Map page ends with an OpenMap card that credits its author ("OpenMap is by jiforever …") and says OpenMap is drawing the map. With OpenMap off, the Cursor part and the pins come back, and the card keeps only the credit line. [Needs in game: that OpenMap's folder name is `OpenMap`, that Vanguard's frame skin and Clear waypoint button sit well beside OpenMap's own controls, whether OpenMap's login warning about other map addons names Vanguard, what OpenMap does on a Ctrl-click, and that `/dump C_AddOns.GetAddOnMetadata("OpenMap", "Author")` names the author the card credits.]
- If it fails, paste: a screenshot of the map, which step broke, and `/vg errors`.

### 18.5 Levelling guide probe (LG-0)

- Do: with at least one quest in your log, stand in a town and type `/vg guide probe`. Type it again in combat, and once inside a dungeon if you can. Turn in one quest, then type it again.
- Expect: a line per read: `present, <number or flag>`, `present, hidden` for a value the client hides, `present, not called (no quest)` with an empty log, or `missing`; a table reads `table of N` and a map position `position plain`. After the turn-in the `QUEST_TURNED_IN` line says `first arguments number, number` (or names the type it is); `QUEST_ACCEPTED` the same after you accept one. Nothing else on screen changes.
- If it fails, paste: the whole `/vg guide probe` output from each place, which lines say `hidden` or `missing`, and `/vg errors`.

### 18.2a Group board scrolls

- Do: leave the group board open in a busy city until its title counts more than ten posts. Turn the mouse wheel over the list and drag the thumb at its right edge.
- Expect: the list scrolls so every post is reachable, with a thumb at the right; the last line under the rows is empty while posts show; hovering a row still shows its line and a click still opens a whisper; no error.
- If it fails, paste: a screenshot and `/vg errors`.

## 19. Roll tracker

### 19.1 /roll results

- Do: in a group (or alone), type `/roll`, then `/roll 1-6`. Ask a group member to `/roll` too. Wait 35 seconds. Type `/vg rolls`, then `/vg rolls clear`.
- Expect: a small panel appears at the left of the screen headed "Rolls 1-100" with each roll, highest first and the top one in your accent color; `/roll 1-6` starts a new round headed "Rolls 1-6" with its figures; 30 seconds after the last roll the panel goes. `/vg rolls` lists the session's rolls, newest first; clear says "Rolls forgotten." Move the panel with `/vg unlock`. [Needs in game: that the game's roll line (RANDOM_ROLL_RESULT) reaches the addon as a plain, readable system message in your language, also inside an instance.]
- If it fails, paste: the roll line as it shows in chat, and `/vg errors`.

### 19.2 Loot rolls (only where the client keeps a loot history for the drop)

- Do: type `/run print(C_LootHistory ~= nil, C_LootHistory and C_LootHistory.GetAllEncounterInfos ~= nil, C_LootHistory and C_LootHistory.GetSortedDropsForEncounter ~= nil)` and paste what it prints. If it prints `true true true`, roll on an item in a group (Need, Greed or Pass) in a dungeon (check a player from another realm shows as Name-Realm and one from yours as Name) and also from a world drop, and watch the panel.
- Expect: nothing happens on a client without it (no error). With it, under the roll lines the panel shows the item, "rolling" until it has a winner or everyone passed, and each member's choice and roll, the winner in your accent color. [Needs in game: that the history holds a drop for a vanilla dungeon and for a world group roll (the Forever docs list C_LootHistory's encounter calls only; if a world roll leaves it empty, the loot half of the panel stays empty by design), what "winner" and "allPassed" look like while the roll runs, and the order of the drops.]
- If it fails, paste: the `/run` line's output and `/vg errors`.

## 20. Craft queue

### 20.1 Queue, next and stock (off until switched on: /vg > Town and gear > Craft queue)

- Do: switch the craft queue on. Open a profession, pick a recipe, type `/vg craft add 3`, then `/vg craft`, `/vg craft next`, `/vg craft stock`. Make one craft.
- Expect: chat says "Queued: 3 x <recipe>"; `/vg craft` lists the queue and what reagents you are short of; `next` opens that recipe with 3 typed in the panel's Crafts box and tells you to press Create (nothing is crafted for you); `stock` raises Keep stocked and makes the Restock list (nothing is bought); the queue count drops by one after the craft. With the switch off, `/vg craft` says the queue is off. [Needs in game: that C_TradeSkillUI.OpenRecipe exists, that your own UNIT_SPELLCAST_SUCCEEDED spell ID is the recipe ID so a craft comes off the queue, and that the queue survives /reload.]
- If it fails, paste: `/vg errors` and what `/run print(C_TradeSkillUI.OpenRecipe ~= nil)` prints.

### 20.2 Cooldowns and ranking

- Do: with the queue on, open a profession that has a cooldown (a transmute, say), then `/vg craft cd`. Visit the auction house, open a profession again and type `/vg craft top`.
- Expect: `cd` lists the cooldown with its time left, for each character that noted one; `top` lists up to five recipes that pay best, per craft and per hour at the pace set under Craft queue. [Needs in game: whether C_TradeSkillUI.GetAllRecipeIDs and GetRecipeCooldown exist on Forever (the docs list neither). If not, `cd` only knows the recipe you selected, queued or already noted, with the time from C_Spell.GetSpellCooldown on the recipe's spell; select a transmute (or any recipe with a cooldown) in its profession window, then `/vg craft cd`. Also: that a recipe's spell cooldown is what the profession window shows, and that reading a few hundred recipes causes no stutter.]
- If it fails, paste: `/vg errors` what `/run print(C_TradeSkillUI.GetAllRecipeIDs ~= nil, C_TradeSkillUI.GetRecipeCooldown ~= nil)` prints, and `/run print(C_Spell.GetSpellCooldown(<a recipe's spell ID>))`.

### 20.3 The queue panel (off until switched on: /vg > Town and gear > Craft queue)

- Do: switch the craft queue on, open a profession and pick a recipe. Press Add to queue twice, pick another recipe and press it once. Press Next, then Remove on the first row, then Clear. Queue five or more recipes to see the list scroll. Close the profession window.
- Expect: a small panel sits under the crafting cost panel (or beside the window when that is off) with a row per queued recipe ("2 x <recipe>") and a note of the reagents you are short of; Next and Clear are greyed while nothing is queued; Remove and Clear change the list at once; the wheel and the thumb scroll a long list; the panel goes with the window; nothing is crafted for you.
- If it fails, paste: `/vg errors`.

## 21. Presets (batch 2)

### 21.1 Apply a built-in preset

- Do: type `/vg preset`, then `/vg preset Healer` and click Apply. Open `/vg` → Profiles and find the Presets rows.
- Expect: the first command lists Healer, Damage and Tank; the second asks `Apply preset Healer? Your profile is backed up first.`; after Apply chat says `Profile <name> as it was before this import is saved as profile <name> backup.` and a reload is offered. Frames you had moved stay where they were. No error popup.
- If it fails, paste: the chat lines and `/vg errors`.

### 21.2 In combat

- Do: pull a mob, then type `/vg preset Tank` and answer Apply.
- Expect: chat says `Presets can't be applied in combat: try again after the fight.` and nothing changes, after the fight too.
- If it fails, paste: the chat lines and `/vg errors`.

### 21.3 Another addon

- Do: `/run Vanguard.RegisterPreset("Mine", "VG1:parts:x", "test") Vanguard.OpenOptions("profiles", "Apply Healer")`, then click Apply Mine.
- Expect: the options window opens on Profiles at the preset rows, which now list Mine; applying it says `Import failed: ...` (the string is not real) and nothing changes.
- If it fails, paste: what you saw and `/vg errors`.

## 22. Spell ranks

### 22.1 Bar notice and swap

- Do: in `/vg` open Town and gear and switch on "Notice older ranks on bars". On a character with a ranked spell, put an old rank of it on a bar (drag it from the spellbook, or keep one on a bar after learning the next rank), and another on Vanguard's bar 2 (and on bar 6 if it is on). Type `/reload`, then `/vg ranks`, then `/vg ranks swap`. Try `/vg ranks swap` in combat.
- Expect: after the reload (or after learning a rank), chat says "N button(s) on your bars hold an older spell rank." once. `/vg ranks` lists "Bar B button N: Spell Rank 2 -> Rank 4" for each, with B the Vanguard bar the button is on (the one on bar 2 says Bar 2, the one on bar 6 is listed too), and changes nothing. `/vg ranks swap` puts the newest rank on each, says "Put the newest rank on N button(s).", and leaves your cursor empty. In combat it says "Bars can't change in combat." [Needs in game: that C_Spell.PickupSpell with PlaceAction swaps a spell on a bar out of combat, that GetActionInfo gives the spell ID of the rank on the button, and that SPELLS_CHANGED fires when a rank is learned.]
- If it fails, paste: the `/vg ranks` output and `/vg errors`.

### 22.2 Trainer memory

- Do: switch on "Remember what trainers teach". Open your class trainer, close it, then type `/vg trainers`, `/vg trainers next`. Level up, if you can, and read chat.
- Expect: `/vg trainers` says how many services are remembered; `/vg trainers next` lists "Level N: Spell Rank R (Trainer, Zone, Subzone)" for the next five levels, lowest first (or says nothing is remembered). A level-up prints the same list under "Trainers you've visited teach, from this level:". `/vg trainers clear` says "Forgot every trainer." [Needs in game: that GetTrainerServiceLevelReq exists on Forever, where the rank text ("Rank 3") sits among GetTrainerServiceInfo's returns, and that TRAINER_SHOW and TRAINER_UPDATE fire.]
- If it fails, paste: `/run print(GetTrainerServiceLevelReq, GetNumTrainerServices())` with the trainer open, and `/vg errors`.

## 23. Mail tools

### 23.1 Search and Take (off until switched on: /vg > Town and gear > Mail tools)

- Do: switch the mail tools on, open a mailbox with a few mails. Type part of a sender or subject in the panel's search box, click the filter button through its four values, click Take on a mail with money and on one with an item. Type `/vg mail <words>`.
- Expect: a panel right of the mail window, headed `Find mail` (no X: it follows the mail window), lists the matching mails (sender: subject, with money and item count); the filter button reads All, Money, Items, Sales; Take takes the money and the first item, one per click; a pay-on-delivery mail's row says `pay <amount> on delivery` and has no Take button; the panel goes when the window closes; chat lists the same matches. With the switch off, `/vg mail` says so. [Needs in game: that TakeInboxMoney and TakeInboxItem(mail, 1) work from a click, that GetInboxInvoiceInfo marks sales, and the panel's place beside the window.]
- If it fails, paste: `/vg errors` and a screenshot of the mailbox.

### 23.2 Send-to-alt presets

- Do: click **+ Add** on the panel, type `Smith <an alt> iron` and click Add (or `/vg mail preset add Smith <an alt> iron`). Point at the Smith button. Open the Send Mail tab, click the Smith button (or `/vg mail send Smith`). Click Smith a second time. Make a preset with no words (`/vg mail preset add All <an alt>`), keep your Hearthstone in your bags and click All. Then right-click the Smith button and confirm.
- Expect: the box closes and a Smith button appears with + Add after it; its tooltip says `Sends items named iron to <alt>.` and `Right-click to remove.` The alt's name is in the To box and bag items whose name holds "iron" are attached (12 at most) and chat's count matches the attachments; the second click attaches nothing more and says 0; All passes over the Hearthstone and other soulbound items (the Hearthstone is not cast); nothing is sent until you press Send. In combat or with the tab closed, chat says to open the tab. The right-click asks `Remove the preset Smith?`, and confirming removes the button. [Needs in game: that C_Container.UseContainerItem attaches to the open Send Mail tab, and that the panel (anchored to the Mail window) shows on the Send Mail tab too.]
- If it fails, paste: `/vg errors` and what chat said.

### 23.3 Take all and Return all

- Do: with the mail tools on, open a mailbox holding a few mails with money and items (one from another player, one auction sale, ideally one pay-on-delivery). Click Take all; later, with other mail, click Return all and answer the question.
- Expect: with more than eight mails matching, a small `+N more` sits right of Return all, inside the panel and not cut off; the money and items of every matching mail (those past the rows too) come in about three a second, with a chat line `Take all: N of N done.`; pay-on-delivery mail is left; Return all asks `Return N mail(s) to their senders?` and sends back only mail from players (the sale stays); closing the mailbox mid-run stops it with a count. [Needs in game: that ReturnInboxItem takes the inbox index; 23.3b checks the takes.]
- If it fails, paste: the chat lines and `/vg errors`.

### 23.3a Pay-on-delivery mail stays untaken

- Do: with the mail tools on, open a mailbox holding a pay-on-delivery mail (cash on delivery) and a free one, and look at their rows; click Take all.
- Expect: the pay-on-delivery row reads `pay <amount> on delivery` and has no Take button; Take all leaves it; the free mail comes in. [Needs in game: that GetInboxHeaderInfo's sixth return is the amount due, and that a mail whose place shifts mid-run is skipped rather than taken.]
- If it fails, paste: a screenshot of the rows and `/vg errors`.

### 23.3b Take all empties mails with several items

- Do: with the mail tools on, open a mailbox holding a mail with money and three or more items (send one to an alt) and another with two items. Click Take all and watch the inbox.
- Expect: every coin and every item of both mails comes in (the last mail first), the emptied mails leave the inbox (a letter with text may stay, empty), and chat says `Take all: N of N done.` with both numbers equal; nothing is left in either mail. [Needs in-game check: that HasInboxItem names the slots still holding an item after a take, and that C_Mail.IsCommandPending is true until the server has answered.]
- If it fails, paste: the chat line, what is left in each mail, and `/vg errors`.

### 23.3c More than eight mails, and the days left

- Do: with more than eight mails in the inbox (or more than the game shows at once), open the mailbox with Mail tools on; scroll the mouse wheel over the panel's rows; type a word in the search box.
- Expect: the heading reads "1-8 of N" beside "Find mail" (with "more on the server" when the game holds some back); the wheel over the rows moves through the rest a row at a time and stops at the ends (over the buttons and search box it does nothing); each row ends with its days or hours left, in the warning colour in the last 3 days, when a mail that would be deleted (not returned) says "deleted in 2d" (or however many days); typing goes back to the top, and so does closing and opening the mailbox.
- [Needs in game: that InboxItemCanDelete is true for mail deleted at expiry (an auction house sale, a system mail) and false for a letter with items that goes back; that the count beside the title doesn't run into it; that the days label leaves the subject readable.]
- If it fails, paste: a screenshot of the panel and `/vg errors`.

### 23.4 Alt overview

- Do: log in on two characters of the same realm and side, type `/played` on one, then on either type `/vg alts` and `/vg alts <the other's name>`. On the first, open the bank, right-click a stack from a bank tab into your bags and press Escape at once; log on the second and point at that item.
- Expect: one line per character with its level, money, rested XP percent when it has some, and time played once `/played` was typed there; an `All together:` money line; the second command lists the other character's bags and bank, biggest stacks first, at most fifteen; the item taken from the bank counts in the first character's bags only, not in its bank too. Open `/vg`, Game windows, scroll to the foot: "Your characters" shows the same lines. [Needs in game: that TIME_PLAYED_MSG fires after /played and GetXPExhaustion answers.]
- If it fails, paste: the chat lines and `/vg errors`.

## 24. Dungeon card

### 24.1 The dungeon card on the Instance prep checklist

- Do: in `/vg` open Town and gear and switch on "Dungeon card". With a quest for a dungeon in your log, walk into that dungeon (a character that carries nothing short, if you can). Then leave and type `/vg prep`.
- Expect: at the door the checklist shows even though nothing is short, with a heading in small grey capitals, "DUNGEON NAME · LEVELS A-B · 5-PLAYER NORMAL", "Last run: N days ago" (once you have been there before; "today" within a day), "YOUR QUESTS HERE" (small grey capitals too) and your quests for this dungeon as "[level] Title" (done ones with "· done"), and "Keys: ..." when you carry a key. Outside, `/vg prep` shows "DUNGEON QUESTS IN YOUR LOG" (your dungeon and raid quests) and any keys. With the switch off none of these lines show. [Needs in game: that GetInstanceInfo gives the name, size and difficulty, that C_Map.GetMapLevels answers for a dungeon map, that C_QuestLog.GetQuestsOnMap lists your quests inside a dungeon, that C_QuestLog.GetQuestTagInfo tags dungeon quests with Enum.QuestTag Dungeon, Raid or Group, and that keys are item class 13.]
- If it fails, paste: what the card shows, `/run print(C_Map.GetMapLevels(C_Map.GetBestMapForUnit("player")))` and `/vg errors`.

### 24.1a A finished dungeon quest reads "done"

- Do: with the dungeon card on, finish every objective of a quest for a dungeon (do not hand it in yet), then type `/vg prep` inside or near that dungeon.
- Expect: its line reads "[level] Title · done", the same quest the game's quest log shows as ready to turn in; an unfinished quest has no "· done". [Needs in game: that C_QuestLog.IsComplete or C_QuestLog.ReadyForTurnIn answers true for a finished dungeon quest on Forever.]
- If it fails, paste: what the card shows, `/run print(C_QuestLog.IsComplete(<questID>), C_QuestLog.ReadyForTurnIn(<questID>))` (the quest ID from a quest database) and `/vg errors`.

## 25. Theme experiments (#239)

### 25.1 SLUG text and frame buffers

- Do: look at a nameplate and a floating combat number, then type `/vg slug` and look again at 1080p; type `/vg slug` to switch it back. Then type `/vg framebuffer`, open and close the options window and the bags several times, and compare with `/vg framebuffer` off. Note your frame rate.
- Expect: with SLUG on, world text scales smoothly and stays readable (or the flag does nothing, which is fine); panel text never changes. With frame buffers on, inner borders and panels no longer ghost through a window mid-fade, and nothing else changes; the frame rate does not drop while a window is idle. `/vg errors` stays empty either way. [Needs in game: that the Forever 16001 client takes the SLUG flag in SetFont and has Frame:SetIsFrameBuffer; the radial progress and SVG texture calls of #239 are not wired up until their signatures are confirmed on the client: run `/run print(CreateFrame("StatusBar").SetRadialProgressBar, UIParent:CreateTexture().SetSVG, UIParent.CreateVectorGraphics)` and paste what it prints.]
- If it fails, paste: screenshots with the setting on and off, the print above, and `/vg errors`.
## 26. Theme variants (#237)

### 26.1 High contrast, Vellum and ink, Classic look and the four dark looks

- Do: open `/vg` → General → Look and set **Theme variant** to High contrast; open the options window, bags, the quest log, a unit frame and a tooltip; click into an input box. Then set it to Vellum and ink, then Classic look, then Midnight, Obsidian, Moss and Ash and ember, and look again each time. Then back to Slate and brass.
- Expect: High contrast shows opaque near-black windows, white text, no light line under window tops, brighter green, orange and red states, blue/yellow/vermilion reactions, and a 2-pixel accent edge on inputs and accent-bordered frames. Vellum and ink shows warm dark windows with cream text and your accent unchanged. Classic look shows dark leather windows with a bronze border, gold-cream text and the brass rule and corner brackets without `/vg ornaments`. Midnight is navy-black with ice-blue text, Obsidian neutral charcoal with a grey border, Moss dark green with sage text, Ash and ember smoky grey with a rust border. On every look, the dark text on a selected (accent-filled) choice segment is crisp with no shadow behind it, and every segment is wide enough for its label. Everything repaints without a reload; text stays readable on every window; `/vg errors` stays empty. [Needs in game: that windows the game draws (not Vanguard's) look right; a saved panel colour is overridden while a variant is on.]
- Also: picking High contrast (or going back from it, or Reset theme) shows the reload notice, and `/vg variant contrast` offers a reload, because Safer colours turns on or off with it; after the reload the debuff type colours on aura icons and the raid tile wash match the variant. Vellum, Classic and the rest show no notice.
- If it fails, paste: a screenshot of the window that looks wrong with the variant name, and `/vg errors`.

### 26.1a Round minimap

- Do: open `/vg` → Map → Minimap and waypoints and set **Minimap shape (reload)** to Round, then `/reload`. Look at the minimap: the zone name, the coordinates, the tracking, mail, difficulty, group finder and addon buttons, zoom with the wheel, click the zone name, drag it with `/vg unlock`. Then set Square and Follow the theme with Theme variant on Classic look, `/reload` each time.
- Expect: Round shows the map as a disc with an outline on its edge, the zone name on a strip above the disc, the whole width of the map (a long name like Redridge Mountains shows whole), the bottom band cut to the disc, no corner diamonds, and the game's buttons wholly inside the outline at the corners' angles, not cut off or over the coordinates; quest marks for spots past the edge sit faint just inside the outline, never outside the disc; other addons' minimap icons sit round the rim. Square is the old square map. Follow the theme is round only on Classic look. On the square map, `/dump Minimap:GetMaskTexture()` after login, then Edit Mode → Minimap → tick and untick Rotate Minimap: the map stays square (on Round it stays Vanguard's disc). No `/vg errors`. [Needs in game: that the disc mask, the outline and the rim buttons line up at 1080p and 1440p.]
- If it fails, paste: a screenshot of the minimap with its setting and variant, and `/vg errors`.

### 26.1b Bar backing

- Do: open `/vg` → Action bars and set **Theme variant** (General → Look) to Classic look, then look at the action bars; set **Bar backing** to Never, then Always, then Follow the theme with Slate and brass. Drag a spell onto an empty slot, and enter combat.
- Expect: Classic look (Follow the theme) puts a flat panel with a bronze edge a few pixels outside each bar, under the buttons, at once; Never removes it, Always shows it on any theme; the backing fades and hides with its bar (mouseover bars, hidden bars) and never takes a click away from a button. No `/vg errors`. [Needs in game: the backing's size and level against the buttons on every bar, including in combat.]
- If it fails, paste: a screenshot of the bars with the setting and variant, and `/vg errors`.

### 26.2 Rounded corners

- Do: open `/vg` → General → Look and set **Corners** to Rounded (or `/vg corners rounded`); open the options window, bags, the quest log, a unit frame, a tooltip and a few buttons; hover a button; try it on Slate and brass, High contrast and Midnight; then set it back to Square.
- Expect: every window, frame, tooltip and button shows a four-pixel rounded corner whose arc is as thin as the border, with no square fill poking out past the arc and no gap where the arc meets the edge; the light line under a window's top stops short of the corners; status bars, action and bag slots and tabs stay square; High contrast's two-pixel accent ring rounds at twice the radius. Square puts every corner back without a reload; `/vg errors` stays empty. [Needs in game: how crisp the arc is at 1440p and 4K, with and without Pixel-perfect scale; whether a game window Vanguard skins shows its own square corners under the arc.]
- If it fails, paste: a screenshot of the corner that looks wrong with the UI scale, and `/vg errors`.

### 26.3 Panel texture

- Do: open `/vg` → General → Look and step **Panel texture** through Fine grain, Carved stone, Dark leather, Rock, Marble and Dialog; each time look at the options window, open your bags, a tooltip and the quest log. Try Carved stone and Rock on Midnight and Classic look, then with **Corners** on Rounded. Set **Theme variant** to High contrast, then back. Then set it back to Flat.
- Expect: each pick changes every open window at once, with no reload; the unit frames, action bars and other HUD frames stay flat. Fine grain, Carved stone and Dark leather are a faint texture on the usual panel colour; Rock, Marble and Dialog show the game's own background faintly through it. All text stays easy to read, muted and greyed-out text included. No seam shows where the texture repeats. With Rounded corners the texture stops just inside the arcs, with no square corner poking out. High contrast shows flat windows. Flat puts everything back; `/vg errors` stays empty. [Needs in game: that Rock, Marble and Dialog exist on Forever (an empty list entry or a plain window means one is missing); whether the faintness (0.25, 0.3, 0.5 for the game's, the art itself for Vanguard's) reads well at 1080p and 1440p; the size the texture repeats at.]
- If it fails, paste: a screenshot of the window with the pick and variant named, and `/vg errors`.

### 26.3a Painted panel textures (art plan M2)

- Do: open `/vg` → General → Look → **Panel texture** and pick **Bedded slate**, then **Vellum**. For each, open the options window, your bags, a tooltip over a mob and the quest log. Try both on Slate and brass, Vellum and ink, Classic look and Ash and ember, at UI scale 0.64 and 1.0. Then stand over a bright snowfield, over lava and in a crowded capital with a window open. Last, set **Fine grain**, **Carved stone** and **Dark leather**: they are now fainter than before. Set it back to Flat.
- Expect: Bedded slate is a very faint fine grey streak and fleck pattern, Vellum a very faint even paper fleck; neither can be mistaken for Fine grain beside it, though both are quiet. No seam or repeat shows when a window is wider than 256 units, and nothing crawls while a window is dragged or rises into place. All text, muted and greyed-out text included, reads at a glance on every variant, in a fight too (a tooltip over a mob, the bag, the quest log). Nothing new appears on unit frames, bars, raid tiles or nameplates. Fine grain, Carved stone and Dark leather look slightly fainter than in 0.8.0. `/vg errors` stays empty. [Needs in game: that Vellum reads as an old page on the Vellum and ink variant; whether muted text over a snowfield is easy to read on Vellum and ink and Classic look (their muted tier was brightened a few shades so the harness figure there is 4.5:1 with a surface on); how the 256-unit repeat looks at 4K.]
- If it fails, paste: a screenshot of the window with the texture, variant and UI scale named, and `/vg errors`.

### 26.3b Welcome banner (art plan M3)

- Do: `/vg setup` and look at the first step; click Next once, then Back. Then `/vg whatsnew`. Try both at UI scale 0.64 and 1.0, on Slate and brass, Vellum and ink and Classic look, with Reduce motion on and off. On a small window (shrink the game window to about 1280 x 720 at UI scale 1.0) open both again.
- Expect: a painted dusk landscape (a cream banner on a spear on a hill, a grey watchtower, slate-blue and amber sky) fills a strip under the title on setup's steps and under the hint in What's new, with the text below it clear of it. On its left, over a shade that darkens the sky, sit the painted shield crest (about half the picture's height) and "Vanguard" in gold capitals (Cinzel) beside it, clear of the flagpole; on a cropped picture both are smaller, and on a client in any language the name reads "Vanguard". The window is taller by the picture on every step of setup and keeps that height from step to step: the dusk landscape with the crest and name through Look, then (with no crest or name over it) your faction's AFK scene on Comfort, Game settings, Helpers and Combat (the misty keep for the Alliance, the red canyon for the Horde), then the camp under the stars on Move things and All set; Back brings each picture back (step 33.456 walks the steps). It appears with its window (no separate fade) and with Reduce motion on it shows at once. On a screen too short for it the picture is cropped to the middle or left out, and the window never runs off the screen. No blur, no fringe, no blocky banding in the sky. `/vg errors` stays empty. [Needs in game: how the 400 x 200 strip looks at 1080p and 1440p; that the picture reads calmly beside Slate and brass, Vellum and ink and Classic look; that nothing in it reads as a faction emblem.]
- If it fails, paste: a screenshot of the window with the variant, UI scale and screen size named, and `/vg errors`.

### 26.3c Painted crest (addons list, options header)

- Do: at the character screen open AddOns and find Vanguard; in game open `/vg` and look at the header's top-left; on General look at the sample action button; turn on the Versus deck (Unit frames) and look at its top edge. Try UI scale 0.64 and 1.0, and Slate and brass, Vellum and ink and Classic look.
- Expect: each shows the painted crest, a navy shield with a brass rim, small studs and a large gold V, with no grey box or fringe around it and the V readable at 28 px. Nothing is tinted by the accent. `/vg errors` stays empty. [Needs in game: how the 64 px icon reads in the AddOns list and the 28 px crest in the header at 1080p and 1440p.]
- If it fails, paste: a screenshot with the variant and UI scale named, and `/vg errors`.

## 27. Window ornaments (#238)

### 27.1 Rule and corner brackets

- Do: type `/vg ornaments`, open `/vg`, the quest log (`L`) and `/vg setup`. Change the accent. Then `/vg ornaments` again.
- Expect: the options window gets a thin dim-brass rule under its header with a small diamond in the middle; the quest log and the setup wizard get four chamfered corner brackets just inside their corners; all in the accent's darker shade, none on unit frames or other HUD frames; switching off removes them at once. Screenshots at 1080p and 1440p. [Needs in game: that the brackets sit cleanly on the 1 px border at both resolutions.]
- If it fails, paste: screenshots and `/vg errors`.

### 27.1b The drawn bracket (art plan M1a)

- Do: with `/vg ornaments` on, open the quest log and setup. Try UI scale 0.64, 0.71, 0.8 and 1.0 at 1920 x 1080, and 1.0 at 2560 x 1440 (and 3440 x 1440, 3840 x 2160 if you have them), dragging a window each time. Then go through every accent preset and every variant, the game's three colour-blind filters, and Text size 70 % and 130 %.
- Expect: each corner's bracket has a thin dark outline and a lit top or left edge with the light from the top left; no shimmer when a window is dragged, no blur, and no dark fringe round the edge; the bracket tints in the accent's dim shade and never matches a selected row or a primary button beside it, and differs from them in brightness under the colour-blind filters; labels clear the brackets at both text sizes; the 32-texel bake takes over at the larger scales without a reload. [Needs in game: whether the 16- and 32-texel bakes filter cleanly at every scale, and whether the bracket is quiet enough.]
- If it fails, paste: a screenshot with the scale, resolution and variant named, and `/vg errors`.

### 27.1c The rule motif and the ornate minimap ring (art plan M1b)

- Do: with `/vg ornaments` on, open `/vg` and look under its header; set Minimap shape to Round (Map, reload) or pick the Classic look. Try Minimap size 120, 180 and 240 at UI scale 0.64 and 1.0, then UI scale 0.64, 1.0 and 1.0 at 2560 x 1440 for the rule. Turn Window ornaments off and on with the map in view. Walk past a party member, a tracked node and a ping at the map's rim, and turn the camera. Go through every accent preset and variant, the three colour-blind filters, and Text size 70 % and 130 %.
- Expect: the header rule has a diamond with a dark outline between two lines that meet its tips, centred on the line; the ring is a thin band with a dark outline each side, flat dark studs round it (not under 160 px, where it is a bare band) and a small diamond at north, east, south and west; the ring swaps at once with the switch and tints in the accent's dim shade; studs do not sparkle as the camera turns; party dots, nodes and pings stay visible as they cross the rim; labels clear the rule. [Needs in game: whether the ring is quiet enough in a fight (if not, it goes back to the plain outline: art plan R10), whether the 128 and 256 bakes filter cleanly at each size, and whether the dark tips of the rule motif read against every panel.]
- If it fails, paste: a screenshot with the map size, scale and variant named, and `/vg errors`.

### 27.1d The larger rule motif, in full

- Do: with `/vg ornaments` on, open `/vg` at a pixel-perfect scale at 2560 x 1440 (Pixel-perfect scale on), then at UI scale 1.0 at 2560 x 1440 and at 1920 x 1080. Drag the window a little each time.
- Expect: the whole rule shows under the header: two thin lines in the accent's dim shade along the header's bottom edge and, between them, a diamond about 60 pixels wide at the pixel-perfect scale, half above the edge and half below, crisp with no blur; the search box and the page title clear it. [Needs in game: that the header no longer hides the top half of the diamond or the lines, and that the 64- and 128-texel bakes filter cleanly.]
- If it fails, paste: a screenshot with the scale and resolution named, and `/vg errors`.

### 27.1e Larger corner brackets on every window

- Do: with `/vg ornaments` on, open the quest log, `/vg setup`, Guild & Communities, the character pane, the spellbook, a merchant and the game menu (Escape). Drag one over another.
- Expect: each window has a bracket in all four corners, about 24 pixels across at a pixel-perfect scale, just inside its panel's edge, never hidden by a list, an inset or a portrait at the corner; titles and close buttons stay clear of them. [Needs in game: that the brackets stay over the window when it is raised over another, and that no game window gains a bracket that looks wrong (a part of another window, a HUD box).]
- If it fails, paste: a screenshot naming the window, and `/vg errors`.

### 27.1a High contrast hides them

- Do: with `/vg ornaments` on, type `/vg variant contrast`, look at `/vg` and the quest log, then `/vg variant default`.
- Expect: under High contrast the rule and the brackets are gone at once; back on Slate and brass they return. [Needs in game: that no ornament is left on the quest log or setup.]
- If it fails, paste: a screenshot and `/vg errors`.

## 28. Cooldown Manager refresh glow

### 28.1 The glow on a buff

- Do: turn on the game's Cooldown Manager and track a heal-over-time buff on yourself in its buff row. Type `/vg cdmglow on`, cast the buff on yourself, wait until under 30 percent is left, out of combat; then do the same in combat. Type `/vg cdmglow 50`, then `/vg cdmglow off`.
- Expect: the buff's icon gets an accent glow ring once under the share is left, and loses it when the buff is renewed or ends. In combat the glow still follows the time left, or stays off with no error; `/vg errors` never shows "GetAuraDataByAuraInstanceID(): Auras cannot be accessed when secret" (0.7.0 did, 91 times in one session). `/vg cdmglow 50` says "under 50 percent left"; off puts the glows out. [Needs in game: whether the client hands the aura's duration object to a curve (C_CurveUtil.CreateCurve, EvaluateRemainingPercent) and whether SetAlpha takes the result in combat; the Cooldown Manager item fields auraInstanceID and auraDataUnit, and whether auraInstanceID is hidden in combat (then the glow stays off in combat).]
- If it fails, paste: `/vg errors`, and what `/run print(C_CurveUtil and C_CurveUtil.CreateCurve ~= nil)` prints.

### 28.1a The command with the module switched off

- Do: switch the Cooldown Manager glow module off in `/vg`, then type `/vg cdmglow on`.
- Expect: chat says "Cooldown Manager glow is off: turn the module on in the options first." and `/vg errors` stays empty.
- If it fails, paste: `/vg errors`.

### 28.1b The glow in a dungeon fight

- Do: with `/vg cdmglow on` and a heal-over-time buff tracked in the manager's buff row, enter a dungeon, pull a pack and cast the buff on yourself; let it run under 30 percent left while still fighting.
- Expect: the glow ring lights under the share in the fight too (where the game hides the aura's times from addons, the game's own curve answers), and goes out when the buff is renewed or ends. `/vg errors` stays empty. [Needs in game: that `/run local d = C_UnitAuras.GetAuraDuration("player", <id>) print(type(d))` prints `userdata`, and that the ring lights in instanced combat.]
- If it fails, paste: `/vg errors`.

### 28.2 Key text on the manager's icons

- Do: with the game's Cooldown Manager on and Vanguard's action bars on, put a spell that is in the manager's essential row on a Vanguard bar button with a key (say Shift-3). Type `/vg cdmkeys on`. Then move the spell to another button, change its key, and take it off the bars. Repeat once with the spell inside a macro.
- Expect: the spell's icon shows "S3" in its top-right corner, over the cooldown sweep and clear of the charge count; it follows the move and the new key and goes blank once the spell is off the bars. A spell on no Vanguard bar shows nothing. `/vg cdmkeys off` clears the labels. In combat, nothing breaks and the labels stay put.
- If it fails, paste: `/vg errors`, and what `/run local i=EssentialCooldownViewer:GetItemFrames()[1] print(i and i.GetSpellID and i:GetSpellID())` prints.

### 28.2a Key text after a stance, form or page change

- Do: with `/vg cdmkeys on`, put a spell from the manager's essential row on a bar 1 button with a key, and a different spell from the manager on the same button of another page (a warrior's other stance, a druid's form, a rogue's stealth bar, or Shift+2's page). Change stance, form or page, out of combat and then in combat, and back.
- Expect: the label moves to whichever spell bar 1's button holds on the page now showing, within a frame of the change, and back when you return. `/vg errors` stays empty.
- If it fails, paste: `/vg errors`, and which page and button you used.

## 29. Cooldown gaps

### 29.0 The Cooldowns page and its wizard

- Do: type `/vg cooldowns`. Hover each switch. Click **Set up cooldowns**, go through the three steps with Next and Back, ticking nothing, then Done. Type `/vg cooldowns setup`, tick **Show the game's manager** in the first step and untick it again. Start a fight with the window open, then type `/vg cooldowns setup` in the fight.
- Expect: the page has three cards (the game's manager, Gaps row, Buff glow), a tooltip on each switch and the slider, and Combat tools has a one-line note pointing here. The wizard shows Step 1 of 3 to Step 3 of 3, Back stops at the first step, Done closes it, and clicking through changes no setting. In a fight the window waits and opens when it ends. `/vg errors` stays empty. [Needs in game: how the wizard and the page look and read; whether the manager's switch behaves in the wizard as it does on the page.]
- If it fails, paste: `/vg status` and `/vg errors`.

### 29.1 The gap row

- Do: under `/vg` > Cooldowns tick **Gaps row**. Wear an on-use trinket, type `/vg gaps add Healthstone` (or an item ID) with one in your bags, use the trinket and the item. With a pet out, use one of its abilities. As a shaman with the class bars off, drop a totem. Then repeat inside an instance in combat.
- Expect: a row of square icons in thin borders appears above the game's Cooldown Manager, each with a sweep and numbers in the theme font while its cooldown runs; `/vg unlock` lets you move it. Where the client hides cooldown values in combat, that icon is simply missing or sweeps from the client's own timer; never a wrong number. `/vg gaps` lists the chosen items, `/vg gaps remove <item>` takes one off. The row is never clickable and `/vg errors` stays empty. [Needs in game: whether the client has C_Item.GetItemCooldown (or C_Container.GetItemCooldown), C_Item.GetItemSpell, C_Spell.GetSpellCooldownDuration and GetPetActionInfo, and what each returns in instanced combat.]
- If it fails, paste: `/vg gaps`, `/vg status` and `/vg errors`.

### 29.1a Choosing the gap row's items and spells in the window

- Do: with **Gaps row** on, open `/vg` > Cooldowns. Drag an on-use trinket from your bags onto the "Drag here, or type" row under the Gaps card, then drag a spell from your spellbook onto it. Type `Healthstone` in its box and press **Add item**; type a spell's name and press **Add spell**. Press × on one of the rows.
- Expect: before anything is chosen the card reads "Nothing chosen yet. Drag an item or spell here, or type its name." Each drop or Add puts a row with the item's or spell's icon and name on the card at once (and a chat line), the dragged thing leaves the cursor, and the gap row shows it (an item only while you carry it). × takes its row off the card and the icon off the gap row. With Gaps row off the card says to tick it. [Needs in game: that a spell dragged from the spellbook gives its spell ID as GetCursorInfo's fourth value on Forever, and that a drop with a click (picking up, then clicking the row) works like a drag.]
- If it fails, paste: `/vg gaps`, a screenshot of the card and `/vg errors`.

### 29.2 Spells in the gap row (the Vanguard cooldown row)

- Do: with the row on, type `/vg gaps spell add <a spell of yours>`, then tick "Add the manager's cooldowns" under the Gaps row, and turn the game's Cooldown Manager on (Options > Gameplay Enhancements). Use some of those spells, in and out of combat, and in an instance.
- Expect: an icon for the chosen spell and for each spell in the manager's essential and utility rows, in the manager's order, each sweeping while its cooldown runs and plain when it is ready; the manager itself is unchanged. Spells you have not learned are left out. Inside an instance in combat the sweeps still run; an icon with nothing readable is left out, never guessed; `/vg errors` stays empty and nothing taints. [Needs in game: that Enum.CooldownViewerCategory, C_CooldownViewer.GetCooldownViewerCategorySet and GetCooldownViewerCooldownInfo exist and are readable from addon code, that C_Spell.GetSpellCooldownDuration returns nothing (not a zero-length object) for a ready spell, that its ignoreGCD argument leaves the global cooldown out, and that a ready spell still shows in instanced combat (an icon missing there means the call gives nothing for a ready spell while its numbers are hidden).]
- If it fails, paste: `/vg gaps`, `/run print(C_CooldownViewer and C_CooldownViewer.GetCooldownViewerCategorySet and #C_CooldownViewer.GetCooldownViewerCategorySet(Enum.CooldownViewerCategory.Essential))` and `/vg errors`.

## 30. Officer loot tools

### 30.1 Soft reserves next to the roll tracker

- Do: in a group, type `/vg loot on`, then `/vg loot add <a group member> <an item name>` and `/vg loot list`. Shift-click an item into `/vg loot add <member> ` to add one by link. Have that member `/roll`; if the client has the loot history, roll for that item as a group. Type `/vg loot focus <item name>`, then `/vg loot focus`. Reload and type `/vg loot list`.
- Expect: the list prints by item. The member's roll line in the roll tracker ends "[SR]" while the item is the one being rolled for (or the focus item); a loot item the history lists has a "Reserved:" line. The list is still there after the reload. [Needs in game: that a link shift-clicked into a slash command reaches the addon as the full link, and the loot history items' links, in a Forever client.]
- If it fails, paste: the `/vg loot list` output, the roll tracker's lines and `/vg errors`.

### 30.2 Sharing by hand

- Do: under `/vg` → Combat tools → Officer loot tools, click **Put the list in the party chat box**, read the line, press Enter; then the raid button; with a long list click again for the next part. Click **Print the reserve list to my chat**.
- Expect: the chat box opens with `/p Soft reserves: ...` (or `/raid`) typed in and nothing is sent until you press Enter; the print shows to you alone. [Needs in game: that the client's ChatFrameUtil.OpenChat opens the chat box with text, and that a line this long is accepted. Without it the part prints to your chat instead.]
- If it fails, paste: what the chat box showed and `/vg errors`.

### 30.3 Raid roster

- Do: with the Officer loot tools off, press Show or hide the roster under `/vg` → Raid frames (or type `/vg loot roster`) in a party or raid, ask a member to go offline or die, change a role in the game's group tools, then `/vg unlock` and drag the panel.
- Expect: a small panel lists the group, tanks then healers then damage, names in class colors, with "Lead" or "Asst", "Offline" or "Dead"; it redraws when those change, and keeps its place (a spot you moved before this version is kept too); closing it stops it listening to the group. [Needs in game: that UNIT_FLAGS or the other listed events fire for another member's death, and that roles and leader marks read plainly in a Forever client.]
- If it fails, paste: a screenshot and `/vg errors`.

## 31. Sized icons (#232)

### 31.1 Menu strip icons at their own size

- Do: look closely at the menu strip's icons at 1080p and 1440p. Type `/vg icons`, then `/reload`, and look again; at 1440p also try a UI scale of 0.8 and 1.0. Then `/vg icons` and `/reload` to switch back.
- Expect: with sized icons on, strokes look even and sharp (no soft or doubled lines) and the icons are not smaller or clipped; with it off they look as before. `/vg errors` stays empty. Screenshots on and off. [Needs in game: that the client loads the 20 and 24 px files (not powers of two) cleanly; that the menu strip's glyph is about 20 px as assumed; if it is another size, say so and the size list changes.]
- If it fails, paste: screenshots, your resolution and UI scale, and `/vg errors`.

### 31.2 Stat weights wizard

- Do: `/vg`, Town and gear, Gear upgrades, click Set up stat weights (or type `/vg weights wizard`). Scroll the list, drag a slider, type 4.25 in a box beside one and press Enter, click Defaults, drag one again, then Save. Open it again, drag a slider and click Cancel. Then `/vg weights`.
- Expect: a dialog above everything with a close button at its top right, a line in small grey type naming the kind and role, and a scrolling list with a thin thumb in the dialog's right margin, a slider and a number box (a small gap right of the slider) for each of 21 stats (the ones your class and role value first); the box follows its slider, and a typed number sticks (past 3 the slider sits at its end); Defaults puts them back. Save closes it and prints a line in chat; `/vg weights` shows the weight you moved. Cancel closes it and changes nothing.
- If it fails, paste: screenshots, your resolution and UI scale, and `/vg errors`.

## 32. One look across windows

These steps check what the UI consistency pass changed (docs/THEME.md, Window chrome). Like the rest of this file, each Expect is what the code intends; nobody has seen it in the game.

### 32.1 Window titles, the X and Escape

- Do: open each of these and look along its top edge: `/vg` (the options window), `/vg setup`, `/vg whatsnew`, `/vg quests`, `/vg lfg`, `/vg export pick`, `/vg weights wizard`, `/vg prep setup` and `/vg feedback`; then `/vg unlock` and right-click a frame's handle. For each, click the X, open it again and press Escape.
- Expect: every title is the same bold type in the normal text colour (not gold, not the accent). It sits at the top left in the options window (right of the Vanguard shield, with your faction crest just right of it while Faction look is on), the quest log, the group board and the dialogs; it is centred in setup and What's new, with a small grey line under it (`Step 1 of 9 · Layout`, `Click a line to open its setting.`). The quest log shows its quest count in small grey type beside the title (`12 quests`). The unlock popover's title is a smaller line, `<frame>  ·  <where it is anchored>`, that ends short of its X. Each of these windows has the same X in its top-right corner; the X closes it, and so does Escape. [Needs in game: that every title sits on its X's line at 1080p and 1440p, and that Escape closes the popover while frames are unlocked.]
- If it fails, paste: a screenshot of each window's top edge and `/vg errors`.

### 32.2 Card titles

- Do: at the auction house open the Posting tab and the Lists tab; type `/vg prep` (the Instance prep card) and `/vg meter on`; at a mailbox with the mail tools on, look at the panel beside the mail window; with a profession window open and the Auction helper on, look at the panel to its right.
- Expect: each card's title is one line of the same smaller bold type in the normal text colour, 8 units in and 8 down from the card's top-left corner: `Sell`, `Up now`, `Your auctions`, `Lists`, `Shopping` and `Scan` on the auction cards, `Instance prep`, `Find mail` (no X: the panel follows the mail window) and `Crafting cost`. Instance prep has an X in its top-right corner with its Buy list button level with it, just left of it. The meter's heading (`Damage per second` or `Healing per second`) is such a title too, and a click anywhere along it still switches the meter.
- If it fails, paste: a screenshot of the card and `/vg errors`.

### 32.3 A long dialog title stays clear of the X

- Do: type `/vg report` (a text box titled `Vanguard report: Ctrl+C, then paste at vanguardui.com/feedback`), close it, then type `/vg profile Smoke` (a reload dialog) and `/vg export` (a short title).
- Expect: no title runs under the X. If the report box's title needs a second line it takes one (two at most), hung from the top so the first line stays level with the X and the second sits under it, never above the X or against the panel's top edge, and the text area starts below it; the reload dialog's sentence wraps the same way, short of the X, and the dialog grows tall enough for it with its buttons under it. The `Vanguard export (profile Smoke)  Ctrl+C to copy` title is one line and leaves the text area where it was.
- If it fails, paste: a screenshot of each dialog and `/vg errors`.

### 32.4 Question dialogs: the X and Escape answer No

- Do: open `/vg` → Profiles and click **Reset profile**; when the question shows, press Escape. Do it again and click the X. Do it a third time and click No. Then, on a character that has never finished setup, click through `/vg setup` to Done and, when it asks `Keep a copy of these settings outside the game?`, click the X.
- Expect: the question reads `Reset this profile? Every setting in profile <name> goes back to Vanguard's defaults, for every character that uses it. A copy is kept as profile <name> backup.` with Reset and No, both plain (neither in the accent). Escape, the X and No close it the same way: nothing is reset and chat says nothing about a reset. After the setup question's X, the reload offer (`Setup is done. Reload the UI now to apply it?`) comes up as it does after No. On a reload dialog, the X and Escape close it like Later, without reloading. [Needs in game: that Escape closes a dialog opened over the options window.]
- If it fails, paste: which of Escape, the X or No did something different, and `/vg errors`.

### 32.5 The accent button in the Core dialogs

- Do: type `/vg import` (an empty import box), `/vg export` (the string box), `/vg export pick`, `/vg profile Smoke`, `/vg feedback` and `/vg weights wizard`, and open the question from 32.4.
- Expect: the one button that does what the dialog is for is filled in the accent with dark text at the bottom right: Import, Export, Reload, Make report, Save. The buttons beside them are plain slate: Cancel (next to Import, Export, Save and Make report), Later, Defaults and, in a question, both the confirming button (Reset) and No. The string box from `/vg export` has only a plain Close. Buttons are 26 tall and 120 wide, except All and None in the export-pick dialog, which are 60 wide. [Needs in game: how the accent button reads at 1080p and 1440p.]
- If it fails, paste: a screenshot of the dialog and `/vg errors`.

### 32.6 The scroll thumb

- Do: type `/vg export` on a profile with many modules, scroll it with the wheel, then drag the thumb; paste a short string into `/vg import`, then a long one. Open `/vg export pick` and `/vg weights wizard`, and in `/vg feedback bug` type enough lines into one answer to overflow it. Open `/vg quests` with many quests, and talk to a quest giver whose text is long.
- Expect: where a text or list is taller than its box, one thin grey line (4 units wide, half bright) shows in the dialog's right margin, 12 units right of the text; it goes full bright under the mouse and while you drag it, and moves as you scroll or type. The text fades softly at the top once scrolled and at the bottom while there is more; the wheel moves it 40 units a step. There are no arrows and no game scroll bar. Where everything fits (a short import box, an export list with few modules) there is no thumb. The quest log's list and its details scroll the same way, and so does the quest dialog's body. In the feedback form each text area has its own thumb, shown only when that answer overflows.
- If it fails, paste: a screenshot of the window and `/vg errors`.

### 32.7 Section headers

- Do: open `/vg` → General; open the bags with items of several kinds (combined bag on); open `/vg whatsnew`, `/vg quests` and `/vg` → Click casting, and click a grid cell to open the spell picker.
- Expect: the same small grey capitals line heads each: the options cards (`LOOK`, and so on); the bag's sections (`QUEST ITEMS`, `EQUIPMENT`, `CONSUMABLES`, `TRADE GOODS`, `OTHER`, `JUNK`, `EMPTY`), no longer in the accent; What's new's module groups; the click-cast grid's columns (`PLAIN`, `SHIFT`, `CTRL`, `ALT`), centred over each column; and the picker's groups (`HEALS`, `PROTECT & CLEANSE`, `BUFFS`, `OTHER`). The quest log's zone names are such headers too, each with a chevron before it (down while open, right while folded); clicking one folds or opens its quests. The quest tracker's header reads `QUESTS` with the number of quests you watch after it and a chevron; clicking it folds the tracker to that header (a brass line stays under it) and clicking again opens it. A bag header takes no clicks.
- If it fails, paste: a screenshot of the window and `/vg errors`.

### 32.8 The chosen row

- Do: open `/vg` and click three pages in the list on the left; open `/vg quests` and click two quests; at the auction house click a list in the Lists pane, click a row of it and press Down with the mouse over the listings. Then type `/vg accent jade`.
- Expect: the chosen row in each (the page in the options list, the quest in the log, the list in the pane, the listing under Up and Down) has a thin bar in the accent along its left edge and a faint accent wash behind it, the same in all of them; a row under the mouse gets only a faint grey wash. After `/vg accent jade` the bar and the wash are jade at once, without a reload. The options list holds all 20 pages, each 25 tall. [Needs in game: that the 2-pixel bar stays crisp at 1080p and 1440p.]
- If it fails, paste: a screenshot of the row and `/vg errors`.

### 32.9 The options preview

- Do: open `/vg` → General and look at the sample at the top; change the accent and the Bar texture.
- Expect: the sample unit frame shows your character's own name (`You` if the game hides it) where `<name>` used to be, with `72%` on its right; the sample action button shows Vanguard's crest, a navy shield with a gold V, instead of the game's question mark, with `1` and `5` in its corners. The bars and the button's glow follow the accent and the texture as you change them.
- If it fails, paste: a screenshot of the sample and `/vg errors`.

### 32.10 General captions

- Do: open `/vg` → General and read the captions under Look.
- Expect: `Safer colours (reload)`, `Font`, `Text size`, `Faction look`, `Theme variant`, `Corners`, `Window ornaments` and `Pixel-perfect scale`, each a noun with nothing after it. Two small grey notes sit under their rows: `Friendly blue, neutral yellow, hostile vermilion, and colours for Magic, Curse, Disease and Poison that stay apart.` under Safer colours and `A brass rule or corners on large windows.` under Window ornaments. In `/vg whatsnew`, a line about Corners or Theme variant still opens General on its row.
- If it fails, paste: a screenshot of the Look card and `/vg errors`.

### 32.11 Quest line marks

- Do: talk to a quest giver who offers a quest, then to one who has a quest of yours in progress and one that is ready to turn in; open `/vg quests` with a quest ready to turn in.
- Expect: in the dialog each quest line has Vanguard's own thin mark before its number: a gold `!` for a quest you can take, a gold `?` for one ready to turn in, a grey `?` for one in progress. They are not the game's round gossip icons; a gossip line keeps whatever icon the game gives it. In the log a quest ready to turn in shows the check mark. On the world map the quest-start pins show the same `!`.
- If it fails, paste: a screenshot of the dialog and `/vg errors`.

### 32.12 Faction look and the fonts

- Do: on an Alliance or Horde character set `/vg` → General → Look → Faction look to Crest and heading font. Look at the minimap's zone name along its top edge, at the options window's title and a card title, and at a quest giver's name in the quest dialog. Then set it back to Crest only.
- Expect: with Crest and heading font, window titles, card titles and the quest dialog's NPC name are in the faction's font (Cinzel for Alliance, Metamorphous for Horde), while the minimap's zone name stays bold Fira Sans Condensed at the same size as a card title. With Crest only every one of them is Fira Sans Condensed. A neutral character and a Russian client see Fira Sans throughout.
- If it fails, paste: a screenshot of the minimap's top edge and of the window title, and your faction.

### 32.13 Rounded corners on an accent button and a segment

- Do: type `/vg corners rounded`. Open `/vg` → Profiles and look at **Create**; type `/vg unlock`, right-click a handle and look at the popover's **Done**; in General look at the Corners row (the chosen segment); hover a plain button and hold the mouse down on it. Then `/vg corners square`.
- Expect: the accent fill of Create and of Done, and the accent fill of the chosen segment (Rounded), end in the same four-pixel arcs as their borders, with no square corner of accent outside the arc; the lighter hover fill and the darker pressed fill of a plain button do the same. Square puts the corners back at once. [Needs in game: whether the arcs read on a 20 to 26 unit button at 1080p and 1440p.]
- If it fails, paste: a zoomed screenshot of the button's corner with the UI scale, and `/vg errors`.

### 32.14 Auction filters dialog

- Do: at the auction house open the Lists tab, right-click a row of a list and choose **Filters...**; press Escape; open it again and click the X; open it once more, set a level range and click Save.
- Expect: a dialog over the auction house titled `Filters: <item>` on one line that ends short of the X, with the X at its top right, Save in the accent and Cancel plain at the bottom right. Its fields (exact name only, a level range, a quality, a max price and the alert switch) sit in rows 28 apart. Escape, the X and Cancel close it without saving; Save saves and closes. [Needs in game: that it opens over the auction house window.]
- If it fails, paste: a screenshot of the dialog and `/vg errors`.

### 32.15 Feedback form

- Do: type `/vg feedback bug`, leave the summary empty and click Make report.
- Expect: the form is titled `Send feedback` with an X at its top right, and Escape closes it. Under the bug fields a small grey note, `Your /vg report (version, client and the errors caught this session) goes in the block with your answers.`, wraps inside the form. Make report with an empty summary puts `The short summary is required.` in the warning colour just above the Make report and Cancel buttons, not over them.
- If it fails, paste: a screenshot of the form and `/vg errors`.

## 33. In-game checklist: the UI coherence pass

This is one session's worth of checks for everything merged from #395 to #415 (the UI coherence plan, phases 8.1 to 8.10, and the reskin coverage batches 1 to 3). **Nothing here has been seen in the game.** Each Expect is what the code intends. Section 32 already covers the Vanguard windows' titles, Escape, scroll thumbs, section headers, quest marks, the faction look and the feedback form, so those steps are not repeated here.

Step ids in this section are never reused and may skip: a missing number is an id a batch reserved and did not use, not a lost step.

The order is the order to play in: looks you can check quickly first, then the game's own windows Vanguard now skins, then the controls that take keys, and last the steps that need a fight. Steps tagged **[Combat]** need a fight (a dummy or a mob you can start one with) and go at the end.

### 33.1 Sliders: grey fill, white thumb, a locked slider

- Do: `/vg`, General, then drag a size slider. Under Layout, lock a frame's width to match another's, and look at its size slider.
- Expect: the filled part is a quiet grey bar up to a solid white thumb with a dark outline. The empty track has a one-pixel outline at 1x and at a larger UI scale. The locked slider has a grey thumb and a muted caption.
- If it fails, paste: a screenshot of the sliders and `/vg errors`.

### 33.2 Switches: knob glide and tracks after a Theme change

- Do: `/vg`, toggle a switch. Turn Reduce motion on and toggle it again. Then change the Theme and look at the switch and slider tracks.
- Expect: the knob glides in about a tenth of a second, and jumps when Reduce motion is on. After a Theme change, the switch and slider tracks take the new colours with the panels.
- If it fails, paste: a screenshot and `/vg errors`.

### 33.3 Check boxes: AddOns list, chat settings, raid All assist

- Do: open the game menu, Options, AddOns, and scroll the list; press Enable All and Disable All. Open the chat window's settings, the Combat and Text-to-speech categories, and Message Types. If you lead or assist a raid, toggle All assist on the Raid tab of the social window.
- Expect: each check is a 16 px dark box with the check glyph in the accent when it is on. Hover shows a border, a held press shows a shade, and a disabled box shows its mark and label in the disabled colour with no border stuck. Enable All and Disable All update the marks. The All assist label is grey when you are neither leader nor assistant.
- If it fails, paste: a screenshot and `/vg errors`.

### 33.4 Radios, dividers, arrow buttons, the quest track box

- Do: open the mail window's send page and choose Send Money, then COD. In the chat settings, move a line up and down. Look at a divider row on the options window. Open the quest log and tick a quest's track box.
- Expect: the radio is a round dark ring with a brass dot, centred, and choosing one clears the other. Dividers are one pixel. The arrow buttons point the right way and grey out when disabled. The track box shows a check when the quest is tracked.
- If it fails, paste: a screenshot of each and `/vg errors`.

### 33.5 Scroll bars: the game's old-style bar

- Do: `/vg lfg`, or the game's Group Finder, and open a listing with a comment box. Drag its scroll bar. Then drag a scroll bar on a game settings page.
- Expect: the old bar's thumb has one thin line that follows the thumb and brightens while you drag it. Its up and down arrows are gone, and the faded arrows take no clicks.
- If it fails, paste: a screenshot and `/vg errors`.

### 33.6 Selected rows in the game's lists

- Do: click rows in the Titles list, the Equipment Manager, the collections Sets list, the group finder's Browse list and a community list in the social window. Click a trainer skill and watch the list.
- Expect: the picked row has a 2 px accent rail on its left edge over a lighter fill. The rail moves with each pick, and recycled rows carry no stale rail. The game's own selection is what the rail follows.
- If it fails, paste: a screenshot and `/vg errors`.

### 33.7 Chat side buttons and Quick Join

- Do: hover the chat window's side buttons. Scroll up, then click the scroll-to-bottom glyph. Open the chat menu and minimize the chat. When Quick Join's toast appears, look at it.
- Expect: the side buttons are tiles with their glyphs, and the scroll-to-bottom glyph shows. The chat menu and minimize still work. Quick Join's queue art is hidden.
- If it fails, paste: a screenshot and `/vg errors`.

### 33.8 Chat bubbles

- Do: in the open world, say something near another character or a mob. Then enter an instance and say something there.
- Expect: in the world, bubbles are flat slate panels (no sheen, no shadow) with their text on them, or the text alone with Text-only bubbles on. Inside an instance the game's own bubbles show, and `/vg errors` is empty.
- If it fails, paste: a screenshot and `/vg errors`.

### 33.9 Toasts: Battle.net, time played, voice prompts

- Do: wait for a friend to come online, or use `/played` for the time-played toast. If voice is on, look at a voice chat prompt. Skip the voice part if voice is unavailable.
- Expect: the Battle.net online line sits in secondary text after the toast's own animation. The time-played toast is themed. Voice prompts take the toast look, with a themed Join button.
- If it fails, paste: a screenshot and `/vg errors`.

### 33.10 Fonts: raid warning, screenshot line, frame rate, floating damage

- Do: take a screenshot and look at the line it prints. Turn on the frame rate readout in the video settings. Turn on floating combat text and hit a target dummy. If you can, see a raid warning in a raid.
- Expect: the raid warning, the screenshot line and the frame rate text use the theme font at the game's size, and the raid warning follows a Theme change. Floating damage numbers use the theme font at the game's size. If the numbers over a mob keep the game's font, that is the open check (the font is set when the addon loads).
- If it fails, paste: a screenshot and `/vg errors`.

### 33.11 Breath and fatigue bars

- Do: swim underwater until the breath bar shows.
- Expect: the bar sits in the timers group with its caption in the theme. This path has never been seen in game, so the first look decides it.
- If it fails, paste: a screenshot and `/vg errors`.

### 33.12 Durability figure with the info strip

- Do: turn the info strip on, then look at the durability figure on the character sheet or the bottom of the screen. Turn the strip off and look again.
- Expect: the game's durability figure is hidden while the info strip is on, and returns when it is off.
- If it fails, paste: a screenshot of the strip and `/vg errors`.

### 33.13 Personal resource display

- Do: with Edit Mode's personal resource display shown, look at it for your class's power bars (a Rogue's combo points or a Mage's mana, for example).
- Expect: flat bars on slate panels where Edit Mode puts them, with no visible seam between the health and power panels.
- If it fails, paste: a screenshot and `/vg errors`.

### 33.14 Quest tracker: countdown and recipes

- Do: track a timed quest and a profession recipe, and watch the tracker.
- Expect: the timed quest shows a `Time left` countdown that ticks. Tracked recipes appear under a Recipes section with their reagent lines, and a reagent the client has not cached joins a moment later. Untimed quests show no countdown. Whether Forever reports quest timers and recipe tracking is the open check.
- If it fails, paste: a screenshot of the tracker and `/vg errors`.

### 33.15 Waypoints and the floating pin

- Do: `/way` to a spot on the map. If you can, track a party member with no nearest token.
- Expect: the pin is a teardrop in the accent colour with the distance text. If it looks stretched, paste a screenshot, since the icon is 32 by 32 and drawn at the atlas size. The party member's pin is the game's gold atlas, tinted.
- If it fails, paste: a screenshot and `/vg errors`.

### 33.16 Loot window, merchant rows, buyback, money

- Do: loot a corpse with several items and scroll the list. Open a merchant and buy an item, buy one back, use the repair tiles and the page arrows.
- Expect: loot rows show the item look on every row as the list scrolls. Merchant rows, buyback, the repair tiles, the page arrows and the coin lines all look right after paging and after a buy.
- If it fails, paste: a screenshot and `/vg errors`.

### 33.17 Auction house: multi-stack sale and its own pages

- Do: on the Sell tab, start a multi-stack sale and watch its progress bar. Then look at the Buy search, the Sell page, the Auctions and Bids sub-tabs, and a purchase confirmation. Do this once with Vanguard's Auction Helper page on and once off.
- Expect: the progress bar is flat, with its icon and cancel cross kept. The Buy search bar is flat, with the star and sort arrows kept. The picked category and result line use the selected look with no gold row art. Category names stay light after the mouse leaves (the least sure of these). The Sell coin boxes, duration dropdown, buyout check and grey Create Auction heading look right, and the confirmation is flat with three buttons. With the helper on, its Lists and Posting tabs are unchanged.
- If it fails, paste: a screenshot of each page and `/vg errors`.

### 33.18 Game windows: titles and insets

- Do: open the trade window, the mail window, the spellbook, the talents, the professions window, the collections journal and, if it opens on Forever, the achievements window.
- Expect: each window's title is centred where the game puts it, in the heading role and light text. Every window's inset is a sunk panel with no seams.
- If it fails, paste: a screenshot of each window and `/vg errors`.

### 33.19 Trade, mail, quests, gossip, popups, roll, time manager

- Do: trade with another player. Open the mail inbox and send page. Accept a quest and open gossip. Open a ready check or another popup. Roll on loot if you can. Open the time manager and its stopwatch. In the stack split, type an amount and click coins.
- Expect: the trade, mail and quest panels look flat with light text and no gold border. The stack split and coin pickup amount sit in a thin-bordered box between visible arrows, and still take input. Roll windows, popups and the time manager are themed.
- If it fails, paste: a screenshot and `/vg errors`.

### 33.20 Spellbook, talents, professions, inspect, flight map, guild bank

- Do: open the spellbook and read a page. Open the talents, the professions window and a linked recipe. Inspect another player. Open the flight map. Open the guild bank.
- Expect: each is themed with flat panels and light text. The spellbook text is readable (watch for a font colour that is too dark). The professions list follows the game's selection. The inspect window and the flight map have themed borders.
- If it fails, paste: a screenshot of each and `/vg errors`.

### 33.21 Town: stable, class trainer, small windows

- Do: visit a pet stable, then a class trainer's skills list and its categories. Open the macro window and an icon picker. Open the loot history and the master loot candidates. Open the currency transfer window.
- Expect: the stable has a flat panel with its pet model on a dark box. The trainer's skill rows have no plate, their icons are kept, and the selected skill's rail follows clicks (if the list does not redraw, it follows only when a row is acquired). The macro window and icon pickers are flat with a dark name box. The currency transfer has one thin line above the transaction.
- If it fails, paste: a screenshot and `/vg errors`.

### 33.22 Menus, role check, ready popup, match results

- Do: open a dropdown from a unit frame or the game menu header. If you can, trigger a role check in a group, a ready check, a battleground enter dialog, and look at match results after a match.
- Expect: menus and dropdowns are flat panels with a soft shadow and no gold border. The role check, ready popup, enter-battle dialog and match results are flat, with rows and team colours unchanged.
- If it fails, paste: a screenshot and `/vg errors`.

### 33.23 Social: guild window, guild control, open letter

- Do: open the guild window and look at the roster, Guild Info, News, the benefits page and the Preferred Play dropdowns. Open the community list. Open the guild control window (ranks, permissions, bank tabs, Discord) if you have the rights, and switch its tabs. Open the guild log, the settings, the news filters and the invite manager. Open an open letter from the mail or an auction invoice.
- Expect: roster rows, the community list's selection rail and the benefits page are themed. The guild control window keeps its skin when you switch tabs. The open letter and auction invoice have light text in a sunk box.
- If it fails, paste: a screenshot and `/vg errors`.

### 33.24 Social: channels, friends, registrar, charter, raid tab, cards

- Do: open the channels window and its open channel, then rename a channel and create one. Open add friend and the Battle.net invite. Open the guild registrar, charter and tabard pickers. Open a role poll and the dungeon invite check boxes. Open the raid tab, including Raid Info. Select a social card, and look at the recruit reward card and Accept. Rename the guild.
- Expect: the open channel is lit and its rail follows clicks after the game redraws. The create-channel title and labels are light. The registrar, charter and tabard pickers are themed. The raid tab's class buttons are raised panels. The single-line invite toast text is readable. The guild rename window is themed.
- If it fails, paste: a screenshot and `/vg errors`.

### 33.25 Map: world map, quest panel, group finder, Legacy

- Do: open the world map and use its floor dropdown, tracking filter and pin tile. Open the quest panel and the queue status. Browse the group finder's listing and search pages. Open the Legacy window, pick a tree card and open a challenge, and look at its calendar and dialogs.
- Expect: the map's dropdown and filters are themed, and the quest row's track tick follows the game's check. Browse and who rows keep the rail after a click. The picked tree card and open challenge use the selected look (rail and fill), and the rail moves with the pick. The objective and points bars show their fill, and the calendar's month arrows and class buttons show the pushed glyph.
- If it fails, paste: a screenshot and `/vg errors`.

### 33.26 Character pane: lists, flyout arrows, sets

- Do: open the character pane's reputation, skills and currency lists. Hover an equipment slot to open its flyout and use its page arrows. Open the Titles list and the Equipment Manager.
- Expect: the list rules are one-pixel dividers above and below. The flyout's page arrows point the right way and still page. Picked rows use the selected look, and the gear tick, icons, spec icon and lost-set red all stay.
- If it fails, paste: a screenshot and `/vg errors`.

### 33.27 Options, Edit Mode, chat settings in the game

- Do: open the game's options window and a few pages, including the nav and the Performance head. Open Edit Mode, change the layout and size, use the grid slider and the layout dropdown, and open the system settings dialog and the import/save dialog. Open the addon list's bar and dropdowns.
- Expect: section headings are small grey capitals. The setting rows' checks, sliders and dropdowns are themed and work. Edit Mode keeps its layout with the new checks and panel. The system settings dialog resizes and stays themed across systems.
- If it fails, paste: a screenshot and `/vg errors`.

### 33.28 Cooldown Manager, keybinding, click binding, help, report, colour picker

- Do: open the Cooldown Manager settings and refresh its layout. Use its search, a bar and its dropdowns, then Undo. Open the keybinding window and the click binding window (hover, delete, marks, the tutorial card). Open the help window and the report window (its minor-category rows and comment box). Open the colour picker and use its Hash field, then open the zone map (Shift-M), right-click its tab and pick Opacity.
- Expect: the Cooldown Manager's headers stay grey after a layout refresh, and its dropdowns and Undo are themed. The keybinding and click binding windows are flat. The help window has its inset. The report's minor-category rows follow the select state. The colour picker's Hash field is themed, and the zone map's opacity window is a flat panel with a dark slider track and a round knob.
- If it fails, paste: a screenshot and `/vg errors`.

### 33.29 Combat log, death recap, Cooldown alerts, movement pad, Lua error window

- Do: open the combat log and use its filter arrow and progress bar. Open the death recap (or wait for a death). Trigger a Cooldown Manager sound alert and a group buff visual alert. Click the movement pad's arrows. Run `/run error("test")` to open the Lua error window, then page and scroll it, and close it.
- Expect: the death recap box, its divider and its Unavailable line are themed. The combat log's filter arrow and progress bar are themed. The alert dialogs are themed. A clicked movement direction lights and unlights, and dragging and locking still work. The Lua error window pages, scrolls and closes.
- If it fails, paste: a screenshot and `/vg errors`.

### 33.30 Vanguard buttons and far-left actions

- Do: in `/vg`, press Create, Save and Reload now, and hover and press one. Look at Delete and Copy here on a profile. Abandon a quest from the quest log and say Goodbye in a quest dialog. Open a question such as Delete profile or Clear recent. Change the Text size to 130% and look at a dropdown's caption.
- Expect: primary buttons hover to a lighter accent and press a shade darker. Delete and Copy keep a plain look with a red label. Abandon and Goodbye sit alone at the far left. A question's Yes is the primary, and a destructive question shows a danger button. A long caption wraps left of its column.
- If it fails, paste: a screenshot and `/vg errors`.

### 33.31 Keys: Tab focus, Enter, sliders, menus, search

- Do: run `/vg setup`, then Tab through the wizard to Skip setup, Back and Next, and press Enter on Next. Open a question such as Delete profile, press Tab and Space. Open the Font menu and press Escape, then open it again and click outside it. In `/vg`, Tab to a slider and press Left and Right. In the options search, type `vermilion` and press Enter, and clear the box with its glyph. Type in an edit box.
- Expect: the focus ring moves through the choices, Skip, Back and Next. Space presses a focused button, and Enter on Next advances. On a danger question Enter does nothing unless a button has focus. Escape closes the Font menu and leaves the options window open, and a click outside closes it. Left and Right step a focused slider. The search jumps to the Safer colours note without an error, and its clear glyph empties the box. An edit box border turns accent while you type. A menu with more than 16 rows (Bar texture with shared textures) shows a thumb.
- If it fails, paste: a screenshot and `/vg errors`.

### 33.32 Spacing in the Vanguard windows

- Do: compare What's new, the quest log's text and rewards, the quest dialog, an export dialog with text, the options nav groups, the unlock popover's footer, the minimap button drawer and the raid tools bar. Look for even edges.
- Expect: the gaps sit on the same scale everywhere. The unlock popover's Done and Reset sit 4 px further in than before. Nothing else shifts.
- If it fails, paste: a screenshot of the window that looks wrong.

### 33.33 Group board, Mail tools, dropdowns over dialogs

- Do: open the group board and read its note and hint. Open Mail tools' card. Look at group threat, rolls and the officer roster with a 12-letter name. Open the feedback form's Part of Vanguard dropdown, and the auction filters' Quality dropdown.
- Expect: the group board's note and hint do not overlap, and the hint fits one line. Mail tools' rows, Take button and preset hint fit the 270-wide card. A long name next to its figure still reads. Both dropdowns open over their dialog, not behind it.
- If it fails, paste: a screenshot and `/vg errors`.

### 33.34 [Combat] Menus and the keyboard focus

- Do: open a dropdown menu, then start a fight. Separately, open the setup wizard or a question dialog, Tab to a button, start a fight, end it, and press Tab again.
- Expect: the menu closes when the fight starts, and the first click after it is not swallowed. The window gives up the keyboard in combat and takes it back after the fight.
- If it fails, paste: `/vg errors`, and the combat log if it shows an error.

### 33.35 [Combat] Enter and movement with a question open

- Do: open a question dialog, then start a fight with it open. Press Enter, then hold the movement keys.
- Expect: Enter does nothing in combat, and the movement keys still work with the question open.
- If it fails, paste: `/vg errors`.

### 33.36 [Combat] Switch knobs and slider thumbs

- Do: in combat, toggle a switch. Drag a slider in combat, then drag one out of combat.
- Expect: in combat the knob moves at once with no glide, and dragging has no lag.
- If it fails, paste: a screenshot and `/vg errors`.

### 33.37 [Combat] Edit Mode, quick keybinding, Raid tab

- Do: open Edit Mode and the quick keybind window out of combat, then close them. Open the Raid tab in a group, start a fight with it open, end the fight, and use the member buttons. If the game lets you open Edit Mode in a fight, do that too.
- Expect: no taint error. The layouts and checks look as in 33.27 and 33.28. The member buttons work after the fight.
- If it fails, paste: `/vg errors` and the exact error line.

### 33.38 [Combat] Accent change with a hidden dispel debuff badge

- Do: with a debuff badge coloured from a hidden dispel type on screen, change the accent colour.
- Expect: no error in `/vg errors`. This is the probe the in-game record still needs.
- If it fails, paste: `/vg errors`.

### 33.39 Chat size and background

- Do: with a fresh profile, look at the main chat window over a bright area (snow, desert) and over a dark one. Open `/vg` → Chat and cycle Chat background strength through Light, Medium and Dark, then untick Chat background. Look at the tabs and the Copy button. Under Chat, cycle Chat text fades to After 10 seconds, say something and wait; then Never.
- Expect: the window is 188 tall and 416 wide on a 1080p screen at setup's 80 % scale (524 wide at 1920 units; 372 x 132 on a small screen), starting 40 units in and 32 up from the screen's left edge so the side buttons' column fits between the edge and the panel, its panel ending a little short of the player frame's left edge, and the pet frame now sits over the player frame's right end (a profile that already sized chat keeps its size, except one still at 0.7.0's 500 x 154 or 420 x 154 or the small 372 x 144, which is set to the new first size once). One crisp rounded panel with a dark fill sits behind the text, the scroll bar and the tab bar (no soft fade at its edges), the text reads over bright ground at Medium (each line has a thin dark shadow down and to the right, and a little more air between lines than the game's chat), the strength follows the setting at once, and unticking Chat background (reload) swaps the panel for a soft dark band with no border: clear at the window's left edge, solid behind the lines, thinning out across the right quarter or so, with the tab bar, its rule and the Find and Copy tiles still there. With Soft shadows under frames ticked (General → Look; reload), a small soft shadow sits evenly round the panel, no wider than an action button's. Tab names show in full (General, not Gene…) the Copy tile sits at the right end of the tab bar with the Find tile left of it, and the scroll bar on the right is a slim thumb inside the panel with no boxed arrows (the scroll-to-bottom glyph still shows when scrolled up). Tab names are readable. Cycle Chat window size through Larger and Largest: the window resizes at once. On a 4K screen, switching Pixel-perfect scale on (General → Look, no setup) keeps the UI and chat about 1080p's size, not half of it. At After 10 seconds your line fades out about ten seconds after it arrived, over about half a second; at Never it stays; by default (After 60 seconds) lines go after a minute. [Needs in game: that Never really stops the client's own line fade, and that the game does not put its own fade time back on a window after a font size change.]
- If it fails, paste: a screenshot over bright ground and `/vg errors`.

### 33.40 Options window: reload tags, search list, page reset, Modules groups

- Do: open `/vg` → General. Look at Safer colours and Pixel-perfect scale, and point at Safer colours. Type "colour blind" in the search box, then "font size", then "changed". Click a result. Open Chat, untick "Copy button in the chat's tab bar", press Reset this page and answer Reset. Open Modules and cycle Show through On and Off. At Text size 70 % and 130 % (General), check the search list and the tags.
- Expect: Safer colours has a small grey "reload" tag after its caption and no "(reload)" in the caption; Pixel-perfect scale has none; pointing at Safer colours says "Takes effect after /reload." The search list opens under the box, right-aligned with it, over the page: "colour blind" lists Safer colours (General), "font size" lists Text size, "changed" lists what you changed; a click opens that page with the row marked and the list closes; a search with no match says "No setting matches." Reset this page is greyed until something on the page differs from its default, asks, and puts the box back. Modules shows a tab for each name in the list on the left, with Show above them; Show: Off lists only the modules you turned off. No caption or tag overlaps a switch, slider or dropdown at either text size.
- If it fails, paste: a screenshot of the row, the list or the page and `/vg errors`.

### 33.41 Tagged mob marks

- Do: stand near an untouched hostile mob and target it. Pull it (or hit it with a ranged attack). Then target a mob another player is fighting that you have not touched, and, if you can, join that player's group while it fights (then leave). Target an enemy player's pet in a fight if you can (a duel partner's pet or demon). Open `/vg` → Nameplates and untick "Tag marks", then `/vg` → Unit frames and untick "Tag mark on your target".
- Expect: no mark on the untouched mob, and its bar in its usual colour; a small green check left of the level on its nameplate and next to the classification diamond on the target frame once it is fighting you (within a moment of the first hit), its bar in its usual (threat) colour; a small grey X in the same places on the other player's mob, and its nameplate bar grey; when you join that player's group the X turns into the check (and the bar loses its grey) on the plate and the target frame together, and back when you leave; no mark on a player's pet or demon. Both switches take the marks off at once, and the grey bar goes back to its usual colour. [Needs in game: whether `UnitIsTapDenied` answers true for a mob another group tagged, whether `UNIT_FLAGS` or `UNIT_FACTION` fires when it changes so the marks follow within a moment (`/etrace` filtered to both and UNIT_THREAT_LIST_UPDATE), and what a mob that only fights your pet shows.]
- If it fails, paste: a screenshot of the target frame and plate, and `/vg errors`.

### 33.42 Chat tabs always visible and the stacked side buttons

- Do: with two chat tabs, move the mouse away from the chat and wait a few seconds; then untick `/vg` → Chat → Keep chat tabs visible, wait again, and tick it back. Tick Hide the tab bar until hovered (under Chat), move the mouse away for five seconds, bring it back over the chat, then away again while a friend says something into the other tab; untick it. Look at the column of buttons beside the chat, with voice chat on and off (Options → Voice), and when a Quick Join toast shows.
- Expect: both tabs stay at full strength with the mouse away; with Hide the tab bar ticked, the bar's rule and the Find and Copy tiles fade away about four seconds after the mouse leaves the chat and the tabs go with them (the tabs at the game's own pace), all back the moment the mouse is over the chat again, and the bar stays while the other tab flashes; unticked, the bar is back at once and stays; unticked, the tab you are not reading dims after a moment but stays readable (about 60 %, not the game's near-invisible 20 %), comes to full under the mouse, and the ticked switch brings it back at once; the side buttons stack down from the tab bar's top (chat menu, Quick Join, voice channel, deafen, mute, text to speech, each only when the client shows it), a tile's width apart, and close up when the voice buttons go; a Quick Join toast leaves the stack where it was. `/vg errors` is empty.
- If it fails, paste: a screenshot of the chat's left column and tab bar, and `/vg errors`.

### 33.43 Dropdown menus near the bottom, the French key prompt, the options search hint

- Do: on a small screen (1024x768 or a window about 835 units tall), open `/vg` → General and click the Panel texture dropdown near the bottom of the page, then one higher up the page; click the first one again. Set the game to French (frFR), open `/vg` → Click casting, click Add key. Still in French, set General → Text size to 115 % and then 130 % and look at the search box in the options header.
- Expect: the low dropdown's menu opens above it (its bottom edge on the dropdown's top), scrolls as before, never covers the dropdown's own value, and a second click on the dropdown closes it; the higher one opens below as before. The Add key button reads "Touche, clic ou molette…" in full while it waits. The search box shows "Rechercher dans les réglages" cut short with an ellipsis if it does not fit, never past the box's right edge or over the profile picker.
- If it fails, paste: a screenshot of the menu, the button or the header and `/vg errors`.

### 33.44 Trade windows in a long language, and the Instance prep card at the top

- Do: set the game's language to German, Russian or French (or run a client in one). Open your combined bag; open the auction house on the Posting tab with an item dropped on the sell card, then the Lists tab (after a scan, so the button counts down); open a mailbox with Mail tools on. Then, at the largest UI scale, add a dozen Keep-stocked items you lack (`/vg stock <itemID> 10`) and type `/vg prep`.
- Expect: the bag's Sort button, the sell card's Post, Stop, Skip and Max buttons, the Restock button on the Lists toolbar, the scan button's countdown and each mail row's Take button show their whole label (the search box beside Sort is a little narrower; the guide's four steps follow one another with a gap, none over the next). The Instance prep card's title and close button stay on the screen however long the list grows: the card slides down from the top edge instead. [Needs in-game check: all of it, and whether the clamp moves the card down.] The + Add button in the mail panel's bottom row is checked in 33.58.
- If it fails, paste: a screenshot of the button or card, the game's language, and `/vg errors`.

### 33.45 HUD spacing: swing timer, hunter pet, bar 5, rolls, meter title

- Do: as a warrior, rogue or hunter, switch on a 4th stacked action bar (bar 6) under `/vg` → Action bars, swing at a mob, and look at the swing rows against your cast bar and bar 1. As a hunter with a pet and the pet's happiness glyph on, look at the pet frame's health text. Turn on bars 4 and 5 at button size 46 or 48. Make the Vanguard meter 200 wide (`/vg unlock`, right-click its handle, or General → Layout) and make a roll in a group (`/roll 1000`) so the roll tracker shows. If you play in German or French, open `/vg lfg`, `/vg keybind` and look at a vehicle exit button; with Numbers set to always on the XP and reputation bars, raise Text size to 130% and watch a long faction name.
- Expect: the swing rows sit just over the cast bar, above bar 1, with the 4th bar on; the pet's health text ends left of the mood glyph; bar 5 is a column clear of bar 4; the meter title ends in "..." before Report and Reset; a roll's name ends in "..." before its figures and never draws over them; the group board's hint wraps inside the window; the keybind banner shows its whole last sentence; the vehicle exit label stays inside its button; the XP text stays in the bar's left half and the reputation text in its right half; and, on a German client, say whether "Fehlgeschlagen" is cut on a failed pet cast (no change was made for it: it needs this look first).
- If it fails, paste: a screenshot of the part and `/vg errors`.

### 33.46 Discord and X links on the Feedback page

- Do: open `/vg` → Feedback and scroll to the Community card. Click Copy Discord invite, press Ctrl+C, close the box and paste into a browser's address bar; then do the same with Copy X link. Look at the card once more in German or Russian.
- Expect: the card's line names @WowVanguardUI on X; each button opens the copy box with its address selected (`https://discord.gg/8ChnJfyww`, then `https://x.com/WowVanguardUI`), the box's title says to press Ctrl+C and paste into the browser, and the pasted invite opens the Vanguard server; in the long language both button labels fit. `/vg errors` is empty.
- If it fails, paste: a screenshot of the card or the box, and `/vg errors`.

### 33.47 Narrow screens: adapted default spots and setup's Fit

- Do: on a 4:3 or 5:4 screen, or a 1024x768 window, with the game's UI scale at 100 % and a fresh profile, look at the frames around your character with a target that has a target, at your buffs with a dozen of them on, at Boss timers and the talking head in `/vg unlock`, and (in a party, Party pets and targets on under Unit frames) at the party pets column with the UI scale at 115 %. Then run `/vg setup` and go to the Screen step. On a 16:9 screen at 100 % or below, look at the same frames.
- Expect: on the narrow screen the target of target sits just above the target's cast bar at the target's inner end, on the screen and clear of the tooltip corner; your buffs wrap in fewer columns (five on a 1024-wide canvas) and leave the main tanks' spot clear; the Boss timers handle sits left of the quest tracker; the talking head's handle is clear of the minimap; at 115 % the party pets column sits right of the party column with its top on the screen. The Screen step shows "Fit my screen: UI scale N%  ·  suggested" just above Keep (90 % on 16:10, 75 % on 4:3, 70 % on 5:4); picking it and finishing sets the game's UI Scale slider there and changes no button, tile or text size. On the 16:9 screen every frame is where it was before and there is no Fit choice. [Needs in game: all of it, the spots at the real UI scale.]
- If it fails, paste: a screenshot of the HUD and the Screen step, your resolution and UI scale, and `/vg errors`.

### 33.48 Frames kept on the screen, and chat dragged to an edge

- Do: `/vg unlock`, drag your player frame against the right edge and lock; set the game's UI scale from 65 % to 115 % (or load a profile saved on an ultrawide screen on a narrower one). Then `/vg unlock` and drag the chat handle hard against the left edge, then the top-right corner, and lock.
- Expect: the player frame stays wholly on the screen after the scale change, and in unlock mode its handle sits over it. The chat handle stops short of each edge: with the chat on the left edge its column of side buttons is still on the screen; in the top-right corner the tab bar and its Copy and Find tiles are under the screen's top, the scroll column inside the right edge, and the edit box (press Enter) on the screen. [Needs in game: whether the client's clamp keeps protected frames on the screen, and that SetClampRectInsets grows the chat handle's clamp in the direction used (negative left and bottom, positive right and top).]
- If it fails, paste: a screenshot with the handles showing, `/vg frame ChatFrame1` and `/vg errors`.

### 33.49 Raid mark on the short frames

- Do: in a group, mark your target's target and your pet (or a boss) with a raid target icon (Raid target icons on, under Raid frames), with long names on them.
- Expect: on the target of target, pet and boss frames the mark sits a little higher than on the player and target frames, its bottom just over the top of the name, which stays readable; on the target, player and focus frames it is centred on the top edge as before. [Needs in game: the name's real height against the lifted mark.]
- If it fails, paste: a screenshot of the frames and `/vg errors`.

### 33.50 Raid grid on a narrow screen, and the status on a big grid

- Do: in a raid of 25 or 40 (or `/vg preview 40`) with the raid frames at their default spot (`/vg reset raid` first), on a 5:4 or 4:3 screen, or at a UI scale that makes the UI narrower than 1296 units (the game's Options -> Graphics -> UI Scale, about 110% on a 1080p screen). Have a roll going (`/roll 1000` in a group) so the roll tracker shows at the left edge. Then look at a tile whose player is offline or dead, and at one with a big missing-health figure.
- Expect: the grid starts right of the roll tracker (its left edge 148 units in from the screen's edge) and ends on the screen; on a screen 1296 units wide or more it is where it always was, left of the middle. The tile's status (Offline, Dead, Ghost or the missing health, such as -12000) sits at the right of the name row on one line; it is not cut on English text, and a longer translation ends in "..." rather than wrapping down into the buff icons. [Needs in-game check: all of it, and how "Offline" at 40 players looks against the name.]
- If it fails, paste: a screenshot of the grid and `/vg frame raid deep`.

### 33.51 Vanguard meter on a narrow screen

- Do: on a screen narrower than about 1840 UI units (1920 x 1080 at the game's UI scale 100% is 1366 units wide; a 4:3 monitor is narrower), switch the meter on (`/vg meter on`) with the Action bars on and the game's own meter off, then fight a target dummy or look at the empty panel.
- Expect: the panel sits at the bottom right, 16 in from the right edge and above the bags and menu bar, where the game's own meter sits; it does not cover bars 1 to 3. On a wider screen (a 2560 x 1440 monitor at 100%) it sits where it always did, left of the bags and menu bar. [Needs in-game check: the panel's top against the tooltip corner and the quest tracker on a 1365-wide screen.]
- If it fails, paste: a screenshot of the corner and `/vg frame Vanguard_Meter`.

### 33.52 Raid roster in a 40-player raid on a short screen

- Do: in a raid of 40 on a screen 768 units tall or less (1920 x 1080 at the game's UI scale 100% is 768 tall), open the roster (`/vg` → Raid frames → Show or hide the roster).
- Expect: the panel ends above the bottom edge of the screen and its last line reads "+3 more" (or the number of members it had no room for); on a taller screen every member is listed with no count line. [Needs in-game check: the count at your screen's height, and the panel against the roll tracker at the left edge, which it still overlaps.]
- If it fails, paste: a screenshot and `/vg frame Vanguard_RaidRoster`.

### 33.53 Group threat panel on a narrow screen

- Do: switch Group threat on (`/vg` -> Unit frames; no reload), join a group (or a raid of 25 or 40 and a hostile target), on a screen narrower than 1365 UI units (a 4:3 or 5:4 monitor, or a UI scale above about 1.07 on 1080p).
- Expect: the panel sits at the right, left of the minimap and under your buffs, clear of the raid grid; on a wider screen it is at the top left, as before. [Needs in-game check: the panel against the quest tracker and your buffs, and, on a 1365-wide screen with the "Like the game's" layout, whether it still covers the party tiles (it does not move there).]
- If it fails, paste: a screenshot and `/vg frame Vanguard_GroupThreat`.

### 33.54 A full sectioned bag on a short screen, and the crafting cost panel on a narrow one

- Do: raise the game's UI scale to 115% (or use a 4:3 monitor) so the screen is about 668 UI units tall, carry a nearly full set of large bags (16 + 4 x 18 slots) with Combined bag in sections on and Drag game windows by their title bar off, and open the bag. Then open a profession window with the Auction helper on and pick a recipe on a screen narrower than about 1020 UI units (5:4 or 4:3, or UI scale above 1.07).
- Expect: the bag's title, search box, Sort and close button are all on the screen, the bag sitting lower than usual if it must. The Crafting cost panel is left of the profession window (its right edge against the window's left edge) when there is no room at the right; on a wide screen it is still at the right, past the side tabs. [Needs in-game check: both, and whether the game already kept the bag on the screen before the clamp; the real profession window's width decides where the panel flips.]
- If it fails, paste: a screenshot, `/vg frame ContainerFrameCombinedBags`, `/vg frame Vanguard_CraftingPanel`.

### 33.55 Options: the own-switch note, wide choices and capital headings

- Do: set the game to Russian, French, Spanish or Portuguese (or run a client in one). Open `/vg` → Modules, switch on a module that has a switch of its own inside (the meter, mail tools, chat history) and leave that inner switch off, then point at the module's row. Open `/vg` → Chat and General → Tools and look at the choices with long values ("Class-colored names" in French, "Vanguard look" in Spanish). In German or Russian, open the bags with section headers on.
- Expect: the note beside the module's name ("On, but its own switch is off (...)") stays on one line and ends a gap short of the module's switch, shrinking a little or ending in "..." when the name is long; pointing at the row shows the note in full as the tooltip's second line. A choice row's dropdown is wider than 200 when its longest choice needs it, its caption still on one line beside it, and shows its whole value. The bag headers are capitals throughout (German "QUESTGEGENSTÄNDE", Russian "ПРЕДМЕТЫ ДЛЯ ЗАДАНИЙ"), not capitals with a lower case letter inside or lower case. [Needs in-game check: the real client's ellipsis on the note, the dropdown widths and the Cyrillic capitals in the theme font.]
- If it fails, paste: a screenshot of the row or header, the game's language, and `/vg errors`.

### 33.56 Quest log tooltip, a tall quest in the compact tracker, and the arrow's Pin button

- Do: open the quest log (`L`) and point at a quest with a long title in the list, then start a fight and point at another. Watch a quest with nine or more objective lines (a Legacy challenge, or a recipe with many reagents) with the tracker not expanded. Shift-click a quest in the tracker so the arrow is held (Pin showing), in Italian or French if you can.
- Expect: pointing at a list line shows a tooltip with the whole title (none in a fight). The tall quest shows in the tracker with as many lines as fit its room instead of only "+1 more"; its tooltip has every line. With the arrow held, the Pin button sits in the panel's top right, the quest title stops short of it, and the distance line below keeps the full width ("Consegna · 1240 m, nessuna direzione" with no "..."), the pin tile clear of it. [Needs in-game check: the tall quest's cut, the pin tile's corner and the distance line's width.]
- If it fails, paste: a screenshot of the log, tracker or arrow, and `/vg errors`.

### 33.57 Status chip beside the player frame

- Do: tick the status chip under `/vg` → Unit frames (reload), switch on Instance prep's buff checks, have a pet out (or a hunter, warlock or druid) and be missing several buffs so the chip reads "Missing: ... +3"; try it at 1920x1080 and on a narrow window about 1024 wide.
- Expect: the chip sits just left of the player frame, level with it, clear of the pet frame, its cast bar and the combo points above the frame; it stays on the screen on a narrow window (it may then overlap the player frame's left end). [Needs in-game check: where it sits against the chat frame's default spot, and the narrow window.]
- If it fails, paste: a screenshot with `/vg frame Vanguard_StatusChip deep` and `/vg errors`.

### 33.58 Auction toolbars and lists in a long language, and the mail panel's + Add

- Do: set the game's language to German, Russian or Portuguese. Open the auction house on the Posting tab and look at the Your auctions toolbar (after Check undercuts, so its heading reads like "Your auctions 12 · 3 undercut"); open the Lists tab and look at the pane's buttons, then right-click a list item → Filters... and look at the Quality row. Open a mailbox with Mail tools on and look at + Add with no, one, two and three presets.
- Expect: Check undercuts and Cancel next undercut are each as wide as their labels, never cut; the count in the heading ("12 · 3 undercut") takes the room they leave, shrinking and ending in "..." in a long language, never over a button; the Lists pane's six buttons are two to a row in three rows and show Umbenennen, Переименовать and Копировать whole; the pane lists two fewer entries than before; the filter dialog is a little wider and "Quality" is one line beside its dropdown; + Add shows its whole label in every place along the mail panel's bottom (the preset buttons are a little narrower) and stays inside the panel. [Needs in-game check: all of it.]
- If it fails, paste: a screenshot of the toolbar, pane, dialog or panel, the game's language, and `/vg errors`.

### 33.59 A held primary button darkens

- Do: find a primary (brass) button (the options footer's Reload now once a change waits for a reload, or a question's Yes), put the mouse on it and hold the left button down without letting go; then move off and let go.
- Expect: while held, the brass button darkens by a visible shade (not only a label that sinks a pixel), and it goes back to normal on release. [Needs in-game check: the client decides the draw order of textures on one layer; the press shade now has a layer of its own above the fill and the hover.]
- If it fails, paste: a screenshot of the held button and `/vg errors`.

### 33.60 The character pane's side tabs when dragged to the right edge

- Do: open the character pane (`C`), drag it by its title bar as far right as it goes, and look at the column of mode tabs (Character, Reputation, Skills) at its right side; then drag it to the other edges. Try the inspect window, a Communities, Professions or Guild bank window the same way.
- Expect: the pane stops with its whole tab column on the screen (the panel border and the tabs under it too); dragged back, nothing is lost. [Needs in-game check: whether the real client clamps by these insets, and how far the other windows' side tabs reach; only the character pane is covered so far, the others wait for their widths.]
- If it fails, paste: a screenshot with the pane at the edge, `/vg frame CharacterFrame deep`, and `/vg errors`.

### 33.61 Options: the own-switch note sits on the module name's line

- Do: open `/vg` → Modules, switch on a module that has a switch of its own inside (Party pets and targets, Group threat, Chat history) and leave that inner switch off, in any language, and look at where the note sits in the row.
- Expect: the note ("On, but its own switch is off (...)") is on the same line as the module's name, just after the name (or its "Reload to apply" tag), and the description stays free under it, never covered. [Needs in-game check: which of its two anchors the real client honours; the harness always follows the left one.]
- If it fails, paste: a screenshot of the row, the game's language, and `/vg errors`.

### 33.62 Cooldown numbers on the smallest action bar buttons

- Do: set the action bar button size to 24 (`/vg` → Action bars), put a spell with a long cooldown (over 10 minutes) on bar 1, use it, and look at the number on the button; then set the button size to 36 and look again.
- Expect: at 24 the number is the small bold size and stays inside the icon, even as "10m"; at 36 it is the larger size as before. [Needs in-game check: the client draws the number itself.]
- If it fails, paste: a screenshot of the button at 24, the game's "Show numbers for cooldowns" setting, and `/vg errors`.

### 33.63 Pet, stance and extra button texts in the theme font

- Do: on a class with a pet bar or stances (hunter, warlock, druid, warrior), bind a key to a pet or stance button and look at its key name and, with an auto-cast or stacking ability, its count; compare with bar 1's key names. Then change into another form or call and dismiss the pet.
- Expect: the key names and counts on the pet and stance buttons use the same small font and colours as the action bar buttons and keep them after the pet or the form changes. [Needs in-game check: the game may put its own font back when the bar updates; if so say which bar.]
- If it fails, paste: a screenshot of the pet or stance bar next to bar 1, and `/vg errors`.

### 33.64 Minimap button drawer ring

- Do: with two or three addons that add a minimap button (the kind a LibDBIcon addon makes), look at the drawer opened from the "..." button on the map's edge, before and after this change if you can.
- Expect: each button sits in its own cell with its round ring centred on its icon and not hanging into the next cell; four buttons to a row. [Needs in-game check: the harness has no LibDBIcon.]
- If it fails, paste: a screenshot of the open drawer and the names of the addons whose buttons are in it.

### 33.65 Unlock handles of scaled frames

- Do: `/vg unlock`, right-click the XP bar's handle and set its Scale to 50%, then the player frame's to 200%; read their labels and drag each handle to a new spot and drop it; then `/vg lock`.
- Expect: every handle label is the same size as the others' whatever the frame's Scale; the 50% bar's handle is at least 40 wide and 14 tall, easy to grab, and sits over the bar; each frame lands where its handle was dropped. [Needs in-game check: the drag maths changed.]
- If it fails, paste: `/vg frame Vanguard_xpbar deep` and `/vg frame Vanguard_player deep` before and after the drag, and `/vg errors`.

### 33.66 The position popover keeps off its own handle

- Do: `/vg unlock`, right-click the handles of the minimap, the info strip and the quest tracker (the frames at the right edge), then of the chat window and a frame in the middle of the screen.
- Expect: for a frame near the right edge the popover opens to the left of its handle, not over it, and its handle stays visible while you type in X and Y; for a frame with room on its right it opens to the right as before. [Needs in-game check: the client keeps the popover on screen.]
- If it fails, paste: a screenshot with the popover open and the frame's name.

### 33.67 Default spots after a UI scale change

- Do: leave every frame at its default spot, then in the game's Video settings (or `/vg setup`'s screen step with Fit) change the UI Scale so the screen turns narrower (for example from 1920x1080 to a 1229 wide canvas), without reloading; look at the target of target, the Vanguard meter (if on) and the group threat panel (if on), then do `/reload` and compare.
- Expect: those frames move to the narrower screen's default spots at once, where they sit after the reload (your buffs keep their row length until the reload); a frame you dragged does not move to a default. [Needs in-game check: the client's own scale events.]
- If it fails, paste: `/vg frame Vanguard_targettarget` before and after the change and after the reload, and `/vg errors`.

### 33.68 Raid tile edges after the grid changes size

- Do: with Raid frames on (or `/vg preview 25`), step the group or the preview from 25 to 40 players at the same spot, at a UI scale other than 1 (and at 1), and look at the edges of a tile with a zoomed screenshot.
- Expect: the tile's one-pixel border and the one-pixel inset of the health bar inside it stay one sharp line each, the same thickness at 25 and at 40 players; none is blurred, doubled or missing. [Needs in-game check: whether a fractional edge blurs or drops a line is for the real client.]
- If it fails, paste: a zoomed screenshot, the group size, the UI scale, and `/vg errors`.

### 33.69 Incoming heals over the mana strip

- Do: in a raid with power bars on the raid tiles, have a healer cast on a member who has a mana bar (and, if you can, a shield on them), and look at that tile's bottom edge while the heal is incoming.
- Expect: the thin power strip along the bottom of the tile keeps its own colour for its whole width; the heal and shield tints end above it and never cover or tint it. [Needs in-game check: draw order between sibling frames is the client's.]
- If it fails, paste: a zoomed screenshot of the tile and `/vg errors`.

### 33.70 Chat handles at the screen's edges

- Do: `/vg unlock`, drag the chat handle against the bottom edge, then into the bottom-right corner and `/reload`. Turn on Chat → Movers for floating windows (reload), pull the Combat Log (or a Loot window) out of the dock, and drag its handle to the top-left corner.
- Expect: at the bottom edge the handle stops with the edit box's bottom on the screen's edge (press Enter to see it); parked at the right, the side buttons the game moves to the right of the window stay in view after the reload; a floating window's tab bar (and the Combat Log's filter strip above it) and its minimize tile stay on the screen at the top and left edges. [Needs in-game check: that the handle stops there, in the direction the insets use (negative left and bottom, positive right and top).]
- If it fails, paste: a screenshot with the handle at the edge, and `/vg errors`.

### 33.71 Chat tabs: label font, and the dock's overflow arrow and list

- Do: set Text size to 130% (then back to 100%) and look at the chat's tab names against the chat lines; hover and click each tab. Then dock enough tabs (Combat Log, Trade, LFG, Loot, a whisper) that the bar cannot hold them all, look at the arrow at the bar's right end, and click it.
- Expect: the tab names are in the same face as the chat lines and grow with Text size, and stay that way after a hover or a click. The overflow arrow is the theme's small down-arrow tile at the dock's right end, level with the tabs (not the game's gold arrow), and its list is a themed box with the theme's font on its rows. [Needs in-game check: whether a tab's label drops back to the game's face when the button repaints; the glyph's fit on the 16-unit arrow; the list's rows and highlight, and that its rows are the buttons the code finds.]
- If it fails, paste: a screenshot of the bar at 100% and 130% Text size and of the open overflow list, and `/vg errors`.

### 33.72 Chat Copy and Find tiles on every docked tab

- Do: with General docked, click the Combat Log tab, then Trade (or a whisper tab), then General again. Hover the tiles at the bar's right end and click Copy on a tab other than General.
- Expect: Copy and Find stay in the bar's right end on every tab, the tabs end before them, and the Copy window is titled with the shown tab's name ("Copy Trade (Ctrl+C)"). [Needs in-game check: that the tiles show on the other tabs' bars and are not drawn under them.]
- If it fails, paste: a screenshot of the bar on the Combat Log tab, and `/vg errors`.

### 33.73 Expanded quest tracker over the bags and menu strip

- Do: watch seven or more quests (two or more objectives each), click the tracker's "+N more" to expand it, with the menu strip (bags and micro menu) shown, at 1365x768 and at 1920x1080; also on a window about 835 wide.
- Expect: the last quest and the "Show fewer" button end above the menu strip's top (and above action bars 1 to 3 on the narrow window), none drawn under the bags or the micro buttons, and clicking "Show fewer" works; hide the strip (Menu strip off) and the list runs lower again. [Needs in-game check: the real micro menu's width and that no menu button covers the "Show fewer" line.]
- If it fails, paste: a screenshot of the tracker and strip, and `/vg errors`.

### 33.74 Quest arrow: title over the distance at larger Text sizes

- Do: with the quest arrow showing, look at it at Text size 100%, 125% and 150%, pinned (Shift-click a quest in the tracker) and free.
- Expect: the quest title stands on the panel's middle line and the distance line hangs under it, with a clear gap at every size and both inside the panel; pinned, the title still stops short of the Pin button. [Needs in-game check: whether the two lines were already drawn over each other at 100% before this change, and how they sit now.]
- If it fails, paste: a screenshot of the arrow at 100% and 150%, and `/vg errors`.

### 33.75 Quest-start map pins' edge at each zoom

- Do: with quest-start pins showing (Quest guidance on), open the world map windowed, then maximized, then zoom in and out on a zone with several pins.
- Expect: each pin's gold "!" sits on a small square whose edge stays one crisp pixel at every zoom, the same size throughout. [Needs in-game check: the client's real canvas scales and how the edge looks at them.]
- If it fails, paste: a screenshot of the pins zoomed in and out, and `/vg errors`.

### 33.76 Scroll lists' soft edges over a panel texture

- Do: General → Look → Panel texture "Carved stone" (then "Fine grain"); open the options window on a long page and scroll it a little down, then look at the strip under the header and over the bottom edge; do the same in What's new and the quest log.
- Expect: the fade at each scrolled end blends into the window; no plainer, darker, untextured band about 24 units tall stands out from the textured panel beside it. [Needs in-game check: the harness can't composite alpha. If the band shows clearly, turn the soft edges off while a texture is drawn (B1-9 option a).]
- If it fails, paste: a screenshot of the options window scrolled, with the texture name, and `/vg errors`.

### 33.77 Meter on: target of target, tooltip corner and quest tracker at 1365 to 1833 wide

- Do: turn the Vanguard meter on (`/vg meter on`) at 1365x768, then at 1920x1080 at UI scale 1 (1440 wide or 1600 wide if you have it), with a target and a target of target, a quest tracker with a few quests, and a unit tooltip showing in its corner; turn the meter off and on again.
- Expect: under 1838 wide target of target sits over the target's cast bar and the meter (bottom right, above the bags and menu bar) does not cover it; with the meter off target of target goes back to its spot outside the target at 1600 and wider. [Needs in-game check: the meter still meets the tooltip corner and the foot of the quest tracker at 1365 (the harness measured only target of target); say which draws on top.]
- If it fails, paste: a screenshot at 1365x768 with the meter on, and `/vg errors`.

### 33.78 Shaman totems above the player frame, chat tiles clickable

- Do: on a shaman with Class bars on, at 1365x768 (or 1440x900) with the default chat, drop a totem or two, then click the chat's Find and Copy tiles at the right end of its tab bar, and right-click a totem to destroy it.
- Expect: the totem row stands just above the player frame, over its left half, clear of the chat's tab bar and the Find and Copy tiles; both tiles open on a click and the right-click still destroys a totem; the cast bar, raid mark and pet frame are not covered by the row. [Needs in-game check: that nothing of the real client (the player's raid mark, the lifted cast bar) meets the row, and the Versus deck's top border.]
- If it fails, paste: a screenshot of the player frame and chat with totems down, and `/vg errors`.

### 33.79 Aura icons: timer at the bottom, stack count top right, smaller type badge

- Do: get a Magic, Curse, Disease or Poison debuff on yourself with timers on (the default for your own debuffs) and look at its icon; then look at a stacking debuff (Sunder Armor x5) on an enemy nameplate target at Text size 100% and 130%; also a buff with a timer on your player frame's row.
- Expect: the timer digits sit on the icon's bottom edge, the stack count in its top right corner, and the small type letter in the top left corner is unhidden by either; on the 18-unit nameplate icons the count and the timer may still touch at 115% and up. [Needs in-game check: how much of the letter glyph and the digits is readable, and that the fallback icons' countdown numbers (made while in combat) also sit on the bottom edge.]
- If it fails, paste: a screenshot of the icons at Text size 100% and 130%, and `/vg errors`.

### 33.80 Round minimap: info strip and quest tracker under its band

- Do: pick the Classic look (General → Look → Theme variant), reload, and look at the minimap's top right corner on 1365x768 and 1920x1080; then set Minimap shape to Square and reload again.
- Expect: with the round map, the info strip starts below the map's bottom band (the coordinates text sits clear of the durability row) and the quest tracker follows under the strip; with the square map the strip sits right under the map as before. [Needs in-game check: the real round map's bottom band against the strip's first row.]
- If it fails, paste: a screenshot of the minimap and strip, and `/vg errors`.

### 33.81 Loss of control against the talking head on a 768-tall screen

- Do: at 1365x768, get stunned or feared (a duel, a mob) while a talking head line plays (a quest giver's or an event's), and look at where the two panels meet; with `/vg unlock` note which of the loss-of-control and talking head handles is on top.
- Expect: the loss-of-control panel (a little above your character) and the talking head (top left) touch by about 22 units and neither one's text is cut off. Which one draws on top is the thing to report: if the talking head covers the loss-of-control text, raise Loss of control's strata in `Modules/GameAlerts.lua`; if loss of control is already on top, leave it as it is. [Needs in-game check: the draw order of the two game frames, which the harness does not have.]
- If it fails, paste: a screenshot of both panels, which one was on top, and `/vg errors`.

### 33.82 Chat spot: the typing box on screen, a narrower chat on small screens

- Do: with a fresh profile (or `/vg reset chat`), press Enter in the main chat and type a few letters; then `/vg unlock` and drag the chat to the bottom-left corner and the bottom-right corner. On a small screen (1280x800 at the game's UI scale, 1024x768) log in on a new character and look at the chat beside action bar 1.
- Expect: the typing box sits fully on the screen with its text whole, its bottom on the screen's edge; the chat's handle stays on its window at the default spot and stops with the box's bottom on the edge when dragged down; with the chat parked right, the side buttons stay in view after `/reload`. On the small screen the chat is 296 wide at 1229 units and about 320 at 1280, clear of action bar 1; a 1024 wide screen still meets the bars (setup's Fit my screen is the answer). The tab bar is at most as high as before and the pet bar is clear of the panel. [Needs in-game check: the client's clamp of the handle, and that the box is not cut at the bottom.]
- If it fails, paste: `/vg frame ChatFrame1` and a screenshot of the bottom-left corner.

### 33.83 Raid tiles: names, Scale and Opacity

- Do: in a 25 or 40 player raid (or `/vg preview 25` and `/vg preview 40`) look at the tile names and the status text ("Dead", "Offline", missing health). Then `/vg unlock`, select the raid frames' handle and set Scale to 150% and Opacity to 50%; then apply the Healing layout in setup (raid frames 115%).
- Expect: names keep seven or eight letters (a name like Aldren or Brielle is whole), and a long status such as "Offline" ends in "..."; the tiles follow the handle's Scale and Opacity (a party and a 25 grid grow, a raid of 26 to 40 keeps its compact size unless the Scale is below 100%), and the Healing layout's party and 25 grid look larger than before. With the Healing layout and party pets on, the party grid reaches the pets column (move either with unlock). [Needs in-game check: the real font's widths.]
- If it fails, paste: a screenshot of the tiles and `/vg frame Vanguard_Raid`.

### 33.84 Raid target icon on the tile's top edge

- Do: mark a party member with the skull, then a raid member, on a party or 10-man tile at Text size 100%; also mark the group leader.
- Expect: the mark is 10 wide, centered on the tile's top edge like the leader crown and clear of the name, and does not clash with the crown on a marked leader. [Needs in-game check: that the mark reads at 10 units.]
- If it fails, paste: a screenshot of a marked tile.

### 33.85 Meter spell panel beside the meter, over no action bar

- Do: with the meter on, click a meter line at the default spot on a wide screen (1920x1080) and again at 1365x768; then drag the meter to the left edge of the screen and click a line.
- Expect: on the wide screen the panel opens on the meter's right, on the screen and over no action bar; at 1365 wide it opens on the meter's left with its bottom a gap above bar 1; a meter at the left edge opens it on its right. Under 1110 wide the meter itself still meets the right end of bar 1 (setup's Fit my screen is the answer).
- If it fails, paste: a screenshot of the panel and the bars.

### 33.86 Quest dialog with many reward cards

- Do: talk to a quest giver whose quest has a long text and six reward choices (a class or dungeon quest), at 1920x1080 and at a smaller canvas.
- Expect: the dialog is taller than for a quest without cards, grows upward, and the quest text keeps a readable window (more than three lines); on a short screen it stops short of the screen's top and the text scrolls.
- If it fails, paste: a screenshot of the dialog.

### 33.87 Untrack in Portuguese and Russian

- Do: set the game to Portuguese (Brazil) and then Russian, open the quest log (L), select a watched quest.
- Expect: the button reads "Não rastrear" and "Не следить" whole, with nothing cut at the default Text size.
- If it fails, paste: a screenshot of the quest log's buttons.

### 33.88 Posting guide steps wrap at larger Text sizes

- Do: open the auction house on the Posting tab with an item on the Sell card, in German (or French or Russian), and set Text size to 100%, then 115%, 130% and 150% with the card open.
- Expect: at 100% the four steps (1 Item, 2 Preis, 3 Post, 4 Eingestellt) stand in one row; at the larger sizes the step that no longer fits starts a second row at the card's left, nothing runs past the card's right edge, and the line saying what to do next sits under the last row, clear of Your auctions. [Needs in-game check: the real font widths decide at which size each language wraps.]
- If it fails, paste: a screenshot of the Sell card at 130%, and `/vg errors`.

### 33.89 Instance prep card: Buy list in a long language

- Do: set the game's language to Russian, then Spanish or French; carry less than the card asks of a reagent your class needs (with the Auction helper on) and type `/vg prep`.
- Expect: Buy list shows its whole word beside the X, as wide as it needs; the title "Instance prep" in its translation ends before the button, with "..." where it does not fit, and never runs under it. [Needs in-game check: the real font widths of the title and the label.]
- If it fails, paste: a screenshot of the card, and `/vg errors`.

### 33.90 Merchant quantity window: the panel under Stack, Max and the cost line

- Do: at a vendor that sells stackable goods (a reagent or food vendor), with Town and gear, Merchants, "Stack and Max buttons at merchants" on, shift-click an item in the middle of the list, then one at the top and one at the bottom; also try it with the item on the second column.
- Expect: the game's quantity window opens with a dark panel hung from its bottom left holding Stack, Max and the "Max N for <money>" line, all inside the panel and nothing drawn bare over the merchant's rows; the panel covers the clicked row and the one below it (so you cannot click through to them) and closes with the window; shift-clicking an item in your bags shows no panel. [Needs in-game check: where the game puts the window (its bottom left on the clicked item), how much of the list the panel covers, and whether the panel is wide enough for the real window.]
- If it fails, paste: a screenshot with the window open on the middle row, and `/vg errors`.

### 33.91 Options pages in tabs

- Do: open `/vg` → Chat. Click each tab along the top, then press Left and Right a few times. Change "Copy button in the chat's tab bar" on Chat extras, go to General and back to Chat, then close `/vg` and open it again. Open Action bars and Modules (click a few Modules tabs, then set Show to Off). Search "keep chat history" and press Enter. At Text size 130 % and in German or Russian, look at the Action bars and Town and gear tabs.
- Expect: each page shows its name with Reset this page at the right, a row of tabs under it and one card at a time; the clicked tab is raised onto its card and plays the page sound; Left and Right walk the tabs and wrap; Chat extras wears the small accent dot after the change and Chat reopens on the tab shown last; Action bars' ten tabs run onto a second line with nothing cut; on Modules the note and Show stay above the tabs on every tab; the search opens Chat on the Chat history tab with the row marked; no tab name runs past its tab or the window, and the card under the tabs scrolls when it is taller than the window. [Needs in-game check: the real font widths decide where the tabs wrap and whether a long name is cut.]
- If it fails, paste: a screenshot of the page, and `/vg errors`.

### 33.92 Buffs after a /reload during a fight

- Do: with Vanguard's buffs on, start a fight with a training dummy or any mob (get into combat and stay there), type `/reload`, and watch the top right of the screen until you are in the world again. Stay in the fight for a while, look at the buffs and debuffs, then end the fight.
- Expect: for the rest of the fight the game's own buff and debuff frames are still up, and nothing of Vanguard's buff block shows; after the fight ends Vanguard's buffs and debuffs replace them in one step, with none of the game's frames left behind. [Needs in-game check: whether the client reloads you with the combat lockdown on, and whether the game's buff frames come back on their own after the reload.]
- If it fails, paste: a screenshot during the fight and one after it, and `/vg errors`.

### 33.93 Vehicle, possess, override and temporary shapeshift bars on action bar 1

- Do: `/dump C_ActionBar.GetVehicleBarIndex()`, `/dump C_ActionBar.GetOverrideBarIndex()` and `/dump C_ActionBar.GetTempShapeshiftBarIndex()`. As a priest cast Mind Control on a mob, then get into a quest vehicle or get a quest's override bar, then take a quest's temporary shapeshift (a transform that swaps your bar), with action bars 6 and 7 turned on and holding spells.
- Expect: the dumps print 16, 18 and 17; in each state action bar 1 shows and casts the abilities the game gives, not the spells of bar 6 or 7, and your own bar 1 comes back when the state ends; Mind Control (possess) shows the possess abilities on bar 1. [Needs in-game check: the real page numbers, and which page the possess state uses.]
- If it fails, paste: the three dumps, a screenshot of bar 1 in the state, and `/vg errors`.

### 33.94 Click-casting page open during a fight

- Do: open `/vg` → Click casting and leave it open, start a fight, then move the pointer onto the test tile and press a movement key and an action keybind; also click a grid cell or capture a hover key during the fight to open the spell picker and press the same keys.
- Expect: movement and your keybinds keep working while the pointer is on the test tile and while the spell picker is open; the tile and the picker still take clicks; out of the fight the tile and the picker read keys again. [Needs in-game check: that the game gets the keys the tile and the picker would otherwise swallow.]
- If it fails, paste: which control held the keys, and `/vg errors`.

### 33.95 Popups after a Bind-on-Pickup roll, then deleting an item

- Do: type `/console taintLog 2` and `/reload`. In a group, roll Need or Greed on a Bind-on-Pickup item and confirm the popup that asks. Later in the same session, drag a bag item you don't want out of your bags, click Yes (type DELETE if asked), then open a few other popups (abandon a quest and cancel, try to log out and cancel).
- Expect: the item is deleted with no "Interface action failed because of an AddOn" and nothing about Vanguard in the taint log; every popup has the flat Vanguard panel and shadow a little past its edges, its close button in the panel's corner, and is no taller than its text and buttons need (no empty band at the bottom); the panel shows and hides with its popup and never stays on screen after one closes. [Needs in-game check: the harness cannot follow taint carried by a value the game reads, nor draw order between the popup and its panel.]
- If it fails, paste: `/vg errors`, a screenshot of the popup, and the lines naming Vanguard in Logs/taint.log.

### 33.96 Edit Mode after a bar setting change, then a fight with shapeshift

- Do: type `/console taintLog 2` and `/reload`. Open Edit Mode, look at the window and its options list, click an action bar or the stance bar and change a setting in its settings dialog (rows, icon padding or orientation), save and close Edit Mode. Then, as a druid, warrior or other class with a stance bar, fight and change form or stance a few times.
- Expect: Edit Mode's window, its options list and the settings dialog keep the flat Vanguard panel, the line over the expander and the line between Revert and the extra buttons; Vanguard's note sits under the window as before; no window is taller than before; the fight shows no blocked action and nothing about Vanguard in the taint log. [Needs in-game check: the harness cannot follow taint carried by a value the game reads, nor the Edit Mode window's real draw order.]
- If it fails, paste: `/vg errors`, a screenshot of Edit Mode, and the lines naming Vanguard in Logs/taint.log.

### 33.97 Turn in a quest with no reward choice

- Do: take a quest that offers no choice of rewards (most low-level quests) and finish it. Turn it in once with Vanguard's quest dialog (press Complete or Space on the reward page), then switch on Turn in finished quests under `/vg` → Quests, finish a second such quest and talk to its giver. Run `/vg errors` after each.
- Expect: both quests are handed in and the reward is taken; no error line mentions GetQuestReward. [Needs in-game check: the client's argument check for the legacy GetQuestReward decides whether the number 0 is accepted; the harness accepts anything.]
- If it fails, paste: `/vg errors` and the quest's name.

### 33.98 Auction house: Search list on a slow realm, and fights at the house

- Do: at the auction house on a busy realm, open Lists and press Search list on a list of five or more items, and watch the rows. Then start a full scan and walk into a fight (a pet or a damage-over-time effect keeps you in combat) before the scan finishes. Then, in combat, open the auction house. Last, with Search results showing, hover a listing, press Up and Down, then enter a fight with the mouse still over the table and press your action bar keys.
- Expect: a row never says "none up" for an item the answer was not about (a slow item stays blank until its own answer or the 2 second give-up); the scan finishes and stores prices though a fight began; the house opened in combat still gets the Lists and Posting tabs; in the fight the action bar keys work again at once. [Needs in-game check: how late a real realm answers, whether the client keeps the auction house open in combat, and how it routes keys after the table gave up the keyboard.]
- If it fails, paste: the row that was wrong with its list, and `/vg errors`.

### 33.99 Raid tools as leader: Ready, Pull and Raid

- Do: lead a party (a second character or a friend), so the raid tools bar shows. Click Ready. Click Pull with the left button, then right-click Pull during the countdown. Click Raid. Run `/vg errors`.
- Expect: Ready starts the game's ready check; Pull starts a 10 second countdown and the right-click cancels it; Raid turns the party into a raid; no "reserved for the Blizzard UI" message names Vanguard and `/vg errors` is empty. [Needs in-game check: whether a click from addon code may call C_PartyInfo.ConvertToRaid (Raid still does), and that the macro buttons start /readycheck and /countdown on Forever.]
- If it fails, paste: the game's message word for word (which button), and `/vg errors`.

### 33.100 Separate bag windows keep the game's Sort button, and the bank's slots take the Vanguard look

- Do: turn off `/vg` → Bars and bags → Combined bag and reload (or pick separate bags in the game's own bag menu). Open the backpack. Then turn the combined bag back on, reload, and open the bag. Visit a banker, open the bank and turn to a second tab if you have one. Run `/vg errors`.
- Expect: the backpack window of separate bags shows the game's own sort button in its top-right corner, and it sorts; the combined bag shows Vanguard's Sort beside the search box and not the game's; every bank slot is a square slot with a thin border in its item's quality color (no round game art), on each tab; `/vg errors` is empty. [Needs in-game check: the backpack's sort button is the game's and stays shown through a search and a bag change, and the bank's slots are skinned on every tab.]
- If it fails, paste: which bag mode, whether a sort button shows on the backpack, what the bank's slots look like, and `/vg errors`.

### 33.101 Bulk buy at a merchant on Forever

- Do: at any merchant that sells a stackable item for gold (water, food), shift-click the item so the game's quantity window opens. Click Stack. Run `/vg errors`.
- Expect: a small panel under the quantity window holds Stack and Max and a line saying what Max costs; Stack buys one merchant stack of the item; `/vg errors` is empty. [Needs in-game check: the Forever client's C_MerchantFrame.GetItemInfo gives the price, pack size and stock the panel needs, now that the old GetMerchantItemInfo is gone.]
- If it fails, paste: the item, whether the panel showed and what its line read, and `/vg errors`.

### 33.102 Click-cast Add key into a fight

- Do: open `/vg` → Click casting → Keys while hovering a frame and click Add key, so it reads "Press a key, click or scroll...". Before pressing anything, get pulled into a fight (pull a mob with a second character, or stand where one aggroes). Press 1 (an ability on your bar). After the fight, click Add key in the fight's place again, in a fight. Run `/vg errors`.
- Expect: as the fight starts, Add key reads "Add key" again; pressing 1 fires the ability on your bar and no spell picker opens; clicking Add key during a fight changes nothing; `/vg errors` is empty. [Needs in-game check: the button's keyboard is released as the fight starts, before the client's lockdown, so the first key of the fight reaches the game's binding.]
- If it fails, paste: what Add key read when the fight started, whether 1 fired or a spell picker opened, and `/vg errors`.

### 33.103 Retail login with no Vanguard error

- Do: on a Retail 12.x client (not Forever), log in with Vanguard on, then `/reload`. Look at the chat and the error badge. Run `/vg errors`.
- Expect: no "event GAME_RULES_CHANGED: not on this client" line in chat, the error badge stays off and `/vg errors` is empty; on Forever `/vg realm` still names the ruleset. [Needs in-game check: that Retail's C_EventUtils.IsEventValid is the only thing that reported the event, and that nothing else Forever-only is registered at a Retail login.]
- If it fails, paste: the chat lines Vanguard printed at login and `/vg errors`.

### 33.104 Tooltip on a friendly nameplate buff in a dungeon

- Do: on Forever, in a dungeon with a party member, turn on friendly nameplates and their buffs in the game's nameplate settings, with Vanguard's tooltip anchor at its default (the corner). Mouse over a buff icon on the party member's nameplate, then over your own player frame. Run `/vg errors`.
- Expect: the buff's tooltip opens where the game puts it (beside the icon, not in Vanguard's corner), the error badge stays off and `/vg errors` is empty; over the player frame the tooltip is in the corner as usual. [Needs in-game check: that the client restricts the tooltip's anchoring or forbids its owner there, so the hook leaves the tooltip alone, and that no "forbidden object" error reaches `/vg errors`.]
- If it fails, paste: `/vg errors` and where the buff's tooltip opened.

### 33.105 Raid target icons on the raid tools bar

- Do: lead a party (a second character or a friend), so the raid tools bar shows. Target a mob or your party member. On the bar's second row, click the skull, then click the skull again, then another icon, then the last button on the row. Do the same once during a fight. Run `/vg errors`.
- Expect: the skull lands on your target and stays when clicked again, the other icon replaces it, the last button clears it, in the fight too; no "reserved for the Blizzard UI" message names Vanguard and `/vg errors` is empty. [Needs in-game check: that the game's secure raidtarget action sets and clears a mark from Vanguard's buttons on Forever, since SetRaidTarget is reserved for secure code there.]
- If it fails, paste: which button did nothing or what the game's message said word for word, and `/vg errors`.

### 33.106 Talking head and loss of control on their spots, then Edit Mode

- Do: with Loss of control on and Talking head set to "move" (the defaults), type `/console taintLog 1` and `/reload`. Trigger a talking head (a quest or story line that plays one) and a loss of control (a stun or fear from a mob). Open Edit Mode (Escape, Edit Mode), move any game frame, click Save and close it. Run `/vg errors`, then `/console taintLog 0` and open `Logs/taint.log` in the game folder.
- Expect: both alerts show on their Vanguard spots (the talking head at the top left, the loss of control band just above the screen's centre), before Edit Mode and again after it closes; no "Interface action failed because of an AddOn" message names Vanguard while Edit Mode is open or in the next fight; `/vg errors` is empty; the taint log has no line naming Vanguard and `editModeSystemAnchorDirty`. [Needs in-game check: that the client's SetPointBase exists on the two frames once loaded, so Vanguard's placing never runs Edit Mode's SetPoint override, and that the taint log stays clear of it.]
- If it fails, paste: the game's message word for word, the taint log lines naming Vanguard, and `/vg errors`.

### 33.107 Craft cooldowns noted on opening a profession

- Do: turn on `/vg` → Town and gear → Craft queue. On a character with a profession recipe on a cooldown (a transmute, a cloth speciality, a daily craft), open that profession window, then type `/vg craft cd`. Run `/vg errors`.
- Expect: `/vg craft cd` lists the recipe with the time left (such as "2h 5m"), not "No profession cooldowns noted yet"; `/vg errors` is empty, with no "Usage: C_TradeSkillUI.GetRecipeSchematic" line. [Needs in-game check: that the Forever client reads the cooldown through GetRecipeSchematic with its isRecraft argument and names the recipe.]
- If it fails, paste: the `/vg craft cd` line and `/vg errors`.

### 33.108 Unlock with the Chat mover on, and whether the client hides the chat window's size

- Do: with Chat on (its Chat frame is a mover by default), type `/vg unlock` right after login, then `/run print(issecretvalue(ChatFrame1:GetWidth()), issecretvalue(ChatFrame1:GetScale()))` and press Escape. Do the same after a fight ends, and again inside a dungeon. Run `/vg errors`.
- Expect: each time, every frame's handle shows (the Chat handle over the chat window) and the Exit bar is there; the printed line says what the client answers (note it, true or false, for each place); `/vg errors` is empty. [Needs in-game check: whether the 12.1 client ever hides the chat window's width, height or scale from addons; the guards that keep unlock mode and a frame anchored to Chat working only matter if it does.]
- If it fails, paste: which handles showed, the printed line and where you were, and `/vg errors`.

### 33.109 German client: the guild message of the day links its address

- Do: on a German client in a guild whose message of the day holds a web address (set one with `/gmotd Raid um 8, discord.gg/abc` if you can), log in or `/reload`.
- Expect: the "Gildennachricht des Tages" line shows the address as an accent link, its closing quote outside the link; clicking it opens the copy box. [Needs in-game check: the German template's `%1$s` and the quotes.]
- If it fails, paste: the line as shown and `/vg errors`.

### 33.110 Russian or Chinese client: chat watch, chat filter and click casting

- Do: on a Russian (or Chinese) client, `/vg watch add` a 24-letter Cyrillic phrase, `/vg filter add Продам`, then have a friend say "ПРОДАМ" in a channel; open `/vg` → Click casting.
- Expect: the phrase is added (not refused as too long); the line in capitals is caught by the filter; a binding without a spell icon (Target, Unit menu) shows its whole first letter, not a broken glyph.
- If it fails, paste: the chat lines and a screenshot of the click-cast grid.

### 33.111 A fight with a screen or key change, then the end of the fight

- Do: with Pixel-perfect scale on, start a fight and in it change the game's UI scale slider a few times, or rebind a key twice; end the fight.
- Expect: no long hitch when the fight ends (one repaint, not one per change); bars and keys are right afterwards; `/vg errors` is empty.
- If it fails, paste: how long the hitch was and `/vg errors`.

### 33.112 Boss fight with Vanguard's quest tracker and the game's boss frames

- Do: with Vanguard's quest tracker on and Vanguard's boss frames off (so the game's are used), fight a boss while a quest objective updates (kill a quest mob in the fight, or loot a quest item).
- Expect: no "Interface action failed because of an AddOn" and no blocked action in `/vg errors`; the game's tracker stays hidden and Vanguard's updates. [Needs in-game check: the game's tracker parked under a hidden frame in a boss fight.]
- If it fails, paste: the blocked-action line and `/vg errors`.

### 33.113 AFK screen after a ready check, and a closed Filtered tab

- Do: while at the keyboard, accept a ready check (or any popup), then `/afk`. Then, with the chat filter on, close the Filtered tab (right-click it → Close Window) and wait for a caught line; `/reload` and wait for another.
- Expect: the AFK screen shows after `/afk`. The Filtered tab comes back with the caught line, once (no second Filtered tab), and still after the reload.
- If it fails, paste: whether the AFK screen showed, how many Filtered tabs there are, and `/vg errors`.

### 33.114 `/vg frame` on a forbidden frame, and the Edit Mode layout switch on a profile load (launch-day checks)

- Do: in a dungeon with a friendly nameplate shown, `/vg frame NamePlate1 deep`. Then, with a profile that remembers another Edit Mode layout, load it on a character that used a different profile last time; after the chat line "Edit Mode layout …, from profile …" run `/dump issecurevariable(EditModeManagerFrame, "layoutApplyInProgress")`, then start any fight. Also tick the health-percent row under `/vg` → Nameplates and run `/dump issecurevariable(CVarCallbackRegistry.cvarValueCache, "nameplateInfoDisplay")`.
- Expect: `/vg frame` prints lines with no Lua error. Both dumps print true (the game's own state is not tainted), and no "Interface action failed because of an AddOn" shows at the start of the fight. [Needs in-game check: if either dump prints false and "Vanguard", say so in the project: the third stability hunt has a fix ready for the layout switch (offer a reload after it), and the nameplate setting would need a decision.]
- If it fails, paste: both dump lines, any blocked-action line, and `/vg errors`.

### 33.115 A raid of 11 or more: roster changes, the open raid roster, Group threat and buff refreshes

- Do: in a raid of 11 or more (any raid scale; the Healing layout's 115% too), `/vg perf slow` and have members join, leave and move groups out of combat. Then open the raid roster (`/vg loot roster`), pull a pack of mobs, and switch Group threat on for a boss fight. In a long fight, watch the raid frames' missing-buff marks as buffs are refreshed and fall off.
- Expect: no hitch on a roster change, and `/vg perf slow` shows no pixel-size work per change. The roster redraws when the group changes, not with every mob. Group threat follows threat about four times a second and switches at once with your target. A buff falling off still shows its mark. [Needs in-game check: the client stores a frame's scale as a float32; the fix compares scales with a tolerance.]
- If it fails, paste: the `/vg perf slow` lines and `/vg errors`.

### 33.116 Action buttons' usable tint, and the cooldown gaps row's manager cooldowns

- Do: run out of mana or rage with a spell on bar 1, then get it back; stand out of range of a target. With the Gaps row and "Add the manager's cooldowns" on, open the game's Cooldown Manager and compare its rows with the gaps row.
- Expect: the icon dims (blue for power) and comes back exactly when the game's own buttons would; range red still works. The gaps row shows no cooldown the manager hides until you add it.
- If it fails, paste: which button stayed the wrong colour, or which cooldown showed, and `/vg errors`.

### 33.117 Boss timer spots, click casting and minimap addons alongside Vanguard

- Do: open the Combat tools page and then `/vg unlock`. With a click-casting addon loaded, look at its row on the Modules page's Other addons card. With another minimap addon and Vanguard's Minimap off, look at a LibDBIcon minimap button and a quest or waypoint addon's minimap pin.
- Expect: The page has a Boss timers note naming the two spots, and unlock mode shows both handles (Boss timers and Boss timers, soon); a boss timer addon's bars can be dragged onto them. [Needs in-game check: that the handles are where the bars can reach.] The click-casting row says its bindings don't reach Vanguard's frames. The buttons and pins sit on the other addon's (or the game's round) map edge.
- If it fails, paste: the chat lines, a screenshot of the minimap, and `/vg errors`.

### 33.118 German, French or Russian client: bag filters, searches in small letters, prices and /way

- Do: on a non-English client, the bag Filter menu's Armor and Weapons; a bag, mail, click-cast spell and options search typed all in small letters for a name starting with a capital (Russian "о", German "ä"); a sell price typed "2,5" and (German) "1.500"; `/way 45,2 61,8`.
- Expect: the filters light armour and weapons; each search finds the name; the price reads 2.5 gold and 1500 gold; the waypoint goes to 45.2, 61.8.
- If it fails, paste: which one, what you typed, and `/vg errors`.

### 33.119 Second character's setup, and the auction scan after a clock change

- Do: on a new character of a set-up account, pick Share profile, then a layout, Next, and Back. At the auction house, if your computer's clock was ever wrong during a scan, look at the scan button.
- Expect: Back stops at the layout step once the layout is applied. The scan button waits at most 15 minutes.
- If it fails, paste: which step Back reached, the scan button's countdown, and `/vg errors`.

### 33.120 Auction house: scan countdown after a clock change, many deals, German prices, price alerts

- Do: at the auction house, if your computer's clock was ever ahead during a scan, open the house after putting the clock right and watch the scan button for a few minutes. After a scan that found many Deals and Upgrades, browse or search a few item lists whose names have not loaded yet, and look at the Lists pane's Deals and Upgrades counts and whether the window stutters. On a German client, type 0.125 in the Sell card's Price box, then 1.500. With a few shopping-list items that have a name (not an ID) and "Alert at or under the max price" on, scan the house.
- Expect: the button's "Next scan in" minutes count down from the moment you opened the house and never stay at 15. The Deals and Upgrades counts match the rows each list shows, and names fill in without stutter. 0.125 reads 12s 50c and 1.500 reads 1500g. The scan ends without a long freeze, and the alerts ring once, on one toast.
- If it fails, paste: the scan button's countdown at two moments, the count against the rows, what you typed and what the box showed, and `/vg errors`.

### 33.121 Pet trainer, slow shops, a specialty bag and the key ring

- Do: as a hunter with a pet, open a pet trainer; as a character with a profession slot free, open a profession trainer and click Train all. Put an item a merchant sells on your Keep stocked list for far more than one buy (for example 100 of an item that comes 20 a click) and open that merchant, ideally on a slow connection. With the general bags full and an empty quiver, ammo pouch or soul bag, shift-click water or food at a merchant, then arrows or shards if it sells them. With the Dungeon card on, carry a key on the key ring (Scarlet Key, Shadowforge Key or similar) and run `/vg prep`.
- Expect: at the pet trainer, Train all is greyed out with "Nothing to learn here right now." in its tooltip, and the game's own Train button still works; at the profession trainer, Train all learns the other skills but not a profession you have not learned yet, and the game's own Train button asks before taking that one up. Keep stocked buys a stack, waits for it to show in your bags (up to about 3 seconds), then buys the next, until you carry the amount; chat gives "Bought ..." and no "Stopped buying" unless the bags really are full. For food or water the quantity window's line reads "Can't afford one" and Max does nothing, since the specialty bag's slots are not counted; for arrows (quiver) or shards (soul bag) Max counts that bag's free slots. The card's "Keys:" line names the key; if it does not, run `/dump C_Container.GetContainerNumSlots(-1)` and `/dump GetKeyRingSize()` and paste both.
- If it fails, paste: which part, the chat lines and labels you saw, and `/vg errors`.

### 33.122 Combo points after a target switch, Exit on a flight, and a quest's choice of a stack

- Do: as a rogue (or a feral druid) with Combo points on, build points on one target, switch to another and hit it; the pips should follow. Take a flight path with action bars on, click Vanguard's Exit button part way, then fly the same route again to its end and again after that. Hand in a quest that offers a stack (10 bandages, say) against a single piece of gear that sells for more than one bandage but less than the stack, with "take the one that sells for most" on.
- Expect: the pips light for the new target at once, without waiting for an energy tick. Exit lands you at the next flight point; the flight bar of the route flown to its end counts down its full time, not the shortened one from the early landing. The crown and the automatic hand-in both go to the stack.
- If it fails, paste: what you clicked, the route, the bar's time, the two prices from the tooltips, and `/vg errors`.

### 33.123 Selling a random-suffix item, Keep stocked, the quantity window and undercuts

- Do: carry two random-suffix items of one kind ("of the Bear" and "of the Owl"), open a merchant and type `/vg sell ` then shift-click the Bear one; answer Sell. At a merchant with a limited-stock stackable item, open its quantity window (shift-click), let the item sell out or buy the last ones elsewhere, then click Stack. Put a random-suffix item up at the auction house when the same item with another suffix is up cheaper, then click Check undercuts. On a vendor item, hover it in your bags. With an "Auction successful" mail in your inbox, open the mailbox, close it, set your computer's clock five minutes off, and open the mailbox again.
- Expect: only the Bear item is sold (the question names one); Stack buys nothing and chat says "Nothing bought: the merchant closed or changed what it sells."; your auction is not marked undercut by the other suffix (it is when the same suffix is up cheaper); the item's tooltip shows one sell price line, not the game's and Vanguard's "Sells for" both; the sale shows once in Your history on the Up now card, not twice.
- If it fails, paste: which part, the item links, what was sold, bought or marked, and `/vg errors`.

### 33.124 Click casting ranks and Clear all, a resurrection while dead, a PvP quest, French objectives

- Do: as a healer, drag a lower rank of a heal (Heal Rank 2) from the spellbook onto a Click casting cell, then click a party member with it; click Clear all on the Click casting page and answer No, then again and answer Clear. With "accept resurrections" on, die, release, and have someone resurrect you while the game's popup still counts down. Take a quest that warns about PvP if one exists, from Vanguard's quest window. On a French client, look at a kill objective in the tracker and the quest log.
- Expect: the cast is Rank 2 (the combat log or the mana cost shows it); No keeps the bindings and Clear empties them; the resurrection is not taken until the countdown ends (the game's popup stays up until then); the quest shows the game's own PvP warning and waits for your answer before it is taken; the French objective shows its count at the right with a progress bar.
- If it fails, paste: the spell and rank cast, `/dump GetCursorInfo()` while dragging the rank, what the popup and chat said, the objective's text, and `/vg errors`.

### 33.125 Two rolls in a row, the group board under the mouse, AH + after a reload, a crafting count

- Do: in a group, have three players /roll for one item, then within 30 seconds /roll again for a second item. With the group board open on a busy channel, rest the mouse on a row for a minute, then click it. With "Your auction sales this session" on and a sale today, /reload. Type 1e999 in the Crafts box beside Add reagents and click it. Make a mail preset with the words "iron bar" and send it with Iron Bar and Iron Ore in your bags.
- Expect: the roll panel starts a new list for the second item, its top roll lit; the board's rows don't move while the mouse is on them, the click whispers the player its tooltip names, and new posts appear once the mouse leaves; "AH +" still shows the sale after the reload; chat says "Keep stocked for 999 x ..." and the Keep stocked counts are 999 crafts' worth; the preset attaches the Iron Bar, not the Iron Ore.
- If it fails, paste: the roll lines and the panel, who the whisper went to, the strip before and after the reload, the chat lines, what the preset attached, and `/vg errors`.

### 33.126 A full auction scan on two realms, a window drag, an old mail preset

- Do: run a full auction scan and note the number in chat's "prices for N items" line; log a character on another realm (or the other faction), scan there too, then log out and back in and wait 20 seconds before typing `/vg mem`. With the game windowed, drag its edge for a few seconds. Make a mail preset with the words "ore bar herb" (no commas, as 0.7.4 presets were) and send it at the Send Mail tab with ore and bars in your bags.
- Expect: no chat line about dropping a price home, and `/vg mem` gives a size of a 16.0 MB budget; the drag doesn't stutter more than the game does without Vanguard; the preset attaches nothing and chat says it found nothing holding every word of "ore bar herb", with commas separating alternatives.
- If it fails, paste: the "prices for N items" number from each scan, the `/vg mem` lines, how long the stutter lasted, the mail chat line, and `/vg errors`.

### 33.127 The realm's clock at login, for the auction price prune

- Do: with the Auction helper on and prices from a scan, type `/run print(GetServerTime())` right after the loading screen on a fresh login (before opening anything), and compare it with `/run print(time())`.
- Expect: the first prints a number within a minute or two of the second, so the login prune of old prices can tell a computer clock far off the realm's from a right one; `/vg ah` still counts the same priced items as before the login.
- If it fails, paste: both printed numbers, `/vg ah`, and `/vg errors`.

### 33.128 /vg frame on a frame the game keeps secret in a fight

- Do: start a fight in a dungeon, then type `/vg frame PlayerFrame deep` and `/vg frame Vanguard_Minimap deep`, and after the fight `/vg errors`.
- Expect: each command prints its full report, with `?` where the game hides a value (a position, size, text or anchor), and `/vg errors` shows no `slash frame` line.
- If it fails, paste: the `/vg frame` output, `/vg errors` and the client build.

### 33.129 The chat filter and the Filtered tab's selection, and the Combat Log's Close

- Do: with the chat filter off and Caught lines on the Filtered tab, tick the chat filter on in `/vg` > Chat while General is the selected chat tab. Then close the Filtered tab with its right-click menu, enter a fight, let a gold-selling line show in Trade (or have a friend send one), and wait for the fight to end. Last, in `/vg` > Chat > Chat tabs pick Combat Log in the Tab choice and press Close this tab, then try the same on a tab you made with New chat tab.
- Expect: General stays the selected tab (shown, with its chat box) when the Filtered tab appears, both on ticking the filter and after the fight; Filtered is one click away and holds the caught line. Close this tab on the Combat Log closes nothing and chat says "The game's own chat tabs can't be closed."; your own tab still closes.
- If it fails, paste: which tab was selected before and after each step, whether the chat box was still on screen, the chat line, `/dump IsBuiltinChatWindow(ChatFrame2)`, and `/vg errors`.

### 33.130 A key the game refuses in keybind mode, and Cmd on a Mac

- Do: bind Bar 1 button 1 to a key in `/vg keybind`, then hover it and press a key the game gives no name or won't bind (a media or other unusual key); note whether chat says "<key> can't be bound." and what the button's keys are in its tooltip. On a Mac, hover a button, hold Cmd and press 1, then hold Cmd and Shift and press 2, and look at the game's own Key Bindings list.
- Expect: the refused key leaves the button's earlier key in place (tooltip "Keys: ..." unchanged, nothing lost) and chat and the banner say the key can't be bound; a key named UNKNOWN does nothing at all. On a Mac the buttons show and bind Cmd-1 and Shift-Cmd-2 (the game lists them as META-1 and SHIFT-META-2), and plain 1 keeps its old owner.
- If it fails, paste: the key you pressed, the banner and chat lines, the button's tooltip before and after, the game's Key Bindings entry, and `/vg errors`.

### 33.131 Whether enemy nameplates are set once per account or per character

- Do: on a brand-new character (never logged in with Vanguard), log in, then type `/dump C_CVar.GetCVarInfo("nameplateShowEnemies")` and `/dump GetCVar("nameplateShowEnemies")`. Press V to turn enemy nameplates off, log out, log in a second new character and type the same two lines again.
- Expect: nothing is decided by this step; it records the third value of the first line (true when the game stores the setting once for the whole account, false when each character has its own) and whether the second new character's `GetCVar` came back as 1 although you turned them off on the first (Vanguard asks once per character and changes the setting only on a yes).
- If it fails, paste: both new characters' output of both lines, in order, and `/vg errors`.

### 33.132 Setup open while the UI is hidden or an intro cinematic plays

- Do: create a new character on an account that has finished setup (or run `/vg setup`), and while the wizard is open watch the intro cinematic start and end; then on the Move step press Alt-Z, press Alt-Z again, and keep using the wizard (Next, then Done).
- Expect: the wizard is still open on the same step after the cinematic and after Alt-Z; frames stay unlocked on the Move step; chat never says "Setup opens again at your next login"; Done and the close button still end setup as before.
- If it fails, paste: the step the wizard was on before and after, whether the frames were still unlocked, the chat lines, and `/vg errors`.

### 33.133 Options and errors windows through Alt-Z twice

- Do: open `/vg`, press Alt-Z, then Alt-Z again, then press Up, Down, Tab and Enter in the options window; then with an error logged open `/vg errors`, press Alt-Z twice and look at the buttons.
- Expect: the arrow keys, Tab and Enter still walk the pages and settings without reopening the window, and the errors window still shows Clear beside Close (closing and reopening it behaves as before).
- If it fails, paste: which keys stopped working, whether Clear was missing, and `/vg errors`.

### 33.134 Minimap coordinates where the client hides your position

- Do: turn on the minimap coordinates and the quest arrow with a quest tracked, then walk into an instance and fight a few pulls; run `/vg probe` and note any C_Map.GetPlayerMapPosition line.
- Expect: the coordinates show numbers outside and go blank (not an error) wherever the client hides your position, the arrow keeps pointing or dims, and `/vg errors` lists nothing about "secret value" in the minimap coords ticker.
- If it fails, paste: the `/vg probe` map position line, `/vg errors`, and where you were standing.

### 33.135 Spec profiles follow the talent group on WoW Forever

- Do: on WoW Forever with dual spec unlocked, run `/dump C_SpecializationInfo.GetActiveSpecGroup(), GetNumSpecGroups()` in each talent group; in the Secondary group make a profile and open `/vg` > Profiles > Specialization, press "Use this profile for this spec", then swap to the Primary group in the talents window, and back, reloading when asked.
- Expect: the dump shows 1 in the Primary group and 2 in the Secondary with a second group of 2; the Profiles page says "Secondary talents use <profile>."; swapping to Primary offers the reload for the character's profile ("Your specialization uses profile ..."), and back offers the other profile; after each reload that profile is in use.
- If it fails, paste: the `/dump` lines in each group, the Specialization text on the Profiles page, the reload question, `/vg spec`, and `/vg errors`.

### 33.136 A duel to the death is declined on a Hardcore realm

- Do: on a WoW Forever Hardcore realm, turn on `/vg` > Game windows > Auto-accept > Decline duel requests, and have another player send you a duel to the death.
- Expect: the game's duel prompt closes at once and chat says "Declined a duel from <name>."; with the switch off the prompt stays up as usual.
- If it fails, paste: whether the realm is Hardcore, whether the prompt stayed up, any chat line, and `/vg errors`.

### 33.137 A theme font path the client can't load falls back to Fira

- Do: run `/run VanguardDB.profiles.Default.theme.font = [[Interface\AddOns\Gone\f.ttf]]` (the font path of a file that does not exist; use your profile's name in place of Default), then `/reload`; also try `/vg import` of a string whose theme font is that path.
- Expect: the windows and text show in Fira Sans Condensed with no "Font not set" error; the import names "Font not found: Interface\AddOns\Gone\f.ttf" and the game's own tooltip, error and zone text still show.
- If it fails, paste: `/vg errors`, the import lines in chat, and what `/dump (UIParent:CreateFontString():SetFont([[Interface\AddOns\Gone\f.ttf]], 12, ""))` prints.

### 33.138 Damage meter lines wear the theme on Forever

- Do: with GameTools and its Damage meter switch on, open the game's damage meter on WoW Forever, fight a dummy, then start a new fight so the list redraws, and open a player's breakdown.
- Expect: the player bars and your own line at the bottom show the theme's bar, font and cropped icon with the game's gold shading faded, and stay themed after the list redraws; the breakdown's lines match.
- If it fails, paste: a screenshot of the meter, `/vg status` and `/vg errors`.

### 33.139 A handle hidden in the middle of a drag stops following the cursor

- Do: run `/vg unlock`, hold the left button on a handle, and without letting go press Alt-Z (then repeat with a mob pull starting, and with Escape in setup's last step); release, show the UI, run `/vg unlock` again and move the mouse over the screen.
- Expect: the handle stays where it was and does not jump to the cursor; the same for the options window when you close it by Escape while dragging its title.
- If it fails, paste: which way you hid it, where the handle went, and `/vg errors`.

### 33.140 Minimap coordinates fill in after a loading screen while you stand still

- Do: with the minimap coordinates on, take a portal or hearth, and stand still once the loading screen ends; also `/reload` while standing still.
- Expect: the coordinates show numbers within a second of the screen coming back, without taking a step.
- Also do (the switch, no reload): under `/vg` → Map untick **Coordinates under the minimap**, then tick it again. Expect: the coordinates' band and text go and come back at once, and the numbers update as you move after ticking it. [Needs in game: that the bottom band and the buttons on it look right with the coordinates off.]
- If it fails, paste: where you were, how long the coordinates stayed blank, and `/vg errors`.

### 33.141 A browsed item the game hadn't loaded is priced once it loads

- Do: right after logging in, open the auction house and browse a trade goods category you haven't looked at this session; wait a few seconds, close the auction house, and hover one of the listed commodities in your bags or a vendor.
- Expect: its tooltip shows the "AH" price from that browse, including items whose names filled in a moment after the list appeared.
- If it fails, paste: the item, its tooltip lines, and `/vg errors`.

### 33.142 Cooldown Manager key text follows a swap that keeps the icon count

- Do: with the Cooldown Manager on and Cooldown Manager keys on, open the game's Cooldown Manager settings and swap two tracked spells in one row (or replace one with another), keeping the number of icons the same.
- Expect: each icon's key text changes with its spell straight away, with no reload or bar change needed.
- If it fails, paste: the two spells, their keys before and after, and `/vg errors`.

### 33.143 Escape on a dialog closes only that dialog

- Do: on a new character, open setup, pick a layout and press Escape; then open `/vg`, click Reset this page (or delete a profile) and press Escape at the question; then answer an export question after setup with Escape.
- Expect: each Escape closes only the dialog in front: the options window stays open behind the question, and the reload offer (or What's New) that follows setup or a No stays on screen instead of flashing away.
- If it fails, paste: which dialog, what was left open or closed, and `/vg errors`.

### 33.144 Late auction prices still fill in, without a stall

- Do: right after logging in, open the auction house and browse a big trade goods category you haven't looked at this session; watch the frame rate while the names fill in, then hover a listed commodity in your bags.
- Expect: no stutter while the names load, and the tooltip's "AH" price is there within a second of the names.
- If it fails, paste: the category, how long the stutter lasted, and `/vg errors`.

### 33.145 Chat tab switches work, and phrases in brackets ring

- Do: under Chat → Chat tabs, tick and untick Show Officer (or another group) on a tab; then add the chat watch phrase `[Linen Cloth]` and have someone link Linen Cloth in a watched channel.
- Expect: the tab shows and stops showing that group, and the switch reads what the tab does; the bracketed phrase rings and shows the toast.
- If it fails, paste: the group, the tab, the phrase and the line, and `/vg errors`.

### 33.146 XP lock, a blank faction and leaving a group (and Korean rolls)

- Do: below the level cap, turn XP gain off and on at the XP-lock NPC if Forever has one; stop watching any faction; as a healer or tank in a group, leave it and hover gear in your bags; on a Korean client, `/roll` in a group.
- Expect: the XP bar hides as XP is locked and comes back when unlocked; no blank reputation bar; after leaving, the upgrade lines use the damage weights (`/vg weights` says role damage); the roll shows in the roll tracker.
- If it fails, paste: which part, what showed, and `/vg errors`.

### 33.147 The bag bar on retail, and the changed-setting mark

- Do: on a retail client, look at the bag bar's top row with bags in some slots; then open `/vg`, change a switch and look left of its caption, at the page list and at the tab.
- Expect: the backpack and every bag sit on slots of one size, the backpack shows a backpack icon with only Vanguard's free count in its corner, and the game's fold arrow sits between it and the bags; the changed switch has a small accent reset arrow left of its caption (click it: the default comes back and the arrow goes), and its page and tab each show a small round dot.
- If it fails, paste: a screenshot of the bar or the row, and `/vg errors`.

### 33.148 Quests in other zones, and tooltips hidden in a fight

- Do: with quests in two zones, zone into one of them and open Vanguard's quest log (L); then switch on Hide unit tooltips in combat (Game windows → Tooltips) and mouse over a mob during a fight.
- Expect: the other zone's quests are listed under their header and counted, and the XP bar's quest lines include them; in the fight no unit tooltip shows, and out of it they show with the class border.
- If it fails, paste: the zones and quests missing, or what the tooltip did, and `/vg errors`.

### 33.149 Keybind mode's Screenshot key, and dragging a bar spell to a macro icon

- Do: in keybind mode, point at a bar button and press Print Screen; then open the macro window, start a new macro and drag a spell from a Vanguard bar onto the icon picker.
- Expect: a screenshot is taken and the button keeps its keys; the spell's icon is picked and the spell stays on the bar.
- If it fails, paste: what was bound or removed, and `/vg errors`.

### 33.150 The spellbook's level lines, and its plates under the mouse

- Do: on a low-level character, open the spellbook (P) on a page with spells you haven't learned yet, and move the mouse over a few spells.
- Expect: each "Level N" line under an unlearned spell reads in light grey on the dark page, lined up under the spell's name; no grey smudge shows behind a spell under the mouse.
- If it fails, paste: a screenshot of the page, and `/vg errors`.

### 33.151 Quest text and reward tiles on the dark panel

- Do: with Vanguard's own quest dialog switched off, talk to an NPC who offers a quest with item rewards, read its details and rewards pages, then open a quest you are on in the map's quest log (M) and look at its details.
- Expect: every line reads light on the dark panel: the objectives ("0/8 Boars slain", a finished one in muted grey), the Rewards heading, "You will receive" and "Choose one of these rewards", and any timer, group size or required money line; each reward tile is a square with a thin border and no gold name plate, in the quest window and in the map's details.
- If it fails, paste: a screenshot of the page, and `/vg errors`.

### 33.152 Spellbook pages, achievements and collections bars

- Do: open the spellbook (P) and turn a few pages; open the achievements window (Y), scroll a category, open a completed achievement with criteria, hover the summary's category bars and run a search; open the collections window's toy box and heirlooms.
- Expect: every page you turn to is dressed like the first (no parchment plates, light names), and a spell's flyout arrow, glyph mark or "not on your bars" glow still shows; achievement cards keep no bronze title bar or wave strips as you scroll, completed criteria read light (open ones stay grey, done ones green), the statistics rows have no stripes, the summary bars show no gold caps under the mouse, and every progress bar there and in the collections is a dim accent fill, not bright green.
- If it fails, paste: a screenshot, and `/vg errors`.

### 33.153 The character sheet and inspect window on retail

- Do: on a retail client, open the character sheet (C), its reputation tab, its titles and equipment sets lists (scroll them), and close and reopen it; inspect a player with no guild.
- Expect: no bronze plate behind any gear slot, no bronze corner pieces at the ends of the stats/titles/sets tab strip, no dark box over the model after reopening, and no faint stripe on every other title or set row; each reputation bar is a flat bar in a flat inset box, in its standing colour, with its text readable; in the inspect window the Talents button is themed and the greyed Guild tab sits inset, not raised like the open tab.
- If it fails, paste: a screenshot, and `/vg errors`.

### 33.154 Small windows on retail: ready check, rolls, mail, map and professions

- Do: on a retail client, be in a group for a ready check and a loot roll; open a mailbox with more than seven letters (and a crafting order mail, if you have one); open the world map; open a profession.
- Expect: the ready check's Ready and Not Ready are themed buttons; the roll window's Need, Greed, Pass and Transmog buttons sit on control tiles; the inbox page arrows are flat tiles; a crafting order mail's text reads light; the map's tracking filter and pin buttons carry Vanguard's icons with no gold ring or disc; the profession window's maximize and minimize buttons are Vanguard's glyphs.
- If it fails, paste: a screenshot, and `/vg errors`.

### 33.155 Menu icons, quick join cards and the talking head

- Do: with Vanguard's line icons on, hover and leave a few menu buttons, click one, and loot an item into a bag; open Social's Quick Join with a group listed and hover a card; trigger a talking head line.
- Expect: only Vanguard's line icons and bag slots show, before and after the hover, the click and the bag change, with no game icon or highlight showing under them; a quick join card shows no gold glow under the mouse and every queue line reads light; the talking head's name and text are in the theme fonts and still fade in.
- If it fails, paste: a screenshot, and `/vg errors`.

### 33.156 Action bars: pet battles, charges, macros (retail)

- Do: on a retail client, put a spell with charges (Fire Blast, Roll) and a `#showtooltip` macro for a spell that procs on a bar; fight until it procs; turn on Cooldowns' key labels and put that macro on a bar; start a pet battle and press 1 to 3, then finish it.
- Expect: the charged spell shows its charge count; the macro button glows when the spell procs and the Cooldown Manager icon for that spell shows the macro's key; in the pet battle Vanguard's bars are hidden and keys 1 to 3 use the pet's abilities; after it the bars and keys are back.
- If it fails, paste: `/dump GetActionInfo(<slot>)` for the macro button, which step failed, and `/vg errors`.

### 33.157 Cast bars, combo points and weapon enchants (retail)

- Do: on a retail client, as a shaman target a caster; as a rogue build past five combo points with a talent that allows it; apply a weapon oil or poison; start a profession craft and move to interrupt it; target an enemy casting something you can't interrupt.
- Expect: the shaman's interrupt diamond follows Wind Shear; the combo row shows six or seven pips; the weapon enchant shows in front of your buffs with its time; the interrupted craft's bar turns red, not green; the uninterruptible cast is grey.
- If it fails, paste: a screenshot, and `/vg errors`.

### 33.158 The bag and menu bar's slots

- Do: on retail, queue for a dungeon so the queue eye shows, then leave the queue; on Forever (Nov 4+), open and close bags, rearrange them, enter Edit Mode and drag the bag padding slider, then leave.
- Expect: on retail the menu row has exactly one slot per menu button, eye or not, and the bar is no wider than its buttons; on Forever the key ring slot stays a full square, no brass dividers show between bag slots, and the bags stay one slot and a gap apart after the padding change.
- If it fails, paste: a screenshot of the bar, and `/vg errors`.

### 33.159 The talking head and the game's quest tracker

- Do: trigger a Horde, an Alliance or a neutral talking head line (a faction quest NPC); then switch Vanguard's quest tracker off, reload, track a first quest and travel to a new zone so a tracker section appears.
- Expect: the talking head's name and text read light on the dark panel for every line; the game's tracker headers stay flat with no gold band or shine flashing back when a section appears.
- If it fails, paste: a screenshot, and `/vg errors`.

### 33.160 Minimap and Vanguard's tracker

- Do: turn on the game's own minimap coordinates in its Settings (Interface), where the client has them; on retail visit a place that uses the hybrid minimap (if you know one); with the tracker's order set to Like the game's, watch quests in two zones and travel between them; on retail accept a world or bounty quest.
- Expect: no second coordinates line under the minimap; the hybrid map shows over the panel with the markers on top; the watch list re-sorts on the new zone; the world or bounty quest is not added to the tracker.
- If it fails, paste: a screenshot, and `/vg errors`.

### 33.161 Tooltips and chat tabs

- Do: click an item link in chat; shift-hover a piece of gear so the comparison tooltips show; on retail click a battle pet link; hover a quest reward or a tooltip with styled edges; have someone whisper you while another chat tab is selected, then switch tabs.
- Expect: the Links window has the theme's close cross and its title still clears it; the "Currently Equipped" label is on a flat panel with light text; the battle pet tooltips are themed; no decorative edge art draws over a tooltip; the tab's new-message glow stays in your accent colour.
- If it fails, paste: a screenshot, and `/vg errors`.

### 33.162 Inspect, greyed tabs, quest money and achievement bars

- Do: on retail inspect a player with no guild; with Vanguard's quest dialog off, turn in a quest that asks for money; open an achievement with a counted criterion ("700/1000"); then change the accent colour under General with Achievements and Collections open.
- Expect: no bronze plates behind the inspect gear slots, and the greyed Guild tab's label is greyer than the others; the turn-in page's required money line reads light; the achievement's progress bar is a flat dim-accent bar with no bronze border; the achievement and collections bars take the new accent at once, without a reload, while class-coloured unit frames and cast bars keep their colours.
- If it fails, paste: a screenshot, and `/vg errors`.

### 33.163 Binding calls in a fight (probe for the keybind harness)

- Do: on WoW Forever, out of combat, run a one-line test addon that prints the answers (there is no `/vg probe` step for this yet), and note what `GetNumBindings()` and `GetBinding(1)` answer; bind a key with `SetBindingSpell`, then look for it in the `GetBinding(i)` rows. Then start a fight with a training dummy and, from an addon, call `SetBinding("F9", nil)`, `SaveBindings(GetCurrentBindingSet())`, `LoadBindings(GetCurrentBindingSet())`, `C_Spell.PickupSpell(<a spell id>)` and `PlaceAction(120)`; also try `SetBinding("F9", "ACTIONBUTTON12")` out of combat after switching to a Character binding set, and a `SetBinding` with keys written `SHIFT-CTRL-A` and `a`.
- Expect: (the harness's model, not yet seen in game) each call in the fight is refused with an ADDON_ACTION_BLOCKED line (or answers nothing); `GetBinding(i)` shows two keys at most and no `SPELL` row; `SetBinding` takes `SHIFT-CTRL-A` or refuses it, and refuses `a`. The harness (scripts/lib/wow-keybinds.lua, wow-taint.lua) models these answers as written there; a different answer is a task to change the model.
- If it fails, paste: what the test addon printed, and `/vg errors`.

### 33.164 Key setup's apply engine

- Do: on WoW Forever, apply a class preset on a new character (Attack and a first spell on bar 1) and note the bars and keys. Put back one key, then put everything back. Apply again with "Only this character", then switch the character back to account keys in the game's Key Bindings and try to put everything back. Apply once more, start a fight with a training dummy and try to apply or put back during it. Finally apply on one character with account keys, put everything back on a second character, and log in as the first again. On a warrior, apply a key on two stance pages and switch stances.
- Expect: (the harness's model, not yet seen in game) Attack moves to bar 3 and the preset's keys work at once; a put-back leaves the bars and keys as before, the macros untouched; the account keys don't change with "Only this character", and the mismatch refuses with its chat line; in the fight both are refused with a chat line and no ADDON_ACTION_BLOCKED; the first character's moved spells are back after its login; the stance key fires each page's spell. `/vg errors` stays empty. The engine assumes things only the game can show, so also check: the action slots are readable at the load screen (the login put-back reads them); LoadBindings switches the key set; `/dump GetBindingKey("ACTIONBUTTON1")` after binding a third key to it with the game's own key bindings (does one drop out?); a preset key written `SHIFT-CTRL-G` comes back from `/dump GetBindingAction("CTRL-SHIFT-G")`; `/dump GetBindingAction("F")` after Apply names the bar button (no binding context needed); and a lower spell rank on the button a preset moves aside goes back on put-back.
- If it fails, paste: what chat said, a screenshot of the bars, and `/vg errors`.

### 33.165 Key setup's window

- Do: on WoW Forever, open /vg, Action bars, the Your keys tab, and press Set up keys. On step 1 pick a role and switch the side buttons off and on, then Show me. On step 2 switch Keys with to Shift, pick another Bar page (warrior, druid or rogue), switch on Show what comes later, hover a few keys, then put the pointer on the keyboard and press F, Shift-W and Escape. On step 3 untick one change and press Apply (with account keys, try Only this character once and All my characters on another character). Open it again and start a fight on step 2; let the fight end. Load a bar addon (or turn Vanguard's action bars off) and open it once more. Finally, right-click a key key setup changed on the Your keys card and confirm, then press Put everything back.
- Expect: step 1 asks for your class by name; step 2 draws the new keys with their icons and the rest faint, the list matches the keyboard, a pressed key lights up and says what it will do and casts nothing (F doesn't interrupt, W doesn't move you), and Escape closes the window; step 3 lists each change and the keys that stay; after Apply the ticked keys work, the unticked one is as it was, and Only this character leaves your other characters' keys alone. The fight closes the window and it comes back on step 2. With a bar addon, step 1 says Vanguard won't change your keys and offers only Close. The right-click puts that key back, and Put everything back restores the rest. `/vg errors` stays empty.
- If it fails, paste: a screenshot of the step, what chat said, and `/vg errors`.

### 33.166 Key setup's class layouts and its offer

- Do: on WoW Forever, make a new character, tick **Key setup at your next login** on first-run setup's Combat step (it starts off) and finish setup, then log out and back in. On another new character finish setup without ticking it, or skip setup, and log out and back in. In key setup, look at step 2 on a level-1 character and again around level 10 and 20 (a warrior after Defensive Stance, a druid after Bear Form, a hunter or warlock with a pet). Run `/vg probe` on any character and paste the Key setup spells, Key bindings and Action slots and stances sections (the last two on a brand-new character, before you move a button).
- Expect: with the row ticked, key setup opens by itself once at the second login (not with What's new on screen), and never again; with the row left off or setup skipped it does not open by itself (Set up keys on the Your keys card still opens it); a new character's starter buttons move to bar 3 and keys 1 to 4 work at once; each stance key presses the right form (` the first, Shift-` the second); a warrior's keys 1 to 6 change with the stance while F, T, G and X stay; a rogue's keys 1 to 6 change in Stealth, and a priest's keys 1 to 6 still show their spells in Shadowform (the layouts give priests one page, so a Shadowform that pages bar 1 would leave them empty; a paladin's auras on the stance bar likewise only the game can show); Pet Attack and Pet Follow work on ` and Shift-`. In the probe, every Key setup spells line names the spell its name says (a `nil` is an ID to fix). The class layouts assume vanilla's IDs and bar pages (Battle, Cat and Stealth on page 7, Defensive on 8, Berserker and Bear on 9), which only the game can confirm. After a spell's second rank is trained (Heroic Strike at 8, Frostbolt at 8), its key still holds it: `/dump C_SpellBook.IsSpellKnown(78)` reads true on a warrior who has rank 2 (if it reads false, key setup forgets ranked spells and needs a by-name check).
- If it fails, paste: the probe sections, a screenshot of step 2, and `/vg errors`.

### 33.167 New spells on keys

- Do: on WoW Forever, before anything else, look in the game's Settings for an option that puts new spells on your action bars, note its name and whether it is on, then learn a spell at a trainer on a character with empty slots on bar 1 and note where (if anywhere) the game put it. Then set up keys with the wizard on a level 1 to 9 character with "Place new spells as I learn them" ticked, level up and train new spells, including one that should take over a key (a warrior's Overpower at 12) and, at 10 or later, a talent that gives a spell (Mortal Strike). Drag a macro onto one of the preset's buttons and rebind one of its keys in the game's Key Bindings, then train another spell. Untick the switch on Action bars → Your keys and train once more; tick it again. On a second character that never set up keys, train a spell (or reach level 10).
- Expect: (the harness's model, not yet seen in game) a spell landing on an empty button changes its key without a word; one that takes a key says both in one chat line ("Overpower is now on 3. Thunder Clap moved to 4."); a spell the game placed by itself may move; the button with your macro and the key you rebound stay as you set them from then on; nothing changes while the switch is off, and the next spell catches up; a talent's spell lands like a trained one; the second character gets one question ("Want Vanguard to put your new spells on keys?"), whose "Set up keys" opens the wizard with the box ticked, and is never asked again. Nothing changes during a fight; it happens when the fight ends.
- If it fails, paste: what chat said, a screenshot of the bars, the game setting's name, and `/vg errors`.

### 33.168 Calm HUD with the game's locked frames

- Do: in retail (where the error was first seen) and on WoW Forever, `/reload`, then open Options → General, switch the Calm HUD on, set every part to Dim, then to Hide, then back to Leave as is; mouse over each part while it is quiet. Do the same in a dungeon. On a character with a bar addon loaded, open key setup.
- Expect: no "cannot replace a forbidden script handler" or "Lua Taint: Vanguard" entry in `/vg errors`; each part still comes back to full strength under the mouse. Key setup names the bar addon ("You use <addon> for your bars…"), never "table: 0x…".
- If it fails, paste: `/vg errors` and which part you had set when it appeared.

### 33.169 Your buffs' hover with the Calm HUD

- Do: on WoW Forever, `/reload` with the Calm HUD on (your buffs set to Dim), then mouse over your buffs, over a single buff icon, and away again.
- Expect: no "PlayerAuras: Button:HookScript(): … cannot replace a forbidden script handler" entry in `/vg errors` after the reload (seen 2026-11-04). Your buffs come up to full strength under the mouse and dim again when it leaves. Note whether moving the mouse straight onto a buff icon from outside brightens them (the game keeps its buff icons' hover from addons, so only the space around them may count).
- If it fails, paste: `/vg errors`.

### 33.170 The Cooldown Manager fits between your frames

- Do: on WoW Forever with the game's Cooldown Manager on and Vanguard placing it (Cooldowns page), track enough spells that the essential row holds 10 or more icons, then `/reload`. Learn or untrack a spell. Change the row's icon size in Edit Mode, close Edit Mode. Enter a fight and use a cooldown.
- Expect: the essential, utility and tracked-buff rows sit centered between your player and target frames, each shrunk just enough to fit its spot; a row twice as wide as the gap or more is drawn at half size and may reach a little past the frames. A row that fits keeps its full size. After a change it fits again (after the fight, if you were in one); while Edit Mode is open the row keeps the size it had. Nothing in `/vg errors`.
- If it fails, paste: a screenshot of the bottom of the screen, the row's icon count, and `/vg errors`.

### 33.171 The HUD rises to sit under your character

- Do: on WoW Forever at 1440p with Pixel-perfect on (and once at 1080p with the game's own UI scale), with the Cooldown Manager on and tracking 10 or more spells, run `/vg reset all` (or start a fresh profile) and `/reload`. Stand still in an open field at the default camera distance, then target an enemy and cast. Then set the game's UI scale so the screen is 768 units tall (or pick Fit in setup's screen step) and look again.
- Expect: the action bars, your frames, cast bar and cooldown rows sit together as one block whose top ends just under your character's feet, not at the bottom edge; the XP bar, chat and bag bar stay at the edges. On the tall screen the essential cooldown row has its own line under your frames at full size (or shrunk only when it holds more than about 560 units of icons), and nothing overlaps the debuffs under your target. On the 768-tall screen the layout is the one it always was. Note how far the block's top is from your feet, and whether it should sit higher or lower.
- If it fails, paste: a screenshot at each scale, your resolution and UI scale, and `/vg errors`.

### 33.172 Nameplates never draw a dark box

- Do: on WoW Forever with Vanguard's nameplates on, walk up to a row of training dummies (or a group of mobs) from out of plate range, several times, from different distances and with the camera turned away and back. Target one, then another.
- Expect: every plate is the bar with its name and level; no plate shows a see-through dark or solid black box over and around its bar (seen 2026-11-04). If one flickers in for a moment, it is gone within half a second. Your target's plate keeps its thin accent border and glow.
- If it fails, paste: a screenshot, whether the box went away after half a second, your resolution and UI scale, and `/vg errors`.

### 33.173 Key setup's Ready step names each stance page, and an unticked change stays yours (Forever)

- Do: On a Forever warrior with Battle and Defensive Stance, open /vg, Action bars, Your keys, press Set up keys, Show me and Next; on the Ready step read the rows for keys 1 to 6, untick one change, leave Place new spells as I learn them ticked, press Apply, then learn a new spell or gain a level.
- Expect: Keys 1 to 6 read like "1 in Battle Stance: Heroic Strike added to your bar" and "1 in Defensive Stance: Sunder Armor added to your bar", no row is cut off or runs over its tick box, and after learning the unticked key and button are exactly as they were, with no chat line about a spell moving there.
- If it fails, paste: a screenshot of the Ready step and the chat lines after learning

### 33.174 Key setup places the top rank (Forever)

- Do: On a Forever character of level 10 or higher with a spell that has more than one rank (a mage with Frostbolt or Fireball, a priest with Smite), open /vg, Action bars, Your keys, press Set up keys, go through the steps and press Apply. Then hover the key that got that spell.
- Expect: The tooltip shows the highest rank you know, not Rank 1, and /vg ranks lists nothing out of date for those buttons.
- If it fails, paste: the key's tooltip text and the output of /vg ranks

### 33.175 Free keys on Your keys are crisp (Forever)

- Do: Open /vg, Action bars, Your keys, and look at the keyboard in the default, Classic and Vellum looks.
- Expect: Every free key's name is a readable grey and its border is as crisp as a bound key's; the free keys are no longer faded.
- If it fails, paste: a screenshot of the Your keys card and the output of /vg errors

### 33.176 Place new spells switch follows Put back at once (Forever)

- Do: With key setup applied and Place new spells as I learn them on, open /vg, Action bars, Your keys and leave the window open; press Put everything back and confirm.
- Expect: The Place new spells switch turns off at once, without closing and reopening the window (right-click putting back the last changed key does the same).
- If it fails, paste: a screenshot of the Your keys tab after confirming

### 33.177 Frame buffer left on after a quick reopen (both)

- Do: Type `/vg framebuffer` to turn it on. Close the options window with Escape and open it again within a tenth of a second (Escape, then `/vg` at once). Repeat once closing in combat and reopening before the fade ends.
- Expect: The window looks the same as normal afterwards, with no ghosted or doubled translucent borders and no change when hovering or resizing it; it is only buffered while it fades.
- If it fails, paste: a screenshot of the window and the output of /vg framebuffer.

### 33.178 Blood Oath readable on the AFK screen (both)

- Do: On a Horde character with the Faction look and the AFK scene switches on, type /afk and look at the passage under the card; repeat on an Alliance character.
- Expect: The Blood Oath (Horde) and Varian's letter (Alliance) read clearly on a dark band behind them, over the canyon sand and the keep; the band is not so heavy that it looks like a black bar across the painting.
- If it fails, paste: a screenshot of the AFK screen

### 33.179 Cooldown Manager row follows its spot's scale, with one-pixel borders (both)

- Do: Turn on the Cooldown Manager and track ten or more cooldowns on the Essential row, run /vg unlock, right-click the Cooldowns handle, set its scale to 150%, press Done and Save and lock; then change Icon Size in Edit Mode and close Edit Mode.
- Expect: The icons grow with the handle and stay centered in it, a long row is shrunk to the handle's scaled width and no more, and every icon keeps a thin border one screen pixel thick with the icon inset by the same amount (at 150%, after the Icon Size change, and back at 100%).
- If it fails, paste: a screenshot of the Cooldowns handle and the Essential row, with the handle's scale and the Edit Mode Icon Size.

### 33.180 Talking head and Loss of control scale (both)

- Do: Run /vg unlock, right-click the Talking head handle and set its scale to 150%, then do the same for Loss of control. Trigger a talking head (talk to a quest NPC that speaks) and a stun or fear, or use Edit Mode's preview of each.
- Expect: Each game frame grows with its handle. Loss of control also keeps whatever Size you set in Edit Mode (its Size 150% at a handle of 100% looks 150%).
- If it fails, paste: a screenshot of the handle and the frame

### 33.181 Exit without saving after a situation change (both)

- Do: With a Raid override saved, run /vg situation record raid, /vg unlock, then Stop and save (the frames stay unlocked). Click Exit without saving, then /reload.
- Expect: The info strip is at its base spot after the reload, not at the Raid override's spot; Raid still applies its own layout when you join a raid.
- If it fails, paste: /vg situation, plus the info strip's position from /vg unlock

### 33.182 Camera zoom comes back when Quiet is off (both)

- Do: Note your own zoom with /run print(GetCVar('cameraDistanceMaxZoomFactor')). Under Game windows set Quiet's furthest camera zoom to 2.6 times, then under Modules turn Quiet off, and print the CVar again.
- Expect: The second print shows the value you noted at first. Switching to a profile whose zoom is "The game's setting" and reloading also shows your own value.
- If it fails, paste: the two /run print lines

### 33.183 Raid preview follows the raid mover and loading screens (Forever)

- Do: Run /vg preview 40, then /vg unlock, set the raid frames' Scale to 80% in the right-click popover, set Opacity to 50%, then Reset, then take a portal or loading screen.
- Expect: The preview shrinks and fades with the Scale and Opacity, goes back to full size on Reset, and stays on the left big-raid spot through Reset and the loading screen instead of jumping to the centre.
- If it fails, paste: a line saying which step moved the preview and where it ended up.

### 33.184 Game pet frame stays hidden after Edit Mode (Forever)

- Do: On a hunter or warlock with a pet out and Replace the default unit frames on, use an Edit Mode layout in which the game's Pet Frame was moved off its default spot before Vanguard (or move it, then switch layouts), then open Edit Mode and close it.
- Expect: Only Vanguard's pet frame shows; the game's pet frame does not appear anywhere on screen. The durability figure is also hidden when the Info strip is on.
- If it fails, paste: /vg probe output and where the second pet frame sits.

### 33.185 Ready check marks: unanswered turns to the cross, no resurrection arrow over them (Forever)

- Do: In a raid after a wipe, with one dead player being resurrected by a healer and one other member AFK, have the leader start a ready check and let it time out.
- Expect: While the check runs, the dead player's tile shows only its ready check mark (no resurrection arrow drawn over it); when the check ends, the AFK member's grey waiting dots turn to the red cross at once, the marks clear about six seconds later, and the resurrection arrow then comes back.
- If it fails, paste: a line naming each of the two tiles and the marks it showed during the check, at its end and six seconds after.

### 33.186 Summon out of a starting area is left to you (Retail)

- Do: With Accept summons on (Game windows, Auto-accept), have a party member summon a character standing in Exile's Reach.
- Expect: The summon is not taken and the game's starting-area summon prompt stays up for you to answer.
- If it fails, paste: the chat lines from the summon and the text of any summon prompt shown

### 33.187 Shared quest follows its own switch and names the sharer (Forever)

- Do: Switch on Accept quests and Accept shared quests (Quests, Automation), then have a party member share a quest with you.
- Expect: The quest is accepted and chat says "Accepted: <quest> (shared by <their name>)".
- If it fails, paste: the chat line, and what the dialog's name and portrait showed if it stayed open

### 33.188 Quest on another continent is never the nearest (Forever)

- Do: Watch one quest in Kalimdor and one in the Eastern Kingdoms, set the tracker's order to nearest first with Follow the nearest quest on, and stand on one of the two continents.
- Expect: The arrow follows the quest on your own continent and the tracker lists the other-continent quest last.
- If it fails, paste: the /vg questdata output for the other-continent quest id

### 33.189 Quest dialog: modified number keys reach your bars, and the scroll place holds (Forever)

- Do: Open a quest with a long text in Vanguard's dialog, scroll down, hover a reward card so its item loads, then press a number bound with Shift, Ctrl or Alt on a bar (Ctrl-1, say).
- Expect: The text stays where you scrolled to, the bound bar action fires and the dialog picks nothing.
- If it fails, paste: the quest name, the binding you pressed and what the dialog did

### 33.190 World map: Clear waypoint beside the quest panel toggle, and every quest counted after browsing (Forever)

- Do: Type /way 45 60, open the windowed world map with its quest panel up, click the quest panel toggle in the bottom right corner twice, browse to another zone, close the map, then open Vanguard's quest log.
- Expect: The toggle is fully visible and folds and unfolds the quest panel, Clear waypoint sits to its left, and after the map closes the XP line under the tracker and the quest log's count include every quest in your log.
- If it fails, paste: which part failed, the quest count in Vanguard's log header and the number of quests in the game's own log

### 33.191 Day/night ring leaves the old minimap spot (Forever)

- Do: Type /vg unlock, drag the minimap to the middle of the screen, then type /vg lock.
- Expect: No day/night ring is left in the top-right corner where the game's minimap used to be.
- If it fails, paste: the output of /dump MinimapCluster.DielFrame:GetAlpha()

### 33.192 Merchant quantity window and junk sale (WoW Forever)

- Do: on WoW Forever, with gray items in your bags and Sell junk on (Town and gear, Merchants), open a merchant that sells stackable items; then shift-click item A, and without closing the quantity window shift-click item B and press Max.
- Expect: the grays are sold as the merchant opens (with or without the game's Sell All Junk button), and the Stack/Max panel and its Max line follow item B at once, so Max never buys item A.
- If it fails, paste: `/vg errors` and the output of `/run print(C_MerchantFrame.IsSellAllJunkEnabled())`.

### 33.193 Forever bank page tabs, bag slots and purchase line (WoW Forever)

- Do: on WoW Forever, open the bank and look at the page tabs on its right side, the row of bank bag slots at its foot and, with a bag slot left to buy, the Bag Slots and Costs lines, the money and the Purchase button; then switch pages.
- Expect: the page tabs are the theme's side tabs, clear of the panel's edge, with their picture kept and the shown page raised; the bag slots take the item-slot look; the lines, money and Purchase button are in the theme, still after the page switch.
- If it fails, paste: a screenshot of the bank and the `/vg errors` output.

### 10.9b Talent plan order (WoW Forever)

- Do: open the talents window, switch Plan on and plan two talents in different rows. Press Order... on the bar. Press Up on the lower one, then Top row first. Set the order again and, with points to spend, press Spend planned.
- Expect: the list shows each planned talent numbered with the points still to buy; Move up and Move down reorder it at once; Top row first puts it back top row first; Spend planned buys in the list's order (a talent whose row is not open yet waits) and applies as before; nothing changes in a fight; no error.
- If it fails, paste: `/vg errors`.

### 33.194 Talent planner on the other spec's tab and either-or parents (WoW Forever)

- Do: on WoW Forever, on a dual-spec character, open the talents window with Plan on and a few talents planned (one of them, if the tree has one, a talent with two arrows into it, planned with only one of its parents); click the other spec's tab, then back.
- Expect: on the other spec's tab no badges, ring or red marks show; back on your active spec they return at once, and the talent with two parents is not red.
- If it fails, paste: `/vg errors` and a screenshot of the talents window.

### 33.195 Trainer memory: class trainer kept, pet trainer left out (WoW Forever)

- Do: on WoW Forever, on a hunter with Trainer memory on (`/vg` → Spell ranks), open your class trainer with spells you can't learn yet, close it, open the pet trainer (Beast Training), close it, then run `/vg trainers next`.
- Expect: the list shows the class spells with the level each is learned at, and no pet skills.
- If it fails, paste: the `/vg trainers next` output and `/run print(select(4, GetTrainerServiceInfo(1)))` with the class trainer open.

### 33.196 No upgrade line on a ring you wear (WoW Forever and Retail)

- Do: on either client, wear two rings of different strength and hover the better one on the character pane.
- Expect: its tooltip has no "Upgrade +N% (estimate) vs ..." line, while a better ring in your bags still shows its line and its arrow.
- If it fails, paste: the worn ring's tooltip text and the `/vg errors` output.

### 33.197 Chat text size and a closed tab's history (WoW Forever)

- Do: on WoW Forever, set `/vg` → Chat → Chat text size to Large, then back to "The game's chat setting"; with Chat history on, make a tab called Trade, chat in it, close it from its tab menu, make a tab called Loot and `/reload`.
- Expect: the text goes back to the tab's right-click Font size at once, without a reload, and after the reload the Loot tab is empty while the main tab gets its saved lines back.
- If it fails, paste: the `/vg history` output and the tab's right-click Font size.

### 33.198 Cast bar seconds left (Forever and Retail)

- Do: Turn on the player cast bar and cast a spell of about 2.5 seconds, then do the same on a target's cast bar (target a casting enemy or a friend casting).
- Expect: The bar fills smoothly and the seconds left count down at its right edge, ending at 0.0.
- If it fails, paste: the cast bar's right-hand text and whether the bar fills (screenshot), plus `/vg probe` output.

### 33.199 Devourer soul fragments and Ebon Might bars (Retail)

- Do: With Replace the default unit frames on, play a Devourer Demon Hunter, gain soul fragments, then enter Void Metamorphosis; then play an Augmentation Evoker and cast Ebon Might.
- Expect: A thin bar under the player frame fills with the soul fragment count (switching to the Silence the Whispers count in Void Metamorphosis, full at the Collapsing Star's cost), and for the Evoker fills with the seconds left of Ebon Might (full at 20 seconds) and empties as it runs out (out of combat; note whether it stays empty in a fight); the essence pips stay for the Evoker. No bar in other specs.
- If it fails, paste: `/dump C_Spell.GetSpellMaxCumulativeAuraApplications(1225789)` and `/dump GetCollapsingStarCost()` for the Demon Hunter, or `/dump C_UnitAuras.GetPlayerAuraBySpellID(395296)` for the Evoker.

### 33.200 Interrupt mark for the retail classes (Retail)

- Do: On a Death Knight (or a Hunter, Druid, Monk, Paladin, Demon Hunter or Evoker), leave Interrupt mark on (Unit frames, Cast bars), and target an enemy casting an interruptible spell. Then use your interrupt.
- Expect: A filled diamond shows beside the target cast bar while the interrupt is ready, and a hollow dim one sweeps while it recovers; no diamond on an uninterruptible cast.
- If it fails, paste: the output of `/dump C_SpellBook.IsSpellKnown(47528)` (use your class's interrupt id) and your class token.

### 33.201 Character pane sidebar tabs and weapon slots flat (Retail; H7-1-1, H7-1-2)

- Do: On Retail with the game windows skin on, open the character pane, click the three small tabs above the stats half in turn (Titles, Equipment Manager, Stats), and look at the main-hand and off-hand slots at the bottom.
- Expect: The three tabs have no bronze tab art, only their icons on a flat look, and the open side's tab shows the selected look, moving as you click; there is no bronze strip beside the main hand or the off hand, and the weapon icons and quality borders still show.
- If it fails, paste: a screenshot of the character pane with the Titles side open.

### 33.202 Reputation detail box and currency options themed (Retail; H7-1-R1, H7-1-4, H7-1-3)

- Do: On Retail, open the character pane's Reputation tab, click a faction, then click a different one you can move to inactive; then open the Currency tab and click a currency row.
- Expect: The reputation detail box and the currency options box are flat theme panels with no bronze dialog border or parchment, and their "Move to inactive" / "Unused" labels stay light after each click, never gold.
- If it fails, paste: a screenshot of the reputation detail box after the second click and one of the currency options box.

### 33.203 Group finder and PvP category cards (Retail; H7-2-1, H7-3-1, H7-3-2)

- Do: On Retail, open the group finder (I), click Dungeon Finder, Raid Finder and Premade Groups in turn while moving the mouse over each card, then open the PvP tab and do the same with its cards.
- Expect: No blue shadow strips or bright vertical rule over the left column, no blue plate lights up on hover, and the open card has an accent-coloured edge (the others the normal edge), following each click on both pages.
- If it fails, paste: a screenshot of the card column with the mouse over a card, and which card the game has open.

### 33.204 Moved windows: Reset and a UI scale change (both clients; H7-7-1, H7-7-2)

- Do: On either client, drag the character pane away and leave it open, change the UI scale in the game's settings, then press Esc, drag the game menu to one side, open Vanguard's options, Game windows, press Reset window positions and press Esc again.
- Expect: The character pane stays where you dropped it through the scale change, and after Reset the game menu opens in the middle of the screen without a /reload.
- If it fails, paste: /vg probe output and which window ended up where.

### 33.205 Ready check shows no empty panel to its caller (both clients; H7-9-1)

- Do: On either client, as party or raid leader start a ready check (/readycheck) and watch the middle of the screen, then have another member start one.
- Expect: While your own check runs no empty dark panel or corner brackets sit mid-screen, and the dialog another member's check opens still has the flat Vanguard panel with its corners behind it.
- If it fails, paste: a screenshot of the middle of the screen during your own ready check.

### 33.206 Bottom tabs sit below the panel (Retail; H7-4-1, H7-9-2)

- Do: On Retail with the tabs group and the Group finder, PvP and Adventure Guide switch on, open the Adventure Guide, close it and open it twice more; then open the spellbook and talents window (N) and a profession window.
- Expect: In all three windows the row of bottom tabs starts just below the panel's bottom edge, with the panel border not running behind them, and the Adventure Guide's tabs stay there on every open.
- If it fails, paste: a screenshot of the bottom edge of the window whose tabs sit under the panel.

### 33.207 New mark in the greeting window (Forever)

- Do: On WoW Forever, with Quest guidance's New mark on, talk to a quest giver that opens the old greeting window (no gossip) and offers or holds a quest that is new in WoW Forever.
- Expect: That quest's line in Vanguard's quest dialog ends in the accent "New" mark, as gossip quest givers' lines do; other quests carry none.
- If it fails, paste: `/vg questdata` with that quest giver open.

### 33.208 Percent on weighted scenario progress (Retail)

- Do: On Retail, enter a scenario or delve whose tracker shows a progress bar (not a Mythic+ key), and compare Vanguard's tracker line with the game's bar (switch Vanguard's tracker off to see it).
- Expect: The line for the bar ends in a percentage ("Enemy forces 45%") that matches the game's bar; a stage the game draws as one bar shows its description with the percent instead of a criteria list.
- If it fails, paste: the scenario's name, Vanguard's lines and what the game's own tracker shows.

### 33.209 Tracked appearances, decor and Endeavor tasks in the tracker (Retail)

- Do: On Retail, with Vanguard's quest tracker on, track an appearance you do not own from the Collections window (and a Housing decor piece if you have one) and an unfinished Endeavor task from the Housing Endeavors tab, then right-click each new tracker row.
- Expect: The appearance (and decor) sit under a "Collections" heading after your quests, each with its source line as the game's own tracker words it; the task sits under an "Endeavors" heading after the Traveler's Log with one line per unfinished requirement ("3/9 Logs"); right-clicking a row stops tracking it and the row goes.
- If it fails, paste: the item's or task's name and the lines the game's own tracker shows for it (switch Vanguard's tracker off to see it).

### 33.210 Retail tracker sections in the game's order (Retail)

- Do: On Retail, with Vanguard's quest tracker on, stand in an area with a bonus objective and a world quest that use a quest item, and track a quest, an achievement with no criteria list (a feat, say), a Traveler's Log activity and a profession recipe; then switch Vanguard's tracker off and on to compare with the game's own.
- Expect: Vanguard's headings run in the game's order: Quests, Achievements (not "Legacy challenges"; the feat shows its description under its title), Traveler's Log, Recipes, Bonus objectives, World quests; the bonus objective and the world quest each have their item button beside them.
- If it fails, paste: the headings of Vanguard's tracker from top to bottom and the names of the rows that looked wrong.

### 33.211 Currency reward choice (Retail)

- Do: On Retail, talk to a quest giver whose reward choices include a currency next to items, hover each reward card, then open the same quest in Vanguard's quest log and hover its cards.
- Expect: Every card shows its name and icon (the currency with its amount) in both windows, and the currency's tooltip names the currency; picking it and completing hands in that choice.
- If it fails, paste: `/vg probe` with the quest open.

### 33.212 Quest log hides world quests and unfinished bounties (Retail)

- Do: On Retail, stand in a world quest or bonus objective area (or hold a bounty quest you have not finished) and open Vanguard's quest log with L.
- Expect: The world quest, the bonus objective and the unfinished bounty are not listed, no zone header sits empty, and the "{count} quests" title matches the count in the game's own log.
- If it fails, paste: the quest log's count line and the zone headers listed.

### 33.213 Send a group to the bank lands on the open tab (Retail and Forever)

- Do: Make a group holding an item you carry (put one stack in the reagent bag too if you have one), open the bank, select the Warband tab, then choose Groups > Send <group> to the bank (or /vg bag deposit <group>). Repeat on a character bank tab. Also try an item that can still be refunded.
- Expect: Stacks land in the tab that is open (Warband or character), the reagent-bag stack moves too, the chat count matches what moved, and a refundable item stays in your bags with the line "N refundable stack(s) stayed in your bags."
- If it fails, paste: the chat lines the command printed and the name of the bank tab that was open

### 33.214 Private aura spots by the target and on raid tiles, Raid debuffs and HoTs off (Retail)

- Do: On Retail with the default layout, switch off Raid debuffs and HoTs (Raid frames on), /reload, then in a boss fight that puts a private aura on raiders, target an affected raider who has a target of their own so the target of target frame shows.
- Expect: The aura's icon shows just right of the target frame, standing on top of the target of target frame without covering it, and it also shows in the middle of that raider's Vanguard raid tile.
- If it fails, paste: a screenshot of the target frame row and of the raid tiles

### 33.215 Bank buying tab shows selected (Retail)

- Do: Open the bank and click the plus tab on the right side that buys a new bank tab.
- Expect: The plus tab shows the same selected glow the bought tabs show when picked, while the purchase panel is open.
- If it fails, paste: a screenshot of the bank's right-side tabs

### 33.216 XP bar hides at the level cap, honor shows (Forever and Retail)

- Do: On a max-level character with the XP data bar on, look at the XP bar (on Retail, with Show honor as experience ticked in the honor level's right-click menu).
- Expect: On Forever no XP bar at the cap; on Retail the bar reads "Honor level N" with its progress instead of XP.
- If it fails, paste: `/dump GameRulesUtil.IsPlayerAtEffectiveMaxLevel()`, `/dump UnitXPMax("player")` and a screenshot of the bar

### 33.217 Ranged weapons compare with the hands (Retail)

- Do: On a Retail hunter wearing a bow, gun or crossbow, hover a better and a clearly worse ranged weapon in your bags.
- Expect: The tooltips say "Upgrade +N%" and "Downgrade -N%" against your worn weapon, never "Upgrade: fills an empty slot", and the bag arrow marks only the better one.
- If it fails, paste: the tooltip text of both bag weapons and of the worn one

### 33.217a No upgrade line on an off-hand item beside a two-hander (WoW Forever and Retail)

- Do: Wear a two-handed weapon with Gear upgrades on. Hover a shield, a held-in-off-hand item and an off-hand weapon you can use, in your bags and on a quest reward; open the combined bag. Then wear a one-hand weapon with the off hand empty and hover the same items.
- Expect: Beside the two-hander none of them says "Upgrade: fills an empty slot" and none has an arrow. With the one-hand weapon worn and the off hand empty they say "Upgrade: fills an empty slot" again.
- If it fails, paste: the tooltip text of the off-hand item and of the worn weapon

### 33.218 Gear weights follow the specialization (Retail)

- Do: On a Retail Holy paladin or Restoration druid outside a group, with Gear upgrades on, run `/vg weights` and hover an Intellect piece in the bags; then switch to a damage specialization (Retribution or Balance) and do the same.
- Expect: As a healer `/vg weights` says "healer" and the Intellect piece is not marked a downgrade for its stats; after the switch, without a reload, it names the damage kind of that specialization's main stat (strength for Retribution, caster for Balance).
- If it fails, paste: the output of `/vg weights` and the tooltip line

### 33.219 Prep buff checks skip buffs nobody in the group can give (Retail)

- Do: On Retail with Instance prep buff checks on (Town and gear), in a group with no warrior, shaman or evoker (and not one yourself), run `/vg prep`; then have a warrior join and run `/vg prep` again.
- Expect: First no Battle Shout, Skyfury or Blessing of the Bronze row; after the warrior joins, a Battle Shout row appears while you lack the buff.
- If it fails, paste: the card's rows and the output of `/vg prep buffs`

### 33.220 No Forever-only ammo, shard, reagent or bandage figures (Retail)

- Do: On a Retail hunter (then a warlock) with no bandages, the Info strip on with its ammo and shards blocks ticked and Instance prep on, look at the strip, then step into a dungeon and run `/vg prep`.
- Expect: The strip shows no "ammo" figure on the hunter and no "shards" figure on the warlock, and the prep card has no reagent, ammo, soul shard or bandage row (it stays away unless food, potions, durability or a Keep-stocked item is short).
- If it fails, paste: a screenshot of the Info strip and the output of `/vg prep`

### 33.221 Renown bar is blue (Retail)

- Do: With the Reputation data bar on, watch a major (renown) faction, then an ordinary faction.
- Expect: The renown faction's bar is blue; the ordinary faction's bar takes its standing colour as before.
- If it fails, paste: a screenshot of the bar for each faction

### 33.222 Housing storage, collection and plot tooltip art (Retail)

- Do: On Retail with the Game windows skin on, enter house edit mode and open the decor storage drawer; then open the housing dashboard's Collection tab; then open the house finder and hover a plot on the map.
- Expect: The storage drawer has no wooden header band or top-right corbel over its dark panel, the Collection tab's category column is flat like the Catalog tab's (no wooden backdrop or corbels), and the plot tooltip is a flat dark panel with no grey arrow under it.
- If it fails, paste: a screenshot of the part that still shows wood or the arrow, and `/vg errors`.

### 33.223 Delve header rows in the tracker (Retail)

- Do: On Retail with Quests on, enter a delve and look at the tracker under the delve's heading and stage line; lose a life or let a counter change.
- Expect: Under the stage, one row per counter the game's delve header shows (such as lives), an "Affixes: ..." row and "Reward chest not earned" (or "earned"), and the counter row changes when the counter does.
- If it fails, paste: a screenshot of the tracker and `/vg errors`.

### 33.224 Crafting order minimum-quality icon (Retail)

- Do: On Retail with the Game windows skin on, open the professions window, Crafting Orders tab, and open an order whose customer set a minimum quality above 1.
- Expect: The minimum-quality pip shows beside the output name in the order details, on the flat inset.
- If it fails, paste: a screenshot of the order details and `/vg errors`.

### 33.225 Crafting orders recipe list (Retail)

- Do: On Retail with the Game windows skin on, open the professions window's Crafting Orders tab, click a recipe in the left list, hover another, then search the list for nonsense.
- Expect: The list sits on the flat theme inset with no bronze border, the clicked row is selected and the hovered row lit as on the Crafting tab's list, and the "no results" text is in the theme's light colour.
- If it fails, paste: a screenshot of the list and `/vg errors`.

### 33.226 Small mover handles while recording (both clients)

- Do: On either client, in /vg > Situations record Raid (or type /vg situation record raid), then Unlock the frames.
- Expect: The banner says "Editing as: Raid"; the vehicle exit and menu bar handles show only their name on one line, and wider handles such as the info strip show "Info strip · recording Raid".
- If it fails, paste: a screenshot of the handles and `/vg situation list`.

### 33.227 Beta-data notice stays out of Retail (Retail)

- Do: On Retail, after 4 November 2026, log in, open /vg, Town and gear, then type /vg launch and /vg help.
- Expect: No "Still saved from the beta" line at login, no "Data from the beta" section on the page, /vg launch says Unknown command and /vg help has no launch line.
- If it fails, paste: the chat lines from login and the /vg launch reply.

### 33.228 Info strip has no Ammo or Soul shards switch (Retail)

- Do: On Retail, open /vg, Map, and read the "Strip under the minimap" switches.
- Expect: Neither "Ammo (hunters, warriors, rogues)" nor "Soul shards (warlocks)" is listed; Gold is followed by Clock.
- If it fails, paste: a screenshot of the Map page.

### 33.229 Reset this page restores Health as and Show levels (Forever)

- Do: On WoW Forever, open /vg, Unit frames, set Health as to Value and untick Show levels, then press Reset this page and confirm.
- Expect: Health as reads Percent, Show levels is ticked again, and Reset this page is dimmed afterwards.
- If it fails, paste: a screenshot of the Unit frames page and the /vg errors output.

### 33.230 Probe lists the real class bars, Devourer included (Retail)

- Do: On Retail, on a Paladin, Monk, Mage, Rogue, Druid or Devourer demon hunter with its class bar showing, run /vg probe and open the "Client checks (Forever and retail)" section.
- Expect: Your class's bar row (for example "PaladinPowerBarFrame: present, shown") reads present, not missing or "shown state not readable", and the list includes DevourerFuryBarFrame, RogueComboPointBarFrame and DruidComboPointBarFrame.
- If it fails, paste: the Client checks section of the /vg probe report and your class and spec.

### 33.231 Game objective tracker stays hidden after Edit Mode (both clients: Forever and Retail)

- Do: With Vanguard's quest tracker on and at least one quest watched, open Edit Mode (/editmode), then close it. Repeat after switching to another Edit Mode layout, and once with the game's objective tracker dragged to a new spot in a saved layout.
- Expect: Only Vanguard's quest tracker shows on the right edge. The game's own objective tracker never reappears, beside it or over it.
- If it fails, paste: a screenshot of the right edge and the output of /vg probe

### 33.232 Reset arrows and Reset this page on Action bars, Healing, Unit frames and Talents (both)

- Do: Type `/vg`. On Action bars turn on bar 4 and set bar 1's Buttons to 6; on Healing untick Shields; on Unit frames switch Health as to the other choice and untick Show levels; on Forever also open Talents and untick the level-up prompt. On each of those pages look for the accent reset arrow left of each changed caption, then press Reset this page and confirm.
- Expect: Each changed row shows a reset arrow and Reset this page is on; no bar's Button size row shows an arrow you didn't cause. After the reset: bar 1 has 12 buttons and bar 4 is off (after a reload), Shields is ticked, Unit frames is on Percent with levels (Forever) or Value without levels (Retail; the level change shows after a reload), and the level-up prompt is ticked.
- If it fails, paste: the page and row that showed no arrow (or an arrow you didn't cause), the value it went back to, and the client.

### 33.233 Camera zoom stays put after Quiet is switched off (both)

- Do: Type `/vg`, open Modules and switch Quiet the game on, then on Game windows pick a furthest camera zoom. Back on Modules switch Quiet off, return to Game windows and pick a different furthest zoom (or press Reset this page there). Zoom out with the mouse wheel.
- Expect: The furthest zoom stays at the game's own value from before Quiet was on; the new pick is only saved. Switching Quiet on again applies it.
- If it fails, paste: the zoom you reached with Quiet off and the value of `/run print(GetCVar("cameraDistanceMaxZoomFactor"))`.

### 33.234 A profile string from the other client keeps this client's defaults (both)

- Do: On one client (Retail or WoW Forever) with Health as, Show levels and the instance-prep bandage count left alone, open Profiles and copy the whole-profile export. On the other client open Profiles, import that string into a new profile and reload with it.
- Expect: Health as, Show levels and the bandage count show this client's own defaults (Forever: Percent, levels on, 10 bandages; Retail: Value, no levels, 0 bandages), not the other client's. A value you had changed on the first client (for example Percent on Retail) comes across as you set it.
- If it fails, paste: the three settings as shown after the reload and which client made the string.

### 33.235 Picking a profile on a spec that has its own says the spec wins (both)

- Do: Type `/vg`, open Profiles and give the current spec (on Forever, Secondary or Primary talents) a profile of its own, for example Heal. Then click Use on a different profile such as Solo.
- Expect: Chat says "Spec 2 uses Heal. It switches back at the reload; Stop spec switching on the Profiles page keeps your pick." and the Profiles page reads "This character uses Solo until you reload, then Heal." After /reload the character is on Heal. With Stop spec switching pressed first, the pick stays after the reload.
- If it fails, paste: the chat line (or its absence) and the page's "This character uses" line.

### 33.236 Reload tags clear their captions after a Font change (both)

- Do: Type `/vg`, open the Modules page and look at the "(reload)" tags beside the module names. Open General, change Font to the game's font, then open Modules again (no reload).
- Expect: Every "(reload)" tag on Modules starts after its module name ends, with a small gap; none draws over a name such as Unit frames, Cast bars or Target and focus auras. Switching Font back and reopening Modules looks just as clean.
- If it fails, paste: the module names whose tag overlaps, and the Font you switched to.

### 33.237 Options opened in a fight takes the keyboard after it (both)

- Do: Type `/reload` and do not open `/vg`. Start a fight (attack a training dummy or a mob) and, while in combat, type `/vg` for the first time this session. Keep the window open until you are out of combat, then press Down and Tab without clicking in the window.
- Expect: While in combat the keys still move your character. Once the fight ends, Down opens the next page and Tab puts the accent ring on a setting, with no click needed first.
- If it fails, paste: whether Down or Tab did anything, and any Lua error.

### 33.238 Gaps row reads the Cooldown Manager's spells after a reload (both)

- Do: Under /vg > Cooldowns tick Gaps row and Add the manager's cooldowns, then /reload (and once log out and back in) and stay out of combat.
- Expect: The manager's tracked spells show on the gaps row straight after the load screen, without a spell change or a fight.
- If it fails, paste: a screenshot of the gaps row beside the manager's essential and utility rows, and /vg errors.

### 33.239 Roll tracker orders a boss's drops (Retail)

- Do: On Retail, in a group, finish a loot roll after a boss that dropped five or more items, with the roll tracker's loot rolls on.
- Expect: The panel lists the last four items in the same order as the game's loot history window, the newest one last.
- If it fails, paste: the item names in the panel in order, and the order in the game's loot history.

### 33.240 Big roll round keeps the item line (both)

- Do: In a group of 13 or more, have the leader start a /roll round while a loot item is still being rolled on in the group loot window.
- Expect: The roll tracker panel shows the heading and the highest 12 rolls, with the item's link line as the last line; `/vg rolls` still lists every roll.
- If it fails, paste: the panel's last three lines.

### 33.241 Info strip XP rows while XP gain is locked (Forever)

- Do: Level for a few minutes with the info strip's XP rows showing, then lock XP gain at the XP-lock NPC (or /reload after it).
- Expect: The XP per hour and time-to-level rows disappear from the strip, as the XP bar does.
- If it fails, paste: the info strip's rows and whether the XP bar shows.

### 33.242 Retail arrow wording without a tracker Shift-click (Retail)

- Do: On Retail, open /vg > Quests > Finding your way and read the arrow text; turn Follow the nearest quest off, track a quest on the game's map so the arrow holds it, and hover the Pin button, then click it.
- Expect: The text mentions the quest you track on the game's map and no Shift-click; the Pin tooltip title reads "Pinned (the quest you track on the map)" and the chat line after the click reads "Arrow: off until you track a quest on the map."
- If it fails, paste: the Finding your way text and the Pin tooltip's first line.

### 33.243 Mail presets and the Sell card read the reagent bag (both)

- Do: With two stacks of an ore or herb in the reagent bag, open the Send Mail tab and click a preset whose words match it; then at the Auction House put one stack on the Sell card, Post it, and press Post again.
- Expect: The preset attaches the reagent bag stacks and its chat line counts them; the Sell card finds the second stack in the reagent bag and posts it, never saying the item is not in your bags.
- If it fails, paste: the preset's chat line "<preset>: N items attached for <character>." and the Sell card's status line.

### 33.244 A left-click-only button ignores a right-click (both)

- Do: open the Vanguard options window (`/vg`). Right-click its Close button (the X at the top right) once, then left-click it once.
- Expect: The right-click does nothing and the window stays open; the left-click closes it.
- If it fails, paste: whether the window closed on the right-click, and the client (Forever or Retail).

### 33.245 Dark backings stay black in the Classic look (Forever)

- Do: In Options, General, set Theme variant to Classic look (then Obsidian). Fill your bags so the backpack button reads 0, and look at the backpack count on the menu bar; have a calendar invite waiting and look at the info strip's calendar count. Then look at a typed debuff (Magic, Curse, Disease, Poison) on a unit frame or the debuff row.
- Expect: the backpack's red 0, the invite count and the debuff type letter each sit on a black square (not bronze or grey) and read clearly.
- If it fails, paste: /vg errors

### 33.246 Key icons are cropped on Your keys (Forever)

- Do: Open Options, Action bars, Your keys with a spell or item on a bar key (also key setup step 2).
- Expect: the icon on each key has no dark bevel rim inside it, matching the click-casting grid's icons.
- If it fails, paste: a screenshot of the key and /vg errors

### 33.247 Click casting notice appears as a fight starts (Forever)

- Do: Open Options on the Click casting page and leave it open, then get pulled into a fight (attack a mob) without clicking anything.
- Expect: the line over the grid changes to "In combat: changes are kept and apply when the fight ends." as the fight starts, and back to the bindings line when it ends.
- If it fails, paste: /vg errors

### 33.248 Reload offer's Tab ring (Forever)

- Do: Change a setting that offers a reload and press Tab twice, then press Enter.
- Expect: the focus ring stays on Later and never reaches Reload; Enter closes the offer with no "Type /reload" chat line. A mouse click on Reload still reloads.
- If it fails, paste: the button the ring is on after two Tabs

### 33.249 First pop-out chat keeps Find and Copy (Forever)

- Do: Right-click a name in chat and choose the pop-out chat entry, the first one this session (or whisper someone so a new tab opens and is selected).
- Expect: Find and Copy show at the right end of the new tab's bar, and come back to General's bar when you click the General tab.
- If it fails, paste: /vg probe line, or "tiles missing" if they are not there

### 33.250 A flyout on an action bar opens Vanguard's list (both)

- Do: Drag a flyout from the spellbook (a Mage's Teleport, a Hunter's Call Pet) onto bar 1, click it and pick a spell from the list, then press its key once out of combat and once in combat, and press Escape while the list shows.
- Expect: Each click or key press opens a list of the spells you know above the button with no Lua error, picking a spell casts it and closes the list, and Escape closes it.
- Also: open the list, then mount a vehicle or start a pet battle (or anything that hides bar 1): the list goes with the bar and is still closed when the bar comes back, and Escape then opens the game menu, not nothing.
- If it fails, paste: the output of /vg errors and the spell you tried.

### 33.251 Bag and menu rows keep one slot per button on Retail (Retail)

- Do: On Retail with the bag and menu bar on, look at the bag slots over the menu slots; then open Edit Mode, set the micro menu's Size to 80%, save, close Edit Mode and look again (put it back to 100% after).
- Expect: Both times the bag slots and the menu slots have the same 4-pixel gaps, each row fills its box with no gap at the left and no button past the panel's edge.
- If it fails, paste: which row is off (bags or menu), at which Size, and the output of /vg errors.

### 33.252 Toggle Minimap hides the whole box (both)

- Do: Bind a key to Toggle Minimap (Key Bindings, Interface), then press it twice with the minimap on screen.
- Expect: The first press hides the map and Vanguard's whole minimap box (panel, bands, zone name, coordinates, corner buttons) with it; the second brings it all back.
- If it fails, paste: what stays on screen after the first press, and the output of /vg errors.

### 33.253 Your own private auras show left of your buffs (Retail)

- Do: On Retail with Your buffs and debuffs on and the Calm HUD hiding the buffs out of combat, fight a boss solo (a delve boss) that puts a private aura (a boss mechanic) on you, and look just left of your buffs block.
- Expect: The mechanic's icon and its sweep show in the row left of the buffs block while it lasts, even while the Calm HUD hides the block.
- If it fails, paste: the boss and mechanic name, and the output of /vg errors.

### 33.254 Relist picks the same variant (both)

- Do: With two bag items of the same item ID but a different random suffix (for example an "of the Bear" and an "of the Owl" cloak), let an auction of one expire and collect it from the mail so the other variant is also in your bags. Open Posting, look at the expired row in Your auctions and click Relist.
- Expect: The row says "expired · in bags" only when the exact variant is in the bags and not locked, and Relist puts that variant (not the other one) on the sell card.
- If it fails, paste: the row text, the item shown on the sell card and the two items' links.

### 33.255 Price typed with a thousands mark before its coin letter (Forever)

- Do: At the auction house, on Vanguard's Posting tab put an item on the Sell card, type 1,500g (on a German client 1.500g) into its price box and read the Your price line; then type the same into the shop filter's max price box and save the filter.
- Expect: The Your price line shows 1500 gold instead of the suggested price, and the filter keeps the 1500 gold max price.
- If it fails, paste: what you typed, the Your price line and the filter's max price as shown.

### 33.256 Group board shows another realm's same-named player (both)

- Do: On a character whose name another realm also has, read the Group board while that other player posts an LFG line in Trade or LookingForGroup, and post one of your own.
- Expect: Their post shows on the board and your own does not.
- If it fails, paste: the "Posts kept" line from /vg lfg

### 33.257 Soft reserve with a realm does not flag another realm's player (both)

- Do: With Officer loot tools on, add a reserve with a realm-qualified name (/vg loot add Bob-Stormrage <item>), then have a player named Bob from a different realm roll on that item.
- Expect: Their roll has no [SR] mark, while a roll by Bob-Stormrage (or by a bare Bob) is marked [SR].
- If it fails, paste: /vg loot list and the roll tracker's lines

### 33.258 Craft cooldown list with charges left (Retail)

- Do: With Craft queue switched on, use one charge of a recipe that has several (a transmute with 3 charges) so 2 remain, open the profession and select the recipe, then type /vg craft cd.
- Expect: The recipe is not listed as hours from ready while a charge is left. Use all the charges and repeat: it is listed with the time to the next charge.
- If it fails, paste: the output of /vg craft cd and the recipe's "N of M charges" line from the profession window

### 33.259 Sell more than 12 stacks warns about Buyback (both)

- Do: At a merchant, with a sell list or an item of 13 or more stacks in your bags (for example /vg sell on a cloth you farmed), read the Sell question, then answer Sell.
- Expect: The question ends with "Only the last 12 stacks can be bought back." and the chat line says the Buyback tab gets the last 12 back. With 12 stacks or fewer the question has no such line and the chat line promises all of them back. The Buyback tab shows 12 entries.
- If it fails, paste: the Sell question text and the chat line after it

### 33.260 Scaled alert border stays one pixel (both)

- Do: In /vg unlock, set the Loss of control spot's scale to 200%, then trigger or preview a loss of control alert (or the Talking head with its spot at 200%).
- Expect: The alert's panel border is a crisp one-screen-pixel line, the same thickness as other Vanguard panels, not a double-thick border.
- If it fails, paste: the alert name, its spot scale and your UI scale.

### 33.261 Sales ledger survives a wrong clock (Forever)

- Do: With at least one sale in Your history, quit, set the computer's date 100 days ahead, log in and open the auction house, quit, put the date right, log in, open Posting and drop that item, click Your history.
- Expect: Its sales are still listed.
- If it fails, paste: the Your history line and `/run local n=0 for k in pairs(VanguardDB.ah.ledgers or {}) do n=n+1 end print(n)`

### 33.262 API search with a padded callerID (Forever)

- Do: At the auction house type `/run print(Vanguard.API.v1.MultiSearch(" Test", {"Linen Cloth"}))`.
- Expect: Chat prints true and the Lists tab shows the list "Test search", its Linen Cloth row searched and priced.
- If it fails, paste: the chat lines and `/vg ah`

### 33.263 Delve layout comes off at the delve's door (Retail)

- Do: With a Delve override that moves a frame, enter a delve, then walk back out of its door before finishing it.
- Expect: The frame goes back to your own spot once you are outside.
- If it fails, paste: `/vg situation` and `/dump C_DelvesUI.HasActiveDelve(), IsInInstance()` outside the door

### 33.264 Keybind mode keeps empty slots after a drag (both)

- Do: Run `/vg keybind`, press the spellbook key, pick up a spell and right-click to drop it, then hover an empty bar 1 slot.
- Expect: Empty slots and faded bars stay shown and the hovered empty slot shows the accent wash until Done.
- If it fails, paste: a screenshot of the bars and `/vg errors`

### 33.265 Feedback kind row follows /vg feedback feature (both)

- Do: Type `/vg feedback feature`, then close the form and type `/vg feedback bug`.
- Expect: The form opens with Request a feature highlighted in the kind row and the want and why boxes below it; the second time Report a bug is highlighted.
- If it fails, paste: `/vg errors` and which of the two segments was lit

### 33.266 Marking quests closes the game's Abandon box (both)

- Do: In Vanguard's quest log click Abandon on one quest and leave the game's box open, Ctrl-click two other quests and click Abandon 2.
- Expect: The game's box closes as Vanguard's question opens; answering Vanguard's question removes only the two marked quests.
- If it fails, paste: which quests left the log, and /vg errors.

### 33.267 Abandoning marked quests skips one that left the log (both)

- Do: Ctrl-click two quests in Vanguard's quest log, one ready to turn in, press Abandon 2 and leave the question open; turn that quest in at its NPC, click a third quest in the log, then answer Abandon.
- Expect: Only the other marked quest leaves the log, the third stays, and chat says Abandoned 1 quest(s).
- If it fails, paste: the quest log before and after, the chat line, and /vg errors.

### 33.268 A web address alone in a message is a link (both)

- Do: In /s say only https://example.test/x, then say go http://. now.
- Expect: The whole first line is an accent link and clicking it opens the copy box with the address; the second line has no link.
- If it fails, paste: the chat lines as shown, and /vg errors.

### 33.269 A bare address with a subdomain is a link (both)

- Do: In /s say see classic.wowhead.com/item=1 and eu.battle.net.
- Expect: Both addresses are accent links and clicking one opens the copy box.
- If it fails, paste: the chat line as shown, and /vg errors.

### 33.270 Chat watch holds a Russian word to a word start (both, Russian client)

- Do: /vg watch add продам, then have a friend say непродам in /s and then продам.
- Expect: Only the second line rings and toasts.
- If it fails, paste: both lines and /vg errors.

### 33.271 Relist leaves the row when the sell card refuses the item (Forever)

- Do: Let an auction of a BoE item expire while you carry a second copy of it that is soulbound, take the mail, open the auction house Posting tab and press Relist.
- Expect: The unbound copy goes on the sell card and the row goes; with only the bound copy, the row stays and says expired · by mail.
- If it fails, paste: /vg errors and a screenshot of Your auctions.

### 33.272 Cancelling an auction that costs asks first (Forever)

- Do: Post an auction, get a bid on it from another character, then press its Cancel on Your auctions in the Posting tab.
- Expect: A question names the cancel cost; No leaves the auction up and Yes cancels it. A cancel that costs nothing still goes on the click.
- If it fails, paste: /run print(C_AuctionHouse.GetCancelCost(<auctionID>)) and /vg errors.

### 33.273 Stack asks first for a costly non-refundable pack (Retail)

- Do: At a vendor selling a stackable non-refundable item priced 150g or more per pack, shift-click it and press Stack.
- Expect: Vanguard's Buy question appears and nothing is bought until you answer; a refundable pack of that price, or a non-refundable one under 150g, buys at once.
- If it fails, paste: /run local i=<row> print(C_MerchantFrame.IsMerchantItemRefundable(i), C_MerchantFrame.GetItemInfo(i).price)

### 33.274 Stack and Max skip an item the merchant will not sell you (Forever)

- Do: At a reputation vendor, shift-click a stackable item shown in red (reputation too low); with the same item on your Keep stocked list, also open the vendor fresh.
- Expect: No Stack/Max drawer under the quantity window, no Bought line, and the stock run buys nothing of it.
- If it fails, paste: /dump C_MerchantFrame.GetItemInfo(<row>)

### 33.275 Sending a group to a full bank says what stayed (Forever)

- Do: Fill the open bank tab, put three stacks in a bag group, open the bank and choose Send <group> to the bank on the bag's Groups menu.
- Expect: Within a few seconds chat says Sent 0 stack(s) of the group to the bank and 3 stack(s) stayed in your bags: the bank has no room.
- If it fails, paste: the two chat lines.

### 33.276 Mail preset counts what is already attached (Forever)

- Do: On the Send Mail tab attach 10 items by hand, then press a preset that matches 5 more.
- Expect: Chat says 2 items attached, the Send Mail tab holds 12, and there is no red error.
- If it fails, paste: the chat line and any red error.

### 33.277 Declining a stranger in Party Sync closes the session dialog (Retail)

- Do: With Decline group invites from strangers on, have a non-friend in a party with Party Sync active invite you.
- Expect: No Party Sync invite dialog stays on screen, and chat says Declined a group invite from the player.
- If it fails, paste: /fstack over the dialog, and /vg errors.

### 33.278 Docked chat tab sizes through General's sliders (Forever)

- Do: Dock a second chat tab, select it, open /vg > Chat > Chat windows and move General: width.
- Expect: The dock (and the tab shown) gets wider; there is no slider for the docked tab.
- If it fails, paste: /run print(ChatFrame1:GetWidth(), ChatFrame2:GetWidth(), select(9, GetChatWindowInfo(2)))

### 33.279 Meter Deaths view shows the time of death (Forever)

- Do: Die once in a fight, open the Vanguard meter on Deaths, this fight.
- Expect: Your line has a full bar and the time into the fight, like the game's own meter.
- If it fails, paste: /dump C_DamageMeter.GetCombatSessionFromType(Enum.DamageMeterSessionType.Current, Enum.DamageMeterType.Deaths).combatSources[1]

### 33.280 Retail bag search reads the item's own level and quality (Retail)

- Do: Carry an upgraded epic whose base item is a rare (or a raised item level), and type ilvl>N between the two levels in the bag search.
- Expect: The upgraded item lights, and q:epic lights it too.
- If it fails, paste: /run local i=C_Container.GetContainerItemInfo(<bag>,<slot>) print(i.quality, C_Item.GetDetailedItemLevelInfo(i.hyperlink), select(4, C_Item.GetItemInfo(i.itemID)))

### 33.281 Retail bag and bank slots show no template art (Retail)

- Do: Open the bank and click the Warband tab, then open the combined bag.
- Expect: No slot art pokes out past each slot's thin border; empty slots read as flat squares.
- If it fails, paste: a screenshot of four empty Warband slots

### 33.282 Locked backpack slots come last in Empty (both)

- Do: On an account without an authenticator, open the combined bag with sections on.
- Expect: The four locked slots are the last four of Empty, and the game's add-slots button sits at their left edge, not over a usable slot.
- If it fails, paste: a screenshot of the Empty section

### 33.283 Retail bank side tabs dim by the search words (Retail)

- Do: Put an epic in bank tab 3 only, open the bank on tab 1 and type q:epic in its search.
- Expect: Tab 3 is lit and the other side tabs are dimmed.
- If it fails, paste: a screenshot of the side tabs

### 33.284 Bag bar buttons light by the search words (both)

- Do: Put an epic in your second bag only, open the bags and type q:epic.
- Expect: That bag's button on the bag bar is lit and the others are dimmed.
- If it fails, paste: a screenshot of the bag bar

### 33.285 Hover keys survive a party member's spec change (Retail)

- Do: In a party with Vanguard click casting on, hold the pointer over a party member's raid tile and press a hover key bound on the Click casting page while that member changes spec.
- Expect: The hover key still casts on that tile without moving the pointer off and back.
- If it fails, paste: /vg errors, and which key and tile.

### 33.286 Opening the game's click bindings twice keeps the window open (Forever)

- Do: In /vg, Click casting, press Open the game's click bindings; then, with the game's Click Casting window still open, open /vg, go to Click casting and press it again.
- Expect: The game's Click Casting window is still open after the second press, and Vanguard's options window has stepped aside.
- If it fails, paste: whether either window is open, and /vg errors.

### 33.287 Empty totem slots let clicks through (Forever)

- Do: As a shaman with no totems down, stand so an NPC or a lootable corpse is under the empty totem strip just above your player frame and click it; then drop a totem in a fight and right-click its cell.
- Expect: The first click targets or loots what is under the strip; the right-click in the fight destroys the totem.
- If it fails, paste: /vg errors, and which click did nothing.

### 33.288 The game's moved cast bar stays hidden in Edit Mode (both)

- Do: Before or with Vanguard's cast bars on, open Edit Mode, untick Lock to Player Frame on the game's cast bar and drag it away, tick the Cast Bar box, close Edit Mode, /reload, then open Edit Mode again.
- Expect: Only Vanguard's cast bar handle shows; no game cast bar appears beside it.
- If it fails, paste: /dump PlayerCastingBarFrame:GetParent():GetName() and a screenshot.

### 33.289 A frame anchored to a mover pushed off the edge sits beside it (Forever)

- Do: In /vg unlock, anchor the target frame to the player frame (its popover: Anchor to Player frame, Side Left), then in the player frame's popover type X 3000 and press Done, then Save and lock.
- Expect: The player frame sits against the right edge of the screen and the target frame sits just left of it, not over it.
- If it fails, paste: a screenshot and /vg errors.

### 33.290 Calm action bars come back in a vehicle (both)

- Do: With the Calm HUD on and Action bars set to Hide on the General page's Calm HUD card, out of combat enter a vehicle (on Forever, cast Eye of Kilrogg or Eyes of the Beast instead).
- Expect: Bar 1 shows at full strength with the vehicle's or eye's buttons, and fades again after you leave; your buffs and unit frames stay calm.
- If it fails, paste: /vg errors, and whether the bar is invisible or on the wrong page.

### 33.291 Hovering any row of calm buffs brings them back (Forever)

- Do: With the Calm HUD on and buffs and debuffs on Dim, carry enough buffs for two rows (or have a debuff), then move the pointer onto a buff in the second row from below.
- Expect: The whole buffs and debuffs block returns to full strength while the pointer is on it, and dims again when it leaves.
- If it fails, paste: how many rows you had, and which row woke it.

### 33.292 Show honor as experience updates the XP bar at once (Retail)

- Do: at max level, open the PvP window, right-click the honor level and tick Show honor as experience, then untick it.
- Expect: Vanguard's XP bar shows the orange honor bar at once on ticking and hides at once on unticking.
- If it fails, paste: /dump GetCVarBool('showHonorAsExperience') and what the bar shows.

### 33.293 Quest XP footer ignores world quests (Retail)

- Do: below the level cap, stand in a zone with world quests, hover nothing, read the tracker's Quests: N% line, then leave the zone.
- Expect: the number does not change on leaving.
- If it fails, paste: /run for i=1,C_QuestLog.GetNumQuestLogEntries() do local q=C_QuestLog.GetInfo(i) if q.isTask or q.isHidden then print(q.title,q.isTask,q.isHidden,GetQuestLogRewardXP(q.questID)) end end

### 33.294 What's new after a Font change (Forever)

- Do: /vg whatsnew, close it, General -> Look -> Font: the game's font, then /vg whatsnew again.
- Expect: no wrapped line overlaps the next and there are no extra gaps.
- If it fails, paste: a screenshot of the window and /vg errors.

### 33.295 Instance prep card keeps a long name off its count (Forever)

- Do: on a German or French client, or English at the largest Text size, keep a long-named item stocked with `/vg stock <item> <n>` (for example Greater Arcane Protection Potion) at a count above what you carry, then open the card with `/vg prep`.
- Expect: the name ends in ... before the red have / want count and never runs under it.
- If it fails, paste: a screenshot of the card.

### 33.296 Target debuff row includes nameplate debuffs (Forever)

- Do: target a mob a group member has debuffed with several spells (or one with a known nameplate debuff), and compare the game's nameplate debuffs with Vanguard's target debuff row (Only your debuffs off).
- Expect: every debuff on the nameplate also shows on the target row.
- If it fails, paste: the debuff names missing and `/vg errors`.

### 33.297 No soul shards below level 10 (Retail)

- Do: on a warlock under level 10 look above Vanguard's player frame, then level to 10.
- Expect: no shard pips before level 10, and five pips from the level-up on.
- If it fails, paste: /dump UnitLevel('player') and whether the pips show.

### 33.298 Objective banner skin on Retail (Retail)

- Do: /reload, don't open the PvP tab, queue for and enter a battleground or brawl.
- Expect: about a second after you arrive, the banner with the battleground's name and its one-line description is in Vanguard's font at the game's usual size, its art and animation the game's.
- If it fails, paste: `/run local b=PvPObjectiveBannerFrame print(C_AddOns.IsAddOnLoaded("Blizzard_PVPUI"), b and b.Title:GetFont())` and `/vg errors`.

### 33.299 Abandon is greyed for a quest the game won't abandon (Retail)

- Do: Pick a quest the game's own map panel shows without an Abandon option (a starting-zone or campaign quest) and open Vanguard's quest log on it.
- Expect: Abandon is greyed, and Ctrl-click does not mark the quest.
- If it fails, paste: /run print(C_QuestLog.CanAbandonQuest(C_QuestLog.GetSelectedQuest()))

### 33.300 Game order sorts again on a map change within a zone (Forever)

- Do: With the tracker on Game order and quests watched in two maps of one zone (a city and its zone), walk from one map into the other.
- Expect: The quests for the map you entered move up the list.
- If it fails, paste: /run print(C_Map.GetBestMapForUnit("player"))

### 33.301 Quest reward upgrade arrow on a cold item cache (Forever)

- Do: After a fresh login, talk to a quest giver whose reward item you have never seen and which is an upgrade for you.
- Expect: The green upgrade arrow appears on the reward card within a second, and the item's tooltip has an Upgrade line, not a Downgrade line.
- If it fails, paste: /run print(C_Item.GetItemStats(GetQuestItemLink("choice",1)) ~= nil)

### 33.302 Timed scenario criterion shows a countdown (Retail)

- Do: Start a scenario stage with a timed criterion (a Survive step or a timed escort) with Vanguard's tracker on.
- Expect: A Time left line sits under the criterion and counts down each second, and goes when the time runs out.
- If it fails, paste: /run for i=1,select(3,C_Scenario.GetStepInfo()) do local c=C_ScenarioInfo.GetCriteriaInfo(i) print(c.description,c.duration,c.elapsed) end

### 33.303 Quest arrow with a waypoint but no distance (Forever)

- Do: Shift-click a tracked quest on the other continent and stand on a map where the client gives a boat or zone exit waypoint.
- Expect: The arrow points at the exit at full strength and its line reads No distance (Turn in · no distance once the quest is ready).
- If it fails, paste: /run print(C_QuestLog.GetDistanceSqToQuest(C_SuperTrack.GetSuperTrackedQuestID()))

### 33.304 Quest reward spells are worded by kind (Forever)

- Do: Open a quest offering whose reward is a spell you already know, and one whose reward is a buff.
- Expect: No line for the known spell; the buff reads Grants: Name, a learned spell Teaches: Name, an unlock Unlocks: Name.
- If it fails, paste: /run for _,id in ipairs(C_QuestInfoSystem.GetQuestRewardSpells(GetQuestID())) do local s=C_QuestInfoSystem.GetQuestRewardSpellInfo(GetQuestID(),id) print(id,s.name,s.isSpellLearned,s.genericUnlock,C_SpellBook.IsSpellInSpellBook(id,0,true)) end

### 33.305 Quest-start pins skip held quests and continent maps (Forever)

- Do: accept a quest that starts a quest line, then open the world map on that zone; then open the map on Kalimdor or Azeroth.
- Expect: no Vanguard "!" pin for the quest you now hold, none for lines that start on another map, and none at all on the continent or world map.
- If it fails, paste: `/run for _,l in ipairs(C_QuestLine.GetAvailableQuestLines(WorldMapFrame:GetMapID())) do print(l.questID,l.inProgress,l.startMapID) end`

### 33.306 Hidden addon minimap buttons leave the drawer (both)

- Do: in an addon that uses LibDBIcon, tick its "hide minimap icon", then open the minimap drawer with the "..." button.
- Expect: no empty square for it, and the "..." button's tooltip count leaves it out; untick it and it takes the next cell.
- If it fails, paste: `/run for _,c in ipairs({Vanguard_MinimapDrawer:GetChildren()}) do print(c:GetName(), c:IsShown()) end`

### 33.307 Event link button on the minimap's corner (Forever)

- Do: `/run MinimapBackdrop.ExternalEventURLButton:Show()` then hover the map's top-left corner, under the dungeon difficulty icon.
- Expect: the event button shows there, small, with its tooltip; nothing invisible takes clicks elsewhere on the map.
- If it fails, paste: `/run local b=MinimapBackdrop.ExternalEventURLButton print(b:GetParent():GetName(), b:GetEffectiveAlpha(), b:GetPoint())`

### 33.308 /way left to another waypoint addon (both)

- Do: with another addon that registers /way (not the waypoint addon Vanguard already yields to) enabled, `/reload`, then type `/way 50 50` and `/vg way 50 50`.
- Expect: the other addon answers `/way`; `/vg way 50 50` sets Vanguard's waypoint.
- If it fails, paste: `/run print(SLASH_VANGUARDWAY1, hash_SlashCmdList["/WAY"])`

### 33.309 Options search finds Move frames in Korean (both, Korean client)

- Do: on a koKR client open `/vg` and type unlock in the search box.
- Expect: the 창 이동 (Move frames) button on the General page is listed.
- If it fails, paste: a screenshot of the search list.

### 33.310 Housing category column stays flat under an open category (Retail)

- Do: open the housing dashboard, Catalog tab, and click a category that has subcategories.
- Expect: the category column stays flat, with no wooden strip between Back and the subcategory icons.
- If it fails, paste: `/run local c=HousingDashboardFrame.CatalogContent.Categories print(c.SubcategoriesDivider:IsShown(), c.SubcategoriesDivider:GetAlpha())`

### 33.311 Delve windows lose the game's inset edge (Retail)

- Do: open the delve companion window, and stand at a delve door to open the difficulty picker.
- Expect: one Vanguard edge round the painted scene, no thin grey-gold inner frame line inside it.
- If it fails, paste: `/run print(DelvesCompanionConfigurationFrame.NineSlice:GetRegions():GetAlpha())`

### 33.312 Soft-target icons over Vanguard's nameplates (both)

- Do: With Nameplates on, run /run SetCVar("SoftTargetIconInteract", 1) SetCVar("SoftTargetIconEnemy", 1), then walk up to a friendly NPC you can talk to, then face a hostile mob in range.
- Expect: The speech bubble shows above the NPC's Vanguard plate and the enemy soft-target icon above the mob's plate, each gone when you turn away; neither plate shows the game's own bar under Vanguard's.
- If it fails, paste: the output of /vg plates and of /run print(GetCVar("SoftTargetNameplateSize"), GetCVar("SoftTargetIconInteract"), GetCVar("SoftTargetIconEnemy")), and which client.

### 33.313 Equipment Manager set names keep their colours (both)

- Do: Make two equipment sets, put one item of the second in the bank, open Character > Equipment Manager, then change the accent colour in /vg > Look.
- Expect: The first set's name is in the light text colour and the second's is red, and on Retail the New Set row is green, both before and after the accent change.
- If it fails, paste: `/run PaperDollFrame.EquipmentManagerPane.ScrollBox:ForEachFrame(function(r) print(r.setID, r.text:GetText(), r.text:GetTextColor()) end)`

### 33.314 Add Friend dialog is no taller than the game makes it (both)

- Do: Open the Friends window and click Add Friend (the entry page with the name box).
- Expect: The dialog's panel and soft shadow end the game's usual margin below Accept and Cancel, with no empty dark strip under them, and the panel shows and hides with the dialog.
- If it fails, paste: `/run print(AddFriendFrame:GetHeight(), AddFriendEntryFrame:GetHeight())`

### 33.315 Premade groups pages sit on flat insets (Retail)

- Do: Open the group finder, click Premade Groups, then Start a Group.
- Expect: Both pages sit on the same flat dark inset as the search results page, with no bronze edge or painted backdrop behind the category list or the form.
- If it fails, paste: `/run local i = LFGListFrame.CategorySelection.Inset print(i.NineSlice:GetAlpha(), i.CustomBG:GetAlpha(), i.Bg:GetAlpha())`

### 33.316 Empty edit boxes, font strings and buttons answer GetText the same in game as in tests (both)

- Do: Run /run local f = UIParent:CreateFontString(nil, 'OVERLAY', 'GameFontNormal') local b = CreateFrame('Button') print(CreateFrame('EditBox'):GetText() == '', f:GetText() == nil, b:GetText() == nil)
- Expect: The first value is true; the next two say whether a font string and a button with no text answer nil (true) or an empty string (false).
- If it fails, paste: the printed line, and which client.

### 33.317 Price alert on a name entry for an item not yet cached (both)

- Do: Put a shopping entry typed by name (not an ID) with a max price and Alert on, log in, open the auction house and press Scan before searching anything.
- Expect: A listing of that item at or under the max price rings the alert and shows the toast, even if the item's name was not cached when the scan read it.
- If it fails, paste: the entry's name and max price, and any red error text.

### 33.318 Mail preset on a full Send Mail tab (both)

- Do: At a mailbox open Send Mail, attach 12 items by hand, then press a mail preset that has words matching items in your bags.
- Expect: Chat names the preset and says the Send Mail tab already holds 12 items; no "nothing you can mail has every word" line, and nothing more is attached.
- If it fails, paste: the preset's words and the chat lines.

### 33.319 Right-click menus on the flat panel (Retail)

- Do: With Game windows > "Menus, dropdowns and tooltips" on, right-click your player frame, your target frame and a party member; hover the Raid Target Icon submenu and set an icon; right-click a chat tab; open the minimap tracking menu; open a filter dropdown in the Auction House or the game's Settings; with the character pane open, right-click a target and choose Inspect, then Set Focus out of combat.
- Expect: Every menu and submenu opens on the flat Vanguard panel with no game dropdown art, its rows readable and never hidden behind the open window, the tracking menu's scroll bar a thin thumb, no flicker as a menu opens, and every action works with no "blocked because of an AddOn" message and nothing in Vanguard's error badge. With the switch off and a reload the game's menu art is back.
- If it fails, paste: which menu, a screenshot of it, any "blocked" message, and the output of `/vg errors`.

### 33.320 Debuffs on nameplates keep a thin edge (both)

- Do: With Vanguard's nameplates on, put your damage over time debuffs on two or three mobs, run out of nameplate range and back (or turn the camera away and back) several times, then pull a few more mobs so new plates appear mid-fight.
- Expect: Every debuff icon on a plate shows its picture with a thin one-pixel edge; no icon shows a black or dark square around it, or a dark square in its place. If one flickers in, it is gone within half a second.
- If it fails, paste: a screenshot, whether the square went away after half a second, your resolution and UI scale, and the output of `/vg errors`.

### 33.321 Colours follow a live look and accent change (both)

- Do: Show your target, put a debuff with a timer on it, start a cast with the cursor ring on, open a book page or a letter at a mailbox, and scroll the chat up so its scroll-to-bottom ring flashes. Then under General change the accent to Jade and the look to Classic, without a reload.
- Expect: The target's level number keeps its difficulty colour, the aura timer numbers take the new text colour, the cursor ring's sweep turns jade, the book page or letter text takes the Classic text colour, and the chat ring flashes in the jade text colour. Nothing stays brass or in the old grey until a reload.
- If it fails, paste: which piece kept its old colour, a screenshot, and the output of `/vg errors`.

### 33.322 A disconnected main tank's bar goes dark (both)

- Do: In a raid with a main tank or main assist set, watch the Main tank tiles while that player logs out or loses connection.
- Expect: The tile's bar turns the dark bar colour, as an offline raid tile does, instead of keeping the class colour.
- If it fails, paste: a screenshot of the tile beside the raid tile for the same player.

### 33.323 Dead and Offline on the unit frames (both)

- Do: Target a dead player (or die with the player frame showing), then target an offline party member's frame.
- Expect: "Dead" or "Ghost" on the health text is the red the raid tiles use, "Offline" is the lighter grey, the same as on the raid tiles; after switching the frame layout they keep those colours.
- If it fails, paste: a screenshot of the frame and the raid tile for the same unit.

### 33.324 Damage meter rows stay readable (both)

- Do: Fight a few mobs in a group with a priest, a rogue or a mage, open the damage meter and then a row's spell breakdown.
- Expect: Every row's name and figure has a thin dark outline and reads clearly even on the white priest and yellow rogue bars; your own name is in the accent's text colour.
- If it fails, paste: a screenshot of the meter and your class.

### 33.325 Reputation bar and zone name under Safer colours (both)

- Do: Turn on Safer colours under General, reload, watch a faction on the reputation bar, then fly or ride through a friendly, a hostile, a contested and a sanctuary zone (a capital or Shattrath-style city) watching the minimap's zone name.
- Expect: The reputation bar and the zone name use the Safer colours set: friendly blue, hostile vermilion, neutral yellow, and a light violet for a sanctuary, never red against green.
- If it fails, paste: a screenshot of the bar and the zone name, and the zone's name.

### 33.326 Quest log checks (both)

- Do: Open the quest log on a quest with one objective done and one not, then on a quest ready to turn in.
- Expect: A done objective's text, count and check are muted grey, as in the tracker; a quest ready to turn in has a green check after its title.
- If it fails, paste: a screenshot of the log and the tracker for the same quest.

### 33.327 Quest-start pin tooltip title (Forever)

- Do: Set the look to Vellum or Classic, open the world map on a zone with a gold quest-start "!" pin, and hover the pin.
- Expect: The quest's name on the tooltip's first line is in the look's text colour, like the tracker's quest tooltips, not the game's white or yellow.
- If it fails, paste: a screenshot of the pin tooltip beside a tracker quest tooltip.

### 33.328 Chat edit box rail inside the rounded corners (both)

- Do: Press Enter to open the chat edit box and look at the channel-coloured strip on its left edge, at the top and bottom.
- Expect: The strip stops a few pixels short of the top and bottom, inside the rounded corners, with no square coloured corners poking out past the arcs.
- If it fails, paste: a screenshot of the edit box's left end and your UI scale.

### 33.329 Friends, conquest and Adventure Guide tooltips (Retail)

- Do: With the game windows on, open the friends list and hover a friend; open the PvP tab and hover a conquest rating line; open the Adventure Guide and hover an item in a boss's loot list.
- Expect: Each tooltip is the flat Vanguard tooltip panel, with no bronze game border.
- If it fails, paste: a screenshot of each tooltip and the output of `/vg errors`.

### 33.330 Transmog, housing and profession book tabs and rows (Retail)

- Do: Open the transmog window and click Items, Sets and Custom Sets; open the housing dashboard and its House info, Catalog and Collection side tabs and the House info sub-tabs; open the profession book with a profession learned.
- Expect: Every tab is Vanguard's flat tab, the selected one marked by the theme with no game glow; the profession book's spell names sit straight on the dark panel with no game name plate behind them, in light text.
- If it fails, paste: a screenshot of each window and the output of `/vg errors`.

### 33.331 Keystone window (Retail)

- Do: With the group finder skin on, open the keystone slot window at the Mythic+ pedestal.
- Expect: The dungeon name, level and instruction lines are in the Vanguard font, in light text at the game's sizes, fitting the window; with Window ornaments on, the panel has corner brackets.
- If it fails, paste: a screenshot of the keystone window.

### 33.332 Stance and pet buttons in a fight

- Do: On a warrior, druid or rogue (or a hunter or warlock for the pet bar), fight a few mobs while you gain XP or reputation, so the XP or reputation bar shows or changes during the fight. Enter a vehicle or mind-control a mob if you can. Then `/vg unlock`, right-click the stance bar's handle and drag its Scale and Opacity.
- Expect: The stance and pet buttons stay at the bottom left over the chat the whole fight, never over action bars 1 to 3, and every Vanguard action button under where the game's bar used to be still takes clicks. In a vehicle or while mind-controlling, the stance buttons go and come back after; the pet buttons hide with no pet. The handle's Scale and Opacity change the buttons. Active stance highlight, cooldowns, tooltips and the stance keys work as before. `/vg errors` is empty.
- If it fails, paste: a screenshot in the fight and `/vg errors`.

### 33.332b Binding stance keys

- Do: On a class with stances or forms (and a pet class for the pet bar), `/vg keybind`, hover the second stance button and press F2; hover a pet button and press F3. Leave with Escape, then press F2 and F3 out of combat and in a fight.
- Expect: Each stance and pet button gets the accent wash and a tooltip ("Stance 2", "Pet button 1") while hovered; chat says "F2 bound to Stance 2."; F2 changes to the second stance and F3 runs the pet action, in a fight too; the stance button's hotkey text shows F2. The keys also show under the game's Key Bindings, Action Bar, Special Action Button 2.
- If it fails, paste: `/vg errors` and what chat said when you pressed the key.

### 33.333 Raid tiles: far players, offline players and lingering ready checks

- Do: In a raid with the missing-buff mark on, let some players be far away (another zone or phase). Watch a player who dies and then disconnects. Run a ready check and have someone leave in the six seconds after it ends.
- Expect: Far players show no missing-buff mark until they come close. The dead-then-gone player reads Offline, with no dispel wash on the tile. After the leave, nobody's tile shows the leaver's tick or cross. A player who is both main tank and main assist always has the accent shield.
- If it fails, paste: a screenshot of the raid tiles and `/vg errors`.

### 33.334 Nameplates after a look change

- Do: Stand near a few enemy plates out of combat, then switch `/vg variant contrast` (or Safer colours) and back.
- Expect: Every plate's bar takes the new reaction colour at once. Debuffs and buffs the game shows only on nameplates (some class and boss auras) appear on Vanguard's plates too.
- If it fails, paste: a screenshot of the plates before and after.

### 33.335 Imported click-casting strings

- Do: Import a click-casting string whose macro text holds colour codes (`|cffff0000Reset|r`), then open Click casting and type `/vg binds`.
- Expect: The cell, the hover-key row and the chat line show the text with its | characters as typed, never in red or as a link.
- If it fails, paste: a screenshot of the grid and the chat line.

### 33.336 Focus plate, import question, main tank and pet click casting

- Do: Target one enemy and set another as your focus (`/focus`). Then, with click-casting bindings set, open Click casting, paste a string from another character into Import and press it. Last, in a raid with a main tank set (and in a party with a hunter or warlock pet), use a click-casting binding on a main tank tile and on a party pet tile.
- Expect: The target's plate has the accent border and diamond; the focus's plate a quieter gray border and diamond, with no glow; clearing the focus takes its border away. Import asks "Replace your 6 click-casting bindings with the 4 from this string?" (your numbers) and changes nothing on No. The bindings cast on the main tank and pet tiles just as on raid tiles.
- If it fails, paste: a screenshot of the two plates or the question, and `/vg errors`.

### 33.337 Overshield mark

- Do: With Shields on in Healing, put a shield (Power Word: Shield, or any absorb) on a player at full health in your group, then on a player missing a little health.
- Expect: On the full-health player a thin bright line sits at the right end of the health bar while the shield lasts; it goes when the shield does. On the player missing health it shows only once the shield is bigger than what they are missing. Turning Shields off takes the line away.
- If it fails, paste: a screenshot of the tile and `/vg errors`.

### 33.338 Crit and hit on items are rating (Forever)

- Do: Run `/run C_Item.RequestLoadItemDataByID(12640)`, wait a second, then `/dump C_Item.GetItemStats("item:12640")` (Lionheart Helm, 2% crit and 2% hit on its tooltip), then `/dump GetHitModifier(), GetSpellHitModifier()`.
- Expect: `ITEM_MOD_CRIT_RATING_SHORT=28` and `ITEM_MOD_HIT_RATING_SHORT=20` (14 and 10 rating per 1%, which Vanguard's Balance weights, hit cap and guide string import count on; seen 2026-11-06 at level 17), and the two hit numbers in per cent.
- If it fails, paste: both `/dump` outputs, your level and the helm's tooltip.

### 33.339 Damage style for a druid or shaman (Forever)

- Do: On a druid, open `/vg`, Town and gear, Gear upgrades; click Damage style to Balance, then hover a caster item and a leather agility item in your bags. Do the same on a shaman with Enhancement. On a warrior, look for the row.
- Expect: The Damage style row shows Feral or Balance (Elemental or Enhancement on a shaman) and no row on a warrior; with Balance the caster item's line compares by spell damage, crit and hit, and `/vg weights` says "Weights for Balance"; changing the druid's weights doesn't change a mage's on the same profile.
- If it fails, paste: a screenshot of the Gear upgrades card, the two tooltips and the `/vg weights` line.

### 33.340 Caps on hit, expertise and defense (Forever)

- Do: Open Set up stat weights and look at the three cap boxes; type your current hit per cent (the character sheet's Hit Chance) into Hit cap and Save. Hover an item with hit and an otherwise equal one without. On a warrior tank (Weigh stats for: tank), hover an item with defense.
- Expect: The boxes start at the kind's caps (8 hit for melee, 17 for a caster or Balance druid; 6.5 expertise; 440 defense for a tank); with the cap at your hit, the item with hit is no better than the one without; `/vg weights` lists the caps; set the hit cap back to 0 and the item with hit is the upgrade again. Also `/dump GetExpertise()` and `/dump UnitDefenseSkill("player")` give the character sheet's numbers.
- If it fails, paste: the two tooltips, `/vg weights`, and `/dump GetHitModifier(), GetSpellHitModifier(), GetExpertise(), UnitDefenseSkill("player")`.

### 33.341 A guide site's weight string (both)

- Do: Copy a stat weight string a guide site posts for your class (it starts with "( " and a tool name, then "v1:"), click Import stat weights under Gear upgrades, paste it and click Import (if you set weights by hand it asks first: answer Yes). Then try one for another class.
- Expect: Chat says "Imported weights for …" and names any stats it skipped; Set up stat weights shows the string's values and 0 for the stats it leaves out; the other class's string is refused with "the string is for another class".
- If it fails, paste: the string, the chat lines and a screenshot of the wizard.

### 33.342 Nameplate debuff icons in an instance (Forever)

- Do: With nameplates on, go into a dungeon with a group, fight a few pulls so mobs carry your debuffs and friendly plates show, then type `/vg errors`.
- Expect: no "aura icon pixels" error, and debuff icons on enemy plates keep a thin one-pixel edge, no dark square around them.
- If it fails, paste: the `/vg errors` text and a screenshot of a plate with debuffs.

### 33.343 Group finder button labels (Forever)

- Do: Open the Looking For Group window's browse page, search for any dungeon, and look at Send Message and Group Invite before you pick a group. Then click a group in the list, hover each button, and click another group.
- Expect: with nothing picked both labels are the theme's dim disabled grey (the game disables them until a group is picked); once a group is picked both turn the theme's bright text colour and stay bright under the mouse. Group Invite greys out alone only for a group the game says you can't invite or apply to. The trainer's Train and the mailbox's Open All behave the same way. Then open a few other game windows with buttons or check boxes that start greyed out (the mailbox's Send before you name someone, the auction house's Bid and Buyout before you pick an item, a disabled option in the game's settings): each one turns bright as soon as the game enables it, never stays grey.
- If it fails, paste: a screenshot with a group picked and one without, and the variant name from Options, General.

### 33.344 Theme change with closed plate auras in a dungeon (Forever)

- Do: enter a dungeon with friendly nameplates on and a party member carrying a buff or debuff, then in the Vanguard options window change the accent colour, and afterwards resize the game window.
- Expect: no "forbidden object" Lua error; the target's plate border and the other windows take the new accent.
- If it fails, paste: the full error text with its stack, and the output of `/vg plates`.

### 33.345 A flyout dragged onto a bar in a fight raises no error (both)

- Do: On a Mage with no Teleport or Portal on any Vanguard bar, attack a training dummy, drag Teleport from the spellbook onto an empty bar button and click it before the fight ends; then leave the fight and click it again. Also press Alt-Z twice, then Escape.
- Expect: No Lua error; the click in the fight does nothing; after the fight the click opens the list of Teleport spells beside the button; after Alt-Z twice the first Escape opens the game menu.
- If it fails, paste: The Lua error text from `/vg errors`, the client (Forever or Retail), and whether the list opened after the fight.

### 33.346 No empty stance boxes for a class with no forms (both)

- Do: On a mage (or any class with no stances or forms) with Vanguard's stance spot on, open Edit Mode with Show Stance Bar ticked, close it, then /reload; on a druid or warrior, check the stance spot.
- Expect: The mage shows no boxes at the stance spot (bottom left, above the pet bar spot) after Edit Mode closes or after the reload; the druid's or warrior's forms still show on the spot, and a character learning their first form sees it appear there.
- If it fails, paste: The class and level, whether it was after Edit Mode or the reload, and the output of `/run print(GetNumShapeshiftForms(), Vanguard_StanceBarSpot:IsShown())`.

### 33.347 A dialog opened over the reload offer takes its own clicks (both)

- Do: change a setting that offers a reload and leave the offer open; in the options window click Reset this page on any page, then click Reset in the question that opens over the offer; afterwards click Reload on the offer.
- Expect: Reset resets the page with no reload and the reload offer stays open; then Reload reloads the UI (on Forever too).
- If it fails, paste: which click reloaded or did nothing, any error text, and the client (Forever or Retail).

### 33.348 The game's confirm box stays closed for a Vanguard post (both)

- Do: At the auction house open Posting, drop an item and set a price the game warns about (far below market), then click Post. Then do the same from the game's own Sell tab.
- Expect: On Posting no game confirm box shows, the sell card stays clickable, and Confirm on the card lists the stack. On the game's own Sell tab the game's box still appears.
- If it fails, paste: a screenshot of the window and the chat lines starting "Post:".

### 33.349 New spells wait while a bar addon is on (Forever)

- Do: Apply a key preset with "Place new spells as I learn them" ticked, turn on another action bar addon, reload, then train a new spell.
- Expect: nothing moves and no key changes; chat stays silent about it. Put everything back still works.
- If it fails, paste: the chat lines

### 33.350 Spend planned refuses while talent picks are unapplied (Forever)

- Do: With unspent talent points and a plan set, open the talents window, click one talent to learn it without pressing Apply Changes, then press Spend planned.
- Expect: Chat says "Talent planner: the talents window has picks you haven't applied; apply or undo them first." and no talent is learned by Vanguard. After applying or undoing your pick, Spend planned buys and applies as before.
- If it fails, paste: the chat lines after pressing Spend planned and a screenshot of the talents window.

### 33.351 Sell list is each character's own (both)

- Do: On character A, switch on "Offer to sell your sell list" under Town and gear, Merchants, put a stack of Linen Cloth on the sell list with /vg junk and shift-click, and log out. Log in character B on the same profile with Linen Cloth in its bags and open any merchant.
- Expect: B is not asked to sell the Linen Cloth and /vg junk on B says the sell list is empty; back on A, the merchant still asks to sell it.
- If it fails, paste: the /vg junk line from each character and /vg profile from each.

### 33.352 Craft queue stays through a profile switch (both)

- Do: Switch the craft queue on under Town and gear, Craft queue, open a profession, queue a recipe with /vg craft add 2, then pick another profile in the Profiles window and reload; on an alt on a third profile, open a profession with a cooldown and select that recipe, then log back to the first character and run /vg craft cd.
- Expect: /vg craft still lists the 2 queued crafts after the switch, and /vg craft cd lists the alt's cooldown beside the character's own.
- If it fails, paste: /vg craft and /vg craft cd output, and /vg profile.

### 33.353 A shared profile restored once is not overwritten by an older backup (both)

- Do: Log in character B on profile Main and log out; log in character A on Main, change the accent colour, and log out. With the game closed, move Vanguard.lua out of the account's SavedVariables folder. Log in A and answer Restore, reload, log out; log in B.
- Expect: B is asked "Vanguard's saved settings didn't load. Profile Main was already restored from a newer backup. Use it?"; answering Use it keeps A's accent colour.
- If it fails, paste: the question's text, the chat lines after login, and /vg profile.

### 33.354 Map page Go to buttons follow new waypoints (both)

- Do: Open the options window on the Map page, close it, Ctrl-click the world map to make a new waypoint, reopen the Map page and click an older Go to button.
- Expect: the new waypoint is listed with its own button, and each button goes to the spot its label names.
- If it fails, paste: the Recent waypoints labels and the chat line after the click

### 33.355 Gossip options in the quest dialog act, by click and by number (both)

- Do: With the quest dialog on, talk to an innkeeper and click a gossip line; talk again and press that line's number; then talk to a flight master that offers two or more options and pick one.
- Expect: each option acts (the inn's text or bind prompt, the flight map) and no Lua error appears.
- If it fails, paste: the NPC's name, the line picked, and the Lua error text (or /vg probe output if nothing happens).

### 33.356 A Send-to-alt preset closes the To box's name suggestions (both)

- Do: Open a mailbox and the Send Mail tab, type the first letters of a friend's or guild member's name in the To box until the game suggests a name, then (without clicking elsewhere) click a preset button on the Find mail panel, press Enter, and look at the To box before you press Send.
- Expect: the name suggestion list closes when the preset is clicked, and after Enter the To box still holds the preset's character, not the suggested name.
- If it fails, paste: the preset's name and character, the suggested name, and what the To box showed after Enter.

### 33.357 A group with a long name keeps its items lit from Filter (both)

- Do: Open the combined bag, click Groups > New group... and name it Profession-mats, pick up an item and choose Groups > Put held item in Profession-mats, then choose Filter > Group: Profession-mats; then open a bank and type cat:profession-mats in the bank's search box.
- Expect: the bag's search box reads cat:profession-mats in full and the group's items stay lit while the rest dim; in the bank the group's items stay lit too.
- If it fails, paste: what the search box reads after the Filter pick, and whether every item went dark.

### 33.358 Toasts stay at the bottom centre during a talking head (both)

- Do: With Game alerts on and Talking head set to move, trigger a talking head line (a quest NPC, a delve or a world event) and, while it is on screen, earn an achievement, win loot or finish a quest that shows a toast. Then open Edit Mode while a toast is up.
- Expect: The toast appears in its usual place at the bottom centre, not stacked above the talking head at the top left, and a second toast is fully on the screen. With Edit Mode open the game lays toasts out as it does in its own layout.
- If it fails, paste: A screenshot of the toast and the talking head, and the output of `/vg probe` if available.

### 33.359 A preset applied while a profile switch waits lands in the profile you will use (both)

- Do: On the Profiles page press Use on another profile and decline the reload; then press Apply Healer on the same page and accept the reload it offers.
- Expect: Chat says the settings went into the profile you chose to use, and after the reload that profile shows the Healer settings.
- If it fails, paste: the chat lines from the Apply Healer click and the profile name shown on the Profiles page after the reload.

### 33.360 Your keys with the game's deprecation fallbacks off (both)

- Do: in chat enter `/console loadDeprecationFallbacks 0`, then `/reload`. Open Options > Action bars > Your keys, hover a key bound to one of Vanguard's action buttons (one holding a spell and one holding a macro), then open key setup and look at its keyboard preview. Afterwards enter `/console loadDeprecationFallbacks 1` and `/reload`.
- Expect: no Lua error; the keys show the spell's icon and the macro's name, in Your keys and in key setup's preview.
- If it fails, paste: the error text from `/vg errors`, and the output of `/dump GetCVar("loadDeprecationFallbacks")`.

### 33.361 The game menu buttons come back after a pet battle (Retail)

- Do: with Vanguard's action bars and the bag and menu bar on (the defaults), start a wild pet battle and finish it (win, lose or forfeit), then look at the bag and menu bar in the bottom-right corner.
- Expect: every game menu button (Character, Spellbook, Talents, Collections, Group Finder, the Game Menu cog and the rest) is back on the bar's lower row, at the same size as before the battle, with no Lua error.
- If it fails, paste: `/dump MicroMenu:GetParent():GetName()` and `/dump MicroMenu.isStacked`, and the text from `/vg errors`.

### 33.362 The game's quest tracker keeps to its spot (both)

- Do: under Options > Quests switch Vanguard's own quest tracker off (leave the Bars and bags tracker switch on), watch 10 or more quests, `/reload`, then zone into or out of an instance and open and close your bags.
- Expect: the game's quest tracker sits under the info strip and ends at the bottom of its 174-unit spot every time; its list never runs further down the right edge.
- If it fails, paste: `/dump ObjectiveTrackerFrame:GetHeight()` and `/dump ObjectiveTrackerFrame:GetPoint(1)`, and the text from `/vg errors`.

### 33.363 Commodity auction sold before the house loaded its item info (both)

- Do: after a patch or fresh cache, open the auction house with a sold commodity auction (cloth, herbs, dust) in Your auctions, then read the "Auction successful" mail.
- Expect: the sale in Your history counts once at the whole price (units times the per-unit price); the row appears once the game has the item's info.
- If it fails, paste: the Your history lines for the item and the Your auctions row.

### 33.364 Bags off on a second character gives back separate bags (both)

- Do: with separate bags set in the game's options, log in on one character with Bags on (combined bag turns on), then log in on a second character with its own profile and switch Bags off under Modules.
- Expect: the game goes back to separate bags on the second character.
- If it fails, paste: the "Combine all bags" setting on each character before and after.

### 33.365 Group board dungeon colour (Forever)

- Do: Open the group board (Chat → Group board → Open the group board) while a kept post names a dungeon, such as "LFM SFK need heals".
- Expect: The dungeon cell shows "Shadowfang Keep 22-30" in its difficulty colour (green, yellow, orange or red for your level), and the row's roles, sender and age are filled; no Lua error.
- If it fails, paste: the Lua error text, or a screenshot of the row with your level.

### 33.366 Spec profiles keep their own Edit Mode layouts (Retail)

- Do: Give two specs their own profile on the Profiles page, and pick a different Edit Mode layout in each spec. Change spec, take the reload, change back, take the reload again, then open the Profiles page.
- Expect: Each spec comes back on the Edit Mode layout you picked for it, with no "Edit Mode layout ..., from profile ..." line switching it to the other spec's layout.
- If it fails, paste: the chat lines after each reload, and which layout each spec showed.

### 33.367 Private aura spots clear of weapon enchants (Retail)

- Do: Put a weapon oil or whetstone on both hands (or both imbues on an enhancement shaman), get 12 buffs, and stand in a raid fight where the boss puts a private aura on you.
- Expect: The game's boss-mechanic icon shows just left of your buffs, beside the 12th buff, never under it; it moves back right when the enchants run out.
- If it fails, paste: a screenshot of your buffs and the mechanic icon, and which enchants were up.

### 33.368 Spend planned after a refused apply (Forever)

- Do: With a talent plan and unspent points, press Spend planned on the talent plan bar twice in quick succession (or right after applying talents in the talents window), until chat says the game refused to apply talents; wait a few seconds and press Spend planned again.
- Expect: After the refusal the talents window shows no unapplied picks; the second press buys the planned ranks and applies them, with no "the talents window has picks you haven't applied" line.
- If it fails, paste: the chat lines from both presses, and whether the talents window showed unapplied picks after the first.

### 33.369 Tracked recipe counts every quality rank and the banks (Retail)

- Do: Track a recipe whose reagent has quality ranks, hold the needed amount as rank 2 or 3 or in the warband bank, and look at the Recipes section of Vanguard's tracker.
- Expect: the reagent line reads the full count (such as 4/4) in muted gray with a check, matching what the game's tracker showed.
- If it fails, paste: the recipe name, where the reagents sit (bags, reagent bank, warband bank) and the tracker line.

### 33.370 A tracked recraft shows in the tracker (Retail)

- Do: Start a recraft in the Professions window and track it, then look at Vanguard's tracker; hover the row, left-click it, then right-click it.
- Expect: a "Recrafting: Name" row with its reagents sits first under the Recipes heading; the tooltip says "Right-click: stop tracking"; left-click does nothing; right-click removes it.
- If it fails, paste: the row's text and what the tracker showed after the right-click.

### 33.371 Crafting-order icon sits under the mail corner (Retail)

- Do: With a personal crafting order waiting, look at the minimap's top-right corner and hover the crafting-order icon (on a round map it sits on the rim at 30 degrees).
- Expect: the icon sits under the mail corner, fully visible, and its tooltip lists the orders.
- If it fails, paste: whether the icon shows, where it sits, and the minimap shape setting.

### 33.372 A scenario stage's spells get buttons in Vanguard's tracker (Retail)

- Do: With Vanguard's quest tracker on, enter a scenario whose stage gives you a spell to cast (the game's own tracker shows a spell button under the criteria). Point at the button beside the spell's row, click it, then pull a fight and wait for the stage to give a new spell while in combat.
- Expect: under the stage's criteria, one row per spell with its name and its icon as a button to the row's left; pointing at it shows the spell's tooltip; clicking casts it; its cooldown swipe shows after a cast. A spell given mid-fight shows its row at once and its button once the fight ends. A stage drawn as one bar shows no spell rows.
- If it fails, paste: the scenario's name and stage, /dump C_ScenarioInfo.GetScenarioStepInfo().spells, and /vg errors.

### 33.373 Tracking a quest on the world map moves the accent line (Retail)

- Do: With Vanguard's tracker showing two watched quests, click the other quest on the world map (or in the quest log) so the game tracks it, and look at the tracker without doing anything else.
- Expect: the thin accent line down the tracker's left edge moves to the quest you just picked at once.
- If it fails, paste: the two quest names and which one keeps the line.

### 33.374 The Profiles page follows a profile switch made elsewhere (both)

- Do: With a profile set for one spec (or Forever talent group), open `/vg` on Profiles once, close it, change spec, click Later on the reload offer, then open `/vg` on Profiles again and point at Copy here.
- Expect: the page names the profile the switch staged as the one in use after the reload, and Copy here's warning names that profile, not Default.
- If it fails, paste: the profile names the page shows and the Copy here warning.

### 33.375 The unlock bar fits after a Text size change (both)

- Do: Type /vg unlock, open `/vg` again while unlocked, and move Text size from 100% to 130%.
- Expect: the unlock bar grows with the text: its note stays on one line with room above and below, and its buttons stay inside the bar.
- If it fails, paste: a screenshot of the bar and the Text size value.

### 33.376 A scenario stage's spell button in a fight (Retail)

- Do: On Retail, with Vanguard's quest tracker on, enter a scenario or delve whose current stage gives a spell (a button appears beside the spell's row in the tracker). Pull a fight, cast that spell and a few others so the global cooldown and the spell's own cooldown run, then open `/vg` and look at the errors list (or the game's error frame).
- Expect: no Lua error from Vanguard during the fight. The spell button's swipe shows the cooldown (and the global cooldown) as the game's own scenario spell button does, or stays blank; it never raises "Secret values are only allowed during untainted execution".
- If it fails, paste: the full error text with its stack from the errors list, and the scenario's name and stage.

### 33.377 A question asked in a fight keeps its Yes over the reload offer (both)

- Do: Show a reload offer once out of combat and close it with Later. Enter a fight, run `/vg profile copy` with another profile's name so the reload offer opens, then open Reset this page in the options window. Leave combat and click Reset in the question.
- Expect: The page resets and the UI does not reload; the reload offer is still open, and its Reload button still reloads when clicked.
- If it fails, paste: what happened on the click (reload or reset), and the output of `/vg errors`.

### 33.378 Check undercuts counts an auction whose item the game described late (both)

- Do: On a first visit to the auction house in a session, with an auction up for an item the game has not shown you yet, open the Posting tab and press Check undercuts.
- Expect: The heading's count settles on the right number of undercut auctions once the late item is described, with the red square on the undercut row, and Cancel next undercut offers it.
- If it fails, paste: the Your auctions heading text and which rows carry the red square.

### 33.379 Toast over a talking head that starts in a fight (both)

- Do: With the talking head set to move, pull a boss (or any fight) where an NPC speaks, and let a loot or achievement toast appear while the head plays; then end the fight and trigger another toast.
- Expect: During the fight the toast sits above the talking head, not drawn over it. After the fight the head is at Vanguard's spot (top left) and the next toast is at the bottom centre.
- If it fails, paste: a screenshot during the fight and the output of `/vg probe`.

### 33.380 A long macro is refused, and Undo keeps a long Cyrillic macro (Forever)

- Do: Open the Vanguard options, go to Click casting, click an empty grid cell, pick Macro..., paste a macro of 300 characters and press Bind. Then bind a macro of about 200 Cyrillic letters (for example "/say " followed by Ж repeated 200 times) to Right click the same way, pick a layout from Starter layout..., say Replace, then press Undo on the row "These bindings came from the starter layout ..." and confirm.
- Expect: The 300-character macro is not bound: chat says "Can't bind: a text is longer than 255 characters." and the dialog stays open. The Cyrillic macro binds, and after Undo it is back on Right click with the rest of your old list; chat says nothing about "Can't undo".
- If it fails, paste: the chat lines after Bind and after Undo, and the output of `/vg binds`.

### 33.381 A flyout with ranks shows each spell once (Forever)

- Do: Put a flyout whose spells have ranks (for example a Mage's Teleport or Portal, or any flyout the spellbook shows with several ranks of one spell) on a Vanguard action bar, then click its button; open the game's own flyout of the same spell from the spellbook to compare.
- Expect: Vanguard's list shows one button per spell, at the highest rank you know, the same buttons as the game's own flyout.
- If it fails, paste: the flyout's name, the spells (with ranks) the Vanguard list shows, and those the game's flyout shows.

### 33.382 A slot emptied with the bag open loses its quality border (both)

- Do: Open the combined bag. Pick up an uncommon (green) or better item, drop it on the ground or sell it to a vendor, then also drop a gray item into a slot that held a coloured one.
- Expect: Each emptied slot goes back to the thin theme border at once. It does not keep the old item's green, blue or purple border. A gray item's slot has the theme border too.
- If it fails, paste: a screenshot of the bag, and the item's quality colour that stayed.

### 33.383 Item won on a bid under its buyout counts once (Forever)

- Do: At the auction house post a blade with a bid under its buyout, win it with a bid from a second character, then open the mailbox on the seller and read the "Auction successful" mail.
- Expect: Your history on the blade says sold 1 at the bid price, and the info strip's auction sales show the bid, not the buyout.
- If it fails, paste: the Your history line and the info strip's auction sales figure.

### 33.384 Debuff type badge shows one letter (Forever)

- Do: On Forever with the aura engine in use (the default), find a mob or player that puts a Magic and a Curse debuff on you or your target (for example a caster mob that casts a Magic slow, and a warlock or a mob with a curse), and look at the debuff icons on your target frame's debuff row, a raid tile and the enemy nameplate.
- Expect: each typed debuff icon shows one letter in its top-left corner (M for Magic, C for Curse) in its type's colour on a dark, see-through square; no icon shows two or more letters drawn over each other, and a debuff with no type (or a bleed) shows no square at all. On the raid tile of a member with a debuff you can dispel, the health bar shows a faint wash of the type's colour rising from the bottom (the bar and its numbers still readable through it), not a solid block of colour.
- If it fails, paste: a screenshot of the icon and the raid tile, and the output of `/vg errors`.

### 33.385 Key ring button under a search word (Forever)

- Do: with the key ring shown on the bag bar and a key in it, open the combined bag, click its search box and type `type:key`, then clear it and type `q:epic`.
- Expect: with `type:key` the key ring button stays lit; with `q:epic` (no epic key) it dims.
- If it fails, paste: a screenshot of the bag bar, and the output of `/dump C_Container.GetContainerNumSlots(-1)` and `/dump KeyRingButton:GetBagID()`.

### 33.386 Close this tab points to the game's menu, which gives the tab's chat back to General (Forever)

- Do: In the game's chat settings, make a new tab, move Trade onto it and untick Trade on General. Open `/vg`, go to Chat, Chat tabs, pick that tab and press Close this tab; then right-click the tab and choose Close Chat Window.
- Expect: Close this tab changes nothing and chat says to right-click the tab and choose Close Chat Window; the game's menu closes the tab and Trade lines show in General again.
- If it fails, paste: The chat tab's channel list from the game's chat settings for General, and any red error text.

### 33.387 Quest item buttons in a fight (Forever)

- Do: watch a quest with a usable quest item so its button shows beside it, then kill a mob for a watched quest; after the fight, type `/vg unlock`, drag and rescale the tracker and lock again, then `/reload`.
- Expect: no "Interface action failed because of an AddOn" line in chat or in `/vg errors` during the fight; after it the button sits beside its quest, follows the tracker when it is dragged or scaled, and is there after login and `/reload` without a quest update.
- If it fails, paste: the "Interface action failed" line or the `/vg errors` text, and a screenshot of where the button sits.

### 33.388 Faster auto-loot under master loot (Forever)

- Do: lead a party with the loot method set to master looter, turn on faster auto-loot (Game windows, Auto-accept) and the game's Auto Loot, then loot a corpse or boss that drops an item at or above the loot threshold.
- Expect: no assign-loot menu pops up by itself; the items below the threshold go to your bags, the threshold item stays in the loot window, and clicking it opens the assign menu naming that item, which goes to the player you pick.
- If it fails, paste: what the assign menu showed and who got which item, and any Lua error text.

### 33.389 Restored chat lines can't be reported (Forever)

- Do: In `/vg` → Chat switch Chat history on, read some Trade chat, log out and back in, play a minute, then right-click a sender's name in the restored block between the grey rules.
- Expect: The menu has no Report Chat entry; Whisper, Invite and Ignore still work from it.
- If it fails, paste: a screenshot of the menu and the restored line.

### 33.390 Nameplate aura icons in the open world (Forever)

- Do: With nameplates on, quest in a starting zone for ten minutes, putting your debuffs on mobs and walking past friendly NPCs and players, then type `/vg errors`.
- Expect: no "aura icon pixels" line in chat, and debuff icons on enemy plates keep a thin one-pixel edge. `/vg errors` may still list an "aura icon pixels" entry kept quietly; that is not a failure, but paste it.
- If it fails, paste: the `/vg errors` text (its stack) and the zone you were in.

### 33.390a Nameplate aura rows the game holds back in a fight (Forever)

- Do: With nameplates on, fight a mob in the open world with your debuffs on it, pull a second mob while the first plate is up, then type `/vg errors`.
- Expect: no `nameplate: ... calling 'GetParent' on bad self (Attempt to access forbidden object ...)` line in chat or in `/vg errors`, and after the fight the debuff icons on enemy plates keep a thin one-pixel edge. [Needs in-game check: the fix asks the game's `CanBeAccessedInContext` before touching an aura row; nobody has seen it answer in the game.]
- If it fails, paste: the `/vg errors` text (its stack) and whether you were in a fight.

### 33.391 Versus deck wraps the class rows (Forever)

- Do: Switch on Versus deck under Unit frames on a druid, shift into cat form with combo points on a target, and on a shaman drop a totem
- Expect: The deck's border runs clear above the combo points or totem row and below the druid's mana bar; no row lies on the border
- If it fails, paste: a screenshot of the player frame with the deck on and your class

### 33.392 Scoreboard close button and map name are themed (Forever)

- Do: In a battleground open the scoreboard with H and look at its top corner and heading
- Expect: The close button is Vanguard's flat close cross (not the game's red and gold one), and the map name above the table is in the theme font and light text colour, not gold
- If it fails, paste: a screenshot of the scoreboard and the output of `/vg errors`

### 33.393 Match results on Forever carry only what the game draws (Forever)

- Do: Finish a Warsong Gulch match and look at the end-of-match results window.
- Expect: The results show a flat Leave button and a themed title (Victory or Defeat); there is no Queue again button, rewards band, matchmaking line or reward tile on Forever.
- If it fails, paste: a screenshot of the results window

### 33.394 Craft queue with the Auction helper off (Forever)

- Do: Turn the Auction helper off under `/vg` > Modules and reload, switch on Town and gear > Craft queue, open a profession, select a recipe, then run `/vg craft add 2`
- Expect: chat says "Queued: 2 x <recipe>"; no cost panel shows beside the recipe
- If it fails, paste: the chat lines and any Lua error text

### 33.395 Price alert toast opens the Buy page (Forever)

- Do: At the auction house, give a shopping list entry "Alert at or under the max price", search it from the Lists tab so the alert toast shows, then click the toast
- Expect: the window moves to the game's Buy page showing that item's listings
- If it fails, paste: which tab the window is on after the click, and any Lua error text

### 33.396 Merchant Stack/Max line with full bags (both)

- Do: Fill every bag slot, keep gold to spare, shift-click a merchant item to open the quantity window, then press Max
- Expect: the line under Stack and Max reads "No room in your bags" (not "Can't afford one"), and pressing Max or Stack prints the same line in chat and buys nothing
- If it fails, paste: the line's text and the chat lines after the press

### 33.397 Close this tab leaves channel tabs to the game's menu (Forever)

- Do: make a chat tab that shows Trade or LookingForGroup (right-click the tab, Settings, tick the channel). Open the Vanguard options, Chat page, Chat tabs, pick that tab and press Close this tab. Then right-click the tab and choose Close Chat Window. Repeat Close this tab on a floating (undocked) channel window. Next, make a second tab that shows no channel and close it with Close this tab. Without reloading, enter `/console taintLog 1`, go into a dungeon and watch LookingForGroup or a custom channel in the main window for a few minutes.
- Expect: the channel tab stays open (Vanguard does not select it), and chat says "To close a chat tab, right-click its tab and choose Close Chat Window. The game gives its chat back to the main window."; after the game's Close Chat Window the channel shows in the main window. On the floating channel window the main chat window stays visible and the same line shows in it. The tab with no channel stays open too, and closes from the game's menu. In the dungeon, channel lines keep showing in the main window with no Lua error and no taint line naming Vanguard.
- If it fails, paste: the chat line shown, any Lua error, and the lines naming Vanguard in Logs/taint.log.

### 33.398 Restored Discord guild lines offer no Report Chat (Forever)

- Do: in a guild whose chat is linked to Discord, with Chat history on, wait for a Discord member's guild line, log out and back in, chat a while, then right-click that member's name in the restored block between the dash rules.
- Expect: the name's menu shows no Report Chat entry (or no menu at all); a live Discord line said after the login still offers Report Chat.
- If it fails, paste: the entries the menu showed and the restored line copied from chat.

### 33.399 Graphics apply leaves outline mode alone without card support (Forever)

- Do: On a computer whose Options > Graphics hides the Outline Mode setting, note the Outline Mode value, run `/vg graphics`, wait for the report, then run `/vg graphics apply`.
- Expect: Outline Mode is unchanged (the other detail settings and Graphics Quality are set); `/vg graphics undo` leaves it as it was.
- If it fails, paste: the Outline Mode value before and after apply, and the chat lines from apply.

### 33.400 A sold row never outlives its invoice (both)

- Do: Sell an auction by bid win, open the mailbox and read its invoice, then check Your history for that item on the Up now card at the auction house, and look at the Auctions tab's sold rows an hour later.
- Expect: The item's sale shows once in Your history, at what the buyer paid, and no sold row for it remains after the invoice arrived.
- If it fails, paste: the Your history lines for the item and whether a sold row was still listed.

### 33.401 Interrupt mark follows your stance (Forever)

- Do: As a Warrior with Pummel and Shield Bash trained, stand in Defensive Stance, target a casting mob and use Shield Bash on its cast; then switch to Berserker Stance while the target casts.
- Expect: In Defensive Stance the diamond beside the target cast bar sweeps Shield Bash's cooldown (hollow while it recovers); in Berserker Stance it switches to Pummel's cooldown.
- If it fails, paste: the cast bar's interrupt mark state and `/run print(C_Spell.IsSpellUsable(6552))` in each stance.

### 33.402 Enchanting's item-to-enchant slot is themed (Forever)

- Do: With the Windows skin on, open the Enchanting window and select any enchant recipe.
- Expect: The slot where you pick the item to enchant is a square with a thin border like the reagent slots, not the game's gold slot art.
- If it fails, paste: a screenshot of the recipe form and `/vg` status of the Windows group.

### 33.403 A shaman in the tank role weighs tank stats (Forever)

- Do: On a Forever shaman, open Town and gear, Gear upgrades, set Weigh stats for to Tank (or take the Tank role in a group), then run `/vg weights`.
- Expect: The chat line reads "Weights for tank (role tank)", and a shield or high-armor stamina piece hovered in the bags reads as an upgrade over spell-power gear.
- If it fails, paste: The `/vg weights` chat line, and whether the Tank role was taken from the group or the setting.

### 33.404 Raid frames moved to the top keep a big raid on screen (both)

- Do: Open `/vg unlock`, drag the raid frames' handle to the top left of the screen, lock, then join a raid of 25 or more (a 40-player battleground such as Alterac Valley), or open the Raid frames page in `/vg` and set the sample players preview to Raid (40).
- Expect: Every group's row is on the screen, the top row just under the screen's top edge; the grid slides down rather than running off the top (in unlock mode the handle stays at the top while the grid sits below it).
- If it fails, paste: `/vg probe` output and a screenshot showing how many rows are on screen.

### 33.405 The quest dialog's question goes when the quest closes (both)

- Do: Pick up a quest that costs money to hand in (or have a party member share a quest that flags you for PvP), open its reward page (or the shared offer) and press Complete (or Accept) so the question shows, then walk away from the NPC (or let the sharer's offer end) without answering.
- Expect: The question closes with the quest dialog; no quest is handed in, accepted or declined, and the next quest you open shows its own page with no question over it.
- If it fails, paste: The chat lines after walking away, and whether the question was still on screen.

### 33.406 Setup's screen and layout steps follow the screen you have now (both)

- Do: Open setup from the options (Run setup), go to the Screen step and note which row says "your screen"; close setup, change the game's resolution or window size, then open setup again and go to the Screen step.
- Expect: The "your screen" mark, the descriptions under each row and the Fit row (shown only on a narrow screen) match the new screen, and the window is not taller than its rows need.
- If it fails, paste: a screenshot of the Screen step and the game's resolution.

### 33.407 A held quest arrow survives a reload (Forever)

- Do: With Follow the nearest quest on and two watched quests, Shift-click the farther one in the tracker, then reload the UI (or relog).
- Expect: The arrow still points at the Shift-clicked quest and its Pin button shows; clicking Pin lets it go.
- If it fails, paste: The arrow panel's title and whether the Pin button is shown, plus the chat lines after the reload.

### 33.408 Take all stops when the bags are full (both)

- Do: Fill every general bag, open the mailbox with three mails that hold items only (Mail tools on), and click Take all.
- Expect: One chat line "Take all: your bags are full." then "Take all: 0 of 3 done."; the game shows one red "Inventory is full" error, for the first mail only.
- If it fails, paste: The chat lines after the click and how many red errors appeared.

### 33.409 Take all stops with full general bags and room in a quiver (Forever)

- Do: On a hunter (or a warlock with a soul bag) whose general bags are all full but whose quiver, ammo pouch or soul bag has free slots, open a mailbox with at least two mails holding items (not arrows or shards), turn on Mail tools and click Take all.
- Expect: One red "Inventory is full" error for the first mail only, then one chat line "Take all: your bags are full." and the run stops; no "Mail: could not take from ..." line for each mail.
- If it fails, paste: the chat lines from the run and which bags have free slots.

### 33.410 Close this tab in a fight skips a tab that gained a channel (Forever)

- Do: Open `/vg` > Chat > Chat tabs, pick a tab with no channel, enter combat, press Close this tab, then right-click that tab, choose Settings and tick Trade. Leave combat.
- Expect: The tab stays open and chat says "To close a chat tab, right-click its tab and choose Close Chat Window. The game gives its chat back to the main window." Nothing is closed when the fight ends. No error appears.
- If it fails, paste: the chat lines and any Lua error text.

### 33.420 Action bar cooldown sweeps after the sweep change (Forever)

- Do: Cast three spells with cooldowns from Vanguard's action bars (one of a few seconds, one of a minute or more, one shared with another button), use a potion or other item on a bar, then type `/vg errors`.
- Expect: each button shows its cooldown sweep and the numbers count down as before; the sweep clears when the cooldown ends; no "bar cooldown" or "bar range check" line in `/vg errors`.
- If it fails, paste: the `/vg errors` text and which button lost its sweep.

### 33.421 Dragging actions in a fight (Forever)

- Do: In a fight, Shift-drag a spell off one of Vanguard's bars, and drag a spell from the spellbook onto an empty button. Leave the fight and do both again.
- Expect: in the fight nothing moves and no "Interface action failed" message shows; after the fight both work as before.
- If it fails, paste: what moved, and any message the game showed.

### 33.422 The enemy nameplates offer (Forever)

- Do: Make a new character, finish setup, turn the game's enemy nameplates off with V, and `/reload`.
- Expect: after the reload one question asks whether to turn the game's enemy nameplates on; **Turn on** turns them on (enemy plates show), **No** leaves them off; after either, later logins and reloads don't ask again. A character whose enemy plates are already on is never asked.
- If it fails, paste: whether the question showed, what you answered, and the `/vg plates` line.

### 33.423 Debuff edges, stack counts and aura sweeps (Forever)

- Do: In a dungeon, put stacking debuffs and a poison or curse on yourself or a party member (or let mobs do it), watch the party frames, your player frame's auras and the target's nameplate for a minute, then type `/vg errors`.
- Expect: debuff icons keep their type-coloured edge, stack counts and the timer sweep as before; the error badge by the minimap doesn't appear for them; no "aura dispel color", "aura stack text", "aura duration" or "aura sweep" line in `/vg errors` (if there is one, the icons still show and the line is the report).
- If it fails, paste: the `/vg errors` text.

### 33.424 Auras through a boss pull (Forever)

- Do: Pull a dungeon boss with buffs and debuffs on your party; during the fight watch your buffs, the party frames' debuffs and the boss's nameplate; let a debuff fall off.
- Expect: icons that fall off go away and new ones appear during the boss fight as they do on trash; nothing stays stuck after it ends.
- If it fails, paste: which frame kept a stale icon, and `/vg status`.

### 33.425 Edit Mode layout from a profile (Forever)

- Do: In Edit Mode make a second layout, save it into a Vanguard profile (switch to that layout while the profile is on), switch to another profile and back so Vanguard switches the layout for you, `/reload`, then fight a few mobs using your action bars.
- Expect: chat says "Edit Mode layout …, from profile …"; in the fight no "Interface action failed because of an AddOn" message, and `/vg errors` has no "action blocked" or "action forbidden" line.
- If it fails, paste: the `/vg errors` text and the message the game showed.

### 33.426 Blocked actions are on record (Forever)

- Do: Play for an evening as usual. Whenever the game says "Interface action failed because of an AddOn", type `/vg errors`.
- Expect: if the message was Vanguard's, `/vg errors` lists an "action blocked" or "action forbidden" line naming the call under "Calls the game blocked from Vanguard"; if the list has none, the message came from another addon.
- If it fails, paste: the `/vg errors` text and what you were doing when the message showed.

### 33.427 Paused parts and the Feedback page (Forever)

- Do: Open `/vg` → Feedback, then type `/vg errors resume`.
- Expect: with nothing paused, the page starts with the Feedback card (no **Paused after repeated errors** card) and chat says "Paused parts run again."; the footer's error line, when there is one, counts errors, not paused parts.
- If it fails, paste: a screenshot of the Feedback page.

### 33.430 Selling, buying and returning mail: the questions (Forever)

- Do: at a merchant, with gray items in your bags, let the sell question show (or type `/vg sell <a gray item>`), pull a mob or get hit so a fight starts, and press Sell. Then out of combat ask again and press Sell. Shift-click a merchant item worth 150g or more, press Stack, and press Enter at the question. At the mailbox, with mail you can return, press Return all and answer Return.
- Expect: Sell in a fight sells nothing and chat says `Nothing moved: a fight began. Try again after it.`; out of combat the sale goes through and chat names what was sold. Enter alone never answers the Buy question (it is the red button now); clicking Buy buys. Return all sends the mail back as before.
- If it fails, paste: the chat lines and `/vg errors`.

### 33.431 Raid tiles and the menu strip after a fight (Forever)

- Do: join a group or raid while in combat (or have someone invite you mid-fight), then leave combat. With the menu strip set to a visibility other than Always, change that setting in a fight, then leave combat.
- Expect: once the fight ends the raid tiles show everyone and left-click targets, right-click opens the unit menu; the menu strip takes its new visibility. No "Interface action failed because of an AddOn" line in chat.
- If it fails, paste: `/vg errors` and what the tile or strip did.

### 33.432 Tooltips, plates and tiles with units coming and going (Forever)

- Do: hover a player whose target you can see, then one with no target. `/reload` in a city with many nameplates showing. In a group, watch a raid tile while its member goes out of range and back.
- Expect: the tooltip names the target when there is one and adds nothing otherwise; every plate on screen gets Vanguard's look after the reload; the tile keeps its member. No Lua error.
- If it fails, paste: `/vg errors`.

### 33.433 An empowered cast's stages (Retail, Evoker)

- Do: on an Evoker, hold an empowered spell (Fire Breath) to its last stage and let go, with the player cast bar showing.
- Expect: the bar fills through the stages with a mark where each ends, as before; no Lua error.
- If it fails, paste: `/vg errors` and a screenshot of the bar.

### 33.440 Login takes less of Vanguard's time (Forever)

- Do: Log in alone (no group), wait ten seconds, then type `/vg perf slow`.
- Expect: PLAYER_LOGIN's longest call is well under a second (it was some 2.8 s), "module RaidAuras" is no longer near the top, "module Nameplates" is far under its old 881 ms, and "aura container" has far fewer than 408 calls. The heading says handlers are timed through login and from your first `/vg perf slow` until you reload.
- If it fails, paste: the whole `/vg perf slow` output.

### 33.441 Raid frame auras after joining a group, and in a fight (Forever)

- Do: Join a party, then (if you can) a raid. Look at the tiles' debuffs and your HoTs within a few seconds. Then have someone join while you are in a fight.
- Expect: Each tile shows its debuffs and HoTs as before, with no hitch when you join; the player who joined in the fight gets icons on their tile as soon as the fight ends, and `/vg errors` is empty.
- If it fails, paste: a screenshot of the raid frames and the `/vg errors` text.

### 33.442 A pull right after login draws every nameplate (Forever)

- Do: Log in next to a group of mobs and pull several within the first two seconds.
- Expect: Every enemy plate is drawn in Vanguard's look with its debuffs, and there is no error; a minute later `/vg plates` reports the plates drawn.
- If it fails, paste: the `/vg plates` and `/vg errors` text.

### 33.443 Raid frames still follow health, power and names (Forever)

- Do: In a party or raid, fight next to nameplates for a minute: watch the tiles' health and power bars, and have a member go offline or change name if you can.
- Expect: Each tile's health and power follow its player as before, the offline tile greys out, and nothing on the tiles reacts to a nameplate's health.
- If it fails, paste: a screenshot and `/vg errors`.

### 33.444 /vg perf's new counters (Forever)

- Do: After some play (a boss fight if you can), type `/vg perf`.
- Expect: The CPU part reads "... on average, N in boss fights, peak ...; frames over 1 / 5 / 10 ms: a / b / c" with numbers, and no error.
- If it fails, paste: the `/vg perf` line.

### 33.450 Short setting names, the old sentence on hover

- Do: Open `/vg` → Unit frames and point at Group threat panel, then Tag mark on your target. Type `hostile target` in the search box. Then open `/vg` → Town and gear → Auction house and point at Lists and Posting tabs. Repeat on a German client at Larger text if you have one.
- Expect: each name sits on one line; the tooltip reads the old sentence (Group threat panel's ends with "Takes effect after /reload." on its own line and no "(reload)" in the sentence); the search lists Calm HUD out of combat; nothing runs past its row in German at 130%.
- If it fails, paste: a screenshot of the row and its tooltip.

### 33.451 A folded card stays open after a reload

- Do: Open `/vg` → Raid frames, press More settings, then `/reload` and open Raid frames again. Fold it, `/reload`, open it again. Log in on another character and open the page.
- Expect: after the first reload the card is still open, after the second it is folded; the other character starts with it folded.
- If it fails, paste: a screenshot after each reload.

### 33.452 Setup that keeps everything asks for no reload

- Do: Type `/vg setup` and press Next through to All set (it says `This run changed nothing`), then Done, without picking anything. Then `/vg setup` again, pick another raid frame style on the Look step and finish.
- Expect: the first run ends with no reload dialog; the second ends with `Setup is done. Reload the UI now to apply it?`.
- If it fails, paste: what showed after each Done, and the chat lines.

### 33.453 Buttons for the chat-only commands

- Do: After a few fights, open `/vg` → Combat tools → Fight history and press List this session's fights, then Recap the last fight in chat. Under Town and gear press List my sell list in chat (Merchants), List the craft queue in chat (with the queue on), Put the newest ranks on my bars and What trainers teach next (Spell ranks, Forever). Under Town and gear → Merchants press Forget every merchant..., answer No, then press it again and answer Forget.
- Expect: each button prints what its `/vg` command prints (`/vg fights`, `/vg recap`, `/vg junk`, `/vg craft`, `/vg ranks swap`, `/vg trainers next`); in a fight the ranks button says the bars can't change; No forgets nothing, Forget says "Forgot every merchant." and item tooltips stop naming where an item is sold until you visit a merchant.
- If it fails, paste: the chat lines and which button.

### 33.454 Move frames from Chat and Situations

- Do: Press Move frames on Chat → Chat windows and on Situations, each time saving or leaving with the bar at the top.
- Expect: the handles show (the floating chat windows' among them) and the window comes back on the page the button was on.
- If it fails, paste: a screenshot with the handles showing.

### 33.455 Settings that are the game's say so

- Do: Open Game windows → Quiet the game and Bars and bags → Bags; point at Combined bag.
- Expect: the camera row reads Furthest camera zoom (the game's setting); Combined bag's tooltip says it also sets the game's combined bags setting, then "Takes effect after /reload.".
- If it fails, paste: a screenshot of the row and tooltip.

### 33.460 No skin left off on a normal login (Forever)

- Do: log in with Vanguard on, open the world map, quest log, spellbook, auction house, mail, guild and communities, chat channels, calendar, Edit Mode's settings dialog and a PvP scoreboard if you can, then type `/vg errors` and `/vg report`.
- Expect: `/vg errors` has no "Left off this session" part, and `/vg report` reads "Left off: none". Every window you opened wears the theme as before.
- If it fails, paste: the "Left off" lines (each names a window and the part the game's window lacks) and the client build.

### 33.461 One "Quiet the game" area after updating (Forever)

- Do: before updating, note which of Decline duels, Decline guild invites, the stranger group invites, Battle.net friend requests, Release at once in a battleground and "Hide errors the action bar already shows" you had on. Update, log in and open `/vg` → Game windows.
- Expect: the same switches are on, now all under Quiet the game; the Auto-accept part lists only summons, resurrections and faster auto-loot; the Modules page's Merchant line no longer mentions the error line.
- If it fails, paste: a screenshot of the Game windows page and which switch changed.

### 33.462 Duels and invites declined from Quiet (Forever)

- Do: with Decline duels and Decline guild invites on, have a friend challenge you to a duel and invite you to a guild; then switch Quiet off on the Modules page and have them do it again.
- Expect: the first time both prompts close by themselves with one chat line each; with Quiet off both prompts stay up for you to answer.
- If it fails, paste: the chat lines and `/vg errors`.

### 33.463 The action bar's error filter under Quiet (Forever)

- Do: with "Hide errors the action bar already shows (reload)" on, `/reload`, then press a spell still cooling down, one you lack the rage or energy for, and an attack with no target; then try to loot with full bags.
- Expect: the cooldown, rage or energy and no-target errors don't show in the red error line; the full-bags one still does. Switching it off and reloading brings them all back.
- If it fails, paste: the error text that showed or went missing.

### 33.464 Auto-accept still accepts (Forever)

- Do: with Accept summons, Accept resurrections and faster auto-loot on, take a warlock's summon, a resurrection, and loot a corpse.
- Expect: the summon and the resurrection are taken as before, and the loot is picked up at once.
- If it fails, paste: what happened and `/vg errors`.

### 33.465 An old profile string imports into Quiet (Forever)

- Do: import (`/vg` → Profiles, Import) a profile string exported before this update with some declines on, as a new profile, and switch to it.
- Expect: the declines it had on are on under Quiet the game, and nothing else in the profile changed.
- If it fails, paste: the profile name and a screenshot of the Game windows page.

### 33.466 The guide probe from its new home (Forever)

- Do: accept a quest, then type `/vg guide probe`.
- Expect: the same "Guide probe" lines as before this update, one per read and the two quest events, the accepted one with its argument types.
- If it fails, paste: the chat lines and `/vg errors`.

### 33.467 The Legacy probe from its new home (Forever)

- Do: open the Legacy window once, close it, then type `/vg probe legacy`; then type it once in a fight.
- Expect: the same lines as before: the window loaded, its three pages with their keys, the perk panel's ids and node count, and the globals with Legacy in the name. In the fight it says "Not in a fight: try again after it."
- If it fails, paste: the chat lines.

### 33.468 Probe still answers (Forever)

- Do: type `/vg probe`.
- Expect: the probe's copy box opens as before. (The Legacy perk planner it was once checked beside is retired.)
- If it fails, paste: the chat lines and `/vg errors`.

### 33.469 Retail's best-effort note (Retail)

- Do: on the character screen open AddOns and hover Vanguard; then log in on Retail and type `/vg errors`.
- Expect: the description ends "Retail support is new and best effort."; on Retail `/vg errors` has no "Left off" part after you open the windows of 34.8 to 34.13 (one there names a Retail window the game reshaped).
- If it fails, paste: the description text and the `/vg errors` text.

### 33.470 No false saved settings warning, and Keep these settings ends a real one (Forever)

- Do: Log in on Cliff (the character that showed "Vanguard's saved settings didn't load this session" at every login), then `/reload`, then log out and log in on each of the other characters.
- Expect: no saved settings line at any login (its notes under "CAMWOW US2 Realm 3 PvE" fold into "CAMWOWUS2Realm3PvE", and the newer one matches). If a character still shows it, the line shows at the first login only, not after the reload, and `/vg` → General has **Keep these settings**: after it chat says Vanguard keeps the settings that loaded, the notice goes, and the next login says nothing.
- If it fails, paste: the chat lines from login, and both `Vanguard.lua` files (the account's `WTF/Account/<name>/SavedVariables/` one and the character's `WTF/Account/<name>/<realm>/<character>/SavedVariables/` one), or just their `guard` blocks.

### 33.471 The Shield HUD look on the unit frames (Forever)

- Do: log in after the update with a target. Look at your frame, the target, target of target, focus (set one) and pet (hunter or warlock) in and out of combat, with health below full on you and the target.
- Expect: every frame is a shield: the outer end comes to a point at mid-height (left on yours, focus and pet; right on the target and its target), the inner end square, with no border running up the pointed end and the health and power bars cut to the point. Health fills toward you: yours drains from the left point in, the target's from its right point in, so the last sliver stands beside the number. On the target the name reads from the right and the health text, diamond and tag mark sit at its left end. A thin brass line runs a pixel inside your frame's and the target's rim, brighter in a fight. Nothing jumps when the target frame changes height (Setup's role layouts) and no text runs into the point.
- If it fails, paste: a screenshot of both frames out of combat, one in combat, your UI scale and resolution, and `/vg errors`.

### 33.472 Plain puts everything back (Forever)

- Do: `/vg` → General → HUD → HUD look: cycle to Plain, then back to Shield. With Plain on, flip Shield corners on unit frames off and on.
- Expect: Plain gives the flat frames back at once, texts in their old places, cuts on the unit frames' corners while Shield corners is on and square corners with it off; the keystone goes with Plain. Shield brings the points back at once, with the hairline. No reload, no error.
- If it fails, paste: a screenshot after each change and `/vg errors`.

### 33.473 The tools' cuts and the plinth under the bars (Forever)

- Do: with Shield on, cast a spell and look at your cast bar, then at the action bars. Flip Shield corners on unit frames off. Under Action bars, set Bar backing to Off, then Auto.
- Expect: the cast bar's four corners are cut 8 pixels (its icon square, left of the bar); one dark plate with cut corners sits under the bar stack. Shield corners off takes the cuts off the cast bar and the plate but leaves the unit frames' points. Bar backing Off removes the plate at once (out of combat); Auto brings it back under Shield.
- If it fails, paste: a screenshot of the cast bar and bars, and `/vg errors`.

### 33.474 The keystone between your frame and your target's (Forever)

- Do: with Shield on and a target, look between the two frames; enter combat and leave it. Then: turn on the Versus deck (Unit frames); turn it off; drag your frame a little in `/vg unlock` and lock; `/vg reset` the position. Set Unit frames → Keystone → Show the keystone to Never, Always, and back to With the Shield look. If the Cooldown Manager's essential row shows between the frames, note whether the keystone shows with it.
- Expect: the crest sits on a dim brass rail at the frames' mid-height, under them, and takes no clicks; crossed swords light under it in combat and go when the fight ends; it dims out of combat with the Calm HUD like your frames. It hides while the deck is on, while either frame has a moved position, and while the Cooldown Manager's essential row sits across it, and comes back when each of those ends. Never hides it; Always shows it under Plain too.
- If it fails, paste: a screenshot of the gap between the frames in each state and `/vg errors`.

### 33.475 Global cooldown on the keystone (Forever)

- Do: Unit frames → Global cooldown on the keystone: on. Cast a few spells. Off again.
- Expect: a ring round the crest sweeps with the global cooldown after each cast (the same sweep the cursor ring draws) and is gone with the switch off. If the ring never moves on WoW Forever, say so: it decides whether this switch ships on by default (7.2c).
- If it fails, paste: whether the ring showed, whether it swept, and `/vg errors`.

### 33.476 The Hairline HUD look

- Do: `/vg` → General → HUD → HUD look: cycle to Hairline. Look at your frame, your target's and the focus over a bright place (snow, sand) and a dark one; enter combat and leave it; open the Versus deck and close it; set Theme variant to High contrast and back.
- Expect: the unit frames draw no plate: no fill, no border. Each is its name row (name, level, health number, all outlined) over its health and power lines, with one dim brass line a pixel inside the bottom edge, the lines a pixel further in than before. Your line and your target's turn to the accent in a fight and back after it. The cast bars keep their plates and the action bars have no plinth (Bar backing on Auto). The deck's two frames keep the deck's rounded plate and no line. High contrast brings every plate back. The frames still take clicks over their whole old rectangle. [Needs in-game check: whether a 10-unit health line in a pale class colour reads over snow; whether the name row's outlined text holds at Calm HUD's dim; the raid target icon clear above the frame.]
- If it fails, paste: a screenshot of the three frames over a bright place, which look and variant, and `/vg errors`.

### 33.477 The Rimmed HUD look

- Do: HUD look: cycle to Rimmed. Look at every unit frame, the cast bars and the action bars; enter combat and leave it; open the Versus deck and close it; flip Shield corners on unit frames.
- Expect: every unit frame and cast bar rounds four pixels with a two-line rim: the theme's border outside and a dim brass line a pixel inside, on all four sides, following the rounds. The bars sit a pixel further in than before, the health bar's top corners cut to the rounds, the texts outlined on the fill. The action bars get their plinth (Bar backing on Auto), rimmed the same way. Your rim's inner line and your target's turn to the accent in a fight. The deck's pair keeps the deck's rounding without the brass line. Shield corners changes nothing on this look (its note says so). [Needs in-game check: that both lines land on whole pixels at UI scale 0.8 and 0.7 and at Pixel-perfect; that the rim reads as one shape beside the Classic look variant and the brass accent.]
- If it fails, paste: a screenshot of your frame and target frame with the cast bar up, the UI scale, and `/vg errors`.

### 33.478 The Tabs HUD look

- Do: HUD look: cycle to Tabs. Target a mob with a long name, then a player with buffs; as a rogue or druid gain combo points, as a shaman drop totems; let the target and the focus cast; open the Versus deck and close it; try a 1280-wide window (the target of target's narrow spot).
- Expect: every unit frame and cast bar is square. Each unit frame's name (and level) sits on a tab over its outer top corner (left on your frame, right on the target's), 18 units tall, as wide as the name with 4 units of air each side, never wider than half the frame (a long name is cut at the tab's end); the tab joins the frame as one shape, with no line between them and no shadow on the frame. The body holds the bars alone, the health number and marks at the inner end, the raid target icon in from the inner corner. Combo points, totems, the target's buffs and threat text clear the tab. The target's and focus's cast bars sit 18 units higher than under Plain (a dragged position stays); at 1280 wide the target of target still sits just over the target's cast bar. The deck's pair drops the tabs. Shield corners changes nothing (its note says so). [Needs in-game check: the join between tab and frame at UI scale 0.7 and 0.8 and Pixel-perfect; the name drawn over the tab, not under it; a tab's width after a target swap in combat.]
- If it fails, paste: a screenshot of your frame and the target frame with a long name, the UI scale, and `/vg errors`.

### 33.479 The keep HUD layout

- Do: `/vg` → General → HUD layout → Where the frames stand: cycle to The keep (or pick The keep in `/vg setup`). Look at the foot of the screen at your usual UI scale; let your cast bar run; target something; open the Versus deck's switch and the keystone's; drag the window down to under 1100 units wide and back if you play windowed; move your frame and switch the layout to Standards and back.
- Expect: one flat wall on the background strata from 12 units left of your frame to 12 right of your target's, from 12 over the first action bar to 12 under the focus and pet, with a dim brass line along its top edge only; the gatehouse rises from the wall round your cast bar (12 past its sides and top), no line where it meets the wall, the crest on its peak. Your frame and your target's are 200 x 40 at the wall's ends; the focus and pet (96 x 24) under yours, the target's cast bar and the target of target under the target's, the chat over the left end. The deck does not open and the keystone stays hidden while the layout is in force. Under 1100 wide the wall hides and every frame goes back to its Centered spot and size; wider, it returns. A frame you dragged stays put until you switch layouts, which forgets it. [Needs in-game check: the wall's edges and parapet on whole pixels at UI scale 0.7, 0.8 and Pixel-perfect; the gatehouse join; whether the chat clears the wall at 1365 x 768; the keep over a bright place.]
- If it fails, paste: a screenshot of the foot of the screen with your cast bar running, the canvas size (`/vg probe`), and `/vg errors`.

### 33.480 The Standards HUD layout

- Do: Where the frames stand: cycle to Standards. Target a mob with a long name, then a player with buffs; take damage; as a rogue gain combo points; let the target cast; try each HUD look (Shield, Hairline, Rimmed, Tabs, Plain); set Health text to the number form; move your frame; switch back to Centered.
- Expect: your frame and your target's stand as 40 x 160 banners either side of your character, health rising from the foot and the power a 4-unit line down the outer side (your left, the target's right), both bottom corners cut to a point meeting under the middle with the bars masked to it, no bottom edge. The level and name sit centred on a plate over the banner and the percent in the header band at the top inside, both outlined (the dress: step 33.1015). The focus and pet stand beside your banner and the target of target beside the target's, 24 x 100 with bars alone. Combo points, buffs and threat sit over the plate. Every look keeps the hem (Tabs gives the banners no tab; Hairline's bare plate still shows the hem's lines). The deck stays off and the keystone hidden. Back on Centered the frames lie across again at their own sizes with every name and number shown. [Needs in-game check: the hem's two lines meeting at one pixel at UI scale 0.7, 0.8 and Pixel-perfect; whether the percent reads on a pale class colour; whether 40 x 160 banners are enough frame to click in a fight; the name plate at Calm HUD's dim.]
- If it fails, paste: a screenshot of both banners with a cast running, the UI scale, which look, and `/vg errors`.

### 33.481 The stacked bars' one backing and the cue outline round a frame

- Do: with the Shield look on (the default) and three action bars stacked above your frame, look at the backing behind them, then switch General → HUD look to Hairline and back. Set General → Motion and sound → State cues on, pull a mob and watch your frame's edge, then let your health fall under a third (a fall, or a mob) and watch it again. Cycle the HUD look to Hairline and Rimmed with the cue showing.
- Expect: the touching bars share one backing with no seam, no doubled plate and no notch between rows; a bar you drag away keeps its own. At the pull a one-pixel brass outline pulses round your frame and follows its shape (the shield's point included), not a box round it. Under a third health a thin vermilion outline breathes round the frame; at full health, in or out of a fight, there is no red ring. Switching the look reshapes the outline at once. [Needs in-game check: whether a one-pixel outline is strong enough to notice at a pull, at UI scale 0.7 and Pixel-perfect.]
- If it fails, paste: a screenshot of the bars and the frame, your HUD look and UI scale, and `/vg errors`.

### 33.482 Hairline and Tabs frames keep their name, numbers and portrait with heals showing

- Do: set General → HUD look to Hairline, then Tabs, then Rimmed. In a party, have a healer cast a large heal on a member who is nearly full, and on you. Turn a portrait on under Unit frames → Portraits. Look at your frame, your target's and party frames.
- Expect: under every look each frame shows its name, level, health number, raid mark, status marks and portrait whole, none cut off at the health bar's edge (the name row over the bars under Hairline, the name inside its tab under Tabs). The incoming heal and shield bars still stop at the end of the health bar and never draw past it. [Needs in-game check: the Hairline and Tabs looks on player, target and party.]
- If it fails, paste: a screenshot of the frames, the HUD look, and `/vg errors`.

### 33.483 Nameplate aura icons have thin edges, and a screen change raises nothing

- Do: in a dungeon, pull a group with several mobs that have your debuffs, wipe or leave and pull again; look at the icons on their nameplates. Then change the UI scale, Pixel-perfect and the HUD look, open a few menus and press Next in `/vg setup`. Type `/vg errors`.
- Expect: each plate icon has a one-pixel edge: no dark block, cross or thick border round any of them, on the first pull and after the re-pull. Plate borders, raid tile edges and window borders look as before at your UI scale. `/vg errors` has no "Secret values" or SetShown line from Theme.lua. [Needs in-game check: the dungeon fight; the cause of the dark blocks is not established, only the starting state removed.]
- If it fails, paste: a screenshot of the icons, the UI scale, and `/vg errors`.

### 33.484 Fixes from the bug hunt you can see

- Do: (1) Put a spell on a button with a cooldown and watch it across a global cooldown and through its own cooldown. (2) On a hunter, put Auto Shot on a button and look at its count. (3) Pick up a quest item in a fight and watch the quest tracker; click a tracker row. (4) Type `/vg profile` and a name of an existing profile in a different case, then a name that matches none, then `/vg profile copy <name>` and `/vg profile delete <name>`. (5) Run `/vg setup`, change something, then press Undo setup; check the profile you were on. (6) At the auction house, start a post for one item, drag another into the held item's bag slot, and press Confirm. (7) Open the Social window with its side window beside another window. (8) Type `/vg errors` after a look change, a pixel-size change and a dungeon.
- Expect: (1) no flash at the end of a global cooldown, one flash when a real cooldown ends. (2) Auto Shot shows its ammo count. (3) the game's own tracker text does not show over Vanguard's tracker after the loot, and the tracker's rows still take clicks. (4) the name matches in any case; a name that matches no profile asks before making an empty one; copy and delete ask first. (5) Undo setup puts back the profile it backed up; a backup never replaces a profile that was not made by that backup. (6) Confirm posts the item the sale was set up for, not whatever now sits in the slot. (7) the two windows overlap by about 15 units (known, not fixed). (8) the list is empty. [Needs in-game check: all eight; none was seen in the game.]
- If it fails, paste: which part, a screenshot where there is one, and `/vg errors`.

### 33.485 The Vanguard button stays first in the game menu

- Do: log in and press Escape. Close the menu and open it again. [Client: Forever and Retail.]
- Expect: the Vanguard button is at the top of the game menu, above Options, with the usual gap under it, both times, and chat shows no "Interface action failed" message. [Needs in-game check: the button's place after login without the addon refreshing the menu's layout itself.]
- If it fails, paste: a screenshot of the menu, and `/vg errors`.

### 33.486 The target's tag mark clears its health number with power text on

- Do: on either client, set Unit frames → Show power as to Value, then target a mob another player has tagged (its bar turns grey) and one you have tagged.
- Expect: the grey X (and your green check) sits by the diamond at the target frame's inner top corner, clear of the health number on the bar's top line; the number does not move when the mark comes or goes. [Needs in-game check: the gap at your text size.]
- If it fails, paste: a screenshot of the target frame, your text size, and `/vg errors`.

### 33.487 Incoming heals and shields stop at the Shield look's point

- Do: on either client, with General → HUD look on Shield and Unit frames → heal prediction and shields on, drop to about 90% health and have a healer cast a large heal on you (or take a shield); look at your frame's pointed end, then a party member's.
- Expect: the green heal bar and the striped shield bar end on the shield's diagonal edge like the health fill, with nothing square poking past the point. [Needs in-game check: whether the health bar's masks cut the heal bars, which are textures of other frames.]
- If it fails, paste: a screenshot of the frame with the heal showing, and `/vg errors`.

### 33.488 Hairline banners under Standards show one brass V, no dark wedges

- Do: on either client, set General → HUD look to Hairline and HUD layout → Where the frames stand to Standards; look at the foot of your banner and your target's, then switch the look to Rimmed and back.
- Expect: under Hairline each banner shows no plate: one brass line along its pointed hem (the V) and no plate-coloured wedges or doubled line at its foot; under Rimmed the plate and its hem come back. [Needs in-game check: the V at UI scale 0.7 and Pixel-perfect.]
- If it fails, paste: a screenshot of both banners, the UI scale, and `/vg errors`.

### 33.489 Under Standards the focus target stands beside the focus

- Do: on either client, set HUD layout → Where the frames stand to Standards, focus a mob that has a target (or a friend targeting something), at your usual UI scale; then switch back to Centered.
- Expect: the focus target is a 24 x 100 banner with bars alone, standing just outside the focus banner (the next step left of it), clear of your banner, the focus and the pet; back on Centered it lies across at its own size and spot. [Needs in-game check: whether it meets the chat window's corner on a narrow canvas.]
- If it fails, paste: a screenshot of the left side of the HUD, the canvas size (`/vg probe`), and `/vg errors`.

### 33.490 Tabs: the party and boss stacks leave room for each tab

- Do: on either client, in a party of five (raid frames not showing the party), set General → HUD look to Tabs, then use `/vg unlock` to show the boss column; switch the look to Plain and back, once in a fight.
- Expect: each party and boss frame's name tab stands in the gap under the frame above, covering none of its bars; the party column's foot stays just above your frame whichever look is on, and the boss column grows down from the top-left; a look change in a fight moves the stacks when it ends, with no "Interface action failed" line. [Needs in-game check: whether the longer boss column meets the quest tracker or the raid tools.]
- If it fails, paste: a screenshot of the party and boss columns, and `/vg errors`.

### 33.491 The keep under Tabs: no tab over your frame or the target's cast bar

- Do: on either client, set HUD layout → Where the frames stand to The keep and General → HUD look to Tabs, with a pet, a focus and a target that has a target; let the target cast.
- Expect: your frame and your target's wear their name tabs; the focus, pet and target of target wear none, their names on their bars, so nothing covers the foot of your frame or the target's cast bar. [Needs in-game check: whether the small frames' names read on the 24-unit bars.]
- If it fails, paste: a screenshot of the wall, and `/vg errors`.

### 33.492 A shaman's totem row is not blocked when the name tab changes in a fight

- Do: on WoW Forever as a shaman, set General → HUD look to Tabs, drop two totems, start a fight and, in it, type `/run Vanguard_player.tab:SetWidth(60)`; right-click a totem to destroy it; after the fight switch the look to Shield and back to Tabs.
- Expect: no "Interface action failed because of an AddOn" line and nothing new in `/vg errors`; the totem row stays 3 units over the name tab (over the frame under Shield) and destroys the totem on a right-click. [Needs in-game check: all of it; the client's rule on anchors of protected frames is not in Blizzard's code.]
- If it fails, paste: `/vg errors`, and a screenshot of the totem row over your frame.

### 33.493 A look change in a fight leaves held plate aura icons alone, and they catch up after

- Do: on either client, in the open world with enemy nameplates showing your debuffs, pull a mob; during the fight pick another accent under General → Look; let the fight end. Then fight again and press Alt+Enter (a window size change) in the fight.
- Expect: no new "forbidden object" line in `/vg errors` and the error badge stays clear; within a moment of the fight ending the plates' aura icon edges take the new accent. [Needs in-game check: whether the game's hold reaches Vanguard's own parts on an aura button, and whether its restriction event comes after it lets the icons go.]
- If it fails, paste: `/vg errors`, and a screenshot of a plate's icons after the fight (the old accent still on them means the event came too early).

### 33.494 Raid aura icons follow the tiles' new size

- Do: on either client, in a party or raid out of combat, open `/vg` → Raid frames and drag Width down to 72 and Height down to 36, then let go.
- Expect: within a moment of letting go each tile's debuff and HoT icons shrink to fit the smaller tile, stay in their bottom corners and draw over neither the name nor each other; on WoW Retail the private aura spot in the middle shrinks with them. [Needs in-game check: all of it.]
- If it fails, paste: `/vg errors`, and a screenshot of a tile after the drag.

### 33.495 Your buffs' and the target's aura icons keep thin edges after a scale change

- Do: on either client, with a few buffs up and a target with your debuffs on it, type `/vg unlock`, click the buffs' handle and the target frame's handle, set each one's Scale % to 160 and lock again; then in a dungeon fight with debuffs on a raid tile, press Alt+Enter (a window size change) and let the fight end.
- Expect: the buff and target debuff icons keep a one-pixel dark edge and inset (no soft or doubled edge), and within a moment of the fight ending the raid tile's icons have them too. [Needs in-game check: all of it, and whether the game's restriction event comes once it lets the icons go.]
- If it fails, paste: `/vg errors`, and a close screenshot of a buff icon and a raid tile's debuff icon.

### 33.496 Edit Mode leaves Vanguard's aura icons on your real auras

- Do: on either client, with a buff or two up and a target with your debuff on it, open the game's Edit Mode (Esc → Edit Mode), look at your buffs and the target's debuffs, then close it.
- Expect: while Edit Mode is open your buffs and the target's debuffs show the same icons as before (no row of the game's sample auras), and nothing new in `/vg errors`. [Needs in-game check: all of it; the harness has no Edit Mode of its own.]
- If it fails, paste: `/vg errors`, and a screenshot of your buffs with Edit Mode open.

### 33.497 With Debuff icons at none, a debuff you can dispel keeps its icon and says why

- Do: on either client, in a party or raid, set `/vg` → Raid frames → Debuff icons to none with Highlight debuffs you can dispel on, and point at that switch; then let a debuff you can dispel land on a group member.
- Expect: the switch's tooltip says a debuff you can dispel still shows its icon; on the tile that one icon shows bottom left with the type wash and edge, and no other debuff icon shows. [Needs in-game check: the tile's look.]
- If it fails, paste: `/vg errors`, and a screenshot of the tile and the tooltip.

### 33.498 A weapon enchant put on again in one fight keeps its cell clear of the buffs

- Do: on WoW Forever, as a rogue or shaman with a poison or imbue on your main hand that is about to run out, start a fight, let the enchant run out and put it on again before the fight ends (or swap the weapon off and back on).
- Expect: once the fight ends the enchant cell sits in front of your buffs and no buff is under it, with nothing new in `/vg errors`. [Needs in-game check: all of it.]
- If it fails, paste: `/vg errors`, and a screenshot of your buffs after the fight.

### 33.499 On a plate first drawn in a fight, your crowd control shows once

- Do: on WoW Forever, as a mage, start a fight with one mob, then turn to a second mob whose plate was not on screen before the fight and Polymorph it (or, as another class, put your own crowd control on a mob first seen in the fight).
- Expect: on that mob's plate the sheep icon shows once, in the crowd-control spot, not again in the row of your debuffs; nothing new in `/vg errors`. [Needs in-game check: whether the game's by-index aura read takes a "!" word; Vanguard drops it and reports it once in `/vg errors` if not.]
- If it fails, paste: `/vg errors`, and a screenshot of the plate.

### 33.500 The target's private aura spot follows the Aura icon size slider

- Do: on WoW Retail, open `/vg` → Unit frames and drag Aura icon size under Target and focus auras from 20 to 30, let go, then in a boss fight that puts a private aura on your target (or a dungeon boss with one) look right of the target frame.
- Expect: the private aura's icon there is about as large as the target's own debuff icons at the new size (34 across, not 24), and nothing new in `/vg errors`. [Needs in-game check: all of it; the game draws the icon itself.]
- If it fails, paste: `/vg errors`, and a screenshot of the target frame with the private aura showing.

### 33.501 Cast bars keep working where the game hides cast timing

- Do: on either client, in a dungeon or battleground fight, target an enemy that casts and watch its cast on its nameplate and on the target cast bar, and cast a spell yourself.
- Expect: each bar shows and fills (or shows full with the spell's name), and nothing new in `/vg errors` mentions CastBars. [Needs in-game check: whether the game hides a cast's duration object from addons there.]
- If it fails, paste: `/vg errors`.

### 33.502 A Brewmaster's stagger bar keeps following stagger after Class bars off and on

- Do: on WoW Retail, as a Brewmaster at full energy, take hits, then in `/vg` → Modules switch Class bars off and on again out of combat, and take hits again.
- Expect: the stagger bar under the player frame keeps rising and falling with your stagger while your energy stays full, and nothing new in `/vg errors`. [Needs in-game check: all of it.]
- If it fails, paste: `/vg errors`.

### 33.503 On Retail the Versus deck wraps the class resource pips and the stagger bar

- Do: on WoW Retail, as a Paladin, switch on Versus deck under `/vg` → Unit frames; then on a Brewmaster monk do the same.
- Expect: the holy power pips sit inside the deck's border above your frame, not on it, and the Brewmaster's stagger bar sits inside its border under your frame. [Needs in-game check: the look.]
- If it fails, paste: a screenshot of the deck.

### 33.504 Your interrupt leaves no diamond beside the red Interrupted flash

- Do: on either client, as a mage with Interrupt mark on cast bars on (the default), Counterspell your target's cast.
- Expect: the target cast bar flashes red "Interrupted" and fades with no diamond beside it, though your Counterspell's cooldown starts during the flash. [Needs in-game check: all of it.]
- If it fails, paste: a screenshot of the cast bar while it flashes.

### 33.505 The raid grid stays on its spot when the tiles' Width changes

- Do: on either client, in a raid of 6 or more (two columns) out of combat, set Width to 120 under `/vg` → Raid frames, then press its reset arrow.
- Expect: each time the grid stays centred on its spot at once, and does not jump when someone next joins or leaves. [Needs in-game check: all of it.]
- If it fails, paste: `/vg errors` and a screenshot before and after someone joins.

### 33.506 One Cooldown Manager icon's buff does not put out the others' glow

- Do: on either client, turn on "Glow a buff near its end" under `/vg` → Cooldowns, keep a target debuff and a self heal-over-time in the Buff row, then fight in an instance and swap targets often.
- Expect: the heal-over-time's icon still lights near the end of its time, and `/vg errors` has no CooldownGlow line. [Needs in-game check: all of it; whether the game ever refuses the read is unknown.]
- If it fails, paste: `/vg errors`.

### 33.507 An imported hover key with a brace is skipped and the other hover keys still work

- Do: on either client, open `/vg` → Click casting, click Import and paste `VG1:clickcast:14ec:e1siYmluZGluZ3MiXT17WzFdPXtbImFjdGlvbiJdPSJzcGVsbCIsWyJrZXkiXT0iU0hJRlQtUSIsWyJ2YWx1ZSJdPSJSZW5ldyJ9LFsyXT17WyJhY3Rpb24iXT0ic3BlbGwiLFsia2V5Il09IlNISUZULXsiLFsidmFsdWUiXT0iRmxhc2ggSGVhbCJ9fX0=` (say Replace if asked), then rest the pointer on a raid or party tile and press Shift + Q.
- Expect: chat says 1 binding was imported, no Lua error comes up, the tile's tooltip shows and Shift + Q casts Renew on that player. [Needs in-game check: all of it.]
- If it fails, paste: `/vg errors` and `/vg binds`.

### 33.508 A Click casting question answered after a talent group switch changes nothing

- Do: on WoW Forever, on a character with dual spec and different Primary and Secondary click-casting lists, click Activate on the other talent group, and during its cast open `/vg` → Click casting and click Clear all; wait for the cast to end, then click Clear.
- Expect: nothing is cleared, chat says "Nothing changed: the list this asked about is no longer the one shown. Ask again.", and both lists are as before. [Needs in-game check: all of it.]
- If it fails, paste: `/vg binds` on each talent group.

### 33.509 A hover key the game also binds names that binding as the game does

- Do: on either client, open `/vg` → Click casting → Keys while hovering a frame, click Add key, press M and pick Renew.
- Expect: the row says "also" and the game's own name for the world map key, as in the game's Keybindings settings, not "toggleworldmap". [Needs in-game check: all of it.]
- If it fails, paste: a screenshot of the row and `/vg binds`.

### 33.510 Every hover key has its row, past the eighth too

- Do: on either client, open `/vg` → Click casting → Keys while hovering a frame and add nine hover keys (F1 to F9, any spell), then roll the mouse wheel over the list and click Remove on F9's row.
- Expect: eight rows show, the wheel scrolls the list to F9's row (the thumb shows at the list's right edge), there is no "+1 more" line, and Remove takes F9 away. With eight keys or fewer the wheel over the list scrolls the page. [Needs in-game check: all of it, the thumb's place and the rows' clipping at the list's bottom edge too.]
- If it fails, paste: a screenshot of the list and `/vg binds`.

### 33.511 A change unticked on key setup's Ready step stays unticked after a fight

- Do: on a WoW Forever character with at least two proposed keys, open Action bars, Your keys, Set up keys, go to step 3 (Ready), untick one change, then attack a training dummy and leave combat.
- Expect: the window comes back on Ready with that change still unticked, and Apply leaves that key as it was. [Needs in-game check: all of it.]
- If it fails, paste: a screenshot of Ready after the fight and `/vg errors`.

### 33.512 Key setup's Ready list shows what Apply will do, after an untick and after a bar change

- Do: on a WoW Forever warrior, put Shield Bash on bar 2 button 2, open Action bars, Your keys, Set up keys, go to step 3 (Ready), untick "F: your Shield Bash on bar 2" and read the T line; then drag a macro onto an empty button the list names (or off the one it says it leaves alone) and press Apply.
- Expect: after the untick the T line has its own tick box and says "T: Hamstring, and Shield Bash moves to bar 3"; after the bar change Apply changes nothing, chat says "Your bars or keys changed since this list was made, so nothing was changed. Check the list and press Apply again.", and the list shows the new plan; Apply then does exactly what it lists. [Needs in-game check: all of it, and with Only this character on a character that had its own keys before.]
- If it fails, paste: the Ready list before and after, the chat lines, and `/vg errors`.

### 33.513 A new rank of a spell reaches its key

- Do: on a WoW Forever mage with Place new spells as I learn them on (set up keys, tick it on Ready, Apply), train a new rank of Frostbolt at the trainer, then hover Frostbolt's key's button; then put Rank 1 of Frostbolt on that button from the spellbook, open key setup again to Ready and read Frostbolt's line.
- Expect: after training, the button shows the new rank (if the game already upgraded the button by itself, note that); on Ready the line reads like "2: Frostbolt (Rank 3), in place of Rank 1" with a tick box, and unticking it keeps Rank 1 on Apply. [Needs in-game check: all of it, and whether the game upgrades a button to a new rank by itself.]
- If it fails, paste: the rank the button shows, the Ready line, the chat lines and `/vg errors`.

### 33.514 Unticking key 1 on one stance page leaves key 1 alone

- Do: on a WoW Forever warrior with Battle and Defensive Stance, bind key 1 to Open All Bags in the game's key bindings, open Action bars, Your keys, Set up keys, go to step 3 (Ready), untick "1 in Battle Stance", press Apply, then press 1 in Battle Stance and in Defensive Stance.
- Expect: unticking "1 in Battle Stance" also unticks "1 in Defensive Stance"; after Apply key 1 opens your bags in both stances. [Needs in-game check: all of it.]
- If it fails, paste: the step 3 list before and after the untick, what key 1 did, and `/vg errors`.

### 33.605 A per-stack price is for the stack that goes up next

- Do: at the auction house, drop a stack of 7 of a commodity on the Posting sell card, set Stack to 20, press the per-unit button so it reads per stack, type 7g in Price, then click Post once. Look at the Price box before the click and at the chat line after it. [Client: Forever and Retail.]
- Expect: the Price box keeps 7g and chat says the 7 go up at 1g each; your auction shows 7 at 1g each. Not 7 at 35s each.
- If it fails, paste: the chat line, the Price box and `/vg errors`.

### 33.606 The Sell card's cheapest price is for the item's own variant

- Do: at the auction house, drop on the Posting sell card a piece of gear with a random suffix ("of the Bear") while a different suffix of the same base item is up cheaper. Read Cheapest now and Your price, and the Up now list.
- Expect: Cheapest now and Your price follow the listings of your suffix; Up now lists every variant. [Client: Forever and Retail.]
- If it fails, paste: the card's lines, the Up now rows and `/vg errors`.

### 33.607 Post waits for the sell card's price check

- Do: scan or search an item so it has a 7-day low, then drop it on the Posting sell card and look at Post and the guide line at once. If the guide says No price found, note whether the item has listings up. [Client: Forever and Retail.]
- Expect: Post is off and the guide says "Checking what it sells for..." until Cheapest now shows a price, then Post is on at the undercut of that price. A typed price posts at once.
- If it fails, paste: the guide line, Cheapest now and whether "No price found: type one in Price." showed for an item that has listings (the check gave up after 2 seconds).

### 33.608 A refused post stays on the finished card

- Do: at the auction house with too little money for the deposit, or a full list of auctions, post one item from the Posting sell card so the game refuses it. If you can, also post a stack of a commodity and note whether the game's own creation message arrives. [Client: Forever and Retail.]
- Expect: chat says "Post: the auction house refused it." and the guide line says the same, not only "Finished: posted 1 of 1". The next item you drop clears it.
- If it fails, paste: the guide line, the chat line and `/vg errors`.

### 33.615 Take all leaves a mail it did not list

- Do: get two mails from one alt with the same subject, the first holding Linen Cloth x2, the second Wool Cloth. At the mailbox, type `linen` in the mail tools' search box and press Take all. [Client: Forever and Retail.]
- Expect: only the linen mail is emptied, the wool mail stays, and chat says "Take all: 2 of 2 done." with no "could not take" line.
- If it fails, paste: the chat lines, which mails are left, and `/vg errors`.

### 33.616 A refundable purchase is never sold from the sell list

- Do: at a merchant that sells for tokens or honor (or any vendor that refunds, such as a just-bought pricey item), buy one item, add it to the sell list with `/vg junk <item link>`, close and open the merchant, and answer Sell if a question shows; then `/vg sell <item link>`. Next, put any other item on the sell list, open the merchant, click its Buyback tab, and answer Sell. [Client: Forever and Retail.]
- Expect: the bought item is never in the question nor sold (no money and no refund came back); `/vg sell` says you have none to sell. Answered on the Buyback tab, nothing is sold; on the merchant tab the other item sells. [Needs in-game check: what a bare use of a refundable purchase does, refund or sale.]
- If it fails, paste: the question's text, the chat lines, what came back (gold or tokens), and `/vg errors`.

### 33.617 Bag section headers follow a Text size change with the bag open

- Do: with Bag sections on, open your bags (a few kinds of items in them), then without closing them open `/vg` and drag the Text size slider to its largest (130%). Best on a Russian or German client. [Client: Forever and Retail.]
- Expect: each section header (Quest, Equipment, Trade goods and the rest) shows its whole name at once, without closing and opening the bag; the items move under the wider headers.
- If it fails, paste: a screenshot of the bag, the client's language, and `/vg errors`.

### 33.625 Train all tells ranks of one skill apart

- Do: at your class trainer, with a skill whose next rank opens at a level you have just reached (or any skill that has several ranks on offer in turn), press Train all once and wait two seconds. [Client: Forever and Retail.]
- Expect: one line `Trained N skill(s) for ...` that counts the rank you bought (never `Trained 0 of 1` while the rank is gone from the list), and no red error text.
- If it fails, paste: the chat line, the trainer's list before and after, and `/dump GetTrainerServiceInfo(1)` (all five answers) with the trainer open, and `/vg errors`.

### 33.626 Keep stocked stops when you edit the list mid-run

- Do: put an item on Keep stocked with an amount well above what you carry (so the merchant needs several purchases), open a merchant that sells it, and within a second press Clear list in the Keep stocked window (Town and gear, Errands, Edit list...), then once more with the amount lowered to just above what you carry. [Client: Forever and Retail.]
- Expect: after Clear list no further purchase of that item is made and chat reports only what arrived; with the amount lowered the run buys up to the new amount and stops, never past it.
- If it fails, paste: the chat lines, how many you carried before and after, and `/vg errors`.

### 33.627 Keep stocked amount box keeps what you type

- Do: open Keep stocked (Town and gear, Errands, Edit list...) in a city with an item on the list, click its amount box, delete the number, wait two seconds (let the game load item names around you, for example by opening your bags), then type 5. [Client: Forever and Retail.]
- Expect: the box reads 5 and the row keeps 5; the box did not fill itself with the old number while it was empty, and after you click elsewhere the item's name and icon are up to date.
- If it fails, paste: what the box showed while it was empty, and `/vg errors`.

### 33.628 Train all does not run twice on a double-click

- Do: at your class trainer with two or more skills you can afford, double-click Train all quickly. [Client: Forever and Retail.]
- Expect: the button greys out after the first click, one `Trained N skill(s) for X.` line appears (once the trainer has answered), no skill is asked for twice and no red error text shows.
- If it fails, paste: the chat lines, any red error text, and `/vg errors`.

### 33.629 A noted profession cooldown survives while its profession is closed

- Do: switch the craft queue on, open Alchemy (or any profession with a cooldown), select a transmute and let it note (`/vg craft cd` lists it), close the window, type `/vg craft cd` twice, then open your other profession and type `/vg craft cd` again. [Client: Forever and Retail.]
- Expect: the transmute is still listed with its time left after each `/vg craft cd`, whichever window is open.
- If it fails, paste: the lines, and `/dump C_TradeSkillUI.GetRecipeCooldown(<the recipe id>)` with the window closed (a number, 0 or nil), and `/vg errors`.

### 33.635 A broker feed whose icon the game hides

- Do: `/run VGSecretFeed = LibStub('LibDataBroker-1.1'):NewDataObject('VGSecret', { type = 'data source', text = 'x' })` (with any addon loaded that loads LibDataBroker), pick VGSecret under Map → Data from other addons, then in a dungeon fight `/run local a = C_UnitAuras.GetAuraDataByIndex('player', 1) VGSecretFeed.icon = a and a.icon`. [Client: Forever and Retail.]
- Expect: no red error text; the VGSecret slot shows its text with no icon, and any feed picked after it still shows.
- If it fails, paste: any red error text, and `/vg errors`.

### 33.636 The reputation bar shows a friendship's rank

- Do: open the reputation list and watch a friendship faction (on Retail Brann Bronzebeard, the delve companion; on WoW Forever any faction whose list entry shows a rank name instead of Friendly or Honored, if there is one), then hover the reputation bar. [Client: Retail, and Forever where such a faction exists.]
- Expect: the bar's text names the rank as the game's reputation list does ("Level 12" or the rank's word) with that rank's numbers, green; the tooltip says "To the next standing". At the top rank it is a full bar with just the word.
- If it fails, paste: the bar's text, `/dump C_GossipInfo.GetFriendshipReputation(C_Reputation.GetWatchedFactionData().factionID)`, and `/vg errors`.

### 33.637 Dungeon quests in your log leaves out group quests

- Do: outside any instance, with Dungeon card on (Town and gear) and a dungeon quest and an outdoor elite (Group) quest in your log, type `/vg prep`; then for each of the two quests `/dump C_QuestLog.GetQuestTagInfo(<its quest id>)`. [Client: Forever and Retail.]
- Expect: under "Dungeon quests in your log" only the dungeon quest, not the Group quest; the dungeon quest's tag reads Dungeon (tagID 81) or Raid (62).
- If it fails, paste: the card's lines and both `/dump` answers (a dungeon quest that Forever tags Group, or tags nothing, is the case to report), and `/vg errors`.

### 33.638 A talent apply cut short is undone, and Spend planned buys again

- Do: with a talent plan and a point to spend, press Spend planned on the talents window and jump or run during the Applying talents cast; then press Spend planned again standing still. After that, with "Spend planned points at a level-up" on, level up while running. [Client: Forever.]
- Expect: when the cast is cut short chat says "Talent planner: the game refused to apply talents just now; try again in a moment." and the point is back; the second Spend planned buys and applies (no "picks you haven't applied" line). The level-up spend behaves the same.
- If it fails, paste: the chat lines, `/dump C_Traits.ConfigHasStagedChanges(C_SpecializationInfo.GetCombatConfigIDForSpecGroup(C_SpecializationInfo.GetActiveSpecGroup()))` after the failed apply, whether the cast bar showed, and `/vg errors`.

### 33.639 Chat holds (H34-9-1, H41-12-1, H44-19-R2, H44-19-R3)

- Do: with Chat history on and Keep whispers off, receive a whisper the game hides behind "click to show", /reload; watch a party member's and an NPC's bubbles in the same spot; tick a channel on the Filtered tab in its Settings and enter a dungeon (/console taintLog 1 first); pop a whisper out to its own tab, click it, press the Copy tile. [Client: Forever and Retail.]
- Expect: the hidden whisper does not come back after the reload; each bubble's text keeps its chat type's colour; no taint line naming Vanguard; the copy box opens with no error.
- If it fails, paste: /vg errors, a bubble screenshot, Logs/taint.log lines naming Vanguard.

### 33.640 Legacy challenges (H35-16-1, H44-17-3)

- Do: track a Legacy challenge made of other challenges and one with a progress criterion. [Client: Forever.]
- Expect: each criterion line names its sub-challenge; a progress criterion shows its count.
- If it fails, paste: the tracker lines and the game tracker's lines for the same challenge.

### 33.641 Retail tracker (H32-1-3, H44-17-52, H8-9-1)

- Do: track a quest with a progress-bar objective; stand in a zone with an untracked bonus objective that has no objective lines; run a Mythic+ key with three affixes. [Client: Retail.]
- Expect: the progress objective shows its percent; the bonus objective is listed; the affix line is whole or its full text readable.
- If it fails, paste: /vg report and a screenshot of the tracker.

### 33.642 Swing range (H36-7-1, H44-6-53)

- Do: as a warrior with the game's Show Swing Timer on, /reload, untick it under Options > Advanced; attack a mob and walk in and out of melee range without changing target. [Client: Forever.]
- Expect: Vanguard's main-hand row dims out of range and brightens in range.
- If it fails, paste: /vg errors.

### 33.643 Movers (H38-5-1, H44-11-R2)

- Do: /vg unlock, drag a handle hard against the right edge, press Left ten times; then right-click a handle, type 1e999 in X offset, Enter, Save and lock, /reload. [Client: Forever and Retail.]
- Expect: the first Left press moves the frame on screen; no login error after the reload and the frame at the edge.
- If it fails, paste: /vg errors and the popover's X before and after.

### 33.644 Keys (H40-16-1, H44-10-52)

- Do: on a level-60 warlock with every Create Healthstone rank, run key setup and read Shift-Space on Ready; on a QWERTZ and an AZERTY keyboard /vg probe and copy Key bindings. [Client: Forever.]
- Expect: Shift-Space names the highest Create Healthstone rank; the Your keys picture shows only keys that keyboard has.
- If it fails, paste: the Ready line and the probe section.

### 33.645 Raid holds (H41-3-1, H41-4-1, H44-7-3, H44-7-51 with H5-9-1, H44-9-3)

- Do: in a raid fight with two or more boss debuffs on one player, look at that tile's two other-debuff icons; as a warrior shout Battle Shout and look at tiles of other groups; /vg perf slow reset, take damage 30 s, /vg perf slow; open the raid roster and have a member die and release; rest the pointer on a tile, press M, press a hover key. [Client: Forever and Retail.]
- Expect: the boss debuffs are the ones shown; other groups' tiles do not ask for Battle Shout; if a line `event UNIT_HEALTH` is listed, note its calls (they count every Vanguard handler of the event, not only your tile); the roster line says Dead and loses it; nothing is cast under the map.
- If it fails, paste: the /vg perf slow lines, /vg errors, screenshots.

### 33.646 Plate quest marks (H41-11-1)

- Do: in a party, look at the plate of a mob only a party member needs for a quest. [Client: Forever and Retail.]
- Expect: no quest mark on your screen for it.
- If it fails, paste: the mob's tooltip lines and a plate screenshot.

### 33.647 Client facts by /run (S3-theme-secret-edge, S3-vgscale, H44-2-12, H44-2-5, H44-2-54, H16-1-2, H8-10-1, H44-28-412)

- Do: type each line in turn: /run print(Vanguard_player.vgEdge and Vanguard_player.vgEdge:HasSecretAspect(Enum.SecretAspect.Shown)); /run local f=C_NamePlate.GetNamePlateForUnit("target") print(f and issecretvalue(f:GetEffectiveScale()), f and f:HasSecretAspect(Enum.SecretAspect.ObjectSecurity)); /run local h=UnitHealth("target") print(issecretvalue(tostring(h)), pcall(function() return tostring(h)=="1" end)); /run local s=C_UnitAuras.GetAuraDataByIndex("target",1,"HARMFUL") print(pcall(UnitIsUnit, s and s.sourceUnit or "target", "player")); /run print(type(UIParent:CreateFontString(nil,nil,"GameFontNormal"):GetText())); /run print(GetAvailableLevel, GetActiveLevel); out of combat on Forever /run ReloadUI(). [Client: Forever and Retail, in an instance boss fight.]
- Expect: each answer printed.
- If it fails, paste: every line, and whether the reload happened.

### 33.648 Quiet holds (H2-9-3, H44-20-52)

- Do: pick "2.6 x (furthest)" and /dump GetCVar("cameraDistanceMaxZoomFactor"), zoom fully out, then pick 2 x and zoom out; on a Hardcore realm with Decline duels on, have someone send a duel to the death. [Client: Forever.]
- Expect: the CVar reads 2.6 and 2.6 x zooms further than 2 x; the duel is declined with one chat line and no prompt left up.
- If it fails, paste: the dump and whether a prompt stayed.

### 33.649 Retail windows (H23-2-1, H7-2-2)

- Do: open the expansion landing page; open the group finder while one category is unavailable to you, then level or join a group so it becomes available. [Client: Retail.]
- Expect: no gold border strip over the landing page panel; a disabled card's name reads disabled, an enabled one light.
- If it fails, paste: screenshots.

### 33.650 Unit frame holds (H3-1-1 with H44-3-56, H44-3-51, H44-3-6, H6-6-2)

- Do: on Forever as a warlock with a pet, hover the pet frame; with status marks on, attack a PvP-flagged player while unflagged; with The keep, /reload in a fight and end it; on Retail log in on a spec with class resources. [Client: as each part of Do says.]
- Expect: no mood glyph or line for the warlock pet; PvP shows during the fight; the wall and gatehouse appear when the fight ends; the class bar shows right after login.
- If it fails, paste: /vg errors and screenshots.

### 33.651 Instance prep (H4-10-2, H5-6-2)

- Do: with Dungeon card on, walk to a 20- or 40-player raid door; as a hunter with a thrown weapon in the ranged slot, /vg prep. [Client: Forever.]
- Expect: the heading says the size once; whether an ammo row shows for the thrown weapon.
- If it fails, paste: the heading text and the /vg prep lines.

### 33.652 Mail Take (H5-3-3)

- Do: on a letter with gold and an item, press Take once. [Client: Forever and Retail.]
- Expect: both the gold and the item arrive from the one click.
- If it fails, paste: what arrived and /vg errors.

### 33.653 Bags (H9-3-R2, H30-11-2, H9-7-2)

- Do: log in, open bags at once and search for an item you have not looked at this session; watch the combined bag's Other section for a new consumable looted; on Retail open the warband bank from afar (no banker), then hover an item kept in your character bank. [Client: Forever and Retail.]
- Expect: the searched item does not stay dimmed; the new item leaves Other without another bag change; the tooltip still says bank N.
- If it fails, paste: screenshots and the tooltip line.

### 33.654 Action bars (H30-8-1, H44-8-1 with S3-ongcd)

- Do: get on a quest vehicle with an override bar; with State cues on cast Frostbolt or Heroic Strike five times watching other filled buttons. [Client: Forever and Retail.]
- Expect: the game's override bar does not show over Vanguard's bars; no accent flash on any button at each global cooldown's end.
- If it fails, paste: a screenshot of the vehicle bar and /vg errors.

### 33.655 Professions and trainers (H32-5-1, H44-8-53, H5-4-R1)

- Do: /vg craft cd, open a guild member's profession link, /vg craft cd again; with Remember what trainers teach on, open a Tailoring trainer, then on another character of the class without Tailoring /vg trainers next; at a class trainer set the filter to available only and /vg trainers. [Client: Forever.]
- Expect: craft cd unchanged; no profession rank listed; the count is the trainer's full list.
- If it fails, paste: the chat lines.

### 33.656 Cast bar finish (S3-cb-finish)

- Do: get a cast interrupted on your target and watch the red flash; watch a channel end. [Client: Retail.]
- Expect: the flash holds full and fades, it does not keep filling or drain.
- If it fails, paste: a short recording or screenshot.

### 33.657 Quest log selection (S3-ql-details)

- Do: with /etrace on QUEST_LOG_UPDATE, open Vanguard's quest log and click a quest. [Client: Forever and Retail.]
- Expect: at most one QUEST_LOG_UPDATE after the click, no stream.
- If it fails, paste: the etrace lines.

### 33.658 Panel texture edge (H2-6-1)

- Do: pick a panel texture under Look with corners Rounded, and the Shield look; look at a window's edge and a shield frame's cut. [Client: Forever and Retail.]
- Expect: the texture reaches the border with no plain ring inside it.
- If it fails, paste: close screenshots.

### 33.659 Auction holds (H44-21-152, 153, 155, 53)

- Do: post 20 of an item 5 at a time from one bag slot and watch the Sell card between posts; Restock a commodity whose cheapest listings run past one page; sell a non-commodity with Stack 3; on a copper-less client use the 1c and 1% undercut rules. [Client: as each part of Do says.]
- Expect: the card does not say to put the item on again; the Restock price covers the wanted amount; three items posted as the card says; the undercut price is below the one undercut.
- If it fails, paste: the card and chat lines.

### 33.660 Hunter hit cap (H44-23-53)

- Do: as a hunter with ranged hit from talents, hover a ring with hit rating. [Client: Forever.]
- Expect: Gear upgrades counts the ring's hit against your ranged hit.
- If it fails, paste: /vg weights and the tooltip line.

### 33.661 Info strip after a boss (H44-24-2)

- Do: kill a boss whose encounter keeps the restriction after combat ends; look at the DPS and place slots. [Client: Forever and Retail.]
- Expect: they show the fight's numbers once it ends.
- If it fails, paste: a screenshot.

### 33.662 Locale words (H44-27-165, H44-27-57, H44-29-105)

- Do: on an Italian Retail client track a recraft order; on a Russian client type 1с50 in a price box (Cyrillic and Latin c); on a German client read the talent planner's auto-spend caption. [Client: Retail (Italian) and either client (Russian, German).]
- Expect: the recraft title is the game's own word; both silver letters read as silver; the site's quoted caption matches the game.
- If it fails, paste: screenshots.

### 33.663 Reload in a fight with a failed module (H44-1-100)

- Do: /reload during a fight with any module failing to start (/vg errors shows one); stay in the fight 10 s. [Client: Forever and Retail.]
- Expect: the failed module raises nothing further during the fight; /vg errors gains no new lines from it.
- If it fails, paste: /vg errors.

### 33.664 Windows, bags, chat and the talking head are dressed even where the game hides their anchoring (H44-30-50)

- Do: open the mail, the social window (friends cards with a presence dot), the guild window and your bags (with a currency tracked under the money line), wait for a talking head, and with `/vg` > Chat > Movers for floating windows (reload) on and reloaded pull a chat tab out of the dock; keep `/vg errors` in mind throughout. [Client: Forever and Retail.]
- Expect: each window's close button sits in its corner, the friends cards' dots sit beside the names, the bag's search box and Sort fit the search row and the money line sits the padding inside the bag, the toasts stack clear of the talking head, the pulled-out chat window gets a handle under `/vg unlock`; `/vg errors` has no `attempt to compare a secret value` or `attempt to use a secret value` line from `Windows.lua`, `WindowsSocial.lua`, `GameAlerts.lua`, `Bags.lua`, `BagSections.lua` or `ChatWindows.lua`.
- If it fails, paste: a screenshot of the window that looks wrong, and `/vg errors`.

### 33.664a Does the game run OnHide when a shown frame is moved under a hidden parent (H44-30-102)

- Do: `/run local p=CreateFrame("Frame") p:Hide() local f=CreateFrame("Frame",nil,UIParent) f:SetScript("OnHide",function() print("hide") end) f:SetScript("OnShow",function() print("show") end) f:SetParent(p) f:SetParent(UIParent)` [Client: Forever and Retail.]
- Expect: a fact for the test harness, no right answer: chat prints `hide` at the first SetParent and `show` at the second, or prints nothing.
- If it fails, paste: the chat lines (or that nothing printed), and the client.

Not built yet: the offer to turn off the game's tutorials in setup (decision 14a, batch 3's R3.6). It waits for a level-1 check in game. When it lands, its step gets the next free section-33 id.

### 33.456 Guided setup: the recommended settings on a first run

- Do: on an account that has never run Vanguard (1.2), click Next three times to `Step 4 of 9 · Comfort`, then Next through Game settings, Helpers and Combat, reading each step, then Next twice more and Done. Then open `/vg` → Game windows, Chat, Town and gear and Cooldowns.
- Expect: Comfort's four switches start off and its fifth, Shield HUD look, starts on. `Step 5 of 9 · Game settings` shows Enemy nameplates, Camera zooms out furthest (2.6 x) and Class-coloured names in chat, each ending in `· recommended`, each on or off as the game has it now (not switched on for you). `Step 6 of 9 · Helpers` starts with Faster auto-loot, Keep chat history, Spell ranks and Inbox search on (each `· recommended`) and Filter chat and Accept and turn in quests off and unmarked; `Step 7 of 9 · Combat` starts with the Cooldown Manager, the buff glow, the timer numbers and the two right-edge bars on, Key setup at your next login off and unmarked, the Group threat panel off and unmarked (it is marked and on when you picked Centered: tanking or your group role is tank). `Step 8 of 9 · Move things` unlocks the frames; `Step 9 of 9 · All set` lists every switch the run turned on, one line each ending in `: On`, with **Undo setup** under them, and chat said where the backup profile went when you left Helpers. After Done and the reload the pages show those switches on; the Combat step turned on bars 4 and 5 at the right edge (mouseover). The painting under the title changes with the steps and the window keeps one height: the dusk banner with the crest and name through Look, your faction's AFK scene (the misty keep or the red canyon, with no crest over it) on the four guided steps, and the camp under the stars on Move things and All set (26.3b). [Needs in-game check: all of it, that each step fits the window at Larger text, and how the three paintings read at the strip's size.]
- If it fails, paste: the step's caption, which rows were on, and `/vg errors`.

### 33.457 Guided setup: Use recommended, the game's settings and Undo setup

- Do: with Enemy nameplates off in the game (press V until plates hide), type `/vg setup`, Next to Game settings, press **Use recommended**, Next, then on Helpers switch Accept and turn in quests on and press **Use recommended**; Next through to All set and read it. Press **Undo setup** and answer Undo; answer No to the export question if asked; reload when offered. Then `/vg setup` again and Next through to All set.
- Expect: Use recommended on Game settings switches all three rows on; leaving the step turns the game's enemy plates on at once (the V key state) and zooms the camera out further. On Helpers, Use recommended turns the recommended rows on and leaves your quest-automation pick on. All set lists each change with On, and Undo setup's question reads `Undo everything this setup changed and put the profile back as it was? Done then offers the reload that applies it.`; after Undo the enemy plates are off again and the camera zoom back as it was, setup is closed, chat shows no error, and the reload dialog reads `Setup was undone: the profile as it was is back. Reload the UI now to apply it?`. The second run's All set says `This run changed nothing` and shows no Undo setup. [Needs in-game check: all of it.]
- If it fails, paste: the All set lines, the question text, the V key state before and after, and `/vg errors`.

### 33.545 A profile that switches at once brings its Edit Mode layout (H44-12-2)

- Do: for Forever and Retail: with every module that needs a reload switched off under `/vg` → Modules (the ones tagged for a reload), have two profiles that remember different Edit Mode layouts. Under Profiles, press Use on the other one, then open and close Edit Mode, then `/reload`.
- Expect: right after Use, Edit Mode is on that profile's layout and chat says `Edit Mode layout X, from profile Y.`; after opening and closing Edit Mode and the reload, the profile is still on its own layout.
- If it fails, paste: the chat lines, the two profiles' names and layouts, and `/vg errors`.

### 33.546 Undo setup puts the game's UI scale back (H44-14-R1)

- Do: for Forever and Retail: note Options, Graphics, UI Scale (the checkbox and the slider). `/vg setup`, on the screen step pick 1440p, Next to All set, press Undo setup and Yes, then reload.
- Expect: the game's UI Scale checkbox and slider are as you noted, and the whole UI is at the scale it had before.
- If it fails, paste: the UI Scale checkbox and slider values before and after, and `/vg errors`.

### 33.547 A chat window's opacity ends when Chat windows is switched off (H44-11-R1)

- Do: for Forever and Retail: `/vg unlock`, right-click a floating chat window's handle, set Opacity to 50, Save and lock, then switch Chat windows off under `/vg` → Modules.
- Expect: the chat window is back at full opacity, and fading in and out with the mouse is the game's own again.
- If it fails, paste: the window's look before and after, and `/vg errors`.

### 33.548 All set still names a layout after Back and Keep (H44-14-20)

- Do: for Forever and Retail: `/vg setup`, pick Centered: healing, Next, Back, pick Keep my current layout, Next through to All set and read it.
- Expect: All set says the run changed something, lists `Layout: Centered: healing`, and shows Undo setup; Undo setup puts the profile as it was back.
- If it fails, paste: the All set text and `/vg errors`.

### 33.549 All set names frames moved, and offers Undo only with a backup (H44-14-21)

- Do: for Forever and Retail: with setup already finished, `/vg setup`, Next to Move things, drag a frame, Next to All set and read it, then Done.
- Expect: All set says the run changed something and lists `Frames moved`, with no Undo setup; Done offers the reload.
- If it fails, paste: the All set text and `/vg errors`.

### 33.550 Skip setup goes once the run has changed something (H44-14-22)

- Do: for Forever and Retail: on a first run, pick Centered: healing, Next, then Back to the first step.
- Expect: the first step shows Next and no Skip setup.
- If it fails, paste: a screenshot of the first step's buttons and `/vg errors`.

### 33.551 Reload settings wear the grey reload tag (H44-13-50)

- Do: for Forever and Retail: `/vg` > Action bars, untick Hide the default bars; Raid frames, tick Hide the default raid frames; hover each row.
- Expect: each row shows the small grey `reload` tag after its name, its tooltip says `Takes effect after /reload.`, and the footer names the module as waiting for a reload.
- If it fails, paste: a screenshot of both rows and `/vg errors`.

### 33.552 The Set up cooldowns window no longer asks for a reload it does not need (H44-13-R1)

- Do: for Forever and Retail: `/vg cooldowns setup`, Next to the Gaps row step, read the two switches, tick Gaps row.
- Expect: the switches read `Gaps row` and `Add the manager's cooldowns` with no `(reload)`, and the gaps row appears at once.
- If it fails, paste: a screenshot of the step and `/vg errors`.

### 33.553 A window's tabs are dressed even where the game hides their anchoring (H44-15-R1)

- Do: for Forever and Retail: open the character window, the spellbook, the social window and the guild window, and click through each one's tabs.
- Expect: every tab sits just outside its window's panel edge in Vanguard's tab look, and `/vg errors` has no `attempt to compare a secret value` line from `WindowsTabs.lua`.
- If it fails, paste: a screenshot of the window and `/vg errors`.

### 33.554 Toggle Minimap in a fight with another addon's secure button on the map (H44-18-1)

- Do: for Forever and Retail: with an addon that puts a secure button on the minimap (skip if you have none), enter a fight, press the Toggle Minimap key twice, then once more and leave the fight.
- Expect: no `blocked` line in `/vg errors`; the map's box follows the map at once, or at the latest when the fight ends, and then matches whether the map is shown.
- If it fails, paste: `/vg errors` and the name of the addon with the button.

### 33.555 A Shift-click waypoint wins over the quest the game tracked by itself (H44-18-50)

- Do: for Forever: under Quests → Finding your way set Shift-click points to A map waypoint. Accept a new quest A (the game's marker follows it), then Shift-click another watched quest B in Vanguard's tracker.
- Expect: chat says `Arrow: B.`, Vanguard's arrow names B, and the tracker's `>` step line sits under B, not A.
- If it fails, paste: the arrow's title, which quest has the `>` line, and `/run print(C_SuperTrack.GetSuperTrackedQuestID(), C_SuperTrack.IsSuperTrackingUserWaypoint())`.

### 33.556 The game's own quest and gossip windows keep readable text while the quest dialog is handed back (H44-15-1)

- Do: for Forever and Retail: with Vanguard's quest dialog on, tick Use the game's quest windows for now under Quests, then talk to a quest giver with a quest to hand in and to a gossip NPC.
- Expect: the game's windows on their parchment with the game's own dark text, never light text on the parchment.
- If it fails, paste: a screenshot of each window and `/vg errors`.

### 33.557 The loot history reopens where its own drag dropped it (H44-15-50)

- Do: for Forever and Retail: open the loot history (the group loot window's history button), drag it by its top edge, close and reopen it; then drag it by the middle of its list, close and reopen it.
- Expect: each time it reopens where you last let go, and `/vg errors` is empty.
- If it fails, paste: where it reopened after each drag and `/vg errors`.

### 33.558 Retail dropdowns in the second menu style take Vanguard's panel (H44-15-51)

- Do: for Retail: open a dropdown in the game's settings (Options → Graphics, Display Mode), change its value, then at the barber shop open a customisation option's dropdown.
- Expect: each list on a flat Vanguard panel with its rows inside the panel, and the new setting takes effect with no `blocked` line in `/vg errors`.
- If it fails, paste: a screenshot of each open list and `/vg errors`.

### 33.560 Quiet the game declines a stranger's group invite on Forever (H44-20-50)

- Do: on Forever, with Quiet the game > Decline group invites from strangers on, have a character who is not a friend, Battle.net friend or guildmate, and whom you have not whispered, invite you; then have a friend invite you.
- Expect: the stranger's invite is declined at once with one line `Declined a group invite from <name>.`; the friend's popup stays.
- If it fails, paste: the chat line, and `/vg errors`.

### 33.561 A long meter report goes out as whole lines (H44-20-1)

- Do: for Forever and Retail: in a party after a fight with 6 or more members (cross-realm names if you can), `/vg meter report party 10`.
- Expect: one or more party lines, every listed name whole, none cut off; the first line starts with the meter title.
- If it fails, paste: the party lines, and `/vg errors`.

### 33.562 The Delve layout follows a delve starting or ending in place (H44-20-2)

- Do: on Retail with a Delve layout recorded (`/vg situation record delve`), start a delve from inside its instance, or finish one and stay inside.
- Expect: the Delve layout comes on (or off) within a second without a zone change, and opening `/vg` on Situations does not hitch.
- If it fails, paste: `/vg situation list`.

### 33.563 Quest dialog hand-back after a module restart (H44-17-50)

- Do: for Forever and Retail: `/vg` > Quests: switch on Use the game's quest windows for now; Modules: Quest dialog off, then on; Quests: switch the hand-back off; talk to a quest giver. Also try: Quest dialog off, hand-back on, Quest dialog on, hand-back off, talk again.
- Expect: only Vanguard's quest dialog opens each time; the game's quest window does not open with it.
- If it fails, paste: whether the game's quest window also opened, and `/vg errors`.

### 33.564 A Legacy challenge you earn leaves the tracker (H44-17-2)

- Do: on Forever, track a Legacy challenge one step from done and finish it on this character.
- Expect: it leaves Vanguard's tracker, as it leaves the game's; the Legacy challenges heading goes when it was the last.
- If it fails, paste: the tracker's Legacy challenges heading before and after.

### 33.565 A gossip with a game window of its own opens the game's window (H8-8-2)

- Do: on Retail, with the Quest dialog on and no key held, talk to the Torghast entrance NPC, or to the new-player guide (Exile's Reach).
- Expect: the game's own picker or guide window opens, not Vanguard's plain gossip list; an ordinary quest giver still opens Vanguard's dialog.
- If it fails, paste: which window opened, and `/vg errors`.

### 33.566 An item-started quest is not accepted by a key or automation (H20-7-1)

- Do: for Forever and Retail: with the Quest dialog on and Quests > Accept quests on, loot an item that starts a quest while holding Space (or tapping Enter).
- Expect: Vanguard's dialog opens on the offer and stays open, nothing is accepted until you click Accept; an ordinary quest giver is still accepted by Space and by automation as before.
- If it fails, paste: whether the quest was accepted, and `/vg errors`.

### 33.567 A chat window dragged back into the dock stays in the dock (H44-19-1)

- Do: for Forever and Retail: with `/vg` > Chat > Movers for floating windows (reload) on and reloaded, pull a tab (Loot) out of the dock, drag its tab back into the dock, then open and close Edit Mode.
- Expect: the Loot tab's text stays inside the main chat panel when you click it, and `/vg unlock` shows no `Chat: Loot` handle.
- If it fails, paste: a screenshot if the text sits elsewhere, and `/vg errors`.

### 33.568 A tab made and closed from the game's menu stays clean for channels (H44-19-2, H44-19-R1)

- Do: for Forever and Retail: make a tab from the game's tab menu (Create New Window); in `/vg` > Chat > Chat tabs pick it and click Close this tab; close it from its own menu, make another, tick LookingForGroup on it in its Settings, enter a dungeon and wait for a channel line (`/console taintLog 1` first). Also click New chat tab.
- Expect: New chat tab and Close this tab only say how to use the game's tab menu; the new tab's channel line shows with no Lua error and no taint line naming Vanguard.
- If it fails, paste: `/vg errors` and the lines naming Vanguard in Logs/taint.log.

### 33.568a The chat lines name the tab menu's entries as the menu shows them (H44-30-51)

- Do: on an English client and on a German or French one, press New chat tab and Close this tab under `/vg` > Chat > Chat tabs (with a tab of your own picked), then right-click a chat tab and read the menu. [Client: Forever and Retail.]
- Expect: the two chat lines quote the entry names exactly as the tab's right-click menu shows them (on English, Create New Window and Close Chat Window, or whatever the menu says), in each language.
- If it fails, paste: both chat lines, the menu's entries as shown, and the client's language.

### 33.569 A closed Filtered tab's number is not fed to the next tab (H44-19-52)

- Do: for Forever and Retail: `/vg filter on`, close the Filtered tab from its tab menu, make a new tab named Loot from the game's menu, then wait for a gold seller's line in Trade (or `/vg filter` after one).
- Expect: the spam goes to a new Filtered tab, and the Loot tab keeps its name and holds no spam.
- If it fails, paste: `/vg filter` and the tab names.

### 33.570 A community invitation toast keeps the community's colour (H44-16-1)

- Do: for Forever and Retail: have a friend invite you to a Battle.net community (or a club finder invitation) while the toast skin is on.
- Expect: the community name in the toast stands out (blue or gold) from the grey sentence; a friend coming online still reads in secondary text.
- If it fails, paste: a screenshot, or `name coloured: yes/no`.

### 33.571 The guild news filters flyout sits clear of the side tabs and stays put (H44-16-2, H44-16-3)

- Do: for Forever and Retail: open the guild window, Guild Info, Set filters; then open and close the character pane (or another side window) while the flyout is up.
- Expect: the flyout sits beside the guild window without covering the Chat, Roster, Benefits or Info tabs, and stays beside it after the other window opens and closes.
- If it fails, paste: a screenshot, and where the flyout ends up.

### 33.572 Combat log filter buttons (H44-16-50)

- Do: for Forever and Retail: open Chat Settings, Combat, add a filter with Show Quick Button ticked.
- Expect: The new quick button on the combat log bar is a flat theme button, not the game's art.
- If it fails, paste: A screenshot of the bar.

### 33.573 Retail group finder page titles (H44-16-51)

- Do: On Retail, open the group finder, Premade Groups, then Start a Group.
- Expect: Both page titles read in the light heading text, not the game's gold.
- If it fails, paste: A screenshot of each page.

### 33.574 Retail keystone window after taking a key out (H32-4-1)

- Do: On Retail, open the Mythic+ keystone window, put a keystone in the slot, then drag it out.
- Expect: The panel stays flat; the game's backdrop and divider do not come back.
- If it fails, paste: A screenshot after taking it out.

### 33.575 The minimap drawer's "..." button follows the addon buttons (H44-18-A1; Forever and Retail)

- Do: With the drawer shut and one addon minimap button in it, hide that button in its addon's settings (its "Hide minimap button" switch), then show it again.
- Expect: The "..." button on the map's left edge goes when the last button is hidden and comes back when one is shown, without opening the drawer or reloading.
- If it fails, paste: The addon's name and what the "..." button did.

### 33.665 A special bag's empty slots have their own header (bags full with empty slots)

- Do: On WoW Forever, with the combined bag in sections, put a profession bag (Apprentice's Herb Pouch, Mining Pack or Skinning Satchel) in a bag slot, fill your other bags, and open the bag window. Then loot an item that is not that bag's kind.
- Expect: The profession bag's free slots sit under their own header after Empty, such as "EMPTY: HERB BAG", not under Empty; with only those left there is no Empty header, the bag bar's free count reads 0, and the game's "bags are full" message matches what the window shows. The free-space tooltip on the info strip names the bag ("Bag 2 (herb bag)").
- If it fails, paste: A screenshot of the bag window and the bag bar, and `/vg errors`.

### 33.666 Target debuff edges after the aura module comes back (H45-3-1)

- Do: target a mob with your debuff on it, switch Target and focus auras off and then on (`/vg` > Modules), then give the Target frame a Scale of 1.5 (`/vg unlock`, the Scale box on its handle). [Client: Forever and Retail.]
- Expect: the target's debuff icons keep a crisp one-pixel dark edge at the new scale, not doubled or soft.
- If it fails, paste: a screenshot of the icons.

### 33.667 Party pets and targets clear the party column under Tabs (H45-3-R1)

- Do: set `/vg` > General > HUD > HUD look to Tabs, give the party frames a Height of 80 and switch on Party pets and targets, then join a party of five (or look at the two handles under `/vg unlock`). Switch the HUD look back to Plain. [Client: Forever and Retail.]
- Expect: the Party pets and targets column stands wholly above the top party frame's name tab under Tabs, with no overlap, and drops back with Plain; a column you moved yourself stays where you put it.
- If it fails, paste: a screenshot of the party column and the pets column.

### 33.668 The focus cast bar clears party4 under Tabs (H45-3-R2)

- Do: with the HUD look on Tabs, in a party of five, have your focus cast a spell (a mob or a training dummy you focus). [Client: Forever and Retail.]
- Expect: the focus's cast bar stands under the fourth party frame without covering its bottom edge, and the focus frame's tab is not covered either.
- If it fails, paste: a screenshot while the focus casts.

### 33.669 The coin window has the panel texture (H45-4-1)

- Do: set General > Look > Panel texture to Fine grain, then click your money in the bags and pick up part of it so the coin window opens; do it twice. [Client: Forever and Retail.]
- Expect: the coin window shows the grain like other windows, not a flat fill, each time it opens.
- If it fails, paste: `/vg frame` on the coin window.

### 33.670 Pixel-perfect buttons keep their size after a reload (H45-5-1)

- Do: on a screen 1300 to 1889 px tall (1440p is one), open `/vg setup`, pick Pixel-perfect on the Screen step and finish, note the shared button size (Action bars, Button size), then `/reload`. [Client: Forever and Retail.]
- Expect: the buttons are the same size after the reload (about 50 px at 1440p), not smaller, and the Button size slider shows that size; a bar's own size slider still stops at 48.
- If it fails, paste: `/vg report` and `/vg frame Vanguard_Bar1Button1`.

### 33.671 Groups as and Sort by role apply at once (H45-5-53)

- Do: in a raid group with roles set, out of combat, open `/vg` > Raid frames, change Groups as to Rows, then tick Sort by role (tanks, healers, damage); then make one more change during a fight. [Client: Forever and Retail.]
- Expect: the real raid frames lay out as rows and then sort tanks, healers, then damage at once, with no reload notice and no "(reload)" in the caption; the change made in the fight shows when it ends.
- If it fails, paste: `/vg errors` and a screenshot of the raid frames.

### 33.672 Key setup leaves a rank you placed by hand (H45-6-1)

- Do: on a mage with Frostbolt Rank 1 to 3, right after logging in put Rank 3 on button 2 by hand, then open Action bars > Your keys > Set up keys and go to Ready; press Apply. [Client: Forever.]
- Expect: no "Frostbolt ... in place of ..." line for key 2 unless it puts Rank 3 over a lower rank; after Apply, button 2 still shows Rank 3 in its tooltip.
- If it fails, paste: the Ready list.

### 33.673 Click casting knows your ranks at login (H45-6-R2)

- Do: right after logging in on a character with a spell of several ranks, open Click casting with a rank picked on one binding. [Client: Forever.]
- Expect: no "you no longer have that spell rank" mark on a rank you know.
- If it fails, paste: the `/vg binds` lines.

### 33.674 Apply stops when the key set changed under it (H45-6-101)

- Do: on a character using account keys, open Set up keys to Ready, then open the game's Settings > Keybindings, tick Character Specific Keybindings, close Settings and press Apply. [Client: Forever.]
- Expect: chat says "Your bars or keys changed since this list was made, so nothing was changed...", no key is bound, and Ready shows again without the "Change keys for" row.
- If it fails, paste: the chat lines and whether Character Specific Keybindings is still ticked.

### 33.675 Apply stops when the gamepad came on (H45-6-R4)

- Do: with key setup open on Ready, turn on the game's gamepad interface, then press Apply. [Client: Forever; needs a gamepad or the interface style set.]
- Expect: no key changes; the window goes back to step 1 saying "You play with a gamepad, so Vanguard won't change your keys." with only Close.
- If it fails, paste: the chat lines and what step 1 shows.

### 33.676 Put everything back after Only this character (H45-6-103)

- Do: on a character using account keys, open Set up keys, keep Change keys for: Only this character and press Apply; then press Put everything back on the Your keys card. [Client: Forever.]
- Expect: the keys go back, and chat says "This character still uses its own keys. To share your account's keys again, untick Character Specific Keybindings in the game's key bindings."; the game's box stays ticked.
- If it fails, paste: the chat lines.

### 33.677 Can a character's own keys drift from the list key setup made (H45-6-3, held)

- Do: on character A tick Character Specific Keybindings, bind F to Open All Bags, untick it (accept the popup); on character B (account keys) change any key; back on A, on account keys, open Set up keys, pick Only this character and press Apply. Then tick Character Specific Keybindings and press F. [Client: Forever.]
- Expect: a fact for the hunt, no right answer: chat names what Apply did, and F either still opens the bags or holds what key setup put there.
- If it fails, paste: the chat lines and F's binding.

### 33.678 The settings-loss question comes back after Use on the profile in use (H45-7-51)

- Do: on a character whose account file came back older than its own, answer Not now to the settings-loss question, click Use on the profile already in use on the Profiles page, then log out and in again. [Client: Forever.]
- Expect: the settings-loss question is offered again at the next login, and Restore still brings back the newer settings.
- If it fails, paste: the General page's settings-loss line and `/vg errors`.

### 33.679 The Filtered tab is translated from the start (H45-8-2)

- Do: on a German or French client, switch Chat > Chat filter on and `/reload` before any spam is caught; then open and close the game's chat settings. [Client: Forever and Retail, German or French.]
- Expect: the Filtered tab already reads the translated word with its count (for example "Gefiltert (0)"), and still does after the chat settings close.
- If it fails, paste: the tab's label right after the reload.

### 33.680 Guild News filters stay by the guild window (H45-8-4)

- Do: open the guild window, Guild News, Set filters, then change Interface scale in the game's settings. [Client: Forever and Retail.]
- Expect: the filters flyout stays beside the guild window, past its side tabs, and does not jump to the screen's left edge.
- If it fails, paste: a screenshot of where the filters sit.

### 33.681 Popups keep their panel where the game hides the UI (H45-8-51)

- Do: open the barber shop (or, on Retail, the house editor) and bring up a confirm popup there; then leave and bring up any popup in the normal UI. [Client: Forever and Retail; the house editor is Retail only.]
- Expect: both popups sit on a dark Vanguard panel, not see-through, and no taint message appears.
- If it fails, paste: a screenshot and `/vg errors`.

### 33.682 Vanguard's dialog gives way to the game's own window (H45-9-1)

- Do: talk to an NPC whose first page shows in Vanguard's dialog and whose next page is the game's own window (or hold the hand-off key as the next page opens). [Client: Forever and Retail.]
- Expect: Vanguard's dialog is gone and only the game's window shows.
- If it fails, paste: `/vg report`.

### 33.683 Spend planned after a refusal (H45-9-51)

- Do: on a character with a talent plan, press Spend planned twice fast to get the game to refuse the second, then press it once more. [Client: Forever.]
- Expect: on a refusal chat says once that the game refused, and the next Spend planned buys again; on success there is no refusal line.
- If it fails, paste: `/vg report`.

### 33.684 Record for in a fight (H45-9-103)

- Do: during a fight, pick Record for: Raid on the Situations page. [Client: Forever and Retail.]
- Expect: chat says "Recording can't start in a fight. Try again after it." and nothing records when the fight ends; picking it again after the fight starts recording.
- If it fails, paste: the chat lines.

### 33.685 Junk sells after a Buyback visit (H45-10-51)

- Do: with a grey item in your bags, open a merchant, click the Buyback tab, close the window, put another grey item in your bags, and open a merchant again. [Client: Forever and Retail.]
- Expect: chat says "Selling 1 junk item(s)." and the grey item is gone.
- If it fails, paste: the chat line, or that none came.

### 33.686 Portraits stay off on the Versus deck (H45-13-2)

- Do: under the Hairline HUD look, set Player portrait and Target portrait to 2D portrait, then turn on Unit frames > Versus deck. [Client: Forever and Retail.]
- Expect: neither frame shows a portrait while the deck is on, and both come back when you turn the deck off.
- If it fails, paste: a screenshot.

### 33.687 Health line on small Hairline frames (H45-13-3)

- Do: under the Hairline HUD look, look at your pet and target-of-target frames. [Client: Forever and Retail.]
- Expect: each health line is at least as tall as the thin power line under it, and the name sits on the health line.
- If it fails, paste: a screenshot.

### 33.688 Target health number clear of the tag mark (H45-13-4)

- Do: under the Hairline HUD look, fight a hostile creature you have tagged and look at the target frame. [Client: Forever and Retail.]
- Expect: the health number ends clear of the tag mark at the frame's top corner, under Hairline and under Shield.
- If it fails, paste: a screenshot of the target frame.

### 33.689 Window borders after a UI scale change (H45-14-1)

- Do: open the character window, then move the UI scale slider in the game's System options and close the options. [Client: Forever and Retail.]
- Expect: the window's one-pixel border stays sharp and dark on every side, with the faint sheen line just inside the top edge.
- If it fails, paste: a cropped screenshot of one corner.

### 33.690 Enchant cells after a login (H45-15-2)

- Do: as a rogue or shaman, put a poison or imbue on your main hand, log out fully and log back in. [Client: Forever.]
- Expect: the enchant's cell shows in front of your buffs right after the loading screen, without touching your gear.
- If it fails, paste: a screenshot of the buff block after login.

### 33.691 Enchant cells after a scale change (H45-15-50)

- Do: put a poison, oil or imbue on your weapon, then change the game's UI scale. [Client: Forever and Retail.]
- Expect: the enchant cell's one-pixel edge stays as crisp as the buffs' beside it.
- If it fails, paste: a zoomed screenshot of the enchant cell and the buff beside it.

### 33.692 The game's cast bars while yours is unticked (H45-16-50)

- Do: untick Options > Unit frames > Cast bars > Your cast bar (and your pet's), reload, then as a warlock with the Imp out cast a spell with a cast time and let the Imp cast Firebolt. [Client: Forever and Retail.]
- Expect: the game's own pet cast bar shows the Imp's cast, and the game's own player cast bar shows yours unless Edit Mode locks it to the player frame.
- If it fails, paste: /vg errors and /vg frame PlayerCastingBarFrame.

### 33.693 Plate debuff icons after a target change in a fight (H45-16-R1)

- Do: set Nameplates > Target plate size to 115%, put a debuff of yours on two mobs in a dungeon and switch target between them in the fight; after the fight, target one. [Client: Forever and Retail.]
- Expect: each debuff icon on both plates keeps an even one-pixel dark inset and edge.
- If it fails, paste: a screenshot and /vg errors.

### 33.694 Clicks through a fading bar (H45-18-1)

- Do: turn on bar 4 (On mouseover) with most of its slots empty; right-drag starting over its empty part, then left-click an NPC behind it. Do the same over an empty slot of bar 3 with the Calm HUD on and Action bars set to Hide, out of combat. [Client: Forever and Retail.]
- Expect: the camera turns and the NPC is targeted both times, and hovering still fades the bars in.
- If it fails, paste: what happened and /vg errors.

### 33.695 Each Calm bar shows its own backing (H45-18-2)

- Do: with the Shield HUD look, turn the Calm HUD on with Action bars set to Hide, then out of combat hover bar 3, then bar 1. [Client: Forever and Retail.]
- Expect: each bar shows with its own backing under it, never a backing under invisible buttons.
- If it fails, paste: a screenshot.

### 33.696 Bag bar after an item pickup (H45-18-50)

- Do: with the bag and menu bar on, pick up an item from a bag and put it back. [Client: Forever.]
- Expect: the key ring's slot stays the size of the bag slots and no brass dividers show between the bag slots.
- If it fails, paste: a screenshot of the bar before and after.

### 33.697 Hover keys after the Calm HUD turns on (H45-19-R1)

- Do: with click casting's "Also on player, target and focus" on and the Calm HUD off, reload; add hover key Shift-Q = Renew, turn the Calm HUD on, remove Shift-Q and add F = Flash Heal; with the pointer on your player frame press Shift-Q, then F, then do the same over a raid frame. [Client: Forever and Retail.]
- Expect: Shift-Q does its usual job and casts nothing on you, F casts Flash Heal on the frame's unit, the frame still brightens under the pointer, and no Lua error shows.
- If it fails, paste: /vg binds and /vg errors.

### 33.698 A long buff list in a fight (H45-12-50)

- Do: with 15 or more buffs on you, enter a fight and gain one more buff. [Client: Forever and Retail.]
- Expect: every buff shows in your buff rows, the new one dressed like the others.
- If it fails, paste: a screenshot and /vg errors.

### 33.699 Clearing the settings search (H45-12-51)

- Do: open the options window, type a word in Search settings, then click the search box's clear button. [Client: Forever and Retail.]
- Expect: the list shows every setting again and the clear button hides.
- If it fails, paste: a screenshot and /vg errors.

### 33.700 A matched frame follows the other frame's size after a reload (H45-21-1; WoW Forever and Retail)

- Do: /vg unlock, right-click the XP bar's handle, set Match width to Action bar 1, Save and lock, /reload, then raise Button spacing under Action bars from 2 to 8.
- Expect: the XP bar widens along with bar 1.
- If it fails, paste: /vg frame Vanguard_xpbar and bar 1's width.

### 33.701 A hand-picked profile survives a spec swap and back (H45-22-1; WoW Forever and Retail)

- Do: with spec 1 on Default and spec 2 set to Heal, pick Heal in the Profiles list, change to spec 2 and back to spec 1, then reload.
- Expect: you are still on Heal, not Default.
- If it fails, paste: the profile name shown on the Profiles page.

### 33.702 Copy here writes into the profile the reload loads (H45-22-2; WoW Forever and Retail)

- Do: with spec 2 using Heal and active, pick Raid by hand, then press Copy here on Default and answer Yes.
- Expect: the tooltip and warning name Heal, and the Heal row has no Copy here.
- If it fails, paste: the warning text.

### 33.703 The spec reload offer closes when you swap back (H45-22-3; WoW Forever and Retail)

- Do: on spec 1 with Default running, change to spec 2 so the reload offer appears, then change back to spec 1.
- Expect: the reload offer closes by itself.
- If it fails, paste: whether the dialog is still up.

### 33.704 General rows show their reset arrow (H45-23-1; WoW Forever and Retail)

- Do: set Text size to 110% and Interface sounds off on General.
- Expect: both rows show the reset arrow, the General list entry has its dot, and Reset this page puts both back.
- If it fails, paste: a screenshot of the General page.

### 33.705 The footer reload notice stops before the version line (H45-23-2; WoW Forever)

- Do: in German or French at Text size 130%, switch Unit frames off.
- Expect: the footer notice stops before the version line: drawn smaller, and where it is still too long (French) it ends in "…"; Reload now is whole.
- If it fails, paste: a screenshot of the footer.

### 33.706 A greyed module row jumps to its parent under Show: On (H45-23-3; WoW Forever and Retail)

- Do: switch Unit frames off, set Modules to Show: On, and click the greyed Target and focus auras row.
- Expect: the list returns to All and Unit frames' row is marked.
- If it fails, paste: what the page showed.

### 33.707 A HUD layout picked in a fight shows at once (H45-23-4; WoW Forever and Retail)

- Do: in a fight, click "Where the frames stand" twice, then leave the fight.
- Expect: the row shows the second pick at once and that layout lands after the fight.
- If it fails, paste: the layout name shown.

### 33.708 A new chat tab shows in the Chat page's Tab choice (H45-23-51; WoW Forever and Retail)

- Do: with the Chat page open, right-click a chat tab and choose Create New Window.
- Expect: the Tab choice lists the new tab without reopening.
- If it fails, paste: the Tab choice list.

### 33.709 The Profiles page follows a profile made or reset (H45-23-80; WoW Forever and Retail)

- Do: with Profiles open, run /vg profile new Test, then Reset profile.
- Expect: Test shows at once, then a "Default backup" row.
- If it fails, paste: the profile list.

### 33.710 Setup offers no tile reload after /vg graphics apply (H45-24-1; WoW Forever and Retail)

- Do: on a 1440p screen run /vg graphics apply, then open setup and click Next to the end with Keep everywhere.
- Expect: Done closes setup with no reload offer.
- If it fails, paste: the last chat line.

### 33.711 A profile of its own with Keep everywhere offers no reload (H45-24-2; WoW Forever and Retail)

- Do: on a new character pick "A profile of its own", Keep at every step, answer No to the export question.
- Expect: no reload offer.
- If it fails, paste: what Done showed.

### 33.712 Clicking the accent or style already chosen changes nothing (H45-24-3; WoW Forever and Retail)

- Do: on a rerun of setup, on the Look step click the already marked accent swatch and the marked style tile, then Next to All set.
- Expect: "This run changed nothing" and no Undo setup.
- If it fails, paste: the All set text.

### 33.713 Required money keeps Vanguard's font (H45-25-1; WoW Forever and Retail)

- Do: switch Vanguard's quest dialog off on the Modules page and reload; turn in a quest that asks for money from a giver with a greeting page; also open a guild bank tab you can buy (and a bank tab cost).
- Expect: the money figures and tab cost are in Vanguard's font like the rest of the page, red while you can't pay.
- If it fails, paste: /vg frame over the gold figure.

### 33.714 Guild Info's first heading stays a section head (H45-26-1; WoW Forever)

- Do: on a character in a guild with no challenges, open the guild window's Guild Info page.
- Expect: the first header reads MESSAGE OF THE DAY in small capitals like the other headers, also after the page refreshes.
- If it fails, paste: pass or fail.

### 33.715 Trainer category headings keep their look after a hover (H45-26-50; WoW Forever)

- Do: open a class trainer, hover a category header, then move off it.
- Expect: its label keeps the small-capitals section look while hovered and after.
- If it fails, paste: pass or fail.

### 33.716 A pet trainer's training point price uses Vanguard's font (H45-26-R1; WoW Forever)

- Do: as a hunter with a pet out, open a pet trainer.
- Expect: each skill's training-point price is in Vanguard's font like the skill's name, red when you have too few.
- If it fails, paste: pass or fail.

### 33.717 Folded zones stay folded with the quest log off (H45-27-1; WoW Forever and Retail)

- Do: Quests page, Vanguard's quest tracker off, reload; fold a zone in the game's quest log, untick Vanguard's quest log, then zone in (hearth or portal).
- Expect: the zone stays folded.
- If it fails, paste: /vg errors.

### 33.718 An area quest the game accepts opens no dialog (H45-27-50; Retail, and WoW Forever where one exists)

- Do: with Quest automation's accept switch off, walk into an area that gives an auto-accepted quest.
- Expect: no Vanguard quest dialog opens and the quest is in your log.
- If it fails, paste: whether a dialog opened, and /vg errors.

### 33.719 The game's quest window closes after a hand-back toggle (H45-27-R1; WoW Forever and Retail)

- Do: talk to a quest giver so Vanguard's dialog shows an offer, open the Quests page, tick then untick "Use the game's quest windows for now", then accept the quest in the game's window.
- Expect: the game's window closes with the talk and Vanguard's dialog does not open beside it; the next talk opens Vanguard's dialog.
- If it fails, paste: /vg errors.

### 33.720 Quest panel zone headers show their fold chevron (H45-28-1; WoW Forever and Retail)

- Do: open the world map's quest panel, fold and unfold a zone, then close and reopen the panel.
- Expect: every zone header shows its fold chevron.
- If it fails, paste: a screenshot.

### 33.721 The minimap drawer closes with its last button (H45-28-2; WoW Forever and Retail)

- Do: open the minimap addon drawer, then turn off the only addon minimap button from that addon's own setting.
- Expect: the drawer closes along with its toggle.
- If it fails, paste: a screenshot.

### 33.722 A dragged floating chat window keeps its spot (H45-29-1; WoW Forever and Retail)

- Do: with Movers for floating windows on, drag a floating chat window by its tab, size another by its corner, then open and close Edit Mode (or /reload).
- Expect: both stay where you left them.
- If it fails, paste: the window's spot before and after.

### 33.723 A Find tile switched on late shows on the tab you see (H45-29-3; WoW Forever and Retail)

- Do: show a docked tab other than General, then switch the Find button on under Chat.
- Expect: Find appears at once on the shown tab's bar.
- If it fails, paste: what you see.

### 33.724 A closed floating chat window gives up its handle (H45-29-R1; WoW Forever and Retail)

- Do: close a floating chat window from its tab menu, then open /vg unlock.
- Expect: no handle for the closed window.
- If it fails, paste: the handle list.

### 33.725 The roll tracker shows loot already being rolled for (H45-30-50; WoW Forever)

- Do: with a drop already being rolled for in a group, /reload (or switch Rolls off and on).
- Expect: the Roll tracker lists that item and its rolls without waiting for a new roll.
- If it fails, paste: the Roll tracker rows.

### 33.726 A shared cheapest price on the Sell card (H45-31-101; WoW Forever and Retail)

- Do: list 5 of a commodity at the cheapest price with Match, wait until someone else lists at that same price (or list it from a second character), then drop more of it on the Sell card. [Client: Forever and Retail.]
- Expect: Cheapest shows that shared price, not the next one up.
- If it fails, paste: the Sell card's four lines.

### 33.727 An auction sale counted on the second day (H45-31-201; WoW Forever and Retail)

- Do: sell the same item at the same price on two days; read the first sale's mail on day one, and on day two let the second one sell while you play. [Client: Forever and Retail.]
- Expect: the info strip's AH figure counts the second sale.
- Also try the reload order: read the first sale's mail, /reload, then let the second one sell (open the auction house while its sold row is listed). Expect: Your history counts two sales, not one and not three.
- If it fails, paste: the info strip's AH text and Your history's sold count.

### 33.728 Warband bank reagents in the craft queue (H45-33-4; Retail)

- Do: put a reagent the craft queue needs in the warband bank only, then open the craft queue (`/vg craft`). [Client: Retail.]
- Expect: that reagent is not listed under Short of.
- If it fails, paste: the Short of (or You have every reagent) line.

### 33.729 A ranked reagent held at rank 2 (H45-31-R1; Retail)

- Do: queue a recipe that takes a ranked reagent while you hold only rank 2 of it, then open the craft queue (`/vg craft`). [Client: Retail.]
- Expect: the reagent is not listed as short.
- If it fails, paste: the Short of line.

### 33.730 A shield's upgrade line beside a ranged weapon (H45-33-102; Retail)

- Do: wear a gun or crossbow alone in the main hand and hover a shield in your bags; then wear a wand alone and hover the shield again. [Client: Retail.]
- Expect: with the gun there is no "Upgrade: fills an empty slot" line on the shield; with the wand the line says it fills an empty slot.
- If it fails, paste: the tooltip line each time, or "none".

### 33.731 Last run after a long stay and a reload (H45-34-101; WoW Forever and Retail)

- Do: with the Dungeon card on, enter a dungeon you ran on an earlier day, stay inside over an hour, `/reload`, then open the card (`/vg prep`). [Client: Forever and Retail.]
- Expect: the card says "Last run: N days ago", not "today".
- If it fails, paste: the Last run line.

### 33.732 A Trading Post popup keeps its panel (H45-40-1; Retail)

- Do: open the Trading Post and click a button that raises a confirm popup, such as a purchase or a refund. [Client: Retail.]
- Expect: the popup shows with its Vanguard panel behind it, not bare text and buttons over the scene.
- If it fails, paste: /vg frame StaticPopup1 and a screenshot.

### 33.733 A mid-screen raid roster keeps its line count (H45-40-101; WoW Forever and Retail)

- Do: in a 40-player raid, unlock, drag the officer roster to the middle of the screen and lock it; then let the roster change twice (a member leaves, a subgroup swap). [Client: Forever and Retail.]
- Expect: the roster shows the same number of lines each time, the last one reading "+N more".
- If it fails, paste: the line count and the "+N more" line after each change.

### 33.734 A cut footer reload notice keeps clear of the version line (H45-40-301; WoW Forever and Retail)

- Do: with the client in German and Text size at 130%, switch Unit frames off, then open the options window on General. [Client: Forever and Retail.]
- Expect: the footer's reload notice is drawn smaller and, if still cut, ends in "…", with a clear gap between the version line's "/vg" and its first letter.
- If it fails, paste: a screenshot of the footer.

### 33.735 A popup keeps its panel in report screenshot mode (H45-40-401; WoW Forever and Retail)

- Do: with Vanguard's game windows on, make a popup show (drop an item on the ground for the destroy question), then right-click a player name, pick Report and press the screenshot button. [Client: Forever and Retail.]
- Expect: the popup, if still shown over the screenshot view, keeps its flat Vanguard panel behind its text and buttons.
- If it fails, paste: a screenshot and /vg errors.

### 33.736 A HUD look picked in a fight waits for the fight to end (H45-40-501; WoW Forever and Retail)

- Do: with a portrait on and the Hairline HUD look, start a fight and switch General > HUD > HUD look to Shield. [Client: Forever and Retail.]
- Expect: the row shows Shield at once, the frames keep Hairline until the fight ends, then the plate and the bars change together.
- If it fails, paste: /vg errors.

### 33.737 The focus cast bar clears the raid grid under Tabs (H46-3-1, H46-A-G2; WoW Forever and Retail)

- Do: default profile, HUD look Tabs, join a party (then a raid of ten), focus a caster and let it cast; then switch General > HUD layout > Where the frames stand to The keep and back. [Client: Forever and Retail.]
- Expect: the focus's cast bar stands clear under the raid grid's bottom tile, and the grid and the Party pets and targets column move at once when the layout changes; in a raid of 25 or 40 it still reaches the grid's foot (known: Cliff's option B).
- If it fails, paste: /vg frame on Vanguard_CastBar_focus and Vanguard_RaidHolder.

### 33.738 Party pets and targets stay put over the raid frames under Tabs (H46-3-2; WoW Forever and Retail)

- Do: default profile (raid frames show your party), Unit frames > Party pets and targets on, HUD look Tabs, join a 5-player party. [Client: Forever and Retail.]
- Expect: the pets and targets column stands just over the top party tile, as under Plain, not about 84 units higher.
- If it fails, paste: /vg frame on Vanguard_PartyExtras and Vanguard_RaidHolder.

### 33.739 Cast bars over untabbed frames under Tabs (H46-13-3; WoW Forever and Retail)

- Do: HUD look Tabs, Unit frames > Versus deck on, target a caster; then deck off, HUD layout The keep, focus a caster. [Client: Forever and Retail.]
- Expect: with the deck on, the target's cast bar sits as close over the target frame as under Plain; under The keep the focus's cast bar sits as close over the focus frame as under Plain.
- If it fails, paste: /vg frame on Vanguard_CastBar_target and Vanguard_CastBar_focus.

### 33.740 Reset theme in a fight waits for the fight to end (H46-4-1; WoW Forever and Retail)

- Do: set HUD look to Hairline out of combat, start a fight (a training dummy), open General and press Reset theme (answer Yes), and watch your frame until the fight ends. [Client: Forever and Retail.]
- Expect: the frames stay Hairline until the fight ends, then turn Shield in one step (bars and plates together).
- If it fails, paste: what the player frame looked like during the fight, and /vg errors.

### 33.741 The footer errors line keeps to its count when the room is short (H46-4-5, H46-A-G1, H46-A-C1; WoW Forever)

- Do: on a German client at Text size 130%, after any error (/vg errors lists one), switch Unit frames, Minimap and Chat off on Modules, then change General > Frame to size once. [Client: Forever.]
- Expect: the footer still shows the red errors line as its bare count (the number of errors, or of paused parts when one is paused), hovering shows the full sentence, clicking it lists the errors, and the reload notice is shortened instead.
- If it fails, paste: a screenshot of the footer.

### 33.742 Leaving unlock without saving keeps the new profile's frames (H46-4-51; WoW Forever)

- Do: turn every module that needs a reload off in two profiles (so a pick applies at once), give profile B a moved frame, /vg unlock on profile A, /vg profile B, then Exit without saving on the unlock bar, and /reload. [Client: Forever.]
- Expect: profile B's moved frame is still where B had it.
- If it fails, paste: /vg frame on that frame before and after.

### 33.743 /vg profile names the profile the reload loads (H46-4-100, H46-4-R2; WoW Forever)

- Do: on a character whose current spec has its own profile (say Heal, mapped with /vg spec Heal and in use), type /vg profile Mine, then /vg profile with no name. [Client: Forever.]
- Expect: chat says the spec's profile takes over at the reload and never that this character will use Mine after it; the listing reads 'Profile: Heal   (all: ...)' with nothing after a reload; no reload is offered.
- If it fails, paste: the chat lines.

### 33.744 /vg report carries the paused parts and blocked calls (H46-4-101; WoW Forever and Retail)

- Do: after /vg errors shows a paused part or a blocked call (or any error), type /vg report and read the copy box. [Client: Forever and Retail.]
- Expect: the 'Paused after ...' and 'Calls the game blocked from Vanguard:' lines, when /vg errors has them, sit after the Errors line and before the first error.
- If it fails, paste: those lines.

### 33.745 An imported UI scale survives the spec's own profile (H46-4-R3; WoW Forever)

- Do: on a spec whose own profile is in use with Pixel-perfect on, /vg import a whole-profile string with a UI scale, answer Use it, then /reload. [Client: Forever.]
- Expect: the UI scale you accepted is still the game's scale after the reload, chat says 'Created profile Imported.' and no reload is offered.
- If it fails, paste: the /vg status line before and after the reload.

### 33.746 Raid status switched on during a ready check (H46-5-1, H46-A-C2; WoW Forever and Retail)

- Do: in a raid or party, switch Raid status off under Modules, have the leader start a ready check, then switch Raid status on before answering; after that check ends, switch Raid status off and on again within a few seconds. [Client: Forever and Retail.]
- Expect: during the check every tile shows its tick or waiting mark at once and tiles that never answered turn to the cross when it ends; switched on after the check ended, no tile shows a ready mark.
- If it fails, paste: /run print(GetReadyCheckStatus("player"), GetReadyCheckTimeLeft()) during the check, and /vg errors.

### 33.747 Two unticked keys on Ready (H46-6-1; WoW Forever)

- Do: on a level 12 or higher warrior put Shield Bash on bar 2 button 2 and bind T to Toggle Character Pane; open Set up keys, Show me, Next; tick Place new spells as I learn them; untick the F line, then the T line; Apply; then train any spell. [Client: Forever.]
- Expect: once F is unticked the T line reads "T: Hamstring, and Shield Bash moves to bar 3" and keeps that line with an empty box when unticked; after the training T still opens the character pane, bar 2 button 2 still holds Shield Bash, and chat has no "Hamstring is now on T".
- If it fails, paste: the Ready list's F and T lines and the chat lines.

### 33.748 A window docked again forgets its old spot (H46-7-50; WoW Forever and Retail)

- Do: Movers for floating windows on (reload); drag Loot out of the dock and /reload; in /vg unlock leave its handle somewhere; drag Loot back into the dock, then drag it out again to a different spot; /reload. [Client: Forever and Retail.]
- Expect: Loot is where you last dropped it.
- If it fails, paste: where it sits after the reload, and /vg errors.

### 33.749 A gossip level picker closes with the talk (H46-8-1; Retail)

- Do: talk to a Skoldus Hall gossip NPC so the game's level picker opens, tick then untick the hand-back for the session (or switch Quests off and on), then walk away from the NPC. [Client: Retail.]
- Expect: the game's picker closes with the talk.
- If it fails, paste: pass or fail, and /vg errors.

### 33.750 Quest automation leaves adventure map offers alone (H46-8-R1; Retail)

- Do: with Quests automation 'accept quests' on, click a quest pin on an adventure map (a scouting or zone-choice map) to read its offer. [Client: Retail.]
- Expect: the quest is not accepted until you press the map's own Accept; no 'Accepted:' chat line.
- If it fails, paste: pass or fail, and /vg errors.

### 33.751 Up now's shared cheapest price undercuts it (H46-9-1; WoW Forever and Retail)

- Do: at the auction house, put a commodity you have listed on the Sell card where another seller shares your cheapest price, then click that row in Up now. [Client: Forever and Retail.]
- Expect: Your price is 1 under that row (as the suggestion), not the row's price.
- If it fails, paste: the Up now row and the Price line.

### 33.752 A reagent held at another rank counts as held (H46-9-2; Retail)

- Do: open a recipe that has quality ranks while holding the slot's reagents as another rank, type 1 beside Add reagents and click it. [Client: Retail.]
- Expect: chat says You have every reagent. and Keep stocked (/vg stock) gains nothing for that reagent.
- If it fails, paste: the chat line and /vg stock.

### 33.753 Banked reagents are not bought again (H46-9-50; WoW Forever and Retail)

- Do: queue a craft whose reagents sit only in your bank (warband bank on Retail), run /vg craft stock, then visit a merchant that sells one of them. [Client: Forever and Retail.]
- Expect: Keep stocked gains nothing for it and the merchant buys none.
- If it fails, paste: /vg craft, /vg stock and the chat.

### 33.754 Graphics apply names the value the client kept (H46-10-2; WoW Forever and Retail)

- Do: /vg graphics apply, then /dump GetCVar('graphicsQuality'). [Client: Forever and Retail.]
- Expect: the 'Set Graphics Quality N' line names the value the dump shows, or says the client refused it.
- If it fails, paste: both lines.

### 33.755 Chat history keeps no hidden-message placeholder (H46-10-4; WoW Forever and Retail)

- Do: chat history on, wait for a stranger's channel line the game hides ('click to show'), then /reload. [Client: Forever and Retail.]
- Expect: the restored block does not hold that placeholder line (an older save's one is plain text with no click-to-show link).
- If it fails, paste: the restored lines around it.

### 33.756 A pet line's detail closes on a second click (H46-10-5; WoW Forever and Retail)

- Do: Vanguard meter on, out of combat after a fight with a pet or guardian line, click that line, wait a second, click it again. [Client: Forever and Retail.]
- Expect: the second click closes the panel.
- If it fails, paste: whether it closed.

### 33.757 Your line's detail closes on a second click in a fight (H46-10-6; WoW Forever and Retail)

- Do: Vanguard meter on, in a fight click your own line, wait a second, click it again; then do the same on a Deaths line. [Client: Forever and Retail.]
- Expect: the panel closes; on Deaths one recap line prints, not two.
- If it fails, paste: whether it closed or reopened.

### 33.758 /vg enable says when a module waits for its parent (H46-10-10; WoW Forever and Retail)

- Do: turn Unit frames off and reload, then /vg enable ComboPoints. [Client: Forever and Retail.]
- Expect: the line says it starts once UnitFrames is on, not that it is enabled.
- If it fails, paste: the line.

### 33.759 The fight recap leaves out Deaths 0 (H46-10-51; WoW Forever and Retail)

- Do: Combat tools, tick Recap in chat after each fight; kill one mob without dying, then type /vg recap. [Client: Forever and Retail.]
- Expect: the Fight recap line has no 'Deaths 0' part.
- If it fails, paste: the Fight recap line.

### 33.760 A shared font turns up after login (H46-11-50; WoW Forever and Retail)

- Do: Set General, Font to a font from a load-on-demand addon (or one that registers its fonts at its own login), /reload, then load that addon. [Client: Forever and Retail.]
- Expect: Vanguard's text (the options window, unit frame names) switches to that font without picking it again.
- If it fails, paste: the /vg status text line.

### 33.761 The client's deprecation fallbacks (H46-12-6; WoW Forever)

- Do: On a fresh WoW Forever install, type /run print(GetCVar("loadDeprecationFallbacks"), type(IsPlayerSpell)) in chat. [Client: Forever.]
- Expect: 1 function (the test harness assumes the fallbacks are on by default).
- If it fails, paste: the printed line.

### 33.762 The keep lets go of a dragged frame edge by edge (H46-13-1; WoW Forever and Retail)

- Do: HUD layout The keep on a screen it holds on (1440p, or 1080p pixel-perfect with button size 38), /vg unlock, drag action bar 1 to the top of the screen, lock; then drag your cast bar up the middle; then drag the focus frame to the top. [Client: Forever and Retail.]
- Expect: no plate stretches after any of them: with bar 1 moved the wall's top stays on your frame and the gatehouse hides, with the cast bar moved the gatehouse hides, with the focus moved the wall and gatehouse hide; Reset on each brings them back.
- If it fails, paste: /vg frame Vanguard_Keep before and after.

### 33.763 The keep's frames stand inside the wall (H46-13-R1; WoW Forever and Retail)

- Do: 1080p in pixel-perfect mode, button size 38, HUD layout The keep. [Client: Forever and Retail.]
- Expect: your frame and your target's stand inside the wall with the bars, as on a screen at the game's UI scale.
- If it fails, paste: /vg frame on Vanguard_Keep and Vanguard_player.

### 33.764 The keep holds only where it fits (H46-13-R2; WoW Forever and Retail)

- Do: 1080p at the game's own UI scale (no pixel-perfect), HUD layout The keep; then switch pixel-perfect on. [Client: Forever and Retail.]
- Expect: at the game's UI scale the frames keep their Centered spots and no wall shows; in pixel-perfect mode at button size 38 the wall shows and the target of target and the target's cast bar are clear of the bag and menu bar.
- If it fails, paste: /vg frame on Vanguard_targettarget and the menu bar.

### 33.765 The keep's wall holds everything on it (H46-13-100; WoW Forever and Retail)

- Do: The keep on a 1080p screen in pixel-perfect mode; target something that has a target and is casting. [Client: Forever and Retail.]
- Expect: the wall's plate runs under action bar 3, the target of target and the target's cast bar, and past the cast bar's right end and the focus's left.
- If it fails, paste: /vg frame on Vanguard_Keep, Vanguard_targettarget and Vanguard_CastBar_target.

### 33.766 The keep's frames move out with bigger buttons (H46-13-101; WoW Forever and Retail)

- Do: Setup, Screen step Pixel-perfect on a 1440p screen, Layout step The keep; then General, action button size 50, then 43. [Client: Forever and Retail.]
- Expect: your frame, the pet, your target, the target of target and the target's cast bar stay clear of the action bars at both sizes, and move out or in when the size changes.
- If it fails, paste: /vg frame on Vanguard_player, Vanguard_CastBar_target and Vanguard_Bar1.

### 33.767 The gatehouse stops under the swing timer (H46-13-102; WoW Forever)

- Do: A warrior or rogue, The keep on a screen it holds on, auto-attack a training dummy; then /vg unlock, drag the swing timer up the screen, lock. [Client: Forever.]
- Expect: while the swing bars sit over the gatehouse, its top stops just under them and no crest shows; with the swing timer dragged away the gatehouse is full height with its crest.
- If it fails, paste: /vg frame on Vanguard_Keep and Vanguard_SwingTimer.

### 33.768 A small banner's debuffs wrap in fives (H46-13-103; WoW Forever and Retail)

- Do: HUD layout Standards, /reload, focus a target next to a training dummy and put six or more of your debuffs on it. [Client: Forever and Retail.]
- Expect: the focus's debuffs run in lines of five under its banner, clear of your action buttons, the swing timer and the chat.
- If it fails, paste: a screenshot.

### 33.769 Standards needs a screen about 1180 wide (H46-13-104; WoW Forever and Retail)

- Do: A 4:3 screen (or a 1024 x 768 window) at the game's UI scale, HUD layout Standards, a hunter with a pet; then widen the window. [Client: Forever and Retail.]
- Expect: the frames keep their Centered spots and sizes (no banners) until the window is past about 1180 UI units wide; then the banners stand.
- If it fails, paste: /vg frame on Vanguard_focus and Vanguard_PetBar.

### 33.770 Tall party frames grow up from the foot (H46-13-2; WoW Forever and Retail)

- Do: Raid frames off (or Show party in raid frames off), in a five-player party set Unit frames, Frame sizes, Party height to 60, and focus a caster. [Client: Forever and Retail.]
- Expect: the party column grows upward; its lowest frame stays clear of the focus frame, its cast bar and the pet frame.
- If it fails, paste: /vg frame on Vanguard_party4 and Vanguard_focus.

### 33.771 The Cooldown Manager row hides the crest (H46-13-50; Retail)

- Do: Shield look, keystone shown, a UI scale that makes the canvas 768 tall; track 8 or more essential cooldowns; /vg unlock, drag the Cooldowns handle into the gap between your frame and your target's, lock. [Client: Retail.]
- Expect: the crest and rail are gone while the row is there.
- If it fails, paste: a screenshot.

### 33.772 The status chip clears a small frame near the edge (H46-13-51; WoW Forever)

- Do: Unit frames, Status chip on, Instance prep buff checks on; /vg unlock, set your frame's handle scale to 60% and drag it near the left edge, about a chip's width from it; lock. [Client: Forever.]
- Expect: the chip sits above the frame's left end, not over it.
- If it fails, paste: a screenshot.

### 33.773 A class accent follows each character on a shared profile (H46-14-50; WoW Forever and Retail)

- Do: On a mage, /vg accent class in a new profile Shared; log a warrior in, pick Shared, log out; log the mage in on Default, then pick Shared in General, Profiles. [Client: Forever and Retail.]
- Expect: the accent (window borders, the selected page row) turns the mage's light blue at once, not the warrior's brown.
- If it fails, paste: /vg status's accent line.

### 33.774 Private aura spots while an enchant runs out (H46-15-50; Retail)

- Do: With 12 or more buffs and a poison, oil or imbue on, start a fight and let the enchant run out (or remove it) during the fight. [Client: Retail.]
- Expect: the six private aura spots left of your buffs stay clear of the leftmost buff for the whole fight; the buffs slide over by one cell when it ends.
- If it fails, paste: a screenshot of the block during the fight.

### 33.775 The target's private aura spot over a taller target of target (H46-15-2; Retail)

- Do: Set Unit frames, Frame sizes, Target of target height to 40, target a player who has a private aura in a boss fight; then pick HUD layout Standards and look again. [Client: Retail.]
- Expect: the spot right of the target frame stands just above the target of target (above its banner under Standards), never over its name or bar.
- If it fails, paste: /vg frame on the spot and a screenshot.

### 33.776 Raid indicators clear of the name and the status (H46-15-3; WoW Forever and Retail)

- Do: On default raid tiles (100 x 48) look at a player with a long name under a crowd-control effect; then set Raid frames Height to 44 and look at a hurt player under a crowd-control effect. [Client: Forever and Retail.]
- Expect: at 48 the crowd-control icon sits below the name, clear of its last letters; at 44 it is left out (only the top indicator shows) and the missing-health number reads in full.
- If it fails, paste: a screenshot of one tile.

### 33.777 The power tick spark on a Standards banner (H46-16-50; WoW Forever)

- Do: As a mage, HUD layout Standards, cast Frostbolt out of combat and watch the thin power line down the outer side of your banner. [Client: Forever.]
- Expect: a short spark rises from the foot of the line to its top over five seconds, then goes.
- If it fails, paste: a screenshot at about 2 s.

### 33.778 No interrupt mark beside a friend's cast (H46-16-51; WoW Forever and Retail)

- Do: In a group, with Interrupt mark on cast bars on and an interrupt learned, target a friendly healer while they cast a heal, then a hostile caster. [Client: Forever and Retail.]
- Expect: no diamond beside the friend's cast bar; the diamond beside the hostile caster's.
- If it fails, paste: a screenshot of each.

### 33.779 Raid tiles after a change of direction (H46-17-1; WoW Forever and Retail)

- Do: In a party with Groups as Columns, switch Groups as to Rows on the Raid frames page, then tick Sort by role; in a raid with Stack big raids on, watch the grid as the 11th player joins and as it drops back to 10 (out of combat). [Client: Forever and Retail.]
- Expect: each time the tiles sit in clean columns or rows, none on top of another or stretched, with no reload.
- If it fails, paste: /vg frame Vanguard_RaidUnitButton2 after each change, and a screenshot.

### 33.780 Each missing ticked buff gets its mark (H46-17-51; WoW Forever)

- Do: As a mage in a group, tick Arcane Intellect and Dampen Magic under Buffs to watch on the Healing page, and give a party member Arcane Intellect only. [Client: Forever.]
- Expect: that member's tile shows the Dampen Magic mark; once they have both, the mark goes.
- Do (also): as a priest tick only Power Word: Fortitude and have a party member buffed with Prayer of Fortitude only; as a mage tick Amplify Magic and Dampen Magic and cast one of them on a party member (H46-B-G3-1 and G3-5). [Client: Forever.]
- Expect (also): the Prayer of Fortitude member shows no mark; the member with one Magic spell shows no mark for the other, and one with neither shows the Amplify Magic mark.
- If it fails, paste: a screenshot of the tile and the ticked rows.

### 33.781 An action button's lit look after a click (H46-18-1; WoW Forever and Retail)

- Do: Out of combat, with Cast action keybinds on key down on (the default), put a cast-time spell on bar 1, target a dummy, hold its key about half a second and let go while it casts; then press the mouse on another bar 1 button with no target, slide off it and let go. [Client: Forever and Retail.]
- Expect: the first button keeps its lit look until the cast ends; the second is not left lit.
- If it fails, paste: /vg frame over the button that is wrong.

### 33.782 Forget every class's trainers (H46-18-52; WoW Forever)

- Do: With Remember what trainers teach on and a trainer visited, open /vg, Town and gear, Spell ranks, click Forget every class's trainers..., answer No; click it again and answer Forget; then type /vg trainers. [Client: Forever.]
- Expect: the question names every class on this account; No changes nothing; Forget prints its line and /vg trainers then says 0 trainer service(s) remembered.
- If it fails, paste: the chat lines.

### 33.783 The click casting page after a talent switch (H46-19-50; WoW Forever)

- Do: With dual talents, put a starter layout on Primary and leave Secondary without one; /reload; open the options window (/vg) on General, switch to Secondary talents with the window open, then click Click casting. [Client: Forever.]
- Expect: the grid, Starter layout... and Clear all show, and no "These bindings came from" row.
- If it fails, paste: /vg errors.

### 33.784 A click-casting cell's tooltip after a new rank (H46-19-54; WoW Forever)

- Do: Bind Flash Heal's top row (not a rank) to a click, train its next rank, hover that cell on the Click casting page. [Client: Forever.]
- Expect: the tooltip shows the new rank.
- If it fails, paste: the tooltip's rank line.

### 33.785 The Try it tile on a click the game's window binds (H46-19-53; WoW Forever and Retail)

- Do: In the game's Click Casting window bind a spell to Button 4 and leave Button 4 empty on Vanguard's Click casting page; hover the Try it tile and press Button 4. [Client: Forever and Retail.]
- Expect: "Button 4 -> nothing bound" followed by the reason that the game's own Click Casting window binds that click.
- If it fails, paste: the tile's line.

### 33.786 No later spell on a key you already filled (H46-20-50; WoW Forever)

- Do: A level 6 warrior who knows Thunder Clap but not Overpower: open key setup, Show me, tick Show what comes later, hover key 4. [Client: Forever.]
- Expect: key 4 is not greyed with Thunder Clap's icon and its tooltip has no "Later: Thunder Clap" line.
- If it fails, paste: the tooltip text.

### 33.787 The keep gives way when the bag and menu bar reaches it (H46-B-G3-2; WoW Forever and Retail)

- Do: On a 1080p screen at the game's own UI scale (no pixel-perfect), HUD layout The keep, /reload; then /vg unlock, drag the bag and menu bar up out of the corner, lock; then reset the bar. [Client: Forever and Retail.]
- Expect: after the reload your frame and your target's stand at their Centered spots and sizes with no wall; with the bar moved the keep comes up; with it reset the frames go back to Centered.
- If it fails, paste: /vg frame Vanguard_player and /vg frame Vanguard_Keep after each step.

### 33.788 The keep steps in when bar 1 is dragged away (H46-B-G3-7; WoW Forever and Retail)

- Do: The keep on a 1440p screen with bar 1's own button size at 50; /vg unlock, drag bar 1 to the top of the screen, lock; then reset bar 1. [Client: Forever and Retail.]
- Expect: with bar 1 away your frame and your target's step back in to their drawn spots; with it reset they stand out again, clear of the bars.
- If it fails, paste: /vg frame Vanguard_player before and after.

### 33.789 Escape on an open dropdown closes only the menu (H46-21-50; WoW Forever and Retail)

- Do: Open a dropdown in the options window while a dialog is up (or a bag's Filter list, or the auction house Shopping row menu) and press Escape. [Client: Forever and Retail.]
- Expect: Only the menu closes; the dialog, bag or window under it stays open.
- If it fails, paste: what closed.

### 33.790 The Modules page note stays above the tabs with other addons (H46-23-3; WoW Forever and Retail)

- Do: With an addon that shows on the Other addons card loaded, open /vg, then Modules, and click the Combat tools tab. [Client: Forever and Retail.]
- Expect: The page's note and its Show choice sit above the tabs on every tab, and Other addons is the first tab.
- If it fails, paste: a screenshot of the page.

### 33.791 Escape closes the options window like its close button (H46-23-4; WoW Forever and Retail)

- Do: With Interface sounds on, open the options window (`/vg`), then press Escape. [Client: Forever and Retail.]
- Expect: The same close sound and short fade as the close button.
- If it fails, paste: whether you heard the sound and saw the fade.

### 33.792 Tab reaches the accent swatches and style tiles in setup (H46-24-3; WoW Forever and Retail)

- Do: Open /vg setup, press Next to the Look step, press Tab several times, then Enter. [Client: Forever and Retail.]
- Expect: The focus ring visits each accent swatch and then each raid style tile, and Enter picks the ringed one.
- If it fails, paste: the step's caption and which swatch or tile was picked.

### 33.793 The Grid spacing slider and the Skin for switches (H46-24-53; WoW Forever and Retail)

- Do: Open /vg, General, Layout, open More settings, tick Show a grid while moving and press Move frames (the window closes); open the options window again (type /vg), then General, Layout, More settings while the frames are unlocked, then drag the Grid spacing slider; then, with an addon that registered a skin, flip its Skin for switch on the Modules page. [Client: Forever and Retail.]
- Expect: The grid redraws at the new spacing at once while unlocked; the skin switch shows the reload notice, and after the reload /vg skins lists that skin as off.
- If it fails, paste: /vg skins.

### 33.794 The auction house Buyout Price label keeps its colours (H46-25-100; WoW Forever and Retail)

- Do: At the auction house, Sell tab, put an equippable item in the slot, then type a buyout lower than the bid; then change the accent in /vg. [Client: Forever and Retail.]
- Expect: The Buyout Price label is light like the other labels after the item goes in, and red while the buyout is too low, also after the accent change.
- If it fails, paste: a screenshot of the sell form.

### 33.795 One arrow on the auction house Duration dropdown (H46-25-1; WoW Forever and Retail)

- Do: Open the auction house, go to the Sell tab and put an item in. [Client: Forever and Retail.]
- Expect: The Duration dropdown shows one small arrow at its right edge, not two.
- If it fails, paste: a screenshot of the Duration dropdown.

### 33.796 The auction house sort arrow follows the sort (H46-25-R1; WoW Forever and Retail)

- Do: Open the auction house, Buy tab, search, then click the Price heading twice. [Client: Forever and Retail.]
- Expect: Only the sorted column's heading shows an arrow, and it flips when you click the heading again; the other headings show none.
- If it fails, paste: a screenshot of the heading row.

### 33.797 A greyed reputation check label stays grey (H46-25-50 and H46-C-G2; WoW Forever and Retail)

- Do: Open the reputation pane's detail box for a faction you can't make inactive, then change the accent in /vg, then pick another faction and back. [Client: Forever and Retail.]
- Expect: The Make inactive label stays the game's grey throughout.
- If it fails, paste: a screenshot of the box.

### 33.798 An unavailable Guild Finder row reads greyed (H46-26-1; WoW Forever and Retail)

- Do: On a character whose club finder is unavailable (a trial or silenced account), open the guild window (J). [Client: Forever and Retail.]
- Expect: The Guild Finder or Find a Community row's label is grey like a disabled control, and its tooltip names the reason.
- If it fails, paste: a screenshot of the list.

### 33.799 Retail lists no pet stable window (H46-26-50; Retail)

- Do: On Retail, as a hunter, type /vg status windows. [Client: Retail.]
- Expect: PetStableFrame is not listed.
- If it fails, paste: the windows list.

### 33.800 The quest log switched off hands its button back (H46-27-1; WoW Forever and Retail)

- Do: Switch Vanguard's quest log off under /vg, Quests, then click the quest log button on the micro menu and a quest title in the tracker. [Client: Forever and Retail.]
- Expect: The game's own quest log opens each time, never Vanguard's.
- If it fails, paste: what opened each time.

### 33.801 A quest line lights up when it finishes mid-talk (H46-27-54; WoW Forever and Retail)

- Do: Talk to a quest giver with a quest in progress and finish its objective while the dialog is open. [Client: Forever and Retail.]
- Expect: Its line turns gold without reopening the talk.
- If it fails, paste: what the line did.

### 33.802 A currency a quest asks for shows on the hand-in page (H46-27-51; Retail)

- Do: Hand in to a quest giver whose quest asks for a currency. [Client: Retail.]
- Expect: A currency card with the amount under Required items, and its tooltip on hover.
- If it fails, paste: a screenshot of the page.

### 33.803 The hand-in page hides what the game hides (H46-27-50; WoW Forever and Retail)

- Do: Hand in a quest whose required items the game's own window hides; compare with Vanguard's quest dialog switched off. [Client: Forever and Retail.]
- Expect: Vanguard lists the same items as the game's window.
- If it fails, paste: what each shows.

### 33.804 Hidden quest rewards stay hidden (H46-27-52 and H46-27-R1; WoW Forever and Retail)

- Do: Open a quest whose rewards the game's own window hides, in Vanguard's dialog and in its quest log; switch each off to compare. [Client: Forever and Retail.]
- Expect: Neither shows reward cards, money or XP where the game shows none.
- If it fails, paste: what each shows.

### 33.805 The round minimap's rim buttons (H46-28-1; WoW Forever)

- Do: With Minimap shape Round, queue for a group so the group finder eye shows, and compare its distance from the map's edge with the tracking button's. [Client: Forever.]
- Expect: The eye sits as far in from the rim as the other buttons, not nearer the centre.
- If it fails, paste: a screenshot of the minimap's rim.

### 33.806 The square minimap in a hybrid-map place (H46-28-2; WoW Forever)

- Do: With the square minimap, go to a place where the game draws its hybrid map (no ground tiles). [Client: Forever.]
- Expect: The map fills the square, with no round disc and empty corners.
- If it fails, paste: a screenshot of the minimap there.

### 33.807 A Shift-click hold over an auto-tracked quest (H46-28-50 and H46-C-G7; WoW Forever)

- Do: Shift-click a quest in the tracker, stop tracking it in the game, then accept a new quest; later abandon the held quest. [Client: Forever.]
- Expect: The arrow, the step line and the accent line stay on the Shift-clicked quest until you press Pin; once that quest leaves the log they move to the tracked quest.
- If it fails, paste: the arrow's title line and the tracker's accent-lined quest.

### 33.808 Find in chat finds a line in a whisper pop-out (H46-29-2; WoW Forever and Retail)

- Do: In the game's Social options set New Whispers to New Window, have someone whisper you a line with the word sword, then open Find in chat from the Chat page and search sword. [Client: Forever and Retail.]
- Expect: The box says 1 line with "sword" and lists the whisper; after you close the pop-out and search again it is no longer listed (unless Chat history saved it).
- If it fails, paste: the find box's first line.

### 33.809 The main chat window keeps its size (H46-29-1, H46-C-G1 and H46-C-CR3; WoW Forever and Retail)

- Do: On a character that played before, note the main chat window's size after login (/run print(ChatFrame1:GetSize())); set Chat window size to Larger, /reload and print it; drag the General width slider under Chat windows, /reload and print; then open Edit Mode, drag the chat's corner grip, set its Width in the Edit Mode panel, close Edit Mode, /reload and print. [Client: Forever and Retail.]
- Expect: After the first login the window takes the Chat window size choice once; each /reload keeps the last size you set, by the slider, the grip or the Edit Mode Width, and never goes back to 430 x 170.
- If it fails, paste: the printed sizes.

### 33.810 Situations off refuses to record (H46-30-1; WoW Forever)

- Do: Switch Situations off under Modules, then type /vg situation record raid. [Client: Forever.]
- Expect: Chat says Situations is off under Modules and nothing records.
- If it fails, paste: the chat line.

### 33.811 The AFK screen comes up when switched on while away (H46-30-52; WoW Forever)

- Do: With the AFK screen off under Modules, type /afk, then switch it on under Modules. [Client: Forever.]
- Expect: The dimmed AFK screen comes up at once, and any key ends it.
- If it fails, paste: nothing unless it stays hidden.

### 33.812 The Upgrades list follows a changed stat weight at once (H46-31-102; WoW Forever and Retail)

- Do: At the auction house, with Upgrades picked on the Lists tab, type /vg weights set STR 0. [Client: Forever and Retail.]
- Expect: The list repaints at once, and rows that only gained from Strength are gone.
- If it fails, paste: the Upgrades rows before and after.

### 33.813 An empty Sell card shows no late warning (H46-31-103 and H46-31-R2; WoW Forever and Retail)

- Do: Post your last stack of an item, close the auction house and cause a red error line within 3 seconds (try to mount indoors), then open the house again later and look at the Posting tab. [Client: Forever and Retail.]
- Expect: Chat may say "Post: the game said ...", but the empty Sell card shows only its guide line, no warning.
- If it fails, paste: the Sell card's guide line.

### 33.814 The Lists and Posting tabs switch asks for a reload (H46-31-201; WoW Forever and Retail)

- Do: Untick Lists and Posting tabs under /vg, Town and gear, then open the auction house; /reload and open it again. [Client: Forever and Retail.]
- Expect: The options footer asks for a reload and the two tabs still work until then; after the reload they are gone.
- If it fails, paste: the footer text.

### 33.815 The Crafting costs switch hides and shows the panel at once (H46-31-202; WoW Forever and Retail)

- Do: Open a recipe in the profession window, then untick Crafting costs and profit under /vg, Town and gear, and tick it again. [Client: Forever and Retail.]
- Expect: The cost panel beside the window hides at once and shows again for the same recipe when ticked.
- If it fails, paste: whether it hid and whether it came back.

### 33.816 A reagent the client names late gets its name and icon (H46-31-203; WoW Forever and Retail)

- Do: After a /reload, open a recipe with a reagent you have never seen and look at the cost panel's reagent rows. [Client: Forever and Retail.]
- Expect: Within a moment the row reads the reagent's name with its icon, not "item 123".
- If it fails, paste: the row's text.

### 33.817 Merchant helpers switched on at an open merchant (H46-32-1; WoW Forever and Retail)

- Do: At an open merchant, switch Merchant helpers off and on again under Modules (or /vg disable merchant, then /vg enable merchant), then Shift-click a stackable item for sale. [Client: Forever and Retail.]
- Expect: The Stack and Max panel hangs under the game's quantity window, as at a merchant opened with the module on.
- If it fails, paste: whether the panel showed, and a screenshot of the quantity window.

### 33.818 The combined bag with the gamepad interface on (H46-32-102, pick of a decision still open; WoW Forever)

- Do: With a controller, the game's gamepad interface on and Combined bag in sections ticked, open the combined bag and collapse one bag with the controller; then turn the gamepad interface off and open the bag again. [Client: Forever.]
- Expect: With the gamepad interface on, the bag is the game's plain combined grid with no Vanguard headers, its per-bag tiles in the grid and not over slots, the collapsed bag hidden; with it off, the sections are back.
- If it fails, paste: a screenshot with the gamepad interface on and one with it off.

### 33.819 The Train all switch at an open trainer (H46-33-R1; WoW Forever)

- Do: At a class trainer with Train all showing, untick Train all button at trainers under /vg, Town and gear, then tick it again. [Client: Forever.]
- Expect: The button leaves the trainer window at once, and comes back when ticked.
- If it fails, paste: whether the button left and whether it came back.

### 33.820 The combined bag's upgrade arrow follows the weights and its switch (H46-33-102; WoW Forever)

- Do: Open the combined bag with an upgrade arrow showing, change a stat weight in the stat weights wizard and Save (or /vg weights set str 0), then untick Arrow on upgrades in the combined bag. [Client: Forever.]
- Expect: The arrow updates at once each time, with no bag update needed.
- If it fails, paste: what the arrow did after each change.

### 33.821 The craft queue's Next line says to set the count (H46-33-1; WoW Forever)

- Do: Queue 3 of a recipe (/vg craft add 3 with it open), then type /vg craft next. [Client: Forever.]
- Expect: Chat reads "Next: 3 x <recipe>. Set the count in the profession window, then press Create."; Create makes the count set in the game's box.
- If it fails, paste: the chat line.

### 33.822 The reputation bar's percent reads like the XP bar's (H46-34-1; WoW Forever and Retail)

- Do: On a German, French or Spanish client, watch a reputation and look at the XP and reputation bars. [Client: Forever and Retail.]
- Expect: The reputation bar writes its percent the same way as the XP bar (with the space before the % the language uses).
- If it fails, paste: both bars' texts.

### 33.823 The Dungeon card keeps a visit ended while it was off (H46-34-102; WoW Forever)

- Do: Inside a dungeon, switch the Dungeon card off; leave the dungeon, switch it on, /reload outside, then walk back in within 30 minutes. [Client: Forever.]
- Expect: The card says "Last run: today".
- If it fails, paste: the card's line.

### 33.824 The group board probe speaks your language (H46-34-105; WoW Forever)

- Do: On a client in another language than English, open the group board and type /vg lfg probe. [Client: Forever.]
- Expect: The channel names, the filter and the on or off word are all in your language.
- If it fails, paste: the two probe lines.

### 33.825 The Buyback word matches the merchant's tab (H46-37-303; WoW Forever, Chinese clients)

- Do: At a merchant on a zhCN and then a zhTW client, sell one item and compare the Buyback tab's own label with the word in Vanguard's chat line. [Client: Forever.]
- Expect: The same word (zhCN 购回, zhTW 買回).
- If it fails, paste: the tab label and the chat line.

### 33.826 The sell list and vendor words in any case (H46-40-F1; WoW Forever and Retail)

- Do: Type /vg junk <item link>, then /vg junk Remove <the same link> (capital R); then /vg vendors Clear. [Client: Forever and Retail.]
- Expect: The first puts the item on the sell list and the second takes it off (it is not added again); the remembered merchants are forgotten.
- If it fails, paste: the chat lines.

### 33.827 Taking a staged profile switch back closes its reload offer (H46-10-11; WoW Forever and Retail)

- Do: Type /vg profile <another profile> so the reload offer comes up, leave it up, then type /vg profile <the profile you use> (or press Use on it on the Profiles page). [Client: Forever and Retail.]
- Expect: The reload offer closes either way (the command also says this character already uses that profile).
- If it fails, paste: whether the offer stayed, and its text.

### 33.828 The accent usage line names class and reset (H46-4-103; WoW Forever and Retail)

- Do: Type /vg accent nonsense. [Client: Forever and Retail.]
- Expect: Chat reads "Usage: /vg accent rrggbb | brass | arcane | jade | orchid | copper | class | reset", each bar shown.
- If it fails, paste: the chat line.

### 33.829 An import that matches a profile while your spec's own profile wins (H46-40-F3; WoW Forever and Retail)

- Do: Use a profile Mine and export it from the Profiles page (copy the string); switch to another profile, give your current spec (on WoW Forever, your talents) a profile of its own with /vg spec <that profile>, /reload, then import the copied string. [Client: Forever and Retail.]
- Expect: Chat says "This string matches profile Mine." and that your spec's profile switches back at the reload; no reload offer comes up and nothing promises Mine after a reload.
- If it fails, paste: the chat lines and the reload offer's text, if one came up.

### 33.830 A Filtered tab closed with the Chat filter module off (H46-40-F4; WoW Forever and Retail)

- Do: With the chat filter on and its Filtered tab made, switch Chat filter off under Modules and /reload; close the Filtered tab (its tab menu, Close Chat Window) and make a new chat window from the main tab's menu; then switch Chat filter on under Modules and wait for a spam line in Trade. [Client: Forever and Retail.]
- Expect: The new window keeps its own name and gets no spam; a new Filtered tab is made for the caught line.
- If it fails, paste: the tab names along the chat dock.

### 33.831 The options page keeps its scroll over a profile change (H46-40-301; WoW Forever and Retail)

- Do: Open the options window (/vg) on the Modules page, scroll it halfway down, then type /vg profile copy <another profile> and answer Copy here. [Client: Forever and Retail.]
- Expect: The Modules page stays on its tab, scrolled where it was; it does not jump to the top.
- If it fails, paste: whether it jumped to the top, and the tab it showed.

### 33.832 A chat size dragged in Edit Mode and not saved is not kept (H46-40-401; WoW Forever and Retail)

- Do: Type /run print(ChatFrame1:GetSize()), open Edit Mode, drag the main chat window's corner grip to a new size, close Edit Mode and pick Exit (do not save); /reload and type /run print(ChatFrame1:GetSize()) again. [Client: Forever and Retail.]
- Expect: The size after the reload is the size from before Edit Mode, not the dragged one.
- If it fails, paste: both printed sizes.

### 33.833 A saved Edit Mode chat size outlasts a later drag that is thrown away (H46-40-401; WoW Forever and Retail)

- Do: On a layout of your own, open Edit Mode, drag the main chat window's corner grip, press Save, drag it again, close Edit Mode and pick Exit (do not save); /reload and type /run print(ChatFrame1:GetSize()). [Client: Forever and Retail.]
- Expect: The printed size is the one you saved, not the second drag's and not the size from before.
- If it fails, paste: the printed size, and the saved size if you noted it.

### 33.834 A chat size saved as a new layout from a preset is kept (H46-40-401; WoW Forever and Retail)

- Do: With the Modern or Classic preset layout active, open Edit Mode, drag the main chat window's corner grip, press Save and name the new layout, close Edit Mode; /reload and type /run print(ChatFrame1:GetSize()). [Client: Forever and Retail.]
- Expect: The printed size is the dragged one, the size the new layout saved.
- If it fails, paste: the printed size and the layout's name.

### 33.835 A second staged profile switch, taken back, closes the reload offer (H46-40-903; WoW Forever and Retail)

- Do: Type /vg profile <profile A> so the reload offer comes up, leave it up, type /vg profile <profile B>, then /vg profile <the profile you use>. [Client: Forever and Retail.]
- Expect: After B the offer names only B; after the last command it closes.
- If it fails, paste: the offer's text after each command.

### 33.836 An imported profile's reload offer closes when the switch is taken back (H46-40-904; WoW Forever and Retail)

- Do: Type /vg import and import a whole profile string, leave the reload offer up, then type /vg profile <the profile you use>. [Client: Forever and Retail.]
- Expect: The reload offer closes.
- If it fails, paste: the offer's text if it stayed.

### 33.837 Friendly players' plates in a dungeon show names only (dungeon plates; WoW Forever and Retail)

- Do: Out of combat, tick `/vg` → Nameplates → "Friendly players as names only (the game's setting)" and hover it. Enter a dungeon with a group, Friendly players' nameplates on. [Client: Forever and Retail.]
- Expect: The tip says the game keeps friendly players' plates in dungeons and raids. Inside, your group's plates show only their names, with no game health bar; enemy plates still have Vanguard's look. Untick it and the game's full plates come back.
- If it fails, paste: a screenshot inside the dungeon, `/vg plates` and `/vg errors`.

### 33.838 Your HoTs show on the party and raid frames (raid auras; WoW Forever)

- Do: As a druid (or a priest with Renew), in a party with Vanguard's party frames, cast Rejuvenation and Regrowth on a party member, out of combat and then in a fight inside a dungeon. Then give them Mark of the Wild or Thorns too. [Client: Forever.]
- Expect: Both HoTs show at the bottom right of that player's tile, with a sweep and no timer numbers, and light up near their end; the one ending soonest sits rightmost. A long buff you cast (Mark of the Wild, Thorns) shows only after your HoTs, in a slot they leave free.
- If it fails, paste: a screenshot of the tile with the HoTs on, whether you were in a fight or a dungeon, and `/vg errors`.

### 33.839 A settings slider's game thumb stays hidden when its row is enabled or disabled (H47-1-1; WoW Forever and Retail)

- Do: Open the game's Options, Gameplay or any page with a slider row that a switch turns on and off (Edit Mode's Grid Spacing slider too), toggle the switch both ways and look at the slider. [Client: Forever and Retail.]
- Expect: Only Vanguard's round white knob shows on the slider, the game's own thumb never comes back, enabled or disabled.
- If it fails, paste: a screenshot of the slider in each state

### 33.840 High contrast keeps a check box's border thin under the mouse (H47-1-2; WoW Forever and Retail)

- Do: Pick Theme variant High contrast under General → Look, turn on Rounded corners, and move the mouse over and off a check box in the options window. [Client: Forever and Retail.]
- Expect: The check box's border stays one pixel and its corners keep their size while the mouse is over it; the window's own accent border is still thick.
- If it fails, paste: a screenshot of the check box hovered

### 33.841 The keypad Enter presses the focused dialog button (H47-1-51; WoW Forever and Retail)

- Do: Open a question (General → Reset theme), press Tab to put the ring on No, then press Enter on the number keypad. [Client: Forever and Retail.]
- Expect: The question closes as No, the same as the main Enter key does; the theme is not reset.
- If it fails, paste: what happened, and whether the keypad Enter did anything

### 33.842 A question's Yes button holds its whole label in German at Text size 130% (H47-1-101, H47-1-54; WoW Forever and Retail)

- Do: Set the game language to German (or Russian), Text size 130% under General → Look, then ask a long Yes label: Auction house, cancel one of your auctions (it asks 'Auktion abbrechen'). [Client: Forever and Retail.]
- Expect: The Yes button is wider than 120, shows the label whole, and No stays clear to its left.
- If it fails, paste: a screenshot of the question

### 33.843 /vg factionart names your faction in the game's language (H47-1-56; WoW Forever and Retail)

- Do: Run the game in German (or Spanish, French) and type /vg factionart. [Client: Forever and Retail.]
- Expect: The first line names your faction in the game's language (Horde, Allianz...), not the English word.
- If it fails, paste: the first line

### 33.844 A hovered button takes the variant's own hue (H47-1-103; WoW Forever and Retail)

- Do: Pick Classic look (then Midnight) under General → Look → Theme variant and move the mouse over a button and a selected list row in the options window; look at an item slot's well edge in your bags. [Client: Forever and Retail.]
- Expect: The hover fill and the bevel line are warm brown in Classic and navy in Midnight, not the default's blue-grey; labels stay readable.
- If it fails, paste: a screenshot of the hovered button in Classic

### 33.845 The graphics check has buttons on General (H47-1-55; WoW Forever and Retail)

- Do: Open General, find the Layout card, press its More settings line, press Check graphics, wait 5 s out of combat, then press Apply graphics, then Undo graphics. [Client: Forever and Retail.]
- Expect: Chat prints the same lines as /vg graphics, apply and undo; Apply is greyed until the check ends, Undo until Apply has run; the three labels fit their buttons.
- If it fails, paste: the chat lines and a screenshot of the Layout card

### 33.846 Show a grid while moving shows or hides the grid at once while unlocked (H47-2-5; WoW Forever and Retail)

- Do: /vg unlock, then /vg, General, Layout, switch Show a grid while moving off, then on. [Client: Forever and Retail.]
- Expect: The grid goes at once, then comes back at once.
- If it fails, paste: Whether the grid followed the switch.

### 33.847 The search list closes when another page opens or Escape is pressed in the box (H47-2-103, H47-2-3; WoW Forever and Retail)

- Do: /vg, type "show" in the search, click Unit frames in the left list. [Client: Forever and Retail.]
- Expect: The results list is gone and every Unit frames tab can be clicked; typing again brings the list back.
- If it fails, paste: A screenshot.

### 33.848 The reset arrow stays inside its card (H47-2-101; WoW Forever and Retail)

- Do: /vg, Unit frames, switch Show health numbers off. [Client: Forever and Retail.]
- Expect: The small accent arrow left of the caption sits inside the card with a hair of space before the text, not on the card edge.
- If it fails, paste: A screenshot.

### 33.849 The header's profile picker shows the bare name, with the full name in a tooltip (H47-2-102; WoW Forever and Retail)

- Do: Profiles, make a profile "Raid healing Holy Priest", Use it, reload, /vg. [Client: Forever and Retail.]
- Expect: The header picker shows the whole bare name and pointing at it says "Profile: Raid healing Holy Priest".
- If it fails, paste: A screenshot of the header.

### 33.850 Setup's Combat step offers bars 4 and 5 on a translated client (H47-3-1; WoW Forever and Retail)

- Do: On a German client run /vg setup, Next to Combat. [Client: Forever and Retail.]
- Expect: A bars 4 and 5 row with the recommended mark.
- If it fails, paste: The step's row captions.

### 33.851 The Calm HUD's Unit frames row lines Dim up with the other rows (H47-3-105; WoW Forever and Retail)

- Do: /vg > General > Calm HUD tab. [Client: Forever and Retail.]
- Expect: Unit frames' Dim and Leave as is in the same columns as Action bars'.
- If it fails, paste: The two rows.

### 33.852 The setup window can be dragged by its title on every step (H47-3-2; WoW Forever and Retail)

- Do: First run or /vg setup, Next to Move things, drag the window by its title line to the side. [Client: Forever and Retail.]
- Expect: It moves and the focus target handle is reachable.
- If it fails, paste: /vg frame Vanguard_Setup.

### 33.853 Exit without saving restores the HUD layout chosen before unlock (H47-4-1; WoW Forever and Retail)

- Do: /vg unlock, then /vg, General -> HUD layout -> Where the frames stand: The keep, close the window, click Exit without saving. [Client: Forever and Retail.]
- Expect: Frames back at their Centered spots and sizes with no wall, and HUD layout reading Centered.
- If it fails, paste: /vg frame uf_player.

### 33.854 A closed window's handle stays on the normal handle strata (H47-4-101; WoW Forever and Retail)

- Do: /vg unlock with no quest dialog open at 1920x1080. [Client: Forever and Retail.]
- Expect: The Instance prep and Raid frames handles can be dragged and right-clicked without moving the Quest dialog handle.
- If it fails, paste: a screenshot and `/vg errors`.

### 33.855 The reputation handle stands above the XP one while unlocked (H47-4-102; WoW Forever and Retail)

- Do: /vg unlock at the level cap. [Client: Forever and Retail.]
- Expect: Experience and Reputation handles one above the other, both names readable.
- If it fails, paste: /vg frame repbar.

### 33.856 Narrow frames' handles keep their width under Standards (H47-4-103; WoW Forever and Retail)

- Do: /vg unlock under the Standards layout. [Client: Forever and Retail.]
- Expect: The Focus target, Focus and Pet handles side by side without overlapping; at Text size 130% the bags and game menu handle is wide enough for its name, which stays inside it.
- If it fails, paste: a screenshot and `/vg errors`.

### 33.857 Standards' target cast bar clears the target of target (H47-4-104; WoW Forever and Retail)

- Do: Cast a spell at a target under Standards at 1280x720. [Client: Forever and Retail.]
- Expect: The cast icon clear of the target of target banner.
- If it fails, paste: /vg frame cast_target.

### 33.858 A long target name stops short of the power number (H47-5-3; WoW Forever)

- Do: Show power as Both, Health as Missing; target a full-health mob with a long name under the Rimmed look. [Client: Forever.]
- Expect: The name ends before the power number, on one line in the bar's middle.
- If it fails, paste: /vg frame Vanguard_target.

### 33.859 A shield at full health shows on the player, target and party frames (H47-5-104; WoW Forever and Retail)

- Do: On a priest, Power Word: Shield yourself at full health. [Client: Forever and Retail.]
- Expect: A thin bright mark at the end of your player frame's health bar while the shield holds; none once it breaks.
- If it fails, paste: A screenshot of the player frame.

### 33.860 The status chip clears the crown, role and PvP marks and the name tab (H47-5-102; WoW Forever)

- Do: Unit extras -> Status chip on, layout Like the game's, HUD look Tabs, be group leader and flag PvP, take off your flask buff (Instance prep buff checks on). [Client: Forever.]
- Expect: The chip clear of the crown, PvP tag and your name tab.
- If it fails, paste: A screenshot above the player frame.

### 33.861 The status row moves to the inner top corner while a class row is built (H47-5-1; WoW Forever and Retail)

- Do: On a rogue (or druid in cat form) with Status marks on, flag for PvP (/pvp) or form a party as leader, target a mob and build 3 combo points. [Client: Forever and Retail.]
- Expect: The crown and PvP tag stand at the frame's inner top corner, clear of the combo points.
- If it fails, paste: A screenshot of the player frame's top.

### 33.862 A narrow frame leaves its level off so the name and number read (H47-5-2; WoW Forever and Retail)

- Do: Unit frames -> Frame sizes, Target width 100, Health as Both, target an elite. [Client: Forever and Retail.]
- Expect: The level is left off and the name and number are readable, none over another.
- If it fails, paste: A screenshot of the target frame.

### 33.863 No name tab on the pet and focus frames at Like the game's spots (H47-5-101; WoW Forever and Retail)

- Do: /vg setup, layout Like the game's, General -> HUD look Tabs, summon a pet, set a focus that casts. [Client: Forever and Retail.]
- Expect: No name tab on the pet or focus frame; the focus name readable while it casts.
- If it fails, paste: /vg frame Vanguard_pet and /vg frame Vanguard_focus.

### 33.864 A Tabs name tab holds a 10 to 12 letter name (H47-5-103; WoW Forever and Retail)

- Do: HUD look Tabs, join a party with a member named Thunderhoof (or any 10 to 12 letter name). [Client: Forever and Retail.]
- Expect: The name whole on its tab, the tab not reaching the raid target icon at the frame's inner corner.
- If it fails, paste: /vg frame Vanguard_party1 if cut.

### 33.865 The target's buff row stops short of the threat percent (H47-5-4; WoW Forever)

- Do: Unit frames page, Aura icon size 32, in a party (or with a pet) target a mob that has several buffs and pull it. [Client: Forever.]
- Expect: The threat percent above the target frame's right end stays readable, the buff row wraps before it.
- If it fails, paste: /vg frame on the target frame's top right (or a screenshot).

### 33.866 The weapon enchant cell follows Timer numbers (H47-6-2; WoW Forever and Retail)

- Do: Untick Timer numbers for your buffs (Unit frames page), /reload, put a poison or imbue on a weapon. [Client: Forever and Retail.]
- Expect: The enchant cell shows its sweep only, no number; with timers on the number sits on the icon's bottom edge.
- If it fails, paste: a screenshot and `/vg errors`.

### 33.867 A narrow plate's cast bar shows more of the spell name (H47-6-101; WoW Forever and Retail)

- Do: Nameplates page, Width 80, Height 10; target a casting mob. [Client: Forever and Retail.]
- Expect: The plate cast bar shows the first word of the spell, not two letters.
- If it fails, paste: A screenshot.

### 33.868 A short plate's cast bar keeps its text inside (H47-6-102; WoW Forever and Retail)

- Do: Nameplates page, Height 6; target a casting mob. [Client: Forever and Retail.]
- Expect: The cast bar's spell name and seconds sit inside the bar, not out over its edges.
- If it fails, paste: A screenshot.

### 33.869 Stack counts fit the smallest aura icons (H47-6-103; WoW Forever and Retail)

- Do: Nameplates page, Aura icon size 12; target a mob with a stacking debuff at 99 (or fake one). [Client: Forever and Retail.]
- Expect: The count is small and inside the icon, the type letter in the corner is still readable.
- If it fails, paste: A screenshot.

### 33.870 A name-only plate's raid icon stands over the name (H47-6-3; WoW Forever and Retail)

- Do: Tick Names only on friendly plates, mark a friendly NPC or player with a raid icon. [Client: Forever and Retail.]
- Expect: The icon sits centred 10 above the name, not off to its lower left.
- If it fails, paste: A screenshot.

### 33.871 The target's cast bar lifts with the target's buff rows (H47-6-1; WoW Forever and Retail)

- Do: Unit frames -> Target and focus auras, set Target's buffs shown to 16 (then Aura icon size 40); target a mob with 13+ buffs that is casting. [Client: Forever and Retail.]
- Expect: The target cast bar sits above every buff icon, none covered, and drops back when the count is lowered.
- If it fails, paste: /vg frame on the target cast bar.

### 33.872 Narrow raid tiles keep about seven letters of each name (H47-7-1, H47-7-101; WoW Forever and Retail)

- Do: /vg -> Raid frames, Width 72, Height 36, then Preview with sample players: Raid (40). [Client: Forever and Retail.]
- Expect: Every sample tile shows at least six or seven letters of its name; the missing-health text is short or just '...'.
- If it fails, paste: One tile's name as shown.

### 33.873 Every raid tools button has a tooltip (H47-7-3; WoW Forever and Retail)

- Do: Lead a party, hover each button on the raid tools bar, including both X buttons. [Client: Forever and Retail.]
- Expect: A one-line tooltip each; the first X says it clears your target's mark, the last says it clears every world marker; Pull says right-click cancels.
- If it fails, paste: The two X tooltips.

### 33.874 A 40-player raid clears the Main tanks column on a short screen (H47-7-102; WoW Forever and Retail)

- Do: Set UI scale so the canvas is 1187x668 or 1280x720, then /vg preview 40 with Main tanks shown. [Client: Forever and Retail.]
- Expect: The 40 grid's top rows sit under the Main tanks column, not behind it.
- If it fails, paste: A screenshot.

### 33.875 The options window moves clear of the raid preview (H47-7-103; WoW Forever and Retail)

- Do: /vg -> Raid frames, set Preview with sample players to Party (5), then to Off. [Client: Forever and Retail.]
- Expect: The options window moves to the screen's other side so the sample tiles show, and returns to its place on Off.
- If it fails, paste: Where the window sat during and after.

### 33.876 A flyout list opens away from its bar (H47-8-1; WoW Forever and Retail)

- Do: Set Action bar 4 on, 12 buttons per row, put a Mage Teleport (or Hero's Path) flyout on its rightmost button and click it. [Client: Forever and Retail.]
- Expect: The list opens above (or below) the button, not over bar 4's other buttons.
- If it fails, paste: A screenshot.

### 33.877 A page change closes an open flyout list (H47-8-2; WoW Forever and Retail)

- Do: As a druid or warrior, put a flyout on bar 1, open its list, then change form or stance. [Client: Forever and Retail.]
- Expect: The list closes.
- If it fails, paste: `/vg errors`.

### 33.878 Flyout spell buttons show their cooldown and dim when they can't be cast (H47-8-3; WoW Forever and Retail)

- Do: On Retail, open the Hero's Path flyout after using one teleport (or on Forever a mage with no Rune of Teleportation opens Teleport). [Client: Forever and Retail.]
- Expect: The used teleport shows its cooldown sweep; a spell you lack the reagent for is dimmed.
- If it fails, paste: A screenshot.

### 33.879 A long key on a Cooldown Manager icon is cut at the icon's edge (H47-8-6; WoW Forever and Retail)

- Do: Tick Key text on the manager's icons, bind Ctrl-Shift-Num Lock to a spell on a bar that is in the Cooldown Manager's utility row. [Client: Forever and Retail.]
- Expect: The key text stops at the icon's edge and does not draw over the next icon.
- If it fails, paste: A screenshot.

### 33.880 The Gaps card's typing box stays usable in long languages (H47-8-101; WoW Forever and Retail)

- Do: Set the game client to Russian (or German), Vanguard Text size 130%, open the Cooldowns page, tick Gaps row, open the Gaps card. [Client: Forever and Retail.]
- Expect: A typing box at least 120 units wide between the row's start (or its label) and Add item.
- If it fails, paste: A screenshot.

### 33.881 Keybind mode shows Hidden bars while it is on (H47-8-7; WoW Forever and Retail)

- Do: Set Action bar 6 on and to Hidden, then press the Keybind mode button. [Client: Forever and Retail.]
- Expect: Bar 6 shows while the mode is on, a key binds to its button, and the bar hides again after Done; the key still casts.
- If it fails, paste: a screenshot and `/vg errors`.

### 33.882 The bag and bank search boxes keep their magnifier (H47-9-1; WoW Forever and Retail)

- Do: Open the combined bag, then the bank. [Client: Forever and Retail.]
- Expect: A small magnifier at the left end of each search box with the 'Search' hint after it.
- If it fails, paste: Pass/fail.

### 33.883 The bag's search row fits with the gamepad interface on (H47-9-2; WoW Forever)

- Do: (WoW Forever): turn on the game's gamepad interface, open the combined bag. [Client: Forever.]
- Expect: Search box, Filter, Groups and Sort all inside the bag, Sort near the right edge.
- If it fails, paste: Pass/fail, /vg frame BagItemSearchBox.

### 33.884 The bulk-buy cost line stays under the Stack and Max buttons (H47-9-101; WoW Forever and Retail)

- Do: At any merchant, Shift-click an item that stacks. [Client: Forever and Retail.]
- Expect: Under the Stack and Max buttons, a separate cost line not touching them.
- If it fails, paste: /vg frame StackSplitFrame if it overlaps.

### 33.885 The combined bag falls back to the game's plain grid when the sections won't fit the screen (H47-9-102; WoW Forever and Retail)

- Do: With four 36-slot bags (Forever: the biggest you have), set UI scale to 1.15 and open the combined bag with sections on. [Client: Forever and Retail.]
- Expect: The game's plain grid, whole window on screen, no section headers.
- If it fails, paste: /vg frame ContainerFrameCombinedBags.

### 33.886 Mail preset buttons show their whole names (H47-9-103; WoW Forever and Retail)

- Do: /vg mail preset add Enchanting Bobalt dust, open a mailbox. [Client: Forever and Retail.]
- Expect: The preset button reads Enchanting in full, + Add after it.
- If it fails, paste: Pass/fail.

### 33.887 The AFK screen's clock follows the game clock (H47-10-2; WoW Forever and Retail)

- Do: Set the game clock to 12-hour (Game clock window), then /afk. [Client: Forever and Retail.]
- Expect: The AFK card's time reads like the info strip's (e.g. 9:04 PM).
- If it fails, paste: /vg frame Vanguard_AfkScreen.

### 33.888 The info strip sits under a round minimap after a reload in a fight (H47-10-4; WoW Forever and Retail)

- Do: Pick the Classic look, /reload during a fight, leave the fight. [Client: Forever and Retail.]
- Expect: The info strip sits under the round map's band.
- If it fails, paste: /vg frame infostrip.

### 33.889 The minimap's addon drawer draws above your buffs (H47-10-101; WoW Forever and Retail)

- Do: With two buffs and one LibDBIcon addon, click the '...' by the minimap. [Client: Forever and Retail.]
- Expect: Every drawer button is visible and clickable above your buff icons.
- If it fails, paste: A screenshot.

### 33.890 The AFK card keeps its whole passage on screen (H47-10-102; WoW Forever and Retail)

- Do: German (or French), Text size 130%, UI scale 1.0 at 768 high, Alliance, /afk. [Client: Forever and Retail.]
- Expect: The whole passage and Varian's attribution are on screen.
- If it fails, paste: A screenshot.

### 33.891 A finished Learn spell objective is greyed in the map's quest details (H47-11-1; WoW Forever and Retail)

- Do: With Game windows -> World map on, open the map's quest details for a quest whose Learn spell objective you have finished (skip if none). [Client: Forever and Retail.]
- Expect: The Learn Spell line is greyed like the other finished objectives.
- If it fails, paste: /vg errors.

### 33.892 Two stacked popups share one panel (H47-11-101; WoW Forever and Retail)

- Do: With Game windows -> Popups on, get two popups at once (drag an item out of the bag for the destroy confirm, then have a party member invite you), then close the upper one. [Client: Forever and Retail.]
- Expect: The two panels join at one seam with no crossed band; closing the upper leaves the lower with its whole panel.
- If it fails, paste: A screenshot of the two popups.

### 33.893 The Friends of Friends dropdown has its arrow (H47-12-1; WoW Forever)

- Do: Open Friends, right-click a Battle.net friend > View Friends. [Client: Forever.]
- Expect: The dropdown at the top of the dialog is a flat button with the theme's down chevron at its right edge.
- If it fails, paste: A screenshot.

### 33.894 Skinned game windows are opaque (H47-13-1; WoW Forever)

- Do: In front of a bright scene open Esc > Options, then the calendar and the group finder. [Client: Forever.]
- Expect: None lets the world show through.
- If it fails, paste: Pass/fail per window.

### 33.895 Disabled group finder cards are dimmed in the theme (H47-14-1; Retail)

- Do: On a Retail character below the level for Raid Finder or Rated PvP, open the group finder (I), then its PvP tab, then level past the requirement with the window open. [Client: Retail.]
- Expect: The disabled card's name is in the theme font and dimmer than the usable cards; after the level-up it is light like the others.
- If it fails, paste: A screenshot of the card column.

### 33.896 The quest reward page has Goodbye (H47-15-1; WoW Forever and Retail)

- Do: Finish a quest, talk to its giver and open the reward page. [Client: Forever and Retail.]
- Expect: Goodbye at the far left of the buttons; clicking it ends the talk and leaves the quest in your log.
- If it fails, paste: A line saying Goodbye was there.

### 33.897 The expanded tracker keeps its stack under a strip moved above it (H47-15-2; WoW Forever and Retail)

- Do: Expand the tracker, drag the menu strip above it. [Client: Forever and Retail.]
- Expect: The tracker keeps its full stack.
- If it fails, paste: How many quests show.

### 33.898 The picked reward card is marked (H47-15-101; WoW Forever and Retail)

- Do: Open a reward page with 2+ choices and click one card. [Client: Forever and Retail.]
- Expect: The clicked card is washed in your accent colour, the others are not.
- If it fails, paste: A line saying which card was marked.

### 33.899 The expanded tracker ends above the target-of-target frame (H47-15-102; WoW Forever and Retail)

- Do: At 1365x768 expand the tracker with 12 quests while you have a target of target. [Client: Forever and Retail.]
- Expect: The last quest and Show fewer end above the target-of-target frame.
- If it fails, paste: A line saying whether they overlap.

### 33.900 The hidden tab bar stays under the mouse on the Combat Log strip (H47-16-1; WoW Forever and Retail)

- Do: With Hide the tab bar until hovered on and the Combat Log tab shown, rest the mouse on its filter strip for 10 seconds. [Client: Forever and Retail.]
- Expect: The tab bar stays.
- If it fails, paste: Yes or no.

### 33.901 The meter's Reset and Report buttons are whole in German (H47-17-1; WoW Forever)

- Do: On a deDE client turn the meter on (Combat tools, Vanguard meter) and look at its title row. [Client: Forever.]
- Expect: Zuruecksetzen and Bericht whole on their buttons, the title ending short of them.
- If it fails, paste: A crop of the title row.

### 33.902 The off-screen waypoint arrow is in your accent (H47-17-2; WoW Forever)

- Do: /way 50 50 and turn so the spot is behind you. [Client: Forever.]
- Expect: The arrow at the screen edge beside the pin in your accent.
- If it fails, paste: A crop of pin and arrow.

### 33.903 Far quest marks stay clear of the square minimap's bands (H47-17-101; WoW Forever)

- Do: With the square minimap and coordinates on, watch a quest whose spot is far north or south of you. [Client: Forever.]
- Expect: A faint dot just inside the zone band or above the coordinates band, not under it.
- If it fails, paste: A crop of the minimap.

### 33.904 The sell card follows a new Undercut by at once (H47-18-1; WoW Forever and Retail)

- Do: At the auction house, Posting tab, drop an item that has listings up and note Your price; open the options window > Town and gear > Auction house and set Undercut by to 1 %. [Client: Forever and Retail.]
- Expect: The card's Undercut by lights 1% and Your price changes at once; a click on Post sends that price.
- If it fails, paste: The card's Your price and the chat 'Post: sending' line.

### 33.905 The undercut count is readable on the table's heading line (H47-18-102; WoW Forever and Retail)

- Do: With the client in Deutsch and two auctions up on the Posting tab, one undercut, click Unterbieten prüfen. [Client: Forever and Retail.]
- Expect: The Deine Auktionen table's heading line reads 'Gegenstand 2 · 1 unterboten' in full, and the card's heading line holds only the title and the two buttons.
- If it fails, paste: A screenshot of the card.

### 33.906 Relist reads in full in German (H47-18-103; WoW Forever and Retail)

- Do: With the client in Deutsch and an expired auction on the Posting tab, look at its row in Deine Auktionen. [Client: Forever and Retail.]
- Expect: The button reads 'Neu einstellen' in full and the price text beside it is not drawn under it.
- If it fails, paste: A screenshot of the row.

### 33.907 The sell card's no-history line is whole in German (H47-18-104; WoW Forever and Retail)

- Do: With the client in Deutsch, drop an item you never sold on the Posting tab's sell card. [Client: Forever and Retail.]
- Expect: The line under 'x von y eingestellt' reads the whole sentence, slightly smaller, on one line.
- If it fails, paste: A screenshot of the card.

### 33.908 A long shopping list name ends before the toolbar (H47-18-105; WoW Forever and Retail)

- Do: On the Lists tab, make a list named 'Things to buy for my alts every weekend before the raid night' and add one item. [Client: Forever and Retail.]
- Expect: The card's heading ends in '...' before Restock, with '0 of 1' (or the count) after it, nothing drawn under the buttons.
- If it fails, paste: A screenshot of the card's top line.

### 33.909 A hover key's long macro stops before its note and Remove (H47-19-1; WoW Forever and Retail)

- Do: Click casting, Keys while hovering a frame, bind hover key 1 to a long macro. [Client: Forever and Retail.]
- Expect: The macro text stops short of 'also Action bar 1 slot 1' and Remove.
- If it fails, paste: Screenshot of the row.

### 33.910 The spell picker's Ranks button reads in full (H47-19-2; WoW Forever and Retail)

- Do: Click casting, click a grid cell, find Flash Heal. [Client: Forever and Retail.]
- Expect: 'Ranks v' reads in full, 'Ranks ^' after the click.
- If it fails, paste: Screenshot.

### 33.911 Grid cell names stay in their cells with seven columns (H47-19-101; WoW Forever and Retail)

- Do: Click casting, Starter layout Healer. [Client: Forever and Retail.]
- Expect: Every cell's spell name stays in its cell.
- If it fails, paste: Screenshot of the grid.

### 33.912 Spend planned is greyed on another spec's tab (H47-20-5; WoW Forever)

- Do: Open the talents window on the other spec's tab, or inspect a player's talents. [Client: Forever.]
- Expect: Spend planned and Plan are greyed there and lit again on your active spec's tab.
- If it fails, paste: Nothing unless it differs.

### 33.913 The craft queue's Short of note stays above its buttons (H47-20-51; WoW Forever and Retail)

- Do: Switch Craft queue on, open a profession and Add to queue three recipes whose reagents you do not carry. [Client: Forever and Retail.]
- Expect: The whole 'Short of: ...' line is readable above Add to queue, Next and Clear, the panel taller than with a short note.
- If it fails, paste: A screenshot of the panel.

### 33.914 Train all stays clear of the trainer's money line (H47-20-52; WoW Forever and Retail)

- Do: Open a trainer with several skills you can afford on a German, French, Spanish or Russian client. [Client: Forever and Retail.]
- Expect: The Train all button's left edge stays right of your copper and silver on the money line.
- If it fails, paste: A screenshot of the window's bottom.

### 33.915 The craft queue's scroll bar sits inside the panel (H47-20-101; WoW Forever and Retail)

- Do: Add to queue six recipes so the list scrolls. [Client: Forever and Retail.]
- Expect: The scroll bar sits inside the panel's right edge.
- If it fails, paste: A screenshot.

### 33.916 The group board's filter row and names fit at 130% (H47-20-104; WoW Forever)

- Do: Set Text size to 130% on a French client, open the group board (the filter row). [Client: Forever.]
- Expect: The Only dungeons for my level label is one line and does not touch the title, and 11 to 12 letter sender names are whole.
- If it fails, paste: A screenshot of the board's top.

### 33.917 A popup that opens above one left open joins it as one panel (H47-22-51; WoW Forever and Retail)

- Do: Get two popups up at once (a group invite and a destroy-item confirm), answer the upper one, then raise a new popup while the lower one is still open. [Client: Forever and Retail.]
- Expect: The two popups read as one joined panel: no band where one panel's edge and shadow cut across the other.
- If it fails, paste: a screenshot of the two popups.

### 33.918 A long ranked spell name ends before the Ranks button (H47-22-52; WoW Forever and Retail)

- Do: At Text size 130%, open Click casting, click an empty cell and find a spell with ranks and a long name (a German client shows it best). [Client: Forever and Retail.]
- Expect: The name ends in "…" before the Ranks button and never runs under it; pointing at the row shows the spell.
- If it fails, paste: a screenshot of the picker row.

### 33.919 A second Accept or Complete click keeps the quest (H47-22-1; WoW Forever and Retail)

- Do: Talk to an NPC offering a quest that flags you for PvP (or a hand-in that costs gold) and click Accept (or Complete) twice before answering the question. Then click No. [Client: Forever and Retail.]
- Expect: The question stays up after the second click and the quest is still offered; only the No declines it.
- If it fails, paste: what happened to the quest, and `/vg errors`.

### 33.920 The level comes back on a narrow frame under Tabs (H47-22-2; WoW Forever and Retail)

- Do: Make the target frame about 100 wide with Health as Both, target a level 60 elite, then switch the HUD look to Tabs. [Client: Forever and Retail.]
- Expect: The level is hidden on the narrow frame before, and shows on the name tab under Tabs without a reload.
- If it fails, paste: a screenshot of the target frame.

### 33.921 Your status marks clear your raid target icon under Tabs (H47-22-3; WoW Forever and Retail)

- Do: On a rogue or shaman under the Tabs look, be group leader and PvP flagged, mark yourself with a raid target, and build combo points (or drop a totem). [Client: Forever and Retail.]
- Expect: The crown and the PvP tag start past the raid target icon at the frame's inner top corner; nothing lies on the icon or the combo points.
- If it fails, paste: a screenshot of your frame.

### 33.922 A long cast's seconds stay whole (H47-22-4; WoW Forever and Retail)

- Do: Watch a cast or channel of 10 s or more on your target's cast bar and on a nameplate, at Text size 100%, then change Text size to 130% and watch another. [Client: Forever and Retail.]
- Expect: The seconds read in full ("14.0", never "1…"); the spell name ends before them.
- If it fails, paste: a screenshot of the cast bar.

### 33.923 The addons button says so when a fight stops unlock (H48-1-2; WoW Forever and Retail)

- Do: Start a fight (a training dummy) and right-click the addons button. [Client: Forever and Retail.]
- Expect: A chat line says In combat. Try again once combat ends.; nothing unlocks.
- If it fails, paste: the chat lines, and /vg errors

### 33.924 The settings backup holds what a module recorded after it was switched off and on (H48-4-1; WoW Forever and Retail)

- Do: With Situations on, switch it off and on again under /vg → Modules, then `/vg situation record raid`, scale the info strip, and `/logout`; log in again and use Restore the backup on the Profiles page. [Client: Forever and Retail. The game must confirm that logout handlers run in the order they were registered.]
- Expect: The restored profile holds the situation you recorded after the switch (the info strip keeps its changed scale in the raid situation).
- If it fails, paste: /vg errors

### 33.925 Auto-accept switched off in a fight answers no summon afterwards (H48-4-51; WoW Forever and Retail)

- Do: With Auto-accept's summons on, get summoned during a fight, switch Auto-accept off under /vg → Modules in that fight, then end the fight. [Client: Forever and Retail.]
- Expect: No teleport and no Accepted a summon line; the summon prompt waits for your own click.
- If it fails, paste: /vg errors

### 33.926 The talent planner switched off in a fight spends nothing afterwards (H48-4-52; WoW Forever)

- Do: With the planner's auto-spend on and a plan set, level up during a fight, switch the Talent planner off under /vg → Modules in that fight, then end the fight. [Client: Forever.]
- Expect: No talent point is spent and no planner line appears in chat.
- If it fails, paste: /vg errors

### 33.927 The quest log key goes back to the game's when the quest log is switched off in a fight (H48-4-R1; WoW Forever and Retail)

- Do: In a fight, switch Quest log off under /vg → Modules, open and close the game's Key Bindings window (or change a key), end the fight, and press your quest log key. [Client: Forever and Retail. The game must confirm whether it fires the bindings event in a fight.]
- Expect: The game's own quest log opens, not Vanguard's.
- If it fails, paste: /vg errors

### 33.928 Keep these settings puts the Restore question away (H48-6-2; WoW Forever and Retail)

- Do: Lose the account file (move Vanguard.lua out of WTF/Account/<name>/SavedVariables), log in, leave the Restore question up, open /vg → General and press Keep these settings. [Client: Forever and Retail.]
- Expect: The Restore question closes at once, so Restore cannot be pressed and the settings you kept stay.
- If it fails, paste: what happened to the question, and the chat lines

### 33.929 Reset all positions and Reset theme ask first (H48-6-3; WoW Forever and Retail)

- Do: Move two frames with /vg unlock then lock; open /vg → General and press Reset all positions, answer No, then press it again and answer Yes; then change the accent and press Reset theme, No, then Reset theme and Yes. [Client: Forever and Retail.]
- Expect: Each button asks a question first (Enter does not answer it); No leaves the frames and the accent as they were; Yes puts every frame at its default spot, and Yes on Reset theme puts the brass accent back. /vg reset all and /vg theme reset still act at once.
- If it fails, paste: the question's text and /vg errors

### 33.930 Delete and Copy here ask a question; a double click does nothing (H48-6-4; WoW Forever and Retail)

- Do: Make a spare profile with /vg profile new Spare; open /vg → Profiles and double-click Delete on Spare's row, answer No; click Copy here on Spare, answer No; then click Delete and answer Yes. [Client: Forever and Retail.]
- Expect: The double click opens one question (the button label stays Delete, never Sure?), and Enter does not answer it; No keeps Spare and your settings; Yes deletes Spare.
- If it fails, paste: the question's text and /vg errors

### 33.931 An undercut mark is forgotten when the auction house closes (H48-6-51; WoW Forever and Retail)

- Do: At the auction house with one of your auctions undercut, click Check undercuts (the heading says 1 · 1 undercut); close the auction house, then wait 10 minutes or have the undercutting auction sold or cancelled, and open it again. [Client: Forever and Retail.]
- Expect: The heading shows only the count (no undercut), no red flag on the row, and Cancel next undercut is greyed until you press Check undercuts again; the row stays.
- If it fails, paste: the heading text and /vg errors

### 33.932 Import stat weights asks before it replaces weights you set (H48-6-R1; WoW Forever and Retail)

- Do: Set a weight by hand (/vg weights set str 7), then Import stat weights under Town and gear → Gear upgrades, paste a string for your class and press Import, answer No; paste again and answer Yes. Then /vg weights reset and import again. [Client: Forever and Retail.]
- Expect: With weights set by hand a question names the kind and Enter does not answer it; No keeps your weights; Yes replaces them and chat says Imported weights for …; with the kind back on its defaults the import happens at once with no question.
- If it fails, paste: the question's text and /vg errors

### 33.933 The bank you left in a hurry is still remembered (H48-7-51, H48-10-2; WoW Forever)

- Do: With Inventory on, open the bank, shift-click a stack in and press Escape at once. Log on to another character and point at that item. Also sort a full bank and watch for stutter. [Client: Forever. The game must confirm that container reads still answer inside the bank-closed event; treat a failure as a release blocker.]
- Expect: The tooltip lists the first character with (bank N) including the stack you moved, and its other bank items; the bank sort causes no stutter; /vg errors stays empty.
- If it fails, paste: /vg alts <the first character> (the bank list), the item and count moved, and /vg errors

### 33.934 A big auction scan ends smoothly and survives a reload (H48-7-52, H48-10-7; WoW Forever)

- Do: At the auction house on a busy realm, click Scan the auction house and watch to the chat line Auction house scanned; run it again and /reload while the last prices are being recorded. [Client: Forever.]
- Expect: No freeze at the end of the scan; the line appears, the scan line reads Scanned 0 min ago, prices show in item tooltips, and a reload at the end still leaves the scan stamped.
- If it fails, paste: the realm, the item count in the chat line, how long any freeze lasted, and /vg errors

### 33.935 Raid tiles settle as members join (H48-7-55; WoW Forever and Retail)

- Do: Out of combat, with Raid frames on, form a group of 20 to 40 (a raid conversion with several people joining at once) and watch the tiles as members join, as the group converts from party to raid and as it drops back to party. [Client: Forever and Retail.]
- Expect: The tiles settle at the right size and spot within a frame or two after each roster change, with no tile left at the old size and no hitch as many members join; a roster change in combat is fitted when the fight ends.
- If it fails, paste: the group size, a screenshot of the tiles, and /vg errors

### 33.936 The target and focus aura icons still follow the theme after Frame auras is switched off and on (H48-10-1; WoW Forever and Retail)

- Do: With auras on your target, switch Frame auras off and on under /vg → Modules, then change the accent and the Text size. [Client: Forever and Retail.]
- Expect: The target and focus aura icons repaint with the new accent and text size, like the other icons.
- If it fails, paste: a screenshot of the target frame and /vg errors

### 33.937 Upper-case words after /vg filter, craft, prep and ah prices are read (H48-8-2; WoW Forever and Retail)

- Do: Type /vg filter ON, then /vg filter CLEAR and /vg prep BUFFS. [Client: Forever and Retail.]
- Expect: Chat filter on., then Chat filter has no words now., then the buff report, and no usage line.
- If it fails, paste: the three chat lines

### 33.938 The icon inset is placed again after every scale change (H49-31; WoW Forever and Retail)

- Do: set action bar 1's Scale to 1.25 in /vg unlock, lock, then change the UI scale slider, and zoom a screenshot on a button's edge. [Client: Forever and Retail.]
- Expect: the icon sits exactly one pixel inside the button's border at both scales, no soft rim.
- If it fails, paste: the zoomed screenshot and /vg errors

### 33.939 An inset taken while modules build is placed again once the pixel-perfect scale applies at login (H49-R1; WoW Forever and Retail)

- Do: turn on Pixel-perfect scale under General, /reload, and zoom a screenshot on an action button's edge. [Client: Forever and Retail.]
- Expect: the icon sits exactly one pixel inside the border, no soft rim.
- If it fails, paste: the zoomed screenshot and /vg errors

### 33.940 An empower stage mark's width is set where it is placed (H49-34; WoW Retail)

- Do: on Retail as an Evoker, change the UI scale slider, then cast an empowered spell (Fire Breath). [Client: Retail.]
- Expect: the stage marks on the cast bar are two pixels wide, as thick as the bar's border.
- If it fails, paste: a zoomed screenshot and /vg errors

### 33.941 The bar rules and edit box rails follow a chat window's Scale (H49-35; WoW Forever and Retail)

- Do: set the Chat window's Scale to 1.5 in /vg unlock, lock, and zoom a screenshot on the line under the tab bar and the bar down the edit box's left edge. [Client: Forever and Retail.]
- Expect: the line is one pixel thick and the rail two pixels wide, crisp.
- If it fails, paste: the zoomed screenshot and /vg errors

### 33.942 The Filters dialog closes with the auction house (H49-36; WoW Forever and Retail)

- Do: open the auction house, open a shopping list, right-click an item and pick Filters..., then close the auction house with Escape. [Client: Forever and Retail.]
- Expect: the Filters dialog closes with it.
- If it fails, paste: a screenshot if it stays and /vg errors

### 33.943 Your buffs' row count follows a screen or UI scale change (H49-61; WoW Forever and Retail)

- Do: set the UI scale slider so the screen is narrow (under about 1254 units wide), /reload, then raise the UI scale slider back up without reloading. [Client: Forever and Retail.]
- Expect: your buffs wrap at 12 to a row again, with no reload.
- If it fails, paste: a screenshot or the row count and /vg errors

### 33.944 A list entry typed as an item ID takes its name when the game loads the item (H50-31; WoW Forever and Retail)

- Do: on the Lists tab of the auction house, add an item you have never seen by its ID (+ Add), then right-click its row and open Filters. [Client: Forever and Retail.]
- Expect: within a second or two the row shows the item's name and icon and the Filters title names it, without a search.
- If it fails, paste: /vg errors and the item ID

### 33.945 The Gaps card names a chosen item when the game loads it (H50-32; WoW Forever and Retail)

- Do: with the Gaps row on, add an item you have never seen to the Cooldowns page's Gaps card by pasting its link or ID, and leave the page open. [Client: Forever and Retail.]
- Expect: the entry's 'Item 12345' becomes its name within a second or two, without reopening the page.
- If it fails, paste: /vg errors and the item ID

### 33.946 A member's class colour follows when the game delivers it (H50-61; WoW Forever and Retail)

- Do: join a group with someone you have not met this session and open the roster (/vg loot roster). [Client: Forever and Retail.]
- Expect: every name is in its class colour within a second or two without pressing anything.
- If it fails, paste: the roster's lines and /vg errors

### 33.947 A frame or module that comes up inside a situation takes its override at once (H50-62; WoW Forever and Retail)

- Do: record Raid with the meter moved (/vg meter on, drag it, /vg situation record raid, then /vg situation stop), then /vg meter off and /reload. Join a raid group (or force the situation) and type /vg meter on. [Client: Forever and Retail.]
- Expect: the meter is at the Raid spot at once, and back at its own spot when you leave the raid group.
- If it fails, paste: /vg situation and /vg errors

### 33.948 A player's class colour and icon follow when the game delivers the class (H50-63; WoW Forever and Retail)

- Do: target a player you have not met this session (a battleground or a city crowd), at full health. [Client: Forever and Retail.]
- Expect: the target bar is in the player's class colour within a second, not the reaction colour until it takes damage; with the class icon portrait on, the class icon appears too, and a nameplate's bar takes the class colour.
- If it fails, paste: /vg errors and what the bar shows

### 33.949 An item the game has not loaded takes its name on the open card when it arrives (H50-R1; WoW Forever and Retail)

- Do: put an item you carry none of on Keep stocked (/vg stock <id> 2, an item you have not seen this session) and type /vg prep, leave the card open. [Client: Forever and Retail.]
- Expect: the row reads 'item <id>' at first and takes the item's name within a second or two.
- If it fails, paste: the card's rows and /vg errors

### 33.950 With the button-skinning addon loaded, the action button icons keep the skin's placement (H49-G1; WoW Forever and Retail)

- Do: With the button-skinning addon installed and on, pick a skin for Vanguard's Action bars group, /reload, then change the UI scale slider and drag the Scale of bar 1 in /vg unlock. [Client: Forever and Retail.]
- Expect: The button icons stay where the skin puts them at every scale, the same as before the change.
- If it fails, paste: a screenshot of bar 1 and /vg errors

### 33.951 Max, a clicked listing and the per unit toggle end the typing in the box they change (H51-32; WoW Forever and Retail)

- Do: at the auction house drop a stack of 45 on the Sell card, click in Quantity, type 5, then click Max. [Client: Forever and Retail.]
- Expect: the Quantity box reads 45.
- If it fails, paste: the box text and the 'Click Post to list' line and /vg errors

### 33.952 The Add a reserve box closes once a reserve is kept, and takes text with spaces around it (H51-61; WoW Forever and Retail)

- Do: Officer loot, Add a reserve, type ' Cliff Thunderfury' (leading space), click Add. [Client: Forever and Retail.]
- Expect: the reserve is listed and the box closes.
- If it fails, paste: the chat line and /vg errors

### 33.953 Enter in the Buffs to watch box saves the list, as Save does (H51-62; WoW Forever and Retail)

- Do: Options, Healing, type a buff name in Buffs to watch, press Enter, reopen the page. [Client: Forever and Retail.]
- Expect: the name is kept in the box.
- If it fails, paste: the box text and /vg errors

### 33.954 The capitals headings write the German ß as SS [DECIDE] (H52-2; WoW Forever and Retail; German client)

- Do: switch the game to German, open /vg > General and Game windows. [Client: Forever and Retail.]
- Expect: the card headings read GRÖSSE and FENSTERGRÖSSEN in capitals, no lowercase letter.
- If it fails, paste: a screenshot of both cards and /vg errors

### 33.955 A slot that gets an action by a page change in combat takes the mouse at once, from the secure page snippet (H53-31; WoW Forever and Retail)

- Do: on a druid with action bar 1 slot 5 empty in caster form and a spell on slot 5 of cat form, enter combat, shift into cat form, then left-click slot 5 with the mouse. [Client: Forever and Retail.]
- Expect: slot 5 shows its icon and the click casts it, with its tooltip on hover, before the fight ends.
- If it fails, paste: /vg errors

### 33.956 A character that picks a side after starting neutral takes its own record from the neutral home (H53-1; WoW Retail)

- Do: on Retail, make a new Pandaren (neutral), open your bags so Vanguard notes the character, pick Alliance or Horde at level 10, then type /reload and run /vg inventory. [Client: Retail.]
- Expect: the character is listed once, under the new side.
- If it fails, paste: /vg errors

### 33.957 Bar 1 shows in a vehicle, a possess or an override bar on every visibility choice but Hidden [DECIDE] (H53-2; WoW Forever and Retail)

- Do: set action bar 1 to In combat (Action bars page, Bar 1 Visibility), then out of combat take a quest that gives a vehicle or an override bar. [Client: Forever and Retail.]
- Expect: bar 1 is shown with the vehicle's or override bar's abilities, and hides again when you leave. Then set bar 1 to Hidden and repeat. It stays hidden.
- If it fails, paste: /vg errors

### 33.958 With the Calm HUD on, right-click anywhere on your frame or your target's opens its menu (WoW Forever and Retail)

- Do: turn on Calm HUD out of combat (Options > General), target someone, then right-click the middle of your health bar, its number, the power bar and the name, on your frame and on the target's. Do it under Centered, The keep and Standards. [Client: Forever and Retail.]
- Expect: every right-click opens the unit's menu and every left-click targets the unit. With `/fstack` on, the arrow points at Vanguard_player (or Vanguard_target), never at a part inside it. Hovering a dimmed frame still brings it back.
- If it fails, paste: /vg errors, and a screenshot of `/fstack` over the spot that doesn't answer

### 33.959 The buff row is made again when Unit extras starts or stops (H54-31; WoW Forever (Unit extras is Forever only))

- Do: under /vg > Unit frames > Target and focus auras set Target's buffs shown to 16, switch Unit extras off under /vg > Modules (no reload), and target a mob with 12 or more buffs. [Client: Forever (Unit extras is Forever only).]
- Expect: the buff row wraps at the frame's full width, so the first line's last icon reaches the frame's right edge. Then switch Unit extras on under /vg > Modules (out of combat, no reload): the row wraps 48 units short of the right edge, so no icon runs under your threat percent at the frame's top right (10 icons already take 198, more than the 192 left). Switch it off again and the row goes back to the full width.
- If it fails, paste: a screenshot of the target frame after the switch on, and /vg errors

### 33.960 Say a fight-queued start waits for the fight, a failed start needs an off and on (H54-61; WoW Forever and Retail)

- Do: switch Meter on under /vg > Modules while in a fight (a training dummy), type /vg meter in the fight, then leave combat. [Client: Forever and Retail.]
- Expect: chat says Vanguard's meter starts when the fight ends, and the meter panel appears when the fight is over with no reload; the same for /vg weights wizard with Gear upgrades.
- If it fails, paste: the chat line and /vg errors

### 33.961 The open options window re-reads its rows after a typed command (H55-1; WoW Forever and Retail)

- Do: open the options window (/vg) on General and leave it there. Click the chat box, type /vg snap off and press Enter. [Client: Forever and Retail.]
- Expect: the Snap to other frames switch on the open page turns off at once, without changing page.
- If it fails, paste: /vg errors and whether the switch still shows on

### 33.962 A refresh from outside leaves a half-typed buff list alone (H55-1, H55-R1; WoW Forever and Retail)

- Do: turn the Vanguard meter on (Combat tools), start /vg preview 10, then open the options window on Healing. Click into the Buffs to watch box and type a few letters without pressing Enter. With the cursor still in the box, click the meter's title (this refreshes the window without touching the box). [Client: Forever and Retail.]
- Expect: the letters you typed are still in the box. Press Esc to leave the box: the saved list is back the next time the window refreshes (click the meter's title again).
- If it fails, paste: the box text before and after, and /vg errors

### 33.963 A buff switch clicked while the Buffs to watch box has the cursor edits the box's list (H55-G6; WoW Forever and Retail)

- Do: open the options window on Healing. Click into the Buffs to watch box and type "A, B" without pressing Enter. With the cursor still in the box, click one buff switch above it that is currently off, then press Enter. [Client: Forever and Retail.]
- Expect: the box reads "A, B, <that buff's name>" and the cursor stays in it. After Enter the page rebuilds with that switch on, and the list still holds A, B and the buff. Repeat with a switch that is on: the buff leaves the box text and the typed names stay. A switch clicked with the cursor out of the box shows the saved list as before.
- If it fails, paste: the box text before the click, after the click and after Enter, the switch state, and /vg errors

### 33.964 Quest dialog, quest log, mail tools, meter detail, crafting cost, craft queue and group board take the mouse (H57-65; WoW Forever and Retail)

- Do: open the group board (and the quest dialog, quest log, mail tools, meter spell panel, crafting cost panel or craft queue) with an NPC or player behind an empty part of it, and click that empty part. [Client: Forever and Retail.]
- Expect: nothing behind is targeted.
- If it fails, paste: the window and what, if anything, got targeted and /vg errors

### 33.965 A names-only plate has no click area, as the game's own [DECIDE] (H57-63; WoW Forever)

- Do: turn on Names only on friendly plates (Nameplates, Display), stand by a friendly player's name and click on the empty space where its bar would be. [Client: Forever.]
- Expect: it does not target the player's plate area (click the name or the player instead); turn them hostile (duel) and the bar area clicks again.
- If it fails, paste: what the click on the bar area did and /vg errors

### 33.966 A plate's click area follows its name-only state when the fight ends (H57-G1; WoW Forever)

- Do: with Names only on friendly plates on, have a friendly NPC turn hostile mid-fight (or switch Names only off in a fight), end the fight, click the enemy's bar. [Client: Forever.]
- Expect: it targets it.
- If it fails, paste: whether the click targeted and /vg errors

### 33.967 The bag keeps its sections in a fight (bags-in-combat; WoW Forever and Retail)

- Do: with the bag's sections on (Bars and bags), close the bag, start a fight, open the bag with B, loot or use an item while the fight goes on, then click an item to use it and drag one to another slot. [Client: Forever, then Retail.]
- Expect: the bag opens in its sections (QUEST ITEMS, EQUIPMENT and so on), not one plain grid, and stays in them all fight; a looted item lands in its section at once; using and dragging items work as out of a fight; `/vg errors` shows nothing, and no "blocked" or "interface action failed" message appears.
- If it fails, paste: what the bag showed in the fight, any red error text, and /vg errors

### 33.968 A profile name in another alphabet is kept whole (H58-1; WoW Forever and Retail)

- Do: on a German, Russian or Korean client, open Options, Profiles, make a new profile and type a name in your own letters (Jürgen, Рейд or 공격대), then press Enter. Also try a name that ends in a no-break space. [Client: Forever and Retail.]
- Expect: the profile is made and its row shows every letter as typed; a new character's first profile is named after it with its letters kept (Jürgen, not Jrgen); the name with a no-break space at the end is refused.
- If it fails, paste: the profile row text, your client language and /vg errors

### 33.969 A typed decimal comma counts on a comma client (H58-2, H58-63; WoW Forever and Retail)

- Do: on a German or French client, run /vg unlock, right-click a handle, type 87,5 in Scale % and press Enter; then in the upgrade wizard type a weight of 1,5. [Client: Forever and Retail.]
- Expect: the scale takes about 88 % and the weight saves as 1.5. On an English client, 1,200 in an offset box is still refused.
- If it fails, paste: the box text before and after Enter, your client language and /vg errors

### 33.970 Large numbers use the client's own thousands mark (H58-31, H58-62; WoW Forever and Retail)

- Do: on a German or French client, run a price scan at the auction house, and read a quest's XP reward in the quest dialog, the quest log and the tracker. [Client: Forever and Retail.]
- Expect: counts and XP are grouped with the game's own mark (8.412 on German, 8 412 on French), the same as the game's own numbers.
- If it fails, paste: the scan line and the XP text, your client language and /vg errors

### 33.971 The undercut choices show the client's coin letters (H58-32; WoW Forever and Retail)

- Do: on a German or Russian client, open the auction sell card and look at the Undercut by choices. [Client: Forever and Retail.]
- Expect: the copper and silver choices use the same coin letters as the prices on the card.
- If it fails, paste: the row's text, your client language and /vg errors

### 33.972 The group board reads posts in Russian punctuation and in Chinese without spaces (H58-R1, H58-34; WoW Forever)

- Do: on a Russian client have someone post "SFK ищем танка…" in a numbered channel; on a Chinese client "LFM怒焰裂谷缺坦克". [Client: Forever.]
- Expect: the group board lists each post as looking for more, for its dungeon.
- If it fails, paste: the post as typed, the board row or its absence, your client language and /vg errors

### 33.973 Class names in messages are the client's own (H58-61; WoW Forever and Retail)

- Do: on a non-English client, open the talents window and import a talent plan made for another class. [Client: Forever and Retail.]
- Expect: the refusal names that class in your client's language.
- If it fails, paste: the message, your client language and /vg errors

### 33.974 Your heals stay on your own raid tile after the roster shifts (H59-R1; WoW Forever and Retail)

- Do: in a raid with Raid frames on, have someone listed before you in your group leave, then have a healer put a heal over time on you. [Client: Forever and Retail.]
- Expect: the heal over time, the heal prediction and the dispel wash show on your own tile only, not on the tile that took your old place.
- If it fails, paste: which tile showed the heal, a screenshot of both tiles and /vg errors

### 33.975 Closing the talents window leaves other tooltips alone (H60-R1; WoW Forever and Retail)

- Do: with the talents window open, rest the mouse on an action button so its tooltip shows, then close the talents window with its key. [Client: Forever and Retail.]
- Expect: the action button's tooltip stays up; a talent plan tooltip still goes away when the window closes.
- If it fails, paste: what the tooltip did and /vg errors

### 33.976 An imported layout name prints as plain text (H61-1; WoW Forever and Retail)

- Do: import a profile string that names an Edit Mode layout this account does not have. [Client: Forever and Retail.]
- Expect: the chat message names the layout as plain text, with no colour or link in it.
- If it fails, paste: the chat line and /vg errors

### 33.977 Gear upgrades judges two item levels of one item apart (H61-31; WoW Retail)

- Do: with Gear upgrades on, search an armour piece listed at two item levels and open the Upgrades entry. [Client: Retail.]
- Expect: both item levels are judged, and the better upgrade is listed, not only the cheaper one.
- If it fails, paste: the Upgrades rows' names and prices and /vg errors

### 33.978 Quest reward cards link and try on, and stay safe in a fight (H61-62; WoW Forever and Retail)

- Do: open a quest's reward page (or Vanguard's quest log on a quest with rewards) with the chat box open; Shift-click one reward, then Ctrl-click another. Then in a fight Ctrl-click a reward. [Client: Forever and Retail.]
- Expect: Shift-click puts the item link in the chat box and Ctrl-click opens the dressing room, and neither picks a reward. In the fight nothing opens and no "Interface action failed" message shows.
- If it fails, paste: what the chat box holds, any error message and /vg errors

### 33.979 Shift-click on a quest links it while a chat box is open [DECIDE] (H61-61; WoW Forever and Retail)

- Do: open the chat box and Shift-click a watched quest in Vanguard's tracker and a quest in Vanguard's quest log. Close the chat box and Shift-click again. [Client: Forever and Retail.]
- Expect: with the chat box open the quest link goes into it and nothing else changes; with it closed, Shift-click does what it did before (the arrow points, the quest opens or tracks).
- If it fails, paste: the chat box text, what else changed and /vg errors

### 33.980 Shift-click on a tracked achievement or recipe links it (H61-R1; WoW Forever and Retail)

- Do: track an achievement (Retail) and a recipe, open the chat box and Shift-click each title in Vanguard's tracker; close the chat box and Shift-click the recipe. [Client: Forever and Retail.]
- Expect: each link goes into the chat box; with the chat box closed, the recipe opens as before.
- If it fails, paste: the chat box text and /vg errors

### 33.981 Popovers, What's new and the hover-shown tab bar turn back without a blink (H62-2; WoW Forever and Retail)

- Do: run /vg unlock and right-click one handle, then another, then the first again; run /vg whatsnew twice with the window open; with the chat tab bar set to show on hover, let it start to fade and move the mouse back over it. [Client: Forever and Retail.]
- Expect: the popover and What's new refresh without blinking, and the tab bar comes back from where it was, with no flash to empty.
- If it fails, paste: which of the three blinked and /vg errors

### 33.982 Closing the options window twice during its fade plays one close (H62-1; WoW Forever and Retail)

- Do: open the options window and press Escape twice quickly; open it again and click the X twice quickly. [Client: Forever and Retail.]
- Expect: one close sound and one smooth fade each time, with no jump back to full opacity.
- If it fails, paste: what you heard and saw and /vg errors

### 33.983 A cast bar set below full opacity keeps it while it fades (H62-R1; WoW Forever and Retail)

- Do: run /vg unlock, right-click the player cast bar, set Opacity to 50 %, lock, and cast a spell to the end. [Client: Forever and Retail.]
- Expect: the bar stays at half opacity while it shows and fades; it never flashes to full.
- If it fails, paste: what the bar did and /vg errors

### 33.984 A fade playing when a fight starts ends within the combat length (H62-R2; WoW Forever and Retail)

- Do: cast a spell at a mob from out of combat so the cast ends as the fight starts. [Client: Forever and Retail.]
- Expect: the cast bar is gone within a moment (0.15 s), with no slow fade.
- If it fails, paste: what the bar did and /vg errors

### 33.985 The bug log keeps a noted bug, with a screenshot, across a reload (WoW Forever and Retail)

- Do: point the mouse at the minimap and type `/vg bug smoke test`. Open /vg, Feedback, the Bug log tab, and click Open the bug log. Close it, type `/reload`, and click Open the bug log again. Then start a fight and type `/vg bug in a fight`. [Client: Forever and Retail.]
- Expect: chat says `Bug noted, with a screenshot. The log is saved when you log out or reload.`, the game takes a screenshot (a new file in its Screenshots folder), and nothing hitches. The window's last entry reads `mark  x1`, the time, the Vanguard version, your character and realm, your zone, `none` (or the instance kind) and `out of a fight`, with `smoke test` under it, and it is still there after the reload. The note typed in a fight says `in a fight`, and neither note raises an "Interface action failed because of an AddOn" message. [Needs in game: that Screenshot and GetMouseFoci answer an addon on both clients, in and out of a fight.]
- If it fails, paste: what chat said, whether a screenshot appeared, and /vg errors

### 33.986 The bug log takes an error by itself, and Clear empties it (WoW Forever and Retail)

- Do: on the Bug log tab switch Screenshot each new error on. Type `/run Vanguard.RegisterSkin("Smoke test", function() error("smoke test") end)`, which makes an error Vanguard catches. Click Open the bug log, then Clear the bug log..., answer No, click it again and answer Clear. Switch Screenshot each new error off again and `/reload`. [Client: Forever and Retail.]
- Expect: chat prints the error once, and the window's last entry is `error  x1` with `skin for Smoke test: ... smoke test` under it, without typing anything more; the game took one screenshot when it happened. No leaves the log as it was; Clear empties it and chat says `Bug log cleared.`; the error is still in `/vg errors` until the reload.
- If it fails, paste: the Open the bug log text and /vg errors

### 33.987 The talking head and the Cooldown Manager rows stay on Vanguard's spots in a fight (H63-1-31, H63-2-31; WoW Forever and Retail)

- Do: with the Cooldown Manager on and Combat tools, Talking head (reload) on Vanguard look, top left, start a fight and let a talking head play, or cast with the game's cast bar showing. Then paste `/run local _, r = EssentialCooldownViewer:GetPoint(1) print(issecretvalue(r) and "secret" or r and r:GetName(), TalkingHeadFrame:IsProtected())`. [Client: Forever and Retail.]
- Expect: the head and the cooldown rows stay on Vanguard's spots during the fight, a shrunk row keeps its size, and there is no "Interface action failed because of an AddOn" message. [Needs in game: all of it; the game lays these frames out again whenever one of them shows.]
- If it fails, paste: the /run line's output and /vg errors

### 33.988 A moved window opens on your spot in a fight (H63-1-61; WoW Forever and Retail)

- Do: move the character pane out of a fight, start a fight and open the character pane. Try to drag it. Then paste `/dump CharacterFrame:IsProtected(), PlayerSpellsFrame and PlayerSpellsFrame:IsProtected()`. [Client: Forever and Retail.]
- Expect: the pane opens on your spot, not the game's. Dragging it in the fight does nothing, and works again after the fight. The spellbook and talents window goes back at once too unless the /dump's second value is true; then it waits for the fight to end. [Needs in game: that no "Interface action failed because of an AddOn" message shows.]
- If it fails, paste: the /dump line's output and /vg errors

### 33.989 After a reload in a fight only Vanguard's cast bar shows (H63-1-33; WoW Forever and Retail)

- Do: start a long cast in a fight, `/reload` during it, then cast again in the same fight. Then paste `/dump PlayerCastingBarFrame and PlayerCastingBarFrame:IsEventRegistered('UNIT_SPELLCAST_START'), PlayerCastingBarFrame and PlayerCastingBarFrame:IsShown()`. [Client: Forever and Retail.]
- Expect: only Vanguard's cast bar shows for the new cast. The game's bar from before the reload finishes and fades by itself. [Needs in game: that the game's bar fades by itself.]
- If it fails, paste: the /dump line's output and /vg errors

### 33.990 Calm HUD switched in a battleground raises no error (H63-2-1; WoW Forever and Retail)

- Do: in a battleground between fights, open /vg, General, and switch "Calm HUD out of combat" off and on. [Client: Forever and Retail.]
- Expect: your buffs dim with the rest of the HUD and wake when the mouse is over them, and `/vg errors` has no new line.
- If it fails, paste: /vg errors

### 33.991 Aura icon size changed in a battleground raises no error (H63-2-2; WoW Forever and Retail)

- Do: in a battleground between fights, with a target that has debuffs, open /vg, Unit frames, and move Aura icon size one step. [Client: Forever and Retail.]
- Expect: the icons change size (at once, or when the game lets go of them) and `/vg errors` has no new line.
- If it fails, paste: /vg errors

### 33.992 A talking head set to Hidden does not play in a fight (H63-4-R1; WoW Forever and Retail)

- Do: set Combat tools, Talking head (reload) to Hidden and `/reload`. In a fight with an extra action button showing, let a talking head play. Then set it back to Vanguard look, top left, `/reload`, and let one play. [Client: Forever and Retail.]
- Expect: with Hidden, no head and no voice, and no "Interface action failed because of an AddOn" message. Set back, the head and its voice are back. [Needs in game: all of it.]
- If it fails, paste: /vg errors

### 33.993 Hover keys keep working on the tile under the mouse after a talent swap (H63-5-31; WoW Forever and Retail)

- Do: give a hover key a heal on the Click casting page (Q, say). Rest the mouse on a raid tile, swap talent group (Forever) or change spec (Retail) without moving the mouse, then press the key. [Client: Forever and Retail.]
- Expect: the heal is cast on that tile's unit without moving the mouse off the tile and back.
- If it fails, paste: whether it cast before you moved the mouse, and /vg errors

### 33.994 Raid tile icons keep their place when the raid grows past 10 (H63-5-1; WoW Forever and Retail)

- Do: in a raid of 10 or fewer, `/reload`. Let the raid grow past 10 and look at a tile that has a crowd-control effect and missing health. [Client: Forever and Retail.]
- Expect: the small right-edge icon sits under the missing-health number, not over it.
- If it fails, paste: a screenshot of the tile

### 33.995 Edit Mode opened in a fight with the talking head Hidden blocks nothing (H63-5-91; WoW Forever and Retail)

- Do: set Combat tools, Talking head (reload) to Hidden, `/reload`, and tick Edit Mode's Talking Head box. In a fight with an extra action button up, open Edit Mode, close it, and end the fight. [Client: Forever and Retail.]
- Expect: no "Interface action failed because of an AddOn" message. The head's placeholder may show until the fight ends, and after it the extra action button sits where it did. [Needs in game: whether the game lets Edit Mode open in a fight at all.]
- If it fails, paste: /vg errors

### 33.996 Raid tiles keep their icons in the fight after the raid passes 10 or 25 (H63-6-R1; WoW Forever and Retail)

- Do: in a raid of 25 on trash, have a 26th player join during a fight, and pull the next pack as that fight ends (or: a raid of 10, and an 11th joins during a fight). [Client: Forever and Retail.]
- Expect: every tile keeps its debuff icons, its dispel highlight and your HoTs through the second fight, and the small right-edge icon sits under the missing-health number.
- If it fails, paste: /vg frame Vanguard_RaidUnitButton12, and which tile showed a debuffed player without icons

### 33.997 Key setup's Apply shows a spell trained while Ready was open (H63-7-1; WoW Forever)

- Do: at a trainer, open key setup and go on to Ready. With it open, train a spell your class layout gives a key, then press Apply. [Client: Forever.]
- Expect: chat says your bars or keys changed and nothing is changed yet. The list now shows the new spell, ticked. A second Apply puts it on its key.
- If it fails, paste: /vg errors

### 33.998 Undo setup after a profile reset during setup puts back the profile from before setup (H63-8-31; WoW Forever and Retail)

- Do: `/vg setup`, pick Centered: damage, Next. With setup still open, `/vg profile reset` and Reset. Back in setup: All set, Undo setup, Yes, then `/reload`. [Client: Forever and Retail.]
- Expect: chat named a second backup for the reset's copy ("<your profile> backup 2"), and your nameplate and raid frame settings are the ones from before setup.
- If it fails, paste: /dump VanguardDB.backupOf

### 33.999 Max at a merchant buys what its line says (H63-8-61; WoW Forever and Retail)

- Do: at a merchant with few coins, shift-click a stackable item so the quantity window opens. With it open, sell an item from your bags by right-click, and look at the Max line, then click Max. [Client: Forever and Retail.]
- Expect: the Max line follows your gold, and Max buys the count the line shows. If the count changed between the line and the click, nothing is bought and chat says so.
- If it fails, paste: the Max line's text and what was bought

### 33.1000 The Posting card shows the auction length it posts for (H63-8-R2; WoW Forever and Retail)

- Do: with Auction length on Last used, drop an item on Vanguard's Posting card, open the game's Sell tab, pick 48 Hours, and come back to Posting. [Client: Forever and Retail.]
- Expect: the card shows 48 Hours and its deposit before Post is pressed, and Post posts at the price on the Your price line.
- If it fails, paste: the card's length and deposit lines, and /vg errors

### 33.1001 In a fight a talk handed to the game's quest window shows in one window (H64-q-1, H64-G1; WoW Forever and Retail)

- Do: set Hold a key to open the game's windows to Shift (under Quests in the options window). Pull a mob next to a quest giver and, still in the fight, hold Shift and right-click the quest giver. Then, out of combat, hold Shift and right-click a quest giver so the game's quest window opens, pull a mob, close the talk in the fight (Escape) and right-click another quest giver; finish the fight. [Client: Forever and Retail.]
- Expect: in the fight the quest shows in Vanguard's dialog and the talk stays open, with no 'Interface action blocked' line. At no time do Vanguard's dialog and a game quest or gossip window both show; after the fight one window shows the talk you are in. Out of combat, Shift and right-click opens the game's own quest window as before.
- If it fails, paste: which windows showed, and /vg errors

### 33.1002 A quest log reward item after a currency choice links its own item (H64-q-2; WoW Retail)

- Do: open a quest in Vanguard's quest log whose reward choices hold a currency followed by an item, and Shift-click the item card after the currency with a chat box open. [Client: Retail.]
- Expect: the chat box gets that card's own item link, and Ctrl-click tries that item on.
- If it fails, paste: the link that appeared and the card's item name

### 33.1003 An item opened from Lists stays on the game's Buy tab while the list search runs (H64-a-1; WoW Forever and Retail)

- Do: at the auction house make a list of five common herbs, click Search list, and at once click the first row that shows a price. Stay on the game's Buy tab for 10 seconds, click the herb's row so its buy page opens, wait there 5 seconds and press Back. Then click Vanguard's Lists tab. [Client: Forever and Retail.]
- Expect: the Buy tab and its buy page keep showing that herb the whole time, and Back returns to that herb's list; back on Lists the list search goes on and finishes.
- If it fails, paste: the item names the Buy tab showed, and /vg errors

### 33.1004 A moved window stays put when the game refuses to open another (H64-w-1; WoW Forever and Retail)

- Do: drag the character pane to a new spot and leave it open, open the social window, run `/run FriendsFrame:Hide()`, then, dead or a ghost, run `/run ShowUIPanel(DressUpFrame)`. [Client: Forever and Retail.]
- Expect: the character pane stays on your spot.
- If it fails, paste: where the pane went, and /vg errors

### 33.1005 A partly enabled add-on shows a grey check in the add-on list (H64-s-1; WoW Forever and Retail)

- Do: with an add-on enabled for this character only, open the add-on list and pick All characters in its dropdown. [Client: Forever and Retail.]
- Expect: that add-on's check is grey, an add-on enabled everywhere has the brass check, and the grey stays while the mouse moves over it.
- If it fails, paste: a screenshot of the two rows

### 33.1006 A partly ticked dungeon group shows a grey mark in the group finder listing (H64-s-R1; WoW Forever)

- Do: open the group finder's listing page, pick a category, open a dungeon group with several dungeons and tick one of them. [Client: Forever.]
- Expect: the group's box shows a grey mark; a fully ticked group shows the brass check.
- If it fails, paste: a screenshot of the group rows

### 33.1007 A mouse click on a Vanguard bar acts on release, and a drag uses nothing (H65-b-1; WoW Forever and Retail)

- Do: out of combat, with the game's Cast action keybinds on key down on and Lock buttons on, put a Hearthstone and a stack of water on bar 1 and Shift-drag each to another bar 1 slot. Click a spell on bar 1 with the mouse and slide off before letting go; click it again and let go on it; then press that spell's key. In a fight, press a few keys on Vanguard's bars. [Client: Forever and Retail.]
- Expect: nothing is cast or used while dragging and both items move; the slid-off press casts nothing; a mouse click casts when you let go; the key casts as it goes down, in and out of a fight. A flyout (a mage's Teleport) opens when you let go of the mouse.
- If it fails, paste: what was cast or used, `/dump GetCVar("ActionButtonUseKeyDown")` and /vg errors

### 33.1008 Decline group invites from strangers declines on Retail (H65-g-1; WoW Retail)

- Do: on Retail, switch Decline group invites from strangers on (Game windows, Quiet the game). Have a character who is not your friend, Battle.net friend or guildmate, and whom you have not whispered, invite you. Then have a friend invite you. [Client: Retail.]
- Expect: the stranger's invite is declined at once and chat says "Declined a group invite from <name>."; the friend's invite stays up.
- If it fails, paste: the chat line, or say the stranger's invite popup stayed up

### 33.1009 A profile switch during setup starts setup over on the new profile (H65-o-2, H65-G1, H65-CR-1, H65-CR-2; WoW Forever and Retail)

- Do: on a character with two profiles, open the setup guide, tick Reduce motion on the Comfort step and press Next. Switch to the other profile from the options window's header, finish setup with Done, then look at the profile list. [Client: Forever and Retail.]
- Expect: chat says setup starts over on the other profile; the first profile keeps Reduce motion and its backup profile from before setup is still in the list; the other profile's Reduce motion is as it was unless you ticked it after the switch; Done offers no reload if you changed nothing after the switch.
- If it fails, paste: the chat lines, the profile list, and `/dump VanguardDB.profiles["<other>"].theme.reduceMotion`

### 33.1010 A meter spell panel opened in a fight fills when the fight ends (H65-m-1; WoW Forever and Retail)

- Do: in a fight, click your own line on the Vanguard meter so its spell panel opens; let the fight end and wait two seconds. In another fight, open another player's line. [Client: Forever and Retail.]
- Expect: your own panel fills with your spells without closing and opening it again; another player's panel opened in the fight closes when the fight ends.
- If it fails, paste: what each panel showed, and /vg errors

### 33.1011 Hidden power shows the format picked (H65-u-3, H65-CR-5; WoW Forever and Retail)

- Do: under Unit frames set Show power as to Percent, enter a dungeon and target a caster in the pull; then set it to Missing and look again. [Client: Forever and Retail.]
- Expect: in the fight the target's power reads as a percent ("42%"), then as the missing amount; out of the fight Missing reads as before.
- If it fails, paste: a screenshot of the target frame and /vg errors

### 33.1012 The soft-target icon over a plate is the gamepad one (H65-p-2; WoW Retail 12.1.7)

- Do: on Retail 12.1.7 with a gamepad connected and soft target icons on for enemies, face a hostile mob until it is your soft enemy, with Vanguard's nameplates on; then switch the Nameplates module off and face it again. [Client: Retail.]
- Expect: the icon over Vanguard's plate is the same gamepad icon the game draws over its own plate.
- If it fails, paste: a screenshot of each

### 33.1013 The reagent bag's window follows a group search (H65-b-2; WoW Retail)

- Do: on Retail with the combined bag on, put a reagent that sits in the reagent bag into a new group with the bag's Groups button, open the bags and the reagent bag, then pick that group under Filter. [Client: Retail.]
- Expect: the reagent bag's button on the bag bar is lit and the reagent's own slot in the reagent bag window is lit; other reagents are dimmed.
- If it fails, paste: a screenshot of the bags and /vg errors

### 33.1014 The pet cast bar keeps its end flash for the same pet (H65-u-1, H65-CR-4; WoW Forever)

- Do: on a warlock with the Imp out, target a mob and stop the Imp's Firebolt mid-cast (move it or use Stop attack); then do it again and at once dismiss and summon the Imp. Also target a casting mob, let its cast be interrupted and change target at once to a mob that is not casting. [Client: Forever.]
- Expect: the pet cast bar's red Interrupted flash runs its full fade when the pet stays, and is gone at once when the pet is summoned again; the new target's cast bar shows no flash from the old target.
- If it fails, paste: a short clip or two screenshots, and /vg errors

### 33.1015 The Standards banners' dress and name plate (WoW Forever and Retail)

- Do: `/vg` → General → HUD layout → Where the frames stand: Standards. Target yourself, then a mob with a long name (Hatecrest Myrmidon), then a player with several buffs and Timer numbers on the icons on; target an elite; put a raid target icon on your target; switch the HUD look to Hairline and back to Shield; switch to Centered and back. [Client: Forever and Retail.]
- Expect: over each of the two big banners the level and the name read as one centred line on a dark plate pointed at both ends, with a dim brass line inside its border; the text is a size larger than the percent; the long name is whole, and the plate is as wide as it. Each banner hangs from a brass crossbar with a diamond at each end; under each diamond of the big banners a short cord with a small diamond; the top of the cloth is a darker band holding the percent, a brass line under it; a second brass line with a stud crosses just over the hem, and a small diamond caps the hem's point from inside, clear of the debuffs under your target's banner. The small banners have a short crossbar with small diamonds and nothing else. The target's buffs stand over the plate, clear of the name; the raid target icon stands beside the plate's outer end (the right, on the target); an elite's diamond sits on the crossbar's inner (left) diamond. Under Hairline the plate is gone and the line stands outlined; the trim stays. On Centered none of it shows. [Needs in-game check: the plate's points and the diamonds on whole pixels at your UI scale; the cords and the brass lines one pixel wide; the trim dims with the frames under the Calm HUD.]
- If it fails, paste: a screenshot of both banners (zoomed if you can), the UI scale, which look, and `/vg errors`

### 33.1016 The in-combat badge (WoW Forever and Retail)

- Do: under Standards, attack a mob and look beside your name plate; then switch to Centered (out of combat) and attack again; untick the in-combat mark under `/vg` → Unit frames and attack once more. [Client: Forever and Retail.]
- Expect: under Standards a round badge appears beside the inner end of your name plate (the end toward your character) the moment the fight starts and goes when it ends: white crossed swords on a dark disc inside a vermilion ring, clearly larger than the old swords; your banner's edge turns vermilion as before. On Centered the same badge, a little smaller, sits on your frame's top-right corner, and your health text does not move when it shows. With the switch off, no badge and no vermilion edge. [Needs in-game check: the badge's ring reads as a ring at your UI scale; nothing your class adds over your frame (combo points, totems) lies on the badge.]
- If it fails, paste: a screenshot of your frame in a fight under each layout, and `/vg errors`

### 33.1017 The chat keeps its corner under The keep (WoW Forever and Retail)

- Do: with Vanguard's chat placement on and the chat never dragged, `/vg` → General → HUD layout → Where the frames stand: The keep; then Chat → Chat window size: Larger and back to Default; then switch to Centered. [Client: Forever and Retail.]
- Expect: on a wide screen (2560 x 1440 at the setup's pixel-true scale) the chat stays in the bottom-left corner when The keep comes in, clear of the wall's left end; at Larger, if it would reach the wall, it moves up over the wall's left end, and at Default it goes back to the corner. On a 1920-wide UI it stands over the wall's left end as before. Centered leaves it in the corner. [Needs in-game check: the chat's side buttons and typing box clear the wall at your UI scale.]
- If it fails, paste: a screenshot with the chat and the wall, your resolution and UI scale, and `/vg errors`

### 33.1018 The heraldic dress on your frame and your target's (WoW Forever and Retail)

- Do: under Centered with the Shield look, target a mob with a long name (Hatecrest Myrmidon), then an elite with a raid target icon on it; attack it; then switch the HUD look to Plain, Hairline and Tabs and back to Shield, and turn the Versus deck on and off. [Client: Forever and Retail.]
- Expect: over your frame and your target's the level and name read as one centred line on a dark plate pointed at both ends; a brass bar with a diamond at each end runs along each frame's top, a short cord and small diamond hanging from each; the inner end of each frame (toward your character) is a darker band holding the health percent, a thin brass line at its edge; a brass line runs over the power bar and a small diamond sits in the shield's point. The long name is cut short of the frame's ends. The elite's diamond sits on the crossbar's inner diamond, the raid target icon beside the plate's outer end, your in-combat badge beside your plate toward your character. Your totem or combo-point row and the target's buffs stand above the plate. Under Plain the dress stays on the square frames; under Hairline and Tabs it goes and the name returns to its old place; the Versus deck takes it off and gives it back. [Needs in-game check: the plate does not touch your target's cast bar above it; the band widens with Health as Both.]
- If it fails, paste: a screenshot of both frames in each look, and `/vg errors`

### 33.1019 The keep's wall trim (WoW Forever and Retail)

- Do: `/vg` → General → HUD layout → Where the frames stand: The keep. Then `/vg unlock`, drag your cast bar away and back with Reset. [Client: Forever and Retail.]
- Expect: the wall carries square merlons along its parapet on both sides of the gatehouse (none on it), a slightly lighter tower at each end rising a little over the parapet with a brass cap and a diamond on top, and four small brass studs along its foot. With the cast bar dragged away the gatehouse goes and merlons run along that stretch too; reset, they step aside for the gatehouse again. Your frame and your target's wear the heraldic dress (33.1018) on the wall. [Needs in-game check: the merlons and studs on whole pixels at your UI scale; nothing of the trim covers the chat when it stands over the wall's left end.]
- If it fails, paste: a screenshot of the whole wall, your resolution and UI scale, and `/vg errors`

### 33.1020 Calm HUD raises no secret-value error (WoW Forever and Retail)

- Do: `/vg` → Feedback → Bug log → Clear the bug log. `/vg` → General → Calm HUD: switch it on, with every part on Dim or Hide (the XP bars on Hide). `/reload`, play out of combat a few minutes, pull a mob and finish it, then point at your frame, your buffs and the action bars. [Client: Forever and Retail.]
- Expect: no "attempt to compare a secret boolean value" error in `/vg errors` or the bug log; the parts still dim, come back under the mouse and in the fight, and a right-click anywhere on your frame or your target's still opens its menu. [Needs in-game check: which frame the client held the mouse secret on was never seen; a part it holds that way no longer lights up under the mouse on its own, only through the frame around it.]
- If it fails, paste: `/vg errors` and the bug log's newest entry

### 33.1021 The vendor window reads as one window (WoW Forever and Retail)

- Do: talk to any vendor, page through the list, click Buyback and back to Merchant. [Client: Forever and Retail.]
- Expect: the Merchant and Buyback tabs hang just under the window's bottom edge, their tops on its line (not half inside the window), both labels at the same height whichever is picked; the money line sits on the window under the list with no box of its own; the item list's well has no black line round it (only the window has one); common (white) items have the plain dark frame, green and better items their colour. [Needs in-game check: the tabs' exact spot was worked out from the game's anchors, never seen.]
- If it fails, paste: a screenshot of the whole vendor window and `/vg errors`

### 33.1022 The character window's stats and model buttons (WoW Forever and Retail)

- Do: press C, look at the stats column and the buttons over the model; open Reputation and Skills. [Client: Forever and Retail.]
- Expect: the stat groups (General, Primary Attributes, Weapons...) are headed by small grey capitals with no box round each heading; the zoom and turn buttons over the model are flat Vanguard buttons with their icons, not the game's round gold ones, and still zoom and turn; the model's well and the lists' wells have no black line round them. [Needs in-game check: the headings in capitals were never seen on the game's stat pane.]
- If it fails, paste: a screenshot of the window and `/vg errors`

### 33.1023 High contrast keeps its well lines (WoW Forever and Retail)

- Do: `/vg variant contrast`, open the vendor or the character window, then `/vg variant default`. [Client: Forever and Retail.]
- Expect: under High contrast each well inside the window has a visible grey line round it; back on Slate and brass the line is gone again at once.
- If it fails, paste: a screenshot under High contrast and `/vg errors`

### 33.1024 Posting the last stack raises no icon error (WoW Forever and Retail)

- Do: `/vg` → Feedback → Bug log → Clear the bug log. At the auction house, on Posting, click a stack in your bags (all you have of that item), set Quantity and Stack to Max and click Post; wait for "Auction created.". Then put an item on the card and, before posting, sell or move every copy of it out of your bags. [Client: Forever and Retail.]
- Expect: no "C_Item.GetItemIcon(itemLocation)" error in chat, `/vg errors` or the bug log; once the last copy has left the bags the card still shows the item's icon and the guide says it isn't in your bags now.
- If it fails, paste: `/vg errors` and the bug log's newest entry

### 33.1025 Bags and the vendor read as one window each (WoW Forever and Retail)

- Do: open the combined bag (with a currency ticked Show on backpack, where the client allows it), then a vendor; Shift-click an item for sale; on Retail pick the vendor's class filter. [Client: Forever and Retail.]
- Expect: the bag's money line sits on the window's panel with no dark box, the tracked currency line has no gold-edged box, and the search box is as tall as Filter, Groups and Sort beside it; the vendor's selected tab is in the window's colour with an accent line along its foot, not a lighter box of its own; the Stack and Max drawer continues the quantity window's panel (same sides, one bottom edge); the Retail class filter keeps the theme's arrow.
- If it fails, paste: a screenshot of the bag and of the vendor with the drawer open, and `/vg errors`

### 33.1026 The character window's wells and the item flyout (WoW Forever and Retail)

- Do: press C; hold Alt over an equipment slot; on Retail open Reputation, click a faction, then Currency and its options; then `/vg variant contrast`, look between the model and the stats, and `/vg variant default`. [Client: Forever and Retail.]
- Expect: the item level sits on the stats well with no box; under High contrast a single line (never a double-thick one) runs between the model and the right column; the flyout has even room round its items and its page bar is the grid's width a small gap under it; on Retail the pane's two wells meet with no strip between them and the faction and currency boxes keep the window's edge unbroken.
- If it fails, paste: a screenshot of the window (and the flyout) and `/vg errors`

### 33.1027 Mail, trade, guild bank and tabard money lines (WoW Forever and Retail)

- Do: open the mailbox (with Find mail on), a letter and Send Mail; trade with a player and add an enchant; open the guild bank; open a guild tabard vendor. [Client: Forever and Retail.]
- Expect: every money, postage and cost line sits on the window's panel with no dark box; the mail and guild bank bottom tabs hang under the window's bottom edge, not half inside it; the Find mail panel's top is level with the mail window panel's; the trade window's item and enchant wells keep one even gap; the guild bank's seven columns sit in one recess; the tabard's turn buttons are flat arrow tiles side by side.
- If it fails, paste: a screenshot of each window that looks wrong and `/vg errors`

### 33.1028 The auction house tabs and filters (WoW Forever and Retail)

- Do: open the auction house; visit Buy, Sell (an item, then a commodity), Auctions, Lists and Posting; set a filter in the filter dropdown; open a profession with the window on the right of the screen. [Client: Forever and Retail.]
- Expect: the money line sits on the panel with no box; wells side by side keep one even gutter and level tops; the Lists and Posting cards are recesses like the Buy list, not raised bordered boxes; the filter's clear cross is the theme's cross on a tile beside the button, not the game's red cross across its corner; the crafting panel's top is level with the profession window's panel and clears its edge.
- If it fails, paste: a screenshot of the tab that looks wrong and `/vg errors`

### 33.1029 Collections, dressing rooms, spellbook and flight map (WoW Forever and Retail)

- Do: open the mount, pet and toy journals (pick a pet); open the dressing room and the side dressing room beside a vendor; open the spellbook; open the flight map at a flight master. [Client: Forever and Retail.]
- Expect: the Total lines sit on the panel with no plate; the mount equipment well keeps an even gap from the display well; the pet card and battle slots show no game art; the dressing room's side panels stand beside the window, not across its edge, and the side dressing room's close cross sits on the panel clear of the model's recess; the spellbook is centred in its window with its tabs and search box in place; the flight map has one hard edge, the panel's.
- If it fails, paste: a screenshot of the window that looks wrong and `/vg errors`

### 33.1030 Guild and friends windows (WoW Forever and Retail)

- Do: open the guild window on Chat, then Roster, then News (hover a boss kill); minimise the chat view; open the friends window (O), its Raid and Recruit a Friend tabs, and the ignore list. [Client: Forever and Retail.]
- Expect: no black frame round the community list, the chat or the member list, and no line across the column headers; the community list is one even recess top to bottom; the message box sits wholly inside the chat recess, its text centred; the boss pop-out is one panel; the friends window's side tabs hang off the panel's right edge like the character pane's, and the ignore list's panel sits beside them; raid groups and the reward card are recesses with no outline.
- If it fails, paste: a screenshot of the window and `/vg errors`

### 33.1031 Map, game options, chat settings, calendar and Legacy (WoW Forever and Retail)

- Do: open the world map (M) and its quest panel, click a quest; Esc → Options and search a setting; right-click a chat tab → Settings; open the calendar and click an event; on Forever open the Legacy window's Challenges and tree pages and the group finder's Browse page; on Retail click the quest panel's three side tabs; repeat the map and calendar under `/vg variant contrast`. [Client: Forever and Retail.]
- Expect: the map's breadcrumb strip and the options and chat settings lists are recesses with no black outline, the chat settings show no doubled line between their two areas, and the options search box ends over the list's right edge (and still searches); the calendar's days are tiles with even thin gutters, room round the grid on every side, and its dialogs open beside it without covering it; Legacy's two panes keep a small gutter and level tops and the points crest has no box; the group finder list has even room and its side tabs share one line with the window's edge; under High contrast one line tops the quest details.
- If it fails, paste: a screenshot of the window that looks wrong and `/vg errors`

### 33.1032 Vanguard's own windows: options, setup, dialogs, popover (WoW Forever and Retail)

- Do: type `/vg` and visit Feedback, Modules and a page whose tabs wrap; set Corners to Rounded and Panel texture to Fine grain, then the Classic look, then back; `/vg export`; `/vg feedback` and click into a box; `/vg unlock` and right-click Player; `/vg setup` to Comfort. [Client: Forever and Retail.]
- Expect: one thin line between a tab and its card; on a strip of two or more lines no tab is a box, the shown one has an accent line; with Rounded corners the header and footer bars meet the sides straight, the search box rounds like the profile dropdown and the grain reaches the border; under Classic the window's left edge is one even line; the export box keeps its border while its text scrolls and Close sits at its right edge; the feedback boxes end on one right edge and the long box's border turns the accent when typing; the popover's fields and Done end on one right edge; setup's captions start on one left edge.
- If it fails, paste: a screenshot of the window and `/vg errors`

### 33.1033 HUD pieces: cast bars, tooltip, meter, menu strip, chat buttons, minimap (WoW Forever and Retail)

- Do: with the Shield look, cast a spell and target an enemy caster with nameplates on; hover a creature; open the damage meter after a fight; look at the menu strip's bag tiles (Retail) and the chat button rail; set a custom UI scale; on a druid, shift to cat or bear; show bar 2 with fewer buttons than bar 1, and bars 4 and 5. [Client: Forever and Retail.]
- Expect: the cast bar's fill stops at the cut corners and the plate cast bar's ends show one clean angle; the tooltip's health bar sits against its bottom edge, its width, with one border; the meter's rows have even margins and its buttons sit in like the title; glyphs on the menu strip and chat rail are in the theme's text colour, no gold game art; the minimap's border is even on all four sides; the druid mana strip sits inside the frame's point under Shield and flush under Rimmed; no bar's backing plate edge is drawn across another bar.
- If it fails, paste: a screenshot of the piece and `/vg errors`

### 33.1034 The Keep layout's wall and gatehouse (WoW Forever and Retail)

- Do: pick the Keep layout with the Shield look and cast a spell. [Client: Forever and Retail.]
- Expect: the gatehouse joins the wall with no notches and no line across its foot, the wall's bottom edge runs unbroken under both towers, and the spell icon sits inside the gatehouse with the same margin as the right end.
- If it fails, paste: a screenshot of the bottom of the screen and `/vg errors`

### 33.1035 Retail-only windows (Retail)

- Do: open the bank's warband tab, the crafting orders window and a crafting order, a profession's recipe list, the Adventure Guide (click into a dungeon), and the Raid Finder. [Client: Retail.]
- Expect: the warband and crafting orders gold sit on the panel with no box; the recipe list and form, and an order's info and details, keep one even gap; the orders list stops short of the window's edges; recipe categories are theme rows; the Adventure Guide's breadcrumb bar is flat with theme crumbs like the world map's; the Raid Finder's two wells share their edges.
- If it fails, paste: a screenshot of the window that looks wrong and `/vg errors`

### 33.1036 Small windows and Vanguard panels (WoW Forever and Retail)

- Do: `/stopwatch`; `/macro` and pick a macro; on Forever finish a battleground and open the scoreboard; open Keep stocked, Click casting, Find mail, Your keys (Forever) and a quest dialog; follow a quest with an item; scroll the group board and the quest log details; in a dungeon with something short, look at Instance prep. [Client: Forever and Retail.]
- Expect: the stopwatch's play and reset are two tiles with a gap; the macro text field has a thin border; the scoreboard has even side margins with the close cross clear of the table; buttons beside a box or dropdown are as tall as it; Your keys' None, Shift, Ctrl and Alt are flat tabs level with the dropdown; icons and the quest portrait have no dark ring; the tracker's item button clears the quest's accent line; scroll lines end on the window's padding line; Buy list is level with the card's close button.
- If it fails, paste: a screenshot of what looks wrong and `/vg errors`

### 33.1037 A reload in a fight keeps the profile's Edit Mode layout (WoW Forever and Retail)

- Do: give a second profile its own Edit Mode layout (switch to it under `/vg` → Profiles, pick a layout in Edit Mode), switch back to your usual profile and `/reload`. Then pick the second profile again, start a fight (a training dummy), `/reload` twice while still in the fight, and leave the fight. [Client: Forever and Retail.]
- Expect: when the fight ends, Edit Mode switches to the second profile's layout and chat says "Edit Mode layout …, from profile …".
- If it fails, paste: `/dump VanguardCharDB.editModeProfile`, `/dump C_EditMode.GetLayouts().activeLayout` and `/vg errors`

### 33.1038 A Layout string's or Copy here's Edit Mode layout is used at the next reload (WoW Forever and Retail)

- Do: on a profile on one Edit Mode layout, use Copy here from a profile that names another layout this account has (or import a Layout string that names one), then `/reload`. Then do it once more, but before reloading pick a third layout in Edit Mode yourself, and `/reload`. [Client: Forever and Retail.]
- Expect: the first reload switches Edit Mode to the brought layout; the second keeps the layout you picked yourself.
- If it fails, paste: `/dump VanguardCharDB.editModeProfile` before each reload and `/vg errors`

### 33.1039 The keep with the bag and menu bar nudged inside the corner (WoW Forever and Retail)

- Do: on a screen just too narrow for The keep (it shows Centered), unlock, drag the bag and menu bar a little to the left without leaving the bottom right corner, and Save and lock. Then drag it up the right side well above the wall and Save and lock. [Client: Forever and Retail.]
- Expect: nudged in the corner, the frames stay in their Centered spots with no wall; moved up the side, the keep can hold again if the screen is wide enough for it without the bar.
- If it fails, paste: a screenshot, your screen size and UI scale, `/dump Vanguard_Keep and Vanguard_Keep:IsShown()` and `/vg errors`

### 33.1040 The bank in one piece (WoW Forever and Retail)

- Do: with Bags on (its bank switch on), open the bank. Look at the area behind the slots, the sort button right of the search box, and (on Retail, with a tab left to buy) the purchase prompt. Turn a page or tab and close and open the bank again. [Client: Forever and Retail.]
- Expect: the slots sit in one flat dark recess with no border line, bevel or shadow round it, and the window's own edge is the only hard edge; the sort button keeps its picture on a flat tile that lights grey under the mouse; a prompt has no framed corners, its title and cost in the theme font; nothing doubles up after the page turn or reopening, and `/vg errors` stays empty.
- If it fails, paste: a screenshot of the open bank and `/vg errors`

### 33.1041 Controls: round corners, soft edge, buttons a step up (WoW Forever and Retail)

- Do: open the guild window (its stream dropdown and Invite Member), a profession window (Filter, the search box, Create All, Create, the quantity box and its two arrows, Track Recipe), `/vg` (a few pages with buttons, dropdowns, check boxes and radios) and a popup with a text box. Point at a button and press it. Then look at your action bars, a flyout, a quest item button and the raid marks. Try General → Look → Corners on Square and on Rounded, and the High contrast variant. [Client: Forever and Retail.]
- Expect: every button, dropdown, edit box, check box and radio has 4 px round corners and a faint light edge rather than a black one, buttons and dropdowns a shade lighter than the panel, edit boxes and check boxes sunk, the quantity arrows flat theme arrows (no gold squares); hover lightens a button, press darkens it; the HUD's icon buttons stay square with black edges; Corners changes only panels; in High contrast the control edges stay clearly visible; `/vg errors` stays empty.
- If it fails, paste: a screenshot of the window, the theme variant and `/vg errors`

### 33.1042 The HUD's bottom row as one surface (WoW Forever and Retail)

- Do: with the action bars' backing showing (Shield HUD look, or Action bars → Bar backing On), Vanguard's meter on and the bags and menu bar visible, look along the bottom of the screen. Under Chat → Chat, set Chat background strength to Light, then Dark, then Medium. [Client: Forever and Retail.]
- Expect: the chat panel, the bar backing, the meter and the bags and menu bar share one colour and darkness, and all four change together with the strength setting, at once; the menu bar is no longer near black; nothing else on screen changes darkness; `/vg errors` stays empty.
- If it fails, paste: a screenshot of the bottom of the screen at each strength and `/vg errors`

### 33.1043 The guild window's community list readable (WoW Forever and Retail)

- Do: open the guild window (Guild & Communities) on the chat page. Look at the community list in the left column: your guild, any community and Join or Create Community. Click another entry, then your guild again, and point at each entry. [Client: Forever and Retail.]
- Expect: every entry's emblem or icon and name read clearly in the light text colour on the column's dark recess, nothing dims them; the selected entry has its lighter fill and the accent bar down its left edge; hover lightens an entry; `/vg errors` stays empty.
- If it fails, paste: a screenshot of the guild window and `/vg errors`

### 33.1044 The profession Filter label in the theme (WoW Forever and Retail)

- Do: open a profession window and look at the Filter button beside the search box. Set a filter, then clear it with its small cross. [Client: Forever and Retail.]
- Expect: "Filter" reads in the light text colour, not gold, before and after a filter is set; the cross sits inside the button's right end; `/vg errors` stays empty.
- If it fails, paste: a screenshot of the Filter button and `/vg errors`

### 33.1050 The dungeon finder's ready popup takes the Vanguard look (Retail)

- Do: queue for a dungeon with the group finder and wait for the "Your group is ready" popup; accept, then watch the box that shows who has accepted. Then queue again and close the popup with its corner button. [Client: Retail; WoW Forever has no dungeon finder.]
- Expect: both boxes sit on a flat dark panel with no dialog border; the dungeon's picture, the role icon and the reward icons stay; Enter Dungeon and Leave Queue are themed buttons; the dungeon name, your role and the captions read in light text; the corner button is the grey minimize control and only hides the popup (the queue eye opens it again).
- If it fails, paste: a screenshot of each box and `/vg errors`

### 33.1051 The talent loadout dialogs and the hero talent choice take the Vanguard look (Retail)

- Do: open the talents, and in the loadout dropdown pick New Loadout, then Import, then edit a saved loadout (the gear by its name). Then open the hero talent choice from the hero talents in the middle of the tree. [Client: Retail; WoW Forever hides loadouts and has no hero talents.]
- Expect: each dialog sits on a flat panel with no dark border, its title and labels in light text, the name box and the import code box flat edit boxes, the shared action bars switch a flat check box, and Save, Accept, Delete, Import and Cancel themed buttons. The hero talent choice has a flat panel (its painted backdrop gone) while each hero spec's picture, ring and talents stay; Activate and Apply Changes are themed buttons and each description is light.
- If it fails, paste: a screenshot of each and `/vg errors`

### 33.1052 The currency transfer log takes the Vanguard look beside the currency tab (WoW Forever and Retail)

- Do: open the character pane's currency tab on a character with a currency you can transfer, and open the transfer log with its button at the top of the list. [Client: Forever and Retail.]
- Expect: the log opens beside the pane on a flat panel whose edge meets the pane's panel (not over it), with a themed close button and title; the "no transfers yet" line is quiet grey, and each transfer's two character names are light (the amounts and icons stay the game's); its scroll bar is the theme's.
- If it fails, paste: a screenshot and `/vg errors`

### 33.1053 The game's vehicle bar stays hidden in a vehicle; bar 1 holds the vehicle's abilities (WoW Forever and Retail)

- Do: get into a vehicle that has its own bar art (on Retail a world quest siege engine or a mount-up quest vehicle; Forever has almost none). [Client: Retail first; Forever if you find one.]
- Expect: only Vanguard's bar 1 shows, holding the vehicle's abilities, with Vanguard's exit button beside it; the game's own vehicle bar with its stone art (and its aim buttons and the vehicle's health and power gauges) does not appear. Your keys use the vehicle's abilities. Then untick the vehicle exit button under Action bars, reload and get in again: the game's vehicle bar shows, with its own Leave button.
- If it fails, paste: a screenshot, `/dump OverrideActionBar:IsVisible()` and `/vg errors`

### 33.1054 Rounded corners by default, by size (WoW Forever and Retail)

- Do: on a character whose profile was last used before this version, open `/vg`, then a game window (the character pane), a dropdown menu and a tooltip; then General → Look → Corners. Pick Square, look again, then pick Rounded. [Client: Forever and Retail.]
- Expect: Corners reads Rounded without you picking it. The options window and the game windows round at their four corners with a larger arc (8 px) than the cards inside them (6 px), and buttons, dropdowns, edit boxes and tabs have the small arc (4 px); a menu and a tooltip match the cards; every arc is one pixel wide, like the edges, with no gap or step where it meets them. Square squares the windows, cards and tabs at once (buttons and edit boxes keep their small arc); Rounded brings them back. After a reload your pick stays.
- If it fails, paste: a screenshot of the options window and a game window, and `/vg errors`

### 33.1055 Soft edges inside windows, black outside (WoW Forever and Retail)

- Do: open `/vg` and the character pane, the merchant (or mailbox) and the calendar; look at the cards, the sunk areas behind lists, the tabs and the calendar's days. Then General → Look → Theme variant: High contrast, and look again; set it back. [Client: Forever and Retail.]
- Expect: inside each window the cards, the sunk areas, the tabs and the days are outlined by a faint light line, not black, so nothing reads as a box inside a box; only each window's own outer edge, menus and tooltips keep the black edge. The selected page in the options list is lit a step lighter under its accent bar. High contrast draws those inner lines clearly visible.
- If it fails, paste: screenshots and `/vg errors`

### 33.1056 Game window tabs: rounded where they hang, square where they meet the window (WoW Forever and Retail)

- Do: open the character pane, the spellbook and the guild bank (or bank on Forever) and look at the tabs along the bottom and down the side. Click through them. [Client: Forever and Retail.]
- Expect: a bottom tab's two lower corners have the small arc and its top corners stay square where it meets the window; the selected one still reads as part of the window with its accent line along the foot. Side tabs round on all four corners. No tab shows a gap, a sliver of black or a doubled line at a corner.
- If it fails, paste: a screenshot of each window's tabs and `/vg errors`

### 33.1057 Window meters: slim capsules on a faint track (WoW Forever and Retail)

- Do: open Vanguard's quest log on a quest with counted objectives; open the reputation tab (and the skills tab on Forever); read a book or a letter with pages, and stand still until the AFK screen comes up (or `/afk`). [Client: Forever and Retail.]
- Expect: each progress bar is a flat fill with round ends on a faint pale track, no black border and no shine along the top; the reputation bars keep their standing colours and their text reads on them as before; the AFK screen's XP bar is slim (6 px) and round-ended. The unit frames, cast bars and the XP bar on the HUD are unchanged.
- If it fails, paste: screenshots and `/vg errors`

### 33.1058 The HUD keeps its own shapes (WoW Forever and Retail)

- Do: with Corners on Rounded, look over the HUD: unit frames (on the Plain HUD look too), raid tiles in a group, the Cooldown Manager icons, the action buttons, the class bars and combo points, the chat panel and the minimap. [Client: Forever and Retail.]
- Expect: unit frames take only their HUD look's shape (Plain: square; Shield: points), raid tiles, cooldown icons, action buttons and the class bars stay square with the black edge; the chat panel, the bar backing and the minimap's box keep their small 4 px arc. Nothing on the HUD changes to the soft edge.
- If it fails, paste: a screenshot of the HUD and `/vg errors`

### 33.1059 Options tabs on one row, with More (WoW Forever and Retail)

- Do: `/vg`, open General, Modules and Action bars in turn; on a page with More at the right end of its tabs, click More and pick a tab from its menu, then click the first tab; set Text size to its largest and open Action bars again. [Client: Forever and Retail.]
- Expect: each page's tabs sit on one row in a sunk, rounded bar with the tab you are on raised in it; no tab drops onto a second line. Where they don't all fit, More sits at the right end; its menu lists the rest, and a pick shows that card with More wearing its name, raised. The first tab takes the raise back and More reads "More" again. At the largest Text size fewer tabs fit and More holds more; no tab name runs past the bar.
- If it fails, paste: a screenshot of the options window and `/vg errors`

### 33.1060 Look in groups, hints in tooltips (WoW Forever and Retail)

- Do: `/vg`, General, Look; point at Safer colours, Window ornaments and AFK scene; then type "hostile vermilion" in the search box. [Client: Forever and Retail.]
- Expect: the Look card has four small capital labels, Colour, Type, Shape and Screen, a faint line over each, under the sample. No grey hint line sits under a setting: Safer colours, Follow the game's colour-blind mode, Window ornaments and AFK scene have a small ? after their caption (Safer colours: the ?, then its reload tag), and pointing at one shows its caption, then the hint (and "Takes effect after /reload." where it has the tag). The search lists Safer colours.
- If it fails, paste: a screenshot of the Look card with the tooltip showing and `/vg errors`

### 33.1061 Controls lifted in every look (WoW Forever and Retail)

- Do: `/vg`, General, Look; set Theme variant to Midnight, then High contrast, then Classic look, and each time look at the Look card's dropdowns and buttons and point at one; open Bar texture's dropdown and point at its first and last rows; tick and untick a check box with the mouse held down; point at a tab, then click More and move into its menu; then `/vg export` and press Tab twice. [Client: Forever and Retail.]
- Expect: in every look the buttons and dropdowns sit a step lighter than the card under them, and the tab you are on has the same fill as a button under the mouse. The dropdown menu has a small even margin round its rows, and no hover wash pokes past its round corners. The check box's press shade and a tab's hover wash follow their round corners. More stays lit while its menu is open and goes back when the menu closes. The focus ring round a button in the export dialog has round corners.
- If it fails, paste: a screenshot and `/vg errors`

### 33.1062 Window corners over a bright world (WoW Forever and Retail)

- Do: stand in Dun Morogh's snow (or face the sky); General, Look, Panel texture Carved stone; open `/vg` and the character window (C) and zoom a screenshot on a corner of each; then set Corners to Square and zoom on a card's corner. [Client: Forever and Retail.]
- Expect: no light notch at a window's corner between its round black edge and the shadow; the stone texture stops inside each round corner. With Corners on Square, the card's faint edge is one even line round the corner, with no brighter dot on the corner pixel.
- If it fails, paste: the zoomed screenshots

### 33.1063 The selected row is a pill (WoW Forever and Retail)

- Do: `/vg` and click a page in the list on the left; open the quest log and pick a quest; open the professions window and pick a recipe. [Client: Forever and Retail.]
- Expect: the chosen row is a rounded, slightly lighter pill set a little in from the list's edges, with a short accent rail on its left; no square full-width block.
- If it fails, paste: a screenshot of each list

### 33.1064 Game window tabs (WoW Forever and Retail)

- Do: open the character window (C) and the spellbook and look at their bottom tabs; open the auction house and the wardrobe and look at the tabs on top of their boxes; open your bank and look at the tabs down its side. [Client: Forever and Retail.]
- Expect: the bottom tabs' sides and bottom are a black line like the window's own edge. A tab on top of its box is square where it meets the box and round on top. A side tab is square on the side that meets the bank and round on the far side.
- If it fails, paste: a screenshot of each set of tabs

### 33.1065 Panels that meet read as one (WoW Forever and Retail)

- Do: open the chat settings window from a chat tab's menu; open the character window (C); bring up two game popups at once (delete an item, then take a party invite); at a vendor Shift-click an item to open the amount window with its Stack and Max drawer. [Client: Forever and Retail; the character window's wells on Forever.]
- Expect: the chat settings' list and settings area, the character model's well and the stats wells, the two stacked popups, and the amount window and its drawer each meet along a straight edge, with no round notch where they touch.
- If it fails, paste: a screenshot of each

### 33.1066 Small popups and bars take the right corners (WoW Forever and Retail)

- Do: hold Alt over an equipment slot to open its flyout; Shift-click a stack in your bags to split it; swim under water until the breath bar shows; in a group, roll on two items one after the other and watch both countdowns; on Retail, click a faction on the reputation tab and a currency on the currency tab. [Client: Forever and Retail; the reputation and currency popups on Retail.]
- Expect: the flyout has medium (6 px) corners and a black edge; the split amount box has small 4 px corners like other input boxes; the breath bar is a HUD bar with small corners and a black edge, not a window; each roll countdown has small corners and keeps its pale track on the second roll window too. The reputation detail box and the currency popup have the black outer edge, not the faint inner one.
- If it fails, paste: a screenshot of each and `/vg errors`

### 33.1067 Pictures inside round windows (WoW Forever and Retail)

- Do: open the world map; on Retail, open a delve's companion or scene window, and in your house open the editor's decor storage panel. [Client: Forever and Retail; delves and housing on Retail.]
- Expect: no map pixels and no part of the delve scene poke out past a window's round corners; the decor storage panel has a black outer edge.
- If it fails, paste: a zoomed screenshot of a bottom corner

### 33.1068 Look changes without a reload (WoW Forever and Retail)

- Do: Map, Minimap shape Follow the theme; General, Look, Theme variant Classic look, then `/vg variant default`, then Classic again and Reset theme; make a second profile with another Bar texture and switch to it; set Corners to Square and point at the chat panel's scroll tile while new chat comes in. [Client: Forever and Retail.]
- Expect: each change of the minimap's shape offers the reload (the options footer or a chat line) instead of leaving the map the old shape with no word; the profile switch either repaints the bars with its texture or offers the reload; the scroll tile's flash ring stays round round the round tile.
- If it fails, paste: screenshots and `/vg errors`

### 33.1069 Shield corners wait for the fight's end (WoW Forever and Retail)

- Do: General, HUD: HUD look Plain, Shield corners on unit frames off, player portrait on; start a fight and tick Shield corners on unit frames; in another fight, General, Look, Reset theme. [Client: Forever and Retail.]
- Expect: during the fight the unit frames keep their shape with the portrait and text where they were; when the fight ends the corners, portrait and text change together in one step. No error.
- If it fails, paste: screenshots during and after the fight and `/vg errors`

### 33.1070 Option notes in the right place (WoW Forever and Retail)

- Do: `/vg`, Map and read the note about your buffs; Cooldowns with the gaps row off, and with no gaps listed; search "indicators"; Situations, Record for Raid, then General and point at Window ornaments; Click casting and look at the sample tile and spell icons; General's sample; on a page with More holding the tab you are on and a changed setting, read More's label. [Client: Forever and Retail.]
- Expect: the buffs note, the gaps row note and the empty gaps line are shown as lines on their pages, not hidden in a setting's tooltip; the search for indicators lands on the raid indicator rows. Window ornaments' tooltip shows its caption, its hint, then the amber "Not recorded for Raid" line. The click-cast sample tile and its spell icons are square like the real raid tiles and icons; General's sample action button is square. More's name stops short of its changed dot.
- If it fails, paste: a screenshot of each and `/vg errors`

### 33.1071 The bottom row's panels and the tracker (WoW Forever and Retail)

- Do: press Enter to open the chat typing box, then Escape; with Chat on, switch Chat off under Modules (don't reload) and move Chat background strength; take a quest so the tracker shows with the game's tracker in Vanguard's look; on a bar's Show when row, tick Combat. [Client: Forever and Retail.]
- Expect: the typing box has a black outer edge like the chat panel (the accent while you type); the chat panel, bar backing, meter and bags bar darken or lighten together with the strength; the line under each tracker header stops inside its round corners; the lit Combat chip's fill has round corners.
- If it fails, paste: screenshots and `/vg errors`

### 33.1072 Class strips under the player frame (WoW Forever and Retail)

- Do: as a druid, pick the Standards HUD layout and shift into bear or cat form; on Retail, as a Brewmaster with the Shield HUD look, take damage so stagger shows, then switch the HUD look to Plain and back. [Client: Forever and Retail; stagger on Retail.]
- Expect: the druid mana strip runs the banner's full width, even at both ends; the stagger bar starts where the player frame's point ends, not past it, and follows the HUD look when it changes.
- If it fails, paste: a screenshot of the strip and `/vg errors`

### 33.1073 Lined up and spaced (WoW Forever and Retail)

- Do: open the game menu (Escape) and move the mouse down its buttons; open the guild window on the roster and look at Invite Member and the side tabs; open talents and look at the search box and the arrow beside it, then open that arrow's menu; at a profession, change a recipe's count; at a merchant, page through the goods. [Client: Forever and Retail; talents and guild on both.]
- Expect: every game menu button lights under the mouse like the Vanguard button, and the buttons have a small gap between them. Invite Member is as wide as the member list above it, its right edge in line with the list's scroll bar; the side tabs are evenly spaced. The talent search arrow sits right beside the box at the same height; its menu has a faint edge, not a black box. The recipe count is centred in its box. The page arrows have no PREV or NEXT words beside them.
- If it fails, paste: a screenshot of each and `/vg errors`

### 33.1074 Edges you can see, outlines you don't notice (WoW Forever and Retail)

- Do: `/vg`, General, and look at an edit box, a check box and a radio (the game's options window has radios), then point at the check box and the radio; look at the options window's tab strip. [Client: Forever and Retail.]
- Expect: an edit box, an empty check box and a radio have a visible grey edge at rest that turns lighter under the mouse; the box you type into turns brass. The shown options tab has a faint edge, no bright white outline.
- If it fails, paste: a screenshot and `/vg errors`

### 33.1075 High contrast (WoW Forever and Retail)

- Do: `/vg variant contrast`; open the options window, a bag, the guild roster and a merchant; get a debuff or look at a full bag. Then `/vg variant default`. [Client: Forever and Retail.]
- Expect: card, list and control edges are clearly visible grey lines, not near-black. Good, warning and bad colours are a teal green, a yellow and an orange-red, not pure green and red, and each state shows its symbol or word.
- If it fails, paste: screenshots and `/vg errors`

### 33.1076 Dark accents and the keyboard (WoW Forever and Retail)

- Do: on a Shaman (or `/vg accent 0070dd`), open `/vg`, look at the selected page in the list and a primary button; then press Tab a few times on General. `/vg accent brass` after. [Client: Forever and Retail.]
- Expect: the selected page's rail and the menu's current item are a lighter blue that reads clearly; a primary button's label reads on its fill. Each row Tab lands on shows its tooltip (Safer colours shows its caption and hint), and the tooltip follows Tab to the next row. The ? after a caption is easy to see.
- If it fails, paste: a screenshot and `/vg errors`

### 33.1077 Corners at a large resolution, and calmer buttons (WoW Forever and Retail)

- Do: at 1440p or 4K (or a smaller UI scale), open `/vg`, a dialog and a game window; Tab to a dialog's button; look at a row of buttons in the merchant or the mail window. [Client: Forever and Retail.]
- Expect: buttons, cards and windows have visibly different roundness (window roundest), larger than at 1080p; the selected rail and the keyboard ring are two or three pixels wide and the ring's corners follow the button's. Buttons are a flat, slightly lighter fill with a faint edge: no light line across the top or dark line along the foot.
- If it fails, paste: a screenshot with your resolution and UI scale, and `/vg errors`

### 33.1078 Every button keeps its gap (WoW Forever and Retail)

- Do: open a letter in the mailbox and look at Reply, Delete and Close; open the friends window's Who tab (Retail) or the add-on list at the character screen; open the raid tab of the friends window and the group finder's listing page (WoW Forever); open the Legacy window. [Client: Forever and Retail.]
- Expect: buttons side by side stand a small even gap apart, never touching as one bar. The raid tab's class count buttons, the group finder's role and category tiles and the Legacy window's cards are flat tiles a step lighter than the panel, with no light line along their top or dark line along their foot.
- If it fails, paste: a screenshot and `/vg errors`

### 33.1079 Options as cards (WoW Forever and Retail)

- Do: `/vg`; open General, Unit frames, Raid frames, Chat and Action bars; on Action bars pick bar 3 in the Each bar card; scroll each page to its foot. [Client: Forever and Retail.]
- Expect: each page is one column of titled cards (the title a little larger than the settings); General, Unit frames and Chat have a few tabs on one row, Raid frames none. A long card is split under small grey capital labels. Action bars shows bar 3's card under the picker. Buttons sit at a card's right, as wide as their labels; Reset profile and Start over stand alone at the left in red. Nothing is cut short or overlaps.
- If it fails, paste: a screenshot of the page and `/vg errors`

### 33.1080 Settings that depend on a switch (WoW Forever and Retail)

- Do: on General → Layout switch **Show a grid while moving** off; point at Grid spacing; switch it on again. On Chat, switch **Keep chat history** off and on. On Action bars, switch Show bar 6 off and on. [Client: Forever and Retail.]
- Expect: the settings under each switch sit a little further in; while the switch is off they are greyed and clicks and the arrow keys do nothing on them, and pointing at one says "Turn on Show a grid while moving to change this." Switching on frees them at once.
- If it fails, paste: a screenshot and `/vg errors`

### 33.1081 The page list, the header and the footer (WoW Forever and Retail)

- Do: `/vg`; look at the list of pages on the left; look at the header's profile picker; change one setting on Map and look at the footer; point at Undo graphics on General → Layout. [Client: Forever and Retail.]
- Expect: the list has no dots, and small COMBAT and WORLD labels over two groups of pages; every page still fits. A small PROFILE label sits before the profile box. Reset this page is a small button at the right of the footer. Undo graphics, greyed, says "Nothing to undo: Apply graphics first." The module descriptions on the Modules page are as large as the settings, in grey.
- If it fails, paste: a screenshot and `/vg errors`

### 33.1082 Typed slider values (WoW Forever and Retail)

- Do: `/vg`, General; click the number at the right of **Text size**, type 117 and press Enter; click it again, type 90 and press Escape; look at the slider's track. Put Text size back with its reset arrow. [Client: Forever and Retail.]
- Expect: the number becomes a small box with the number selected; Enter sets 115% (the nearest step), Escape leaves it as it was. A faint tick on the track marks where the default is, and the reset arrow puts the thumb on it.
- If it fails, paste: a screenshot and `/vg errors`

### 33.1083 Titles on the left and one empty state (WoW Forever and Retail)

- Do: `/vg setup` and look at its title; close it. Open the meter with no fight recorded, and the Find mail panel at a mailbox with an empty inbox; open the game's friends window on an empty ignore list. [Client: Forever and Retail.]
- Expect: setup's title and step name start at the window's left edge, the crest beside the title. Each empty list shows one grey line at its top-left saying what will show there, in the same place in each window.
- If it fails, paste: screenshots and `/vg errors`

### 33.1084 One-click setup: Use recommended for my role (WoW Forever and Retail)

- Do: on a character with a target frame and a group role or specialization (tank, healer or damage), type `/vg setup`. On `Step 1 of 9 · Layout`, look at the page, then click **Use recommended for my role**. Read All set, then click **Undo setup** and answer Undo; answer No to the export question if asked, and reload when offered. Then `/vg setup` again, click **Use recommended for my role** and **Done**, and reload. [Client: Forever and Retail.]
- Expect: the button sits under the layout list and its hint, above Skip setup and Next, its label whole and inside the window, and Tab reaches it after the last layout. The click goes straight to `Step 9 of 9 · All set`, which lists `Layout:` with the layout marked `your role` on step 1, `Screen:` with the preset marked `your screen` (none on a screen under 1000 pixels tall; `Fit my screen` on a narrow one), and the switches it turned on, each with On, and shows Undo setup; chat says where the backup profile went. Undo puts the layout, the sizes and every switch back (the game's enemy plates and camera zoom too). After the second run's Done and the reload, the frames sit in your role's layout, bars 4 and 5 show at the right edge, the HUD has the Shield look, and `/vg errors` is empty.
- If it fails, paste: a screenshot of All set, the step id, and `/vg errors`.

### 33.1085 The unlock popover's Anchor list opens over the popover (WoW Forever and Retail)

- Do: set Text size to 130% under General → Look, then `/vg unlock` and right-click a handle (the minimap's). Click the **Anchor** dropdown, pick **Top right**, then open **Anchor to**, **Match width** and **Match height** in turn and close each with Escape. Set Text size back. [Client: Forever and Retail.]
- Expect: each list opens on its own dark backdrop over the popover, none of the X offset, Y offset, Scale or Opacity rows shows through it, and the pick sets the anchor (the popover's title names Top right). `/vg errors` is empty.
- If it fails, paste: a screenshot of the open list and `/vg errors`.

### 33.1086 The spellbook's school tabs: larger, rounded, above the pages (WoW Forever)

- Do: open the spellbook (P) and look at the row of school tabs at its top left; click each in turn, then pick Square under General → Look → Corners, reopen the spellbook, and set Corners back to Rounded. Then start a fight (a training dummy), open the spellbook, and leave the fight. [Client: Forever.]
- Expect: each tab is a 40-unit square (about a quarter larger than before), its icon filling it up to a thin soft edge with all four corners rounded, icon and edge alike, with no square icon corner poking past the arc; the unselected tabs' icons are greyed. The row sits just above the page well, its bottom a small gap clear of the well's top edge (no tab hangs over it), clear of the window's title, and the search box still starts a gap right of the last tab. With Corners on Square the tabs stay rounded. In the fight the tabs may sit at the game's spot until it ends, then move above the well; `/vg errors` is empty.
- If it fails, paste: a screenshot of the tab row and `/vg errors`.

### 33.1091 Raid tiles take the HUD look (WoW Forever and Retail)

- Do: out of a group, `/vg preview 25`. Under General → HUD set **HUD look** to Shield, then Rimmed, then Hairline, then Plain, looking at the sample tiles each time; set it back to Shield. Then `/vg perf` with `/vg preview 40` showing, and note the frame time. `/vg preview off`. [Client: Forever and Retail.]
- Expect: under Shield every tile's two left corners are cut, the same way across the whole grid, the right corners square; the green health fill, the class pill, the power line and the black edge all follow the cut, nothing pokes past it. Under Rimmed every corner rounds; under Hairline and Plain the tiles are square as before. With 40 sample tiles the frame time is no worse than with Plain (the cuts are masks on every bar). `/vg errors` is empty.
- If it fails, paste: a screenshot of the 25 preview under Shield, the `/vg perf` lines under Shield and Plain, and `/vg errors`.

### 33.1092 Raid tiles: class pill, the whole number, Dead and Offline in the middle (WoW Forever and Retail)

- Do: `/vg preview 25`, then `/vg preview 40`, and read the tank Aldren's tile and the dead and offline sample players. Then in a real raid of 25 or more, look at a tank who has lost over 1,000 health, and at a player who dies and one who goes offline. [Client: Forever and Retail.]
- Expect: a strip in the full class colour runs down the left edge of each health bar (at least two screen pixels wide); a four-digit missing health such as "-1440" shows whole at the right of the name row at 25 and 40, with no "..."; the name keeps about seven letters. A dead or offline player's tile says Dead or Offline whole, a little under the middle of the tile, with no number beside the name; a ready check, summon or resurrection mark takes the middle while it shows, and the word comes back after. In instanced combat the number still shows. `/vg errors` is empty.
- If it fails, paste: a screenshot of the tiles and `/vg errors`.

### 33.1093 Raid tiles: the dispel edge has no wash, and your target is ringed outside (WoW Forever and Retail)

- Do: in a group with someone who has a debuff you can dispel (a Magic one for a priest or paladin, a Curse for a mage or druid), look at their tile in and out of a fight, under Shield and under Plain. Target a player whose tile shows, then another. [Client: Forever and Retail.]
- Expect: the tile's edge goes the debuff type's colour, cut with the tile's corners under Shield, and nothing washes over the health bar; the debuff icon carries its type letter. Your target's tile gets an accent ring one pixel outside its black edge that follows the cut corners, and it moves with your target; a tile both targeted and dispellable shows both, the ring outside, the type colour inside. `/vg errors` is empty, in a fight too.
- If it fails, paste: a screenshot of a dispellable tile and your target's tile, and `/vg errors`.

### 33.1094 The bag as cards: two columns, folds and every card open for a search or a poison (WoW Forever and Retail)

- Do: open your bags (B) with items of several kinds. Click the **Quest items** title (any card's), close the bags and open them again, then type a word into the search box and clear it. On a rogue, or with any item that targets an item (a poison, a sharpening stone, an enchant), use it with the Quest items card still folded, then cancel it. In a fight, open the bags and drink a potion from them. [Client: Forever and Retail.]
- Expect: fresh loot, your groups, quest items, equipment and consumables on cards down the left, trade goods, other, junk and free space down the right, each card titled with its count; the click folds the card (chevron right, its slots gone) and it stays folded after reopening; while the search box has words, and while the poison waits for its target, every card shows its slots; the potion drinks; nothing in `/vg errors`.
- If it fails, paste: a screenshot of the open bag, the step id and `/vg errors`.

### 33.1095 Fresh loot and Put away (WoW Forever and Retail)

- Do: with the bags shut, loot a few items (kill a mob, open a box). Open the bags and pass the mouse over the new items, then press **Put away**. Loot again, open the bags, then close and open them.
- Expect: the new items sit on a **Fresh loot** card at the top left with a Put away button on its title band, and they stay there when the mouse passes over them (the game's glow may go); Put away sends them to their own cards and the card goes; after closing and opening the bags the second loot is on its own cards too. Nothing in `/vg errors`.
- If it fails, paste: a screenshot of the Fresh loot card, the step id and `/vg errors`.

### 33.1096 Free space, the capacity meter and its tooltip (WoW Forever and Retail)

- Do: open the bags and look at the **Free space** card, then drag an item onto its one slot. Click the Free space title. Hover the meter at the left of the money line. Fill your bags until 5 or fewer slots are free, then until they are full. If you carry a herb bag (or any bag for one kind of thing), look for its card.
- Expect: Free space shows one empty slot and its count says how many are free; the dragged item lands in that slot; the title click shows every free slot; the meter reads "N free", turns the warning colour at 5 free and reads "Bags full" in the danger colour when full; its tooltip says "N of M slots used" and "This session: N gained, worth … at a vendor"; a herb bag's free slots have their own "Free: herb bag" card and are left out of the meter.
- If it fails, paste: a screenshot of the bag with the tooltip, the step id and `/vg errors`.

### 33.1097 The herb pouch and keyring dock in the bag (WoW Forever)

- Do: with a bag in the fifth bag slot (an Apprentice's Herb Pouch) and a key on the keyring, open all bags (B), click the combined bag, then the pouch, then the keyring. Close the bags. Switch **Combined bag in sections** off under Bars and bags, open the bags, and switch it back on. Run `/dump GetContainerNumSlots(-2)` and paste the answer.
- Expect: the pouch and keyring windows sit in the bag's left column under its cards, inside the bag's edges, and stay on top when the bag is clicked; closing the bags closes them; with sections off they stand beside the bag where the game puts them, and with sections on they dock again. Nothing in `/vg errors`.
- If it fails, paste: a screenshot, the `/dump` answer, the step id and `/vg errors`.

### 33.1098 The Gained ribbon (WoW Forever and Retail)

- Do: out of combat, loot a few items with the bags open, then with them shut. Loot during a fight. Buy something from a merchant. Switch **Gained ribbon beside the bag** off under Bars and bags and loot again; switch it back on. Then turn on Reduce motion and loot once more.
- Expect: a second after the loot, a small card lists it (icons, then names with how many, the most first) left of the open bag along its top, or over the backpack button with the bag shut, and fades a few seconds later (with Reduce motion it shows and goes at once); no ribbon in the fight or for the merchant purchase; none while switched off. The meter's tooltip counts the looted items but not the bought one. Nothing in `/vg errors`.
- If it fails, paste: a screenshot of the ribbon, the step id and `/vg errors`.

### 33.1099 A post counts only when the game says it was listed (WoW Forever and Retail)

- Do: at the auction house, on Posting, drop a stackable item (cloth, herbs) on the card, set Stack to 5 and Quantity to 10, and click Post once. Watch the count line and the guide. When the guide says Post is ready, click Post again. Then try to post at a price the game refuses (for instance, with less gold than the deposit needs, or a bid equal to the buyout on a non-stackable item). Last, post one stack and close the auction house at once, then open it again and look at Your auctions.
- Expect: after the first click the line stays "posted 0 of 2" and the guide reads "Stack 1 sent: waiting for the auction house..." (Post and Skip off) until the game lists it, then "posted 1 of 2" and "Click Post to list stack 2 of 2." Your auctions shows both stacks. A refused post shows "Nothing was listed: ..." with the game's reason in the warning colour, the count unchanged, the same stack still on the card and Post on again after a moment; no second post goes out by itself. If you see a listing that Vanguard did not count (or the reverse), paste the chat lines that begin "Post:". Nothing in `/vg errors`.
- If it fails, paste: the chat lines, a screenshot of the card, Your auctions, the step id and `/vg errors`.

### 33.1100 The game's own Post and Buyout work after a Vanguard tab was open (WoW Forever)

- Do: at the auction house, click Lists, then Posting, then the game's Buy tab. Search for an item, pick a listing and press Buyout (or Bid) in the game's own list. Then open the game's Sell tab, drop an item in and press the game's own Post. Run `/vg errors`.
- Expect: the game's Buyout and Post buttons work and the game's own confirm boxes show, with no "action blocked" line in chat or in `/vg errors`. Vanguard writes only three things to the game's auction window (its tab list, its display-mode lookup and its tab count) and hooks three of its methods after the game's own code runs.
- If it fails, paste: the chat line or error that names the blocked action, the step id and `/vg errors`.

### 33.1101 Prices of the items you use survive a full price store (WoW Forever)

- Do: put a few items you do not have in your bags on a shopping list (by link or ID) and on Keep stocked (`/vg stock`), keep one more in your bags, and scan a busy auction house (Lists tab, Scan the auction house). Run `/vg ah` and `/vg mem`, then hover each of those items in a bag or a list.
- Expect: if the house priced more than 6000 items, `/vg ah` says about 5400 are kept (more only if your lists, Keep stocked and bags hold more), and every item on your lists, on Keep stocked or in your bags still has its "AH:" price in its tooltip; `/vg mem` shows the account file's estimate well under its 16 MB budget (note the "ah" size). Nothing in `/vg errors`.
- If it fails, paste: `/vg ah`, `/vg mem`, which item lost its price, the step id and `/vg errors`.

### 33.1102 The Clear prices button (WoW Forever and Retail)

- Do: after a scan or a search has priced something, open `/vg` > Town and gear, find Clear prices... under Scans and lists in the Auction house card, and click it. Press No. Click it again and press Forget. Hover the item you saw priced, then run `/vg ah`. Switch the Auction helper off under Modules and look at the button.
- Expect: the first click shows a question that says it forgets every price on every realm and side, and nothing is lost on No. After Forget chat says "Forgot every auction price.", the item's tooltip has no "AH:" line and `/vg ah` says 0 items; the lists, your sales ledger and your settings are untouched. The button is greyed, with the reason on hover, while the helper is off. The label and the question fit their rows at a larger text size and in a long language. Nothing in `/vg errors`.
- If it fails, paste: a screenshot of the card, the step id and `/vg errors`.

## 34. Retail

Run these on a Retail 12.1.5 client with the same Vanguard folder, after 33. Each step says what the code intends; none of it has been seen in the game. Every step ends with `/vg errors`: an error there is a failure even when the step looks right. Every section 33 step marked Retail, or Forever and Retail, also runs on this client.

### 34.1 Retail login, and the parts that stay WoW Forever's

- Do: log in on Retail with Vanguard on, then `/reload`. Run `/vg status`, `/vg modules` and `/vg help`, open `/vg` and look at the Modules, Unit frames, Town and gear, Quests, Action bars and Chat pages, then type `/vg ranks`.
- Expect: no Lua error and no "not on this client" line; `/vg status` names the Retail client and its build (`build 12.1.5 (<number>)`). None of the WoW Forever-only parts (spell ranks, the talent planner, quest guidance's data, the group board, the swing timer, power bar sparks, readouts) is listed or has a row, there is no Talents page and no Your keys tab, and `/vg ranks` says Unknown command. The Class bars row on the Modules page names the class resources, and the Quests page's arrow note doesn't mention `/vg questdata`.
- If it fails, paste: the `/vg report` block and a screenshot of the page.

### 34.2 Class resources above the player frame

- Do: on Retail, one character at a time (as many as you have): a paladin, a warlock (Destruction too), a Windwalker monk, an Arcane mage, an Evoker, a death knight and a Brewmaster monk. Look at the player frame in and out of combat, use the resource, then change spec.
- Expect: holy power, soul shards (Destruction fills by tenths), chi, Arcane charges, essence (the next point filling as it recharges) and runes (ready ones on the left) show as pips just above the player frame; a Brewmaster gets a thin stagger bar under the frame, amber past 30% of your health and vermilion past 60%. A spec change moves the row to the new resource after the fight, and a spec with none shows no row.
- If it fails, paste: a screenshot of the frame and the class and spec.

### 34.3 Mana under the frame, charged combo points, empowered casts

- Do: on Retail, as a Shadow priest, an Elemental shaman and a Balance druid look under the player frame; as a rogue or feral druid with a charged point build combo points; as an Evoker cast Fire Breath held to the last stage, then once more and get interrupted.
- Expect: the three specs get the thin mana bar under the player frame; the charged pip lights in its own blue; the cast bar fills to the end of the hold with a thin mark at each stage's end, and an interrupted one reads Interrupted. Also `/dump GetPowerRegenForPowerType(Enum.PowerType.Essence)` and `/dump UnitPartialPower("player", Enum.PowerType.Essence)` give numbers.
- If it fails, paste: a screenshot, the two `/dump` lines and the spec.

### 34.4 The quest tracker's Retail blocks

- Do: on Retail, with Vanguard's tracker on: have a campaign quest, watch a world quest in its zone and one elsewhere, stand in a bonus objective's area, track a Traveler's Log activity, and take a timed quest if you can. Left-click and right-click a world quest and the Traveler's Log row.
- Expect: the campaign heading reads "Campaign: Chapter" with other quests under Quests; world quests in your area come first, then watched ones; left-click opens the map on the quest's zone and right-click stops watching; the bonus objective shows while you are in its area; the Traveler's Log row lists its requirements and right-click untracks it; a timed quest counts down.
- If it fails, paste: a screenshot of the tracker.

### 34.5 Scenarios and delves

- Do: on Retail, enter a delve from its door: pick a tier in the difficulty picker and Enter. Play it to the end. Open the delve companion window and its ability list, drag each and reopen it.
- Expect: the picker and the companion window keep their painted scene with the theme's edge, readable slot labels and themed buttons, tier dropdown and scroll bar. In the delve the tracker's top block reads "Name · Tier N" with "Stage n/m: title" and its criteria updating as you go.
- If it fails, paste: a screenshot of the window or the tracker, and the tier.

### 34.6 A Mythic+ key

- Do: on Retail, at a dungeon door with a keystone, look at the dungeon card. Open the Mythic+ tab and the keystone window, slot the key and start it. Run the key to the end with the tracker on, and leave.
- Expect: the card's heading shows the dungeon's Mythic+ timer, and it lists your keystone and this week's affixes. The keystone window sits on a theme panel with its runes and slot, and nothing errors. In the key, the tracker's top block reads "Dungeon +level", the timer matches the game's ("12:34 / 33:00", then "· over time" past the limit), deaths add their lost seconds, the affixes are named, bosses tick off and the enemy forces percentage matches the game's bar. Say what the block shows after the end and whether it clears when you leave.
- If it fails, paste: a screenshot of the block next to the game's own timer, and the key level.

### 34.7 Situations in a key and a delve

- Do: on Retail, open `/vg` → Situations. Record for Mythic+ and move one frame, then Record for Delve and move another. Start a key, then leave; enter a delve, then leave.
- Expect: Record for offers Mythic+ and Delve on Retail (and on WoW Forever the list is unchanged). The Mythic+ layout applies when the key starts and comes off on reset or when you leave; the Delve layout applies inside the delve.
- If it fails, paste: `/vg situation` and a screenshot of the page.

### 34.8 Group finder, PvP and Adventure Guide

- Do: on Retail, open the group finder (Dungeon Finder, Raid Finder, Premade Groups), its PvP tab (Quick Match, Rated, Training Grounds) and the Adventure Guide (Dungeons, Raids, a boss page, Loot, the search box). Drag each, `/reload` and reopen. Sign up for a premade group if you can.
- Expect: the windows wear the theme with their art faded; the dungeon and raid finders' reward pages keep their parchment; the Adventure Guide's pages and pictures stay the game's. Each drags by its title and stays where you put it. Under Game windows the switch "Group finder and PvP windows (reload)" turned off and a reload leaves them the game's.
- If it fails, paste: a screenshot of the window and `/vg errors`.

### 34.9 Character pane, Who list and the warband bank

- Do: on Retail, open the character pane (Character, Reputation, Currency; the titles and equipment sets lists), change a piece of gear and swap spec; open the friends window's Who tab; at a banker open the bank's Bank and Warband tabs, its side tabs, Withdraw and Deposit, and search `q:epic` in a warband tab.
- Expect: the stat lines stay light after the gear change and the spec swap, the model backdrop stays dark for your race; the Who list has flat headers; the bank's tabs, side tabs and rows are themed and the search words work in a warband tab.
- If it fails, paste: a screenshot.

### 34.10 The Great Vault and its info strip line

- Do: on Retail, open the Great Vault (after a Tuesday reset is best). Under Game windows turn on "Great Vault progress on the info strip", hover the new line and click it (out of a fight).
- Expect: the vault window has the theme's border with its reward slots, chest and claim flow unchanged; it drags by its top edge. The strip line reads "Vault n/9" (or "Vault reward waiting" in the accent when one waits) and fills in at login without opening the vault; its tooltip lists each row's progress to the next slot, and the click opens the vault.
- If it fails, paste: a screenshot of the line, its tooltip and the window.

### 34.11 Expansion page, transmog and the Trading Post

- Do: on Retail, click the expansion page's minimap button (square and round minimap), open the transmog window at a transmogrifier and the Trading Post, drag each and reopen it. Buy something at the Trading Post if you want to.
- Expect: the minimap button sits on the map's lower left corner, clickable, its alerts and pulses still visible. The expansion page has the flat panel behind its overlay with its border gone and a working close button in the corner. Transmog's insets, dropdowns, search box, check boxes, Save button and money line are themed and the character scene and slots unchanged; the Trading Post's lists, cart and buttons are themed and buying still works.
- If it fails, paste: a screenshot of the window.

### 34.12 Housing windows

- Do: on Retail, open the housing dashboard (all three tabs), the house finder (hover a plot) and a decor preview; drag each by its title bar. Open the house editor and its storage panel.
- Expect: each window wears the theme and drags; the plot tooltips are themed; the editor's storage panel looks right and the editor itself is the game's.
- If it fails, paste: a screenshot.

### 34.13 Professions and crafting orders

- Do: on Retail, open a profession's specialisation page, its crafting orders page, the profession book and the crafting orders window. Place a crafting order and fulfil one from the orders page if you can. On a crafter, run `/vg craft cd` and `/vg craft top`.
- Expect: the specialisation page's buttons are themed with its tree, backdrop and dial unchanged; the orders pages' tabs, lists, order view, money lines and Start and Complete buttons are themed; the book's texts and skill bars read well; both windows drag. The two `/vg craft` commands list recipes and cooldowns (an empty list is a finding).
- If it fails, paste: a screenshot and the two chat outputs.

### 34.14 Private auras, Retail spells and buffs

- Do: on Retail, fight a raid boss with a private aura (or a dungeon boss known to use one), with Vanguard's raid frames and target frame on. On two healers, put the Click casting page's class layout on and heal and dispel with it. At a raid door, look at the prep card; run `/vg weights` and `/vg preview 25`; watch a renown faction, and at max level watch honor.
- Expect: the private aura icon shows in the middle of the affected tile (following roster swaps) and beside the target frame after a target change. The class layout's heal and dispel both cast. The prep card lists six raid buffs and no flask row. `/vg weights` lists MASTERY, VERS and ILVL; the preview seats death knights, monks, demon hunters and evokers. The XP bar reads "Renown N" or "Honor level N" with progress.
- If it fails, paste: a screenshot and `/dump C_Spell.GetSpellName(462854)` (Skyfury) for one of the spells that looked wrong.

### 34.15 WoW Forever after the Retail run

- Do: log in on WoW Forever with the same Vanguard folder and `/reload`. Open the character pane, the group finder, the professions window, the quest tracker, the bank and `/vg` → Situations; look at the player frame on a druid and a shaman.
- Expect: nothing changed from 33: Situations shows its six situations, the dungeon card is the level-range one, the Modules page's Class bars row names shaman totems above the frame and druid mana in forms under it.
- If it fails, paste: the `/vg report` block.

### 34.16 Own-frame modules switch off and on without a reload (A4-2b)

- Do: in `/vg` → Modules, switch each of these off and on again, one at a time, out of combat: Group threat (and its row under Unit frames), Fight history (after a fight or two; `/vg fights` still lists them), Vanguard meter (open a line's spell panel first; target of target moves back to its wide spot), Roll tracker (after a `/roll`; `/vg rolls` still lists it), Instance prep (with `/vg prep` and the wanted-amounts window open), Quest arrow (with a quest watched; the tracker's accent line goes with it), Quest spots on the minimap (with a quest on the map you are on), Cooldown gaps (and its Gaps row and Cooldown Manager's cooldowns rows under Cooldowns: no reload tag, the row appears and goes at once), Chat watch (say a watched phrase in a channel you tick, then switch it off and say it again: no sound, no toast).
- Expect: each goes at once, with nothing of its own left on screen (no panel, no handle under `/vg unlock`), and comes back on switching on, in the same spot, with no reload notice. A switch made in a fight applies when the fight ends. [Needs in-game check.]
- If it fails, paste: a screenshot and `/vg errors`.

### 34.17 Listener and data modules switch off and on without a reload (A4-2c)

- Do: in `/vg` -> Modules, switch each of these off and on again, one at a time, out of combat: Auto-accept, Quest automation, Vendor memory, Inventory (alts), Quest history, Spell ranks, Other addons, Group board, Mail tools and Craft queue.
- Expect: each goes at once, with nothing left on screen (the group board window, the mail panel beside the mailbox and the craft queue panel beside the profession window are gone and do not come back while it is off). Switched off, Auto-accept and Quest automation do nothing at all: a summon, a resurrection, a quest offer or a hand-in is left to you. What was stored stays (`/vg vendors`, `/vg alts`, `/vg quests history`, `/vg trainers`, the craft queue and presets); switched on again, they listen again without a reload.
- If it fails, paste: the `/vg report` block and which module.

### 34.18 Modules on the unit frames switch off and on without a reload (A4-2d)

- Do: in `/vg` → Modules, switch each of these off and on again, one at a time, out of combat: Target and focus auras, Combo points (on a rogue or druid, with points on a target), Class bars (a shaman's totems or a druid's mana in a form), Power bar sparks (cast a mana spell: the spark crosses the bar), Readouts (threat on a target in a group, the status chip, a hunter pet's mood), Main tank frames (in a raid with a main tank marked, out of combat), Party pets and targets (in a party), Raid tools (as leader in a group; the roster, if it is open, closes with it), AFK screen (switch it off while the screen shows: it goes at once; `/afk` then shows nothing). Then switch Unit frames off and look at its children's rows.
- Expect: each goes at once, with nothing of its own left on screen (no icons under the target frame, no handle under `/vg unlock`), and comes back on switching on, in the same spot, with no reload notice. With Unit frames off, a child's switch is greyed and says "Needs Unit frames". A switch made in a fight applies when the fight ends. [Needs in-game check.]
- If it fails, paste: a screenshot and `/vg errors`.

## 35. Switching raid and town modules on and off (A4-2e)

Each step is the same shape: switch the module off under `/vg` → Modules (or its own switch), look; switch it on, look again. Nothing needs a reload, and a switch made in a fight applies when it ends.

### 35.1 Raid debuffs and HoTs

- Do: in a group (or a raid), with Raid frames on, switch **Raid debuffs and HoTs** off under `/vg` → Modules. Switch it on. Change **Debuff icons** and the right-edge indicators under Raid frames and watch the tiles.
- Expect: off, every tile loses its debuff and HoT icons, its indicators and the dispel wash at once, and nothing is left drawn; on, they come back on every tile; a changed debuff count or indicator shows on the tiles at once (out of combat), with no reload notice for these rows.
- If it fails, paste: a screenshot of the tiles and `/vg errors`.

### 35.2 Raid heals and aggro

- Do: in a group with Raid frames on, have a heal incoming (or a shield, or aggro) on a member and watch their tile. Switch **Raid heals and aggro** off under `/vg` → Modules, then on again.
- Expect: off, the heal and shield bars, aggro strip and missing-buff marker are gone from every tile at once and stay gone while the heal lands; on, they return on every tile without a reload.
- If it fails, paste: a screenshot of the tiles and `/vg errors`.

### 35.3 Raid marks

- Do: in a raid or party with Raid frames on, with a member out of range, a raid icon set and a leader. Switch **Raid marks** off under `/vg` → Modules, then on again. Run a ready check while it is off.
- Expect: off, the range fade, raid icons, crown and any ready check, resurrection and summon marks are gone from every tile at once and the status text shows; the ready check draws nothing; on, the marks and the fade return.
- If it fails, paste: a screenshot of the tiles and `/vg errors`.

### 35.4 Officer loot tools

- Do: with `/vg loot on` and a reserve added, have the reserving member roll so the tracker shows "[SR]". Switch **Officer loot tools** off under `/vg` → Modules, then on again.
- Expect: off, the roll tracker loses its "[SR]" flags at once and `/vg loot list` says the module is off; on, the flags and the list return, with the reserves as they were.
- If it fails, paste: the roll tracker's lines and `/vg errors`.

### 35.5 Gear upgrades

- Do: open the combined bag and a quest reward window with an upgrade in each (an arrow shows), and hover an upgrade for its tooltip line. Switch **Gear upgrades** off under `/vg` → Modules, then on again.
- Expect: off, the arrows on the bag slots and reward cards and the tooltip line are gone at once; on, they come back (the bag marks itself again), with no reload.
- If it fails, paste: a screenshot of the bag and `/vg errors`.

### 35.6 Character sheet extras

- Do: open the character pane (item levels show on the gear slots). Switch **Character sheet extras** off under `/vg` → Modules, then on again, with the pane open and then closed.
- Expect: off, every slot's item level and enchant mark go at once and the pane opens bare; on, they return on the open pane and when it next opens.
- If it fails, paste: a screenshot of the pane and `/vg errors`.

### 35.7 Errands

- Do: at a class trainer, see the Train all button, then switch **Errands** off under `/vg` → Modules (trainer window open) and on again; then turn **Flight timer** off and on under Town and gear → Errands and take a flight.
- Expect: off, the Train all button is gone from the trainer's window at once and a merchant buys nothing for your stock list; on, the button returns on the open window. The flight timer switch applies at once, with no reload notice, and a known route shows its countdown bar.
- If it fails, paste: a screenshot of the trainer window and `/vg errors`.

### 35.8 Merchant helpers

- Do: at a merchant, open the quantity window on a stack of goods (Stack and Max show under it). With the window open, switch **Merchant helpers** off under `/vg` → Modules, then on again; visit a merchant while it is off.
- Expect: off, the drawer under the quantity window is gone at once and a merchant repairs and sells nothing; on, the next merchant and quantity window work as before, with no reload.
- If it fails, paste: a screenshot of the quantity window and `/vg errors`.

### 35.9 Talent planner

- Do: open the talents window, switch Plan on and plan a talent (a badge shows, the bar shows Spend planned). With the window open, switch **Talent planner** off under `/vg` → Modules, then click a talent and type `/vg talents spend`; switch it on again.
- Expect: off, the badges, rings and the bar are gone at once, clicking a talent only does what the game does and the command says the planner is off; nothing is spent. On, the bar and your plan return on the open window.
- If it fails, paste: a screenshot of the talents window and `/vg errors`.

### 35.10 Quest guidance

- Do: open the world map on a zone with quest starts (pins show). With it open, switch **Quest guidance** off under `/vg` → Modules, then on again; Shift-click a tracked quest in each state.
- Expect: off, the pins vanish from the open map at once, the tracker loses its New marks and next-step line, and Shift-click does nothing; on, the pins return on the open map. The map itself keeps working.
- If it fails, paste: a screenshot of the map and `/vg errors`.

### 35.11 Chat, quest and HUD modules switch off live (A4-2f)

- Do: type `/vg` → Modules. One at a time, switch off and on again Chat history, Chat filter, Chat extras, Chat windows, Quiet the game, Quest dialog, Quest log, Cooldown Manager keys, Cooldown Manager glow, XP and reputation, Broker strip, HUD text font and Situations. After each switch off, look at the screen, talk to a quest giver (Quest dialog), press the quest log key (Quest log), and open `/vg errors`.
- Expect: each goes at once with no reload tag and nothing of it left on screen: no Copy or Find button in the chat tab bar, no Vanguard quest dialog or log (the game's own windows open, and the quest log key is the game's), no key text or glow on the Cooldown Manager icons, no XP or reputation bar and the game's own status bars back in their Edit Mode spot, no broker strip, the game's fonts back on the error line and zone names. Quiet the game and HUD text font print one line each about what stays until a reload (the action bar's own errors; the damage-number font). Switching each on again brings it back. A switch made in a fight waits for the fight to end. `/vg errors` stays empty. [Needs in-game check: that the game's gossip and quest windows open normally after Quest dialog goes off with no taint report, and that the status bars come back in their Edit Mode spot after XP and reputation goes off.]
- If it fails, paste: the `/vg errors` text and the module's name.

### 35.12 XP and reputation off: the game's own status bars, as the game would show them (review M6)

- Do: on a character at the level cap with no faction watched (character pane → Reputation: untick "Show as experience bar" on every faction), switch **XP and reputation** off under `/vg` → Modules, out of combat, and look at the bottom of the screen where the game's experience and reputation bars sit. Then `/reload` with XP and reputation still off and look again. Switch XP and reputation on, watch one faction, switch XP and reputation off again and look; then `/reload` and look. If you have a character below the cap, do the same there with no faction watched (one bar, experience) and with one watched (two bars).
- Expect: right after the switch, the game's bar area looks exactly as it does after the `/reload` with XP and reputation off: at the cap with no faction watched, no empty bar, frame or border is shown; with one bar tracked, one bar and no empty second slot; with two, both. Edit Mode can select and move the game's status bars in each case. `/vg errors` stays empty. [Needs in game: all of it. Vanguard calls `Show()` on StatusTrackingBarManager, MainStatusTrackingBarContainer and SecondaryStatusTrackingBarContainer when XP and reputation goes off; whether the game keeps a container hidden in these cases, and so whether that shows an empty one, is not known.]
- If it fails, paste: a screenshot of the bottom of the screen right after the switch and one after the reload, your level, whether a faction is watched, and `/vg errors`.

## When you are done

Paste into the first message of the next Claude session: the `/vg report` block (or the output of `/vg status` and `/vg errors`), the list of failed step ids, your screen resolution and UI scale, and the client build from the status line. Failures become issues, fixed with the `fix-bug` or `fix-visual-issue` skill.
