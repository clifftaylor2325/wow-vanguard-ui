-- What's new: the release notes players read in game (Core/WhatsNew.lua shows them), newest
-- version first. Plain data, so the website's build can read it from this file too: one
-- entry per line, plain string literals only. Each version lists groups (one per module or
-- area: module is the module's name when there is one, label what the player reads), each
-- group its items: text (player language), page (the options page a click opens; leave it
-- out for a line that opens nothing), row (a row caption on that page to jump to) and
-- off = true for a thing that starts off. Notes for the next version are written ahead of
-- the release, which bumps ## Version in Vanguard.toc to match.

local ADDON, ns = ...

ns.WHATS_NEW = {
  { version = "1.4.2", groups = {
    { module = "Other", label = "Changes", items = {
      { text = "The Watch list starts off and sits under the action bars; turn it on under Modules." },
      { text = "Find a group opens the group board beside the quest log, in front of it." },
    } },
    { module = "Other", label = "Fixes", items = {
      { text = "The minimap drawer's addon buttons draw in full colour over the drawer." },
    } },
  } },
  { version = "1.4.1", groups = {
    { module = "Other", label = "Fixes", items = {
      { text = "The herb pouch card no longer has a dark box round it." },
      { text = "The minimap card's hem outline runs on cleanly, and the zone name fits its plate." },
    } },
  } },
  { version = "1.4.0", groups = {
    { module = "Other", label = "Minimap", items = {
      { text = "The info strip joins a square minimap as one card, with the zone on a plate and a brass rod." },
      { text = "Mail waiting is a lit slot on the map, and the drawer gathers more addons' own buttons." },
    } },
    { module = "GroupBoard", label = "Group board", items = {
      { text = "Drag the group board where you like; it is opaque and wider, so names fit." },
      { text = "A thin bar runs over the list while the game searches for groups." },
    } },
    { module = "Other", label = "Fixes", items = {
      { text = "The herb pouch card shows its herbs." },
      { text = "The Best use line on a loot roll sits inside the roll card, lined up with the icon." },
    } },
  } },
  { version = "1.3.0", groups = {
    { module = "Other", label = "Town and errands", items = {
      { text = "Places remembers where you met each NPC; Show sets the waypoint back to them." },
      { text = "Where to get it lists everywhere you can get what you're short of, nearest first." },
      { text = "In town the bag sorts into Keep, Sell, Bank, Mail and Post, each with an errand button.", page = "bars", row = "Cards by destination in town" },
      { text = "Item rules shows one item's rules, and What Vanguard remembers lists what it keeps for you.", },
    } },
    { module = "Other", label = "Questing and the map", items = {
      { text = "Where next in the quest log lists the zones for your level; Take me points the arrow there." },
      { text = "The world map's Layers menu shows flight points, dungeon doors, your places and your finds." },
      { text = "Paste a plan into /vg import and a card walks you through its steps." },
    } },
    { module = "Other", label = "Every pull", items = {
      { text = "The watch list calls out a missing buff, a proc, a ready cooldown or your debuff running out." },
      { text = "Smart buttons always hold your best food, water, potions and a Go fast button.", page = "actionbars", row = "Show the smart buttons" },
      { text = "When your bags fill while looting, a card offers to drop the cheapest stack.", page = "bars", row = "Best loot first when bags are full" },
    } },
    { module = "Other", label = "Dungeons and groups", items = {
      { text = "The Want key puts an item on your wanted list, followed into dungeons, rolls and trade chat." },
      { text = "The dungeon card names wanted drops, journal upgrades and your last time there." },
      { text = "The group board also lists groups from the game's own group list." },
    } },
    { module = "Other", label = "Settings and safety", items = {
      { text = "Copy settings as text, and paste lines into /vg import to change them.", page = "profiles", row = "Copy settings as text" },
      { text = "After a bad login, Vanguard starts safe with a card to go back, turn off or start.", page = "feedback", row = "Start safe at the next reload" },
    } },
    { module = "Other", label = "Fixes", items = {
      { text = "No more aura errors in dungeon fights or \"script ran too long\" at a dungeon login." },
      { text = "Nameplates no longer freeze when a fight ends after a /reload mid-pull." },
    } },
  } },
  { version = "1.2.1", groups = {
    { module = "Other", label = "Options", items = {
      { text = "Every options card shows its settings again; in 1.2.0 some stopped at their titles and overlapped." },
    } },
  } },
  { version = "1.2.0", groups = {
    { module = "Other", label = "Setup and options", items = {
      { text = "Setup opens on your screen's sizes, offers the Classic look, and can put in just the HUD." },
      { text = "Fit my screen sizes Vanguard to your screen in one press.", page = "general", row = "Fit my screen" },
      { text = "Window size sizes the game's big windows, out of a fight.", page = "windows", row = "Window size" },
    } },
    { module = "Other", label = "Vanguard helps with itself", items = {
      { text = "Noticed offers a switch once when you keep doing its job by hand." },
      { text = "Move in puts a Vanguard piece where a frame of your old UI was, and Point back outlines a setting's frames." },
    } },
    { module = "Other", label = "Town and memory", items = {
      { text = "A Level-up card shows your training, gear you can now wear, talents and dungeons in range." },
      { text = "Bank run fetches what you're short of, and Vendor finds lists merchant items worth more at auction." },
      { text = "The AFK screen lists what happened while you were away, and Fair trade prices both sides of a trade." },
    } },
    { module = "ClickCast", label = "Click casting", items = {
      { text = "Drill on the raid preview practises your bindings over fifteen rounds; nothing is cast." },
      { text = "Your keys marks the keys that click cast, amber when they have a second job." },
    } },
    { module = "Other", label = "Test mode", items = {
      { text = "Test mode on the Feedback page notes the checklist steps you play, and its self-test checks every options page." },
    } },
    { module = "Other", label = "Look", items = {
      { text = "Window shadows are lit from above; Shadows around windows turns them off.", page = "general", row = "Shadows around windows" },
    } },
  } },
  { version = "1.1.0", groups = {
    { module = "Other", label = "Options", items = {
      { text = "General has a Common problems tab that points each everyday problem to the setting that fixes it (/vg fix)." },
      { text = "What's this? names any part of the screen you point at, and a click opens its settings.", page = "general", row = "What's this?" },
      { text = "Profiles lists your recent setting changes, each with Undo (/vg changes)." },
    } },
    { module = "InstancePrep", label = "Instance prep", items = {
      { text = "In a raid the prep card lists a missing flask, elixir or food buff and your fire resistance.", page = "town", row = "Raid list in a raid" },
    } },
    { module = "GroupBoard", label = "Group board", items = {
      { text = "On WoW Forever the posts that fit your level and role come first, with a bar and a tooltip saying why.", page = "chat",
        row = "Posts that fit you first" },
      { text = "It can chime for a new post that fits you.", page = "chat", row = "Chime when a post fits you", off = true },
    } },
    { module = "Other", label = "Town and memory", items = {
      { text = "Town run counts what waits for you in town on the info strip, and its card lists why (/vg town)." },
      { text = "Best use tells you on a tooltip whether to auction, sell, keep or wear an item." },
      { text = "Train what I use, at a class trainer, learns only the spells you use and the ones new to you." },
    } },
    { module = "Other", label = "Help and setup", items = {
      { text = "Check my setup, on the Common problems tab, lists what looks wrong with a fix for each (/vg fix)." },
      { text = "Safe try lets you try a preset or a pasted profile for 10 minutes before you keep it." },
      { text = "Take a postcard and Clean UI shot take screenshots without your UI, or without names and gold." },
    } },
    { module = "Other", label = "One voice", items = {
      { text = "Cards and toasts share one notice spot, wait out a fight, and /vg notices lists this session's." },
      { text = "The /vg commands in Vanguard's chat lines are links: a click runs them." },
    } },
    { module = "AuctionHelper", label = "Auction house", items = {
      { text = "Posting prices your whole bag, Refresh prices asks for the latest, and a run walks the ticked rows." },
      { text = "The house opens on a Front desk of sales, undercuts and what your bags would fetch." },
      { text = "Search rows compare with the usual price, and a named list becomes a shopping trip (Buy next)." },
    } },
    { module = "Other", label = "Look", items = {
      { text = "With the Standards HUD, your banner and your target's are a fifth taller and a little wider." },
    } },
    { module = "Other", label = "Fixes", items = {
      { text = "/vg errors opens the bug log from earlier sessions when nothing was caught in this one." },
      { text = "Town run's trainer line clears once you've trained, and a postcard leaves the game's windows clean." },
    } },
  } },
  { version = "1.0.1", groups = {
    { module = "Bags", label = "Bags", items = {
      { text = "On WoW Forever the herb pouch's card is in the bag however you open it, and closes with the bag." },
      { text = "A click on the herb pouch on the bag bar opens and closes the whole bag." },
    } },
  } },
  { version = "1.0.0", groups = {
    { module = "Other", label = "Look", items = {
      { text = "Scroll bars are slim rounded tracks, and the guild window's list and chat bars sit inside their lists." },
    } },
    { module = "Other", label = "Performance", items = {
      { text = "A busy city makes far less garbage: the chat dock, player plates and a few timers do less work." },
      { text = "/vg mem names the handlers that made the most garbage over its minute." },
    } },
  } },
  { version = "0.9.18", groups = {
    { module = "Other", label = "Look", items = {
      { text = "Options cards, click casting's hover keys, the auction cards and the raid tools bar line up on one edge." },
    } },
    { module = "Other", label = "Fixes", items = {
      { text = "A spell waiting for its target no longer lands on a bag item that Sell, the junk sale or mail presets move." },
      { text = "Commodity buying gives up a price you left or that ran out, and a stopped Posting run counts no late listing." },
    } },
  } },
  { version = "0.9.17", groups = {
    { module = "Bags", label = "Bags", items = {
      { text = "On WoW Forever the herb pouch and keyring are cards in the combined bag, folded by their title." },
    } },
    { module = "RaidFrames", label = "Raid frames", items = {
      { text = "With the Standards HUD, a 25 or 40 player raid's grid stands above your player banner." },
    } },
    { module = "AuctionHelper", label = "Auction house", items = {
      { text = "Search, Posting and Ledger are boxed tabs like the game's, and the Ledger's totals sit under its rows." },
    } },
  } },
  { version = "0.9.16", groups = {
    { module = "AuctionHelper", label = "Auction house", items = {
      { text = "The auction house has Search, Posting and Ledger pages in a row beside the game's tabs.", page = "town",
        row = "Search, Posting and Ledger pages" },
      { text = "A Posting run offers what your bags can sell, one item at a time: Post, Skip or Not for sale." },
      { text = "Buy with buyout in two presses, Buy then Confirm, from Search and Deals." },
    } },
    { module = "Other", label = "Fixes", items = {
      { text = "A post counts only once the game lists it, and a full price store keeps the prices of items you use." },
    } },
  } },
  { version = "0.9.15", groups = {
    { module = "RaidFrames", label = "Raid frames", items = {
      { text = "Raid tiles take the HUD look, with a class strip down each bar and Dead or Offline as a whole word.", page = "general", row = "HUD look" },
    } },
    { module = "Bags", label = "Bags", items = {
      { text = "The combined bag is cards you fold by their title; new loot waits on Fresh loot until you put it away." },
      { text = "A meter shows the free slots, and a ribbon beside the bag lists new loot.", page = "bars", row = "Gained ribbon beside the bag" },
    } },
    { module = "Other", label = "Spellbook", items = {
      { text = "The spellbook's school tabs are rounded squares with their icons cut to match." },
    } },
    { module = "Other", label = "Fixes", items = {
      { text = "With the gamepad interface, the talents page's search box stays in place, with no error." },
    } },
  } },
  { version = "0.9.14", groups = {
    { module = "Other", label = "Setup", items = {
      { text = "Setup's Use recommended for my role sets your role's layout, screen preset and switches in one click.", page = "general", row = "Run setup" },
    } },
    { module = "Other", label = "Options", items = {
      { text = "Options pages are cards in one column, grouped under Combat and World, with Reset this page in the footer." },
      { text = "A setting that needs a switch sits in under it and is greyed while it is off. A slider's value can be typed." },
    } },
    { module = "Other", label = "Look", items = {
      { text = "Inputs show their edge, High contrast is stronger, and buttons keep a gap.", page = "general", row = "Theme variant" },
    } },
  } },
  { version = "0.9.13", groups = {
    { module = "Other", label = "Look", items = {
      { text = "Corners are rounded by default, larger on windows than on cards and controls. Square is still under Look.", page = "general", row = "Corners" },
      { text = "Edges inside windows are soft, and progress bars in windows are slim meters." },
      { text = "Options pages keep their tabs on one row, the rest under More; Look is in groups, and a setting's hint shows when you point at its ?.", page = "general", row = "Safer colours" },
    } },
    { module = "Windows", label = "Windows", items = {
      { text = "The bank is in one piece, and the last game windows take the Vanguard look." },
      { text = "In a vehicle, bar 1 holds the vehicle's abilities and the game's vehicle bar stays hidden." },
    } },
    { module = "Other", label = "Fixes", items = {
      { text = "Profiles keep their Edit Mode layout through a reload in a fight, and old profile strings still match." },
    } },
  } },
  { version = "0.9.12", groups = {
    { module = "Windows", label = "Windows", items = {
      { text = "Game windows and Vanguard's own read as one window each, with the seams between their parts closed." },
    } },
    { module = "Other", label = "Fixes", items = {
      { text = "Posting your last stack at the auction house no longer raises an icon error." },
      { text = "The Calm HUD raises no error over a hidden mouse value." },
    } },
  } },
  { version = "0.9.11", groups = {
    { module = "UnitFrames", label = "Frames and HUD", items = {
      { text = "Under Centered and The keep your frame and your target's wear a heraldic dress, with the name on a centred plate." },
      { text = "The keep's wall gets merlons, towers and studs, and the chat stays in its corner when it clears the wall." },
    } },
  } },
  { version = "0.9.10", groups = {
    { module = "Other", label = "New", items = {
      { text = "Under the Standards layout the banners get a heraldic dress and a name plate, and the in-combat mark is a badge." },
      { text = "The Feedback page keeps a bug log of caught errors and the bugs you note, across reloads.", page = "feedback", row = "Open the bug log" },
    } },
    { module = "ActionBars", label = "Bars and bags", items = {
      { text = "A mouse click on a Vanguard bar acts when you let go, so dragging a button never uses it." },
      { text = "The bag keeps its sections in a fight." },
    } },
    { module = "Other", label = "Everything else", items = {
      { text = "Fixes for fights and raids, key setup, setup and profiles, the merchant, the auction house, quests, chat tabs and game windows." },
    } },
  } },
  { version = "0.9.9", groups = {
    { module = "Other", label = "Questions first", items = {
      { text = "Reset all positions, Reset theme, Delete and Copy here ask first; a double click does nothing." },
      { text = "Import stat weights asks before it replaces weights you set by hand." },
    } },
    { module = "UnitFrames", label = "Frames", items = {
      { text = "Under the Calm HUD, right-click anywhere on your frame or your target's opens its menu again." },
    } },
    { module = "Other", label = "Everything else", items = {
      { text = "Fixes for UI scale changes, raid tiles, the bank, auction scans, other-language clients, quest links and fades." },
    } },
  } },
  { version = "0.9.8", groups = {
    { module = "Nameplates", label = "New for groups", items = {
      { text = "Your group's plates can show names only in dungeons.", page = "nameplates", row = "Friendly players as names only (the game's setting)" },
      { text = "On WoW Forever your HoTs show on the party and raid frames." },
    } },
    { module = "Other", label = "Graphics", items = {
      { text = "Check, Apply and Undo graphics buttons on General, under the Layout tab.", page = "general", row = "Check graphics" },
    } },
    { module = "Other", label = "Everything else", items = {
      { text = "An overshield mark on your frames, and fixes for names, cast bars, auras and raid tiles." },
      { text = "Fixes for options, setup, popups, game windows, the auction house, bags, bars, click casting, the map and chat." },
    } },
  } },
  { version = "0.9.7", groups = {
    { module = "UnitFrames", label = "Frames and HUD", items = {
      { text = "The keep and Standards fit your screen better: frames stand inside the wall and give way to bigger buttons and the bars beside them." },
      { text = "Fixes for Tabs, auras, nameplates, cast bars and raid frames, and a HUD layout picked in a fight shows at once." },
    } },
    { module = "Other", label = "Options and profiles", items = {
      { text = "Escape closes the options window, and on an open dropdown only the menu." },
      { text = "Profile switches, spec swaps and imports keep the profile you picked, and a switch taken back closes its reload offer." },
    } },
    { module = "Other", label = "Everything else", items = {
      { text = "Fixes for key setup and click casting, game windows, the auction house and merchant, quests, the minimap and chat windows." },
    } },
  } },
  { version = "0.9.6", groups = {
    { module = "Bags", label = "Bags and town", items = {
      { text = "A profession bag's empty slots get their own section (\"Empty: herb bag\"), so the combined bag no longer counts them as room for anything." },
      { text = "Train all runs once and its summary matches what you learned; Mail's Take all leaves game master mail." },
      { text = "The auction house's Cancel question names the item, and Post waits for the price check." },
    } },
    { module = "Other", label = "Modules and options", items = {
      { text = "Many modules switch off and on at once under Modules, with no reload; a switch made in a fight applies when it ends." },
      { text = "Options search finds what you changed, Undo setup puts your UI scale back, and settings that need a reload carry the reload tag." },
    } },
    { module = "Other", label = "Safety and tools", items = {
      { text = "Fixes across unit frames, auras and nameplates, HUD layouts, key setup and click casting, quests, waypoints and chat tabs." },
      { text = "Auto Shot shows its ammo on WoW Forever, and declining strangers' group invites works again." },
    } },
  } },
  { version = "0.9.5", groups = {
    { module = "UnitFrames", label = "The Shield look", items = {
      { text = "Your frames point away from you as shields, bars filling toward you. HUD look: Plain keeps flat frames.", page = "general", row = "HUD look" },
      { text = "The keystone: the crest on a rail between your frame and your target's, swords in a fight.", page = "unitframes", row = "Show the keystone" },
      { text = "More looks there: Hairline, a line under bare frames; Rimmed, rounded and rimmed; Tabs, names on tabs.", page = "general", row = "HUD look" },
      { text = "Two layouts: The keep, a wall at the foot of the screen; Standards, banners beside you.", page = "general", row = "Where the frames stand" },
      { text = "A ring round the keystone can sweep with the global cooldown.", page = "unitframes", row = "Global cooldown on the keystone", off = true },
      { text = "A thin line runs inside your frame's rim and your target's, brighter in a fight." },
      { text = "Under Shield the cast bars and action bar backing get cut corners.", page = "general", row = "Shield corners on unit frames" },
      { text = "Setup's Comfort step offers Shield HUD look, recommended." },
    } },
    { module = "Nameplates", label = "Nameplates and target auras", items = {
      { text = "Plate width, height, aura counts and icon size are sliders, applied without a reload.", page = "nameplates", row = "Width" },
      { text = "Name text size and Health text size set the plate's texts, with no reload.", page = "nameplates", row = "Name text size" },
      { text = "Target plate size draws your target's plate larger, around its centre.", page = "nameplates", row = "Target plate size" },
      { text = "A unit you can't attack can show just its name on its plate.", page = "nameplates", row = "Names only on friendly plates", off = true },
      { text = "Target and focus auras get sliders for icon size and counts, all applied without a reload.", page = "unitframes", row = "Debuffs shown" },
      { text = "Target's buffs shows All, Important or Yours.", page = "unitframes", row = "Target's buffs" },
      { text = "On WoW Forever an aura icon the game has closed to addons is left alone, so no \"aura icon pixels\" line in chat." },
      { text = "/vg errors keeps a quiet entry if the game still refuses an aura icon." },
    } },
    { module = "UnitFrames", label = "Unit frames", items = {
      { text = "Every unit frame has width and height sliders, applied without a reload.", page = "unitframes", row = "Player: width" },
      { text = "Health as gains Both and Missing, and a small power line under it.", page = "unitframes", row = "Show power as" },
      { text = "Incoming heal and shield bars and a row of status marks on your frame, your target's and the party's." },
      { text = "Portraits for you, your target and your focus under Hairline, Rimmed and Tabs.", page = "unitframes", row = "Player portrait" },
      { text = "A focus target frame stands beside your focus while it has a target." },
    } },
    { module = "ActionBars", label = "Action bars and motion", items = {
      { text = "Macro names, key text and button spacing apply without a reload.", page = "actionbars", row = "Macro names" },
      { text = "Auto-attack and Auto Shot buttons flash while the attack runs." },
      { text = "Your keys gets a function row, a number pad and a layout choice." },
      { text = "State cues: a pulse at the pull, a proc ring, a flash when a cooldown ends, a ring at low health.", page = "general", row = "State cues" },
    } },
    { module = "Tooltips", label = "Tooltips", items = {
      { text = "A player's tooltip adds their guild and rank, their realm if another, and their role.", page = "windows", row = "Guild and rank" },
      { text = "Your own tooltip shows your equipped item level.", page = "windows", row = "Your own item level" },
      { text = "One switch adds Item ID and Spell ID to tooltips.", page = "windows", row = "IDs on item, spell and aura tooltips", off = true },
      { text = "A profile that had Item IDs on keeps it on." },
      { text = "Units in the world, units on frames and other tooltips each get a position.", page = "windows", row = "Unit tooltips in the world" },
      { text = "A tooltip position you had saved applies to all three kinds until you change one." },
    } },
    { module = "Other", label = "Look", items = {
      { text = "Window and page titles are a size larger, a step above card headings." },
      { text = "The options header shows the painted crest and the Vanguard wordmark; your faction's crest moves to the footer." },
      { text = "A class-colour swatch beside the accent presets sets the accent to your class colour." },
      { text = "Each character on a shared profile gets its own class colour at login." },
      { text = "The game's own text, in windows Vanguard does not skin, takes the theme font's face.", page = "general", row = "Font" },
      { text = "The Modules page says so when its Show choice leaves nothing to list, with a Show all modules button." },
      { text = "A page's card fades in when you change pages." },
    } },
    { module = "QuestTracker", label = "Quests", items = {
      { text = "Hand the quest windows to the game at once, for the session.", page = "quests", row = "Use the game's quest windows for now" },
      { text = "Zones folded in the game's quest log stay folded unless Vanguard needs them.", page = "quests", row = "Open folded zones in the quest log" },
      { text = "Pick the reward that sells for most leaves the choice to you when a reward is a gear upgrade." },
      { text = "The quest arrow and minimap spots hold their place in a fight, and are right again within a second of its end." },
    } },
    { module = "Other", label = "Setup and group play", items = {
      { text = "On a first run, setup no longer ticks Filter chat or Key setup at your next login for you." },
      { text = "Key setup opens by itself at your next login only if you ticked it." },
      { text = "A stranger you whispered in the last ten minutes may invite you.", page = "windows", row = "Decline group invites from strangers" },
      { text = "Gear upgrades give no upgrade line or arrow to an off-hand item while you wear a two-hander alone." },
      { text = "Merchant helpers off no longer drops the HUD text font, now its own module.", page = "modules", row = "HUD text font" },
    } },
    { module = "Other", label = "Chat, profiles and town", items = {
      { text = "The chat filter's word lists and the group board's phrases come per language; a language with no filter lists shows no category switches." },
      { text = "An empty saved keyword no longer makes the chat filter catch every line." },
      { text = "/vg profile <name> matches in any case and asks before making a new profile; copy and delete ask first." },
      { text = "A setup backup never overwrites a profile it did not make, and Undo setup restores the profile it backed up." },
      { text = "The group board scrolls, the craft queue gets a panel beside the profession window, and the talent plan can be put in an order." },
      { text = "Confirm at the auction house posts only the item the sale was set up for." },
      { text = "Nameplate aura icons get a thin edge, not dark blocks, and the game's quest tracker text stays hidden after a fight." },
    } },
    { module = "Other", label = "Moved and retired", items = {
      { text = "Pet stable and the Legacy helper are gone (/vg pets, /vg legacy); the Legacy probe is /vg probe legacy." },
      { text = "The boss timer spots are movers; the officer roster is on the Raid frames page.", page = "raid", row = "Show or hide the roster" },
    } },
    { module = "Other", label = "Speed and safety", items = {
      { text = "Raid tiles listen for heals, shields, threat and aura changes of their own member only." },
      { text = "Combo points ignore other powers' ticks, and the cooldown gaps row redraws once a frame." },
      { text = "In a fight the game menu's Vanguard button and the quest log button leave the game's window to close after the fight." },
      { text = "A character's saved-settings stamp no longer moves without its account note, which could bring a needless restore offer." },
      { text = "/vg status ends with a count of game windows dressed, left as the game's, replaced, off or not made yet." },
      { text = "/vg status windows names each window under its state." },
    } },
  } },
  { version = "0.9.4", groups = {
    { module = "Other", label = "Setup and options", items = {
      { text = "Setup walks you through Vanguard's recommended settings, each step under a painting.", page = "general", row = "Run setup" },
      { text = "New setup steps: Comfort, Game settings, Helpers and Combat, then All set, which lists what changed and has Undo setup." },
      { text = "A run again starts on what you have now, with Use recommended on each step, so Next through to Done changes nothing." },
      { text = "Long setting names are short, with the old sentence as the row's tip; options search still finds it." },
      { text = "Buttons for what used to be typed: the session's fights, the sell list, the craft queue, spell ranks and the perk plan." },
      { text = "The Chat and Situations pages get Move frames, and a card you fold stays as you left it for that character." },
    } },
    { module = "Quiet", label = "Quiet the game", items = {
      { text = "Declining duels and invites and hiding the action bar's errors are under Quiet the game now.", page = "windows", row = "Decline duels" },
      { text = "The choices you had under Auto-accept and Merchant helpers carry over, also from an older profile string." },
    } },
    { module = "Other", label = "Speed", items = {
      { text = "Logging in is quicker: aura icons for raid tiles and nameplates are made when first needed, not all at login." },
      { text = "Raid frames, nameplates, the group threat panel, the cooldown glow and the meter do less work in a fight." },
    } },
    { module = "Other", label = "Safety and tools", items = {
      { text = "The notice that your saved settings didn't load no longer comes back at every login when nothing was lost." },
      { text = "Keep these settings answers that notice when what loaded is right." },
      { text = "On WoW Forever, nameplates no longer raise an \"aura icon pixels\" error out in the world." },
      { text = "A part that fails ten times is paused instead of repeating its error; the Feedback page has Resume paused parts." },
      { text = "A game window a patch has reshaped keeps the game's own look instead of raising errors; /vg errors names it." },
      { text = "The questions before a sale, a costly buy, Return all or an auction cancel aren't asked in a fight." },
      { text = "Dragging actions on the bars does nothing in a fight, and works again once it ends." },
      { text = "Fixed: mail's Take all with full bags, Close this tab on a channel tab, and backups after lost settings." },
      { text = "Fixed: a big raid moved to the top of the screen, the interrupt mark per stance, and weapon comparisons in Gear upgrades." },
    } },
  } },
  { version = "0.9.3", groups = {
    { module = "Other", label = "Safety and tools", items = {
      { text = "A theme change after a dungeon goes through, a flyout placed in a fight raises no error, Pixel-perfect follows the screen, and unlock and Edit Mode keep each other's moves." },
      { text = "The sell list and the craft queue are each character's own, and a profile another character already restored from a newer backup is offered instead of being overwritten." },
      { text = "On Retail, the quest tracker handles recipes, recrafts and scenario spells, and a spec change no longer saves its Edit Mode layout into the old spec's profile." },
      { text = "Close this tab gives its chat back to the main window, quest item buttons work in a fight, and a WoW Forever flyout shows each spell once, at its highest rank." },
    } },
  } },
  { version = "0.9.2", groups = {
    { module = "Nameplates", label = "Nameplates", items = {
      { text = "Nameplates no longer fill the error list with an \"aura icon pixels\" error in a dungeon: Vanguard leaves the aura icons alone on plates the game keeps for itself." },
    } },
  } },
  { version = "0.9.1", groups = {
    { module = "Upgrades", label = "Gear upgrades", items = {
      { text = "Gear upgrades weigh stats per class: on WoW Forever a druid picks Feral or Balance and a shaman Elemental or Enhancement under Damage style, and changed weights stay with their class." },
      { text = "Caps on hit, expertise and defense: past its cap a stat counts for nothing. Import stat weights takes a Vanguard or guide site weights string." },
    } },
    { module = "Other", label = "Keys, raid frames and nameplates", items = {
      { text = "Stance and pet buttons stay on their spots in a fight, and keybind mode binds them too." },
      { text = "Click casting works on the main tank and party pet tiles, and Import asks before it replaces your bindings." },
      { text = "A thin bright line marks a shield past a full health bar, your focus's nameplate gets a quieter border, and raid tiles read Offline, ready checks and missing buffs right." },
    } },
    { module = "Other", label = "Safety and tools", items = {
      { text = "Colours and the theme agree across every module, Retail's right-click menus wear the theme, and Quiet gives back red errors and zone names once it is off." },
      { text = "The new text is translated in all ten languages (machine-drafted; report a wrong line with /vg feedback)." },
    } },
  } },
  { version = "0.9.0", groups = {
    { module = "Other", label = "Retail", items = {
      { text = "Vanguard now supports Retail 12.1.5 as well as WoW Forever, from the same download. The parts made for WoW Forever's own rules (key setup, the talent planner, spell ranks, the swing timer and a few more) stay off on Retail, with their pages and commands." },
      { text = "On Retail, class bars show holy power, soul shards, chi, Arcane charges, essence, runes, a Brewmaster's stagger, a Devourer's soul fragments and Ebon Might; combo points light a charged point, and the cast bar marks each stage of an empowered cast." },
      { text = "On Retail, the quest tracker groups campaign quests and adds scenarios, delves with their tier, world quests, bonus objectives, the Traveler's Log, Endeavors, collections and achievements; a Mythic+ block shows the key's timer, deaths, affixes, bosses and enemy forces." },
      { text = "On Retail, the dungeon card shows your keystone, the affixes and the Mythic+ timer, and Situations gains Mythic+ and Delve." },
      { text = "On Retail, the group finder, Adventure Guide, Mythic+ tab, character pane, warband bank, Great Vault, expansion page, transmog, Trading Post, housing, delve and profession windows wear the Vanguard look, and an optional info strip line shows your Great Vault progress." },
    } },
    { module = "Other", label = "Look", items = {
      { text = "The painted shield is Vanguard's icon, and setup and What's new open under a painted welcome banner with the crest." },
      { text = "Two painted panel textures, Bedded slate and Vellum, join the Panel texture choice; the older three are fainter.", page = "general", row = "Panel texture" },
      { text = "Window ornaments are larger and show in full on every Vanguard window and every game window it skins, with an ornate ring on the round minimap.", page = "general", row = "Window ornaments" },
      { text = "The AFK screen shows a painted scene for your faction behind the AFK card.", page = "general", row = "AFK scene" },
    } },
    { module = "Other", label = "Layout", items = {
      { text = "On tall screens the bars and HUD rise as one block to sit under your character, and the Cooldown Manager's main row gets a line of its own; a row wider than its spot shrinks to fit." },
      { text = "A Loot / Trade chat tab sits level in the tab bar and shows its whole name." },
      { text = "An in-combat mark: crossed swords and a red edge on your frame, and a red edge on your target's while it fights.", page = "unitframes", row = "In-combat mark" },
      { text = "The Raid frames page's cards open on their main settings, with a More settings line that shows the rest." },
      { text = "The XP bar's numbers sit in the middle of the bar, and game window buttons' labels use the theme's text colours." },
    } },
    { module = "Other", label = "Safety and tools", items = {
      { text = "Nameplates no longer draw a dark box when the game hands a plate over at a tiny scale, and the Calm HUD's hover no longer reports an error on your buff buttons." },
      { text = "Fixed on both clients: key setup and click casting, action bar flyouts, frames and raid marks, quests and the arrow, the reagent bag in selling, mail, auctions and the bank, profiles and setup, chat tabs, and the Retail windows." },
      { text = "The merchant's Stack and Your auctions' Cancel ask first when it costs gold, bag and bank search lights the tabs and bag buttons that hold a match, the quest dialog sorts reward spells into Teaches, Unlocks and Grants, nameplates show the soft-target icon, the Calm HUD brings action bars back in a vehicle, and chat links and the Retail Delve layout behave." },
      { text = "The new text is translated in all ten languages (machine-drafted; report a wrong line with /vg feedback)." },
    } },
  } },
  { version = "0.8.0", groups = {
    { module = "ActionBars", label = "Keys", items = {
      { text = "A Your keys tab on the Action bars page draws your keyboard and mouse and shows what every key does, with the Shift, Ctrl and Alt keys on their own tabs." },
      { text = "On WoW Forever, Set up keys (on the Your keys tab) suggests keys for your class and role, shows every change on the keyboard and lists it with a tick box before anything moves, and can put your old keys back." },
      { text = "Place new spells as I learn them puts each spell you learn, and each spell that replaces an old one, on its key for you." },
    } },
    { module = "ClickCast", label = "Click casting", items = {
      { text = "On WoW Forever, the Click casting page has starter layouts for every class, with two healer layouts for priests, druids, paladins and shamans, and an Undo." },
      { text = "Click casting keeps a list for each talent group on WoW Forever." },
      { text = "A binding the game's own click settings won't run is marked on the grid, and an older list with the unit menu on Middle click gets a notice with Swap them." },
    } },
    { module = "Other", label = "Calm HUD", items = {
      { text = "Calm HUD quiets the whole HUD out of combat, not only the unit frames: on the General page's Calm HUD card each part dims, hides until the mouse is over it, or is left as it is." },
    } },
    { module = "Other", label = "Safety and tools", items = {
      { text = "Fixed on the game's own windows and HUD pieces: text left in the game's parchment colours, art the game shows again on hover, raw bar colours, the spellbook and achievements windows, and the Calm HUD on frames the game keeps from add-ons." },
    } },
  } },
  { version = "0.7.5", groups = {
    { module = "Other", label = "Language", items = {
      { text = "Vanguard's own text shows in your client's language: German, French, Spanish, Italian, Brazilian Portuguese, Russian, Korean and Chinese. The translations are machine-drafted, so report a wrong line with /vg feedback. Commands and these notes stay English." },
    } },
    { module = "Other", label = "Options and look", items = {
      { text = "Options pages show their cards as tabs, so the long pages fit one screen; Reset this page sits beside the page title." },
      { text = "Every module switch says Reload to apply, and searching for reload finds them." },
      { text = "A Panel texture choice (General, Look) draws a texture over every floating window; Flat is the default." },
      { text = "The Feedback page has a Community card with Vanguard's Discord and X links to copy." },
      { text = "Clearing loot reserves, a talent plan or saved chat asks first." },
    } },
    { module = "Windows", label = "Look and windows", items = {
      { text = "Text fits its buttons, menus and windows at any text size and in longer translations." },
      { text = "On narrow or short screens, default frame spots move just enough to stay on screen and clear of each other; wider screens are unchanged." },
    } },
    { module = "Other", label = "Safety and tools", items = {
      { text = "Stability fixes across combat, frames, chat, quests, bags, the auction house, mail, profiles and options." },
    } },
  } },
  { version = "0.7.4", groups = {
    { module = "Map", label = "Map and minimap", items = {
      { text = "The Map page's OpenMap card credits OpenMap's author, jiforever (jigrobbulus on CurseForge), and the README's credits list OpenMap." },
    } },
    { module = "ActionBars", label = "Action bars", items = {
      { text = "Long key names are short on the buttons (Caps Lock Cap, Page Up PU, Insert Ins, Delete Del) and stay on one line." },
      { text = "A button holding an item you wear gets a thin green ring, and the keybind banner repeats your last bind and has a Done button." },
    } },
  } },
  { version = "0.7.3", groups = {
    { module = "Other", label = "Options and windows", items = {
      { text = "The Options window is taller, its changed dot names the default, the Modules page explains modules with their own switch, and search finds more." },
      { text = "The Other addons card lists Forever add-ons and keeps answers you can change later; the addons button explains itself." },
      { text = "The unlock bar explains itself and leads back to the options, and Situations gets a Your situations card." },
      { text = "Reset puts moved windows back, and five more game windows can be dragged." },
      { text = "The errors window has Report a bug and Clear buttons, and the AFK screen steps aside when something needs you." },
      { text = "A destroy popup shows its confirm button in the danger colour." },
    } },
    { module = "UnitFrames", label = "Unit frames and HUD", items = {
      { text = "Unit frames show tooltips on hover, grey for tapped mobs, a Ghost label, raid marks and quieter threat." },
      { text = "The pet has a cast bar, and nameplates can show health numbers." },
      { text = "The swing timer dims when you are out of reach and turns on by itself for every class that swings." },
      { text = "Buff settings live on the Unit frames page, and the Cooldowns page lists gaps." },
    } },
    { module = "RaidFrames", label = "Group and raid", items = {
      { text = "Raid tiles in a fight show missing health, summons, tooltips and indicator names." },
      { text = "Your role is guarded in a group, with an Automatic whisper role and a Needs my role line." },
      { text = "The damage meter's header controls and breakdown take the Vanguard look, and the game's meter lines stay flat when reused." },
    } },
    { module = "Quests", label = "Questing", items = {
      { text = "Tracker objectives are rows, muted when done, with an accent line on the followed quest; the tracker tooltip shows a Failed line." },
      { text = "The arrow says Here and Turn in and has a Pin button; quest-start pins and /way titles read better, and history follows the game's own flag." },
      { text = "Quest windows show reward captions and the best-reward crown, a needs line, an empty-log message and an honest Accepted." },
      { text = "On the minimap, objectives are an accent dot under the quest mark, and the followed quest's mark is larger." },
    } },
    { module = "Map", label = "Map, minimap and strips", items = {
      { text = "The minimap drawer takes late buttons, sorts them, closes on Escape and opens on the side with room." },
      { text = "Info strips fit their text, follow Text size, explain their numbers on hover, open their window on click and keep rates through a reload." },
      { text = "The clock follows the game's clock, the strip counts calendar invites, and the reputation bar names its standing and takes the XP bar's spot at the cap." },
    } },
    { module = "Chat", label = "Chat", items = {
      { text = "Channel tags are numbered, Copy works on the shown tab, and bare and guild links are clickable." },
      { text = "The chat filter card says what it caught, and watch words match in any order and are marked." },
      { text = "A summon that comes in a fight is taken when it ends, declines give one line per sender, and Hide the red error line keeps the four errors you must act on." },
    } },
    { module = "Bags", label = "Bags and town", items = {
      { text = "Bank search finds more words, bags show the Junk value, and an item can leave its group." },
      { text = "Mail scrolls with days left on every letter, the auction scan counts down, and deals survive a trip to the mailbox." },
      { text = "The Keep stocked window, the Train all count and the travel bar spot are clearer." },
    } },
    { module = "Other", label = "Safety and tools", items = {
      { text = "About 170 bug fixes from two sweeps across combat, group, quests, map, chat, bags, merchant, mail, auction and setup." },
    } },
  } },
  { version = "0.7.2", groups = {
    { module = "Windows", label = "Look and windows", items = {
      { text = "Window buttons (close, minimize, maximize, back) show only their mark at rest; under the mouse a grey rounded tile appears and the close cross turns vermilion." },
      { text = "The world map's breadcrumbs and their arrows are one control, the inbox Prev and Next captions sit clear of their arrows, and the Spellbook's category icons fill their tiles." },
      { text = "The character pane's tabs, fold chevrons and rows take the theme, reputation rows read their state once the game has filled them, and the Settings window's Graphics box sits under its tabs with centred tab labels." },
      { text = "The social window shows status in words with the presence dot centred on the name." },
    } },
    { module = "Chat", label = "Chat", items = {
      { text = "Chat tabs sit over the panel in the tab bar, after the game's own dock layout." },
      { text = "Chat polish: the frame, tabs, edit box, text fade, find box and bubbles; the edit box sits under the panel with a rail in the channel's colour." },
      { text = "The Combat Log's filter strip sits in a band under the bar, and the copy box and the find box never stack." },
    } },
    { module = "UnitFrames", label = "Unit frames and HUD", items = {
      { text = "A grey X and a grey nameplate bar mark mobs another player has tagged; mobs you tagged keep the green check.", page = "unitframes", row = "Tag mark on your target" },
      { text = "Scaled action bars touch in the bottom stack, and in Edit Mode the handles keep a dialog's layer and bars stack on whole pixels." },
    } },
    { module = "Map", label = "Map and minimap", items = {
      { text = "On a round minimap, quest marks, the zone name and the rim buttons stay on the map." },
      { text = "With OpenMap loaded, Vanguard's map extras step aside: no cursor spot on the coordinates line and no quest-start pins. The Map page says so." },
    } },
    { module = "Other", label = "Safety and tools", items = {
      { text = "A window drag held as a fight starts ends before the lockdown, popups keep their own layout, Forever's addon list is dressed, and the social side windows are fixed." },
      { text = "Profiles: a backup never overwrites another character's profile, swapping back to a spec with no profile undoes the staged switch, and a settings restore reads its backup the way an import does." },
      { text = "Hiding the red error line keeps the yellow info lines, and an options search hit marks its row when the window opens again.", page = "windows", row = "Hide the red error line" },
    } },
  } },
  { version = "0.7.1", groups = {
    { module = "Chat", label = "Chat", items = {
      { text = "The chat window is one rounded panel with a tab bar, tabs you can always see and its side buttons stacked.", page = "chat", row = "Keep chat tabs visible" },
    } },
    { module = "UnitFrames", label = "Unit frames and HUD", items = {
      { text = "Your cast bar moves up with the action bars instead of sitting under them." },
      { text = "The Versus deck rounds its corners instead of cutting them." },
      { text = "A green check marks mobs you have tagged, on nameplates and unit frames.", page = "unitframes", row = "Tag mark on your target" },
      { text = "In Edit Mode the window sits over the handles, bars line up with no gap and the default spots are tidier." },
    } },
    { module = "Quests", label = "Questing", items = {
      { text = "The quest arrow sits centred at the top of the screen by default." },
    } },
    { module = "Windows", label = "Look and windows", items = {
      { text = "More of the game's art is in the Vanguard look: the world map and its quest panel, the Settings window's Graphics section and its language and microphone rows, and the arrows on dropdowns and steppers." },
      { text = "The calendar's today marker fits its cell, the guild list shows the selected guild's banner, Legacy keeps its challenge icons, and the professions skill bar stays inside its box." },
      { text = "The group finder's search box no longer overlaps its button, and the setup wizard's choices rest flat with the picked one on the selected rail." },
    } },
    { module = "Bags", label = "Bags and town", items = {
      { text = "The Find mail panel closes with the mailbox, and you can add and remove presets from it." },
      { text = "The bags' Filter and Groups buttons fit their labels." },
    } },
    { module = "Other", label = "Safety and tools", items = {
      { text = "Escape closes the meter's spell panel and the Instance prep card." },
      { text = "The Cooldown Manager glow never reads an aura the game hides.", page = "cooldowns", row = "Glow a buff near its end" },
      { text = "Your own name counts as you when it carries a realm other than the realm's name, in chat watch, the chat filter and the roll tracker." },
      { text = "/vg probe never makes a call the game restricts." },
    } },
  } },
  { version = "0.7.0", groups = {
    { module = "Quests", label = "Questing", items = {
      { text = "An on-screen arrow points to the nearest quest objective, and on to a quest on another map." },
      { text = "Quest spots show on the minimap, quest mobs get a mark on their nameplate, and the quest log shows XP to your next level." },
      { text = "Quests can be tracked automatically, shared quests can be accepted from your group (off by default), and quest history is kept for your whole account." },
      { text = "In the quest log, Ctrl-click marks quests and Abandon takes all the marked ones." },
      { text = "The map click can turn the arrow on, with a recent list and a Clear button; the quest log shows objectives as rows with a count and progress bar." },
    } },
    { module = "Chat", label = "Chat", items = {
      { text = "Chat windows keep their lines across reloads and logins." },
      { text = "Gold selling, boosting, recruiting and repeated lines go to a Filtered tab instead of your chat." },
      { text = "A choice of chat window size, a bigger default window, a softer backdrop and readable tabs." },
      { text = "Chat has a Find button and Find in chat over the open windows and saved history, and the Chat page lets you pick, make, rename and close tabs and choose what each shows, plus window size, lock and floating windows." },
      { text = "Chat tabs wear the theme's tab look and the alert glow takes the accent colour." },
    } },
    { module = "Bags", label = "Bags and town", items = {
      { text = "You can make your own categories in the combined bag." },
      { text = "The merchant window has a sell list, Sell all of one item, and Stack and Max buying; mail has Take all and Return all." },
      { text = "/vg alts shows an overview of your characters, also on the Game windows page." },
      { text = "The auction house tabs and panels are in the Vanguard look, and a failing part no longer stops the rest." },
      { text = "Bags get search words, deposit to the bank, and Filter and Groups buttons on the search row." },
      { text = "The merchant sell list is safer (junk, stock), the mail Take button never takes pay-on-delivery mail, and mail runs re-check the whole mail." },
    } },
    { module = "UnitFrames", label = "Unit frames and HUD", items = {
      { text = "A Versus deck joins the player and target frames, with shield corners on unit frames and cast bars." },
      { text = "Calm HUD dims your frames out of combat, and a low-health screen-edge vignette warns you in a fight." },
      { text = "A cursor ring and an interrupt-ready mark on cast bars; an eating, drinking and missing-buff chip on your frame." },
      { text = "/vg graphics checks your computer, screen and frame rate and suggests settings; /vg graphics apply sets them and undo puts them back." },
      { text = "Raid frames show three indicator icons from the game's aura filters." },
    } },
    { module = "Cooldowns", label = "Cooldown Manager", items = {
      { text = "The Cooldowns page has the Cooldown Manager's settings and a setup wizard, and key text shows on its icons." },
    } },
    { module = "Rolls", label = "Rolls, gear and info", items = {
      { text = "The roll tracker reads the loot list from Forever's encounter loot history." },
      { text = "The info strip shows ammo when the game says your ranged weapon needs it." },
      { text = "The character sheet shows item level and missing-enchant marks, and /vg gear lists them; /vg pets and the stable master line read the game's pet stable." },
      { text = "The game rules show in /vg realm, with a note when a rules change moves your saved-data key; the TOC lists the 12.1.5 build and beta data can be cleared on request." },
    } },
    { module = "Windows", label = "Look and windows", items = {
      { text = "Many more game windows are in the Vanguard look: the spellbook, guild, social, map, group finder, Legacy, calendar, Edit Mode, keybindings and the Lua error window." },
      { text = "One selected look and one press state for rows, tabs, sliders, scroll bars and buttons across the options and game windows; buttons light only while the mouse is over them." },
      { text = "The game's remaining arrow art is skinned, and /vg errors opens a copy window." },
      { text = "A Classic look: a flat panel under each action bar and a round minimap option." },
      { text = "The options window reads better and scales: reload tags, a searchable settings list, a page reset and grouped Modules; the setup has Larger text and readability switches." },
      { text = "Safer colours keep dispel types apart (on with the game's colour-blind mode), and dispel badges show a corner mark per type." },
    } },
    { module = "Other", label = "Safety and tools", items = {
      { text = "Saved data is size-checked: Vanguard trims the oldest price data if the game says the file is too large." },
      { text = "/vg perf reads the game's addon profiler, and /vg perf slow names Vanguard's slowest handlers; /vg mem reads memory after a garbage collection." },
      { text = "/vg probe runs a batch of checks and /vg prep buffs checks the buff names, for reporting back what Forever does." },
      { text = "When another addon (an all-in-one suite's unit frame, action bar, nameplate or raid frame parts) does a job a Vanguard module does, chat says so once." },
      { text = "Chat filters skip hidden text, saved-click-cast Import checks the whole string first, and a Quiet module can silence invite declines, battleground release, error and zone text and camera zoom." },
      { text = "Vanguard asks about leading all-in-one suites and auction addons when they do the same job." },
      { text = "The Vanguard meter gains each line's share of the total, kinds and segments, a spell panel, a chat report, a death recap link on the Deaths view, Report and Reset buttons and a width setting." },
      { text = "Slash and auction input is parsed more strictly, a stuck window drag ends cleanly, and a Forever build is recognised through the game's ruleset call." },
    } },
  } },
  { version = "0.6.0", groups = {
    { module = "Nameplates", label = "Nameplates", items = {
      { text = "Enemies get nameplates: the game ships its enemy plates off, so Vanguard turns them on once; the Nameplates page now has the game's Enemy, Friendly players' and Friendly NPCs' nameplate switches, and /vg plates says what the game's plate settings are.", page = "nameplates", row = "Enemy nameplates (the game's setting, the V key)" },
    } },
    { module = "Nameplates", label = "Nameplates: quest marks", items = {
      { text = "The gold quest ! on a nameplate now also shows for units whose tooltip lists one of your quests, and follows your quest progress within a moment.", page = "nameplates", row = "A gold ! by units your quests need" },
    } },
    { module = "CooldownGaps", label = "Cooldown gaps", items = {
      { text = "A new row of icons for what the game's Cooldown Manager misses: on-use trinkets, items and spells you choose with /vg gaps add and /vg gaps spell add, your pet's abilities and totems; a switch also draws the Cooldown Manager's essential and utility cooldowns there in the Vanguard look.", page = "cooldowns", row = "Gaps row", off = true },
    } },
    { module = "SpellRanks", label = "Spell ranks", items = {
      { text = "Chat can say when a bar button holds an older rank of a spell you know better; /vg ranks lists them and /vg ranks swap puts the newest rank there, out of combat.", page = "town", row = "Notice older spell ranks on bar buttons (/vg ranks)", off = true },
      { text = "Trainers you visit are remembered: /vg trainers next lists what comes in the next levels and where to learn it, and a level-up says so too.", page = "town", row = "Remember what trainers teach (/vg trainers)", off = true },
    } },
    { module = "InstancePrep", label = "Instance prep", items = {
      { text = "A dungeon card on the checklist shows the dungeon's level range, your own quests for it and the keys you carry, at the door and with /vg prep.", page = "town", row = "Dungeon card: level range, your dungeon quests and keys on the checklist", off = true },
    } },
    { module = "Windows", label = "Game windows", items = {
      { text = "The spellbook gets the flat Vanguard panel, like the other game windows.", page = "windows", row = "Character, merchant, quest, loot and other windows" },
    } },
    { module = "CooldownGlow", label = "Cooldown Manager glow", items = {
      { text = "A Cooldown Manager buff icon can glow when its aura is in its last 30 % (you choose the share), for spells the game doesn't flag itself.", page = "cooldowns", row = "Glow a buff near its end", off = true },
    } },
    { module = "CooldownKeys", label = "Cooldown Manager keys", items = {
      { text = "A Cooldown Manager icon can show the key you press for its spell, read from Vanguard's action bars.", page = "cooldowns", row = "Key text on the manager's icons", off = true },
    } },
    { module = "RaidFrames", label = "Raid frames", items = {
      { text = "A raid tile width the choices don't list shows its value on the Width row.", page = "raid", row = "Width" },
      { text = "A raid of 25 or 40 now starts at the left of your character, its groups stacked as rows, where healers keep it; a party or a raid of 10 stays over your player frame. Frames you already moved stay where they are, and Stack big raids at the left turns it off.", page = "raid", row = "Stack big raids at the left (more than 10 players)" },
    } },
    { module = "AuctionHelper", label = "Auction helper", items = {
      { text = "The auction house tabs are now called Lists and Posting, and are sized to their names.", page = "town", row = "Lists and Posting tabs on the auction house" },
      { text = "Posting shows a step guide (Item, Price, Post, Listed) with a line saying what to do next, and a price the game asks you to confirm is confirmed with a second click." },
      { text = "Clicking an item in your bags while Posting is open keeps you on Posting instead of switching to the game's Sell page." },
    } },
    { module = "MenuStrip", label = "Menu bar", items = {
      { text = "A menu bar button takes your click while the game's new indicator is showing above it." },
    } },
    { module = "Situations", label = "Situations", items = {
      { text = "While you record a situation, a banner says which one you are editing and what it changes, with a button to stop and save." },
    } },
    { label = "Profiles", items = {
      { text = "If the game loses your saved settings, Vanguard says so and offers to restore them from a backup it keeps." },
      { text = "Presets: Vanguard's Healer, Damage and Tank, and any an addon offers, apply from the Profiles page (or /vg preset) after a question and a backup. Addons can also open the options window on a page.", page = "profiles", row = "Apply Healer" },
      { text = "A profile can be exported in parts, such as layout only or one module, and imported without touching the rest.", page = "profiles", row = "Choose what to export" },
    } },
    { label = "Moving frames", items = {
      { text = "A frame can be anchored to another frame, and a bar can match another frame's width or height. Exit without saving puts everything back as it was." },
    } },
    { module = "QuestHistory", label = "Quest history", items = {
      { text = "Your quest windows remember, for the whole account, which character turned in each quest: \"Done on Thrall-Forever · 3 days ago\" under the quest in the dialog and the log, and /vg quests history lists the latest turn-ins.", page = "quests", row = "Remember which character finished each quest (\"Done on Thrall-Realm\")" },
    } },
    { module = "QuestGuide", label = "Quest guidance", items = {
      { text = "Quest-start pins on the world map, from the game's own quest data. Shift-click a quest in the tracker to point the arrow at its next step.", page = "quests", row = "Quest-start pins on the world map" },
    } },
    { module = "CraftQueue", label = "Craft queue", items = {
      { text = "A craft queue for your professions (/vg craft): queue the recipe on display, open the next one, raise Keep stocked to fit, see profession cooldowns across your characters and rank the recipes that pay best. Nothing is crafted or bought for you.", page = "town", row = "Craft queue, profession cooldowns and recipe ranking (/vg craft)", off = true },
    } },
    { module = "MailTools", label = "Mail tools", items = {
      { text = "A panel beside the mail window searches and filters your inbox, and presets fill the Send Mail tab for your alts (/vg mail). You click Take and Send yourself.", page = "town", row = "Search the inbox and send-to-alt presets beside the mail window (/vg mail)", off = true },
    } },
    { module = "GroupBoard", label = "Group board", items = {
      { text = "A group board (/vg lfg) lists looking-for-more and looking-for-group posts from chat by dungeon, role and level. A click opens a whisper you send yourself.", page = "chat", row = "Open the group board" },
    } },
    { module = "OfficerLoot", label = "Officer loot tools", items = {
      { text = "A soft-reserve list (/vg loot) flags a roll on a reserved item in the roll tracker, and a roster panel lists the group by role. Kept on your character and shared by hand into the chat box; nothing is synced or sent for you.", page = "tools", row = "Turn on the soft-reserve list", off = true },
    } },
    { module = "InstancePrep", label = "Instance prep", items = {
      { text = "Buff checks add a flask, food buff, weapon oil and raid buff rows to the ready-check card. They start off.", page = "town", row = "Buff checks on the card: flask, food, oil or poison, raid buffs", off = true },
    } },
    { module = "GroupThreat", label = "Group threat", items = {
      { text = "A panel lists who in your group has the most threat on your target. It starts off, and hides itself while the game hides threat values.", page = "unitframes", row = "Group threat panel: who has the most threat on your target", off = true },
    } },
    { module = "Coexist", label = "Other addons", items = {
      { text = "When another addon does a job a Vanguard module also does, chat says so once and the Modules page lets you pick which one does it." },
    } },
    { module = "FightHistory", label = "Fight history", items = {
      { text = "/vg recap shows the last fight's interrupts, dispels, damage taken and deaths from the game's damage meter, and sends them to a channel on request. A recap in your own chat after each fight is off until you switch it on.", page = "tools", row = "Recap in chat after each fight: interrupts, dispels, damage taken, deaths (/vg recap)", off = true },
    } },
    { module = "Meter", label = "Vanguard meter", items = {
      { text = "A damage and healing meter in the Vanguard look (/vg meter): the top lines of the game's own meter as class-colored bars, per second, in combat too. Off until you switch it on; the game's own meter stays until you turn it off in the game's settings.", page = "tools", row = "Vanguard's own damage and healing meter: the top lines of the game's meter (/vg meter)", off = true },
    } },
    { module = "Errands", label = "Errands", items = {
      { text = "A boat and zeppelin timer, off until you switch it on, learns each ride's time and counts down the next one.", page = "town", row = "Boat and zeppelin timer", off = true },
    } },
    { label = "Setup", items = {
      { text = "The setup wizard sits above the frame handles on its last step, and its title and step are centred.", page = "general", row = "Run setup" },
      { text = "Setup's Healing and Damage and tanking layouts now set the raid frame, raid aura and nameplate settings of the Healer and Damage presets, so the two look different; the presets carry raid auras and raid healing too.", page = "general", row = "Run setup" },
    } },
    { label = "Theme", items = {
      { text = "Three new looks: High contrast (opaque panels, white text, a thicker accent ring), Vellum and ink (a warm dark with cream text) and Classic look (dark leather and bronze with gold-cream text). Slate and brass stays the default.", page = "general", row = "Theme variant", off = true },
      { text = "Four more looks: Midnight (cold navy-black, ice-blue text), Obsidian (neutral charcoal, light grey text, a silver edge), Moss (dark forest green, pale sage text) and Ash and ember (smoky grey, a rust edge, warm grey text).", page = "general", row = "Theme variant", off = true },
      { text = "Rounded corners on every theme: General → Look → Corners (or /vg corners rounded) rounds the corners of windows, frames, tooltips and buttons by four pixels. Square stays the default.", page = "general", row = "Corners", off = true },
      { text = "A round minimap: Map → Minimap shape (reload) sets Square, Round or Follow the theme; the Classic look variant makes it round on Follow the theme. The disc, its bronze outline and the buttons on its rim are drawn by Vanguard.", page = "map", row = "Minimap shape", off = true },
      { text = "A panel under each action bar: Action bars → Bar backing sets Follow the theme, Always or Never; Classic look puts a flat bronze-edged panel behind every bar, at once.", page = "actionbars", row = "Bar backing", off = true },
    } },
    { label = "Window ornaments", items = {
      { text = "A thin brass rule under the options window's header and corner brackets on setup and the quest log.", page = "general", row = "Window ornaments", off = true },
    } },
    { label = "Sharper icons", items = {
      { text = "/vg icons draws the menu strip icons at the size they show at (16, 20, 24 or 32 px) instead of scaling one image, for even strokes. It takes effect after a /reload.", off = true },
    } },
    { label = "Theme tests", items = {
      { text = "Two switches for side-by-side tests: /vg slug draws world text with the game's smooth-scaling font flag, and /vg framebuffer stops inner borders showing through a window as it fades.", off = true },
    } },
    { module = "QuestTracker", label = "Quest tracker and log", items = {
      { text = "The quest tracker ends with a line saying how much of the XP to level your quest log gives (\"Quests: 62% of the XP to level\"), and a quest you accept is watched at once.", page = "quests", row = "Under the quests, how much of the XP to level they give" },
      { text = "Each quest in Vanguard's quest log list shows the XP it gives at the right.", page = "quests", row = "Each quest's XP in the quest log list" },
      { text = "Quest automation can accept quests a party member shares with you.", page = "quests", row = "Accept quests a party member shares with you", off = true },
      { text = "Click +N more on the quest tracker to show your watched quests (up to 10) and Show fewer to fold it back; Vanguard remembers the choice across a reload; the tracker starts below the info strip and sits under the game's windows. Each quest shows the XP it gives." },
      { text = "In Vanguard's quest log, Track and Untrack redraw the button at once, Shift-click a quest to track it, and a reward card shows the item's tooltip when you hover it." },
      { text = "On the world map, a quest zone header loses the game's yellow bar for a gold chevron." },
    } },
    { module = "Errands", label = "Trainer", items = {
      { text = "A Train all button on the trainer's window learns everything you can afford in one click and says what it cost." },
    } },
    { module = "Upgrades", label = "Gear upgrades", items = {
      { text = "A stat weights wizard (/vg weights wizard) has a slider and an exact-value box for every stat, so gear and auction upgrades are judged the way you value your stats.", page = "town", row = "Set up stat weights" },
    } },
    { module = "InstancePrep", label = "Wanted amounts", items = {
      { text = "A short window (/vg prep setup) sets how many food, bandages, potions and ammo or shards to carry, with Use suggested for your level.", page = "town", row = "Set wanted amounts..." },
    } },
    { module = "Nameplates", label = "Nameplates", items = {
      { text = "The Nameplates page has the game's Enemy and Friendly nameplate switches, and enemy plates are on by default. Vanguard dresses both alike; /vg plates says how many it drew and what the game's plate settings are." },
    } },
    { module = "ClickCast", label = "Click casting", items = {
      { text = "The spell picker and the Add key picker open above their click catcher and take your clicks." },
    } },
    { module = "Windows", label = "Windows and menus", items = {
      { text = "Drag a game window by an empty spot along its top edge, the calendar and 14 more included. Window buttons sit on a faint tile, and Escape closes the options window." },
      { text = "The info strip lists the day, date and time in two columns, with a calendar button and a labelled durability line. The options window's switches are larger, and the long Bars, map, chat page is five pages." },
    } },
    { label = "Memory", items = {
      { text = "The auction price history keeps 7 days per item instead of 30, a scan keeps the cheapest gear link per item, and old chat alerts are swept, so Vanguard holds less memory after a scan. /vg mem watches it." },
    } },
    { module = "Meter", label = "Meter fixes", items = {
      { text = "The Vanguard meter starts clear of the bags and menu bar, shows figures to two decimals and fills its top bar when the figure is under 1." },
    } },
    { label = "Errors", items = {
      { text = "An error in a hook on a game function, a button click or a timer is kept in /vg errors and doesn't stop the others." },
    } },
  } },
}
