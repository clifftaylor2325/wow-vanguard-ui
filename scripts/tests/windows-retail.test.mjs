// windows-retail: the game windows only Retail has, or draws another way (Modules/RetailWindows.lua), and the
// per-client frame lists of the shared Windows files: the real Vanguard Lua in the TEST-ONLY headless client made
// Retail, each window built by scripts/lib/wow-retail-windows.lua as Blizzard's Mainline XML has it.

import { expect, it } from "vitest";
import { RETAIL_CLIENT } from "../lib/lua-harness.mjs";
import { borderOf, expectErrors, INSIDES_LUA, loggedIn, setCombat, WINDOWS_ENV, windowState } from "./helpers.mjs";

// TEST-ONLY readers: __button(b) whether the theme made b a flat button, __box(b) whether a search box lost its art
// and kept its magnifier, __plate(b) whether a control tile went behind b, __card(b, icon, name) whether a category
// card lost its plate and ring, kept its icon, sits on an inset panel and has its name light.
const READERS = `${WINDOWS_ENV}${INSIDES_LUA}
  function __button(b) return ns.Theme.HoverParts(b) ~= nil end
  function __box(b) return __faded(b, b.searchIcon) and b.searchIcon.__alpha == 1 end
  function __plate(b) return select("#", b:GetRegions()) > 2 end
  function __card(b, icon, name) return __faded(b, icon) and icon:GetAlpha() == 1 and __sunk(b) and __looks(name, "name", "text") end
  function __well(f) return __faded(f) and f.NineSlice.__alpha == 0 and __sunk(f) end
  function __glyph(b) for _, r in ipairs({ b:GetRegions() }) do if r.__texture == ns.Theme.Icon("Minimize") then return "Minimize" end end end
  function __painted(f) for _, r in ipairs({ f:GetRegions() }) do if r.__texture ~= "TEST-ONLY-ART" and r.__kind == "Texture" and r.__alpha ~= 0 then return true end end return false end
`;

// A logged-in Retail addon with the readers and the named windows built before login.
const retail = (names = [], savedVariables = "") => loggedIn(READERS + names.map((n) => `__wfgRetailWindows.build("${n}")`).join("\n"),
  { client: RETAIL_CLIENT, savedVariables });

// A logged-in WoW Forever addon with the readers.
const forever = () => loggedIn(READERS);

it("windows-retail: the group finder takes the window skin, and its pages' wells, cards, buttons, dropdowns and boxes the theme", () => {
  const addon = retail(["PVEFrame"]);
  addon.eval("PVEFrame:Show()");
  expect(windowState(addon, "PVEFrame")).toMatchObject({ art: 0, nine: 0, portrait: 0, inset: true, panel: true, title: true });
  const state = addon.eval(`local list, make = LFGListFrame.SearchPanel, LFGListFrame.EntryCreation
    local card = GroupFinderFrame.groupButton1
    return { role = LFDParentFrameRoleBackground.__alpha, raidRole = RaidFinderFrameRoleBackground.__alpha,
      wells = __well(LFDParentFrameInset) and __well(RaidFinderFrameBottomInset) and __well(list.ResultsInset)
        and __well(LFGListFrame.CategorySelection.Inset) and __well(LFGListFrame.EntryCreation.Inset) and __well(LFGListFrame.NothingAvailable.Inset),
      card = __card(card, card.icon, card.name), buttons = __button(LFDQueueFrameFindGroupButton) and __button(make.ListGroupButton),
      dropdowns = __button(LFDQueueFrameTypeDropdown) and __button(list.FilterButton), plate = __plate(list.RefreshButton),
      search = __box(list.SearchBox), edit = __faded(make.Name), label = __looks(make.NameLabel, "label", "text"),
      titles = __looks(LFGListFrame.CategorySelection.Label, "heading", "text") and __looks(make.Label, "heading", "text") }`);
  expect(state).toEqual({ role: 0, raidRole: 0, wells: true, card: true, buttons: true, dropdowns: true, plate: true, search: true, edit: true, label: true, titles: true });
});

it("windows-retail: the Raid Finder's two stacked wells share their left and right edges (H66-a-22)", () => {
  // Live Blizzard_GroupFinder/Shared/RaidFinder.xml 57-68: RoleInset TOPLEFT 3,-26 BOTTOMRIGHT -6,-109 (on its TOPRIGHT); BottomInset TOPLEFT 2,-144, BOTTOMRIGHT -4,26.
  const addon = retail(["PVEFrame"]);
  addon.eval(`RaidFinderFrameBottomInset:SetPoint("TOPLEFT", PVEFrame, "TOPLEFT", 2, -144) RaidFinderFrameBottomInset:SetPoint("BOTTOMRIGHT", PVEFrame, "BOTTOMRIGHT", -4, 26)`);
  addon.eval("PVEFrame:Show()");
  expect(addon.eval(`local _, _, _, tx, ty = RaidFinderFrameBottomInset:GetPointByName("TOPLEFT") local _, _, _, bx, by = RaidFinderFrameBottomInset:GetPointByName("BOTTOMRIGHT") return { tx, ty, bx, by }`), "the lower well starts at 3 and ends at -6 like the role well, y as the game set it").toEqual([3, -144, -6, 26]);
});

it("windows-retail: the dungeon and raid finders' reward pages keep the game's parchment (their text is the game's dark quest text)", () => {
  const addon = retail(["PVEFrame"]);
  addon.eval("PVEFrame:Show()");
  expect(addon.eval("return { LFDQueueFrameBackground:GetAlpha(), RaidFinderQueueFrameBackground:GetAlpha() }")).toEqual([1, 1]);
});

it("windows-retail: the PvP tab is dressed when its part of the game loads, inside the group finder", () => {
  const addon = retail(["PVEFrame"]);
  addon.eval(`__wfgRetailWindows.build("PVPUIFrame") __wfgStub.fire("ADDON_LOADED", "Blizzard_PVPUI")`);
  const state = addon.eval(`local card = PVPQueueFrame.CategoryButton2
    return { card = __card(card, card.Icon, card.Name), wells = __well(PVPQueueFrame.HonorInset) and __well(HonorFrame.Inset) and __well(ConquestFrame.Inset),
      buttons = __button(HonorFrame.QueueButton) and __button(ConquestFrame.JoinButton), dropdown = __button(HonorFrame.TypeDropdown) }`);
  expect(state).toEqual({ card: true, wells: true, buttons: true, dropdown: true });
});

it("windows-retail: a category card's name keeps the theme font and its enabled or disabled colour after the game's SetFontObject (H47-14-1)", () => {
  const addon = retail(["PVEFrame"]);
  addon.eval(`__wfgRetailWindows.build("PVPUIFrame") __wfgStub.fire("ADDON_LOADED", "Blizzard_PVPUI")`);
  // Blizzard_PVPUI.lua PVPQueueFrame_SetCategoryButtonState: the font first, then SetEnabled.
  const game = (enabled) => addon.eval(`local b = PVPQueueFrame.CategoryButton2
    b.Name:SetFontObject(${enabled} and "GameFontNormalLarge" or "GameFontDisableLarge") b:SetEnabled(${enabled})
    return { __looks(b.Name, "name", "text"), __looks(b.Name, "name", "muted") }`);
  expect(game(false), "disabled: the muted tier").toEqual([false, true]);
  expect(game(true), "enabled again: the light text").toEqual([true, false]);
});

it("windows-retail: the premade groups' invite dialog takes the window skin and flat buttons, and keeps its role picture", () => {
  const addon = retail(["LFGListInviteDialog"]);
  addon.eval("LFGListInviteDialog:Show()");
  const state = addon.eval(`local f = LFGListInviteDialog
    local panel = 0 for _, r in ipairs({ __panelHost(f):GetRegions() }) do if r.__texture ~= "TEST-ONLY-ART" and r.__alpha ~= 0 then panel = panel + 1 end end
    return { role = f.RoleIcon:GetAlpha(), border = f.Border.__alpha, panel = panel > 0, errors = #ns.errors,
      buttons = __button(f.AcceptButton) and __button(f.DeclineButton) and __button(f.AcknowledgeButton) }`);
  expect(state, "the border faded, the role picture kept, a panel painted, the three buttons flat")
    .toEqual({ role: 1, border: 0, panel: true, errors: 0, buttons: true });
});

it("windows-retail: the Adventure Guide is dressed when it loads; its tabs are theme tabs and its pages keep the game's parchment and pictures", () => {
  const addon = retail();
  // Blizzard_FrameXML/Mainline/NavigationBar.lua NavBar_AddButton: makes one crumb button on the bar (the game's own makes it from a template).
  addon.eval(`function NavBar_AddButton(bar) local b = CreateFrame("Button", nil, bar) b.Art = b:CreateTexture() bar.navList = bar.navList or {} bar.navList[#bar.navList + 1] = b end
    __wfgRetailWindows.build("EncounterJournal") __wfgStub.fire("ADDON_LOADED", "Blizzard_EncounterJournal") EncounterJournal:Show()`);
  expect(windowState(addon, "EncounterJournal")).toMatchObject({ art: 0, nine: 0, panel: true, title: true });
  expect(borderOf(addon, "EncounterJournal.navBar"), "H66-a-18: the breadcrumb bar is a well, as the map's").toEqual(addon.eval('return { ns.Theme.RGB("softEdge") }'));
  expect(addon.eval(`local bar, other = EncounterJournal.navBar, CreateFrame("Frame", nil, UIParent)
    NavBar_AddButton(bar) NavBar_AddButton(other)
    return { __button(bar.navList[1]), __button(other.navList[1]) }`), "a crumb the game adds later is flat; another bar's is left alone").toEqual([true, false]);
  const state = addon.eval(`local ej = EncounterJournal
    return { wells = __well(ej.inset) and __faded(ej.navBar) and __sunk(ej.navBar), search = __box(ej.searchBox),
      dropdowns = __button(ej.instanceSelect.ExpansionDropdown) and __button(ej.encounter.info.difficulty),
      tab = ej.Tabs[1].Left.__alpha == 0 and ej.Tabs[3].Right.__alpha == 0,
      pages = { ej.instanceSelect.bg:GetAlpha(), ej.encounter.info.BG:GetAlpha() } }`);
  expect(state).toEqual({ wells: true, search: true, dropdowns: true, tab: true, pages: [1, 1] });
});

it("windows-retail: the friends window's Who tab: its list on a well, its column headers flat, its buttons, dropdown and search box themed", () => {
  const addon = retail(["FriendsFrame"]);
  addon.eval("FriendsFrame:Show()");
  const state = addon.eval(`local h = WhoFrameColumnHeader1
    return { well = __well(WhoFrameListInset), header = __faded(h) and __looks(h.Text, "small", "text2"),
      buttons = __button(WhoFrameWhoButton) and __button(WhoFrameAddFriendButton), dropdown = __button(WhoFrameDropdown), search = __box(WhoFrameEditBox),
      totals = __looks(WhoFrameTotals, "small", "text2") }`);
  expect(state).toEqual({ well: true, header: true, buttons: true, dropdown: true, search: true, totals: true });
});

it("windows-retail: the mainline character pane: its stats well, class picture, model backdrop and stat lines, as the game updates them", () => {
  const addon = retail(["CharacterFrame"]);
  addon.eval("CharacterFrame:Show()");
  const lineLit = `local l = CharacterStatsPane.statsFramePool.active[%] return l.Background.__alpha == 0 and l.Label.__textColor[1] == ns.Theme.RGB("text")`;
  const state = addon.eval(`local scene = CharacterModelScene
    scene.BackgroundOverlay:SetAlpha(0.8)
    return { well = __well(CharacterFrameInsetRight), picture = CharacterStatsPane.ClassBackground.__alpha,
      scene = __faded(scene) and __sunk(scene), overlay = scene.BackgroundOverlay.__alpha }`);
  expect(state).toEqual({ well: true, picture: 0, scene: true, overlay: 0 });
  expect(addon.eval(lineLit.replace("%", "1")), "the line the pane had").toBe(true);
  addon.eval("PaperDollFrame_UpdateStats()");
  expect(addon.eval(lineLit.replace("%", "2")), "a line the game's update made").toBe(true);
});

it("windows-retail: the stats well overlaps the window's well by one pixel instead of a 1 unit strip, out of combat (H66-a-R1)", () => {
  // Live Blizzard_UIPanels_Game/Mainline/CharacterFrame.xml 293-297: InsetRight TOPLEFT on the Inset's TOPRIGHT at x=1.
  const addon = retail(["CharacterFrame"]);
  addon.eval(`CharacterFrameInsetRight:SetPoint("TOPLEFT", CharacterFrame, "TOPRIGHT", 1, 0)`);
  addon.eval("CharacterFrame:Show()");
  // Reads the right inset anchor.
  const read = () => addon.eval(`local _, _, rp, x, y = CharacterFrameInsetRight:GetPointByName("TOPLEFT") return { rp, x == -ns.Theme.Pixel(CharacterFrameInsetRight), y }`);
  expect(read(), "the well starts one pixel inside the window's well, y as the game set it").toEqual(["TOPRIGHT", true, 0]);
  setCombat(addon, true);
  addon.eval(`CharacterFrameInsetRight:SetPoint("TOPLEFT", CharacterFrame, "TOPRIGHT", 1, 0) ns.GetModule("Windows").INSIDE.CharacterFrame()`);
  expect(read()[1], "in a fight the move waits").toBe(false);
  setCombat(addon, false);
  expect(read()[1], "and is made when the fight ends").toBe(true);
});

it("windows-retail: the paper doll's three sidebar tabs lose the game's bronze tab art, and the open side's tab is marked selected (H7-1-1)", () => {
  const addon = retail(["CharacterFrame"]);
  addon.eval("CharacterFrame:Show()");
  const tabs = `local out = {}
    for i = 1, 3 do local t = _G["PaperDollSidebarTab" .. i]
      out[i] = { t.TabBg:GetAlpha(), t.Hider:GetAlpha(), t.Highlight:GetAlpha(), t.Icon:GetAlpha(), ns.Theme.RowParts(t).fill:IsShown() } end
    return out`;
  expect(addon.eval(tabs), "tab, cover and highlight faded, the icon kept, the stats side (open) selected").toEqual([
    [0, 0, 0, 1, true], [0, 0, 0, 1, false], [0, 0, 0, 1, false]]);
  addon.eval(`local side = GetPaperDollSideBarFrame(2) GetPaperDollSideBarFrame(1):Hide() side:Show() PaperDollFrame_UpdateSidebarTabs()
    PaperDollSidebarTab3:Disable()`);
  expect(addon.eval(tabs).map((t) => t[4]), "the game's update moves the mark to the titles tab; a disabled tab is not marked").toEqual([false, true, false]);
  expect(addon.eval("return #ns.errors")).toBe(0);
  expect(forever().eval("return { PaperDollSidebarTab1 == nil, #ns.GetModule('Windows').SIDEBAR_TABS }"), "WoW Forever has no such list").toEqual([true, 0]);
});

it("windows-retail: the weapon slots' bronze end caps are faded in the character pane and the inspect window, the icon and overlays kept (H7-1-2)", () => {
  const addon = retail(["CharacterFrame"], "");
  addon.eval(`function __slot(prefix, name)
    local b = CreateFrame("Button", prefix .. name .. "Slot", UIParent)
    b.cap, b.icon, b.overlay = b:CreateTexture(nil, "BACKGROUND"), b:CreateTexture(nil, "BORDER"), b:CreateTexture(nil, "OVERLAY")
    for _, t in ipairs({ b.cap, b.icon, b.overlay }) do t:SetTexture("TEST-ONLY-ART") end
    return b
  end
  __caps = { __slot("Character", "MainHand"), __slot("Character", "Head"), __slot("Inspect", "SecondaryHand") }
  CharacterFrame:Show() InspectFrame = CreateFrame("Frame", "InspectFrame", UIParent) InspectFrame:Show()
  ns.GetModule("Windows").INSIDES.InspectFrame()`);
  addon.eval("CharacterFrame:Hide() CharacterFrame:Show()");
  const alphas = addon.eval("local out = {} for i, b in ipairs(__caps) do out[i] = { b.cap:GetAlpha(), b.icon:GetAlpha(), b.overlay:GetAlpha() } end return out");
  expect(alphas[0], "character main hand: the end cap faded, icon and overlay kept").toEqual([0, 1, 1]);
  expect(alphas[1], "a slot with no end caps keeps its background texture").toEqual([1, 1, 1]);
  expect(alphas[2], "inspect off hand: the same").toEqual([0, 1, 1]);
  expect(addon.eval("return #ns.errors")).toBe(0);
});

it("windows-retail: with the Retail windows' switch off the group finder stays the game's; the switch is on Retail's Game windows page only", () => {
  const off = retail(["PVEFrame"], "VanguardDB.profiles = { Default = { Windows = { finder = false } } }");
  off.eval("PVEFrame:Show()");
  expect(windowState(off, "PVEFrame").art, "the window's art stays").not.toBe(0);
  expect(off.eval("return __button(LFDQueueFrameFindGroupButton)"), "its buttons stay the game's").toBe(false);
  // The Game windows page's row labels.
  const labels = (addon) => addon.eval(`local out = {}
    for _, page in ipairs(ns.Options.PAGES) do if page.key == "windows" then for _, r in ipairs(page.rows()) do out[#out + 1] = r[2] end end end
    return out`);
  const label = "Group finder and PvP windows (reload)";
  expect(labels(off)).toContain(label);
  expect(labels(forever())).not.toContain(label);
});

it("windows-retail: WoW Forever never loads the Retail file: no group, default or parts of its own", () => {
  const addon = forever();
  const state = addon.eval(`local GW = ns.GetModule("Windows") local finder = false
    for _, g in ipairs(GW.GROUPS) do if g == "finder" then finder = true end end
    return { finder = finder, default = GW.defaults.finder == nil, parts = GW.RETAIL_PARTS == nil }`);
  expect(state).toEqual({ finder: false, default: true, parts: true });
  expect(addon.eval(`local R = ns.GetModule("Windows").REGISTERED
    return { R.LFGDungeonReadyDialog == nil, R.ClassTalentLoadoutCreateDialog == nil, R.HeroTalentsSelectionDialog == nil }`),
  "WoW Forever has no dungeon finder (Blizzard_GroupFinder skips the camelot game type) and hides the talent loadouts").toEqual([true, true, true]);
});

it("windows-retail: the dungeon finder's ready popup: both dialogs on a flat panel with a hide button, the proposal's buttons and gold texts themed, its pictures kept", () => {
  const addon = retail(["LFGDungeonReadyPopup"]);
  addon.eval("LFGDungeonReadyPopup:Show()");
  const state = addon.eval(`local d, s = LFGDungeonReadyDialog, LFGDungeonReadyStatus
    return { borders = { d.Border.__alpha, s.Border.__alpha }, panels = __painted(d) and __painted(s),
      hide = { __glyph(LFGDungeonReadyDialogCloseButton), __glyph(LFGDungeonReadyStatusCloseButton) },
      buttons = __button(LFGDungeonReadyDialogEnterDungeonButton) and __button(LFGDungeonReadyDialogLeaveQueueButton),
      kept = { d.background:GetAlpha(), LFGDungeonReadyDialogRoleIconTexture:GetAlpha(), LFGDungeonReadyStatusIndividualPlayer1Texture:GetAlpha() },
      faded = { d.bottomArt.__alpha, d.instanceInfo.underline.__alpha, __faded(d.randomInProgress) },
      texts = { __looks(d.label, "label", "text"), __looks(LFGDungeonReadyStatusLabel, "label", "text"), __looks(d.instanceInfo.name, "heading", "text"), __looks(LFGDungeonReadyDialogRoleLabel, "name", "text"),
        __looks(LFGDungeonReadyDialogYourRoleDescription, "small", "text2"), __looks(LFGDungeonReadyDialogRewardsFrameLabel, "small", "text2"),
        __looks(LFGDungeonReadyDialogRandomInProgressFrameStatusText, "label", "text") },
      errors = #ns.errors }`);
  expect(state).toEqual({ borders: [0, 0], panels: true, hide: ["Minimize", "Minimize"], buttons: true, kept: [1, 1, 1],
    faded: [0, 0, true], texts: [true, true, true, true, true, true, true], errors: 0 });
});

it("windows-retail: the talent loadout dialogs are dressed when the talents load: flat panel, title, buttons, name and import boxes, shared bars check box, light labels", () => {
  const addon = retail();
  addon.eval(`__wfgRetailWindows.build("ClassTalentLoadoutCreateDialog") __wfgStub.fire("ADDON_LOADED", "Blizzard_PlayerSpells")
    ClassTalentLoadoutCreateDialog:Show() ClassTalentLoadoutEditDialog:Show() ClassTalentLoadoutImportDialog:Show()`);
  const state = addon.eval(`local out = {}
    for _, name in ipairs({ "ClassTalentLoadoutCreateDialog", "ClassTalentLoadoutEditDialog", "ClassTalentLoadoutImportDialog" }) do
      local f = _G[name]
      out[#out + 1] = f.Border.__alpha == 0 and __painted(f) and __titled(f.Title) and __button(f.AcceptButton) and __button(f.CancelButton)
        and __faded(f.NameControl.EditBox) and __looks(f.NameControl.Label, "label", "text")
    end
    local edit, import = ClassTalentLoadoutEditDialog, ClassTalentLoadoutImportDialog.ImportControl
    return { dialogs = out, delete = __button(edit.DeleteButton), check = ns.Theme.CheckParts(edit.UsesSharedActionBars.CheckButton) ~= nil,
      shared = __looks(edit.UsesSharedActionBars.Label, "label", "text"), import = __faded(import.InputContainer) and __faded(import.InputContainer.EditBox),
      importLabel = __looks(import.Label, "label", "text"), errors = #ns.errors }`);
  expect(state).toEqual({ dialogs: [true, true, true], delete: true, check: true, shared: true, import: true, importLabel: true, errors: 0 });
});

it("windows-retail: the hero talent choice takes the window skin, its backdrop faded, and each choice's buttons and description the theme, its picture kept", () => {
  const addon = retail();
  addon.eval(`__wfgRetailWindows.build("HeroTalentsSelectionDialog") __wfgStub.fire("ADDON_LOADED", "Blizzard_PlayerSpells") HeroTalentsSelectionDialog:Show()`);
  expect(windowState(addon, "HeroTalentsSelectionDialog")).toMatchObject({ art: 0, nine: 0, panel: true, title: true });
  const state = addon.eval(`local out = {}
    for _, spec in ipairs(HeroTalentsSelectionDialog.SpecContentFramePool.active) do
      out[#out + 1] = __button(spec.ActivateButton) and __button(spec.ApplyChangesButton) and __looks(spec.Description, "label", "text") and spec.SpecImage:GetAlpha() == 1
    end
    return { specs = out, backdrop = HeroTalentsSelectionDialog.Background.__alpha }`);
  expect(state).toEqual({ specs: [true, true], backdrop: 0 });
  expect(addon.eval(`local f = HeroTalentsSelectionDialog f:ShowDialog() local spec = f.SpecContentFramePool.active[3]
    return __button(spec.ActivateButton) and __looks(spec.Description, "label", "text")`), "a choice the game adds while the dialog is open is dressed too").toBe(true);
});

it("windows-retail: each client's frame lists: Retail drags its group finder and the Adventure Guide, WoW Forever's lists are today's", () => {
  const read = `local GW = ns.GetModule("Windows")
    local function has(list, name) for _, n in ipairs(list) do if n == name then return true end end return false end
    return { finder = has(GW.MOVABLE, "PVEFrame"), guide = has(GW.MOVABLE, "EncounterJournal"), legacy = has(GW.MOVABLE, "LegacySystemFrame"),
      stable = has(GW.MOVABLE_TOP, "PetStableFrame"), hang = GW.MOVE_SIDE_HANG.CharacterFrame, pages = GW.MOVE_PAGES.LFGParentFrame ~= nil,
      tabs = has(GW.TAB_WINDOWS, "LFGParentFrame"), ranged = has(GW.SLOTS, "Ranged"), ammo = has(GW.EQUIP_SLOTS, "Ammo") }`;
  expect(retail().eval(read)).toEqual({ finder: true, guide: true, legacy: false, stable: false, pages: false, tabs: false, ranged: false, ammo: false });
  expect(forever().eval(read)).toEqual({ finder: false, guide: false, legacy: true, stable: true, hang: 64, pages: true, tabs: true, ranged: true, ammo: true });
});

it("windows-retail: a part this client draws another way is reported by its path, and the rest of the window is dressed", () => {
  const addon = retail(["PVEFrame"]);
  expectErrors("retail window LFDQueueFrameTypeDropdown: TEST-ONLY broken");
  addon.eval(`LFDQueueFrameTypeDropdown = { CreateTexture = function() error("TEST-ONLY broken", 0) end } PVEFrame:Show()`);
  expect(addon.eval("return __button(RaidFinderQueueFrameSelectionDropdown) and __button(LFDQueueFrameFindGroupButton)")).toBe(true);
});

it("windows-retail: a window the game keeps from addons is never hooked, and the encounter timeline's parts loading touch nothing", () => {
  const addon = retail();
  addon.eval(`__wfgRetailWindows.build("EncounterJournal") function EncounterJournal:IsForbidden() return true end
    __wfgStub.fire("ADDON_LOADED", "Blizzard_EncounterJournal")
    __wfgStub.fire("ADDON_LOADED", "Blizzard_EncounterTimeline") __wfgStub.fire("ADDON_LOADED", "Blizzard_EncounterWarnings")`);
  expect(addon.eval("return ns.FrameState('vgWindow')[EncounterJournal] == nil and EncounterJournal.inset.NineSlice.__alpha ~= 0")).toBe(true);
  expect(addon.eval("return #ns.errors")).toBe(0);
});

it("windows-retail: the group finder's raised shadows frame and the cards' hover plates are faded (H7-2-1, H7-3-1)", () => {
  const addon = retail(["PVEFrame"]);
  addon.eval(`__wfgRetailWindows.build("PVPUIFrame") __wfgStub.fire("ADDON_LOADED", "Blizzard_PVPUI") PVEFrame:Show()`);
  const state = addon.eval(`return { shadows = PVEFrame.shadows:GetAlpha(), group = GroupFinderFrame.groupButton1:GetHighlightTexture():GetAlpha(),
    pvp = PVPQueueFrame.CategoryButton2:GetHighlightTexture():GetAlpha() }`);
  expect(state, "the shadows frame and both kinds of card hover plate").toEqual({ shadows: 0, group: 0, pvp: 0 });
});

it("windows-retail: the open category card has an accent border, on the group finder and the PvP tab (H7-3-2)", () => {
  const addon = retail(["PVEFrame"]);
  addon.eval(`__wfgRetailWindows.build("PVPUIFrame")
    function GroupFinderFrame_SelectGroupButton(index) GroupFinderFrame.selectionIndex = index end
    function PVPQueueFrame_SelectButton(index) end
    GroupFinderFrame.selectionIndex = 2
    __wfgStub.fire("ADDON_LOADED", "Blizzard_PVPUI") PVEFrame:Show()`);
  const themeBorder = borderOf(addon, "GroupFinderFrame.groupButton1");
  // Whether a card's border differs from the first card's, which is the theme's while it is not the open one.
  const accent = (path) => { const c = borderOf(addon, path); return c !== undefined && c.join() !== themeBorder.join(); };
  expect([1, 2, 3].map((i) => accent(`GroupFinderFrame.groupButton${i}`)), "the card the game had open when the skin ran").toEqual([false, true, false]);
  addon.eval("GroupFinderFrame_SelectGroupButton(3)");
  expect([2, 3].map((i) => accent(`GroupFinderFrame.groupButton${i}`)), "then the one the player picks").toEqual([false, true]);
  addon.eval("PVPQueueFrame_SelectButton(2)");
  expect([1, 2, 3].map((i) => accent(`PVPQueueFrame.CategoryButton${i}`)), "the PvP tab's cards").toEqual([false, true, false]);
  addon.eval("PVPQueueFrame_SelectButton(2)");
  addon.slash("accent jade");
  expect(borderOf(addon, "PVPQueueFrame.CategoryButton2").slice(0, 3), "the open card follows a new accent (H27-6-1)").toEqual(addon.eval("return { ns.Theme.Accent() }"));
});

it("windows-retail: the conquest and Adventure Guide tooltips get the tooltip panel when their addons load (H27-5-2)", () => {
  const addon = retail(["PVEFrame"]);
  // Lua that makes a bare tooltip frame with a NineSlice.
  const tip = (name) => `local t = CreateFrame("Frame", "${name}", UIParent) t.NineSlice = CreateFrame("Frame", nil, t)`;
  addon.eval(`${tip("ConquestTooltip")} ${tip("EncounterJournalTooltip")}
    __wfgStub.fire("ADDON_LOADED", "Blizzard_PVPUI") __wfgStub.fire("ADDON_LOADED", "Blizzard_EncounterJournal")`);
  expect(addon.eval("return { ConquestTooltip.NineSlice.__alpha, EncounterJournalTooltip.NineSlice.__alpha, #ns.errors }"), "their game art is faded").toEqual([0, 0, 0]);
});

// The conquest tooltip is one of the game's layout frames (Blizzard_PVPUI.xml: TooltipBackdropTemplate, ResizeLayoutFrame),
// sized from every shown child and region it holds: a panel and shadow painted on it were measured too, so it came out a
// shadow's width too wide and too tall, laid out from Vanguard's values. Its panel goes on a backdrop of Vanguard's own.
it("windows-retail: the conquest tooltip holds nothing of Vanguard's, its tooltip panel on a backdrop that shows with it", () => {
  const addon = retail(["PVEFrame"]);
  addon.eval(`local t = CreateFrame("Frame", "ConquestTooltip", UIParent) t.NineSlice = CreateFrame("Frame", nil, t) t:Hide()
    __wfgStub.fire("ADDON_LOADED", "Blizzard_PVPUI") ConquestTooltip:Show()`);
  expect(addon.eval(`local t = ConquestTooltip
    local back = __panelHost(t)
    return { __vanguardPieces(t), back ~= t and back:GetParent() == UIParent, back.__points.TOPLEFT.rel == t, select("#", back:GetRegions()) > 0, back:IsShown(), t.NineSlice.__alpha, #ns.errors }`),
    "no Vanguard piece in the tooltip; the backdrop is UIParent's, on its corners, painted and shown; the game's border faded").toEqual([0, true, true, true, true, 0, 0]);
  addon.eval("ConquestTooltip:Hide()");
  expect(addon.eval("return __panelHost(ConquestTooltip):IsShown()"), "and the backdrop hides with it").toBe(false);
});

it("windows-retail: the Adventure Guide's first tab is moved out past the panel again each time the game anchors it (H7-4-1)", () => {
  const addon = retail();
  addon.eval(`__wfgRetailWindows.build("EncounterJournal") __wfgStub.fire("ADDON_LOADED", "Blizzard_EncounterJournal") EncounterJournal:Show()`);
  // The vertical offset of the first tab's anchor.
  const y = () => addon.eval("local _, _, _, _, y = EncounterJournal.Tabs[1]:GetPoint() return y");
  const first = y();
  expect(first, "moved out of the game's own 2").toBeLessThan(2);
  addon.eval("EncounterJournal:Hide() EncounterJournal:Show() EncounterJournal:Hide() EncounterJournal:Show()");
  expect(y(), "and again after the game's OnShow put it back").toBe(first);
});
