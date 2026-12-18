# Changelog

What changed for players in each release, newest first. In game, the What's new window (`/vg whatsnew`) shows a short form of the newest section, written in `Core/WhatsNewNotes.lua`; the website's release notes are written from this file's sections. Items marked *(off)* start switched off.

Vanguard is made by one person. Every change runs through a headless copy of the game client before it ships, and what has been checked in the game itself is recorded, step by step, in [smoke-results.json](smoke-results.json) against [SMOKE-TEST.md](SMOKE-TEST.md). If something looks wrong, `/vg feedback` writes the report for you.

## 1.4.2

<!-- SMOKE steps 33.1333 to 33.1335 -->

The Watch list now starts off and sits under the action bars, and two windows draw cleanly over what is behind them.

### Changes (1.4.2)

- The **Watch list** starts off, also on a profile that never switched it. Turn it on under Modules; your lines are kept. Its spot is just under the action bars, or above your tracked buffs where the screen is too short.
- The **group board** opened from the quest log's **Find a group** sits beside the log and in front of it, and `/vg lfg` opens it at its own spot again.

### Fixes (1.4.2)

- The minimap drawer's addon buttons draw in full colour over the drawer, with nothing behind showing through.

## 1.4.1

<!-- SMOKE steps 33.1330 to 33.1331 -->

Two touch-ups to 1.4.0's new looks.

### Fixes (1.4.1)

- The herb pouch card no longer has a dark box round it: only the pouch's slots show on the card.
- Minimap card: the hem's outline runs on cleanly from the strip's sides to the point, and the zone name shrinks to fit its plate instead of being cut short.

## 1.4.0

<!-- SMOKE steps 33.1326 to 33.1329 -->

The minimap and the info strip become one card, the group board can be dragged and waits for its search, and the herb pouch card finally shows its herbs.

### Minimap and info strip (1.4.0)

- Under a square minimap the info strip joins on as one card, in the Standard dress: the zone name on a pointed plate over the map, a brass rod across the seam with tassels, and the strip hanging as the cloth with a pointed hem. Dragging the strip away or hiding it parts them again; a round map is unchanged. High contrast keeps the plain corners.
- Mail waiting is a small lit slot on the map's top band instead of the game's envelope.
- The minimap drawer also gathers the buttons other addons make themselves, so they no longer sit over the map's own buttons.

### Group board (1.4.0)

- The group board drags by its title and edges and opens where you left it. It is opaque, wider, so names fit, and shows 12 rows before it scrolls.
- After **Search the list**, a thin bar runs over the rows until the game answers, and an empty board says it is searching.

### Fixes (1.4.0)

- The herb pouch card shows its herbs. The game drew the pouch under the bag window; the bag window's holder now rises while a pouch is docked.
- On a loot roll, the Best use line sits inside the roll card, lined up with the item icon, on one line.

## 1.3.0

<!-- SMOKE steps 33.1233 to 33.1325 -->

Vanguard keeps more of the errands for you. It remembers where you met each NPC and points you back, sorts your bag for town with a button for each errand, says where to level next and puts your places on the map. A watch list calls out missing buffs, procs and cooldowns, smart buttons fill themselves with your best food and potions, a wanted list follows the items you're after into dungeons and trade chat, and the group board reads the game's own group list. You can also share settings and plans as plain text, and a bad login now starts safe.

### Town and errands (1.3.0)

- **Places** remembers where you met each merchant, trainer, bank, auction house, flight master and mailbox. A merchant's tooltip says when you were last there and what on Keep stocked you can buy from it. **Show** on Keep stocked, `/vg ranks` and the Town run card sets the waypoint to that spot.
- **Where to get it** (`/vg where`, or a click on the craft queue's short note) lists everywhere you can get what you're short of, nearest first: bags, bank, your other characters, merchants and the auction house. **Leave a note** reminds another character to send the items.
- **Item rules** (the bags' Groups menu → Rules for held item, or `/vg rules`) shows every rule Vanguard has for one item, and whose rule each is, in one window. It warns when two rules clash, such as an item that is both sold and kept stocked.
- **What Vanguard remembers** (General → Remembered, `/vg remembers`) lists everything Vanguard keeps for you, with counts and dates. **Forget...** empties one row.
- **Sorted for town** (Bags → Cards by destination in town): in a city or an inn, the bag's first cards read Keep, Sell, Bank, Mail to a name and Post. Each card's button does its errand while the matching window is open.
- **After the trainer** (WoW Forever): when you close a trainer, a card lists each new spell or rank and where it sits on your bars. **Swap** puts a new rank on its button and **Place** puts a new spell on an empty one. Spells learned from talents get the same card.

### Questing and the map (1.3.0)

- **Path** (WoW Forever): **Where next** at the top of the quest log (or `/vg path`) lists up to four zones for your level, each with the quests you hold there, the quests you can pick up and whether you know its flight point. It also lists the dungeons in range and the quests you've outgrown. **Take me** points the arrow at a quest giver there.
- **Map layers**: the world map's **Layers** menu shows flight points (faint until you've found them), dungeon entrances, your places and the herbs, ore and chests you've found, on the map and on the minimap.
- **Paste a plan**: paste a list of steps (go to a spot, take a quest, train, reach a level) into `/vg import`. A card shows the step you're on and points the arrow, and the steps the game can see tick themselves. **Copy character as text** gives the details a plan is written from.

### Every pull (1.3.0)

- **Watch list** (Combat tools → Watch list): an icon by your character, a chat line and a sound, or a spoken line with **Say it aloud**, when your class buff is missing, a weapon has no poison or imbue, a proc lights, a cooldown is ready, or your debuff on the target is about to end. In an open-world fight a missing buff waits until the fight ends.
- **Smart buttons**: a row of buttons that always holds your best food, water, potions and bandage, plus **Go fast** for your mount or travel form, with key bindings.
- **Never full**: when your bags fill while looting, a card offers to drop the cheapest stack, a grey first and never a Keep stocked or quest item. With faster auto-loot on, the best loot is taken first.

### Dungeons and groups (1.3.0)

- **Wanted list**: the Want key, or `/vg want`, puts the item under your mouse on your list. Its tooltip, its loot roll and the dungeon card then say so, trade chat rings when someone links it, and the Wanted card says where each item comes from.
- The **dungeon card** names the drops on your wanted list, gear from the game's journal that beats what you wear, and your kills and wipes from your last time there.
- On WoW Forever, the **group board** shows groups from the game's own group list beside chat posts. **Search the list**, **List my group** and **Post in chat** sit under the board's rows. **Find a group** in the quest log opens the board for that quest's dungeon, and an invite from a group you whispered shows the door card.

### Settings and safety (1.3.0)

- **Settings you can say**: **Copy settings as text** (Profiles → Share) writes every setting as a plain line. Pasting lines into `/vg import` shows what each would change, and it refuses, with the reason, any line it can't read rather than guess. **Try for 10 min** and **Put back** work as for a profile.
- **Safe start**: when a login goes badly, the next one starts with Vanguard's parts off and a card offers **Go back** (your last good backup), **Turn off** (the parts that failed) or **Start**. **Start safe at the next reload** (Feedback) or holding Ctrl and Shift while the game loads asks for it. Each character is judged on its own.
- Merchant, vendor memory, Places, change history and the Level-up card wait for a fight to end, then catch up: a repair or junk sale at a merchant you opened in a fight happens as the fight ends.

### Look (1.3.0)

- Setup's Look step names the other looks under the theme rows.
- With Vanguard's look off for cooldowns, the game's Cooldown Manager rows sit clear of the action bars, and the character model's buttons have a gap between them.

### Fixes (1.3.0)

- A fight in a dungeon no longer fills `/vg errors` with an aura error, and logging in inside a dungeon no longer reports "script ran too long".
- The herb pouch card is never left empty.
- The self-test no longer lists a module's note beside its name as overlapping text.
- Test mode keeps a reference check of the game's own answers, so the test client can be checked against the real one. **Run the reference check** is on Feedback → Test mode.
- After a /reload in the middle of a pull, nameplates no longer freeze when the fight ends. Target changes in an instance fight keep the plate borders and aura icons crisp.
- With Fade players out of range ticked again, raid tiles fade again within a second.
- A merchant's quantity window no longer leaves its Stack and Max on a bag stack you split later.
- Vanguard's moved frames leave Edit Mode clean.
- On Retail, the bag's Bank card banks into the bank tab that is open.
- **Map** in the quest log opens the world map on your own zone with the quest selected, without the error it could leave behind.
- The Click casting page no longer has a button that opens the game's own click bindings window; a line says how to get there instead, so the game's window saves its changes.
- A merchant's Stack and Max say to let go of a held key rather than doing nothing while you walk.
- A boss killed after a /reload in its fight counts on the dungeon card.

## 1.2.1

<!-- SMOKE step 33.1232 -->

A fix for the options window, where some cards in 1.2.0 showed only their titles.

### Options (1.2.1)

- Every options card shows its settings again. In 1.2.0, General's Layout and Common problems tabs, the Raid frames page and some other cards stopped at their titles and lay over each other, with an "errors caught" line in the footer. Clicking a switch's pill still flips it.

## 1.2.0

<!-- SMOKE steps 33.1194 to 33.1231 -->

A smoother start and a Vanguard that notices more: setup opens on your screen's sizes, a light start puts in just the HUD, and Vanguard offers a switch when you keep doing its job by hand. It remembers more for you (a card when you level, a bank run, vendor finds, an away board, what a trade is worth), click casting gets a practice drill, and Test mode lets your ordinary play fill in the in-game checklist.

### Setup and options (1.2.0)

- On a first run, setup's screen step opens on your screen's sizes, the Look step offers Slate and brass or the Classic look, and the Layout step can put in just the HUD and leave everything else off.
- The Modules page has one switch for every module in an area, and **Fit my screen** (General → Layout) sizes Vanguard to your screen in one press.
- **Window size** (Game windows → Moving) sizes the game's big windows, out of a fight.
- A HUD layout that needs a wider screen says so, under General → HUD layout and once a session.
- **How much Vanguard tells you** also covers the helper lines Vanguard writes in chat unasked, and what can't happen in a fight is said one way everywhere.

### Vanguard helps with itself (1.2.0)

- **Noticed**: when you keep doing by hand what a Vanguard switch does (repairs, declined duels, quests and more), it offers that switch once, on a card after the fight.
- **Move in**: point at a frame of the UI you used before, pick the Vanguard piece it is, and that piece takes its spot and size. **Put back** undoes the last one.
- **Point back**: hovering an options row outlines the frames that setting places.

### Town and memory (1.2.0)

- A **Level-up card** after each level on WoW Forever shows what your trainer has and its cost, gear you or your other characters hold that you can now wear, talent points with your plan's next pick, dungeons now in range and an empty bag slot. The XP bar's tooltip says what training costs.
- **Bank run**: a button under the bank window takes what Keep stocked, the craft queue and Instance prep are short of, and **Put back** returns it while the bank is open.
- **Vendor finds** under Deals in the auction house lists limited-stock items from merchants you visited that are worth more at your prices after the house's cut.
- **Away board**: the AFK screen lists the whispers, Chat watch hits, a group post that fits you and auctions sold while you were away.
- **Fair trade**: a line under the trade window says what each side is worth at your prices, with a mark when the other side changes something. It never touches Accept.
- Town run also counts ammo running low, food or water far under your level when a merchant you know sells better, and a profession at its cap when a trainer you know teaches the next step; a cross on the card sets a reason aside. Best use's verdict on a roll shows on the game's roll window.

### Click casting (1.2.0)

- **Drill** on the raid preview (Click casting, under Try it): fifteen rounds of a pretend fight on the sample tiles, each judged against your bindings. Nothing is cast.
- Your keys marks each key or mouse button that click casts over the raid frames, green when that is all it does and amber when it has a second job, and says what it casts.

### Test mode (1.2.0)

- **Test mode** (a tab on the Feedback page, off until you switch it on) notes each step of the in-game checklist you play as usual, checks it worked where Vanguard can tell, and lists what is still to see. It watches 86 steps, and in a fight it only counts.
- Its self-test opens every options page and looks for text cut short or drawn over other text, buttons over each other, parts that take a switch's clicks and HUD frames off the screen. A fight or closing the window stops it where it is.
- **Copy my results** gives a plain block with the build, the steps, the readings and the self-test, and no character or realm names.

### Look (1.2.0)

- Window shadows are lit from above: faint along the top, stronger below and beside. **Shadows around windows** (General → Bars) turns them off.

### Fixes (1.2.0)

- A click on an options switch's pill flips it again with Point back on.

## 1.1.0

<!-- SMOKE steps 33.1137 to 33.1139, steps 33.1147 to 33.1149, steps 33.1159 to 33.1193 -->

Help where you need it: a tab of common problems that points to their fixes, a way to ask what any part of the screen is, a list of your recent setting changes with Undo, a raid ready list, and a group board that puts the groups that fit you first. Vanguard also remembers more for you (a town run, the best use of an item, the spells you use), setup gets a check-up and a safe way to try a preset, notices speak with one voice, and the auction house gets a posting loop and a front desk.

### Options (1.1.0)

- General has a Common problems tab: fifteen everyday problems, each with the setting that fixes it. A click opens the right page with that setting marked, and `/vg fix` opens the tab. Setup's last step points to it.
- **What's this?** (under General → Layout, `/vg what`, or a key you bind) lets you point at any part of the screen to see what it is and which Vanguard part draws it; a click opens its settings, a right-click unlocks the frames, and Escape or a fight ends it.
- Profiles has a Recent changes card that lists the settings you changed, newest first, each with Undo, and Back to here returns the profile to an earlier point. `/vg changes` lists them too.

### Instance prep (1.1.0)

- In a raid the Instance prep card also lists a missing flask or elixir and a missing food buff, shows your fire resistance in Molten Core and Onyxia's Lair, and names a missing Onyxia Scale Cloak at Blackwing Lair. **Raid list in a raid** switches it off.

### Group board (1.1.0)

- On WoW Forever the posts that fit your level and role go to the top, the dungeons you hold quests for first, with an accent bar and a tooltip that says why (**Posts that fit you first**). **Chime when a post fits you** *(off)* plays a sound and shows a toast for each new post that fits.

### Town and memory (1.1.0)

- **Town run**: "Town N" on the info strip counts what waits for you in town (grays to sell, stock you are short of, finished quests, mail, spells at a trainer), and its card lists each reason. The card shows after you log in, as you enter a city or an inn and as a flight starts; `/vg town` opens it.
- **Best use** adds one line to item tooltips and loot rolls: auction it, sell it to a merchant, keep it for your stock list, or wear it.
- **Train what I use**, under a class trainer's window, learns the ranks of the spells on your bars and the spells new to you, and leaves ranks you never placed.
- The options search also finds items your characters carry, what merchants you visited sell and quests you turned in, and a profession's crafting panel shows its cheapest next skill point.

### Help and setup (1.1.0)

- **Check my setup**, on the Common problems tab, lists what looks wrong (frames that overlap or sit off the screen, bar buttons with no key), each with its fix.
- **Safe try**: a preset or a pasted profile string lists what it would change, and **Try for 10 min** puts it all back by itself, through a reload, unless you press Keep.
- **Take a postcard** takes a screenshot of the world with a slim caption, and **Clean UI shot** one of your UI with names, chat and gold left blank.
- `/vg import` takes any Vanguard string (click casting, talents, stat weights or a profile) and opens the import it belongs to.

### One voice (1.1.0)

- Vanguard's cards and toasts take turns in one notice spot you can move (the Notices handle in `/vg unlock`) and wait out a fight; **How much Vanguard tells you** turns them down, and `/vg notices` lists this session's.
- The `/vg` commands in Vanguard's chat lines and in What's new are links: a click runs the command or opens its page.
- **What you play** (General → Layout) is the role that setup, click casting's starter layouts, Gear upgrades and the group board start from.

### Auction house (1.1.0)

- Posting's Bags list prices every sellable thing in your bags, with a ledger note on each; tick what to sell, **Refresh prices** asks the house for the latest, and a Posting run walks only the ticked rows.
- The suggested price skips a tiny bait listing under the rest, Your auctions says how many units are ahead of yours, and the Sell card shows seven days of lows.
- Search rows say how a price compares with the usual one, and with **Usable only** a gear search shows the slot and how much better each piece is than yours. A search can be pinned, an item shift-clicked or dragged onto a list, a named list priced as a shopping trip and bought with **Buy next**, and after one buy the next close listing takes one press (**Keep buying**).
- The house opens on a **Front desk**: what sold or came back since your last visit, undercuts, what your bags would fetch and what to restock, each with its button. `/vg ah ledger` opens the auction ledger anywhere.

### Look (1.1.0)

- With the Standards HUD, your banner and your target's are a fifth taller and a little wider, still clear of the Cooldown Manager's row.

### Fixes (1.1.0)

- With nothing caught this session, `/vg errors` opens the bug log from earlier sessions.
- Pointing at a bag on the bag bar, or at a bank bag slot, no longer raises a Lua error from Best use.
- Town run's trainer line clears once you've trained: skills like Dual Wield or Mail, and later ranks of talents you didn't take, no longer keep it up. It counts your sell list only while **Offer to sell your sell list** is on.
- **Take a postcard** fades your UI out of the shot instead of hiding it, so the game's own windows stay clean afterwards, and the notice spot sits below the quest arrow.
- After a fight Edit Mode's handles come back, a folded quest tracker stops sorting and ticking, and a raid tile no longer redraws when nothing about its player changed.

## 1.0.1

<!-- SMOKE steps 33.1153 to 33.1158 -->

A fix for the herb pouch on WoW Forever, the known bug 1.0.0 shipped with.

### Bags (1.0.1)

- With the combined bag in sections, the herb pouch's card is there whether you open the bag with the backpack key, the backpack button or the all-bags key, and closing the bag closes the pouch too, so no empty pouch window is left behind.
- A click on the herb pouch on the bag bar, or its key, opens and closes the whole bag with the pouch's card in it. In a fight the button stays the game's, and the bag catches up when the fight ends.
- The plain grid, a window for each bag, the gamepad interface, Retail and the keyring work as before.

## 1.0.0

<!-- SMOKE steps 33.1146, steps 33.1150 to 33.1152 -->

Vanguard 1.0, made from the 0.9 test builds of this week: the bag kit, the raid frames' new look, the auction house workbench, options as cards and one-click setup, then a stabilization pass. This release adds rounder scroll bars and cuts the memory Vanguard churns through in a busy city. It shipped before every step of the in-game core path was played on it (Cliff's call, 2026-12-10); what has been checked in the game is in [smoke-results.json](smoke-results.json), and the herb pouch card's known bug is fixed in 1.0.1.

### Look (1.0.0)

- Every scroll bar has a slim recessed track with round ends and a soft edge, the thumb a rounded bar inside it, and the guild window's member list and chat bars now sit inside their lists.

### Performance (1.0.0)

- In a busy city Vanguard makes far less garbage for the game to collect: the chat dock no longer lays out its edit box and tabs again on every frame after a resize, player nameplates skip the quest-mark lookup no player needs, and the cooldown glow, boat timer and info strip ask the game less often.
- `/vg mem` names the Vanguard handlers that made the most garbage over its minute, so a report says where the churn comes from.

## 0.9.18

<!-- SMOKE steps 33.1133 to 33.1136, steps 33.1140 to 33.1145 -->

The last test build before 1.0.0: controls across the options and auction windows line up, the auction tabs match the game's, and fixes from a stabilization pass for buying, posting and spells waiting for a target. None of it has been checked in the game yet.

### Look (0.9.18)

- Options cards, click casting's hover keys, the auction Sell card, the Ledger and the raid tools bar line up: controls share one edge, and a new check keeps near misses from coming back.
- The auction house's Search, Posting and Ledger tabs match the game's Buy, Sell and Auctions tabs (same small caption, never narrower), and only one tab is lit at a time.

### Fixes (0.9.18)

- Buying a commodity at the auction house: going to one of the game's own auction tabs now gives up the price you were about to confirm, Confirm refuses a price that has run out, and a dropped search can no longer make chat say nothing was bought when it was.
- A Posting run no longer counts a late listing from a run you stopped.
- Over a Vanguard auction page, the game's Buy tab now takes a click straight away (before, it needed a click on another tab first).
- With a spell waiting for its target (Disenchant, an enchant, a stone, a poison), mail presets, Sell, the junk sale and sending a bag group to the bank no longer use your bag items, so the spell can't land on the wrong item.
- After a reload in a fight, the game's own swing bars no longer show beside Vanguard's swing timer.
- The Click Casting window's list headers no longer light up like rows.
- Replace on the stat weights import question after switching Gear upgrades off no longer raises a Lua error.
- The info strip does less work when a figure on it changes, such as the frame rate in a fight.

## 0.9.17

<!-- SMOKE steps 33.1129 to 33.1132 -->

A test build before 1.0.0: the herb pouch and keyring become cards in the combined bag, a big raid's grid stands clear of the Standards banner, and the auction house's page tabs, Ledger totals, options card and the game's Auctions page are tidied. None of it has been checked in the game yet.

### Bags (0.9.17)

- On WoW Forever, the bag in the fifth bag slot (a herb pouch) and the keyring are cards in the combined bag, under Consumables, with their slots six a row like any card. Click a title to fold one. No separate window covers the cards any more; with **Combined bag in sections** off they are the game's own windows again.

### Raid frames (0.9.17)

- With the Standards HUD layout, a 25 or 40 player raid's grid stands above your player banner instead of on top of it, and Dead and Offline are centred in their tile.

### Auction house (0.9.17)

- Search, Posting and Ledger are boxed tabs as tall as the game's own, and the open one joins the window. The Ledger's totals line sits under its last row.
- The Auction house card under Town and gear starts with the auction helper's own switch, then **Search, Posting and Ledger pages**.
- The game's Auctions page lines up: the Auctions and Bids tabs sit over their list, Cancel Auction is level with the lists, and the column headers reach the list's edge.

## 0.9.16

<!-- SMOKE steps 33.1105 to 33.1128 -->

The second test build before 1.0.0: the auction house gets Vanguard's own Search, Posting and Ledger pages, a Posting run that offers your bags item by item, buying in two presses, and fixes to how posts and prices are counted. None of it has been checked in the game yet.

### Auction house (0.9.16)

- The auction house has three Vanguard pages, Search, Posting and Ledger, in their own row beside the game's tabs. The game's tabs stay where they were.
- Search finds items by name, level and category, pages to the end of a busy category, and shows item level and suffix columns.
- Posting puts a whole commodity lot up in one press, and identical items up as one multisell with progress and Stop. A receipt line shows the house cut against the vendor price.
- Posting run: one press goes through what your bags can sell and offers each item with its price. You press Post, Skip or Not for sale for each one, and you can bind Post and Skip to keys.
- The Ledger page shows sales, purchases and deposits.
- Buy with buyout in two presses (Buy, then Confirm) from Search and Deals. Buy next on Keep stocked buys the next item on the list.

### Fixes (0.9.16)

- A post counts only when the game says it was listed. A refused post keeps its stack on the card and shows the game's reason.
- A full price store never drops prices of items on your lists, on Keep stocked or in your bags. **Clear prices** is a button under Town > Auction house > Scans and lists.

## 0.9.15

<!-- SMOKE steps 33.1086, steps 33.1091 to 33.1104 -->

The test build before 1.0.0: raid frames in the HUD look, the combined bag as cards you watch fill, rounded spellbook tabs, a fix for the talent search with the gamepad interface, and small fixes from a bug hunt. None of it has been checked in the game yet.

### Raid frames (0.9.15)

- Raid tiles take the HUD look: Shield cuts their two left corners so the grid points one way, Rimmed rounds them, and Hairline and Tabs keep them square. A class-coloured strip runs down each health bar's left edge.
- Missing health has room for four digits at 40 players, and Dead, Ghost and Offline show as a whole word in the middle of the tile.
- A debuff you can dispel shows its type-coloured edge and letter without a wash over the bar, and your target wears an accent ring just outside its tile.

### Bags (0.9.15)

- The combined bag is a set of cards in two columns (fresh loot, your groups, quest items, equipment, consumables, trade goods, other, junk and free space). Click a card's title to fold it; a search opens every card.
- New loot stays on the Fresh loot card until you press Put away or close the bag, so nothing jumps from under the mouse. Junk shows its count and value, and Free space holds one real empty slot to drop an item on.
- A meter on the money line shows how many slots are free, turning warning and then danger as the bag fills; its tooltip gives this session's haul. **Gained ribbon beside the bag** (Bars and bags) lists a burst of new loot beside the open bag.

### Spellbook (0.9.15)

- The spellbook's school tabs are rounded squares with their icons cut to match, a small gap above the page.

### Fixes (0.9.15)

- On WoW Forever with the gamepad interface on, the talents page's search box and its options arrow stay in place, with no error each time the window opens.
- A greyed option says why it is greyed. On raid tiles the dispel edge rounds under Rimmed, Shield's cut no longer clips the first debuff icon on 25- and 40-player grids, and Offline or Dead no longer overlaps the name on short tiles. Spellbook school icons stay inside their rounded tab at 1440p and 4K.

## 0.9.14

<!-- SMOKE steps 33.1073 to 33.1085 -->

One-click setup, the options window as cards in one column, the style guide's review carried to every input, edge and button, and a fix for a world map waypoint error. Most of this has not been checked in the game yet.

### Setup (0.9.14)

- Setup's Layout step has **Use recommended for my role**. After backing up your profile it applies the layout marked for your role, your screen's preset (Fit my screen on a narrow screen) and every step's recommended switches, then shows All set with what changed and Undo setup.

### Options (0.9.14)

- Options pages are cards in one scrolling column, each with its title along its top. The page list is grouped under Combat and World, every control sits in one column, and Reset this page is in the footer. Modules is one list of cards, each saying how many of its modules are on, and Action bars shows one bar at a time, picked under Each bar.
- A setting that only matters while a switch above it is on sits one step in under that switch and is greyed while it is off; pointing at it says which switch turns it on. A greyed button says why in its tooltip.
- A click on a slider's value lets you type one (Enter takes the nearest step, Escape leaves it as it was), and a faint tick marks the slider's default.
- With the keyboard, a setting shows its tooltip and note as Tab lands on it. A PROFILE label sits before the profile picker, and setup and What's new put their title on the left.

### Look (0.9.14)

- The unlock popover's Anchor, Side and Match lists open over the popover, so their choices show on their own backdrop and can be picked at any text size.
- Edit boxes, check boxes and radios show their edge at rest, accent colours keep their text readable, and a state never stands on colour alone. High contrast gets stronger edges and states.
- Buttons the game set flush against each other keep a small gap, buttons lift by their fill alone, and the raised tiles you click (the raid tab's class buttons, the group finder's role and category tiles) lose their bevel.
- The game menu's buttons light under the mouse, the selected tab loses its white outline, dropdown menus take the soft edge, number boxes centre their figure, the guild's Invite Member spans the member list, and an empty list shows one muted line at its top.

### Fixes (0.9.14)

- A waypoint another map addon sets with a Ctrl-click on the world map no longer raises a Lua error on every coordinates update: Vanguard reads it from a plain map position.

## 0.9.13

<!-- SMOKE steps 33.1037 to 33.1044, steps 33.1050 to 33.1072 -->

A softer, rounder look: rounded corners by default, soft edges inside windows, slim meters, controls that stand a step above their card, and options tabs on one row. Also the bank in one piece, the last game windows in the Vanguard look, and fixes for profiles, key setup and The keep. Most of this has not been checked in the game yet.

### Look (0.9.13)

- Corners are rounded by default, by size: windows round the most, cards and popups less, and buttons, dropdowns, edit boxes, check boxes and radios a little, whatever the Corners setting. Square is still under Look, and a profile that had picked square corners keeps them. The HUD keeps its own shapes: unit frames, raid tiles, cooldown icons, action buttons and class bars stay square.
- Edges inside windows are soft and stay black outside, controls stand a step above their card in every look, a selected row is a rounded pill, and game window tabs are rounded where they hang and square where they meet the window.
- Progress bars in windows (the quest log, reputation and skills, reading bars, the away screen's XP) are slim meters on a faint track.
- The HUD's bottom row (the bar backing, the meter, and the bags and menu strip) takes the chat panel's colour and strength, so it reads as one surface.
- Options pages keep their tabs on one row, the rest under More. Look is in groups, and a setting's hint shows when you point at its ?. A note that leads into the rows under it stays a line.
- Look changes apply without a reload, a look that changes the minimap's shape offers the reload it needs, and Shield corners switched in a fight wait for the fight's end.

### Windows (0.9.13)

- The bank is in one piece, with the game's border, shadows and button art gone. The guild window's community list is readable again, and the profession Filter label uses the theme's text colour.
- On Retail the dungeon finder's ready popup, the talent loadout dialogs and the hero talent choice take the Vanguard look. The currency transfer log sits beside the currency tab.
- In a vehicle with its own bar, the game's vehicle bar stays hidden and bar 1 holds the vehicle's abilities, with Vanguard's exit button. With the exit button off, the game's bar comes back.

### Fixes (0.9.13)

- Profiles: a reload in a fight keeps the profile's Edit Mode layout, and a layout brought by a Layout string or Copy here is used at the next reload (one picked in Edit Mode meanwhile wins). Your own profile string from before 0.9.13 still matches the profile it came from, and a partial import upgrades the profile before merging into it.
- The keep measures the bag and menu bar where they stand after a drag. Key setup gives a button past the bar's button count its own reason, and Officer loot's Clear forgets only the reserves its question counted.

## 0.9.12

<!-- SMOKE steps 33.1020 to 33.1036 -->

Smoother windows with the seams between their parts closed, and fixes for an icon error after posting your last stack at the auction house and a Calm HUD error.

### Windows (0.9.12)

- Game windows read as one window each: one edge per window, wells that meet on a single line, and money and cost lines on the window's panel instead of in boxes of their own, in the bags, the vendor, the character window, mail, trade, the guild bank, the auction house, the collections, the guild and friends windows, the map, the game's options, the calendar and more.
- Bottom tabs the game hangs from a corner sit below the panel's edge, the vendor's class filter keeps a theme arrow, the macro window's text box is a field, the stopwatch's buttons sit side by side, and on Retail the world map's quest panel tabs are theme side tabs.
- Vanguard's own windows, the cast bars, tooltip, meter, menu strip, chat buttons and minimap lose the same seams, and under High contrast each well keeps its grey line.

### Fixes (0.9.12)

- Auction house: posting the last stack of an item no longer raises an icon error, and the card keeps the item's icon.
- The Calm HUD never compares a mouse value the game holds secret, so it raises no error.
- The keep: the gatehouse follows your cast bar's spell icon and the towers sit on the wall. The druid mana strip stays under the player frame's point, the minimap stands a pixel inside its holder, and chat's voice and text-to-speech icons wear the theme's text colour.

## 0.9.11

<!-- SMOKE steps 33.1017 to 33.1019 -->

Heraldic dress for your frame and your target's under Centered and The keep, a trimmed wall for The keep, and the chat back in its corner.

### Frames and HUD (0.9.11)

- Under the Centered and The keep layouts, your frame and your target's wear a heraldic dress (not under the Tabs or Hairline look, or while the Versus deck holds them): the level and name on one centred plate, a brass crossbar with a finial and a tassel at each end, a shaded inner band round the health percent, and a diamond capping the shield's point. A long name is cut short of the frame's ends, and the target's cast bar sits a little higher to clear the plate.
- The keep's wall gets merlons along its parapet, a tower with a brass cap at each end and brass studs along its foot. With the cast bar moved away, the merlons run where the gatehouse stood.
- Under The keep the chat stays in its bottom-left corner when it clears the wall, and moves up over the wall's left end only when it would reach it.

## 0.9.10

<!-- SMOKE steps 33.967, steps 33.985 to 33.1016 -->

Heraldic banners for the Standards layout, a bug log that keeps what went wrong across reloads, the bag's sections kept in a fight, a mouse click on Vanguard's bars that acts when you let go, and fixes for fights and raids, key setup, profiles, the merchant, the auction house, quests, chat and game windows.

### New (0.9.10)

- Standards: under the Standards HUD layout the big banners get a heraldic dress (a brass crossbar with finials, tassels, a shaded header band and a hem diamond), the level and name sit centred on a name plate over the banner, the target's buffs stand clear of the name, and the raid target icon moves beside the plate.
- The in-combat mark is a badge, white swords on a dark disc in a vermilion ring, in every layout.
- Bug log: the Feedback page's Bug log card keeps the errors Vanguard catches after you log out, on any character of the account, each with where you were and how the UI stood. Note a bug (or `/vg bug` with your words) adds your own note and a screenshot, Open the bug log lists the newest entries, Clear the bug log... empties it, and Screenshot each new error takes a picture when one happens.

### Bars and bags (0.9.10)

- A mouse click on a Vanguard bar acts when you let go, so dragging a button to another slot moves it without using it, and sliding off before you let go uses nothing. Keys act as the game's key-down setting says, as before.
- The bag keeps its sections in a fight instead of falling back to one grid, and on Retail the game's other bag windows, the reagent bag's included, follow the search words.

### Fights and raids (0.9.10)

- A moved window, the talking head and the Cooldown Manager rows keep Vanguard's spots in a fight, a talking head set to Hidden stays quiet, and after a reload in a fight only Vanguard's cast bar shows.
- Raid tiles keep their icons and layout when the raid grows past 10 or 25 or the grid scale changes, hover keys keep working on the tile under the mouse after a talent swap, and threat reads every raid member.
- Switching the Calm HUD or the aura icon size in a battleground raises no error, the talent order window opens in a fight the first time, and a module's visibility setting changed in a fight applies when the fight ends.

### Keys, setup and profiles (0.9.10)

- Key setup's Apply shows a spell or rank learned while Ready was open, an unticked key 1 to 6 stays unticked, Set up keys survives a reload in a fight, and click casting binds the spell you know now and leaves out one you no longer know.
- Setup keeps its backups until it ends, so Undo setup puts back the profile from before setup even after a reset, an import or a profile switch, and a profile switch during setup starts setup over on the new profile.
- Exit without saving after an unlock puts back every profile used while unlocked, and reset questions act on the profile they asked about.

### Town, quests and chat (0.9.10)

- Merchant: Max buys what its line says, the cost line follows your gold, bag room and stock, and `/vg sell` keeps an item's random suffix. The bank you saw is still remembered after a read that finds every slot empty.
- Auction house: Post sends only what the card shows, Cancel auction? checks again on Yes and closes with the house, a list keeps its search running while an opened item is on the game's Buy tab, and Rename renames the list it names.
- In a fight a quest talk handed to the game's window shows in one window, and a quest log reward item after a currency choice links its own item.
- Chat tabs: Rename and the Show switches act only on the tab the page names.
- Game windows: a moved window stays put when the game refuses to open another, and the add-on list and the WoW Forever group finder show a grey mark for a partly ticked entry.

### Frames, plates and tools (0.9.10)

- Hidden power shows the percent or missing amount you picked, a new target, focus or pet drops the old unit's cast bar end flash, and a names-only plate takes a class colour that arrives late. On Retail 12.1.7 the soft-target icon over a plate is the gamepad one.
- A meter spell panel opened in a fight fills or closes when the fight ends, the stat weights wizard names the role its weights were loaded for, and on Retail Decline group invites from strangers declines them again.

## 0.9.9

<!-- SMOKE steps 33.923 to 33.966, steps 33.968 to 33.984 -->

Questions before the things you can't take back, the Calm HUD's right-click menu back on your frames, and fixes across UI scale changes, raid frames, the bank, the auction house, other-language clients, quests and chat.

### Questions first (0.9.9)

- Reset all positions, Reset theme, and Delete and Copy here on the Profiles page ask a danger question first, so a double click does nothing; Import stat weights asks before it replaces weights you set by hand.
- Keep these settings, Start fresh or a pasted string put the login Restore question away, Restore into the profile in use says to reload before you change more, and Reset profile does nothing if the profile in use changed while its question was open.
- A second paste box or Cancel ends an import in progress, and undercut marks are forgotten when the auction house closes.

### Unit frames, bars and HUD (0.9.9)

- With the Calm HUD on, right-click anywhere on your frame or your target's opens its menu again.
- Icon insets, one-pixel rules, combo point pips, the druid mana strip and your buffs' row count are placed again after every UI scale change.
- Bar 1 shows in a vehicle, a possess or an override bar on every visibility choice but Hidden, a slot that gets an action by a page change in a fight takes clicks at once, and the action button icons keep a skinning library's placement.
- A player's class colour and icon follow once the game delivers the class, and on Retail an empower stage mark keeps its width.
- Fades: a fade that turns back starts from where it is, a fade playing when a fight starts ends within the combat length, a cast bar set below full opacity keeps it while it fades, and closing the options window twice plays one close.

### Raid frames and nameplates (0.9.9)

- Raid tiles settle once as members join, your heals stay on your own tile after the roster shifts, and a member's class colour follows when the game delivers it.
- A names-only plate has no click area, as the game's own, and a plate's click area follows its name-only state when the fight ends.
- Raid healing: Enter in the Buffs to watch box saves the list, a buff switch clicked while the box has the cursor edits the box's list, and a refresh leaves a half-typed list alone.

### Bags, auctions and town (0.9.9)

- The bank you leave in a hurry is still remembered, a bank that reports no slots keeps the remembered bank, a burst of bank events reads the bank once, and a character that picks a side after starting neutral takes its own record.
- Auction house: a big scan ends smoothly and survives a reload, the Filters dialog closes with the house, the undercut choices show your client's coin letters, a typed price that rounds to 0 copper is no price, and on Retail Gear upgrades judges two item levels of one item apart.
- Max, a clicked listing and the per unit toggle end the typing in the box they change, and an item typed by its ID takes its name when the game loads it, on lists, the Gaps card and the instance prep card.

### Other languages (0.9.9)

- Profile names keep the letters of every language, a typed decimal comma counts on a comma client, large numbers use the client's thousands mark, and class names in messages are the client's own.
- The group board reads posts with Russian punctuation and Chinese posts without spaces, an item the game has not loaded yet is named in your language, and capitals headings write the German ß as SS.

### Quests, chat and tools (0.9.9)

- Quest reward cards link on Shift-click and try on with Ctrl-click, in the dialog and the quest log, and never pick a choice; Shift-click on a quest, a tracked achievement or a recipe links it while a chat box is open.
- Switched off in a fight, auto-accept answers no summon afterwards, the talent planner spends nothing, and the quest log gives its key back to the game's.
- A chat window's bar rules and edit box rails follow its Scale, closing the talents window leaves other tooltips alone, and an imported layout name prints as plain text.
- `/vg filter`, `/vg craft`, `/vg prep` and `/vg ah prices` read their words in any case, `/vg loot remove` reads its text as add does, and the Add a reserve box closes once a reserve is kept.
- A frame or module that comes up inside a situation takes its override at once, the open options window shows a change made by a typed command, and the addons button says so when a fight stops unlock.

## 0.9.8

<!-- SMOKE steps 33.837 to 33.922 -->

Two new things for groups: friendly players' plates as names only in dungeons, and your HoTs on WoW Forever's party and raid frames. Also fixes across frames, options and setup, game windows, bars, the map, quests and chat.

### New (0.9.8)

- Nameplates: Friendly players as names only (the game's setting) keeps your group's plates to their names in dungeons and raids, where the game keeps friendly players' plates. Enemy plates keep Vanguard's look.
- Raid auras: on WoW Forever your HoTs show on the party and raid frames, at the bottom right of each tile with a sweep, the one ending soonest rightmost. A long buff you cast shows only in a slot they leave free.
- General: Check graphics, Apply graphics and Undo graphics buttons under the Layout tab's fold do what `/vg graphics` does.
- Unit frames: an overshield mark on the player, target and party frames.
- Raid healing: the buffs you type to watch get their own Buffs to watch tab.

### Unit frames, HUD and auras (0.9.8)

- Names stop short of the power text, a name tab can grow past half its frame up to the inner corner's marks, and the pet and focus frames carry no name tab at Like the game's spots.
- A frame too narrow for its level beside the number hides the level, and shows it again under Tabs.
- The status marks start in the inner corner past the raid target icon, and the status chip clears the crown, role and PvP marks and the name tab.
- Cast bars: the spell name ends where the seconds begin, the seconds' box holds 00.0 and follows Text size, the target's cast bar lifts with its buff rows, and on Standards it stands further out.
- Auras: the target's buff row stops short of the threat percent, the smallest icons draw a smaller stack count, the weapon enchant cell follows Timer numbers, and the fallback HoT row shows the HoTs ending soonest.
- Nameplates: a name-only plate's raid icon stands over the name, and the cast bar's texts fit inside the bar.
- Raid frames: names keep room for seven letters, the big raid sits lower on short screens, and the raid preview slides the options window clear of its sample tiles.

### Options and setup (0.9.8)

- The search list closes when another page opens or on Escape, a blank search lists nothing, and Tab onto Reset this page no longer jumps to the top.
- Reset profile clears the changed dots, the reset arrow stays inside its card, choice labels start with a capital, and the header's profile picker shows the bare name with the full name in a tooltip.
- A row whose value can't be read no longer stops the window opening, and a colour the accent box can't read goes back to the accent in use.
- Show a grid while moving applies at once while unlocked, and Exit without saving puts back the HUD layout chosen before unlock.
- Movers: a narrow frame's handle keeps its frame's width and widens when its name wraps taller, and a closed window's handle stays on the normal layer.
- Setup can be dragged by its title on every step, the Move things page says Next locks the frames, a switch flipped in setup shows on the page behind it, and the Combat step finds its bar rows on translated clients.
- Theme: each variant has its own hover fill, bevel and well edge, High contrast's thick ring is only on accent-bordered frames, a stepped slider's thumb stays faded when disabled, and the keypad's Enter presses the focused button.
- Dialogs: a question asked over an open one answers the old one No, the Yes button grows to its label, and a text dialog's title may take three lines.

### Game windows and town (0.9.8)

- Stacked popups share one joined panel and refit when a popup shows, and skinned game windows paint opaque.
- Quest dialog: the reward page has Goodbye, the picked reward card has a texture, and a second Accept or Complete while its question is open declines nothing.
- A finished Learn spell objective is muted, the friends of friends dropdown keeps its arrow, and on Retail category card names keep the theme.
- Auction house: Relist, Cancel and the Your history toggle widen to their labels, the Your auctions count sits on the table's heading line, long list names end before the toolbar, and the sell card repaints when Undercut by or Auction length changes.
- Bags: the search boxes keep their magnifier and fit with the gamepad interface on, the Groups name box closes after Create, and the combined bag falls back to the game's grid when its sections won't fit the screen.
- Merchant, mail and trainer: the bulk-buy cost line stays under Stack and Max, mail presets size to their names, and Train all keeps its count and stops short of the money line.
- Craft queue: Clear asks first, the panel grows for a long Short of note, and its buttons and scroll thumb fit.

### Bars, keys and click casting (0.9.8)

- Flyouts open away from their bar, close on a page change, and show their spells' cooldown sweep and dim when they can't be cast.
- Keybind mode shows hidden bars while it is on, and a long cooldown key is cut at the icon's edge.
- Click casting: grid names stop at two lines, a hover key's text stops before its note, a ranked spell's name ends short of Ranks, the Ranks button fits its label, and See all your keys shows only where there is a Your keys tab.
- Talents: Spend planned and Plan are greyed while another config shows, and Move up on the first row leaves the plan's order alone.

### Map, quests, chat and tools (0.9.8)

- A waypoint's edge arrow from the game is tinted in the accent, the quest arrow's distance shrinks to fit, far north and south quest marks stay clear of the minimap's bands, and the minimap drawer draws above the aura icons.
- The expanded quest tracker keeps clear of the target of target frame, one quest is counted in the singular, and List latest turn-ins follows its switch at once.
- Chat: the hidden tab bar stays hidden under the Combat Log's filter strip, Chat filter status has no blank line, and `/vg history` says 1 day.
- AFK screen: the clock follows the game clock, the XP bar hides wherever the XP data bar hides, and the card rises when it would leave the screen.
- Data bars: the reputation bar follows the XP handle's height, and its handle stands above the XP one while unlocked.
- Meter, raid tools, cooldown gaps, instance prep, group board and stat weights: buttons and labels fit their words, raid tools' buttons have tooltips, and the roll tracker puts the [SR] mark before the player's name.

## 0.9.7

<!-- SMOKE steps 33.666 to 33.836 -->

Fixes across HUD layouts, frames and auras, raid frames, keys and click casting, options, setup and profiles, game windows, the auction house, quests, the map and chat.

### Unit frames, HUD and auras (0.9.7)

- The keep: a dragged frame comes off the wall edge by edge, the frames stand inside the wall and move out for bigger buttons, the layout holds only where it fits, and it gives way to the bag and menu bar and steps in when bar 1 is dragged away.
- Standards needs a screen about 1180 wide, a small banner's debuffs wrap in fives, and tall party frames grow up from the foot.
- Under Tabs, party pets and targets and the focus cast bar keep clear of the party column and the raid grid, and cast bars sit over the untabbed frames.
- A HUD layout picked in a fight shows at once; a HUD look picked in a fight waits for the fight to end.
- Portraits stay off on the Versus deck, small Hairline frames keep their health line, the target's health number stays clear of the tag mark, and the status chip clears a small frame near the screen's edge.
- A class accent follows each character on a shared profile, and window borders redraw after a UI scale change.
- Auras: the target's debuff edges come back with the aura module, enchant cells are right after a login or a scale change, and a long buff list in a fight draws in full.
- Nameplates and cast bars: the game's cast bars show while yours is unticked, plate debuff icons follow a target change in a fight, a friend's cast gets no interrupt mark, and a Standards banner shows its power tick spark.
- Retail: the Cooldown Manager row hides the crest, and private aura spots stay right while an enchant runs out and over a taller target of target.

### Raid frames (0.9.7)

- Groups as and Sort by role apply at once, and raid tiles redraw after a change of direction.
- Each missing buff you ticked gets its own mark, and raid indicators keep clear of the name and the status.
- Raid status switched on during a ready check shows each tile's answer, and a raid roster in the middle of the screen keeps its line count.

### Action bars, keys and click casting (0.9.7)

- Pixel-perfect buttons keep their size after a reload, clicks pass through a fading bar, each Calm bar shows its own backing, and a button stays lit until its cast ends.
- The bag bar keeps its slot sizes after you pick up an item, and hover keys work after the Calm HUD turns on.
- Key setup leaves a rank you placed by hand, puts no later spell on a key you already filled, and keeps two unticked keys unticked on Ready.
- Apply stops when the key set changed under it or the gamepad came on, and Put everything back works after Only this character.
- Click casting knows your ranks at login, and its page, cell tooltips and Try it tile follow a talent switch, a new rank and a click the game's own window binds.
- Spell ranks: forgetting trainers forgets every class's.

### Options, setup and profiles (0.9.7)

- Escape closes the options window as its close button does, and on an open dropdown closes only the menu.
- General rows show their reset arrow, a greyed module row under Show: On jumps to its parent, the Modules page note stays above the tabs, and the page keeps its scroll over a profile change.
- The footer's reload notice and errors line keep clear of the version line when room is short, and clearing the settings search shows every row again.
- Profiles: the page follows a profile you make or reset, a hand-picked profile survives a spec swap and back, Copy here writes into the profile the reload loads, and taking a staged switch back closes its reload offer.
- `/vg profile` names the profile the reload loads, an imported UI scale survives the spec's own profile, and leaving unlock without saving keeps the new profile's frames.
- A matched frame follows the other frame's size after a reload, and the settings-loss question comes back after Use on the profile already in use.
- Setup: Tab reaches the accent swatches and style tiles, clicking the choice already made changes nothing, and no needless reload is offered after `/vg graphics apply` or for a profile of its own with Keep everywhere.
- Reset theme in a fight waits for the fight to end, and the accent's usage line names class and reset.
- `/vg graphics apply` names the value the client kept, `/vg enable` says when a module waits for its parent, `/vg report` carries the paused parts and blocked calls, and a shared font turns up after login.

### Game windows (0.9.7)

- Popups keep their panel where the game hides the UI, on the Trading Post (Retail) and in the report's screenshot mode, and Vanguard's own dialog gives way to the game's window.
- The coin window has the panel texture, Required money and a pet trainer's training point price use Vanguard's font, and Guild Info's first heading and the trainer's category headings keep their look.
- Guild News filters stay by the guild window, an unavailable Guild Finder row and a greyed reputation check label read greyed, and Retail lists no pet stable window.
- A window docked again forgets its old spot.

### Auction house, bags and town (0.9.7)

- Sell card: Cheapest shows a price several sellers share, Up now undercuts it, and an empty card shows no late warning.
- An auction sale is counted on the second day, the Upgrades list follows a changed stat weight at once, the Lists and Posting tabs switch asks for a reload, and the Crafting costs switch hides and shows its panel at once.
- Reagents: one the client names late gets its name and icon, banked reagents are not bought again, and on Retail a reagent held at another rank counts as held and warband bank reagents count in the craft queue.
- The craft queue's Next line says to set the count, and on Retail a shield's upgrade line shows beside a ranged weapon.
- Merchant: junk sells after a visit to Buyback, the helpers work when switched on at an open merchant, the sell list and vendor words match in any case, and the Buyback word matches the merchant's tab on Chinese clients.
- The Train all switch works at an open trainer, the combined bag steps aside for the game's plain grid while the gamepad interface is on, and its upgrade arrow follows the weights and its switch.
- Spend planned buys again after the game refuses one.

### Quests, map and chat (0.9.7)

- Folded zones stay folded with the quest log off, zone headers show their fold chevron, and the quest log switched off hands its button back.
- An area quest the game accepts opens no dialog, the game's quest window closes after the hand-back toggle, a gossip level picker closes with the talk (Retail), and quest automation leaves adventure map offers alone (Retail).
- The hand-in page lights a quest line that finishes mid-talk, shows a currency the quest asks for, and hides what the game hides, rewards included.
- Map: the minimap drawer closes with its last button, the round minimap's buttons sit evenly in from the rim, the square minimap fills its square in a hybrid-map place, and a Shift-click waypoint holds over an auto-tracked quest.
- Chat: floating windows keep their spot when dragged and give up their handle when closed, the main window keeps its size, and an Edit Mode chat size is kept only when you save it.
- Find in chat finds lines in a whisper pop-out and shows a tile switched on late, the Filtered tab is translated from the start and closes cleanly with the filter off, and chat history keeps no hidden-message placeholder.

### Combat tools and group (0.9.7)

- Meter: a second click on a line closes its detail, for a pet's line and in a fight too, and the fight recap leaves out Deaths 0.
- Situations: Record for in a fight says it can't start and records nothing, and with Situations off it refuses to record.
- The AFK screen comes up when switched on while away, and the roll tracker shows loot already being rolled for.
- Dungeon card: Last run is right after a long stay and a reload, and a visit ended while the card was off is kept.
- The reputation bar's percent reads like the XP bar's, and the group board's probe speaks your language.

## 0.9.6

<!-- SMOKE steps 2.1n, 2.1o, 7.2s, 7.2t, 7.2u, 9.2h, 9.6a, 10.4e, 10.4f, 14.9.5, 14.9.5a, 33.390a, 33.485, 33.486, 33.487, 33.488, 33.489, 33.490, 33.491, 33.492, 33.493, 33.494, 33.495, 33.496, 33.497, 33.498, 33.499, 33.500, 33.501, 33.502, 33.503, 33.504, 33.505, 33.506, 33.507, 33.508, 33.509, 33.510, 33.511, 33.512, 33.513, 33.514, 33.545, 33.546, 33.547, 33.548, 33.549, 33.550, 33.551, 33.552, 33.553, 33.554, 33.555, 33.556, 33.557, 33.558, 33.560, 33.561, 33.562, 33.563, 33.564, 33.565, 33.566, 33.567, 33.568, 33.568a, 33.569, 33.570, 33.571, 33.572, 33.573, 33.574, 33.575, 33.605, 33.606, 33.607, 33.608, 33.615, 33.616, 33.617, 33.625, 33.626, 33.627, 33.628, 33.629, 33.635, 33.636, 33.637, 33.638, 33.639, 33.640, 33.641, 33.642, 33.643, 33.644, 33.645, 33.646, 33.647, 33.648, 33.649, 33.650, 33.651, 33.652, 33.653, 33.654, 33.655, 33.656, 33.657, 33.658, 33.659, 33.660, 33.661, 33.662, 33.663, 33.664, 33.664a, 33.665, 34.16, 34.17, 34.18, 35.1, 35.2, 35.3, 35.4, 35.5, 35.6, 35.7, 35.8, 35.9, 35.10, 35.11, 35.12 -->

Modules that switch off and on without a reload, a bag fix for profession bags, and fixes across frames, auras, options, setup, quests, chat and the auction house.

### Bags and town (0.9.6)

- A profession bag's empty slots get their own section ("Empty: herb bag"), so the combined bag no longer counts them as room for anything when the game says your bags are full.
- Bag section headers refit after a Text size change.
- Train all runs once on a double-click, its summary matches what the trainer actually taught, and Keep stocked reads the list again before each purchase.
- Mail: Take all leaves game master mail, as the game's Open All does, and the Sales filter lists your sales, not auctions you won.
- The one-step junk sale waits for the end of a fight.

### Auction house (0.9.6)

- The Cancel question names the item ("Cancel Strange Dust? It costs 1s 0c.").
- Post waits for the sell card's price check, a per-stack price is for the stack that goes up next, and the sell card's cheapest and price are of the sale's own variant.
- A paid cancel marks the row that is listed when you click Yes, and Recent never rings a price alert.
- Recipes with more than 8 reagents (Retail) draw a row for each one.

### Modules and options (0.9.6)

- Many modules switch off and on at once under `/vg` → Modules, with no reload: chat history, filter, extras, windows and Quiet; data bars, the broker strip and HUD text; Situations, Cooldown keys and Cooldown glow, and more. A switch made in a fight applies when it ends.
- Options search: "changed" no longer dims the pages that hold changes, "reset" no longer lists every page's Reset this page, and Safer colours is found by its translated words.
- Twenty settings that need a reload now carry the grey reload tag, and Keybind mode pressed in a fight no longer closes the options window.
- A frame's position popover left open in unlock mode after its module is switched off no longer raises errors, and the unlock grid redraws after a UI scale or window size change.

### Setup and profiles (0.9.6)

- Undo setup puts the game's UI scale back and says what it really undid, and All set counts the layouts, presets and frames you moved.
- A profile whose settings are damaged no longer raises an error when chosen, and a spec change after Not now on lost settings keeps the newer backup.
- An import's backup no longer overwrites a profile another character still uses for a spec.

### Unit frames, auras and HUD (0.9.6)

- Level colours repaint at a level-up, and a unit that goes offline or dies loses its power text at once.
- Under Standards the focus target stands as a small banner beside the focus, and under Tabs the party and boss stacks spread by the tab's height.
- Heal and shield bars are cut to the health fill's shape.
- Picking a HUD layout moves its frames and keeps each one's scale, opacity and size.
- Raid aura icons follow a new tile size, and your buffs', your target's and the raid tiles' icons follow a scale change.
- Nameplates: an aura row the game holds back in a fight no longer raises an error, and a plate whose unit keeps failing is paused alone.
- A raid tile that fails no longer stops the others from painting.
- Game frames Vanguard hides take no clicks when the game puts them back in a fight.

### Action bars, keys and click casting (0.9.6)

- A hunter's Auto Shot shows the ammo count on WoW Forever, and an edited macro repaints its cooldown and tint at once.
- Saved bar sizes, spacing and button counts outside the sliders' limits are dropped at login.
- Key setup: a lower rank on a key's own button gives way to the top rank, and an unticked change stays unticked after a fight.
- Click casting: a spell rank you no longer have is marked, Import skips a key the frames can't bind, and the hover-key list scrolls.

### Quests, map and chat (0.9.6)

- With the quest dialog handed back, the game's own quest and gossip windows keep their own look, and abandoning several marked quests waits for the end of a fight.
- A Shift-click waypoint no longer loses to the quest the game tracks by itself, and Toggle Minimap in a fight no longer gets Vanguard blocked.
- Chat: a window dragged back into the dock stays docked, New chat tab no longer taints channel handling, and Close this tab gives the window's lists back as the game does.
- Chat watch finds words next to guillemets, a no-break space or a dash, and a new tab no longer takes a closed Filtered tab's number and its spam.
- A meter report to a channel is split under 255 bytes, and on WoW Forever declining strangers' group invites works again.
- The social window's side panels no longer overlap a window docked beside it.

## 0.9.5

<!-- SMOKE steps 1.3a, 2.1i, 2.1j, 2.1k, 2.1l, 2.1m, 6.2c, 7.1b, 7.2l, 7.2m, 7.2n, 7.2o, 7.2p, 7.2q, 7.2r, 7.5b, 7.5c, 7.5d, 8.3c, 8.4e, 8.4f, 8.6d, 8.6e, 8.6f, 8.6g, 10.3c, 10.3d, 10.4d, 10.9b, 12.1a, 18.2a, 20.3, 30.3, 33.217a, 33.471, 33.472, 33.473, 33.474, 33.475, 33.476, 33.477, 33.478, 33.479, 33.480, 33.481, 33.482, 33.483, 33.484 -->

The Shield look and its siblings, deeper unit frames, nameplate, aura and action bar settings that apply at once, a keystone and two layouts, and fixes across profiles, chat, quests and the auction house.

### HUD looks and layouts (0.9.5)

- Your frames point away from you as shields, bars filling toward you. HUD look: Plain keeps flat frames.
- Three more looks: Hairline (bare frames, a name row over thin bars), Rimmed (rounded and rimmed) and Tabs (names on tabs).
- Two layouts under General, Where the frames stand: The keep (a wall at the foot of the screen, on screens about 1100 units wide or wider) and Standards (tall banners either side of your character). Setup's layout step offers both. Picking a layout puts the frames it places at its spots.
- The keystone: the crest on a rail between your frame and your target's, swords in a fight.
- A ring round the keystone can sweep with the global cooldown. *(off)*
- A thin line runs inside your frame's rim and your target's, brighter in a fight.
- Under Shield the cast bars and action bar backing get cut corners, and action bars that touch share one backing.
- Setup's Comfort step offers Shield HUD look, recommended.

### Unit frames (0.9.5)

- Width and height sliders for the player, target, target of target, focus, pet and party frames, applied without a reload.
- Health as gains Both and Missing, and Show power as adds a small power line. Where the game hides a number, Both shows the percent alone and Missing the amount without its minus sign.
- Incoming heal and shield bars on your frame, your target's and the party's, and a row of status marks (leader, tank or healer, resting, PvP).
- Portraits for you, your target and your focus under Hairline, Rimmed and Tabs, as a 2D portrait or a class icon.
- A focus target frame stands beside your focus while it has a target.
- The pet's health text keeps clear of its mood glyph, and a warlock's soul shards show at the level-up to 10 without a reload.

### Nameplates and target auras (0.9.5)

- Plate width, height, aura counts and icon size are sliders, applied without a reload.
- Name text size and Health text size set the plate's texts, with no reload.
- Target plate size draws your target's plate larger, around its centre.
- A unit you can't attack can show just its name on its plate. *(off)*
- Target and focus auras get sliders for icon size and counts, all applied without a reload.
- Target's buffs shows All, Important or Yours.
- Aura icons on nameplates get a one-pixel edge, not dark blocks, on plates the game hands over shrunk.
- On WoW Forever an aura icon the game has closed to addons is left alone, so no "aura icon pixels" line in chat.
- `/vg errors` keeps a quiet entry if the game still refuses an aura icon.

### Action bars and motion (0.9.5)

- Macro names, Key text and Button spacing apply without a reload; spacing waits for the end of a fight.
- Auto-attack and Auto Shot buttons flash while the attack runs.
- Your keys shows the function row and a number pad, and a layout choice (Automatic, QWERTZ, AZERTY).
- State cues, one switch under General, Motion and sound: a brass pulse round your frame at the pull, a breathing ring on a proc button, a flash when a cooldown ends (none at the end of the global cooldown), and a vermilion ring at low health. The pulse and the ring are one-pixel outlines that follow your frame's shape. The cues follow Reduce motion.

### Tooltips (0.9.5)

- A player's tooltip adds their guild and rank, their realm if another, and their role.
- Your own tooltip shows your equipped item level.
- One switch adds Item ID and Spell ID to tooltips. *(off)*
- A profile that had Item IDs on keeps it on.
- Units in the world, units on frames and other tooltips each get a position.
- A tooltip position you had saved applies to all three kinds until you change one.

### Look (0.9.5)

- Window and page titles are a size larger, a step above card headings.
- The options header shows the painted crest and the Vanguard wordmark; your faction's crest moves to the footer.
- A class-colour swatch beside the accent presets sets the accent to your class colour.
- Each character on a shared profile gets its own class colour at login.
- The game's own text, in windows Vanguard does not skin, takes the theme font's face.
- The Modules page says so when its Show choice leaves nothing to list, with a Show all modules button.
- A page's card fades in when you change pages.
- Most texts that were still English now have translations in the ten other languages, as machine drafts.

### Quests (0.9.5)

- Use the game's quest windows for now hands the quest and gossip windows back to the game at once (for the session, not saved), and Hold a key to open the game's windows hands one talk to it.
- Zones folded in the game's quest log stay folded unless Vanguard needs them.
- Pick the reward that sells for most leaves the choice to you when a reward is a gear upgrade.
- The quest arrow and minimap spots hold their place in a fight, and are right again within a second of its end.
- The game's quest tracker text stays hidden when the game brings its tracker back in a fight.
- Abandon acts on the quest its row shows.

### Chat, group board and town (0.9.5)

- The chat filter's word lists and the group board's phrases come per language. A language with no filter lists shows no Gold selling, Boosting or Recruiting switch, with a note; your own words and the repeat rule work in every language.
- The Filtered chat tab is found by its window number, so renaming it no longer makes a second one.
- An empty saved keyword no longer makes the chat filter catch every line, and a damaged entry in a saved list no longer stops Chat watch or the waypoint list.
- The group board scrolls, so every post is reachable.
- The craft queue gets a panel beside the profession window, with a row per queued recipe.
- The talent plan can be put in an order (Order... on the planner's bar), and Spend planned buys in it. It counts only purchases the game confirmed.
- Return all never tries a mail the game deletes instead of returning, Keep stocked never asks for more than one purchase allows, and Train all does nothing at a pet trainer.
- Selling junk skips locked items and items in an equipment set, and a remembered bank is no longer replaced by an empty answer.
- At the auction house, Confirm posts only the item the sale was set up for, a buyout of 0 is no buyout, and a second click on Cancel doesn't repeat it.

### Setup, profiles and group play (0.9.5)

- `/vg profile <name>` matches the name in any case and asks before making a new profile; `/vg profile copy` and `delete` ask first, as the Profiles page does.
- Undo setup restores the profile it backed up, and a backup never overwrites a profile it did not make.
- On a first run, setup no longer ticks Filter chat or Key setup at your next login for you.
- Key setup opens by itself at your next login only if you ticked it.
- A stranger you whispered in the last ten minutes may invite you.
- Gear upgrades give no upgrade line or arrow to an off-hand item while you wear a two-hander alone, and an arrow for an item the game has not told Vanguard about yet appears when its data arrives.
- Merchant helpers off no longer drops the HUD text font, now its own module.

### Moved and retired (0.9.5)

- Pet stable and the Legacy helper are gone, with `/vg pets` and `/vg legacy`; the Legacy probe is `/vg probe legacy`. The two boss timer spots are movers under `/vg unlock` and `/vg dock` is gone. The officer roster is on the Raid frames page (Show or hide the roster) and works with the officer loot tools off. A profile's settings for the retired modules are dropped at load.

### Speed and safety (0.9.5)

- Raid tiles listen for heals, shields, threat and aura changes of their own member only, and their width and height are sliders that resize the tiles without a reload.
- The minimap's coordinates switch applies at once.
- Combo points ignore other powers' ticks, and the cooldown gaps row redraws once a frame.
- In a fight the game menu's Vanguard button and the quest log button leave the game's window to close after the fight.
- Your buff row is no longer moved in a fight when a weapon enchant comes or goes; it settles when the fight ends.
- The character pane's item levels read the item's detailed level, as its tooltip does.
- A character's saved-settings stamp no longer moves without its account note, which could bring a needless restore offer.
- Game windows, the fight recap, the damage meter and the minimap read values the game hides from addons more carefully, and one frame, nameplate, chat window or options row that fails no longer leaves the rest unpainted or the options window quiet.
- A dropdown opened in a fight puts no click catcher over the screen, and Exit without saving always locks the frames.
- A chat report under the game's chat restriction says why it could not be sent.
- `/vg status` ends with a count of game windows dressed, left as the game's, replaced, off or not made yet.
- `/vg status windows` names each window under its state.

## 0.9.4

<!-- SMOKE steps 33.390 to 33.470 -->

A guided setup, one Quiet the game area, a quicker login, and fixes across saved settings, chat, mail, the auction house and group play.

### Setup and options (0.9.4)

- Setup walks you through Vanguard's recommended settings. After Layout, Screen and Look come four guided steps, **Comfort**, **Game settings**, **Helpers** and **Combat**, with the rows Vanguard recommends for your role marked; then Move things and **All set**, which lists what the run changed and has **Undo setup** to put your settings and the game's back. A first run starts Vanguard's own rows on the recommended value. A run again (`/vg setup`, or Run setup on the General page) starts every row on what you have now, with **Use recommended** on each step, so Next through to Done changes nothing.
- Every setup step sits under a painting: the dusk banner, then your faction's scene, then the camp at night.
- Setup's Done offers no reload when you kept everything, and its screen and layout steps follow the screen and group role you have now each time setup opens.
- Long setting names are short. The old sentence is the row's tip, and options search still finds a row by it.
- A card you fold open or closed stays that way for that character, also after a reload.
- Buttons for what used to be typed: List this session's fights and Recap the last fight in chat (Combat tools), List my sell list in chat and Forget every merchant, which asks first (Town and gear), List the craft queue in chat, Put the newest ranks on my bars, What trainers teach next and List the perk plan in chat. The Chat and Situations pages get Move frames.
- A setting that is the game's own says so in its name (the camera zoom, enemy nameplates, timestamps, class colours), and Include yourself is labelled as applying in a party.

### Quiet the game (0.9.4)

- Declining duels, guild invites, group invites from strangers and Battle.net friend requests, and releasing at once in battlegrounds, move from Auto-accept to **Quiet the game** (Game windows). Hiding the errors the action bar already shows moves there from Merchant helpers. Auto-accept now only accepts.
- The choices you had carry over at login, and an older profile string carries them over as it is imported.

### Speed (0.9.4)

- Logging in is quicker: the aura icons for raid tiles and the nameplate frames are made when they are first needed, a few a frame, instead of all at login. A fight pauses the rest, and a player who lands on a tile in a fight gets its icons when the fight ends.
- Raid frames, nameplates, the group threat panel, the cooldown glow and the meter do less work in a fight.
- Saved auction prices stop growing: past 12000 items across realms and factions, the realm and faction with the oldest prices is forgotten first, never the one you are on.
- `/vg perf` also shows the time in boss fights and how many frames ran long. `/vg perf slow` times handlers through login, then only once you ask.

### Safety (0.9.4)

- The notice that your saved settings didn't load no longer comes back at every login when nothing was lost (a realm name spelled two ways made a character look older than it was). When a real one shows and what loaded is right, **Keep these settings** answers it, and chat mentions it only at the first login that finds it.
- On WoW Forever, nameplates no longer raise an "aura icon pixels" error out in the world.
- A part of Vanguard that fails ten times in a session is paused instead of repeating the error. `/vg errors` lists paused parts first and the Feedback page gets **Resume paused parts**; `/vg errors resume` and a reload run them again.
- `/vg errors` also lists the actions the game blocked Vanguard from taking.
- A game window a patch has reshaped keeps the game's own look instead of raising errors; `/vg errors` and `/vg report` name it once under Left off, and every other window is still skinned.
- The questions asked before gold, items, mail or an auction leave you (selling, a costly Stack buy, Return all, cancelling an auction) behave alike: none is asked in a fight, Enter alone never answers one, a Yes given after a fight began moves nothing, and what the question named is read again before anything moves. A buy also checks that the merchant still sells the item at the same price.
- Dragging an action off a bar button or dropping one onto it does nothing in a fight, and neither does placing a newly learned spell; both work again once the fight ends.
- When the game's enemy nameplates are off, Vanguard asks once per character whether to turn them on, and changes them only on a yes.
- Raid tiles and the menu strip finish their set-up after a fight when a fight got in the way, and aura icons are read afresh at a boss pull, a Mythic+ start and a PvP match start.

### Profiles and saved settings (0.9.4)

- After restoring lost settings and choosing Later on the reload, logout backs up the profile the next login loads, and the backup is taken after the modules' own logout work.
- After lost settings, only a newer copy of your key setup replaces the account's record, so one character's older copy no longer overwrites another's, also across a reload.
- A saved bar size, button count or row count that isn't a number of 1 or more is dropped at load instead of breaking every login.
- A profile brought over from Retail no longer makes WoW Forever's gear upgrades weigh item level.
- The Profiles page marks the profile the reload really loads when a talent group's own profile wins over your pick, follows Stop spec switching, and `/vg spec` for the current talents offers the reload.
- `/vg graphics undo` keeps its record with this computer, so a profile import or switch no longer loses it, and still finds a record an older Vanguard kept in a profile. Graphics apply sets outline mode only where your graphics card supports it on WoW Forever.
- Importing a talent plan asks before it replaces a plan that has points.
- A leftover Keep stocked list from 0.7.1 stays out of exports, imports and copies.

### Chat, quests and mail (0.9.4)

- Close this tab on a tab that shows a channel points you to the tab's own menu (Close Chat Window), which gives the channel back to the main window, also when the channel was added while the close waited for a fight to end.
- Restored chat: a restored Discord guild line can't be reported with Report Chat, a line printed while the game was still loading stays out of the restored block, and Find in chat lists a restored line once.
- The quest dialog's PvP and cost question goes away when the quest closes.
- A quest held on the arrow with Shift-click stays held through a reload, and chat prints no "Arrow:" line while the arrow is switched off.
- Mail's Take all stops with "your bags are full" at the first item that has no free bag slot, counting only general bags, so a quiver or a soul bag with room no longer keeps it trying every mail.

### Auction house, merchants and gear (0.9.4)

- Clicking a price alert toast shows the Buy page from any tab.
- The merchant's Stack and Max line names the limit that stops a buy (gold, stock or bag room), and a press says it in chat.
- The craft queue and the profession cooldowns work with the Auction helper off.
- A ledger sale stamped while the computer's clock ran ahead stops counting as this session's, and a bid win's mail joins only a sale it was read after.
- A shopping entry whose Deals or Upgrades switch is off on this profile gives way to your shopping lists.
- Gear upgrades compare a one-hand weapon with the weaker hand while you wear a weapon in each, and a WoW Forever shaman in the tank role weighs tank stats.
- Trainer memory is kept per faction, so a Horde alt's visit no longer fills an Alliance character's level-up lines.
- Two bag groups whose names differ only in capitals show as one section.

### Frames, bars and windows (0.9.4)

- A big raid's rows and the preview stay on the screen when the raid frames sit near the top.
- The Versus deck grows to wrap the rows your class adds to the player frame (combo points, totems, a druid's mana bar, the status chip), and the status chip sits clear of the totem and combo-point rows.
- The interrupt mark follows the interrupt you can use in your stance.
- Click casting's "Also on player, target and focus" leaves the boss frames out, so a click there still targets the boss.
- A WoW Forever paladin's buff watch counts Blessing of Sanctuary.
- The meter's Deaths report says when each death happened, not an amount, and the Fights page says that a reload also forgets the fights.
- The info strip's Clock switch applies at the next reload, since the game puts its own minimap clock away only at login.
- WoW Forever's battleground scoreboard gets the themed close button and map name, an Enchanting recipe's item slot is themed, and the character pane's durability label rounds as the info strip does.

## 0.9.3

<!-- SMOKE steps 33.344 to 33.389 -->

Fixes across the bars, the game's windows, quests, chat and profiles. Nothing new to set up.

### Theme and nameplates (0.9.3)

- Changing the accent colour, the font or the UI scale after a dungeon no longer errors on plate icons the game has closed, and the change goes through to the end.
- Pixel-perfect's multiple follows the screen, so a pick made on a 4K screen no longer makes the UI twice as big at 1080p; a fixed multiple saved by setup in 0.9.0 to 0.9.2 goes back to following the screen.
- Debuff type badges show one letter again on WoW Forever (a typed debuff could show all four).

### Bars, keys and click casting (0.9.3)

- A flyout dragged onto a bar in a fight no longer raises an error, and a character with no forms or stances no longer gets empty stance boxes.
- A WoW Forever flyout on a Vanguard bar shows each spell once, at its highest known rank.
- New spells wait to be placed while key setup isn't offered (a bar addon or a gamepad is on), and six talent-only spells no longer show as trainer spells.
- Your keys and key setup read slot icons and macro names the current way, so they no longer error when the game's older fallbacks are off.
- Click casting's remap note names the click that actually runs (Shift + Left, not plain Left), or says the click targets when no binding of yours runs on it.
- Click-casting macros follow one 255-character limit in the Macro dialog, Import and Undo, so a starter layout's Undo no longer loses your old bindings.

### Windows, bags and town (0.9.3)

- A post from Vanguard's auction panel closes the game's own confirm box, so its Accept can't confirm an older post from the game's Sell tab. Auction prices use the client's coin letters, typed prices read them, a sold commodity goes into the ledger at its full price, and an auction whose item info comes late is still marked undercut. An item won on a bid under its buyout counts as one sale, at the bid.
- The sell list and the craft queue are each character's own and stay through a profile switch (moved off the profile once).
- Bag and bank search boxes have room for a group's search, the key ring button lights or dims with a search, a slot's quality border goes when the item leaves, and the combined-bag choice is kept for the whole computer.
- Faster auto-loot leaves master loot to the game's loot window, and `/vg graphics apply` also sets PBR water and lighting where the game's slider does.
- A Send-to-alt mail preset can no longer swap the alt for another player from an open name suggestion.
- Auction, group board and click-casting spell picker rows keep the hover wash; group board rows show each dungeon in its difficulty colour, with dungeon names translated.
- A dialog opened over the reload offer sits on top and takes its own clicks, also after a fight. The Map page's Go to buttons follow new waypoints.
- Toasts no longer stack on a moved talking head, and stay above one still in the game's own spot.

### Quests and chat (0.9.3)

- Gossip options are picked the way the game's own window picks them, a long objective in the quest log shows in full on hover, and quest item buttons in the tracker work in a fight.
- On Retail, the quest tracker counts every quality rank and the reagent and warband banks for a tracked recipe, shows a recraft as one, gives a scenario stage's spells rows and cast buttons, and follows the game's super-tracked quest at once.
- Show Party, Raid and Whispers switch every chat group they stand for (leader lines, raid warnings, Battle.net whispers), and a whisper shown only in a pop-out window no longer costs the next chat line.
- Close this tab gives the tab's chat types and channels back to the main window, as the game's own tab menu does, so Trade can't stop showing anywhere.
- Restored chat lines can't be reported with Report Chat, and turning Keep whispers off says the saved whispers stay until they age out or are cleared.

### Talents, profiles and layout (0.9.3)

- Spend planned refuses while the talents window has picks you haven't applied, and a refused apply rolls back what it bought, so a retry can work.
- A profile another character already restored from a newer backup is offered to you (**Use the restored profile**) instead of being overwritten by an older backup.
- A partial import goes into the profile used after the reload, an imported UI scale saved as text works, and the Profiles page follows a switch made from outside it.
- On Retail, a spec change no longer saves the new spec's Edit Mode layout into the old spec's profile, and private aura spots no longer sit under a full buff row.
- Unlock and Edit Mode work together: a lock ends Edit Mode's hold, `/vg unlock` inside Edit Mode keeps the moves made before it, and the unlock bar and Edit Mode's note fit again when Text size changes.
- Options search finds its row again after a Text size or Font change, and the options window's page names fit the menu in every language.

## 0.9.2

<!-- SMOKE step 33.342 -->

A hotfix for 0.9.1.

### Nameplates (0.9.2)

- Nameplates no longer fill the error list with an "aura icon pixels" error, about four times a second, in a dungeon or anywhere the game keeps some plates for itself (friendly plates in an instance). Vanguard leaves the aura icons on those plates alone, and an icon it can't place is reported once.

## 0.9.1

<!-- SMOKE steps 33.317 to 33.335 -->

### Gear upgrades (0.9.1)

- Gear upgrades weigh stats per class. On WoW Forever a druid picks Feral or Balance and a shaman Elemental or Enhancement under Damage style (Town and gear, Gear upgrades), and crit, hit and haste are weighed per point of rating, as Forever's items carry them.
- Changed weights stay with their class, so a mage and a warlock sharing a profile no longer change each other's.
- Caps on hit, expertise and defense: past its cap a stat counts for nothing, with a default cap for each kind of character.
- Import stat weights takes a Vanguard or guide site weights string, skips what Vanguard doesn't weigh, and says when a string is for another class.

### Keys and click casting (0.9.1)

- Stance and pet buttons stay on their spots in a fight, and keybind mode binds them too.
- Click casting works on the main tank and party pet tiles, and Import asks before it replaces the bindings you have; imported spell and macro text can't paint colours or links.

### Raid frames and nameplates (0.9.1)

- A thin bright line marks a shield that runs past a full health bar.
- Your focus's nameplate gets a quieter border and diamond, and plate auras include the ones the game flags for nameplates only.
- Raid tiles: a player who died and then went offline reads Offline, ready check answers follow the player, players the client can't see get no missing-buff mark, a dead or offline tile drops the dispel wash, and a main tank who is also main assist always gets the shield.
- Nameplates no longer draw dark squares around debuff icons on a plate the game hands over shrunk.

### Look (0.9.1)

- Colours and the theme agree across every module: cast bar times are white like the other numbers over bars, combo point pips use the bar texture, Dead, Ghost and Offline are coloured as on the raid tiles, Safer colours also cover the reputation bar and the minimap's zone name, hand-set text colours survive a look, accent or text size change, and the keystone window gets the corner brackets the other windows have.

### Fixes (0.9.1)

- Retail's right-click menus wear the theme, Quiet stops hiding red errors and zone names once it is switched off, mail tools say when the Send Mail tab is full, auction alerts check again when the item's name arrives, and a profile string for one module imports correctly.
- The new text is translated in all ten languages (machine-drafted; report a wrong line with /vg feedback).

## 0.9.0

### Retail (0.9.0)

- Vanguard now supports Retail 12.1.5 as well as WoW Forever, from the same download. The parts made for WoW Forever's own rules (key setup, the talent planner, spell ranks, the swing timer, power bar sparks, readouts, the pet stable, the group board and the Legacy window) stay off on Retail, and their pages, switches and commands don't show there.
- Class bars on Retail: holy power, soul shards (by tenths for Destruction), Windwalker chi, Arcane charges, Evoker essence and death knight runes above the player frame; a Brewmaster's stagger, a Devourer demon hunter's soul fragments and an Augmentation Evoker's Ebon Might as thin bars under it; and mana under the frame for Shadow priests, Elemental shamans and Balance druids.
- Combo points light a charged point in its own colour, and the cast bar shows an Evoker's empowered casts with a mark at each stage.
- The quest tracker on Retail groups campaign quests by chapter and adds blocks for scenarios and delves (with the delve tier, affixes and the reward chest), world quests, bonus objectives, the Traveler's Log, Endeavors, tracked collections and achievements, in the game's own order.
- A Mythic+ block in the tracker while a key runs: the timer against the dungeon's limit, deaths and the time they cost, the affixes, bosses and enemy forces. The dungeon card at the door shows your keystone, the affixes and the Mythic+ timer.
- Situations gains Mythic+ and Delve on Retail, so a layout can change inside a key or a delve.
- Retail's game windows in the Vanguard look, each falling back to the game's own if a part is drawn another way: the group finder, PvP and Adventure Guide, the Mythic+ tab and keystone window, the character pane, the Who list, the warband bank, the Great Vault, the expansion page, transmog, the Trading Post, the housing windows, the delve companion and difficulty picker, and the profession specialisation and crafting order pages.
- An optional Great Vault line on the info strip (off until you turn it on under Game windows) shows slots unlocked this week and when a reward waits.
- Private aura icons on the raid tiles and beside the target frame, and Retail's spells for click casting, raid buffs, the prep card and upgrade weights (mastery, versatility and item level).

### Look (0.9.0)

- The painted shield is Vanguard's icon, and setup's first step and What's new open under a painted welcome banner with Vanguard's crest and name.
- Two painted panel textures, Bedded slate and Vellum, join the Panel texture choice (General, Look); the three older ones are fainter.
- Window ornaments are larger and show in full on every Vanguard window and every game window it skins, and the round minimap gets an ornate ring with them; High contrast shows none.
- The AFK screen shows a painted scene for your faction behind the AFK card; the AFK scene switch (General, Look) turns it off.
- Muted text in Vellum and ink and in Classic look is a few shades brighter, so it reads over a bright world.

### Layout (0.9.0)

- An in-combat mark: crossed swords and a red edge on your frame, and a red edge on your target's while it fights (on by default; the switch is on the Unit frames page).
- The XP bar's numbers sit in the middle of the bar, and game window buttons' labels use the theme's text colours.
- On tall screens the bars and HUD rise as one block to sit under your character, and the Cooldown Manager's main row gets a line of its own.
- A Cooldown Manager row wider than its spot shrinks to fit it.
- A Loot / Trade chat tab sits level in the tab bar and shows its whole name.
- The Raid frames page's cards open on their main settings, with a More settings line under them that shows the rest; a search hit or a What's new link opens it.

### Fixes (0.9.0)

- Keys and click casting: key setup places a ranked spell's top rank, and a change you untick stays yours.
- Action bars: a flyout (such as a mage's portals) opens Vanguard's own list, which closes with its bar.
- Frames and raid: game frames Vanguard hides stay hidden, ready check and resurrection marks clear at the right time, and the raid preview follows Scale and Reset.
- Quests and map: finished auto-complete quests complete from the tracker (Click to complete), the arrow points at the quest you track on the game's map, and the quest dialog keeps its scroll and passes modifier keys to the game.
- Town and gear: junk sales, mail presets, the auction Sell card and bank deposits include the reagent bag; selling more than 12 stacks warns that buyback keeps only the last 12; prices written as "1,500g" are understood; refundable stacks stay in your bags.
- Retail: class weights follow your spec's main stat, raid buff rows only show when someone in the group gives that buff, ranged weapons compare properly, Forever-only prep rows and strip blocks stay off, and more of the character pane, group finder, PvP, housing and profession windows wear the theme.
- Options, profiles and setup: Reset this page covers every row, a profile you pick by hand stays picked at login, Start over keeps your backup, and a profile from the other client brings this client's defaults.
- Chat: closing a tab drops its saved history, and a new tab says when every tab is in use.
- Town and gear: the merchant's Stack button asks first for a pack the game would ask about (150g or more and not refundable), and Stack and Max only report what they really bought; Cancel on Your auctions asks first when cancelling costs gold or the cost can't be read; Relist keeps an expired auction if the sell card refuses it; a mail preset counts the items already in the mail towards its 12; sending a bag group to a full bank says how many stacks stayed; the sales ledger survives a login with the computer clock set far ahead.
- Bags and bank: bank side tabs and bag bar buttons light up when they hold a search match, and locked backpack slots sort last under Empty. On Retail the game's slot art is faded, and the ilvl and q search words read the item's own level and quality.
- Quests and map: the quest dialog sorts reward spells into Teaches, Unlocks and Grants and leaves out spells you know; the arrow stays bright and says "No distance" when the game gives only a direction; quest-start pins leave out quests already in your log; a timed scenario step shows its countdown; abandoning checks each quest is still in the log and can be abandoned; a reward's upgrade arrow waits for the item's stats; the tracker re-sorts for the area you walk into.
- HUD and frames: Vanguard's nameplates show the soft-target icon, and a friendly NPC the game marks with a widget keeps the game's plate; with the Calm HUD on, action bars come back in a vehicle and hovering any buff row brings it back; empty totem slots no longer catch clicks; a warlock's soul shards show from level 10; keybind mode keeps every button shown after you drag a spell; the game's event link button shows at the minimap's top-left corner while there is an event; minimap buttons an addon hid stay out of the drawer; the meter's Deaths view shows when each death happened.
- Chat and feedback: a web address at the start of a message, or with a subdomain, becomes a link; chat watch matches whole words in every alphabet; /vg feedback feature opens on the right kind.
- Retail: the Delve layout ends when you leave the delve, the battleground banner uses the theme font, the tracker's XP footer counts only quests you've taken, and the premade group pages, delve companion window, decor categories and Equipment Manager list wear the theme in full.
- Nameplates no longer draw a dark box when the game hands a plate over at a tiny scale.
- The Calm HUD's hover no longer reports an error on your buff buttons.
- The new text is translated in all ten languages (machine-drafted; report a wrong line with /vg feedback).

## 0.8.0

### Keys (0.8.0)

- A Your keys tab on the Action bars page draws your keyboard and mouse and shows what every key does, with the Shift, Ctrl and Alt keys on their own tabs.
- On WoW Forever, Set up keys (on the Your keys tab) suggests keys for your class and role, shows every change on the keyboard and lists it with a tick box before anything moves, and can put your old keys back.
- Place new spells as I learn them puts each spell you learn, and each spell that replaces an old one, on its key for you.

### Click casting (0.8.0)

- On WoW Forever, the Click casting page has starter layouts for every class, with two healer layouts for priests, druids, paladins and shamans, and an Undo.
- Click casting keeps a list for each talent group on WoW Forever.
- A binding the game's own click settings won't run is marked on the grid, and an older list with the unit menu on Middle click gets a notice with Swap them.

### Calm HUD (0.8.0)

- Calm HUD quiets the whole HUD out of combat, not only the unit frames: on the General page's Calm HUD card each part dims, hides until the mouse is over it, or is left as it is.

### Fixes (0.8.0)

- Fixed on the game's own windows and HUD pieces: text left in the game's parchment colours, art the game shows again on hover, raw bar colours, the spellbook and achievements windows, and the Calm HUD on frames the game keeps from add-ons.

## 0.7.5

### Language (0.7.5)

- Vanguard's own text shows in your client's language: German, French, Spanish, Italian, Brazilian Portuguese, Russian, Korean and Chinese. The translations are machine-drafted, so report a wrong line with /vg feedback. Commands and these notes stay English.

### Options and look (0.7.5)

- Options pages show their cards as tabs, so the long pages fit one screen; Reset this page sits beside the page title.
- Every module switch says Reload to apply, and searching for reload finds them.
- A Panel texture choice (General, Look) draws a texture over every floating window; Flat is the default.
- The Feedback page has a Community card with Vanguard's Discord and X links to copy.
- Clearing loot reserves, a talent plan or saved chat asks first.

### Fit and layout (0.7.5)

- Text fits its buttons, menus and windows at any text size and in longer translations.
- On narrow or short screens, default frame spots move just enough to stay on screen and clear of each other; wider screens are unchanged.

### Fixes (0.7.5)

- Stability fixes across combat, frames, chat, quests, bags, the auction house, mail, profiles and options.

## 0.7.4

### Credits (0.7.4)

- The Map page's OpenMap card credits OpenMap's author, jiforever (jigrobbulus on CurseForge), and the README's credits list OpenMap.

### Action buttons (0.7.4)

- Long key names are short on the buttons (Caps Lock Cap, Page Up PU, Insert Ins, Delete Del) and stay on one line.
- A button holding an item you wear gets a thin green ring, and the keybind banner repeats your last bind and has a Done button.

## 0.7.3

### Options and windows

- The Options window is taller, its changed dot names the default, the Modules page explains modules with their own switch, and search finds more.
- The Other addons card lists Forever add-ons and keeps answers you can change later; the addons button explains itself.
- The unlock bar explains itself and leads back to the options, and Situations gets a Your situations card.
- Reset puts moved windows back, and five more game windows can be dragged.
- The errors window has Report a bug and Clear buttons, and the AFK screen steps aside when something needs you.
- A destroy popup shows its confirm button in the danger colour.

### Unit frames, bars and plates

- Unit frames show tooltips on hover, grey for tapped mobs, a Ghost label, raid marks and quieter threat.
- The pet has a cast bar, and nameplates can show health numbers.
- The swing timer dims when you are out of reach and turns on by itself for every class that swings.
- Buff settings live on the Unit frames page, and the Cooldowns page lists gaps.

### Group and raid

- Raid tiles in a fight show missing health, summons, tooltips and indicator names.
- Your role is guarded in a group, with an Automatic whisper role and a Needs my role line.
- The damage meter's header controls and breakdown take the Vanguard look, and the game's meter lines stay flat when reused.

### Questing (0.7.3)

- Tracker objectives are rows, muted when done, with an accent line on the followed quest; the tracker tooltip shows a Failed line.
- The arrow says Here and Turn in and has a Pin button; quest-start pins and /way titles read better, and history follows the game's own flag.
- Quest windows show reward captions and the best-reward crown, a needs line, an empty-log message and an honest Accepted.
- On the minimap, objectives are an accent dot under the quest mark, and the followed quest's mark is larger.

### Minimap and info strips

- The minimap drawer takes late buttons, sorts them, closes on Escape and opens on the side with room.
- Info strips fit their text, follow Text size, explain their numbers on hover, open their window on click and keep rates through a reload.
- The clock follows the game's clock, the strip counts calendar invites, and the reputation bar names its standing and takes the XP bar's spot at the cap.

### Chat (0.7.3)

- Channel tags are numbered, Copy works on the shown tab, and bare and guild links are clickable.
- The chat filter card says what it caught, and watch words match in any order and are marked.
- A summon that comes in a fight is taken when it ends, declines give one line per sender, and Hide the red error line keeps the four errors you must act on.

### Bags and town (0.7.3)

- Bank search finds more words, bags show the Junk value, and an item can leave its group.
- Mail scrolls with days left on every letter, the auction scan counts down, and deals survive a trip to the mailbox.
- The Keep stocked window, the Train all count and the travel bar spot are clearer.

### Fixes (0.7.3)

- About 170 bug fixes from two sweeps across combat, group, quests, map, chat, bags, merchant, mail, auction and setup.

## 0.7.2

### Window look (0.7.2)

- Window buttons (close, minimize, maximize, back) show only their mark at rest; under the mouse a grey rounded tile appears and the close cross turns vermilion.
- The world map's breadcrumbs and their arrows are one control, the inbox Prev and Next captions sit clear of their arrows, and the Spellbook's category icons fill their tiles.
- The character pane's tabs, fold chevrons and rows take the theme, reputation rows read their state once the game has filled them, and the Settings window's Graphics box sits under its tabs with centred tab labels.
- The social window shows status in words with the presence dot centred on the name.

### Chat panel (0.7.2)

- Chat tabs sit over the panel in the tab bar, after the game's own dock layout.
- Chat polish: the frame, tabs, edit box, text fade, find box and bubbles; the edit box sits under the panel with a rail in the channel's colour.
- The Combat Log's filter strip sits in a band under the bar, and the copy box and the find box never stack.

### HUD and Edit Mode (0.7.2)

- A grey X and a grey nameplate bar mark mobs another player has tagged; mobs you tagged keep the green check.
- Scaled action bars touch in the bottom stack, and in Edit Mode the handles keep a dialog's layer and bars stack on whole pixels.

### Map and minimap (0.7.2)

- On a round minimap, quest marks, the zone name and the rim buttons stay on the map.
- With OpenMap loaded, Vanguard's map extras step aside: no cursor spot on the coordinates line and no quest-start pins. The Map page says so.

### Fixes and safety (0.7.2)

- A window drag held as a fight starts ends before the lockdown, popups keep their own layout, Forever's addon list is dressed, and the social side windows are fixed.
- Profiles: a backup never overwrites another character's profile, swapping back to a spec with no profile undoes the staged switch, and a settings restore reads its backup the way an import does.
- Hiding the red error line keeps the yellow info lines, and an options search hit marks its row when the window opens again.

## 0.7.1

### Chat panel

- The chat window is one rounded panel with a tab bar, tabs you can always see and its side buttons stacked.

### HUD and Edit Mode

- Your cast bar moves up with the action bars instead of sitting under them.
- The Versus deck rounds its corners instead of cutting them.
- A green check marks mobs you have tagged, on nameplates and unit frames.
- In Edit Mode the window sits over the handles, bars line up with no gap and the default spots are tidier.

### Quest arrow

- The quest arrow sits centred at the top of the screen by default.

### Window skins

- More of the game's art is in the Vanguard look: the world map and its quest panel, the Settings window's Graphics section and its language and microphone rows, and the arrows on dropdowns and steppers.
- The calendar's today marker fits its cell, the guild list shows the selected guild's banner, Legacy keeps its challenge icons, and the professions skill bar stays inside its box.
- The group finder's search box no longer overlaps its button, and the setup wizard's choices rest flat with the picked one on the selected rail.

### Mail and bags

- The Find mail panel closes with the mailbox, and you can add and remove presets from it.
- The bags' Filter and Groups buttons fit their labels.

### Fixes and safety

- Escape closes the meter's spell panel and the Instance prep card.
- The Cooldown Manager glow never reads an aura the game hides.
- Your own name counts as you when it carries a realm other than the realm's name, in chat watch, the chat filter and the roll tracker.
- /vg probe never makes a call the game restricts.

## 0.7.0

### Questing

- An on-screen arrow points to the nearest quest objective, and on to a quest on another map.
- Quest spots show on the minimap, quest mobs get a mark on their nameplate, and the quest log shows XP to your next level.
- Quests can be tracked automatically, shared quests can be accepted from your group (off by default), and quest history is kept for your whole account.
- In the quest log, Ctrl-click marks quests and Abandon takes all the marked ones.
- The map click can turn the arrow on, with a recent list and a Clear button; the quest log shows objectives as rows with a count and progress bar.

### Chat

- Chat windows keep their lines across reloads and logins.
- Gold selling, boosting, recruiting and repeated lines go to a Filtered tab instead of your chat.
- A choice of chat window size, a bigger default window, a softer backdrop and readable tabs.
- Chat has a Find button and Find in chat over the open windows and saved history, and the Chat page lets you pick, make, rename and close tabs and choose what each shows, plus window size, lock and floating windows.
- Chat tabs wear the theme's tab look and the alert glow takes the accent colour.

### Bags and town

- You can make your own categories in the combined bag.
- The merchant window has a sell list, Sell all of one item, and Stack and Max buying; mail has Take all and Return all.
- /vg alts shows an overview of your characters, also on the Game windows page.
- The auction house tabs and panels are in the Vanguard look, and a failing part no longer stops the rest.
- Bags get search words, deposit to the bank, and Filter and Groups buttons on the search row.
- The merchant sell list is safer (junk, stock), the mail Take button never takes pay-on-delivery mail, and mail runs re-check the whole mail.

### Unit frames and HUD

- A Versus deck joins the player and target frames, with shield corners on unit frames and cast bars.
- Calm HUD dims your frames out of combat, and a low-health screen-edge vignette warns you in a fight.
- A cursor ring and an interrupt-ready mark on cast bars; an eating, drinking and missing-buff chip on your frame.
- /vg graphics checks your computer, screen and frame rate and suggests settings; /vg graphics apply sets them and undo puts them back.
- Raid frames show three indicator icons from the game's aura filters.

### Cooldown Manager

- The Cooldowns page has the Cooldown Manager's settings and a setup wizard, and key text shows on its icons.

### Rolls, gear and info

- The roll tracker reads the loot list from Forever's encounter loot history.
- The info strip shows ammo when the game says your ranged weapon needs it.
- The character sheet shows item level and missing-enchant marks, and /vg gear lists them; /vg pets and the stable master line read the game's pet stable.
- The game rules show in /vg realm, with a note when a rules change moves your saved-data key; the TOC lists the 12.1.5 build and beta data can be cleared on request.

### Look and windows

- Many more game windows are in the Vanguard look: the spellbook, guild, social, map, group finder, Legacy, calendar, Edit Mode, keybindings and the Lua error window.
- One selected look and one press state for rows, tabs, sliders, scroll bars and buttons across the options and game windows; buttons light only while the mouse is over them.
- The game's remaining arrow art is skinned, and /vg errors opens a copy window.
- A Classic look: a flat panel under each action bar and a round minimap option.
- The options window reads better and scales: reload tags, a searchable settings list, a page reset and grouped Modules; the setup has Larger text and readability switches.
- Safer colours keep dispel types apart (on with the game's colour-blind mode), and dispel badges show a corner mark per type.

### Safety and tools

- Saved data is size-checked: Vanguard trims the oldest price data if the game says the file is too large.
- /vg perf reads the game's addon profiler, and /vg perf slow names Vanguard's slowest handlers; /vg mem reads memory after a garbage collection.
- /vg probe runs a batch of checks and /vg prep buffs checks the buff names, for reporting back what Forever does.
- When another addon (an all-in-one suite's unit frame, action bar, nameplate and raid frame parts) does a job a Vanguard module does, chat says so once.
- Chat filters skip hidden text, saved-click-cast Import checks the whole string first, and a Quiet module can silence invite declines, battleground release, error and zone text and camera zoom.
- Vanguard asks about leading all-in-one suites and auction addons when they do the same job.
- The Vanguard meter gains each line's share of the total, kinds and segments, a spell panel, a chat report, a death recap link on the Deaths view, Report and Reset buttons and a width setting.
- Slash and auction input is parsed more strictly, a stuck window drag ends cleanly, and a Forever build is recognised through the game's ruleset call.

## 0.6.0

### New features

- **Safer colours** (General → Look; was Color assist): besides the blue, yellow and vermilion reactions, the four dispel types (Magic, Curse, Disease, Poison) get colours that stay apart under red-green and blue-yellow colour blindness. It also comes on by itself while the game's own colour-blind mode is on (switch off with Follow the game's colour-blind mode).
- **Cooldown gaps** *(off)*: a row for on-use trinkets, items, spells you choose, your pet's abilities and totems (`/vg gaps add`, `/vg gaps spell add`), and the Cooldown Manager's cooldowns in the Vanguard look.
- **Vanguard meter** *(off)*: a damage and healing meter in the Vanguard look (`/vg meter`), per second, in combat too. `/vg fights` lists your DPS per fight, and `/vg recap` summarises the last fight (interrupts, dispels, damage taken, deaths).
- **Raid indicators**: up to three small icons down each raid tile's right edge for an external defensive, big defensive, important buff, one of your buffs, crowd control or a debuff you can dispel (Indicator 1 to 3 under Raid frames, after a reload).
- **Roll tracker**: the group's `/roll` results and loot rolls in one list (`/vg rolls`).
- **Levelling helpers**: the XP a quest gives on the tracker, an XP bar tooltip and a warning when supplies run low.
- **Group board**: looking-for-group posts from chat by dungeon, role and level (`/vg lfg`).
- **Group threat** *(off)*: who in your group has the most threat on your target; it hides while the game hides threat values.
- **Officer loot tools** *(off)*: a soft-reserve list and a group roster (`/vg loot`).
- **Other addons**: when another addon does a job a Vanguard module also does, chat says so once and the Modules page lets you pick one.
- **Legacy system**: `/vg legacy probe` and a perk planner *(off)* within the tree's 16 points.

### Auctions, town and gear

- The auction house tabs are **Lists** and **Posting**. Posting has a step guide, names the game's answer when a post fails, asks for a second click when the game wants confirmation, and a bag click keeps you on Posting. Lists has Deals, Upgrades and Recent, with duplicates removed.
- **Stat weights wizard** (`/vg weights wizard`): a slider and an exact-value box for every stat; gear and auction upgrades are judged by them.
- **Craft queue** *(off)* (`/vg craft`): queue recipes, see profession cooldowns across characters, rank the recipes that pay best.
- **Mail tools** *(off)* (`/vg mail`): search and filter the inbox; presets fill Send Mail for your alts.
- **Instance prep**: buff checks *(off)* and a dungeon card *(off)* on the checklist; **wanted amounts** window (`/vg prep setup`).
- **Spell ranks** *(off)*: chat says when a bar holds an older rank (`/vg ranks`); trainers you visit are remembered (`/vg trainers next`).
- **Trainer**: a Train all button learns everything you can afford in one click.
- **Boat and zeppelin timer** *(off)*, learned from your own rides.

### Quests and map

- Quest-start pins on the world map and Shift-click a quest to point the arrow at it.
- Quest tracker: click +N more to show up to 10 watched quests, and the choice is remembered; it starts below the info strip and sits under the game's windows.
- Quest history: the quest dialog and quest log say which of your characters last turned a quest in ("Done on Thrall-Forever · 3 days ago"), and `/vg quests history [n]` lists the latest turn-ins.
- Nameplates: the quest "!" now also shows when the unit's tooltip data lists one of your quests, using Vanguard's own mark, and repaints once a frame as your quests change.
- Quest log: Track and Untrack update at once, Shift-click tracks, reward cards show the item tooltip.
- World map: quest zone headers use a gold chevron.

### Raid and groups

- Raid, party and party extras default to the left of your character; a raid of 25 or 40 stacks its groups as rows at the left, where healers keep it; a party or a raid of 10 stays over your player frame.
- Raid frames pin to their spot's side after a reset, a drag or a nudge, and refit after combat.
- Role presets (Healer, Damage, Tank) set the raid frame, raid aura and nameplate settings, and any addon can offer more (`/vg preset`).
- Nameplates: the Nameplates page has the game's Enemy and Friendly switches (enemy plates on by default); Vanguard dresses both alike, and `/vg plates` says what it drew.

### Look and themes

- **Eight looks**: Slate and brass (default), High contrast, Vellum and ink, Classic look, Midnight, Obsidian, Moss and Ash and ember, each square or rounded (`/vg variant`, `/vg corners`).
- Buttons, switches and sliders have hover, press, disabled and keyboard focus looks; panels have depth; accent colours jade, orchid and copper join brass and arcane; a Color assist switch makes states readable without red versus green.
- Window ornaments *(off)*, a gradient *(off)*, sharper menu icons *(off)*, and two side-by-side tests *(off)*: `/vg slug` and `/vg framebuffer`.
- Vanguard's crest is the addon's icon and the options window's header.
- **Look**: Vanguard's windows now share one title, close button and Escape (a question's X and Escape mean No), one thin scroll thumb with no arrows (the game's own scroll bars too), small grey capitals for section headings (the bags' lost their accent), one accent bar for the chosen row, Vanguard's own ! and ? marks on quest lines, accent buttons and segments that follow rounded corners, and one set of paddings, heights and window opacities. General's captions are nouns, the options preview shows your own name and Vanguard's crest, and the minimap's zone name keeps its font with Faction look on.
- Disabled and hint text is a little brighter, so it stays readable on every look, even over a bright world.

### Windows and options

- Every game window gets the flat Vanguard panel, including the spellbook, PvP and the calendar; windows drag by an empty spot on the top edge; window buttons sit on a faint tile.
- The info strip shows day, date, time and a calendar button.
- The options are split into pages (Game windows, Combat tools, Town and gear, and more); Escape closes the window; switches and sliders are larger and wrap long captions.
- Profiles: export or import in parts, restore settings the game lost, and anchor one frame to another when you move frames; Exit without saving puts everything back.

### Fixes

- Menu bar buttons take clicks while the game's new indicator shows above them.
- Bags: Sort is no longer under the backpack icon, and items drag again.
- Guild panes, calendar filters, the spellbook title and the map's buttons sit where they should.
- Click-casting spell and key pickers open above their click catcher.
- An error in a hook, a button click or a timer is kept in `/vg errors` and doesn't stop the others.

### Memory

- The auction price history keeps 7 days per item instead of 30, a scan keeps the cheapest gear link per item, and old chat alerts are swept.
- No strings are built for every chat line, and `/vg mem` watches Vanguard's memory for a minute and says whether the low point rose.
