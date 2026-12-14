# Getting started with Vanguard

Vanguard is one addon that replaces a pile of them: unit frames, raid frames, action bars, bags, chat, nameplates, the map, quest tools, an auction helper and more, in one look. It is made for WoW Forever. This page is the short version for players; the [feature pages](features/) are the full description of what every part does. Vanguard also runs on Retail from the same download, with Retail's own windows and systems (Mythic+, delves, the Great Vault, housing, the warband bank); Retail support is new, and a few Forever-only parts, such as key setup, the talent planner and the swing timer, stay off there.

## Install

1. Download `Vanguard-<version>.zip` (CurseForge and Wago carry each release).
2. Unzip the `Vanguard` folder into your client's AddOns folder, `World of Warcraft/<client folder>/Interface/AddOns/`: your WoW Forever client's folder for Forever, `_retail_` for Retail. The same download serves both.
3. Start the game and make sure Vanguard is ticked on the character screen's AddOns list.

Updating from ForeverUI (before 0.4.0)? Settings don't carry over by themselves. Before updating, type `/fui export` in game and keep the string, then `/vg import` it after.

## First run

The first login opens the setup wizard: pick a layout (Centered for damage, tanking or healing, Versus deck, Like the game's, The keep or Standards, or Keep my current layout), your screen, a look, then the recommended settings (each step says what Vanguard recommends, and Use recommended takes them), then move things where you want them. Or click **Use recommended for my role** on the first page: it sets all of that for your role and screen in one click, shows what it changed, and Undo setup puts it back. Run it again any time with `/vg setup`.

- `/vg` opens the options window. Press Escape to close it.
- `/vg unlock` shows drag handles on every Vanguard frame; `/vg lock` saves them. Right-click the addons button by the minimap does the same.
- `/vg modules` lists the parts. Turn off anything you would rather another addon does: `/vg disable <module>` (most parts switch off at once; one that can't says `/reload to apply`).
- `/vg whatsnew` lists what changed in this version; click a line to open its setting.

## What Vanguard does on its own

- At a merchant it repairs with your own gold and sells your gray items. Both have a switch in the options (`/vg`).
- On a character's first login with the game's enemy nameplates off it asks once whether to turn them on, and the combined bags and Cooldown Manager switches follow Vanguard's Bars and bags and Cooldowns pages.
- Setup can change the game's UI scale, and `/vg graphics apply` changes graphics settings (`/vg graphics undo` puts them back).

These are settings of the game itself, so they stay when you disable Vanguard. To go back, change them in the game's own options (turning Vanguard's Bags module off puts your bag layout back). Key bindings that Vanguard's action bars set are saved with the game's bindings too, and the "Filtered" chat tab the chat filter makes can be closed from its tab menu.

## Removing Vanguard

Vanguard remembers a few of the game's settings from before it changed them, and it keeps that note in its own saved settings. So put those back first, while Vanguard is still on:

1. Put back what Vanguard changed in the game's settings:
   - If you have just run setup, press **Undo setup** on its last step, All set, before you close it. The settings setup changed go back, your UI scale too.
   - If you used `/vg graphics apply`, type `/vg graphics undo` (or press **Undo graphics** under General → Layout in `/vg`). Your graphics settings and UI scale go back.
   - Turn the Bags module off under `/vg` → Modules (or `/vg disable bags`). The game's combined bag goes back to how you had it.
   - Set **Furthest camera zoom** under `/vg` → Game windows to "The game's setting" (or turn the Quiet module off). Your own camera zoom comes back.
   - On WoW Forever, if you used key setup, press **Put everything back** on the Your keys tab of the Action bars page. The keys it set and the spells it moved go back.
2. Quit the game. It writes Vanguard's saved files as you log out, so change them only while it is closed.
3. Delete the `Vanguard` folder from `Interface/AddOns/` in your client's folder.
4. To drop your Vanguard settings too (you can skip this if you might come back), delete `Vanguard.lua` from `WTF/Account/<account>/SavedVariables/` (the account's settings and profiles) and from `WTF/Account/<account>/<realm>/<character>/SavedVariables/` for each character you played (that character's own file, with its chat history and a backup of its profile). Delete both: a character's file alone is enough for Vanguard to offer your old profile back if you install it again.

Some changes stay, because they are the game's own settings and the game keeps them:

- **UI scale and graphics settings**: change them in the game's Options → Graphics.
- **Key bindings** Vanguard's action bars or key setup set: change them in the game's key bindings, in its Options.
- **The "Filtered" chat tab**: close it from its tab menu.
- **The game's settings you changed through Vanguard** (enemy nameplates, the Cooldown Manager, chat timestamps, class-coloured names in chat): the V key turns enemy nameplates on and off, the Cooldown Manager is under Options → Gameplay Enhancements, and the chat settings are in the game's own options.

## If something goes wrong

- `/vg errors` lists anything Vanguard caught going wrong this session.
- `/vg report` prints one block to copy; paste it at vanguardui.com/feedback, or write the report in game with `/vg feedback`.
- `/vg status` says the version, profile, modules and what the client has.
- A number blank in a fight, or a change that waits for the fight to end, is usually the game's own rules for addons: [What WoW Forever hides](FOREVER-LIMITS.md) explains each one.

Vanguard is new and made by one person. If something looks wrong, `/vg feedback` writes the report for you; the README lists the [known issues](../README.md#known-issues).

Several newer parts start switched off (the Vanguard meter, craft queue, mail tools, boat timer and others). The What's new window and the options pages say which; turn them on under `/vg`.

## Where to read more

- [COMMANDS.md](COMMANDS.md): every `/vg` command, grouped by what it does.
- [CHANGELOG.md](CHANGELOG.md): what changed in each release.
- [README.md](../README.md): the overview, with a link to each feature page.
