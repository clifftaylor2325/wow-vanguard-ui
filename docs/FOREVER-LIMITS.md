# What WoW Forever hides, and what Vanguard does about it

WoW Forever runs on the game's 12.x client, and that client has rules for addons that the old game did not have. Some of them change what you see: a number goes blank in a fight, a frame waits before it moves, a Reload button asks for a click. This page says what each rule looks like in play and what Vanguard does about it. These are the game's rules for every addon, not a fault in your game.

`/vg status` lists which of the game's add-on restrictions are on right now (Combat, Encounter, ChallengeMode, PvPMatch, Map, Chat) and any of Vanguard's work that is waiting for a fight to end.

## Hidden numbers in fights

In instanced combat and boss encounters the game can hide values from addons: health, power, auras, threat, the damage meter's lines and more. An addon may hand such a value to a bar or a text to show, but it can't read it, compare it or add it up. Vanguard never reads a hidden value: it hands it on unread, or leaves the spot empty, and shows what the game lets it show:

- **Health and power text.** Where the numbers are hidden, the game's own formatting writes them: a frame set to Both shows the percent alone, and Missing shows the missing amount without its minus sign.
- **Raid frames.** The bars still fill and the missing-health text stays, because the game works out the number and Vanguard only shows it.
- **Auras.** Vanguard uses the game's own aura display where it has one, so icons, stacks, timers and debuff colours keep working while aura values are hidden. If the game refuses it, Vanguard switches to its own icons for the rest of the session and `/vg errors` says so.
- **Group threat.** The panel hides itself while the game hides threat values. Whether WoW Forever hides threat in every fight is not yet tested in the game, so the panel may show only out of combat there.
- **Vanguard meter.** A line the game hides is drawn blank rather than guessed, and a list it hides shows "No damage yet this fight" (or the matching line for the view). A spell panel opened in a fight may stay empty until the fight ends.
- **Cooldown gaps row.** Where the game hides a cooldown's numbers, the icon shows nothing rather than a guess.
- **Your last fight's DPS** in the strip under the minimap stays hidden where the game keeps it secret.
- **Instance prep's buff checks** read your buffs out of combat only, and make no row while the game hides aura values.

## Things that wait for the fight to end

In a fight the game locks the frames that cast or target when clicked (action bars, unit and raid frames and others) against changes from addons. This is the combat lockdown. Vanguard never changes one of those frames in a fight; it keeps most changes and makes them when the fight ends.

- **Options.** A module you switch on or off in a fight says "Applies after the fight" beside its name until the fight ends. A new raid frame size, sorting or group layout picked in a fight is applied when it ends.
- **Moving frames.** Move mode locks as a fight starts, and chat says "Frames locked for the fight. Try /vg unlock again after it."
- **Game windows.** A window you moved that holds secure buttons opens where the game puts it during a fight and goes back to your spot when the fight ends.
- **Things that won't start in a fight.** Some actions are refused rather than queued, and chat says why: key setup won't apply or put back keys, and a click on durability, free bag slots or gold in the minimap strip opens nothing until the fight is over.
- **The game menu.** In a fight the game doesn't let an addon close one of its windows, so after you click the Vanguard button the game menu stays up until you press Escape.

## Reloading

The WoW Forever client may not let an addon reload the interface by itself. So each Reload button Vanguard shows is covered by a secure button the game trusts, and your click on it runs `/reload`, as if you had typed it. That only works out of combat: on WoW Forever a click on Reload in a fight says to type `/reload` in chat instead. Only a mouse click reloads there, so on the reload question Tab stops at Later and Enter never reloads.

## Inside dungeons and raids

Inside instances the game keeps some things to itself:

- **Friendly players' nameplates.** The game draws them itself and keeps them from addons, so they keep the game's look there. The "Friendly players as names only (the game's setting)" switch on the Nameplates page makes them show only the name.
- **Chat bubbles.** The game keeps its own bubbles inside instances, so they keep the game's look there. Outside, Vanguard's bubble look applies.
- **Chat.** Where the game hides chat from addons (dungeons, raids, encounters), Vanguard doesn't read the lines: the chat filter lets them through, chat watch matches nothing and chat history doesn't keep them.
- **Messages between addons** are limited in instances, so the officer loot tools share the reserve list through chat you send yourself, never through the addon.
