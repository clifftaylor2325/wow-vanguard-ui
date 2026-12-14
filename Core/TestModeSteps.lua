-- The checklist steps Test mode watches (Core/TestMode.lua), by area, each with what a player does in ordinary play to
-- cover it. A step's witness sits in the code of the behaviour it is about (grep ns.Witness for its id).
-- scripts/tests/testmode.test.mjs holds that every id here is a docs/SMOKE-TEST.md step with a witness in the code,
-- and that every witness names an id here.

local _, ns = ...
local L = ns.L

-- The areas, as indexes of ns.TestMode.AREAS.
local FIGHTS, GROUPS, QUESTS, TOWN, AUCTION, TOOLS = 1, 2, 3, 4, 5, 6

ns.TestMode.Watch({
  { "7.2", FIGHTS, L["cast a spell that takes time to cast"] },
  { "7.3", FIGHTS, L["fight with enemy nameplates on"] },
  { "7.6", FIGHTS, L["end a fight with the Fight recap chat line on"] },
  { "3.3", FIGHTS, L["start a fight with the frames unlocked (/vg unlock)"] },
  { "6.1", GROUPS, L["join a party"] },
  { "6.2b", GROUPS, L["fight in a party or a raid"] },
  { "6.6", GROUPS, L["pull a mob in a party with the Group threat panel on"] },
  { "24.1", GROUPS, L["walk into a dungeon with Instance prep's dungeon card on"] },
  { "33.1164", GROUPS, L["type /vg probe party in a dungeon group"], whole = true },
  { "33.1223", GROUPS, L["type /vg probe inspect in a party"], whole = true },
  { "8.1", QUESTS, L["talk to a quest giver"] },
  { "8.3", QUESTS, L["open the quest log"] },
  { "8.4", QUESTS, L["watch more quests than the tracker has room for"] },
  { "8.4a", QUESTS, L["follow a quest with the quest arrow"] },
  { "9.1", TOWN, L["search your bags with Vanguard's search words (ilvl>20, boe)"] },
  { "9.2", TOWN, L["visit a merchant with gray items or worn gear"] },
  { "9.3", TOWN, L["press Train all at your class trainer"] },
  { "33.1162", TOWN, L["press Train what I use at your class trainer"] },
  { "22.1", TOWN, L["learn a new rank of a spell on your bars"] },
  { "33.1160", TOWN, L["open the Town run card (Town on the info strip)"] },
  { "33.1213", TOWN, L["gain a level, in a fight or out of one"] },
  { "33.1161", TOWN, L["point at an item that has a Best use line"] },
  { "33.1192", TOWN, L["point at a bag on the bag bar with Best use on"] },
  { "33.1215", TOWN, L["press Bank run at the bank with something on Keep stocked short in your bags"] },
  { "33.1219", TOWN, L["trade with another player, both of you putting in something"] },
  { "9.4", AUCTION, L["open the Search, Posting or Ledger page at the auction house"] },
  { "33.1173", AUCTION, L["press Refresh prices on the Posting page"] },
  { "33.1174", AUCTION, L["finish a Posting run"] },
  { "33.1182", AUCTION, L["buy the next listing with Keep buying"] },
  { "33.1186", AUCTION, L["open the auction house and read the Front desk"] },
  { "33.1187", AUCTION, L["open the auction ledger away from the house (/vg ah ledger)"] },
  { "33.1217", AUCTION, L["open Vendor finds at the auction house after visiting merchants with limited stock"] },
  { "1.5", TOOLS, L["stand still in a city or an inn for a minute, out of a fight"] },
  { "2.1", TOOLS, L["press Run the self-test on this tab, in a town"] },
  { "1.2b", TOOLS, L["log in after Vanguard updates (What's new)"] },
  { "12.1", TOOLS, L["open Vanguard from the game menu (Escape)"] },
  { "2.2", TOOLS, L["run setup to the end (General → Run setup)"] },
  { "3.1", TOOLS, L["unlock the frames (/vg unlock)"] },
  { "4.1", TOOLS, L["switch to another profile"] },
  { "4.2", TOOLS, L["try to import a broken profile string (/vg import)"] },
  { "4.3", TOOLS, L["export your profile (/vg export)"] },
  { "1.4", TOOLS, L["type /vg errors in a session with no errors"], whole = true },
  { "33.1159", TOOLS, L["type /vg errors after a reload, with entries in the bug log"] },
  { "33.1165", TOOLS, L["see a Vanguard notice, such as the Town run card"] },
  { "33.1166", TOOLS, L["type /vg notices"] },
  { "33.1167", TOOLS, L["click a /vg command in one of Vanguard's chat lines"] },
  { "33.1169", TOOLS, L["press Check my setup (General → Common problems)"] },
  { "33.1170", TOOLS, L["let a Safe try run out, or press Put back"] },
  { "33.1171", TOOLS, L["take a postcard (General → Layout)"] },
  { "33.1218", TOOLS, L["go away (/afk) and have someone whisper you"] },
})
