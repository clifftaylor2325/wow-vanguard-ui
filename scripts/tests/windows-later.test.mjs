// The game windows that load with their own part of the game (spellbook and talents, professions, inspect, guild
// bank, collections, achievements): the real Vanguard Lua in the TEST-ONLY headless client, each window a model of
// the Blizzard XML (Camelot over Mainline) with the parts its skin reaches.

import { expect, it } from "vitest";
import { expectErrors, INSIDES_LUA, isTok, loggedIn, setCombat, WINDOWS_ENV, windowState } from "./helpers.mjs";

// TEST-ONLY readers shared by the models below: __button(b) whether the theme painted a flat button on b, __arrow(b)
// whether it is a theme arrow button, __plate(b) whether a control tile was put behind a button that has no art of
// its own, __box(b) whether an edit box lost its art and kept its magnifier, __lit(fs, role, token) whether a font
// string takes the role and the colour.
const READERS_ENV = `${WINDOWS_ENV}${INSIDES_LUA}
  function __button(b) return ns.Theme.HoverParts(b) ~= nil end
  -- The shown theme "Down" pictures on a button: a dropdown with a chevron has one, not a chevron and a centred arrow.
  function __downArrows(b)
    local n = 0
    for _, r in ipairs({ b:GetRegions() }) do
      if r.__kind == "Texture" and type(r.__texture) == "string" and r.__texture:match("Down") and r:IsShown() and r:GetAlpha() > 0 then n = n + 1 end
    end
    return n
  end
  function __arrow(b) return ns.Theme.ArrowParts(b) ~= nil end
  function __plate(b) return select("#", b:GetRegions()) > 0 end
  function __box(b) return __faded(b, b.searchIcon) and b.searchIcon.__alpha == 1 end
  function __lit(fs, role, token) return __looks(fs, role, token) end
  function __mkbutton(parent, art) local b = CreateFrame("Button", nil, parent) if art then b[art] = __art(b) end return b end
  function __mkbox(parent) local b = CreateFrame("EditBox", nil, parent) __art(b) b.searchIcon = __art(b) return b end
  function __mkcheck(parent)
    local b = CreateFrame("CheckButton", nil, parent) __art(b) b.Text = __text(b, "label")
    return b
  end
  -- A ScrollBox as the game keeps it: its rows, ForEachFrame, and the acquire callbacks ScrollUtil registers.
  ScrollUtil = { AddAcquiredFrameCallback = function(box, cb, owner) table.insert(box.callbacks, function(row) cb(owner, row) end) end }
  function __list(parent)
    local box = CreateFrame("Frame", nil, parent)
    box.rows, box.callbacks = {}, {}
    function box:ForEachFrame(fn) for _, row in ipairs(self.rows) do fn(row) end end
    function box:Acquire(row) table.insert(self.rows, row) for _, cb in ipairs(self.callbacks) do cb(row) end return row end
    return box
  end
  function __mkpaging(parent)
    local p = CreateFrame("Frame", nil, parent)
    p.PrevPageButton, p.NextPageButton, p.PageText = __mkbutton(p, "Normal"), __mkbutton(p, "Normal"), __text(p, "1 / 3")
    return p
  end
`;

// TEST-ONLY spellbook and talents (Camelot Blizzard_PlayerSpellsFrame.xml, SpellBook/Blizzard_SpellBookFrame.xml,
// ClassTalents/Blizzard_ClassTalentsFrame.xml): the window, the book with its parchment, page area, search box,
// settings dropdown and paging controls, and the talent tree with its backdrop, effects and controls.
const SPELLS_ENV = `${READERS_ENV}
  local f = __window("PlayerSpellsFrame")
  local book = CreateFrame("Frame", nil, f) f.SpellBookFrame = book
  -- Interface/AddOns/Blizzard_PlayerSpells/Camelot/Blizzard_PlayerSpellsFrame.xml 52-60: the book hangs by its BOTTOMLEFT at 0,4 (the talents by BOTTOM at 0,4).
  book:SetPoint("BOTTOMLEFT", f, "BOTTOMLEFT", 0, 4)
  for _, key in ipairs({ "TopBar", "BookBGLeft", "BookBGRight", "Bookmark" }) do book[key] = __art(book) end
  book.PagedSpellsFrame = __well(nil, book) book.PagedSpellsFrame.PagingControls = __mkpaging(book.PagedSpellsFrame)
  book.SearchBox, book.SettingsDropdown = __mkbox(book), __mkbutton(book, "Icon")
  -- TEST-ONLY page contents: a section head (a plate and rule, a name) and spell entries (a smudged plate, a name, a rank line
  -- and the level an unlearned spell needs), made again as the game turns a page (DisplayViewsForCurrentPage, which PagedContentFrameBaseMixin runs on every page change and data change).
  local function mkEntry(parent)
    local e = CreateFrame("Frame", nil, parent)
    e.Backplate, e.Name, e.SubName, e.RequiredLevel = __art(e), __text(e, "Cure Disease"), __text(e, "Rank 1"), __text(e, "Level 14")
    return e
  end
  local head = CreateFrame("Frame", nil, book.PagedSpellsFrame) head.Plate, head.Rule, head.Text = __art(head), __art(head), __text(head, "Holy")
  local entry = mkEntry(book.PagedSpellsFrame) entry.Button = CreateFrame("Button", nil, entry) entry.Button.Icon, entry.Button.Border = __art(entry.Button), __art(entry.Button)
  -- TEST-ONLY state markers the game shows by turn on the button (SpellBookItemTemplate and FlyoutButtonTemplate keys).
  for _, key in ipairs(ns.GetModule("Windows").BOOK_MARKS) do entry.Button[key] = __art(entry.Button) end
  function book.PagedSpellsFrame:DisplayViewsForCurrentPage() book.late = mkEntry(book.PagedSpellsFrame) end
  local t = CreateFrame("Frame", nil, f) f.TalentsFrame = t
  for _, key in ipairs({ "Background", "ClassBackground", "BackgroundBorder", "DividerHorizontalLeft", "OverlayBackgroundMid" }) do t[key] = __art(t) end
  for _, key in ipairs(ns.GetModule("Windows").TALENT_FX) do t[key] = __art(t) end
  for _, key in ipairs({ "ApplyButton", "InspectCopyButton", "ResetButton", "UndoButton" }) do t[key] = __mkbutton(t) end
  t.ActiveSpec = CreateFrame("Frame", nil, t) t.ActiveSpec.ActivateButton = __mkbutton(t.ActiveSpec)
  t.SearchBox, t.SearchOptionsDropdown = __mkbox(t), __mkbutton(t, "Arrow")
  t.LoadSystem = CreateFrame("Frame", nil, t) t.LoadSystem.Dropdown = __mkbutton(t.LoadSystem, "Arrow")
  t.ClassCurrencyDisplay = CreateFrame("Frame", nil, t) t.ClassCurrencyDisplay.Border = __art(t.ClassCurrencyDisplay)
  -- TEST-ONLY reader of the spellbook and talents (see spellsState).
  function __spellsState()
    local fx = 0
    for _, key in ipairs(ns.GetModule("Windows").TALENT_FX) do if t[key]:GetAlpha() == 1 then fx = fx + 1 end end
    local backdrop = 0
    for _, key in ipairs({ "Background", "ClassBackground", "BackgroundBorder", "DividerHorizontalLeft", "OverlayBackgroundMid" }) do if t[key].__alpha == 0 then backdrop = backdrop + 1 end end
    local paged, paging = book.PagedSpellsFrame, book.PagedSpellsFrame.PagingControls
    local marks = 0
    for _, key in ipairs(ns.GetModule("Windows").BOOK_MARKS) do if entry.Button[key].__alpha ~= 0 then marks = marks + 1 end end
    local pages = { head = __faded(head) and __lit(head.Text, "heading", "text"), entry = entry.Backplate.__alpha == 0 and entry.Button.Border.__alpha == 0 and entry.Button.Icon.__alpha ~= 0 and entry.Button.Icon.__texCoord ~= nil and ns.Theme.PaintedCount() > 0 and __lit(entry.Name, "label", "text") and __lit(entry.SubName, "small", "muted") and __lit(entry.RequiredLevel, "small", "text2"),
      late = book.late == nil or (book.late.Backplate.__alpha == 0 and __lit(book.late.Name, "label", "text")) }
    return { pages = pages, marks = marks, parchment = __faded(book), paged = __faded(paged) and paged.NineSlice.__alpha == 0 and __sunk(paged), search = __box(book.SearchBox),
      settings = __button(book.SettingsDropdown) and book.SettingsDropdown.Icon.__alpha == 0, arrows = __arrow(paging.PrevPageButton) and __arrow(paging.NextPageButton),
      count = __lit(paging.PageText, "small", "text2"), fx = fx, backdrop = backdrop, tree = __sunk(t),
      buttons = __button(t.ApplyButton) and __button(t.InspectCopyButton) and __button(t.ActiveSpec.ActivateButton),
      icons = __plate(t.ResetButton) and __plate(t.UndoButton), talentSearch = __box(t.SearchBox),
      dropdowns = __button(t.SearchOptionsDropdown) and t.SearchOptionsDropdown.Arrow.__alpha == 0 and __button(t.LoadSystem.Dropdown) and t.LoadSystem.Dropdown.Arrow.__alpha == 0,
      currency = t.ClassCurrencyDisplay.Border.__alpha, painted = ns.Theme.PaintedCount(), errors = #ns.errors }
  end
`;
// The spellbook and talents' parts as the skin leaves them (see __spellsState).
const spellsState = (addon) => addon.eval("return __spellsState()");
it("R2.14 the spellbook and the talents: parchment faded to an inset, controls and arrows in the theme, the tree's effects kept", () => {
  const addon = loggedIn(SPELLS_ENV);
  addon.fire("ADDON_LOADED", "Blizzard_PlayerSpells");
  addon.eval("PlayerSpellsFrame:Show()");
  const first = spellsState(addon);
  expect(first, "book art faded, pages an inset, search box with its magnifier, settings arrow replaced, arrows and count themed").toMatchObject({
    parchment: true, paged: true, search: true, settings: true, arrows: true, count: true, errors: 0,
  });
  expect(first.marks, "the entry button's eleven state markers (flyout arrow, highlights, glyphs, lock, covers) are not faded").toBe(11);
  expect(first.pages, "the section head's plate and rule are faded and its name a light heading; an entry's plate is faded and its name and rank light").toEqual({ head: true, entry: true, late: true });
  addon.eval("PlayerSpellsFrame.SpellBookFrame.PagedSpellsFrame:DisplayViewsForCurrentPage()");
  expect([spellsState(addon).pages.late, addon.eval("return PlayerSpellsFrame.SpellBookFrame.late ~= nil")], "an entry the game makes when a page turns is dressed as soon as it has")
    .toEqual([true, true]);
  expect(first, "the tree's backdrop faded and sunk with its effects kept, five controls, the search box, two dropdowns with arrows, the currency plate faded").toMatchObject({
    fx: 10, backdrop: 5, tree: true, buttons: true, icons: true, talentSearch: true, dropdowns: true, currency: 0,
  });
  expect(windowState(addon, "PlayerSpellsFrame"), "and the window skin as ever").toMatchObject({ art: 0, panel: true, title: true });
  addon.eval("PlayerSpellsFrame:Hide() PlayerSpellsFrame:Show()");
  expect(spellsState(addon).painted, "a second show paints nothing new").toBe(first.painted);
});
it("the talent search's options arrow sits flush beside its box, its height, and stays there when the game places the box again", () => {
  const addon = loggedIn(SPELLS_ENV + `
    -- TEST-ONLY ClassTalentsFrameMixin:SetSearchBoxDefaultPosition (Camelot): the box at the tree's top right, the arrow 3 right and 2 down.
    local t = PlayerSpellsFrame.TalentsFrame
    t.SearchBox:SetHeight(28)
    function t:SetSearchBoxDefaultPosition() self.SearchOptionsDropdown:SetPoint("LEFT", self.SearchBox, "RIGHT", 3, -2) end
    t:SetSearchBoxDefaultPosition()`);
  addon.fire("ADDON_LOADED", "Blizzard_PlayerSpells");
  addon.eval("PlayerSpellsFrame:Show()");
  // The arrow's LEFT anchor (frame is the box, its point, x, y) and its height.
  const read = () => addon.eval(`local t = PlayerSpellsFrame.TalentsFrame local d = t.SearchOptionsDropdown local _, rel, rp, x, y = d:GetPointByName("LEFT")
    return { rel == t.SearchBox, rp, x, y, d:GetHeight() }`);
  expect(read(), "4 right of the box, centred on it, as tall").toEqual([true, "RIGHT", 4, 0, 28]);
  addon.eval("PlayerSpellsFrame.TalentsFrame:SetSearchBoxDefaultPosition()");
  expect(read(), "the game's own placing again is undone").toEqual([true, "RIGHT", 4, 0, 28]);
});

// H73-w-1: WoW Forever's gamepad interface hangs the talent search box on its face-button icon, which the XML hangs on
// the options arrow (Interface/AddOns/Blizzard_PlayerSpells/Blizzard_PlayerSpellsFrame.lua
// PlayerSpellsFrameMixin:InitializeGamepad; Camelot/ClassTalents/Blizzard_ClassTalentsFrame.xml SettingsTopFaceIcon).
// Hanging the arrow on the box then would close an anchor loop: the arrow keeps the game's place.
it("H73-w-1 under the gamepad interface the talent search's options arrow keeps the game's place, with no anchor loop", () => {
  const addon = loggedIn(SPELLS_ENV + `
    local t = PlayerSpellsFrame.TalentsFrame
    t.SearchBox:SetHeight(28)
    t.SettingsTopFaceIcon = CreateFrame("Frame", nil, t)
    t.SettingsTopFaceIcon:SetPoint("RIGHT", t.SearchOptionsDropdown, "LEFT", 0, 1)
    function t:SetSearchBoxDefaultPosition()
      self.SearchBox:SetPoint("BOTTOMRIGHT", self.BackgroundBorder, "TOPRIGHT", -32, 4)
      self.SearchOptionsDropdown:SetPoint("LEFT", self.SearchBox, "RIGHT", 3, -2)
    end
    t:SetSearchBoxDefaultPosition()
    t.SearchOptionsDropdown:ClearAllPoints()
    t.SearchOptionsDropdown:SetPoint("BOTTOMRIGHT", t.BackgroundBorder, "TOPRIGHT", -5, 4)
    t.SearchBox:ClearAllPoints()
    t.SearchBox:SetPoint("RIGHT", t.SettingsTopFaceIcon, "LEFT", -10, 0)`);
  addon.fire("ADDON_LOADED", "Blizzard_PlayerSpells");
  addon.eval("PlayerSpellsFrame:Show()");
  // The arrow's anchor count, first point, whether it hangs on the tree's border, and the errors logged.
  const read = () => addon.eval(`local t = PlayerSpellsFrame.TalentsFrame local d = t.SearchOptionsDropdown
    local p, rel = d:GetPoint(1) return { d:GetNumPoints(), p, rel == t.BackgroundBorder, #ns.errors }`);
  expect(read(), "the arrow keeps the game's one anchor, no error").toEqual([1, "BOTTOMRIGHT", true, 0]);
  addon.eval("PlayerSpellsFrame:Hide() PlayerSpellsFrame:Show()");
  expect(read(), "and again on the next open").toEqual([1, "BOTTOMRIGHT", true, 0]);
});
it("H66-a-R3 the spellbook is centred in the window like the talents, once, out of combat", () => {
  const addon = loggedIn(`${SPELLS_ENV} __wfgStub.inCombat = true`);
  addon.fire("ADDON_LOADED", "Blizzard_PlayerSpells");
  addon.eval("PlayerSpellsFrame:Show()");
  // The book's anchors: how many, whether the corner is still there, and the bottom anchor's frame, point and offsets ("none" without it).
  const read = () => addon.eval(`local b = PlayerSpellsFrame.SpellBookFrame local p, rel, rp, x, y = b:GetPointByName("BOTTOM")
    return { b:GetNumPoints(), b:GetPointByName("BOTTOMLEFT") ~= nil, p and (rel == PlayerSpellsFrame and rp .. " " .. x .. " " .. y) or "none" }`);
  expect(read(), "in a fight the book waits where the game hung it").toEqual([1, true, "none"]);
  setCombat(addon, false);
  expect(read(), "after it the book hangs by its bottom, 4 up, with no corner anchor left").toEqual([1, false, "BOTTOM 0 4"]);
  addon.eval("PlayerSpellsFrame:Hide() PlayerSpellsFrame:Show()");
  expect([read(), addon.eval("return #ns.errors")], "a second show leaves it, and nothing errors").toEqual([[1, false, "BOTTOM 0 4"], 0]);
});
it("a spellbook entry's smudged plate stays faded when the game lights it under the mouse", () => {
  const addon = loggedIn(SPELLS_ENV);
  addon.fire("ADDON_LOADED", "Blizzard_PlayerSpells");
  addon.eval("PlayerSpellsFrame:Show()");
  const plate = "PlayerSpellsFrame.SpellBookFrame.late.Backplate";
  addon.eval("PlayerSpellsFrame.SpellBookFrame.PagedSpellsFrame:DisplayViewsForCurrentPage()");
  addon.eval(`${plate}:SetAlpha(1)`);
  expect(addon.eval(`return ${plate}:GetAlpha()`), "the game's hover alpha (1) is faded again").toBe(0);
  addon.eval(`${plate}:SetAlpha(0.25)`);
  expect([addon.eval(`return ${plate}:GetAlpha()`), addon.eval("return #ns.errors")], "and its rest alpha (0.25) too, with no error").toEqual([0, 0]);
});
it("the spellbook's page hook is added once however often the book opens", () => {
  const addon = loggedIn(`${SPELLS_ENV}
    __shows = 0
    local paged = PlayerSpellsFrame.SpellBookFrame.PagedSpellsFrame
    local hook = paged.HookScript
    -- TEST-ONLY spy: how many OnShow hooks the page area gets.
    paged.HookScript = function(self, script, fn) if script == "OnShow" then __shows = __shows + 1 end return hook(self, script, fn) end`);
  addon.fire("ADDON_LOADED", "Blizzard_PlayerSpells");
  for (let i = 0; i < 5; i++) addon.eval("PlayerSpellsFrame:Show() PlayerSpellsFrame:Hide()");
  expect(addon.eval("return __shows"), "five opens: still one OnShow hook on the pages").toBe(1);
  expect(spellsState(addon).pages, "and the pages are dressed").toEqual({ head: true, entry: true, late: true });
});
it("the quest, item text and durability hooks into the game's windows are guarded: a failure is caught under a name, not raised in the game's code", () => {
  const addon = loggedIn(`${WINDOWS_ENV}
    CharacterFrame = CreateFrame("Frame", "CharacterFrame", UIParent) CharacterFrame:Hide()
    ItemTextFrame = CreateFrame("Frame", "ItemTextFrame", UIParent) ItemTextFrame:Hide()
    QuestFrame = CreateFrame("Frame", "QuestFrame", UIParent) QuestFrame:Hide()
    GetInventoryItemDurability = function() end
    local GW = ns.GetModule("Windows")
    GW.PaintAllDurability = function() error("TEST-ONLY durability", 0) end
    GW.LightItemText = function() error("TEST-ONLY item text", 0) end
    GW.LightQuestText = function() error("TEST-ONLY quest text", 0) end`);
  expectErrors("durability: TEST-ONLY durability", "item text: TEST-ONLY item text", "quest text: TEST-ONLY quest text");
  addon.eval("CharacterFrame:Show() ItemTextFrame:GetScript('OnEvent')(ItemTextFrame, 'ITEM_TEXT_READY') QuestFrame:Show()");
  expect(addon.eval("local out = {} for _, e in ipairs(ns.errors) do out[#out + 1] = e.text end table.sort(out) return out"), "each failure is recorded once under its own name")
    .toEqual(["durability: TEST-ONLY durability", "item text: TEST-ONLY item text", "quest text: TEST-ONLY quest text"]);
});
it("R2.14 the spellbook and the talents: the windows group off leaves them the game's; a bare or odd window loads cleanly", () => {
  const off = loggedIn(SPELLS_ENV, { savedVariables: "VanguardDB.profiles = { Default = { Windows = { windows = false } } }" });
  off.fire("ADDON_LOADED", "Blizzard_PlayerSpells");
  off.eval("PlayerSpellsFrame:Show()");
  expect(spellsState(off), "nothing faded or painted").toMatchObject({ parchment: false, paged: false, tree: false, buttons: false });
  const bare = loggedIn(`${WINDOWS_ENV}__window("PlayerSpellsFrame")`);
  bare.fire("ADDON_LOADED", "Blizzard_PlayerSpells");
  bare.eval("PlayerSpellsFrame:Show()");
  expect([windowState(bare, "PlayerSpellsFrame").panel, bare.eval("return #ns.errors"), bare.eval("return ns.notes")], "a window without the book's pages keeps the game's look and says so once, under Left off").toEqual([false, 0, ["window PlayerSpellsFrame: skin left off, the game's window has no SpellBookFrame.PagedSpellsFrame"]]);
  const odd = loggedIn(`${SPELLS_ENV} PlayerSpellsFrame.SpellBookFrame.PagedSpellsFrame = 1 PlayerSpellsFrame.SpellBookFrame.SearchBox = {} PlayerSpellsFrame.TalentsFrame.ClassCurrencyDisplay = 1
    PlayerSpellsFrame.TalentsFrame.LoadSystem = {} PlayerSpellsFrame.TalentsFrame.ActiveSpec = 1`);
  odd.fire("ADDON_LOADED", "Blizzard_PlayerSpells");
  odd.eval("PlayerSpellsFrame:Show()");
  expect(odd.eval("return #ns.errors"), "odd parts are skipped").toBe(0);
  const noTalents = loggedIn(`${SPELLS_ENV} PlayerSpellsFrame.TalentsFrame = {} PlayerSpellsFrame.SpellBookFrame = nil`);
  noTalents.fire("ADDON_LOADED", "Blizzard_PlayerSpells");
  noTalents.eval("PlayerSpellsFrame:Show()");
  expect(noTalents.eval("return #ns.errors"), "a window without a book or a talent tree is skinned without an error").toBe(0);
});

// TEST-ONLY professions (Camelot Blizzard_ProfessionsFrame.xml, Blizzard_ProfessionsCrafting.xml, the recipe list and
// the recipe schematic form templates): the crafting page with its list (rows are acquired later), form, rank bar,
// quantity box, buttons, link dropdown and eleven gear slots; __form is the shared form, __slot a reagent slot.
const PROF_ENV = `${READERS_ENV}
  function __slot(form)
    local slot = CreateFrame("Frame", nil, form) slot.Button = __itemButton(nil, slot) slot.Name = __text(slot, "Iron Bar")
    return slot
  end
  function __form(parent)
    local form = __well(nil, parent) form.MinimalBackground = __art(form)
    form.TrackRecipeCheckbox, form.AllocateBestQualityCheckbox = __mkcheck(form), __mkcheck(form)
    form.RecipeLevelDropdown, form.OutputSubText = __mkbutton(form, "Arrow"), __text(form, "Makes")
    form.RecipeSourceButton = CreateFrame("Button", nil, form) form.RecipeSourceButton.Text = __text(form.RecipeSourceButton, "Locked")
    form.FirstCraftBonus = CreateFrame("Frame", nil, form) form.FirstCraftBonus.Text = __text(form.FirstCraftBonus, "First")
    form.reagentSlots = { [1] = { __slot(form) } }
    function form:Init() table.insert(self.reagentSlots[1], __slot(self)) self.enchantSlot = self.enchantSlot or __slot(self) end
    return form
  end
  -- A recipe row as the game acquires it (SetSelected shows the selected overlay), or a category row (none).
  function __recipeRow(box, category)
    local row = CreateFrame("Button", nil, box) row.Label = __text(row, "Mining")
    if not category then
      row.SelectedOverlay, row.HighlightOverlay = __art(row), __art(row) row.SelectedOverlay:Hide()
      function row:SetSelected(selected) self.SelectedOverlay:SetShown(selected) self.HighlightOverlay:SetShown(not selected) end
    elseif category ~= "divider" then
      -- Interface/AddOns/Blizzard_SharedXML/ListTemplates.xml 22-43 (ListHeaderVisualTemplate): the bar art, ButtonText and a CollapseButton with an Icon.
      row.NormalArt, row.HighlightArt, row.ButtonText = __art(row), __art(row), __text(row, "Mining")
      row.CollapseButton = CreateFrame("Button", nil, row) row.CollapseButton.Icon, row.CollapseButton.Back = __art(row.CollapseButton), __art(row.CollapseButton)
      function row:CheckHighlightTitle() self.ButtonText:SetTextColor(1, 0.82, 0) end
    end
    return box:Acquire(row)
  end
  local f = __window("ProfessionsFrame")
  -- TEST-ONLY maximize/minimize box under the key the game uses for it (ProfessionsFrame.xml parentKey MaximizeMinimize).
  f.MaximizeMinimize = CreateFrame("Frame", nil, f)
  f.MaximizeMinimize.MaximizeButton, f.MaximizeMinimize.MinimizeButton = __mkbutton(f.MaximizeMinimize, "Normal"), __mkbutton(f.MaximizeMinimize, "Normal")
  local page = CreateFrame("Frame", nil, f) f.CraftingPage = page __art(page)
  local list = __well(nil, page) page.RecipeList = list
  list.BackgroundNineSlice = CreateFrame("Frame", nil, list) list.BackgroundNineSlice:CreateTexture(nil, "BORDER")
  list.FilterDropdown, list.SearchBox, list.NoResultsText, list.ScrollBox = __mkbutton(list, "Arrow"), __mkbox(list), __text(list, "None"), __list(list)
  __recipe, __category, __divider = __recipeRow(list.ScrollBox), __recipeRow(list.ScrollBox, true), __recipeRow(list.ScrollBox, "divider")
  page.SchematicForm = __form(page)
  -- Interface/AddOns/Blizzard_Professions/Blizzard_ProfessionsCrafting.xml 135-149 and .lua 280-294: maximised, the form hangs on the list's TOPRIGHT at 2; minimised, on the page at 4,-72.
  function page:SetMaximized() self.SchematicForm:ClearAllPoints() self.SchematicForm:SetPoint("TOPLEFT", self.RecipeList, "TOPRIGHT", 2, 0) end
  function page:SetMinimized() self.SchematicForm:ClearAllPoints() self.SchematicForm:SetPoint("TOPLEFT", self, "TOPLEFT", 4, -72) end
  page:SetMaximized()
  page.RankBar = CreateFrame("Frame", nil, page) page.RankBar.Fill, page.RankBar.Border, page.RankBar.Spark = __art(page.RankBar), __art(page.RankBar), __art(page.RankBar)
  page.CreateMultipleInputBox, page.MinimizedSearchBox, page.LinkButton = __mkbox(page), __mkbox(page), __mkbutton(page, "Icon")
  page.CreateMultipleInputBox.DecrementButton, page.CreateMultipleInputBox.IncrementButton = __mkbutton(page.CreateMultipleInputBox, "Normal"), __mkbutton(page.CreateMultipleInputBox, "Normal")
  for _, key in ipairs(ns.GetModule("Windows").PROF_BUTTONS) do page[key] = __mkbutton(page) end
  for _, key in ipairs(ns.GetModule("Windows").PROF_SLOTS) do page[key] = __itemButton(nil, page) end
  page.GearSlotDivider = CreateFrame("Frame", nil, page) __art(page.GearSlotDivider)
  -- TEST-ONLY reader of the recipe form (see formState): its parts as the skin leaves them.
  function __formState(form)
    local slots = 0
    for _, slot in ipairs(form.reagentSlots[1]) do
      if slot.Button.icon.__texCoord ~= nil and __themed(slot.Name) then slots = slots + 1 end
    end
    local enchant = form.enchantSlot
    return { inset = __faded(form) and form.NineSlice.__alpha == 0 and __sunk(form), slots = slots,
      enchant = enchant == nil or (enchant.Button.icon.__texCoord ~= nil and __themed(enchant.Name)), level = __button(form.RecipeLevelDropdown),
      checks = ns.Theme.CheckParts(form.TrackRecipeCheckbox) ~= nil and ns.Theme.CheckParts(form.AllocateBestQualityCheckbox) ~= nil,
      label = __lit(form.TrackRecipeCheckbox.Text, "small", "text"), sub = __lit(form.OutputSubText, "label", "text"),
      source = __lit(form.RecipeSourceButton.Text, "label", "text"), bonus = __lit(form.FirstCraftBonus.Text, "label", "text") }
  end
  -- TEST-ONLY reader of the crafting page (see profState).
  function __profState()
    local gear = 0
    for _, key in ipairs(ns.GetModule("Windows").PROF_SLOTS) do if page[key].icon.__texCoord ~= nil then gear = gear + 1 end end
    local list = page.RecipeList
    return { page = __faded(page), list = __faded(list) and list.NineSlice.__alpha == 0 and list.BackgroundNineSlice:GetAlpha() == 0 and __sunk(list),
      filter = __button(list.FilterDropdown) and list.FilterDropdown.Arrow.__alpha == 0, search = __box(list.SearchBox), none = __lit(list.NoResultsText, "label", "text"),
      rank = __faded(page.RankBar, page.RankBar.Fill) and page.RankBar.Fill.__alpha ~= 0 and __sunk(page.RankBar) and page.RankBar.Spark.__alpha == 0 and page.RankBar.__clips == true, box = __faded(page.CreateMultipleInputBox),
      steppers = ns.Theme.ArrowParts(page.CreateMultipleInputBox.DecrementButton) ~= nil and ns.Theme.ArrowParts(page.CreateMultipleInputBox.IncrementButton) ~= nil and page.CreateMultipleInputBox.__justifyH == "CENTER",
      small = __box(page.MinimizedSearchBox), buttons = __button(page.ViewGuildCraftersButton) and __button(page.CreateButton) and __button(page.CreateAllButton),
      link = __button(page.LinkButton) and page.LinkButton.Icon.__alpha == 1, gear = gear, divider = __faded(page.GearSlotDivider),
      recipe = ns.Theme.RowParts(__recipe) ~= nil and __faded(__recipe), category = ns.Theme.RowParts(__category) ~= nil and __faded(__category) and __lit(__category.ButtonText, "section", "text2") and __category.ButtonText:GetText() == "MINING" and __category.CollapseButton.Back.__alpha == 0 and __category.CollapseButton.Icon.__alpha ~= 0, divider = ns.Theme.RowParts(__divider) == nil,
      form = __formState(page.SchematicForm), painted = ns.Theme.PaintedCount(), errors = #ns.errors }
  end
`;
// The crafting page's parts as the skin leaves them (see __profState).
const profState = (addon) => addon.eval("return __profState()");
it("R2.15 the professions window: list, form, rank bar, controls and gear slots in the theme", () => {
  const addon = loggedIn(PROF_ENV);
  addon.fire("ADDON_LOADED", "Blizzard_Professions");
  addon.eval("ProfessionsFrame:Show()");
  const first = profState(addon);
  expect(first, "the page's texture faded; the list a sunk well with its filter, search box and notice; the rank bar a track around its fill").toMatchObject({
    page: true, list: true, filter: true, search: true, none: true, rank: true, errors: 0,
  });
  expect(first, "the quantity box and its two steppers, the minimized search box, three buttons, the link picture, eleven gear slots and the divider").toMatchObject({
    box: true, steppers: true, small: true, buttons: true, link: true, gear: 11, divider: true,
  });
  expect(first, "a recipe row a theme row with its overlays faded; a category header a theme row with a section head name and a text-coloured plus or minus; a divider row left as the game draws it").toMatchObject({ recipe: true, category: true, divider: true });
  expect(first.form, "the form: a sunk well, two check boxes with small labels, the level dropdown, three notes, the slot it held").toMatchObject({
    inset: true, checks: true, label: true, level: true, sub: true, source: true, bonus: true, slots: 1,
  });
  expect(windowState(addon, "ProfessionsFrame"), "and the window skin as ever").toMatchObject({ art: 0, panel: true, title: true });
  addon.eval("ProfessionsFrame:Hide() ProfessionsFrame:Show()");
  expect(profState(addon).painted, "a second show paints nothing new").toBe(first.painted);
});
// TEST-ONLY: the crafting page's push buttons as the game makes them, each label on a gold and a grey font object;
// Create All starts greyed out (nothing it can make).
const PROF_FONTS = `
  local gold = CreateFont("TEST_GameFontNormal") gold:SetTextColor(1, 0.82, 0)
  local grey = CreateFont("TEST_GameFontDisable") grey:SetTextColor(0.5, 0.5, 0.5)
  for _, key in ipairs(ns.GetModule("Windows").PROF_BUTTONS) do
    local b = ProfessionsFrame.CraftingPage[key] b:SetFontString(b:CreateFontString())
    b:SetNormalFontObject(gold) b:SetHighlightFontObject(gold) b:SetDisabledFontObject(grey)
  end
  ProfessionsFrame.CraftingPage.CreateAllButton:Disable()
`;

it("R2.15 the professions window: its push buttons (Create, Create All) are labelled in the theme's text colour while they can be used, grey while not", () => {
  const addon = loggedIn(PROF_ENV + PROF_FONTS);
  addon.fire("ADDON_LOADED", "Blizzard_Professions");
  addon.eval("ProfessionsFrame:Show()");
  // The colour of the crafting page's button under key now.
  const label = (key) => addon.eval(`return ProfessionsFrame.CraftingPage.${key}:GetFontString().__textColor`);
  expect([isTok(addon, label("CreateButton"), "text"), isTok(addon, label("CreateAllButton"), "disabled")], "Create light, Create All grey while it can't be used").toEqual([true, true]);
  addon.eval("ProfessionsFrame.CraftingPage.CreateAllButton:Enable()");
  expect(isTok(addon, label("CreateAllButton"), "text"), "Create All light once it can, not the game's gold").toBe(true);
  expect(isTok(addon, label("ViewGuildCraftersButton"), "text"), "the guild crafters button the same").toBe(true);
});

it("R2.15 the professions window: its maximize and minimize buttons are window controls with the theme's glyphs", () => {
  const addon = loggedIn(PROF_ENV);
  addon.fire("ADDON_LOADED", "Blizzard_Professions");
  addon.eval("ProfessionsFrame:Show()");
  expect(addon.eval(`local box = ProfessionsFrame.MaximizeMinimize
    local function glyph(b) for _, r in ipairs({ b:GetRegions() }) do if r.__layer == "OVERLAY" then return (r.__texture or ""):match("(%a+)$") end end end
    return { glyph(box.MaximizeButton), glyph(box.MinimizeButton), #ns.errors }`), "found under MaximizeMinimize: the Maximize and Minimize glyphs, no error").toEqual(["Maximize", "Minimize", 0]);
});
it("R2.15 the professions rank bar: a StatusBar gets the flat theme bar, a Fill-less frame and a non-table are left alone", () => {
  const addon = loggedIn(PROF_ENV);
  expect(addon.eval(`local W = ns.GetModule("Windows") local bar = CreateFrame("StatusBar", nil, UIParent) W.SkinRankBar(bar) return __sunk(bar) and bar.__barTexture ~= nil`)).toBe(true);
  expect(addon.eval(`local W = ns.GetModule("Windows") local f = CreateFrame("Frame", nil, UIParent) W.SkinRankBar(f) W.SkinRankBar(nil) return { __sunk(f), f.__clips == true }`)).toEqual([false, false]);
  expect(addon.eval(`local W = ns.GetModule("Windows") local f = CreateFrame("Frame", nil, UIParent) f.Fill = __art(f) f.Spark = 1 W.SkinRankBar(f) return f.__clips == true`), "no Spark texture is fine").toBe(true);
});

it("H66-a-17 a filter dropdown's clear cross is the theme's cross inside the button's right end, once", () => {
  // Interface/AddOns/Blizzard_Menu/Mainline/MenuTemplates.xml 66 and Blizzard_SharedXML/Mainline/SharedUIPanelTemplates.xml 867: a 23 unit ResetButton centred on the dropdown's top-right corner; Blizzard_AuctionHouseSearchBar.xml 19-31: ClearFiltersButton the same.
  const addon = loggedIn(`${READERS_ENV}
    function __filter(key)
      local d = __mkbutton(UIParent, "Arrow") d:SetSize(135, 18)
      local r = __mkbutton(d, "Normal") r:SetSize(23, 23) r:SetPoint("CENTER", d, "TOPRIGHT", -3, 0) d[key] = r
      d.Text = d:CreateFontString()
      return d
    end
    __a, __b, __c = __filter("ResetButton"), __filter("ClearFiltersButton"), __mkbutton(UIParent, "Arrow")
    __c.Text = __c:CreateFontString()
    local W = ns.GetModule("Windows") W.SkinDropdown(__a) W.SkinDropdown(__b) W.SkinDropdown(__c) W.SkinDropdown(__a) W.SkinFilterReset(nil) W.PlaceFilterReset(__c, {}) __c:SetHeight(4) W.PlaceFilterReset(__c, CreateFrame("Button", nil, __c))`);
  // Reads a close glyph and its anchor.
  const cross = (name, key) => addon.eval(`local r = ${name}.${key} local _, rel, rp, x = r:GetPointByName("RIGHT") return { ns.Theme.ControlGlyph(r) ~= nil, rel == ${name}, rp, x, r:GetWidth(), r:GetNumPoints() }`);
  expect(cross("__a", "ResetButton"), "the cross is a theme control, inside the button's right end, 10 units (18 less 4 each side), anchored once").toEqual([true, true, "RIGHT", -4, 10, 1]);
  expect(cross("__b", "ClearFiltersButton"), "the auction house filter's ClearFiltersButton the same").toEqual([true, true, "RIGHT", -4, 10, 1]);
  expect(addon.eval("return { #ns.errors, __c.ResetButton == nil }"), "a dropdown without a cross, a nil one and a button too short for a cross are skipped without an error").toEqual([0, true]);
  expect(addon.eval(`return { __looks(__a.Text, "label", "text"), __looks(__b.Text, "label", "text"), __looks(__c.Text, "label", "text") }`),
    "a filter's gold label in the text colour (the professions Filter); a dropdown with no cross keeps its own text").toEqual([true, true, false]);
});
it("H66-a-13 the professions window: the recipe form keeps an even gap from the list every time the page is maximised", () => {
  const addon = loggedIn(PROF_ENV);
  addon.fire("ADDON_LOADED", "Blizzard_Professions");
  addon.eval("ProfessionsFrame:Show()");
  // Reads where the crafting form sits.
  const form = () => addon.eval("local _, rel, rp, x, y = ProfessionsFrame.CraftingPage.SchematicForm:GetPointByName('TOPLEFT') return { rel == ProfessionsFrame.CraftingPage.RecipeList, rp, x, y }");
  expect(form(), "at skin time the form is T.SPACE.tight from the list, not the game's 2").toEqual([true, "TOPRIGHT", 4, 0]);
  addon.eval("ProfessionsFrame.CraftingPage:SetMinimized()");
  expect(addon.eval("local _, rel, _, x, y = ProfessionsFrame.CraftingPage.SchematicForm:GetPointByName('TOPLEFT') return { rel == ProfessionsFrame.CraftingPage, x, y }"), "minimised, with no list beside it, the game's anchor is left alone").toEqual([true, 4, -72]);
  addon.eval("ProfessionsFrame:Hide() ProfessionsFrame:Show() ProfessionsFrame.CraftingPage:SetMaximized()");
  expect(form(), "the game puts it back at 2 when the page is maximised: kept at the even gap").toEqual([true, "TOPRIGHT", 4, 0]);
  expect(addon.eval("return #ns.errors"), "no error").toBe(0);
});
it("R2.15 the professions window: reagent slots the form fills in when it shows a recipe, and the selected recipe", () => {
  const addon = loggedIn(PROF_ENV);
  addon.fire("ADDON_LOADED", "Blizzard_Professions");
  addon.eval("ProfessionsFrame:Show() local form = ProfessionsFrame.CraftingPage.SchematicForm form:Init() form:Init()");
  expect(addon.eval("return __formState(ProfessionsFrame.CraftingPage.SchematicForm).slots"), "three slots, each in the item look with its name in small text").toBe(3);
  addon.eval("ProfessionsFrame:Hide() ProfessionsFrame:Show() ProfessionsFrame.CraftingPage.SchematicForm:Init()");
  expect(addon.eval("return __formState(ProfessionsFrame.CraftingPage.SchematicForm).slots"), "the form is hooked once, a slot made later is skinned").toBe(4);
  expect(addon.eval("local form = ProfessionsFrame.CraftingPage.SchematicForm return { form.enchantSlot ~= nil, __formState(form).enchant }"), "an enchant recipe's item slot is in the item look too").toEqual([true, true]);
  expect(addon.eval("local form = __form(ProfessionsFrame) form.reagentSlots = nil form.enchantSlot = __slot(form) ns.GetModule('Windows').SkinSchematicForm(form) return form.enchantSlot.Button.icon.__texCoord ~= nil and __themed(form.enchantSlot.Name)"), "a form with no reagent slots still skins its enchant slot").toBe(true);
  addon.eval("__category:CheckHighlightTitle()");
  expect(addon.eval("return { __lit(__category.ButtonText, 'section', 'text2'), __category.ButtonText:GetText() }"), "a category header's name is a section head again after the game sets its gold under the mouse").toEqual([true, "MINING"]);
  // The first recipe row's selected fill and rail, as shown.
  const lit = () => addon.eval("return { ns.Theme.RowParts(__recipe).fill:IsShown(), ns.Theme.RowParts(__recipe).rail:IsShown() }");
  expect(lit(), "a row that is not selected shows no selected look").toEqual([false, false]);
  addon.eval("__recipe:SetSelected(true)");
  expect(lit(), "the game selects it: the one selected look").toEqual([true, true]);
  addon.eval("__recipe:SetSelected(nil)");
  expect(lit(), "the game deselects it (nil too)").toEqual([false, false]);
  expect(addon.eval(`local row = __recipeRow(ProfessionsFrame.CraftingPage.RecipeList.ScrollBox) row.SelectedOverlay:Show() local late = __recipeRow(ProfessionsFrame.CraftingPage.RecipeList.ScrollBox)
    late.SelectedOverlay:Show() ns.GetModule("Windows").SkinSchematicForm(nil) return { ns.Theme.RowParts(late) ~= nil, ns.Theme.RowParts(late).fill:IsShown() }`), "a row acquired later is a theme row, selected when the game had it selected").toEqual([true, false]);
});
it("R2.15 the inspect recipe window: the same form skin", () => {
  const addon = loggedIn(`${PROF_ENV}
    local inspect = __window("InspectRecipeFrame") inspect.SchematicForm = __form(inspect)`);
  addon.fire("ADDON_LOADED", "Blizzard_Professions");
  addon.eval("InspectRecipeFrame:Show() InspectRecipeFrame.SchematicForm:Init()");
  expect(addon.eval("return __formState(InspectRecipeFrame.SchematicForm)"), "the form a sunk well, its check boxes, notes, dropdown and both reagent slots themed").toMatchObject({
    inset: true, checks: true, label: true, level: true, sub: true, source: true, bonus: true, slots: 2,
  });
  expect(windowState(addon, "InspectRecipeFrame"), "and the window skin as ever").toMatchObject({ art: 0, panel: true, title: true });
});
it("R2.15 the professions window: the windows group off leaves them the game's; a bare or odd window loads cleanly", () => {
  const off = loggedIn(PROF_ENV, { savedVariables: "VanguardDB.profiles = { Default = { Windows = { windows = false } } }" });
  off.fire("ADDON_LOADED", "Blizzard_Professions");
  off.eval("ProfessionsFrame:Show()");
  expect(profState(off), "nothing faded or painted").toMatchObject({ page: false, list: false, recipe: false });
  const bare = loggedIn(`${WINDOWS_ENV}__window("ProfessionsFrame") __window("InspectRecipeFrame")`);
  bare.fire("ADDON_LOADED", "Blizzard_Professions");
  bare.eval("ProfessionsFrame:Show() InspectRecipeFrame:Show()");
  expect([windowState(bare, "ProfessionsFrame").panel, windowState(bare, "InspectRecipeFrame").panel, bare.eval("return #ns.errors")], "bare windows are skinned, no part missing is an error").toEqual([true, true, 0]);
  const odd = loggedIn(`${PROF_ENV} local page = ProfessionsFrame.CraftingPage page.RecipeList.ScrollBox = {} page.RankBar = 1 page.LinkButton = {}
    page.SchematicForm.reagentSlots = { [1] = { 1, {} }, [2] = 1 } page.SchematicForm.Init = nil page.SchematicForm.TrackRecipeCheckbox = {}
    __recipe.CreateTexture = nil InspectRecipeFrame = nil ProfessionsFrame.CraftingPage = 1`);
  odd.fire("ADDON_LOADED", "Blizzard_Professions");
  odd.eval("ProfessionsFrame:Show()");
  expect(odd.eval("return #ns.errors"), "odd parts are skipped").toBe(0);
  const noForm = loggedIn(`${PROF_ENV} local page = ProfessionsFrame.CraftingPage page.SchematicForm = {} page.RecipeList = {} page.SchematicForm.reagentSlots = 1`);
  noForm.fire("ADDON_LOADED", "Blizzard_Professions");
  noForm.eval("ProfessionsFrame:Show()");
  expect(noForm.eval("return #ns.errors"), "a form or list that is no frame is skipped").toBe(0);
});

// TEST-ONLY inspect window (Camelot Blizzard_InspectUI.xml, InspectPaperDollFrame.xml): the window, the model with its
// backdrop and border textures, the gear slots (each with a BorderFrame child holding the slot art), the View button
// and the three lines over the model.
const INSPECT_ENV = `${READERS_ENV}
  local f = __window("InspectFrame")
  local model = __well("InspectModelFrame", f) model.BackgroundOverlay = __art(model)
  local paper = CreateFrame("Frame", "InspectPaperDollFrame", f) paper.ViewButton = __mkbutton(paper)
  -- TEST-ONLY Talents button (retail InspectPaperDollItemsFrame.InspectTalents, a UIPanelButtonTemplate).
  local items = CreateFrame("Frame", "InspectPaperDollItemsFrame", paper) items.InspectTalents = __mkbutton(items)
  for _, name in ipairs(ns.GetModule("Windows").EQUIP_SLOTS) do
    if name ~= "Ammo" then
      local slot = __itemButton("Inspect" .. name .. "Slot", paper) slot.BorderFrame = CreateFrame("Frame", nil, slot) __art(slot.BorderFrame)
      -- The retail slot's bronze plate: a texture named after the button (InspectPaperDollFrame.xml "$parentFrame").
      __art(slot, "Inspect" .. name .. "SlotFrame")
    end
  end
  for _, name in ipairs({ "InspectTitleText", "InspectGuildText", "InspectLevelText" }) do _G[name] = __text(paper, name) end
  -- TEST-ONLY reader of the inspect window (see inspectState).
  function __inspectState()
    local slots, plates, named = 0, 0, 0
    for _, name in ipairs(ns.GetModule("Windows").EQUIP_SLOTS) do
      local slot = _G["Inspect" .. name .. "Slot"]
      if slot and slot.icon.__texCoord ~= nil then slots = slots + 1 end
      if slot and __faded(slot.BorderFrame) then plates = plates + 1 end
      if slot and _G["Inspect" .. name .. "SlotFrame"].__alpha == 0 then named = named + 1 end
    end
    return { model = __faded(model) and model.BackgroundOverlay.__alpha == 0 and model.NineSlice.__alpha == 0 and __sunk(model), slots = slots, plates = plates, named = named,
      view = __button(paper.ViewButton), talents = __button(items.InspectTalents), title = __lit(InspectTitleText, "small", "text2"), guild = __lit(InspectGuildText, "small", "text2"),
      level = __lit(InspectLevelText, "heading", "text"), painted = ns.Theme.PaintedCount(), errors = #ns.errors }
  end
`;
// The inspect window's parts as the skin leaves them (see __inspectState).
const inspectState = (addon) => addon.eval("return __inspectState()");
it("R2.16 the inspect window: model on an inset, nineteen gear slots in the item look, button and texts themed", () => {
  const addon = loggedIn(INSPECT_ENV);
  addon.fire("ADDON_LOADED", "Blizzard_InspectUI");
  addon.eval("InspectFrame:Show()");
  const first = inspectState(addon);
  expect(first, "the model's backdrop and border faded and sunk; the slots and their bronze frames; the View button; the lines").toMatchObject({
    model: true, slots: 19, plates: 19, named: 19, view: true, talents: true, title: true, guild: true, level: true, errors: 0,
  });
  expect(windowState(addon, "InspectFrame"), "and the window skin as ever").toMatchObject({ art: 0, panel: true, title: true });
  addon.eval("InspectFrame:Hide() InspectFrame:Show()");
  expect(inspectState(addon).painted, "a second show paints nothing new").toBe(first.painted);
});
it("R2.16 the inspect window: the windows group off leaves it the game's; a bare or odd window loads cleanly", () => {
  const off = loggedIn(INSPECT_ENV, { savedVariables: "VanguardDB.profiles = { Default = { Windows = { windows = false } } }" });
  off.fire("ADDON_LOADED", "Blizzard_InspectUI");
  off.eval("InspectFrame:Show()");
  expect(inspectState(off), "nothing faded or painted").toMatchObject({ model: false, slots: 0, view: false, talents: false });
  const bare = loggedIn(`${WINDOWS_ENV}__window("InspectFrame")`);
  bare.fire("ADDON_LOADED", "Blizzard_InspectUI");
  bare.eval("InspectFrame:Show()");
  expect([windowState(bare, "InspectFrame").panel, bare.eval("return #ns.errors")], "a bare window is skinned, no part missing is an error").toEqual([true, 0]);
  const odd = loggedIn(`${INSPECT_ENV} InspectPaperDollFrame.ViewButton = 1 InspectHeadSlot = 1 InspectNeckSlot.BorderFrame = 1 InspectModelFrame = {}`);
  odd.fire("ADDON_LOADED", "Blizzard_InspectUI");
  odd.eval("InspectFrame:Show()");
  const noPaper = loggedIn(`${INSPECT_ENV} InspectPaperDollFrame = 1`);
  noPaper.fire("ADDON_LOADED", "Blizzard_InspectUI");
  noPaper.eval("InspectFrame:Show()");
  expect([odd, noPaper].map((a) => a.eval("return #ns.errors")), "odd parts are skipped").toEqual([0, 0]);
});

// TEST-ONLY flight map (Blizzard_FlightMap.xml): the map frame and its BorderFrame (a portrait frame with an underlay
// and a top border texture over the whole map).
const FLIGHT_ENV = `${WINDOWS_ENV}${INSIDES_LUA}
  local f = CreateFrame("Frame", "FlightMapFrame", UIParent) f:Hide()
  local border = __window("TestOnlyFlightBorder") f.BorderFrame = border
  border.Underlay, border.TopBorder = border:CreateTexture(), border:CreateTexture()
  border.CloseButton:CreateTexture() border.CloseButton:SetPoint("TOPRIGHT", border, "TOPRIGHT", 5, 5)
`;
it("R2.16 the flight map: the border frame's art, underlay and edge faded, close button and title in the theme", () => {
  const addon = loggedIn(FLIGHT_ENV);
  addon.fire("ADDON_LOADED", "Blizzard_FlightMap");
  addon.eval("FlightMapFrame:Show()");
  // The border frame's underlay, top border, bronze frame and portrait alphas.
  const art = () => addon.eval("local b = FlightMapFrame.BorderFrame return { b.Underlay:GetAlpha(), b.TopBorder:GetAlpha(), b.NineSlice.__alpha, b.PortraitContainer.__alpha }");
  expect(art(), "underlay, top border, bronze frame and portrait faded").toEqual([0, 0, 0, 0]);
  const border = windowState(addon, "FlightMapFrame.BorderFrame");
  expect(border, "the border has its title in the heading role and a panel without a fill").toMatchObject({ title: true });
  // The rim is drawn in the well edge (the inset colour in the default looks), not the theme's edge: the window keeps its panel's one hard edge.
  expect(addon.eval(`local function has(f, c) for _, r in ipairs({ f:GetRegions() }) do local v = r.__vertexColor if v and v[1] == c[1] and v[2] == c[2] and v[3] == c[3] then return true end end return false end
    local host = __panelHost(FlightMapFrame.BorderFrame) return { has(host, { ns.Theme.RGB("wellEdge") }), has(host, { ns.Theme.RGB("edge") }) }`), "the map's rim is the well edge, no theme edge line").toEqual([true, false]);
  expect(addon.eval("local p = FlightMapFrame.BorderFrame.CloseButton.__points.CENTER return p.x"), "the close button is placed 24 in from the right edge like the other windows'").toBeCloseTo(-24, 0);
  addon.eval("FlightMapFrame:Hide() FlightMapFrame:Show()");
  expect(windowState(addon, "FlightMapFrame.BorderFrame").painted, "a second show paints nothing new").toBe(border.painted);
});
it("R2.16 the flight map: the windows group off leaves it the game's; a map without a border loads cleanly", () => {
  const off = loggedIn(FLIGHT_ENV, { savedVariables: "VanguardDB.profiles = { Default = { Windows = { windows = false } } }" });
  off.fire("ADDON_LOADED", "Blizzard_FlightMap");
  off.eval("FlightMapFrame:Show()");
  expect(off.eval("return FlightMapFrame.BorderFrame.Underlay:GetAlpha()"), "the underlay is the game's").toBe(1);
  const bare = loggedIn(`${WINDOWS_ENV}CreateFrame("Frame", "FlightMapFrame", UIParent):Hide()`);
  bare.fire("ADDON_LOADED", "Blizzard_FlightMap");
  bare.eval("FlightMapFrame:Show()");
  const odd = loggedIn(`${FLIGHT_ENV} FlightMapFrame.BorderFrame = {}`);
  odd.fire("ADDON_LOADED", "Blizzard_FlightMap");
  odd.eval("FlightMapFrame:Show()");
  expect([bare, odd].map((a) => a.eval("return #ns.errors")), "none of them reports an error").toEqual([0, 0]);
});

// TEST-ONLY guild bank (Blizzard_GuildBankUI.xml): the window with its tab title plate and labels, seven columns of
// fourteen item buttons on a slot-grid texture, the money plate and three money lines, the push buttons, the search
// box and the info and log areas.
const BANK_ENV = `${READERS_ENV}
  local f = __window("GuildBankFrame")
  f.TabTitle, f.LimitLabel, f.ErrorMessage = __text(f, "Tab 1"), __text(f, "Limit"), __text(f, "No tabs")
  for c = 1, 7 do
    local column = __well(nil, f) f["Column" .. c] = column
    for i = 1, 14 do column["Button" .. i] = __itemButton(nil, column) end
  end
  f.MoneyFrameBG = __well(nil, f)
  f.MoneyFrame, f.WithdrawMoneyFrame = __moneyLine("GuildBankMoneyFrame", f), __moneyLine("GuildBankWithdrawMoneyFrame", f)
  __moneyLine("GuildBankFrameTabCostMoneyFrame", f)
  f.DepositButton, f.WithdrawButton = __mkbutton(f), __mkbutton(f)
  f.BuyInfo = CreateFrame("Frame", nil, f) f.BuyInfo.PurchaseButton = __mkbutton(f.BuyInfo)
  f.Info = CreateFrame("Frame", nil, f) f.Info.SaveButton, f.Info.ScrollFrame = __mkbutton(f.Info), __well(nil, f.Info)
  f.Log = CreateFrame("Frame", nil, f) f.Log.MessageFrame = __well(nil, f.Log)
  GuildItemSearchBox = __mkbox(f)
  GuildBankMoneyLimitLabel, GuildBankFrameTabCost = __text(f.MoneyFrameBG, "Withdraw"), __text(f.BuyInfo, "Costs")
  -- TEST-ONLY reader of the guild bank (see bankState).
  function __bankState()
    local items, columns = 0, 0
    for c = 1, 7 do
      local column = f["Column" .. c]
      if __faded(column) and not __sunk(column) then columns = columns + 1 end
      for i = 1, 14 do if column["Button" .. i].icon.__texCoord ~= nil then items = items + 1 end end
    end
    local grid = ns.FrameState("vgEvened")[f]
    local function recess() local _, first = grid:GetPointByName("TOPLEFT") local _, last = grid:GetPointByName("BOTTOMRIGHT") return __sunk(grid) and first == f.Column1 and last == f.Column7 and grid:GetParent() == f and grid:GetFrameLevel() == f:GetFrameLevel() end
    return { columns = columns, items = items, grid = grid ~= nil and recess(), plate = __faded(f.MoneyFrameBG) and not __sunk(f.MoneyFrameBG),
      money = __themed(f.MoneyFrame.GoldButton.Text) and __themed(f.WithdrawMoneyFrame.CopperButton.Text) and __themed(GuildBankFrameTabCostMoneyFrame.SilverButton.Text),
      buttons = __button(f.DepositButton) and __button(f.WithdrawButton) and __button(f.BuyInfo.PurchaseButton) and __button(f.Info.SaveButton),
      search = __box(GuildItemSearchBox), info = __sunk(f.Info.ScrollFrame), log = __sunk(f.Log.MessageFrame) and not __sunk(f.Log),
      title = __lit(f.TabTitle, "heading", "text"), limit = __lit(f.LimitLabel, "small", "text2"), notice = __lit(f.ErrorMessage, "label", "text"),
      labels = __lit(GuildBankMoneyLimitLabel, "small", "text2") and __lit(GuildBankFrameTabCost, "small", "text2"),
      painted = ns.Theme.PaintedCount(), errors = #ns.errors }
  end
`;
// The guild bank's parts as the skin leaves them (see __bankState).
const bankState = (addon) => addon.eval("return __bankState()");
it("R2.17 the guild bank: columns faded and inset, ninety-eight slots in the item look, money, controls and texts themed", () => {
  const addon = loggedIn(BANK_ENV);
  addon.fire("ADDON_LOADED", "Blizzard_GuildBankUI");
  addon.eval("GuildBankFrame:Show()");
  const first = bankState(addon);
  expect(first, "seven columns faded with one recess behind them, ninety-eight item buttons, the money plate faded with no box, three money lines, four buttons, the search box").toMatchObject({
    columns: 7, items: 98, grid: true, plate: true, money: true, buttons: true, search: true, errors: 0,
  });
  expect(first, "the info area and the log's message frame insets, the tab title, the limit labels and the notice in their roles").toMatchObject({
    info: true, log: true, title: true, limit: true, notice: true, labels: true,
  });
  expect(windowState(addon, "GuildBankFrame"), "and the window skin as ever").toMatchObject({ art: 0, panel: true, title: true });
  addon.eval("GuildBankFrame:Hide() GuildBankFrame:Show()");
  expect(bankState(addon).painted, "a second show paints nothing new").toBe(first.painted);
});
it("R2.17 the guild bank: the windows group off leaves it the game's; a bare or odd window loads cleanly", () => {
  const off = loggedIn(BANK_ENV, { savedVariables: "VanguardDB.profiles = { Default = { Windows = { windows = false } } }" });
  off.fire("ADDON_LOADED", "Blizzard_GuildBankUI");
  off.eval("GuildBankFrame:Show()");
  expect(bankState(off), "nothing faded or painted").toMatchObject({ columns: 0, items: 0, plate: false, buttons: false });
  const bare = loggedIn(`${WINDOWS_ENV}__window("GuildBankFrame")`);
  bare.fire("ADDON_LOADED", "Blizzard_GuildBankUI");
  bare.eval("GuildBankFrame:Show()");
  expect([windowState(bare, "GuildBankFrame").panel, bare.eval("return #ns.errors")], "a bare window is skinned, no part missing is an error").toEqual([true, 0]);
  const odd = loggedIn(`${BANK_ENV} local f = GuildBankFrame f.Column1 = 1 f.Column2.Button1 = 1 f.MoneyFrame = {} f.Info = 1 f.Log = { MessageFrame = 1 } f.BuyInfo = {} GuildItemSearchBox = {} GuildBankFrameTabCostMoneyFrame = 1 f.TabTitle = 1`);
  odd.fire("ADDON_LOADED", "Blizzard_GuildBankUI");
  odd.eval("GuildBankFrame:Show()");
  expect(odd.eval("return #ns.errors"), "odd parts are skipped").toBe(0);
});

// TEST-ONLY collections journals (Camelot over Classic Blizzard_MountCollection.xml, PetCollection, ToyBox,
// HeirloomCollection, CollectionTemplates): the window and its four pages with the parts each has.
const JOURNAL_ENV = `${READERS_ENV}
  local f = __window("CollectionsJournal")
  -- A collected-count bar with the green fill of CollectionsProgressBarTemplate (BarColor 0.03, 0.85, 0).
  local function bar(parent) local b = CreateFrame("StatusBar", nil, parent) b.border = __art(b) b:SetStatusBarTexture("TEST-ONLY-ART") b:SetStatusBarColor(0.03, 0.85, 0) return b end
  local function count(parent) local c = __well(nil, parent) c.Label, c.Count = __text(c, "Mounts"), __text(c, "12") return c end
  local mount = CreateFrame("Frame", "MountJournal", f)
  mount.LeftInset, mount.RightInset, mount.BottomLeftInset = __well(nil, mount), __well(nil, mount), __well(nil, mount)
  -- Interface/AddOns/Blizzard_Collections/Mainline/Blizzard_MountCollection.xml 343-348: BottomLeftInset is 279 wide, its right edge 1 unit short of RightInset.
  mount.BottomLeftInset:SetSize(279, 391)
  mount.searchBox, mount.FilterDropdown, mount.MountButton, mount.MountCount = __mkbox(mount), __mkbutton(mount, "Arrow"), __mkbutton(mount), count(mount)
  local pet = CreateFrame("Frame", "PetJournal", f)
  pet.LeftInset, pet.RightInset, pet.searchBox = __well(nil, pet), __well(nil, pet), __mkbox(pet)
  -- Interface/AddOns/Blizzard_Collections/Shared/Blizzard_PetCollection.xml 842 (PetCardInset), 886-961 (loadoutBorder with its corner atlases and the SlotHeaderText font string).
  pet.PetCardInset, pet.loadoutBorder = __well(nil, pet), CreateFrame("Frame", nil, pet)
  __art(pet.loadoutBorder) PetJournalLoadoutBorderSlotHeaderText = __text(pet.loadoutBorder, "Battle Pet Slots")
  pet.FilterDropdown, pet.SummonButton, pet.PetCount = __mkbutton(pet, "Arrow"), __mkbutton(pet), count(pet)
  local toys = CreateFrame("Frame", "ToyBox", f)
  toys.progressBar, toys.searchBox, toys.FilterDropdown, toys.iconsFrame = bar(toys), __mkbox(toys), __mkbutton(toys, "Arrow"), __well(nil, toys)
  toys.PagingFrame, toys.ProgressTracker = __mkpaging(toys), count(toys)
  local heirlooms = CreateFrame("Frame", "HeirloomsJournal", f)
  heirlooms.progressBar, heirlooms.SearchBox, heirlooms.FilterDropdown = bar(heirlooms), __mkbox(heirlooms), __mkbutton(heirlooms, "Arrow")
  heirlooms.ClassDropdown, heirlooms.iconsFrame, heirlooms.PagingFrame = __mkbutton(heirlooms, "Arrow"), __well(nil, heirlooms), __mkpaging(heirlooms)
  -- TEST-ONLY reader of the journals (see journalState).
  function __journalState()
    local function well(w) return __faded(w) and w.NineSlice.__alpha == 0 and __sunk(w) end
    local function plate(c) return __faded(c) and c.NineSlice.__alpha == 0 and not __sunk(c) and __lit(c.Label, "small", "text2") end
    local function accent(b) local d, r, g, bl = { ns.Theme.RGB("accentDim") }, unpack(b.__barColor) return r == d[1] and g == d[2] and bl == d[3] end
    local function track(b) return b.border.__alpha == 0 and __sunk(b) and b:GetStatusBarTexture().__alpha ~= 0 and accent(b) end
    local function drop(d) return __button(d) and d.Arrow.__alpha == 0 end
    return { mount = well(mount.LeftInset) and well(mount.RightInset) and well(mount.BottomLeftInset), pet = well(pet.LeftInset) and well(pet.RightInset) and well(pet.PetCardInset), loadout = __faded(pet.loadoutBorder) and __lit(PetJournalLoadoutBorderSlotHeaderText, "section", "text2") and PetJournalLoadoutBorderSlotHeaderText:GetText() == "BATTLE PET SLOTS",
      counts = plate(mount.MountCount) and plate(pet.PetCount) and plate(toys.ProgressTracker), bars = track(toys.progressBar) and track(heirlooms.progressBar),
      search = __box(mount.searchBox) and __box(pet.searchBox) and __box(toys.searchBox) and __box(heirlooms.SearchBox),
      dropdowns = drop(mount.FilterDropdown) and drop(pet.FilterDropdown) and drop(toys.FilterDropdown) and drop(heirlooms.FilterDropdown) and drop(heirlooms.ClassDropdown),
      buttons = __button(mount.MountButton) and __button(pet.SummonButton), grids = well(toys.iconsFrame) and well(heirlooms.iconsFrame),
      paging = __arrow(toys.PagingFrame.PrevPageButton) and __arrow(heirlooms.PagingFrame.NextPageButton) and __lit(toys.PagingFrame.PageText, "small", "text2"),
      painted = ns.Theme.PaintedCount(), errors = #ns.errors }
  end
`;
// The journals' parts as the skin leaves them (see __journalState).
const journalState = (addon) => addon.eval("return __journalState()");
it("R2.18 the collections journals: wells and grids as insets, counts, bars, search boxes, dropdowns, buttons and arrows themed", () => {
  const addon = loggedIn(JOURNAL_ENV);
  addon.fire("ADDON_LOADED", "Blizzard_Collections");
  addon.eval("CollectionsJournal:Show()");
  const first = journalState(addon);
  expect(first, "the mount and pet wells (the pet card too), the battle slot frame faded with its heading a section head, and the toy and heirloom grids sunk, three count plates, two collected-count bars (flat, in the dim accent instead of the game's green)").toMatchObject({
    mount: true, pet: true, loadout: true, grids: true, counts: true, bars: true, errors: 0,
  });
  expect(first, "the four search boxes, five dropdowns with arrows, the Mount and Summon buttons, the paging arrows and count").toMatchObject({
    search: true, dropdowns: true, buttons: true, paging: true,
  });
  expect(addon.eval("return MountJournal.BottomLeftInset:GetWidth()"), "the equipment well ends T.SPACE.tight short of the display well (the game leaves 1)").toBe(276);
  addon.eval("CollectionsJournal:Hide() CollectionsJournal:Show()");
  expect(journalState(addon).painted, "a second show paints nothing new").toBe(first.painted);
  // Interface/AddOns/Blizzard_Collections/Mainline/Blizzard_ToyBox.xml 26: on Retail ProgressTracker is a StatusBar (ToyProgressTracker), not a count plate.
  const retail = loggedIn(`${JOURNAL_ENV} ToyBox.ProgressTracker = bar(ToyBox)`);
  retail.fire("ADDON_LOADED", "Blizzard_Collections");
  retail.eval("CollectionsJournal:Show()");
  expect(retail.eval("local b = ToyBox.ProgressTracker local d, r = { ns.Theme.RGB('accentDim') }, b.__barColor[1] return { b.border.__alpha, __sunk(b), r == d[1], b:GetStatusBarTexture().__alpha ~= 0, #ns.errors }"), "a status bar tracker is the flat accent bar with its fill kept, not bare numbers").toEqual([0, true, true, true, 0]);
  expect(addon.eval("return MountJournal.BottomLeftInset:GetWidth()"), "and is narrowed once however often the window shows").toBe(276);
});
it("R2.18 the collections journals: the tabs switch off leaves them the game's; absent or odd pages load cleanly", () => {
  const off = loggedIn(JOURNAL_ENV, { savedVariables: "VanguardDB.profiles = { Default = { Windows = { tabs = false } } }" });
  off.fire("ADDON_LOADED", "Blizzard_Collections");
  off.eval("CollectionsJournal:Show()");
  expect(journalState(off), "nothing faded or painted").toMatchObject({ mount: false, grids: false, search: false, buttons: false });
  const none = loggedIn(`${WINDOWS_ENV}__window("CollectionsJournal")`);
  none.fire("ADDON_LOADED", "Blizzard_Collections");
  none.eval("CollectionsJournal:Show()");
  const odd = loggedIn(`${JOURNAL_ENV} MountJournal.LeftInset = 1 PetJournal.PetCount = 1 ToyBox.progressBar = {} ToyBox.PagingFrame = 1 HeirloomsJournal.iconsFrame = {} PetJournal.searchBox = {}
    HeirloomsJournal.ClassDropdown = {} MountJournal.MountCount = { Label = 1 } ToyBox = 5`);
  odd.fire("ADDON_LOADED", "Blizzard_Collections");
  odd.eval("CollectionsJournal:Show()");
  expect([none, odd].map((a) => a.eval("return #ns.errors")), "none of them reports an error").toEqual([0, 0]);
});

// TEST-ONLY achievements window (Mainline Blizzard_AchievementUI.xml, which Camelot loads): the window with its
// header plate, categories, header row (back, filter, search box with its preview and progress bar), the four list
// areas (each with a gold border child), summary headers and bars, comparison cards, the search results window and
// pooled rows (category, achievement, statistic, comparison).
const ACHIEVEMENT_ENV = `${READERS_ENV}
  local f = __window("AchievementFrame")
  local function border(parent) local b = CreateFrame("Frame", nil, parent) b.NineSlice = CreateFrame("Frame", nil, b) b.NineSlice:CreateTexture() return b end
  -- A bar as the game makes it: its art, a texture and the pure green fill of AchievementHeaderStatusBarTemplate.
  local function bar(parent, name) local b = CreateFrame("StatusBar", name, parent) b.Left = __art(b) b:SetStatusBarTexture("TEST-ONLY-ART") b:SetStatusBarColor(0, 1, 0) return b end
  -- A summary bar (by global name): the game's green fill and its name and count (Label, Text) lifted for its art's margin.
  local function summaryBar(name)
    local b = bar(f, name) _G[name] = b
    b.Label, b.Text = __text(b, "Quests"), __text(b, "242/518")
    b.Label:SetPoint("LEFT", b, "LEFT", 6, 4) b.Text:SetPoint("RIGHT", b, "RIGHT", -5, 3)
    return b
  end
  local function area(name, scroll)
    local a = __well(name, f) a.border = border(a) if scroll then a.ScrollBox = __list(a) end
    return a
  end
  f.Header = CreateFrame("Frame", nil, f) f.Header.Left, f.Header.Shield, f.Header.Title = __art(f.Header), __art(f.Header), __text(f.Header, "Achievement Points")
  f.Header.Points = __text(f.Header, "26,615") f.Header.Title:SetWidth(150)
  f.Header.Title:SetPoint("TOP", f, "TOP", 20, 29) f.Header.Points:SetPoint("TOP", f, "TOP", 20, 4)
  f.Categories = area(nil, true)
  local d = CreateFrame("Frame", nil, f) f.HeaderDetails = d __art(d)
  d.Back, d.Filters = __mkbutton(d), CreateFrame("Frame", nil, d)
  d.Filters.FilterDropdown, d.Filters.SearchBox = __mkbutton(d.Filters, "Arrow"), __mkbox(d.Filters)
  local list = CreateFrame("Frame", nil, d.Filters.SearchBox) d.Filters.SearchBox.SearchPreviewContainer = list __art(list)
  d.Filters.SearchBox.SearchProgressBar = bar(d.Filters.SearchBox)
  area("AchievementFrameAchievements", true) area("AchievementFrameStats", true) __art(CreateFrame("Frame", "AchievementFrameStatsBG", f))
  area("AchievementFrameSummary") area("AchievementFrameComparison")
  for _, name in ipairs(ns.GetModule("Windows").ACH_HEADS) do
    local head = CreateFrame("Frame", name, f) __art(head) _G[name .. "Title"] = __text(head, "Latest Unlocked")
  end
  -- The completed bar's name and count are globals only (no parent keys).
  local done = summaryBar("AchievementFrameSummaryCategoriesStatusBar")
  AchievementFrameSummaryCategoriesStatusBarTitle, AchievementFrameSummaryCategoriesStatusBarText, done.Label, done.Text = done.Label, done.Text, nil, nil
  -- A category bar's hover highlight: a frame under the bar's global name and ButtonHighlight, with its gold end caps.
  for i = 1, 12 do
    local name = "AchievementFrameSummaryCategoriesCategory" .. i
    summaryBar(name) local h = CreateFrame("Frame", name .. "ButtonHighlight", f) __art(h) __art(h)
  end
  local c = AchievementFrameComparison
  c.Summary = CreateFrame("Frame", nil, c) c.Summary.Player, c.Summary.Friend = border(c.Summary), border(c.Summary)
  c.Summary.Player.StatusBar, c.Summary.Friend.StatusBar = bar(c.Summary.Player), bar(c.Summary.Friend)
  c.AchievementContainer, c.StatContainer = CreateFrame("Frame", nil, c), CreateFrame("Frame", nil, c)
  c.AchievementContainer.ScrollBox, c.StatContainer.ScrollBox = __list(c.AchievementContainer), __list(c.StatContainer)
  local sr = CreateFrame("Frame", nil, f) f.SearchResults = sr __art(sr)
  sr.TitleText, sr.CloseButton = __text(sr, "Results"), CreateFrame("Button", nil, sr)
  -- The open achievement's criteria and meta achievements, and the game's colouring of them (AchievementObjectives_DisplayCriteria):
  -- a completed criterion black for its parchment, a done one green, an open one grey.
  local objectives = CreateFrame("Frame", "AchievementFrameAchievementsObjectives", f)
  objectives.criterias, objectives.metas = {}, {}
  for i = 1, 3 do
    objectives.criterias[i] = { Name = __text(objectives, "Kill it") }
    objectives.metas[i] = { Label = __text(objectives, "Meta") }
  end
  -- A progress bar of the open achievement ("700/1000"): the game's raw green bar in its pool (AchievementProgressBarTemplate).
  objectives.progressBars = { bar(objectives) }
  function AchievementObjectives_DisplayCriteria(frame)
    local colours = __nextColours or { { 0, 0, 0 }, { 0, 1, 0 }, { 0.6, 0.6, 0.6 } }
    for i, c in ipairs(colours) do
      frame.criterias[i].Name:SetTextColor(c[1], c[2], c[3], 1)
      frame.metas[i].Label:SetTextColor(c[1], c[2], c[3], 1)
    end
  end
  -- TEST-ONLY reader: the three criteria names' red and the three meta labels' red, as { done, green, open }.
  function __criteriaReds()
    local names, labels = {}, {}
    for i = 1, 3 do names[i], labels[i] = objectives.criterias[i].Name.__textColor, objectives.metas[i].Label.__textColor end
    return { names, labels, (ns.Theme.RGB("text")) }
  end
  -- Rows as the game acquires them.
  function __categoryRow(box)
    local row = CreateFrame("Frame", nil, box) row.Button = CreateFrame("Button", nil, row) row.Button.Background, row.Button.Label = __art(row.Button), __text(row.Button, "Quests")
    function row:UpdateSelectionState() end function row:Init() end
    return box:Acquire(row)
  end
  function __cardRow(box)
    local row = CreateFrame("Button", nil, box) row.Background, row.Check, row.PlusMinus = __art(row), __art(row), __art(row)
    row.NineSlice, row.Description = border(row).NineSlice, __text(row, "Kill things") row.NineSlice:SetParent(row)
    row.Tracked = CreateFrame("CheckButton", nil, row) row.Tracked.Art = __art(row.Tracked)
    row.TitleBar, row.BottomTsunami1, row.TopTsunami1 = __art(row), __art(row), __art(row)
    function row:Saturate() self.Description:SetTextColor(0, 0, 0, 1) end
    -- AchievementTemplateMixin:Init sets these three alphas again each time it sets a row up.
    function row:Init() self.TitleBar:SetAlpha(0.8) self.BottomTsunami1:SetAlpha(0.35) self.TopTsunami1:SetAlpha(0.3) end
    return box:Acquire(row)
  end
  -- A comparison row: the player's card has a description and the Saturate the game's OnLoad gives it (black for a completed one).
  function __pairRow(box)
    local row = CreateFrame("Frame", nil, box) row.Player, row.Friend = __well(nil, row), __well(nil, row)
    row.Player.Description = __text(row.Player, "Kill things")
    function row.Player:Saturate() self.Description:SetTextColor(0, 0, 0, 1) end
    return box:Acquire(row)
  end
  -- A statistics row: its stripe (Background) is shown and given an alpha again each time the game sets the row up (Init).
  function __flatRow(box)
    local row = CreateFrame("Button", nil, box) __art(row) row.Background = __art(row)
    function row:Init() self.Background:SetAlpha(0.5) end
    return box:Acquire(row)
  end
  -- TEST-ONLY reader of the achievements window (see achievementState).
  function __achievementState()
    local function tile(a) return __faded(a) and __sunk(a) end
    local function edge(a) for _, child in ipairs({ a:GetChildren() }) do if child.NineSlice and child.NineSlice:GetAlpha() ~= 0 then return false end end return true end
    local function track(b) return b.Left.__alpha == 0 and __sunk(b) end
    local function panelled(p) for _, r in ipairs({ p:GetRegions() }) do if r.__texture ~= "TEST-ONLY-ART" and r.__alpha ~= 0 then return true end end return false end
    local areas = 0
    for _, a in ipairs({ f.Categories, AchievementFrameAchievements, AchievementFrameStats, AchievementFrameSummary, AchievementFrameComparison }) do
      if tile(a) and a.NineSlice.__alpha == 0 and edge(a) then areas = areas + 1 end
    end
    local heads = __faded(AchievementFrameSummaryAchievementsHeader) and __lit(AchievementFrameSummaryAchievementsHeaderTitle, "section", "text2")
      and AchievementFrameSummaryCategoriesHeaderTitle:GetText() == "LATEST UNLOCKED"
    local bars, cats = track(AchievementFrameSummaryCategoriesStatusBar), 0
    for i = 1, 12 do if track(_G["AchievementFrameSummaryCategoriesCategory" .. i]) then cats = cats + 1 end end
    local details, box = f.HeaderDetails, f.HeaderDetails.Filters.SearchBox
    local function accent(b) local d, r, g, bl = { ns.Theme.RGB("accentDim") }, unpack(b.__barColor) return r == d[1] and g == d[2] and bl == d[3] end
    local lit = 0
    for i = 1, 12 do if __faded(_G["AchievementFrameSummaryCategoriesCategory" .. i .. "ButtonHighlight"]) then lit = lit + 1 end end
    return { accent = accent(c.Summary.Player.StatusBar) and accent(c.Summary.Friend.StatusBar) and accent(box.SearchProgressBar), highlights = lit, plate = __faded(f.Header, f.Header.Shield) and f.Header.Shield.__alpha ~= 0 and __titled(f.Header.Title), areas = areas, heads = heads,
      bars = bars and cats == 12 and track(c.Summary.Player.StatusBar) and track(c.Summary.Friend.StatusBar), cards = c.Summary.Player.NineSlice:GetAlpha() == 0,
      streaks = __faded(details), back = __button(details.Back), filter = __button(details.Filters.FilterDropdown) and details.Filters.FilterDropdown.Arrow.__alpha == 0,
      search = __box(box), preview = __faded(box.SearchPreviewContainer) and panelled(box.SearchPreviewContainer), progress = track(box.SearchProgressBar),
      stats = __faded(AchievementFrameStatsBG), results = __faded(f.SearchResults) and panelled(f.SearchResults) and __titled(f.SearchResults.TitleText) and __plate(f.SearchResults.CloseButton),
      painted = ns.Theme.PaintedCount(), errors = #ns.errors }
  end
  -- TEST-ONLY reader of the title line and the summary bars (see the title-row test): where the title and points sit,
  -- and how many of the thirteen bars have the dim accent fill and their name and count centred in the text colour.
  function __achievementLayout()
    local title, points = f.Header.Title, f.Header.Points
    local tp, trel, trelp, tx, ty = title:GetPoint(1)
    local pp, prel, prelp, px = points:GetPoint(1)
    local dim, ok = { ns.Theme.RGB("accentDim") }, 0
    local function centred(fs, point, role) local p, _, _, _, y = fs:GetPoint(1) return fs:GetNumPoints() == 1 and p == point and y == 0 and __lit(fs, role, "text") end
    local function check(b, name, count)
      local r, g, bl = unpack(b.__barColor)
      if r == dim[1] and g == dim[2] and bl == dim[3] and centred(name, "LEFT", "label") and centred(count, "RIGHT", "number") then ok = ok + 1 end
    end
    check(AchievementFrameSummaryCategoriesStatusBar, AchievementFrameSummaryCategoriesStatusBarTitle, AchievementFrameSummaryCategoriesStatusBarText)
    for i = 1, 12 do local b = _G["AchievementFrameSummaryCategoriesCategory" .. i] check(b, b.Label, b.Text) end
    return { title = { tp, trel == f, trelp, tx, ty, title:GetWidth() == title:GetUnboundedStringWidth(), title:GetNumPoints() }, points = { pp, prel == title, prelp, px, points:GetNumPoints() }, bars = ok }
  end
  -- TEST-ONLY reader of the open achievement's progress bar: its art faded and its fill the dim accent.
  function __criteriaBar()
    local b, d = objectives.progressBars[1], { ns.Theme.RGB("accentDim") }
    local r, g, bl = unpack(b.__barColor)
    return { b.Left.__alpha == 0 and __sunk(b), r == d[1] and g == d[2] and bl == d[3] }
  end
  -- TEST-ONLY reader of a pooled row (see rowState).
  function __achievementRow(row)
    local tracked = ns.Theme.CheckParts(row.Tracked) ~= nil and row.Tracked.Art.__alpha == 0
    return { reset = row.TitleBar.__alpha == 0 and row.BottomTsunami1.__alpha == 0 and row.TopTsunami1.__alpha == 0, card = row.Background.__alpha == 0 and row.NineSlice:GetAlpha() == 0, marks = row.Check.__alpha ~= 0 and row.PlusMinus.__alpha ~= 0, tracked = tracked,
      light = row.Description.__textColor[1] == (ns.Theme.RGB("text")) }
  end
`;
// A pooled row's parts as the skin leaves them (see __achievementRow).
const rowState = (addon, row) => addon.eval(`return __achievementRow(${row})`);
it("R2.19 the achievements window: plate, areas, header row, summary and the search results window in the theme", () => {
  const addon = loggedIn(ACHIEVEMENT_ENV);
  addon.fire("ADDON_LOADED", "Blizzard_AchievementUI");
  addon.eval("AchievementFrame:Show()");
  // The achievements window's parts as the skin leaves them.
  const read = () => addon.eval("return __achievementState()");
  const first = read();
  expect(first, "the plate faded with its shield kept and its title in the heading role; five areas on insets with their gold borders faded").toMatchObject({
    plate: true, areas: 5, stats: true, errors: 0,
  });
  expect(first, "the summary's headers as section heads, its thirteen bars and the comparison's two as flat tracks, the comparison cards without borders").toMatchObject({
    heads: true, bars: true, cards: true,
  });
  expect(first, "the comparison cards' bars and the search progress bar the dim accent, not the game's pure green; the twelve category bars' hover caps faded").toMatchObject({
    accent: true, highlights: 12,
  });
  expect(first, "the header row: streaks, back, filter, the search box with its preview as a panel and its progress bar; the results window").toMatchObject({
    streaks: true, back: true, filter: true, search: true, preview: true, progress: true, results: true,
  });
  expect(windowState(addon, "AchievementFrame"), "and the window skin as ever").toMatchObject({ art: 0, panel: true, title: true });
  addon.eval("AchievementFrame:Hide() AchievementFrame:Show()");
  expect(read().painted, "a second show paints nothing new").toBe(first.painted);
});
it("R2.19 the achievements window: its title and points sit in the title row, the summary bars are dim accent with their labels centred", () => {
  const addon = loggedIn(ACHIEVEMENT_ENV);
  addon.fire("ADDON_LOADED", "Blizzard_AchievementUI");
  addon.eval("AchievementFrame:Show()");
  const layout = addon.eval("return __achievementLayout()");
  const drop = addon.eval("return ns.Theme.CONTROL.inset - ns.Theme.Padding(AchievementFrame)");
  const [point, onWindow, relPoint, x, y, width, points] = layout.title;
  expect([point, onWindow, relPoint, x, width, points], "the title on one line, centred on the window's top (not on the faded plate above it), as wide as its text").toEqual(["CENTER", true, "TOP", 0, true, 1]);
  expect(y, "level with the close button's middle, to the pixel").toBeCloseTo(-drop, 0);
  expect(layout.points, "the points just right of the title (the shield follows them)").toEqual(["LEFT", true, "RIGHT", 8, 1]);
  expect(layout.bars, "all thirteen bars: the dim accent, not the game's raw green, and the name and count centred in the text colour").toBe(13);
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});
it("R2.19 the achievements window: pooled rows are dressed as the lists make them, categories are selectable rows", () => {
  const addon = loggedIn(ACHIEVEMENT_ENV + `
    __early = __cardRow(AchievementFrameAchievements.ScrollBox) __flatRow(AchievementFrameStats.ScrollBox)`);
  addon.fire("ADDON_LOADED", "Blizzard_AchievementUI");
  addon.eval("AchievementFrame:Show()");
  expect(rowState(addon, "__early"), "an achievement row that was there: card faded, expand and tracked marks kept, track box a theme box, text light").toMatchObject({
    card: true, marks: true, tracked: true, light: true,
  });
  addon.eval(`__late = __cardRow(AchievementFrameAchievements.ScrollBox) __late:Saturate()`);
  expect(rowState(addon, "__late"), "a row acquired later, and the black the game gives a completed description made light again").toMatchObject({ card: true, marks: true, tracked: true, light: true });
  addon.eval("__late:Init() __early:Init()");
  expect([rowState(addon, "__late").reset, rowState(addon, "__early").reset], "the title bar and wave strips stay faded when the game sets the row up again (Init sets their alpha)").toEqual([true, true]);
  addon.eval(`__stat = __flatRow(AchievementFrameStats.ScrollBox) __stat2 = __flatRow(AchievementFrameComparison.StatContainer.ScrollBox) __pair = __pairRow(AchievementFrameComparison.AchievementContainer.ScrollBox)`);
  expect(addon.eval("return { __faded(__stat), __faded(__stat2), __faded(__pair.Player) and __pair.Player.NineSlice.__alpha == 0, #ns.errors }"), "statistic rows and comparison rows lose their plates").toEqual([true, true, true, 0]);
  addon.eval("__stat:Init() __stat2:Init()");
  expect(addon.eval("return { __stat.Background.__alpha, __stat2.Background.__alpha }"), "a statistics row's stripe stays faded when the game sets the row up again").toEqual([0, 0]);
  addon.eval("__pair.Player:Saturate()");
  expect(addon.eval("return { __pair.Player.Description.__textColor[1] == (ns.Theme.RGB('text')), #ns.errors }"), "the player card's description the game paints black when completed is light again").toEqual([true, 0]);
  addon.eval("__cat = __categoryRow(AchievementFrame.Categories.ScrollBox) __cat:Init()");
  // The category row's theme parts, whether its selected fill and rail show, and its label.
  const lit = () => addon.eval("local p = ns.Theme.RowParts(__cat.Button) return { p ~= nil, p.fill:IsShown(), p.rail:IsShown(), __lit(__cat.Button.Label, 'label', 'text') }");
  expect(lit(), "a category row: a theme row, not selected, its label in the text colour").toEqual([true, false, false, true]);
  addon.eval("__cat:UpdateSelectionState(true)");
  expect(lit().slice(1, 3), "the game selects it: the one selected look").toEqual([true, true]);
  addon.eval("__cat:UpdateSelectionState(nil)");
  expect(lit().slice(1, 3), "and deselects it").toEqual([false, false]);
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});
it("R2.19 the achievements window: black criteria and meta labels become light, green and grey ones keep their meaning", () => {
  const addon = loggedIn(ACHIEVEMENT_ENV);
  addon.fire("ADDON_LOADED", "Blizzard_AchievementUI");
  addon.eval("AchievementFrame:Show()");
  addon.eval("AchievementObjectives_DisplayCriteria(AchievementFrameAchievementsObjectives, 1)");
  const [names, labels, text] = addon.eval("return __criteriaReds()");
  expect([names.map((c) => c[0]), labels.map((c) => c[0])], "a completed criterion and meta label in the text colour, a done one still green, an open one still grey").toEqual([[text, 0, 0.6], [text, 0, 0.6]]);
  expect(addon.eval("return __criteriaBar()"), "the open achievement's progress bar is a flat track with the dim accent fill, not the game's raw green").toEqual([true, true]);
  addon.eval("AchievementFrame:Hide() AchievementFrame:Show() AchievementObjectives_DisplayCriteria(AchievementFrameAchievementsObjectives, 2)");
  expect([addon.eval("return __criteriaReds()[1][1][1]"), addon.eval("return #ns.errors")], "the hook is added once however often the window opens, and the next achievement is lit again").toEqual([text, 0]);
});
// AchievementObjectives_DisplayCriteria (Blizzard_AchievementUI/Mainline/Blizzard_AchievementUI.lua, live :2043-2051) paints a
// criterion's Name black, green or 0.6 grey, and a pooled criterion frame comes back for the next achievement.
// (The model's __nextColours is what the next display paints, so the pooled first criterion comes back grey.)
it("H46-25-101 a criterion lit for a completed achievement keeps the game's green or grey after a theme refresh", () => {
  const addon = loggedIn(ACHIEVEMENT_ENV);
  addon.fire("ADDON_LOADED", "Blizzard_AchievementUI");
  addon.eval("AchievementFrame:Show()");
  addon.eval("AchievementObjectives_DisplayCriteria(AchievementFrameAchievementsObjectives, 1)");
  const text = addon.eval("return (ns.Theme.RGB('text'))");
  addon.eval("__nextColours = { { 0.6, 0.6, 0.6 }, { 0, 1, 0 }, { 0.6, 0.6, 0.6 } }");
  addon.eval("AchievementObjectives_DisplayCriteria(AchievementFrameAchievementsObjectives, 2)");
  addon.eval("ns.Theme.Refresh()");
  const [names, labels] = addon.eval("return __criteriaReds()");
  expect([names[0][0], labels[0][0], addon.eval("return ns.Theme.ColorToken(AchievementFrameAchievementsObjectives.criterias[1].Name)")], "the pooled criterion keeps the game's grey and the meta label its grey, with no token").toEqual([0.6, 0.6, null]);
  expect(addon.eval("return (ns.Theme.RGB('text'))"), "the theme colour itself is unchanged").toBe(text);
});
it("R2.19 the achievements window: the windows group off leaves it the game's; a bare or odd window loads cleanly", () => {
  const off = loggedIn(ACHIEVEMENT_ENV, { savedVariables: "VanguardDB.profiles = { Default = { Windows = { windows = false } } }" });
  off.fire("ADDON_LOADED", "Blizzard_AchievementUI");
  off.eval("AchievementFrame:Show()");
  expect(off.eval("return __achievementState()"), "nothing faded or painted").toMatchObject({ plate: false, areas: 0, back: false, results: false });
  const bare = loggedIn(`${WINDOWS_ENV}__window("AchievementFrame")`);
  bare.fire("ADDON_LOADED", "Blizzard_AchievementUI");
  bare.eval("AchievementFrame:Show()");
  expect([windowState(bare, "AchievementFrame").panel, bare.eval("return #ns.errors")], "a bare window is skinned, no part missing is an error").toEqual([true, 0]);
  const odd = loggedIn(`${ACHIEVEMENT_ENV} local f = AchievementFrame f.Header = 1 f.Categories = {} f.HeaderDetails = { Filters = 1 } f.SearchResults = 1 AchievementFrameStats = 1
    AchievementFrameSummaryAchievementsHeader = 1 AchievementFrameSummaryCategoriesStatusBar = 1 AchievementFrameComparison.Summary = 1 AchievementFrameAchievements.ScrollBox = {}`);
  odd.fire("ADDON_LOADED", "Blizzard_AchievementUI");
  odd.eval("AchievementFrame:Show()");
  const oddBars = loggedIn(`${ACHIEVEMENT_ENV} AchievementFrameAchievementsObjectives.progressBars = 1`);
  oddBars.fire("ADDON_LOADED", "Blizzard_AchievementUI");
  oddBars.eval("AchievementFrame:Show() AchievementObjectives_DisplayCriteria(AchievementFrameAchievementsObjectives, 1)");
  const oddRows = loggedIn(ACHIEVEMENT_ENV + `
    local box = AchievementFrameAchievements.ScrollBox box:Acquire(1) box:Acquire({}) AchievementFrame.Categories.ScrollBox:Acquire({ Button = 1 }) AchievementFrameComparison.AchievementContainer.ScrollBox:Acquire(1)
    local plain = CreateFrame("Button", nil, box) plain.Tracked = {} box:Acquire(plain) AchievementFrame.Header.Title = 1 AchievementFrameSummaryCategoriesHeaderTitle = {}`);
  oddRows.fire("ADDON_LOADED", "Blizzard_AchievementUI");
  oddRows.eval("AchievementFrame:Show()");
  expect([odd, oddRows, oddBars].map((a) => a.eval("return #ns.errors")), "odd parts are skipped").toEqual([0, 0, 0]);
});

// TEST-ONLY auction house panels (Shared/Blizzard_AuctionHouseFrame.xml, SearchBar, SellFrame, ItemBuyFrame, CommoditiesBuyFrame,
// BuyDialog; Mainline/Blizzard_AuctionHouseCategoriesList.xml, ItemList.xml, AuctionsFrame.xml): __ah(window) gives a window its
// money bar, search bar, categories, nine result lists, three forms, buy and bid frames, sub tabs and buy dialog.
const AH_ENV = `${READERS_ENV}
  AuctionHouseFilterButton_SetUp = function(button, info)
    button.Text:SetTextColor(1, 0.82, 0) button.NormalTexture:SetAlpha(1) button.SelectedTexture:SetShown(info.selected)
  end
  function __ahMoney(parent)
    local f = CreateFrame("Frame", nil, parent)
    for _, key in ipairs({ "GoldDisplay", "SilverDisplay", "CopperDisplay" }) do
      local d = CreateFrame("Frame", nil, f) d.Icon, d.Text = __art(d), __text(d, "12") f[key] = d
    end
    function f:SetFontObject() for _, key in ipairs({ "GoldDisplay", "SilverDisplay", "CopperDisplay" }) do self[key].Text:SetFont("TEST-ONLY-GAME", 13, "") end end
    f.SetFontAndIconDisabled = f.SetFontObject
    return f
  end
  function __ahLargeInput(parent)
    local f = CreateFrame("Frame", nil, parent)
    for _, key in ipairs({ "GoldBox", "SilverBox", "CopperBox" }) do f[key] = CreateFrame("EditBox", nil, f) __art(f[key]) f[key].Icon = __art(f[key]) end
    return f
  end
  function __ahList(parent)
    local list = __well(nil, parent)
    list.ResultsText, list.HeaderContainer = __text(list, "No results"), CreateFrame("Frame", nil, list)
    list.LoadingSpinner = CreateFrame("Frame", nil, list) list.LoadingSpinner.SearchingText = __text(list.LoadingSpinner, "Searching")
    list.RefreshFrame = CreateFrame("Frame", nil, list) list.RefreshFrame.TotalQuantity = __text(list.RefreshFrame, "12 items")
    list.RefreshFrame.RefreshButton = __mkbutton(list.RefreshFrame, "Icon")
    list.ScrollBox = __list(list)
    function list:UpdateTableBuilderLayout() __mkbutton(self.HeaderContainer, "Arrow") end
    return list
  end
  function __ahLine(box, summary)
    local row = CreateFrame("Button", nil, box)
    row.NormalTexture, row.HighlightTexture, row.SelectedHighlight = __art(row), __art(row), __art(row)
    row.SelectedHighlight:Hide()
    if summary then row.Text, row.Icon = __text(row, "All auctions"), __art(row) end
    return box:Acquire(row)
  end
  function __ahCategory(box)
    local b = CreateFrame("Button", nil, box)
    b.NormalTexture, b.HighlightTexture, b.SelectedTexture, b.Lines, b.Text = __art(b), __art(b), __art(b), __art(b), __text(b, "Weapons")
    b.SelectedTexture:Hide()
    return box:Acquire(b)
  end
  function __ahForm(parent)
    local form = __well(nil, parent) form.CreateAuctionLabel, form.CreateAuctionTabLeft, form.ItemDisplay = __text(form, "Create Auction"), __art(form), __well(nil, form)
    local function row(key, fill) local r = CreateFrame("Frame", nil, form) r.Label = __text(r, key) fill(r) form[key] = r end
    row("QuantityInput", function(r) r.InputBox = CreateFrame("EditBox", nil, r) __art(r.InputBox) r.MaxButton = __mkbutton(r) end)
    row("PriceInput", function(r)
      r.MoneyInputFrame, r.LabelTitle = __ahLargeInput(r), __text(r, "Buyout")
      -- AuctionHouseSellFrame SetLabelColor (Blizzard_AuctionHouseUI/Shared/Blizzard_AuctionHouseSellFrame.lua:22-25) paints both labels.
      function r:SetLabelColor(c) self.Label:SetTextColor(c:GetRGB()) self.LabelTitle:SetTextColor(c:GetRGB()) end
    end)
    row("SecondaryPriceInput", function(r) r.LabelTitle, r.MoneyInputFrame = __text(r, "Bid"), __ahLargeInput(r) end)
    row("Duration", function(r) r.Dropdown = __mkbutton(r, "Arrow") end)
    for _, key in ipairs({ "Deposit", "TotalPrice", "UnitPrice" }) do row(key, function(r) r.MoneyDisplayFrame = __ahMoney(r) end) end
    form.PostButton, form.BuyButton, form.BuyoutModeCheckButton = __mkbutton(form), __mkbutton(form), __mkcheck(form)
    return form
  end
  function __ahBid(parent) local b = CreateFrame("Frame", nil, parent) b.BidAmount, b.BidButton = __moneyInput(nil, b), __mkbutton(b) return b end
  function __ahBuyout(parent) local b = CreateFrame("Frame", nil, parent) b.BuyoutButton = __mkbutton(b) return b end
  function __ah(f)
    f.MoneyFrameInset, f.MoneyFrameBorder = __well(nil, f), CreateFrame("Frame", nil, f) __art(f.MoneyFrameBorder)
    f.MoneyFrameBorder.MoneyFrame = __ahMoney(f.MoneyFrameBorder)
    local bar = CreateFrame("Frame", nil, f) f.SearchBar = bar
    bar.SearchBox, bar.SearchButton, bar.FilterButton, bar.FavoritesSearchButton = __mkbox(bar), __mkbutton(bar), __mkbutton(bar, "Arrow"), __mkbutton(bar, "Icon")
    f.CategoriesList = __well(nil, f) f.CategoriesList.ScrollBox = __list(f.CategoriesList)
    f.BrowseResultsFrame = CreateFrame("Frame", nil, f) f.BrowseResultsFrame.ItemList = __ahList(f.BrowseResultsFrame)
    f.ItemSellList, f.CommoditiesSellList, f.ItemSellFrame, f.CommoditiesSellFrame = __ahList(f), __ahList(f), __ahForm(f), __ahForm(f)
    local cb = CreateFrame("Frame", nil, f) f.CommoditiesBuyFrame = cb
    cb.BackButton, cb.BuyDisplay, cb.ItemList = __mkbutton(cb), __ahForm(cb), __ahList(cb)
    local ib = CreateFrame("Frame", nil, f) f.ItemBuyFrame = ib
    ib.BackButton, ib.ItemDisplay, ib.ItemList, ib.BuyoutFrame, ib.BidFrame = __mkbutton(ib), __well(nil, ib), __ahList(ib), __ahBuyout(ib), __ahBid(ib)
    local af = CreateFrame("Frame", nil, f) f.AuctionsFrame = af
    af.AuctionsTab, af.BidsTab, af.CancelAuctionButton = __mkbutton(af, "Left"), __mkbutton(af, "Left"), __mkbutton(af)
    af.BuyoutFrame, af.BidFrame, af.ItemDisplay = __ahBuyout(af), __ahBid(af), __well(nil, af)
    af.SummaryList = __well(nil, af) af.SummaryList.ScrollBox = __list(af.SummaryList)
    af.AllAuctionsList, af.BidsList, af.ItemList, af.CommoditiesList = __ahList(af), __ahList(af), __ahList(af), __ahList(af)
    local d = CreateFrame("Frame", nil, f) f.BuyDialog = d
    d.Border, d.PriceFrame = CreateFrame("Frame", nil, d), __ahMoney(d) __art(d.Border)
    d.BuyNowButton, d.CancelButton, d.OkayButton = __mkbutton(d), __mkbutton(d), __mkbutton(d)
  end
  -- TEST-ONLY readers: __ahTile(frame) a list or well as a sunk inset with its art faded; __ahThemed(money) whether a money display's figures are in the theme font.
  function __ahTile(f) return __faded(f) and f.NineSlice.__alpha == 0 and __sunk(f) end
  -- TEST-ONLY: __ahBare(frame) an inset faded with no panel of its own (a line that sits on the window's panel).
  function __ahBare(f) return __faded(f) and f.NineSlice.__alpha == 0 and not __sunk(f) end
  function __ahThemed(m) return __themed(m.GoldDisplay.Text) and __themed(m.SilverDisplay.Text) and __themed(m.CopperDisplay.Text) and m.GoldDisplay.Icon:GetAlpha() == 1 end
  function __ahLit(fs) return fs.__textColor ~= nil and fs.__textColor[1] == (ns.Theme.RGB("text")) end
  function __ahForms(f)
    local out = {}
    for _, form in ipairs({ f.ItemSellFrame, f.CommoditiesSellFrame, f.CommoditiesBuyFrame.BuyDisplay }) do
      local boxes = true
      for _, key in ipairs({ "GoldBox", "SilverBox", "CopperBox" }) do
        for _, row in ipairs({ form.PriceInput.MoneyInputFrame, form.SecondaryPriceInput.MoneyInputFrame }) do
          local box = row[key] boxes = boxes and __faded(box, box.Icon) and box.Icon:GetAlpha() == 1
        end
      end
      out[#out + 1] = { tile = __ahTile(form), item = __ahTile(form.ItemDisplay), head = form.CreateAuctionLabel:GetText() == "CREATE AUCTION" and form.CreateAuctionTabLeft.__alpha == 0,
        labels = __ahLit(form.QuantityInput.Label) and __ahLit(form.SecondaryPriceInput.LabelTitle) and __ahLit(form.Duration.Label),
        quantity = __faded(form.QuantityInput.InputBox) and __button(form.QuantityInput.MaxButton), boxes = boxes,
        duration = __button(form.Duration.Dropdown) and form.Duration.Dropdown.Arrow.__alpha == 0 and __downArrows(form.Duration.Dropdown) == 1,
        money = __ahThemed(form.Deposit.MoneyDisplayFrame) and __ahThemed(form.TotalPrice.MoneyDisplayFrame) and __ahThemed(form.UnitPrice.MoneyDisplayFrame),
        buttons = __button(form.PostButton) and __button(form.BuyButton), check = ns.Theme.CheckParts(form.BuyoutModeCheckButton) ~= nil and __ahLit(form.BuyoutModeCheckButton.Text) }
    end
    return out
  end
  function __ahLists(f)
    local lists, n = { f.BrowseResultsFrame.ItemList, f.ItemSellList, f.CommoditiesSellList, f.CommoditiesBuyFrame.ItemList, f.ItemBuyFrame.ItemList,
      f.AuctionsFrame.AllAuctionsList, f.AuctionsFrame.BidsList, f.AuctionsFrame.ItemList, f.AuctionsFrame.CommoditiesList }, 0
    for _, list in ipairs(lists) do
      if __ahTile(list) and __ahLit(list.ResultsText) and __ahLit(list.LoadingSpinner.SearchingText) and __themed(list.RefreshFrame.TotalQuantity)
        and __button(list.RefreshFrame.RefreshButton) and list.RefreshFrame.RefreshButton.Icon.__alpha == 1 then n = n + 1 end
    end
    return { lists = n, total = #lists }
  end
  -- The window's other parts, as the skin leaves them.
  function __ahParts(f)
    local bar, ib, af, d = f.SearchBar, f.ItemBuyFrame, f.AuctionsFrame, f.BuyDialog
    local function boxed(b) return __faded(b, b.texture) and b.texture.__alpha == 1 end
    return {
      money = __ahBare(f.MoneyFrameInset) and __faded(f.MoneyFrameBorder) and __ahThemed(f.MoneyFrameBorder.MoneyFrame),
      search = __box(bar.SearchBox) and __button(bar.SearchButton) and __button(bar.FilterButton) and bar.FilterButton.Arrow.__alpha == 0
        and __button(bar.FavoritesSearchButton) and bar.FavoritesSearchButton.Icon.__alpha == 1,
      categories = __ahTile(f.CategoriesList),
      buttons = __button(ib.BackButton) and __button(ib.BuyoutFrame.BuyoutButton) and __button(ib.BidFrame.BidButton) and __button(f.CommoditiesBuyFrame.BackButton)
        and __button(af.CancelAuctionButton) and __button(af.BuyoutFrame.BuyoutButton) and __button(af.BidFrame.BidButton),
      bids = boxed(ib.BidFrame.BidAmount.gold) and boxed(af.BidFrame.BidAmount.copper),
      headers = __ahTile(ib.ItemDisplay) and __ahTile(af.ItemDisplay) and __ahTile(af.SummaryList),
      tabs = __faded(af.AuctionsTab) and __faded(af.BidsTab) and select("#", af.AuctionsTab:GetRegions()) > 1
        and ns.Theme.CornerAt(af.AuctionsTab, "BOTTOMLEFT") == 0 and ns.Theme.CornerAt(af.AuctionsTab, "TOPLEFT") > 0,
      dialog = d.Border:GetAlpha() == 0 and select("#", d:GetRegions()) > 0 and __button(d.BuyNowButton) and __button(d.CancelButton) and __button(d.OkayButton) and __ahThemed(d.PriceFrame),
      painted = ns.Theme.PaintedCount(), errors = #ns.errors,
    }
  end
`;
const AH_WINDOW = `${AH_ENV} __ah(__window("AuctionHouseFrame"))`;
const OFF_WINDOWS = "VanguardDB.profiles = { Default = { Windows = { windows = false } } }";
it("R3.5 the auction house panels: money bar, search bar, categories, lists, forms, buy frames, tabs and the dialog in the theme", () => {
  const addon = loggedIn(AH_WINDOW);
  addon.fire("ADDON_LOADED", "Blizzard_AuctionHouseUI");
  addon.eval("AuctionHouseFrame:Show()");
  const parts = addon.eval("return __ahParts(AuctionHouseFrame)");
  expect(parts, "the money well and plate, the search bar with its magnifier, arrow and star kept, the category tile, the push buttons, bid boxes, item headers, sub tabs and buy dialog").toMatchObject({
    money: true, search: true, categories: true, buttons: true, bids: true, headers: true, tabs: true, dialog: true, errors: 0,
  });
  expect(addon.eval("return __ahLists(AuctionHouseFrame)"), "all nine result lists: an inset, light texts, the refresh tile with its picture").toEqual({ lists: 9, total: 9 });
  const form = { tile: true, item: true, head: true, labels: true, quantity: true, boxes: true, duration: true, money: true, buttons: true, check: true };
  expect(addon.eval("return __ahForms(AuctionHouseFrame)"), "the item and commodity sell forms and the commodity buy display: tiles, section head, labelled rows, large money boxes with their coins, buttons, check box").toEqual([form, form, form]);
  expect(windowState(addon, "AuctionHouseFrame"), "and the window skin as ever").toMatchObject({ art: 0, panel: true, title: true });
  addon.eval("AuctionHouseFrame:Hide() AuctionHouseFrame:Show()");
  expect(addon.eval("return __ahParts(AuctionHouseFrame)").painted, "a second show paints nothing new").toBe(parts.painted);
});
// The item sell form's price row: UpdatePostState (Shared/Blizzard_AuctionHouseItemSellFrame.lua:402-413) calls SetLabelColor
// with RED_FONT_COLOR for a buyout under the bid, else NORMAL_FONT_COLOR, on every item, price and quantity change.
const LABEL_COLORS = `
  NORMAL_FONT_COLOR = { GetRGB = function() return 1, 0.82, 0 end }
  RED_FONT_COLOR = { GetRGB = function() return 1, 0.1, 0.1 end }
  function __price() return AuctionHouseFrame.ItemSellFrame.PriceInput end
  function __priceReds() local p = __price() return { p.Label.__textColor[2], p.LabelTitle.__textColor[2], ns.Theme.ColorToken(p.Label) } end`;
it("H46-25-100 the price row's labels stay light when the game paints them gold, and red survives a refresh and a second show", () => {
  const addon = loggedIn(`${AH_WINDOW} ${LABEL_COLORS}`);
  addon.fire("ADDON_LOADED", "Blizzard_AuctionHouseUI");
  addon.eval("AuctionHouseFrame:Show()");
  const light = addon.eval("return (ns.Theme.RGB('text'))");
  addon.eval("__price():SetLabelColor(NORMAL_FONT_COLOR)");
  expect(addon.eval("return __ahLit(__price().Label) and __ahLit(__price().LabelTitle)"), "gold from the game goes back to the text colour").toBe(true);
  expect(addon.eval("return __priceReds()[3]"), "and keeps its token").toBe("text");
  addon.eval("__price():SetLabelColor(RED_FONT_COLOR) ns.Theme.Refresh()");
  expect(addon.eval("return __priceReds()"), "red stays red after a theme refresh, with no token").toEqual([0.1, 0.1]);
  addon.eval("AuctionHouseFrame:Hide() AuctionHouseFrame:Show()");
  expect(addon.eval("return __priceReds()[1]"), "and after the window is shown again").toBe(0.1);
  addon.eval("__price():SetLabelColor(NORMAL_FONT_COLOR)");
  expect([addon.eval("return __ahLit(__price().Label)"), addon.eval("return (ns.Theme.RGB('text'))"), addon.eval("return #ns.errors")], "light again when the buyout is fine").toEqual([true, light, 0]);
});
it("R3.6 the auction house panels: one part that fails is named and the rest are still dressed; labels and the money line have room", () => {
  expectErrors(/^auction house CommoditiesSellList: eval:\d+: TEST-ONLY layout$/);
  const addon = loggedIn(`${AH_WINDOW}
    local f = AuctionHouseFrame
    f.CommoditiesSellList.HeaderContainer = { GetChildren = function() error("TEST-ONLY layout") end }
    f.SearchBar.FilterButton.Text = __text(f.SearchBar.FilterButton, "Filter")
    __tabLabel = __text(f.AuctionsFrame.AuctionsTab, "Auctions") __tabLabel:SetTextColor(1, 0.82, 0)
    f.AuctionsFrame.AuctionsTab.GetFontString = function() return __tabLabel end`);
  addon.fire("ADDON_LOADED", "Blizzard_AuctionHouseUI");
  addon.eval("AuctionHouseFrame:Show()");
  expect(addon.eval("return #ns.errors"), "the broken list is reported, under its own path").toBeGreaterThan(0);
  expect(addon.eval("return { __ahTile(AuctionHouseFrame.ItemSellList), __ahTile(AuctionHouseFrame.AuctionsFrame.AllAuctionsList), __ahTile(AuctionHouseFrame.AuctionsFrame.SummaryList) }"), "lists after it are dressed").toEqual([true, true, true]);
  expect(addon.eval("return __ahForms(AuctionHouseFrame)").every((form) => form.tile && form.buttons && form.check), "and so are the forms").toBe(true);
  expect(addon.eval("local _, rel, rp, x, y = AuctionHouseFrame.SearchBar.FilterButton.Text:GetPoint() return { rp, x, y }"), "the Filter label is centred in its button").toEqual(["CENTER", 0, 0]);
  expect(addon.eval("local p, rel, rp, x = AuctionHouseFrame.SearchBar.FilterButton:GetPoint() return { p, rel == AuctionHouseFrame.SearchBar.SearchButton, rp, x }"), "the Filter button sits just left of Search").toEqual(["RIGHT", true, "LEFT", -4]);
  expect(addon.eval("local p, rel, rp, x, y = AuctionHouseFrame.MoneyFrameInset:GetPoint() return { p, rel == AuctionHouseFrame.CategoriesList, rp, x, y }"), "the money well hangs T.SPACE.tight under the category list, edge to edge").toEqual(["TOPLEFT", true, "BOTTOMLEFT", 0, -4]);
  expect(addon.eval("local p, rel, rp, x = AuctionHouseFrame.MoneyFrameBorder.MoneyFrame:GetPoint() return { p, rel == AuctionHouseFrame.MoneyFrameInset, x }"), "the money line is centred in the well, set in from its edge").toEqual(["RIGHT", true, -8]);
  expect(addon.eval("return __tabLabel.__textColor[1] ~= 1 and (__tabLabel.__textColor[1] == (ns.Theme.RGB('text')) or __tabLabel.__textColor[1] == (ns.Theme.RGB('text2')))"), "a tab's label is in the text colours, not gold").toBe(true);
});
it("H66-a-2 the auction house panels: side by side wells keep one even gutter and level tops", () => {
  // Interface/AddOns/Blizzard_AuctionHouseUI/Shared/Blizzard_AuctionHouseFrame.xml 135-137, Mainline/Blizzard_AuctionHouseAuctionsFrame.xml 136, Shared/Blizzard_AuctionHouseBrowseResultsFrame.xml 14-16.
  const addon = loggedIn(`${AH_WINDOW}
    local f = AuctionHouseFrame
    f.ItemSellList:SetPoint("TOPLEFT", f.ItemSellFrame, "TOPRIGHT", 1, 0) f.ItemSellList:SetPoint("RIGHT", f, "RIGHT", -5, 0)
    f.ItemSellList:SetPoint("BOTTOMLEFT", f.ItemSellFrame, "BOTTOMRIGHT", 1, 0)
    local af = f.AuctionsFrame af.AllAuctionsList:SetPoint("TOP", af.SummaryList, "TOP", 0, -1)
    f.BrowseResultsFrame.ItemList:SetPoint("TOPLEFT", f.BrowseResultsFrame, "TOPLEFT", 0, -1)`);
  addon.fire("ADDON_LOADED", "Blizzard_AuctionHouseUI");
  addon.eval("AuctionHouseFrame:Show()");
  // Reads one anchor of a frame.
  const point = (path, name) => addon.eval(`local _, rel, rp, x, y = ${path}:GetPointByName("${name}") return { rp, x, y }`);
  expect(point("AuctionHouseFrame.ItemSellList", "TOPLEFT"), "the sell list starts T.SPACE.tight right of the form, top edge to top edge").toEqual(["TOPRIGHT", 4, 0]);
  expect(point("AuctionHouseFrame.ItemSellList", "BOTTOMLEFT"), "and ends level with it").toEqual(["BOTTOMRIGHT", 4, 0]);
  expect(point("AuctionHouseFrame.ItemSellList", "RIGHT"), "its right margin is the game's").toEqual(["RIGHT", -5, 0]);
  expect(point("AuctionHouseFrame.AuctionsFrame.AllAuctionsList", "TOP"), "the auctions list is level with the summary list").toEqual(["TOP", 0, 0]);
  expect(point("AuctionHouseFrame.BrowseResultsFrame.ItemList", "TOPLEFT"), "the browse results are level with the categories").toEqual(["TOPLEFT", 0, 0]);
  expect(addon.eval("return #ns.errors"), "no error").toBe(0);
});
it("the Auctions page lines up (Cliff, 0.9.16): its tabs over the summary list, Cancel Auction under the lists' edge, headers to the list's edge", () => {
  // Interface/AddOns/Blizzard_AuctionHouseUI/Mainline/Blizzard_AuctionHouseAuctionsFrame.xml 56-94 and ItemList.xml 55-64 (Classic's the same).
  const addon = loggedIn(`${AH_WINDOW}
    local af = AuctionHouseFrame.AuctionsFrame
    af.AuctionsTab:SetPoint("TOPLEFT", af, "TOPLEFT", 47, -1)
    af.CancelAuctionButton:SetPoint("BOTTOMRIGHT", af, "BOTTOMRIGHT", -3, -22)
    af.SummaryList:SetPoint("TOP", af.AuctionsTab, "BOTTOM", 0, 2) af.SummaryList:SetPoint("BOTTOM", af.CancelAuctionButton, "TOP", 0, 0)
    af.SummaryList:SetPoint("LEFT", af, "LEFT", -1, 0)
    af.ItemDisplay:SetPoint("TOP", af.AuctionsTab, "BOTTOM", 0, 2)
    af.AllAuctionsList:SetPoint("TOP", af.SummaryList, "TOP", 0, -1) af.AllAuctionsList:SetPoint("RIGHT", af, "RIGHT", -5, 0)
    af.AllAuctionsList.HeaderContainer = CreateFrame("Frame", nil, af.AllAuctionsList)
    af.AllAuctionsList.HeaderContainer:SetPoint("TOPRIGHT", af.AllAuctionsList, "TOPRIGHT", -26, -1)`);
  addon.fire("ADDON_LOADED", "Blizzard_AuctionHouseUI");
  addon.eval("AuctionHouseFrame:Show()");
  // Reads one anchor of a part of the Auctions page.
  const point = (key, name) => addon.eval(`local _, rel, rp, x, y = AuctionHouseFrame.AuctionsFrame.${key}:GetPointByName("${name}") return { rp, x, y }`);
  expect(point("AuctionsTab", "TOPLEFT"), "the Auctions tab starts at the summary list's left edge").toEqual(["TOPLEFT", -1, -1]);
  expect([point("SummaryList", "TOP"), point("ItemDisplay", "TOP")], "the list and item header hung from the tab keep their place").toEqual([["BOTTOM", 48, 2], ["BOTTOM", 48, 2]]);
  expect(point("CancelAuctionButton", "BOTTOMRIGHT"), "Cancel Auction's right edge is the lists' right edge").toEqual(["BOTTOMRIGHT", -5, -22]);
  expect(point("SummaryList", "BOTTOM"), "the lists end T.SPACE.tight above it").toEqual(["TOP", 0, 4]);
  expect(point("AllAuctionsList.HeaderContainer", "TOPRIGHT"), "the headers reach the bar's room from the list's edge").toEqual(["TOPRIGHT", -17, -1]);
  expect(addon.eval("return #ns.errors"), "no error").toBe(0);
});
it("the Auctions page laid out otherwise (no anchors to read) is left as it is", () => {
  const addon = loggedIn(AH_WINDOW);
  addon.fire("ADDON_LOADED", "Blizzard_AuctionHouseUI");
  addon.eval("AuctionHouseFrame:Show() ns.GetModule('Windows').AlignAuctionsPage(nil)");
  expect(addon.eval("return { AuctionHouseFrame.AuctionsFrame.AuctionsTab:GetNumPoints(), #ns.errors }")).toEqual([0, 0]);
});
it("R3.5 the auction house panels: the money lines take the theme font back after the game sets its own", () => {
  const addon = loggedIn(AH_WINDOW);
  addon.fire("ADDON_LOADED", "Blizzard_AuctionHouseUI");
  addon.eval("AuctionHouseFrame:Show()");
  // Whether the window's money line and the dialog's price line are in the theme font.
  const themed = () => addon.eval("return { __ahThemed(AuctionHouseFrame.MoneyFrameBorder.MoneyFrame), __ahThemed(AuctionHouseFrame.BuyDialog.PriceFrame) }");
  addon.eval("AuctionHouseFrame.MoneyFrameBorder.MoneyFrame:SetFontObject() AuctionHouseFrame.BuyDialog.PriceFrame:SetFontAndIconDisabled(true)");
  expect(themed(), "the game's font object and its disabled look both followed").toEqual([true, true]);
  addon.eval("AuctionHouseFrame:Hide() AuctionHouseFrame:Show() AuctionHouseFrame.MoneyFrameBorder.MoneyFrame:SetFontObject()");
  expect(themed(), "still themed after showing again").toEqual([true, true]);
});
// The lit look of a row (the selected fill and rail), or null when T.Row never dressed it.
const rowLit = (addon, row) => addon.eval(`local p = ns.Theme.RowParts(${row}) return p and { p.fill:IsShown(), p.rail:IsShown() } or false`);
it("R3.5 the auction house panels: result lines are theme rows lit with the game's selected highlight, header buttons follow the columns", () => {
  const addon = loggedIn(AH_WINDOW + `
    __early = __ahLine(AuctionHouseFrame.BrowseResultsFrame.ItemList.ScrollBox)`);
  addon.fire("ADDON_LOADED", "Blizzard_AuctionHouseUI");
  addon.eval("AuctionHouseFrame:Show()");
  expect(addon.eval("return { __faded(__early), __early.NormalTexture.__alpha, __early.HighlightTexture.__alpha }"), "a line that was there: stripe, hover and selected art faded").toEqual([true, 0, 0]);
  expect(rowLit(addon, "__early"), "not selected").toEqual([false, false]);
  addon.eval("__early.SelectedHighlight:Show()");
  expect(rowLit(addon, "__early"), "the game shows its highlight: the one selected look").toEqual([true, true]);
  addon.eval("__early.SelectedHighlight:Hide()");
  expect(rowLit(addon, "__early"), "hides it").toEqual([false, false]);
  addon.eval("__early.SelectedHighlight:SetShown(true)");
  expect(rowLit(addon, "__early"), "or sets it shown").toEqual([true, true]);
  addon.eval("__early.SelectedHighlight:SetAlpha(1)");
  expect(addon.eval("return __early.SelectedHighlight:GetAlpha()"), "the game sets the highlight's alpha after showing it: faded again").toBe(0);
  addon.eval(`__late = __ahLine(AuctionHouseFrame.ItemBuyFrame.ItemList.ScrollBox) __late.SelectedHighlight:Show() __sum = __ahLine(AuctionHouseFrame.AuctionsFrame.SummaryList.ScrollBox, true)`);
  expect(rowLit(addon, "__late"), "a line acquired later is dressed, and follows its highlight").toEqual([true, true]);
  expect(addon.eval("return { __faded(__sum, __sum.Icon), __sum.Icon:GetAlpha(), __ahLit(__sum.Text), ns.Theme.RowParts(__sum) ~= nil }"), "a summary line keeps its icon and has its name in the text colour").toEqual([true, 1, true, true]);
  const list = "AuctionHouseFrame.BrowseResultsFrame.ItemList";
  expect(addon.eval(`return select("#", ${list}.HeaderContainer:GetChildren())`), "no header buttons before the game lays the columns out").toBe(0);
  addon.eval(`${list}:UpdateTableBuilderLayout() ${list}:UpdateTableBuilderLayout()`);
  // The game shows the Arrow on the sorted column only (Blizzard_AuctionHouseTableBuilder.lua SetArrowState), so a
  // hidden Arrow must leave no theme arrow behind.
  expect(addon.eval(`local h = ${list}.HeaderContainer:GetChildren() h.Arrow:Hide() return { __button(h), h.Arrow:GetAlpha(), h.Arrow:IsShown(), __downArrows(h) }`), "the header button is a theme button that keeps its sort arrow, and shows none on an unsorted column").toEqual([true, 1, false, 0]);
  expect(addon.eval(`local h = ${list}.HeaderContainer:GetChildren() h.Arrow:Show() return { h.Arrow:IsShown(), h.Arrow:GetAlpha(), __downArrows(h) }`), "the game's arrow shows on the sorted column").toEqual([true, 1, 0]);
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});
it("R3.5 the auction house panels: category rows are theme rows, lit with the game's selection and put right after each set-up", () => {
  const addon = loggedIn(AH_WINDOW + `
    __cat = __ahCategory(AuctionHouseFrame.CategoriesList.ScrollBox)`);
  addon.fire("ADDON_LOADED", "Blizzard_AuctionHouseUI");
  addon.eval("AuctionHouseFrame:Show()");
  expect([rowLit(addon, "__cat"), addon.eval("return { __cat.NormalTexture.__alpha, __ahLit(__cat.Text) }")], "a row that was there: dressed, not selected, art faded, text light").toEqual([[false, false], [0, true]]);
  addon.eval("AuctionHouseFilterButton_SetUp(__cat, { selected = true })");
  expect([rowLit(addon, "__cat"), addon.eval("return { __cat.NormalTexture.__alpha, __ahLit(__cat.Text) }")], "the game sets it up again, selected and gold: the look follows, art and text put right").toEqual([[true, true], [0, true]]);
  addon.eval("__cat.NormalTexture:SetAlpha(1) AuctionHouseFilterButton_SetUp(__cat, { selected = false })");
  expect([rowLit(addon, "__cat"), addon.eval("return __cat.NormalTexture.__alpha")], "and deselected").toEqual([[false, false], 0]);
  addon.eval("__fresh = CreateFrame('Button', nil, AuctionHouseFrame.CategoriesList.ScrollBox) __fresh.NormalTexture, __fresh.SelectedTexture, __fresh.Text = __art(__fresh), __art(__fresh), __text(__fresh, 'Armor') __fresh.SelectedTexture:Hide() AuctionHouseFilterButton_SetUp(__fresh, { selected = true })");
  expect(rowLit(addon, "__fresh"), "a row first met in a set-up is dressed there").toEqual([true, true]);
  addon.eval("__cat.Text:SetTextColor(1, 0.82, 0) __wfgStub.hover(__cat) __cat.Text:SetTextColor(1, 0.82, 0) __wfgStub.hover(nil)");
  expect(addon.eval("return __ahLit(__cat.Text)"), "the gold the game puts back when the mouse leaves is made light again").toBe(true);
  addon.eval("AuctionHouseFrame:Hide() AuctionHouseFrame:Show() __cat.Text:SetTextColor(1, 0.82, 0) __wfgStub.hover(__cat) __wfgStub.hover(nil)");
  expect(addon.eval("return { __ahLit(__cat.Text), #ns.errors }"), "still light after showing again, with no error").toEqual([true, 0]);
});
it("R3.5 the auction house panels: a category row's leave hook is added once however often the window shows and the game sets the row up", () => {
  const addon = loggedIn(AH_WINDOW + `
    __cat = __ahCategory(AuctionHouseFrame.CategoriesList.ScrollBox)
    __leaves = 0
    local hook = __cat.HookScript
    -- TEST-ONLY spy: how many OnLeave hooks the row gets.
    __cat.HookScript = function(self, script, fn) if script == "OnLeave" then __leaves = __leaves + 1 end return hook(self, script, fn) end`);
  addon.fire("ADDON_LOADED", "Blizzard_AuctionHouseUI");
  addon.eval("AuctionHouseFrame:Show()");
  const first = addon.eval("return __leaves");
  addon.eval("AuctionHouseFrame:Hide() AuctionHouseFrame:Show() AuctionHouseFilterButton_SetUp(__cat, { selected = true }) AuctionHouseFilterButton_SetUp(__cat, { selected = false })");
  expect(first, "the row got its leave hooks").toBeGreaterThan(0);
  expect(addon.eval("return __leaves"), "and a second show or two set-ups add none").toBe(first);
});
it("the skin's once-only hook helpers run a hook once however often they are asked for it", () => {
  const addon = loggedIn(`${WINDOWS_ENV}
    __GW = ns.GetModule("Windows")
    __runs = { after = 0, global = 0, script = 0 }
    -- TEST-ONLY frame and global.
    __frame = CreateFrame("Frame", nil, UIParent) function __frame:Method() end
    TEST_ONLY_GLOBAL = function() end`);
  addon.eval(`
    for _ = 1, 2 do
      __GW.HookAfter(__frame, "Method", function() __runs.after = __runs.after + 1 end)
      __GW.HookGlobalOnce("TEST_ONLY_GLOBAL", "test global", function() __runs.global = __runs.global + 1 end)
      __GW.HookScriptOnce(__frame, "OnShow", "test script", function() __runs.script = __runs.script + 1 end)
    end
    __frame:Method() TEST_ONLY_GLOBAL() __frame:Hide() __frame:Show()`);
  expect(addon.eval("return { __runs.after, __runs.global, __runs.script, #ns.errors }"), "each hook ran once").toEqual([1, 1, 1, 0]);
});
it("R3.5 the auction house panels: with Vanguard's own page on or off the game's panels are dressed and the page is the same", () => {
  const dress = "__ah(AuctionHouseFrame) AuctionHouseFrame:Hide() AuctionHouseFrame:Show()";
  const on = loggedIn(AH_ENV);
  on.world.openAuctionHouse();
  on.update(0);
  on.eval(dress);
  const off = loggedIn(AH_ENV, { savedVariables: "VanguardDB.profiles = { Default = { AuctionHelper = { panel = false } } }" });
  off.world.openAuctionHouse();
  off.update(0);
  off.eval(dress);
  // The window's parts and lists as dressed, the number of tabs and of errors.
  const state = (a) => a.eval("local p = __ahParts(AuctionHouseFrame) return { p.money, p.search, p.categories, p.buttons, p.dialog, __ahLists(AuctionHouseFrame).lists, #AuctionHouseFrame.Tabs, p.errors }");
  expect(state(on), "the page on: its page row built beside the game's three tabs, and the game's panels dressed").toEqual([true, true, true, true, true, 9, 3, 0]);
  expect(state(off), "the page off: the game's three tabs, the same panels dressed").toEqual([true, true, true, true, true, 9, 3, 0]);
  expect([on.frame("Vanguard_AuctionShopping") !== null, off.frame("Vanguard_AuctionShopping")], "the page exists only while it is on").toEqual([true, null]);
});
it("R3.5 the auction house panels: the windows group off leaves them the game's; a bare or odd window loads cleanly", () => {
  const off = loggedIn(AH_WINDOW, { savedVariables: OFF_WINDOWS });
  off.fire("ADDON_LOADED", "Blizzard_AuctionHouseUI");
  off.eval("AuctionHouseFrame:Show()");
  expect(off.eval("return __ahParts(AuctionHouseFrame)"), "nothing faded or painted").toMatchObject({ money: false, search: false, categories: false, buttons: false, dialog: false });
  const bare = loggedIn(`${WINDOWS_ENV}__window("AuctionHouseFrame")`);
  bare.fire("ADDON_LOADED", "Blizzard_AuctionHouseUI");
  bare.eval("AuctionHouseFrame:Show()");
  expect([windowState(bare, "AuctionHouseFrame").panel, bare.eval("return #ns.errors"), bare.eval("return ns.notes")], "a window without a search bar keeps the game's look and says so once, under Left off").toEqual([false, 0, ["window AuctionHouseFrame: skin left off, the game's window has no SearchBar"]]);
  const odd = loggedIn(`${AH_WINDOW}
    local f = AuctionHouseFrame f.MoneyFrameBorder.MoneyFrame = 1 f.SearchBar = {} f.CategoriesList = {} f.BuyDialog = 1 f.ItemSellFrame = 1 f.CommoditiesSellFrame = { GetRegions = 1 }
    f.CommoditiesBuyFrame.BuyDisplay = { GetRegions = function() end, QuantityInput = 1 } f.ItemBuyFrame.ItemList = {} f.BrowseResultsFrame.ItemList = 1
    f.ItemSellList.HeaderContainer = 1 f.ItemSellList.ScrollBox = {} f.AuctionsFrame.SummaryList = 1 f.AuctionsFrame.AuctionsTab = 1 f.AuctionsFrame.BidFrame = 1
    f.CommoditiesSellList.LoadingSpinner = 1 f.CommoditiesSellList.RefreshFrame = {}`);
  odd.fire("ADDON_LOADED", "Blizzard_AuctionHouseUI");
  odd.eval("AuctionHouseFrame:Show()");
  const oddParts = loggedIn(`${AH_WINDOW}
    local f = AuctionHouseFrame f.MoneyFrameBorder.MoneyFrame.GoldDisplay = 1 f.MoneyFrameBorder.MoneyFrame.SilverDisplay = { Text = 1 } f.BuyDialog.PriceFrame = nil
    f.AuctionsFrame.SummaryList = __well(nil, f) f.AuctionsFrame.SummaryList.ScrollBox = __list(f.AuctionsFrame.SummaryList) f.AuctionsFrame.SummaryList.ScrollBox:Acquire(1)
    f.CategoriesList.ScrollBox:Acquire(1) f.CategoriesList.ScrollBox:Acquire({ HookScript = true })
    f.ItemSellFrame.QuantityInput.InputBox = 1 f.ItemSellFrame.QuantityInput.MaxButton = 1 f.ItemSellFrame.PriceInput = 1`);
  oddParts.fire("ADDON_LOADED", "Blizzard_AuctionHouseUI");
  oddParts.eval("AuctionHouseFrame:Show()");
  expect([odd, oddParts].map((a) => a.eval("return #ns.errors")), "odd parts are skipped").toEqual([0, 0]);
});

it("a scroll box with no view yet waits for its first show; a forbidden money box is left alone", () => {
  const addon = loggedIn(`${READERS_ENV}
    local GW = ns.GetModule("Windows")
    __seen, __view = 0, nil
    __box1 = __list(UIParent)
    __box1.GetView = function() return __view end
    __box1.ForEachFrame = function(self) assert(__view, "no view") end
    GW.WatchRows(__box1, function() __seen = __seen + 1 end)
    GW.WatchRows(__box1, function() end)
    __line = CreateFrame("Frame", nil, UIParent)
    __own, __locked = CreateFrame("EditBox", nil, __line), CreateFrame("EditBox", nil, __line)
    __locked.IsForbidden = function() return true end
    __line.gold, __line.silver = __own, __locked
    GW.SkinMoneyInput(__line)
    GW.WatchRowsLater(CreateFrame("Frame", nil, UIParent), function() end)
    GW.WatchRowsLater({}, function() end)`);
  expect(addon.eval("return #ns.errors"), "no error before the view exists").toBe(0);
  addon.eval("__view = {} __box1.ForEachFrame = function(self, fn) fn({}) end __box1:Hide() __box1:Show()");
  expect(addon.eval("return __seen"), "the show tries again and skins the rows").toBe(1);
  expect(addon.eval("return { select('#', __own:GetRegions()) > 0, select('#', __locked:GetRegions()) }"), "a forbidden box gets nothing drawn on it").toEqual([true, 0]);
  expect(addon.eval("return #ns.errors")).toBe(0);
});

// H45-8-52: a window whose skin is left off (GW.SKIPPED, named under Left off) keeps the game's look, its tabs too.
const BARE_TAB = `
  function __tab(parent, name)
    local b = CreateFrame("Button", name, parent)
    for _, k in ipairs({ "Left", "Middle", "Right" }) do b[k] = b:CreateTexture(nil, "BACKGROUND") end
    return b
  end
`;

it("H45-8-52 windows: a window left off keeps the game's tabs, and a window with all its parts gets Vanguard's", () => {
  const bare = loggedIn(`${WINDOWS_ENV}${BARE_TAB}__window("AuctionHouseFrame") __tab(AuctionHouseFrame, "AuctionHouseFrameTab1")`);
  bare.fire("ADDON_LOADED", "Blizzard_AuctionHouseUI");
  bare.eval("AuctionHouseFrame:Show()");
  expect([windowState(bare, "AuctionHouseFrame").panel, bare.eval("return AuctionHouseFrameTab1.Left.__alpha or -1")], "left off: no panel, the tab's art untouched").toEqual([false, -1]);
  const whole = loggedIn(`${WINDOWS_ENV}${BARE_TAB}__window("CharacterFrame") __tab(CharacterFrame, "CharacterFrameTab1")`);
  whole.eval("CharacterFrame:Show()");
  expect(whole.eval("return CharacterFrameTab1.Left.__alpha"), "a whole window's tab art is faded").toBe(0);
});

// TEST-ONLY SetMoneyFrameColorByFrame as Blizzard_MoneyFrame/Shared/MoneyFrame.lua:311-316 has it (live and forever):
// a font object put on each denomination button, which puts its face on the figure.
const MONEY_COLOR_ENV = `${READERS_ENV}
  __game = CreateFont("TEST_NumberFontNormalRightRed") __game:SetFont("TEST-ONLY-GAME", 12, "")
  function SetMoneyFrameColorByFrame(f)
    for _, key in ipairs({ "GoldButton", "SilverButton", "CopperButton" }) do f[key]:SetNormalFontObject(__game) end
  end
  __window("QuestFrame")
  __moneyLine("QuestProgressRequiredMoneyFrame", QuestFrame)
  __moneyLine("TestOnlyPlainMoney", UIParent)
  for _, key in ipairs({ "GoldButton", "SilverButton", "CopperButton" }) do
    QuestProgressRequiredMoneyFrame[key]:SetFontString(QuestProgressRequiredMoneyFrame[key].Text)
    TestOnlyPlainMoney[key]:SetFontString(TestOnlyPlainMoney[key].Text)
  end`;

it("keeps a dressed money line in the theme font after the game recolours it, and leaves other lines alone", () => {
  const addon = loggedIn(MONEY_COLOR_ENV);
  addon.eval("QuestFrame:Show() ns.GetModule('Windows').SkinMoney(QuestProgressRequiredMoneyFrame)");
  // The font face of a money line's gold figure.
  const face = (line) => addon.eval(`return ${line}.GoldButton.Text:GetFont()`);
  expect(face("QuestProgressRequiredMoneyFrame")).not.toBe("TEST-ONLY-GAME");
  addon.eval("SetMoneyFrameColorByFrame(QuestProgressRequiredMoneyFrame) SetMoneyFrameColorByFrame(TestOnlyPlainMoney)");
  expect(face("QuestProgressRequiredMoneyFrame"), "the dressed line is re-fonted").not.toBe("TEST-ONLY-GAME");
  expect(face("TestOnlyPlainMoney"), "a line no skin dressed stays the game's").toBe("TEST-ONLY-GAME");
  expect(addon.eval("return #ns.errors")).toBe(0);
});
it("H46-C-G6 a lit criterion keeps its token when the window is shown again, and follows a theme change", () => {
  const addon = loggedIn(ACHIEVEMENT_ENV);
  addon.fire("ADDON_LOADED", "Blizzard_AchievementUI");
  addon.eval("AchievementFrame:Show()");
  addon.eval("AchievementObjectives_DisplayCriteria(AchievementFrameAchievementsObjectives, 1)");
  const name = "AchievementFrameAchievementsObjectives.criterias[1].Name";
  addon.eval("AchievementFrame:Hide() AchievementFrame:Show()");
  addon.eval("ns.Theme.Settings().variant = 'vellum' ns.Theme.Refresh()");
  expect([addon.eval(`return ns.Theme.ColorToken(${name})`), addon.eval(`return ${name}.__textColor[1]`)]).toEqual(["text", addon.eval("return (ns.Theme.RGB('text'))")]);
});
