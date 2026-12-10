// windows-social: the social group of game windows (Modules/WindowsSocial.lua), in the
// TEST-ONLY headless client. Cases follow docs/handoff/RESKIN-PLAN.md section 0 ("Writing a task's test").

import { expect, it } from "vitest";
import { INSIDES_LUA, WINDOWS_ENV, borderOf, isTok, loggedIn, setCombat, windowState } from "./helpers.mjs";

// The social group's switch turned off in the saved variables.
const OFF = { savedVariables: "VanguardDB.profiles = { Default = { Windows = { social = false } } }" };

// Whether the addon recorded an error from the Windows module (none: "none").
const windowErrors = (addon) => addon.eval("for _, e in ipairs(ns.errors) do if e.text:find('Windows') then return e.text end end return 'none'");

it("the social group loads cleanly on a client without its windows", () => {
  const addon = loggedIn("");
  expect(addon.eval("return ns.GetModule('Windows').settings.social"), "its switch is on by default").toBe(true);
  expect(windowErrors(addon)).toBe("none");
});

// Open mail ---------------------------------------------------------------------------------------

// A letter window the way the game builds it: stationery, a SimpleHTML-like body, push and item buttons.
const MAIL_ENV = WINDOWS_ENV + `
  __window("OpenMailFrame")
  OpenMailFrame.ReportSpamButton = CreateFrame("Button", "OpenMailReportSpamButton", OpenMailFrame)
  for _, n in ipairs({ "Reply", "Delete", "Cancel" }) do CreateFrame("Button", "OpenMail" .. n .. "Button", OpenMailFrame) end
  OpenStationeryBackgroundLeft = OpenMailFrame:CreateTexture() OpenStationeryBackgroundRight = OpenMailFrame:CreateTexture()
  OpenMailBodyText = { __colors = {}, SetTextColor = function(self, tag, r, g, b) self.__colors[tag] = { r, g, b } end }
  for _, n in ipairs({ "OpenMailLetterButton", "OpenMailMoneyButton", "OpenMailAttachmentButton1" }) do
    local b = CreateFrame("Button", n, OpenMailFrame) b.icon = b:CreateTexture() b.IconBorder = b:CreateTexture()
  end
  __updates = 0
  function OpenMailFrame:Update() __updates = __updates + 1 OpenStationeryBackgroundLeft:SetAlpha(1) OpenMailBodyText.__colors = {} end
`;

// The letter's page, subject, sender and auction invoice as MailFrame.xml builds them: a scroll frame whose stationery is its own
// art, gold subject and sender, brown invoice labels, four money lines (the deposit's and the house cut's with an unnamed + and -,
// the sale price's with a Count), and the sum line (a texture the game re-anchors on every update).
const INVOICE_ENV = MAIL_ENV + INSIDES_LUA + `
  OpenMailFrame.ScrollFrame = CreateFrame("ScrollFrame", "OpenMailScrollFrame", OpenMailFrame) __art(OpenMailFrame.ScrollFrame)
  OpenMailSubject, OpenMailSender = __text(OpenMailFrame, "TEST-ONLY subject"), CreateFrame("Frame", "OpenMailSender", OpenMailFrame)
  OpenMailSender.Name = __text(OpenMailSender, "TEST-ONLY sender")
  local invoice = CreateFrame("Frame", "OpenMailInvoiceFrame", OpenMailFrame)
  for _, n in ipairs(ns.GetModule("Windows").MAIL_INVOICE_TEXTS) do _G[n] = __text(invoice, "TEST-ONLY") _G[n]:SetTextColor(0.18, 0.12, 0.06) end
  OpenMailArithmeticLine = __art(invoice, "OpenMailArithmeticLine")
  for _, n in ipairs(ns.GetModule("Windows").MAIL_INVOICE_MONEY) do _G[n] = __moneyLine(n, invoice) end
  OpenMailDepositMoneyFrame.Sign = __text(OpenMailDepositMoneyFrame, "+")
  OpenMailSalePriceMoneyFrame.Count = __text(OpenMailSalePriceMoneyFrame, "1")
`;

// A crafting order mail (retail MailFrame.xml): ConsortiumMailFrame with its brown texts, a received-commission money display and
// a paid one with its own "-" string; MoneyDisplayFrameTemplate has no GoldButton keys, and the game sets its font on each fill.
const CONSORTIUM_ENV = INVOICE_ENV + `
  function __display(parent)
    local m = CreateFrame("Frame", nil, parent)
    for _, key in ipairs({ "GoldDisplay", "SilverDisplay", "CopperDisplay" }) do
      local d = CreateFrame("Frame", nil, m) d.Text = __text(d, "12") m[key] = d
    end
    function m:SetFontObject() for _, key in ipairs({ "GoldDisplay", "SilverDisplay", "CopperDisplay" }) do self[key].Text:SetFont("TEST-ONLY-GAME", 13, "") end end
    return m
  end
  local box = CreateFrame("Frame", "ConsortiumMailFrame", OpenMailFrame)
  for _, key in ipairs(ns.GetModule("Windows").MAIL_CONSORTIUM_TEXTS) do
    if not key:find("%.") then box[key] = __text(box, "TEST-ONLY") box[key]:SetTextColor(0.18, 0.12, 0.06) end
  end
  box.CommissionReceivedDisplay = __display(box)
  box.CommissionPaidDisplay = CreateFrame("Frame", nil, box)
  box.CommissionPaidDisplay.CommissionPaidText = __text(box.CommissionPaidDisplay, "TEST-ONLY") box.CommissionPaidDisplay.CommissionPaidText:SetTextColor(0.18, 0.12, 0.06)
  box.CommissionPaidDisplay.MoneyDisplayFrame = __display(box.CommissionPaidDisplay)
  box.CommissionPaidDisplay.MoneyDisplayFrame.Dash = __text(box.CommissionPaidDisplay.MoneyDisplayFrame, "-") box.CommissionPaidDisplay.MoneyDisplayFrame.Dash:SetTextColor(0.18, 0.12, 0.06)
`;

it("open mail: the letter window in the theme, its stationery faded, body text light, buttons and items dressed", () => {
  const addon = loggedIn(MAIL_ENV);
  addon.eval("OpenMailFrame:Show()");
  expect(windowState(addon, "OpenMailFrame")).toMatchObject({ art: 0, nine: 0, panel: true, title: true });
  expect(addon.eval("return { OpenStationeryBackgroundLeft.__alpha, OpenStationeryBackgroundRight.__alpha }"), "the parchment faded").toEqual([0, 0]);
  expect(addon.eval(`local c = OpenMailBodyText.__colors
    local t = ns.Theme.RGB("text")
    return { c.P ~= nil and c.P[1] == t, c.H1 ~= nil and c.H1[1] == t, c.H2[1] == t, c.H3[1] == t, ns.Theme.RGB("gold") ~= t }`), "body and headings light, not gold").toEqual([true, true, true, true, true]);
  expect(addon.eval(`local n = 0 for _, name in ipairs({ "OpenMailReplyButton", "OpenMailReportSpamButton" }) do
      if select('#', _G[name]:GetRegions()) > 0 then n = n + 1 end end return n`), "its buttons themed").toBe(2);
  expect(addon.eval("return { ns.FrameState('vgSkinned')[OpenMailLetterButton], ns.FrameState('vgSkinned')[OpenMailMoneyButton], ns.FrameState('vgSkinned')[OpenMailAttachmentButton1] }"), "the item buttons get the bags' border").toEqual([true, true, true]);
});

it("open mail: the open letter's body follows a look change, and is left alone with the group off (H27-5-4)", () => {
  const addon = loggedIn(MAIL_ENV);
  addon.eval("OpenMailFrame:Show()");
  addon.slash("variant classic");
  expect(addon.eval("return OpenMailBodyText.__colors.P[1] == ns.Theme.RGB('text')"), "the body takes the new text colour").toBe(true);
  const off = loggedIn(MAIL_ENV, { savedVariables: "VanguardDB.profiles = { Default = { Windows = { social = false } } }" });
  off.eval("OpenMailFrame:Show()");
  off.slash("variant classic");
  expect(off.eval("return next(OpenMailBodyText.__colors) == nil"), "with the group off nothing is painted").toBe(true);
});

it("open mail: a redraw puts the look back, a second show paints nothing more, the switch off leaves the game's", () => {
  const addon = loggedIn(MAIL_ENV);
  addon.eval("OpenMailFrame:Show()");
  const painted = windowState(addon, "OpenMailFrame").painted;
  addon.eval("OpenMailFrame:Update()");
  expect(addon.eval("return { __updates, OpenStationeryBackgroundLeft.__alpha, OpenMailBodyText.__colors.P ~= nil }"), "after Update: faded and light again").toEqual([1, 0, true]);
  addon.eval("OpenMailFrame:Hide() OpenMailFrame:Show() OpenMailFrame:Update()");
  expect(windowState(addon, "OpenMailFrame").painted, "painting again piles up nothing").toBe(painted);
  expect(addon.eval("OpenMailFrame:Update() return __updates"), "the hook went on once, the game's call still runs").toBe(3);
  const off = loggedIn(MAIL_ENV, OFF);
  off.eval("OpenMailFrame:Show()");
  expect([windowState(off, "OpenMailFrame").art !== 0, off.eval("return ns.FrameState('vgWindow')[OpenMailFrame] == nil and OpenStationeryBackgroundLeft.__alpha ~= 0")], "with the group off").toEqual([true, true]);
});

it("open mail: a client without the body text, the stationery, the items or the Update method loads cleanly", () => {
  const addon = loggedIn(WINDOWS_ENV + `__window("OpenMailFrame")`);
  addon.eval("OpenMailFrame:Show()");
  expect([windowState(addon, "OpenMailFrame").panel, addon.eval("return #ns.notes")], "skinned without Update (Retail's letter has none), nothing left off").toEqual([true, 0]);
  const odd = loggedIn(WINDOWS_ENV + `__window("OpenMailFrame") OpenMailBodyText = {} OpenMailLetterButton = {}`);
  odd.eval("OpenMailFrame:Show()");
  expect([windowErrors(addon), windowErrors(odd), addon.eval("return #ns.errors")], "no errors").toEqual(["none", "none", 0]);
});

// Whether a colour (r, g, b of a font string's text colour) is the theme's text token.
const isText = (addon, expr) => isTok(addon, addon.eval(`return ${expr}.__textColor`), "text");

it("open mail: the letter's page is a sunk area, the subject, sender and invoice in the text colour, the sum line one pixel of divider, again after a redraw", () => {
  const addon = loggedIn(INVOICE_ENV);
  addon.eval("OpenMailFrame:Show()");
  expect(addon.eval("return { __sunk(OpenMailFrame.ScrollFrame), __faded(OpenMailFrame.ScrollFrame) }"), "the page's art faded with no panel of its own: the window's inset is the recess").toEqual([false, true]);
  expect([isText(addon, "OpenMailSubject"), isText(addon, "OpenMailSender.Name"), isText(addon, "OpenMailInvoicePurchaser"), isText(addon, "OpenMailInvoiceMoneyDelay")],
    "gold and brown strings go to the text colour").toEqual([true, true, true, true]);
  expect(addon.eval(`return { __themed(OpenMailDepositMoneyFrame.GoldButton.Text), __themed(OpenMailTransactionAmountMoneyFrame.CopperButton.Text),
    __themed(OpenMailSalePriceMoneyFrame.SilverButton.Text), __themed(OpenMailHouseCutMoneyFrame.GoldButton.Text) }`), "the four money lines in the number font").toEqual([true, true, true, true]);
  expect([isText(addon, "OpenMailDepositMoneyFrame.Sign"), isText(addon, "OpenMailSalePriceMoneyFrame.Count")], "the + and the count beside the money").toEqual([true, true]);
  expect(addon.eval("return { OpenMailArithmeticLine:GetAlpha(), ns.Theme.DividerParts(OpenMailArithmeticLine) ~= nil }"), "the sum line faded under a divider").toEqual([0, true]);
  addon.eval("OpenMailInvoiceDeposit:SetTextColor(0.18, 0.12, 0.06) OpenMailFrame:Update()");
  expect([isText(addon, "OpenMailInvoiceDeposit"), windowErrors(addon), addon.eval("return #ns.errors")], "light again after the game redraws the letter").toEqual([true, "none", 0]);
});

it("open mail: a crafting order mail's texts and its money displays are in the theme, again after a redraw", () => {
  const addon = loggedIn(CONSORTIUM_ENV);
  addon.eval("OpenMailFrame:Show()");
  const box = "ConsortiumMailFrame";
  expect([isText(addon, `${box}.OpeningText`), isText(addon, `${box}.CrafterText`), isText(addon, `${box}.CommissionReceived`), isText(addon, `${box}.CrafterNote`), isText(addon, `${box}.ConsortiumNote`),
    isText(addon, `${box}.CommissionPaidDisplay.CommissionPaidText`)], "the brown order texts go to the text colour").toEqual([true, true, true, true, true, true]);
  expect(isText(addon, `${box}.CommissionPaidDisplay.MoneyDisplayFrame.Dash`), "the unnamed - beside the paid commission").toBe(true);
  expect(addon.eval(`local r, p = ${box}.CommissionReceivedDisplay, ${box}.CommissionPaidDisplay.MoneyDisplayFrame return { __themed(r.GoldDisplay.Text), __themed(p.CopperDisplay.Text) }`), "both money displays in the number font").toEqual([true, true]);
  addon.eval(`local p = ${box}.CommissionPaidDisplay.MoneyDisplayFrame p:SetFontObject("NumberFontNormalRightRed") ${box}.OpeningText:SetTextColor(0.18, 0.12, 0.06) OpenMailFrame:Update()`);
  expect([addon.eval(`return __themed(${box}.CommissionPaidDisplay.MoneyDisplayFrame.GoldDisplay.Text)`), isText(addon, `${box}.OpeningText`), windowErrors(addon)], "the game's font set on each fill is put back; the text light again after a redraw").toEqual([true, true, "none"]);
});

it("open mail: a letter window missing its page, invoice or sum line loads cleanly, and the switch off leaves the invoice the game's", () => {
  const odd = loggedIn(MAIL_ENV + INSIDES_LUA + `OpenMailFrame.ScrollFrame = {} OpenMailSubject = {} OpenMailSender = {} OpenMailDepositMoneyFrame = {} OpenMailArithmeticLine = {}`);
  odd.eval("OpenMailFrame:Show()");
  expect([windowErrors(odd), odd.eval("return #ns.errors")]).toEqual(["none", 0]);
  const hollow = loggedIn(INVOICE_ENV + `ConsortiumMailFrame = {} ConsortiumMailFrame.CommissionPaidDisplay = {}`);
  hollow.eval("OpenMailFrame:Show()");
  expect([windowErrors(hollow), hollow.eval("return #ns.errors")], "a crafting order mail without its parts").toEqual(["none", 0]);
  const off = loggedIn(INVOICE_ENV, OFF);
  off.eval("OpenMailFrame:Show()");
  expect([isText(off, "OpenMailInvoiceDeposit"), off.eval("return ns.Theme.DividerParts(OpenMailArithmeticLine) == nil and OpenMailFrame.ScrollFrame.__alpha ~= 0")], "with the group off").toEqual([false, true]);
});

// Guild window -------------------------------------------------------------------------------------

// The guild window the way the game builds it: portrait overlay, panes with inset frames, a stream dropdown, a max/min pair.
const GUILD_ENV = WINDOWS_ENV + `
  local f = __window("CommunitiesFrame")
  CommunitiesGuildInfoFrame_UpdateText = CommunitiesGuildInfoFrame_UpdateText or function() end
  f.PortraitOverlay = CreateFrame("Frame", nil, f) f.PortraitOverlay.Emblem = f.PortraitOverlay:CreateTexture()
  for _, key in ipairs({ "CommunitiesList", "MemberList", "Chat" }) do
    local pane = CreateFrame("Frame", nil, f) pane.Art = pane:CreateTexture() f[key] = pane
    pane.InsetFrame = CreateFrame("Frame", nil, pane) pane.InsetFrame.Bg = pane.InsetFrame:CreateTexture()
    pane.InsetFrame.NineSlice = CreateFrame("Frame", nil, pane.InsetFrame) pane.InsetFrame.NineSlice.Edge = pane.InsetFrame.NineSlice:CreateTexture()
  end
  for _, key in ipairs({ "GuildBenefitsFrame", "GuildDetailsFrame" }) do
    local pane = CreateFrame("Frame", nil, f) pane.Art = pane:CreateTexture() f[key] = pane
  end
  f.MaximizeMinimizeFrame = CreateFrame("Frame", nil, f)
  f.MaximizeMinimizeFrame.MaximizeButton = CreateFrame("Button", nil, f.MaximizeMinimizeFrame)
  f.MaximizeMinimizeFrame.MinimizeButton = CreateFrame("Button", nil, f.MaximizeMinimizeFrame)
  f.StreamDropdown = CreateFrame("Button", nil, f) f.StreamDropdown.Arrow = f.StreamDropdown:CreateTexture()
  __modes = 0
  function f:SetDisplayMode() __modes = __modes + 1 f.CommunitiesList.Art:SetAlpha(1) end
`;

it("guild window: panes faded and panelled, portrait art faded, dropdown and max/min dressed, skinned again on a page switch", () => {
  const addon = loggedIn(GUILD_ENV);
  addon.eval("CommunitiesFrame:Show()");
  expect(windowState(addon, "CommunitiesFrame")).toMatchObject({ art: 0, nine: 0, panel: true, title: true });
  expect(addon.eval(`local f = CommunitiesFrame
    return { f.PortraitOverlay.Emblem.__alpha, f.CommunitiesList.Art.__alpha, f.CommunitiesList.InsetFrame.Bg.__alpha, f.MemberList.InsetFrame.NineSlice.Edge.__alpha,
      f.Chat.InsetFrame.Bg.__alpha, f.GuildBenefitsFrame.Art.__alpha, f.GuildDetailsFrame.Art.__alpha, f.StreamDropdown.Arrow.__alpha }`), "the game's art faded, the dropdown's arrow kept").toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
  expect(addon.eval(`local f = CommunitiesFrame
    local function painted(x) for _, r in ipairs({ x:GetRegions() }) do if r.__alpha ~= 0 then return true end end return false end
    return { painted(f.CommunitiesList.InsetFrame), painted(f.MemberList.InsetFrame), painted(f.GuildBenefitsFrame), painted(f.StreamDropdown),
      painted(f.MaximizeMinimizeFrame.MaximizeButton), painted(f.MaximizeMinimizeFrame.MinimizeButton) }`), "no panel on the insets (the fill is the well), a themed dropdown and flat max/min buttons").toEqual([false, false, true, true, true, true]);
  expect(addon.eval(`local box = CommunitiesFrame.MaximizeMinimizeFrame
    local function glyph(b) for _, r in ipairs({ b:GetRegions() }) do if r.__layer == "OVERLAY" then return r.__texture:match("(%a+)$") end end end
    return { glyph(box.MaximizeButton), glyph(box.MinimizeButton) }`), "the max/min buttons draw the theme's Maximize and Minimize glyphs").toEqual(["Maximize", "Minimize"]);
  addon.eval("CommunitiesFrame:SetDisplayMode(2)");
  expect(addon.eval("return { __modes, CommunitiesFrame.CommunitiesList.Art.__alpha }"), "a page switch is skinned again").toEqual([1, 0]);
});

// The guild window's panes with the game's levels: the window at 10, CommunitiesList at the same level (useParentLevel,
// Blizzard_Communities/CommunitiesFrame.xml), the other panes one up, the rows two above their pane (a ScrollBox's
// grandchildren) and the InsetFrame at 100 (CommunitiesMemberList.xml). The two lists' ScrollBox one above its pane: it
// clips its rows, and a clipping frame draws its rows at its own level (the chat pane has none).
const LEVELS = `CommunitiesFrame:SetFrameLevel(10)
  for _, key in ipairs({ "CommunitiesList", "MemberList", "Chat" }) do
    local pane = CommunitiesFrame[key] pane:SetFrameLevel(key == "CommunitiesList" and 10 or 11) pane.InsetFrame:SetFrameLevel(100)
    pane.Rows = CreateFrame("Frame", nil, pane) pane.Rows:SetFrameLevel(pane:GetFrameLevel() + 2)
    if key ~= "Chat" then pane.ScrollBox = CreateFrame("Frame", nil, pane) pane.ScrollBox:SetFrameLevel(pane:GetFrameLevel() + 1) end
  end
`;

it("H66-c-1/c-2 guild window: one well per pane on a fill under the rows, never under the window's panel, and the inset above them draws nothing", () => {
  const addon = loggedIn(GUILD_ENV + LEVELS);
  addon.eval("CommunitiesFrame:Show()");
  expect(addon.eval(`local out = {}
    for _, key in ipairs({ "CommunitiesList", "MemberList", "Chat" }) do
      local pane = CommunitiesFrame[key]
      local fill = ns.FrameState("vgInsetFill")[pane.InsetFrame]
      local function textures(f) local n = 0 for _, r in ipairs({ f:GetRegions() }) do if r.__alpha ~= 0 then n = n + 1 end end return n end
      out[#out + 1] = { fill:GetFrameLevel() > CommunitiesFrame:GetFrameLevel(), fill:GetFrameLevel() < pane.Rows:GetFrameLevel(), fill:GetParent() == pane, textures(pane.InsetFrame) }
    end
    return out`), "the fill above the window's level and below the rows, the inset with no visible texture").toEqual(Array(3).fill([true, true, true, 0]));
  expect(addon.eval(`local out = {}
    for _, key in ipairs({ "CommunitiesList", "MemberList" }) do
      local pane = CommunitiesFrame[key]
      out[#out + 1] = { ns.FrameState("vgInsetFill")[pane.InsetFrame]:GetFrameLevel(), pane.ScrollBox:GetFrameLevel() }
    end
    return out`), "each list's clipping box above its fill: the communities list's lifted one level (its rows drew under the fill), the roster's left").toEqual([[11, 12], [11, 12]]);
  // The border colour of the fill under one guild pane's inset frame.
  const edge = (key) => borderOf(addon, `ns.FrameState("vgInsetFill")[CommunitiesFrame.${key}.InsetFrame]`);
  // A theme token's colour now.
  const token = (name) => addon.eval(`return { ns.Theme.RGB("${name}") }`);
  expect(edge("MemberList"), "the well's edge is the soft edge, not the black edge").toEqual(token("softEdge"));
  addon.slash("variant contrast");
  expect(edge("MemberList"), "High contrast: its own soft edge, drawn under the column headers").toEqual(token("softEdge"));
  addon.eval("CommunitiesFrame:Hide() CommunitiesFrame:Show() CommunitiesFrame:SetDisplayMode(2)");
  expect(addon.eval("return { select('#', CommunitiesFrame.MemberList:GetChildren()) }"), "again makes no second fill").toEqual([4]);
});

it("H66-c-2 guild window: the window's own Inset is faded when maximised and kept, with the chat's fill hidden, when minimised", () => {
  const addon = loggedIn(GUILD_ENV + `COMMUNITIES_FRAME_DISPLAY_MODES = { CHAT = 1, MINIMIZED = 2 }
    function CommunitiesFrame:GetDisplayMode() return __mode end __mode = 1
` + LEVELS);
  addon.eval("CommunitiesFrame:Show()");
  // The window's Inset alpha and whether the chat's fill is shown.
  const state = () => addon.eval(`return { CommunitiesFrame.Inset:GetAlpha(), ns.FrameState("vgInsetFill")[CommunitiesFrame.Chat.InsetFrame]:IsShown() }`);
  expect(state(), "maximised: the panes are the wells").toEqual([0, true]);
  addon.eval("__mode = 2 CommunitiesFrame:SetDisplayMode(2)");
  expect(state(), "minimised: the window's Inset is the chat's well").toEqual([1, false]);
  addon.eval("__mode = 1 CommunitiesFrame:SetDisplayMode(1)");
  expect(state(), "maximised again").toEqual([0, true]);
});

// The chat's messages and scroll bar (CommunitiesChatFrame.xml), and the max/min frame's Maximize, which runs the game's
// OnMaximize (CommunitiesFrame.lua): it hangs the bar 15 right of the messages, in the gutter past the chat's well.
const CHAT_BAR = `local chat = CommunitiesFrame.Chat
  chat.MessageFrame = CreateFrame("Frame", nil, chat) chat.MessageFrame:SetAllPoints()
  chat.ScrollBar = CreateFrame("Frame", nil, chat)
  function CommunitiesFrame.MaximizeMinimizeFrame:Maximize()
    chat.ScrollBar:SetPoint("TOPLEFT", chat.MessageFrame, "TOPRIGHT", 15, 1) chat.ScrollBar:SetPoint("BOTTOMLEFT", chat.MessageFrame, "BOTTOMRIGHT", 10, -25)
  end
`;

it("guild window: the member list's and the chat's scroll bars sit inside their wells, the chat's placed again after a maximise", () => {
  const addon = loggedIn(GUILD_ENV + `COMMUNITIES_FRAME_DISPLAY_MODES = { CHAT = 1, MINIMIZED = 2 }
    function CommunitiesFrame:GetDisplayMode() return __mode end __mode = 1
` + LEVELS + CHAT_BAR);
  addon.eval("CommunitiesFrame:Show()");
  // A pane's fill: whether its corners hang on the pane's inset, and how far right of the inset's right edge it ends.
  const well = (key) => addon.eval(`local inset = CommunitiesFrame.${key}.InsetFrame local p = ns.FrameState("vgInsetFill")[inset].__points
    return { p.TOPLEFT.rel == inset, p.BOTTOMRIGHT.rel == inset, p.BOTTOMRIGHT.x, p.BOTTOMRIGHT.y }`);
  expect([well("MemberList"), well("Chat")], "the member list's well 16 past its inset (the list's edge), the chat's 6 past its own (16 past the messages)")
    .toEqual([[true, true, 16, 0], [true, true, 6, 0]]);
  // The chat bar's two anchors: { relative to the messages, relative point, x, y } each.
  const bar = () => addon.eval(`local m, p = CommunitiesFrame.Chat.MessageFrame, CommunitiesFrame.Chat.ScrollBar.__points
    return { { p.TOPLEFT.rel == m, p.TOPLEFT.relPoint, p.TOPLEFT.x, p.TOPLEFT.y }, { p.BOTTOMLEFT.rel == m, p.BOTTOMLEFT.relPoint, p.BOTTOMLEFT.x, p.BOTTOMLEFT.y } }`);
  const inside = [[true, "TOPRIGHT", 4, 0], [true, "BOTTOMRIGHT", 4, 0]];
  expect(bar(), "4 right of the messages, down their height").toEqual(inside);
  addon.eval("CommunitiesFrame.MaximizeMinimizeFrame:Maximize()");
  expect(bar(), "a maximise hangs it back in the gutter and it is placed again").toEqual(inside);
  addon.eval("__mode = 2 CommunitiesFrame.Chat.ScrollBar:SetPoint('TOPLEFT', CommunitiesFrame.Chat.MessageFrame, 'TOPRIGHT', 13, 0) CommunitiesFrame:SetDisplayMode(2)");
  expect(bar()[0], "minimised: the game's own place is left").toEqual([true, "TOPRIGHT", 13, 0]);
  expect([windowErrors(addon), addon.eval("return #ns.errors")], "no errors").toEqual(["none", 0]);
});

it("H66-c-3 guild window: the chat's message box is drawn 20 tall, inside the chat's recess", () => {
  const addon = loggedIn(GUILD_ENV + `CommunitiesFrame.ChatEditBox = CreateFrame("EditBox", nil, CommunitiesFrame) CommunitiesFrame.ChatEditBox:SetHeight(32)`);
  addon.eval("CommunitiesFrame:Show()");
  expect(addon.eval("return CommunitiesFrame.ChatEditBox:GetHeight()"), "the game's 32 cut to the table's height").toBe(addon.eval("return ns.GetModule('Windows').GUILD_CHAT_BOX_HEIGHT"));
});

it("guild window: a second show paints nothing more, the switch off leaves the game's, missing parts load cleanly", () => {
  const addon = loggedIn(GUILD_ENV);
  addon.eval("CommunitiesFrame:Show()");
  const painted = windowState(addon, "CommunitiesFrame").painted;
  addon.eval("CommunitiesFrame:Hide() CommunitiesFrame:Show() CommunitiesFrame:SetDisplayMode(3)");
  expect(windowState(addon, "CommunitiesFrame").painted, "painting again piles up nothing").toBe(painted);
  const off = loggedIn(GUILD_ENV, OFF);
  off.eval("CommunitiesFrame:Show()");
  expect([windowState(off, "CommunitiesFrame").art !== 0, off.eval("return ns.FrameState('vgWindow')[CommunitiesFrame] == nil")], "with the group off").toEqual([true, true]);
  const bare = loggedIn(WINDOWS_ENV + `__window("CommunitiesFrame") CommunitiesFrame.Chat = {} CommunitiesFrame.StreamDropdown = {} CommunitiesFrame.MaximizeMinimizeFrame = {}
    CommunitiesFrame.MemberList = CreateFrame("Frame", nil, CommunitiesFrame) CommunitiesFrame.MemberList.InsetFrame = {}`);
  bare.eval("CommunitiesFrame:Show()");
  expect([windowErrors(bare), bare.eval("return #ns.errors")], "a client with parts missing").toEqual(["none", 0]);
});

// The guild window's pages as Blizzard_Communities builds them: the roster (rows take their methods from
// CommunitiesMemberListEntryMixin, which greys an offline member and sets a Rank cell to 75 on every layout; a
// ColumnDisplay lays out headers from the column table), the Guild Info page's Guild Information box (filled by
// CommunitiesGuildInfoFrame_UpdateText), and the Preferred Play Settings page with its Apply buttons (enabled by
// RefreshState only for the guild master). One row is made before login, as a roster shown already would have.
const PAGES_ENV = GUILD_ENV + `
  Enum.ClubMemberPresence = { Online = 1, Offline = 3 }
  __GUILD_COLUMNS = { { attribute = "level", width = 40 }, { attribute = "classID", width = 45 }, { attribute = "name", width = 100 },
    { attribute = "zone", width = 100 }, { attribute = "guildRankOrder", width = 85 }, { attribute = "memberNote", width = 0 } }
  __CLUB_COLUMNS = { { attribute = "name", width = 145 }, { attribute = "role", width = 85 }, { attribute = "memberNote", width = 0 } }
  local f, list = CommunitiesFrame, CommunitiesFrame.MemberList
  CommunitiesMemberListEntryMixin = {}
  function CommunitiesMemberListEntryMixin:UpdatePresence()
    local off = Enum.ClubMemberPresence and Enum.ClubMemberPresence.Offline
    local c = self.memberInfo and off ~= nil and self.memberInfo.presence == off and 0.5 or 1
    for _, fs in ipairs({ self.NameFrame.Name, self.Level, self.Zone, self.Rank, self.Note, self.GuildInfo }) do fs:SetTextColor(c, c, c) end
  end
  function CommunitiesMemberListEntryMixin:RefreshExpandedColumns() if self.Rank.SetWidth then self.Rank:SetWidth(75) end end
  function CommunitiesMemberListEntryMixin:GetMemberList() return list end
  list.columnInfo = __GUILD_COLUMNS
  list.ScrollBox = { rows = {} }
  function list.ScrollBox:ForEachFrame(fn) for _, row in ipairs(self.rows) do fn(row) end end
  function __row(presence)
    local row = CreateFrame("Button", nil, list)
    for k, v in pairs(CommunitiesMemberListEntryMixin) do row[k] = v end
    row.NameFrame = CreateFrame("Frame", nil, row) row.NameFrame.Name = row.NameFrame:CreateFontString()
    for _, k in ipairs({ "Level", "Zone", "Rank", "Note", "GuildInfo" }) do row[k] = row:CreateFontString() end
    row.memberInfo, row.expanded = { presence = presence }, true
    row.Note:SetWidth(93)
    table.insert(list.ScrollBox.rows, row)
    return row
  end
  __early = __row(Enum.ClubMemberPresence.Offline)
  local display = CreateFrame("Frame", nil, list) list.ColumnDisplay = display
  display.columnHeaders = { active = {} }
  function display.columnHeaders:EnumerateActive() return pairs(self.active) end
  function display:LayoutColumns(columns)
    self.columnHeaders.active = {}
    for i, info in ipairs(columns) do
      local header = CreateFrame("Button", nil, self) header:SetWidth(info.width) header:SetID(i)
      self.columnHeaders.active[header] = true
    end
  end
  function __header(id) for h in pairs(list.ColumnDisplay.columnHeaders.active) do if h:GetID() == id then return h:GetWidth() end end end

  local info = CreateFrame("Frame", nil, f.GuildDetailsFrame) f.GuildDetailsFrame.Info = info
  info.DetailsFrame = CreateFrame("ScrollFrame", nil, info)
  local child = CreateFrame("Frame", nil, info.DetailsFrame) info.DetailsFrame:SetScrollChild(child)
  child.Details = child:CreateFontString(nil, "ARTWORK", "GameFontNormalSmall")
  __infoText = ""
  function CommunitiesGuildInfoFrame_UpdateText(self, infoText) self.DetailsFrame:GetScrollChild().Details:SetText(infoText or __infoText) end

  local page = CreateFrame("Frame", "CommunitiesFrameGuildPreferredPlaySettingsFrame", f) f.GuildPreferredPlaySettingsFrame = page
  for _, k in ipairs({ "LocaleApplyButton", "DatacenterApplyButton" }) do page[k] = CreateFrame("Button", nil, page) page[k].Art = page[k]:CreateTexture() page[k]:SetFontString(page[k]:CreateFontString()) end
  __leader = false
  function page:RefreshState() for _, b in ipairs({ self.LocaleApplyButton, self.DatacenterApplyButton }) do if __leader then b:Enable() else b:Disable() end end end
`;

// A roster row's text colors, as { name, level, zone, rank, note, guildInfo } red values (rounded to 0.01).
const rowColors = (addon, row) => addon.eval(`local r = ${row} local out = {}
  for _, fs in ipairs({ r.NameFrame.Name, r.Level, r.Zone, r.Rank, r.Note, r.GuildInfo }) do out[#out + 1] = math.floor(fs.__textColor[1] * 100 + 0.5) / 100 end
  return out`);

it("guild roster: the Rank column wider (header and cells), the Note column giving the room, on rows made before and after", () => {
  const addon = loggedIn(PAGES_ENV);
  addon.eval("CommunitiesFrame:Show() CommunitiesFrame.MemberList.ColumnDisplay:LayoutColumns(__GUILD_COLUMNS)");
  expect(addon.eval("return { __header(5), __header(4), __header(6) }"), "the Rank header 85 + 40; the others the game's").toEqual([125, 100, 0]);
  addon.eval("__late = __row(Enum.ClubMemberPresence.Online) __early:RefreshExpandedColumns() __late:RefreshExpandedColumns()");
  expect(addon.eval("return { __early.Rank:GetWidth(), __late.Rank:GetWidth(), __late.Note:GetWidth() }"), "both rows' Rank cells 75 + 40; a filling note left alone").toEqual([115, 115, 93]);
  addon.eval("__late.guildColumnIndex = 2 __late:RefreshExpandedColumns()");
  expect(addon.eval("return __late.Note:GetWidth()"), "beside an extra column, the fixed note 93 - 40").toBe(53);
  addon.eval("CommunitiesFrame:SetDisplayMode(2) __late:RefreshExpandedColumns()");
  expect(addon.eval("return __late.Rank:GetWidth()"), "a page switch hooks no row twice").toBe(115);
});

it("guild roster: other clubs' columns, the chat-side list and a client without the parts keep the game's widths", () => {
  const addon = loggedIn(PAGES_ENV);
  addon.eval(`CommunitiesFrame:Show() CommunitiesFrame.MemberList.ColumnDisplay:LayoutColumns(__CLUB_COLUMNS)
    CommunitiesFrame.MemberList.columnInfo = __CLUB_COLUMNS __early:RefreshExpandedColumns()`);
  expect(addon.eval("return { __header(2), __early.Rank:GetWidth() }"), "a community's roster").toEqual([85, 75]);
  addon.eval("CommunitiesFrame.MemberList.columnInfo = nil __early:RefreshExpandedColumns()");
  expect(addon.eval("return __early.Rank:GetWidth()"), "no column table").toBe(75);
  addon.eval("CommunitiesFrame.MemberList.columnInfo = __GUILD_COLUMNS __early.expanded = false __early:RefreshExpandedColumns()");
  expect(addon.eval("return __early.Rank:GetWidth()"), "the collapsed list beside chat").toBe(75);
  addon.eval(`CommunitiesFrame.MemberList.ColumnDisplay.columnHeaders = {} CommunitiesFrame.MemberList.ColumnDisplay:LayoutColumns(__GUILD_COLUMNS)
    __early.expanded = true __early.Rank, __early.Note, __early.guildColumnIndex = {}, {}, 1 __early:RefreshExpandedColumns()`);
  expect([windowErrors(addon), addon.eval("return #ns.errors")], "a header pool or cells it can't size").toEqual(["none", 0]);
});

it("guild roster: an offline member's row in the theme's secondary text, an online row left as the game colors it", () => {
  const addon = loggedIn(PAGES_ENV);
  addon.eval("CommunitiesFrame:Show() __late = __row(Enum.ClubMemberPresence.Online) __early:UpdatePresence() __late:UpdatePresence()");
  const text2 = addon.eval("return math.floor(select(1, ns.Theme.RGB('text2')) * 100 + 0.5) / 100");
  expect(rowColors(addon, "__early"), "offline: every text the game greys, lighter").toEqual([text2, text2, text2, text2, text2, text2]);
  expect(text2, "lighter than the game's grey").toBeGreaterThan(0.5);
  expect(rowColors(addon, "__late"), "online: the game's").toEqual([1, 1, 1, 1, 1, 1]);
  addon.eval("__early.memberInfo = nil __early:UpdatePresence() __late.NameFrame = nil __late.memberInfo.presence = Enum.ClubMemberPresence.Offline __late.UpdatePresence = function() end");
  expect(rowColors(addon, "__early"), "a header row (no member) keeps the game's").toEqual([1, 1, 1, 1, 1, 1]);
  const noEnum = loggedIn(PAGES_ENV + "Enum.ClubMemberPresence = nil");
  noEnum.eval("CommunitiesFrame:Show() __early.memberInfo.presence = nil __early:UpdatePresence()");
  expect([rowColors(noEnum, "__early")[0], windowErrors(noEnum), noEnum.eval("return #ns.errors")], "a client without the presence enum").toEqual([1, "none", 0]);
});

it("guild roster: a row that showed an offline member keeps the game's colours for an online one through a theme refresh", () => {
  const addon = loggedIn(PAGES_ENV);
  addon.eval("CommunitiesFrame:Show() __early:UpdatePresence() __late = __row(Enum.ClubMemberPresence.Offline) __late:UpdatePresence()");
  addon.eval("__early.memberInfo = { presence = Enum.ClubMemberPresence.Online } __early:UpdatePresence() ns.Theme.Refresh()");
  const text2 = addon.eval("return math.floor(select(1, ns.Theme.RGB('text2')) * 100 + 0.5) / 100");
  expect(rowColors(addon, "__early"), "the online member stays white").toEqual([1, 1, 1, 1, 1, 1]);
  expect(rowColors(addon, "__late"), "a row still offline goes secondary text after the refresh").toEqual([text2, text2, text2, text2, text2, text2]);
  addon.eval("__early.memberInfo = nil __early.Zone = nil __early:UpdatePresence() ns.Theme.Refresh()");
  expect(addon.eval("return #ns.errors"), "a header row with a text missing").toBe(0);
});

it("guild info: a note in the empty Guild Information box, gone when the game fills it, back when it is emptied", () => {
  const addon = loggedIn(PAGES_ENV);
  addon.eval("CommunitiesFrame:Show()");
  const note = "ns.FrameState('vgEmptyNote')[CommunitiesFrame.GuildDetailsFrame.Info]";
  expect(addon.eval(`return { ${note}:GetText(), ${note}:IsShown(), ${note}:GetFont() ~= nil }`), "shown while the game has drawn nothing").toEqual(["No guild information yet.", true, true]);
  addon.eval("CommunitiesGuildInfoFrame_UpdateText(CommunitiesFrame.GuildDetailsFrame.Info, 'Raids on Tuesday')");
  expect(addon.eval(`return ${note}:IsShown()`), "hidden once the guild has information").toBe(false);
  addon.eval("CommunitiesGuildInfoFrame_UpdateText(CommunitiesFrame.GuildDetailsFrame.Info)");
  expect(addon.eval(`return ${note}:IsShown()`), "back when the information is emptied").toBe(true);
  addon.eval("CommunitiesFrame:Hide() CommunitiesFrame:Show()");
  expect(addon.eval("local n = 0 for _, r in ipairs({ CommunitiesFrame.GuildDetailsFrame.Info.DetailsFrame:GetScrollChild():GetRegions() }) do n = n + 1 end return n"), "made once").toBe(2);
});

it("preferred play settings: the page panelled, its Apply buttons flat and in the disabled look while the game disables them", () => {
  const addon = loggedIn(PAGES_ENV);
  addon.eval("CommunitiesFrame:Show()");
  const page = "CommunitiesFrame.GuildPreferredPlaySettingsFrame";
  expect(addon.eval(`local function painted(x) for _, r in ipairs({ x:GetRegions() }) do if r.__alpha ~= 0 then return true end end return false end
    return { painted(${page}), painted(${page}.LocaleApplyButton), ${page}.LocaleApplyButton.Art.__alpha, ${page}.DatacenterApplyButton.Art.__alpha }`),
  "an inset panel behind the page, flat buttons").toEqual([true, true, 0, 0]);
  // Each Apply button's label in the disabled tier, and its alpha (left alone: the flat button's own look).
  const dimmed = () => ["LocaleApplyButton", "DatacenterApplyButton"].map((k) =>
    [isTok(addon, addon.eval(`return ${page}.${k}:GetFontString().__textColor`), "disabled"), addon.eval(`return ${page}.${k}:GetAlpha()`)]);
  expect(dimmed(), "enabled: the normal look").toEqual([[false, 1], [false, 1]]);
  addon.eval(`${page}:RefreshState()`);
  expect(dimmed(), "not the guild master: the disabled look").toEqual([[true, 1], [true, 1]]);
  addon.eval(`__leader = true ${page}:RefreshState()`);
  expect(dimmed(), "the guild master: the normal look again").toEqual([[false, 1], [false, 1]]);
});

it("guild pages: with the group off the roster, info box and settings page stay the game's", () => {
  const off = loggedIn(PAGES_ENV, OFF);
  off.eval("CommunitiesFrame:Show() CommunitiesFrame.MemberList.ColumnDisplay:LayoutColumns(__GUILD_COLUMNS) __early:RefreshExpandedColumns() __early:UpdatePresence()");
  off.eval("CommunitiesFrame.GuildPreferredPlaySettingsFrame:RefreshState()");
  expect(off.eval(`return { __header(5), __early.Rank:GetWidth(), ns.FrameState('vgEmptyNote')[CommunitiesFrame.GuildDetailsFrame.Info] == nil,
    CommunitiesFrame.GuildPreferredPlaySettingsFrame.LocaleApplyButton:GetAlpha() }`)).toEqual([85, 75, true, 1]);
  expect(rowColors(off, "__early")).toEqual([0.5, 0.5, 0.5, 0.5, 0.5, 0.5]);
});

// The window's R2.25 parts on top of the pages: the portrait's avatar and tabard, the communities list (filigree over it, rows with a
// Selection plate that the game's Init shows for the selected club), the roster (Show Offline box, count, column strip, rows with a class
// icon, voice mark and a profession header bar), the chat box, the dropdowns and the bottom row of buttons. ScrollUtil acquires rows.
const COMMUNITIES_ENV = PAGES_ENV + INSIDES_LUA + `
  list.ScrollBox.callbacks = {}
  ScrollUtil = { AddAcquiredFrameCallback = function(box, cb, owner) table.insert(box.callbacks, function(row) cb(owner, row) end) end }
  function __acquire(box, row) table.insert(box.rows, row) for _, cb in ipairs(box.callbacks) do cb(row) end return row end
  local overlay = f.PortraitOverlay
  for _, k in ipairs({ "Portrait", "TabardBackground", "TabardEmblem", "TabardBorder" }) do overlay[k] = __art(overlay) end
  local cl = f.CommunitiesList
  cl.FilligreeOverlay = CreateFrame("Frame", nil, cl) __art(cl.FilligreeOverlay)
  cl.ScrollBox = { rows = {}, callbacks = {} }
  function cl.ScrollBox:ForEachFrame(fn) for _, row in ipairs(self.rows) do fn(row) end end
  __selected = 1
  function __clubRow(id)
    local row = CreateFrame("Button", nil, cl)
    for _, k in ipairs({ "Background", "IconRing", "GuildTabardBorder", "Selection", "Icon", "GuildTabardBackground", "GuildTabardEmblem", "FavoriteIcon", "UnreadNotificationIcon", "InvitationIcon" }) do row[k] = __art(row) end
    row.Selection:Hide() row.Name = __text(row, "Club")
    if id == 2 then row.Icon:SetAtlas("communities-icon-addgroupplus") end
    function row:Init(club) self.Selection:SetShown(club == __selected) if club == __disabledClub then self:Disable() else self:Enable() end end
    row:Init(id)
    return row
  end
  list.ShowOfflineButton = CreateFrame("CheckButton", nil, list) list.ShowOfflineButton.Box = __art(list.ShowOfflineButton) list.ShowOfflineButton.Text = __text(list.ShowOfflineButton, "Show Offline")
  list.MemberCount = __text(list, "3/10")
  list.ColumnDisplay.Background, list.ColumnDisplay.TopTileStreaks = __art(list.ColumnDisplay), __art(list.ColumnDisplay)
  function __memberExtras(row)
    for _, k in ipairs({ "Class", "VoiceChatStatusIcon", "Stripe" }) do row[k] = __art(row) end
    local h = CreateFrame("Button", nil, row) row.ProfessionHeader = h
    for _, k in ipairs({ "Left", "Right", "Middle", "ExpandedIcon", "CollapsedIcon", "Icon" }) do h[k] = __art(h) end
    h.Name = __text(h, "TEST-ONLY profession")
    h.AllRecipes = CreateFrame("Button", nil, h) h.AllRecipes:SetFontString(__text(h.AllRecipes, "All recipes")) h.AllRecipes:GetFontString():SetTextColor(0.97, 0.94, 0.58)
    return row
  end
  local baseRow = __row
  function __row(presence) return __memberExtras(baseRow(presence)) end
  __memberExtras(__early)
  f.ChatEditBox = CreateFrame("EditBox", nil, f) f.ChatEditBox.Art = __art(f.ChatEditBox)
  JumpToUnreadButton = CreateFrame("Button", "JumpToUnreadButton", f.Chat) JumpToUnreadButton.Art = __art(JumpToUnreadButton)
  for _, k in ipairs({ "GuildMemberListDropdown", "CommunityMemberListDropdown", "CommunitiesListDropdown", "AddToChatButton" }) do
    local d = CreateFrame("Button", nil, f) d.Arrow, d.Art = __art(d), __art(d) f[k] = d
  end
  f.AddToChatButton.Label = __text(f.AddToChatButton, "Add to chat")
  for _, k in ipairs({ "InviteButton", "GuildLogButton" }) do f[k] = CreateFrame("Button", nil, f) f[k].Art = __art(f[k]) f[k]:SetFontString(__text(f[k], "Log")) end
  f.CommunitiesControlFrame = CreateFrame("Frame", nil, f)
  for _, k in ipairs({ "CommunitiesSettingsButton", "GuildControlButton", "GuildRecruitmentButton" }) do
    local b = CreateFrame("Button", nil, f.CommunitiesControlFrame) b.Art = __art(b) f.CommunitiesControlFrame[k] = b
  end
  f.CommunitiesCalendarButton = CreateFrame("Button", nil, f) f.CommunitiesCalendarButton.Icon = __art(f.CommunitiesCalendarButton)
`;

// Lua: whether a frame carries something Vanguard painted (a region that is not the game's art and not faded).
const PAINTED_ANY = `local function painted(x) for _, r in ipairs({ x:GetRegions() }) do if r.__texture ~= "TEST-ONLY-ART" and r:GetAlpha() ~= 0 then return true end end return false end`;

it("guild window: the portrait keeps the avatar and tabard, loses the gold border; the list's filigree is faded", () => {
  const addon = loggedIn(COMMUNITIES_ENV);
  addon.eval("CommunitiesFrame:Show()");
  expect(addon.eval(`local o = CommunitiesFrame.PortraitOverlay return { o.Portrait:GetAlpha(), o.TabardBackground:GetAlpha(), o.TabardEmblem:GetAlpha(), o.TabardBorder:GetAlpha(), o.Emblem:GetAlpha() }`),
    "avatar and tabard kept (content), the border and any other art faded").toEqual([1, 1, 1, 0, 0]);
  expect(addon.eval("return __faded(CommunitiesFrame.CommunitiesList.FilligreeOverlay)"), "the corner filigree over the list").toBe(true);
});

it("guild window: the communities list rows are theme rows, art faded but their icons, the selected look following the game's plate", () => {
  const addon = loggedIn(COMMUNITIES_ENV);
  addon.eval("__a, __b = __acquire(CommunitiesFrame.CommunitiesList.ScrollBox, __clubRow(1)), __clubRow(2) CommunitiesFrame:Show()");
  addon.eval("__acquire(CommunitiesFrame.CommunitiesList.ScrollBox, __b)");
  // A communities list row's state: is a theme row, then the alphas of its plates, icons and marks, and whether its rail shows.
  const look = (row) => addon.eval(`local r = ${row} return { ns.Theme.RowParts(r) ~= nil, r.Background:GetAlpha(), r.IconRing:GetAlpha(), r.GuildTabardBorder:GetAlpha(), r.Selection:GetAlpha(),
    r.Icon:GetAlpha(), r.GuildTabardBackground:GetAlpha(), r.GuildTabardEmblem:GetAlpha(), r.FavoriteIcon:GetAlpha(), r.UnreadNotificationIcon:GetAlpha(), r.InvitationIcon:GetAlpha(), ns.Theme.RowParts(r).rail:IsShown() }`);
  expect(look("__a"), "a row present at login, the first club selected").toEqual([true, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, true]);
  expect(look("__b"), "a row acquired later, not selected").toEqual([true, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, false]);
  expect(addon.eval("local l1, s1 = __a.GuildTabardBackground:GetDrawLayer() local l2, s2 = __a.GuildTabardEmblem:GetDrawLayer() return { l1, s1, l2, s2 }"), "the banner drawn above the selected fill").toEqual(["ARTWORK", 4, "ARTWORK", 5]);
  expect([isText(addon, "__a.Name"), isText(addon, "__b.Name"), addon.eval("return { __a.Icon.__desaturated == true, __b.Icon.__desaturated == true }")], "names in the text colour, the add row's plus grey and an avatar left alone").toEqual([true, true, [false, true]]);
  addon.slash("variant classic");
  expect(addon.eval("local r = __b.Icon:GetVertexColor() return r == ns.Theme.RGB('text')"), "the add row's plus follows a look change (H27-5-5)").toBe(true);
  addon.eval("__selected = 2 __a:Init(1) __b:Init(2)");
  expect(addon.eval("return { ns.Theme.RowParts(__a).rail:IsShown(), ns.Theme.RowParts(__b).rail:IsShown() }"), "the rail follows the game's selection on the next Init").toEqual([false, true]);
  addon.hover("__a");
  expect(addon.eval("return ns.Theme.RowParts(__a).hover:IsShown()"), "the hover wash").toBe(true);
  addon.hover(null);
  addon.eval("CommunitiesFrame:SetDisplayMode(2)");
  expect(addon.eval("return { ns.Theme.RowParts(__b).rail:IsShown(), #CommunitiesFrame.CommunitiesList.ScrollBox.callbacks }"), "a page switch dresses nothing twice").toEqual([true, 1]);
  addon.eval('__b.Icon:SetDesaturated(false) __b.Icon:SetAtlas(nil) __b.Icon:SetTexture("TEST-ONLY-avatar") __b:Init(3)');
  expect(addon.eval("local r, g, b = __b.Icon:GetVertexColor() return { r, g, b }"), "the add row's frame reused for a club: its avatar keeps no tint").toEqual([1, 1, 1]);
  // Blizzard_Communities/CommunitiesList.lua CommunitiesListEntryMixin:Init enables the row, then CheckForDisabledReason ->
  // SetEntryEnabled(false) disables it (GameFontDisable) when the club finder is unavailable (H46-26-1).
  addon.eval("__disabledClub = 4 __b:Init(4)");
  expect([isTok(addon, addon.eval("return __b.Name.__textColor"), "disabled"), addon.eval("return __b:IsEnabled()")], "a disabled finder row's name is in the disabled colour").toEqual([true, false]);
  addon.eval("__disabledClub = nil __b:Init(4)");
  expect(isText(addon, "__b.Name"), "an enabled row goes back to the text colour on the next Init").toBe(true);
});

it("guild roster: the Show Offline box, count, column strip and headers, rows and profession headers in the theme", () => {
  const addon = loggedIn(COMMUNITIES_ENV);
  addon.eval("CommunitiesFrame:Show() CommunitiesFrame.MemberList.ColumnDisplay:LayoutColumns(__GUILD_COLUMNS) __late = __acquire(CommunitiesFrame.MemberList.ScrollBox, __row(1))");
  expect(addon.eval(`local l = CommunitiesFrame.MemberList local c = ns.Theme.CheckParts(l.ShowOfflineButton) return { c ~= nil, l.ShowOfflineButton.Box:GetAlpha() }`), "the box a theme check box").toEqual([true, 0]);
  expect([isText(addon, "CommunitiesFrame.MemberList.ShowOfflineButton.Text"), isText(addon, "CommunitiesFrame.MemberList.MemberCount")], "its label and the member count in the text colour").toEqual([true, true]);
  expect(addon.eval(`local d = CommunitiesFrame.MemberList.ColumnDisplay local n, ok = 0, true
    for h in pairs(d.columnHeaders.active) do n = n + 1 if ns.Theme.HoverParts(h) == nil then ok = false end end
    return { d.Background:GetAlpha(), d.TopTileStreaks:GetAlpha(), n, ok }`), "the strip faded, the six headers theme buttons").toEqual([0, 0, 6, true]);
  // A roster row's state: row primitive, class icon, voice mark, stripe, the header bar's primitive, plates, icons and text colours.
  const row = (r) => addon.eval(`local r = ${r} local h = r.ProfessionHeader
    return { ns.Theme.RowParts(r) ~= nil, r.Class:GetAlpha(), r.VoiceChatStatusIcon:GetAlpha(), r.Stripe:GetAlpha(), ns.Theme.RowParts(h) ~= nil, h.Left:GetAlpha(), h.Middle:GetAlpha(), h.ExpandedIcon:GetAlpha(), h.Icon:GetAlpha(),
      h.Name.__textColor[1] == ns.Theme.RGB("text"), h.AllRecipes:GetFontString().__textColor[1] == ns.Theme.RGB("text") }`);
  expect(row("__early"), "a row present before login: the class icon and voice mark kept, the stripe and plates faded").toEqual([true, 1, 1, 0, true, 0, 0, 1, 1, true, true]);
  expect(row("__late"), "a row acquired later").toEqual([true, 1, 1, 0, true, 0, 0, 1, 1, true, true]);
  expect([windowErrors(addon), addon.eval("return #ns.errors")], "no errors").toEqual(["none", 0]);
});

it("guild window: the chat box, jump button, dropdowns and bottom row of buttons in the theme, the calendar button keeping its icon", () => {
  const addon = loggedIn(COMMUNITIES_ENV);
  addon.eval("CommunitiesFrame:Show()");
  expect(addon.eval(`local f = CommunitiesFrame ${PAINTED_ANY}
    local out = { f.ChatEditBox.Art:GetAlpha(), painted(f.ChatEditBox), JumpToUnreadButton.Art:GetAlpha(), painted(JumpToUnreadButton) }
    for _, k in ipairs({ "GuildMemberListDropdown", "CommunityMemberListDropdown", "CommunitiesListDropdown", "AddToChatButton" }) do out[#out + 1] = { f[k].Art:GetAlpha(), f[k].Arrow:GetAlpha(), painted(f[k]) } end
    return out`), "the chat box themed, the jump button and four dropdowns flat with their theme arrows").toEqual([0, true, 0, true, [0, 0, true], [0, 0, true], [0, 0, true], [0, 0, true]]);
  expect(addon.eval(`local f = CommunitiesFrame ${PAINTED_ANY}
    return { f.InviteButton.Art:GetAlpha(), painted(f.InviteButton), f.GuildLogButton.Art:GetAlpha(), painted(f.GuildLogButton), f.CommunitiesControlFrame.CommunitiesSettingsButton.Art:GetAlpha(),
      painted(f.CommunitiesControlFrame.GuildControlButton), painted(f.CommunitiesControlFrame.GuildRecruitmentButton), f.CommunitiesCalendarButton.Icon:GetAlpha(), painted(f.CommunitiesCalendarButton) }`),
  "the bottom row flat, the calendar icon kept on a tile").toEqual([0, true, 0, true, 0, true, true, 1, true]);
  expect([isText(addon, "CommunitiesFrame.GuildLogButton:GetFontString()"), isText(addon, "CommunitiesFrame.InviteButton:GetFontString()")], "the bottom buttons' labels in the text colour, not the game's gold").toEqual([true, true]);
  expect([isText(addon, "CommunitiesFrame.AddToChatButton.Label"), windowErrors(addon), addon.eval("return #ns.errors")], "the Add to chat label in the text colour").toEqual([true, "none", 0]);
});

// Blizzard_Communities/CommunitiesFrame.xml hangs InviteButton (130 wide) at the window's BOTTOMRIGHT -5,5, lined up with
// nothing; the member list's well ends 26 up, and Vanguard widens it to reach 16 past the list, round its scroll bar.
it("guild window: Invite Member spans the member list's column on the footer row", () => {
  const addon = loggedIn(COMMUNITIES_ENV);
  addon.eval("CommunitiesFrame.InviteButton:SetPoint('BOTTOMRIGHT', CommunitiesFrame, 'BOTTOMRIGHT', -5, 5) CommunitiesFrame:Show()");
  // The button's anchor n: { point, relative to the member list's well, relative point, x, y }.
  const point = (n) => addon.eval(`local f = CommunitiesFrame local p, rel, rp, x, y = f.InviteButton:GetPoint(${n}) return { p, rel == f.MemberList.InsetFrame, rp, x, y }`);
  expect([point(1), point(2), addon.eval("return CommunitiesFrame.InviteButton:GetNumPoints()")], "left on the well's left edge, right on its widened right edge, 21 under the well")
    .toEqual([["BOTTOMLEFT", true, "BOTTOMLEFT", 0, -21], ["BOTTOMRIGHT", true, "BOTTOMRIGHT", 16, -21], 2]);
});

it("guild window: with the group off the lists, roster and controls stay the game's; a window missing the new parts loads cleanly", () => {
  const off = loggedIn(COMMUNITIES_ENV, OFF);
  off.eval("__acquire(CommunitiesFrame.CommunitiesList.ScrollBox, __clubRow(1)) CommunitiesFrame:Show() CommunitiesFrame.MemberList.ColumnDisplay:LayoutColumns(__GUILD_COLUMNS)");
  expect(off.eval(`local o = CommunitiesFrame.PortraitOverlay return { o.TabardBorder:GetAlpha(), CommunitiesFrame.ChatEditBox.Art:GetAlpha(), ns.Theme.CheckParts(CommunitiesFrame.MemberList.ShowOfflineButton) == nil,
    ns.Theme.RowParts(CommunitiesFrame.CommunitiesList.ScrollBox.rows[1]) == nil }`), "left the game's").toEqual([1, 1, true, true]);
  const odd = loggedIn(PAGES_ENV + `CommunitiesFrame.CommunitiesList.FilligreeOverlay = {} CommunitiesFrame.CommunitiesList.ScrollBox = {} CommunitiesFrame.MemberList.ShowOfflineButton = {}
    CommunitiesFrame.MemberList.ColumnDisplay.columnHeaders = {} CommunitiesFrame.PortraitOverlay = {} CommunitiesFrame.CommunitiesControlFrame = {} CommunitiesFrame.AddToChatButton = {}
    CommunitiesFrame.CommunitiesList.ScrollBox = { ForEachFrame = function(self, fn) fn({}) fn(false) end } __early.ProfessionHeader = {}`);
  odd.eval("CommunitiesFrame:Show() CommunitiesFrame.MemberList.ColumnDisplay:LayoutColumns(__GUILD_COLUMNS)");
  expect([windowErrors(odd), odd.eval("return #ns.errors")], "parts that are not frames, a header pool without EnumerateActive, rows that are not frames").toEqual(["none", 0]);
});

// The guild pages' R2.26 parts on top of the window: the benefits page (Perks and Rewards lists with a title, art and a ScrollBox of rows,
// the reputation bar), the Guild Info page (title, three headers, challenge counts, two Edit links), the News page (title, header, Set
// filters link, a boss pop-out, rows) and the Preferred Play Settings page (title, labels, two dropdowns).
const PAGES_PARTS_ENV = COMMUNITIES_ENV + `
  GUILD_FRAME_CHALLENGES, GUILD_MOTD_LABEL, GUILD_INFORMATION, GUILD_NEWS = "Challenges", "Message of the Day", "Guild Information", "Guild News"
  local function box() local b = { rows = {}, callbacks = {} } function b:ForEachFrame(fn) for _, r in ipairs(self.rows) do fn(r) end end return b end
  local bf = f.GuildBenefitsFrame
  for _, k in ipairs({ "Perks", "Rewards" }) do
    local l = CreateFrame("Frame", nil, bf) __art(l) l.TitleText, l.ScrollBox, bf[k] = __text(l, k), box(), l
  end
  function __perk()
    local r = CreateFrame("Button", nil, bf.Perks) r.Left, r.Icon = __art(r), __art(r)
    for _, k in ipairs({ "NormalBorder", "DisabledBorder" }) do r[k] = CreateFrame("Frame", nil, r) __art(r[k]) end
    return r
  end
  function __reward()
    local r = CreateFrame("Button", nil, bf.Rewards) r.Plate, r.Icon, r.Lock, r.DisabledBG = __art(r), __art(r), __art(r), __art(r)
    r.Money = __moneyLine(nil, r) r.Name = __text(r, "TEST-ONLY reward") r.Name:SetTextColor(1, 0.8, 0)
    return r
  end
  __p1, __r1 = __perk(), __reward() table.insert(bf.Perks.ScrollBox.rows, __p1) table.insert(bf.Rewards.ScrollBox.rows, __r1)
  local faction = CreateFrame("Frame", nil, bf) bf.FactionFrame = faction faction.Label = __text(faction, "Guild Reputation:")
  faction.Bar = CreateFrame("Frame", nil, faction) faction.Bar.Left, faction.Bar.Shadow, faction.Bar.Progress, faction.Bar.Label = __art(faction.Bar), __art(faction.Bar), __art(faction.Bar), __text(faction.Bar, "Honored")
  local d = f.GuildDetailsFrame
  __art(info)
  info.TitleText, info.Header1Label, info.Header2Label = __text(info, "Guild Information"), __text(info, "Challenges"), __text(info, "Message of the Day")
  __text(info, "Guild Information")
  info.Challenges = { { count = __text(info, "1") }, { count = __text(info, "2") } }
  for _, k in ipairs({ "EditMOTDButton", "EditDetailsButton" }) do info[k] = CreateFrame("Button", nil, info) info[k]:SetFontString(__text(info[k], "Edit")) end
  local news = CreateFrame("Frame", nil, d) d.News = news
  news.Header, news.TitleText, news.ScrollBox = __art(news), __text(news, "Guild News"), box()
  __text(news, "Guild News")
  news.SetFiltersButton = CreateFrame("Button", nil, news) news.SetFiltersButton:SetFontString(__text(news.SetFiltersButton, "Set filters"))
  local model = CreateFrame("Frame", nil, news) news.BossModel = model __art(model) model.BossName = __text(model, "TEST-ONLY boss")
  model.TextFrame = CreateFrame("Frame", nil, model) __art(model.TextFrame)
  function __news() local r = CreateFrame("Button", nil, news) r.header, r.icon = __art(r), __art(r) return r end
  local page = f.GuildPreferredPlaySettingsFrame
  page.Title, page.LocaleLabel, page.DatacenterLabel = __text(page, "Preferred play"), __text(page, "Locale"), __text(page, "Datacenter")
  for _, k in ipairs({ "LocaleDropdown", "DatacenterDropdown" }) do page[k] = CreateFrame("Button", nil, page) page[k].Arrow, page[k].Art = __art(page[k]), __art(page[k]) end
`;

it("guild benefits: lists, rows and the reputation bar in the theme, the rewards' coins in the number font", () => {
  const addon = loggedIn(PAGES_PARTS_ENV);
  addon.eval("CommunitiesFrame:Show()");
  addon.eval("local b = CommunitiesFrame.GuildBenefitsFrame __p2, __r2 = __acquire(b.Perks.ScrollBox, __perk()), __acquire(b.Rewards.ScrollBox, __reward())");
  expect(addon.eval(`local b = CommunitiesFrame.GuildBenefitsFrame
    return { __faded(b.Perks), __faded(b.Rewards), __headed(b.Perks.TitleText), __headed(b.Rewards.TitleText) }`), "both lists' own art faded, their titles heading text").toEqual([true, true, true, true]);
  // Reads what a perk row looks like.
  const perk = (r) => addon.eval(`local r = ${r} return { ns.Theme.RowParts(r) ~= nil, r.Left:GetAlpha(), r.Icon:GetAlpha(), __faded(r.NormalBorder), __faded(r.DisabledBorder) }`);
  expect([perk("__p1"), perk("__p2")], "a perk row (before and after the page opened): plates and borders faded, the icon kept").toEqual([[true, 0, 1, true, true], [true, 0, 1, true, true]]);
  // Reads what a reward row looks like.
  const reward = (r) => addon.eval(`local r = ${r} return { ns.Theme.RowParts(r) ~= nil, r.Plate:GetAlpha(), r.Icon:GetAlpha(), r.Lock:GetAlpha(), r.DisabledBG:GetAlpha(), __themed(r.Money.GoldButton.Text), r.Name.__textColor[2] }`);
  expect([reward("__r1"), reward("__r2")], "a reward row: plate faded, icon, lock and shade kept, coins themed, the gold name kept (content)").toEqual([[true, 0, 1, 1, 1, true, 0.8], [true, 0, 1, 1, 1, true, 0.8]]);
  expect(addon.eval(`local f = CommunitiesFrame.GuildBenefitsFrame.FactionFrame local bar = f.Bar
    return { f.Label.__textColor[1] == ns.Theme.RGB("text"), bar.Left:GetAlpha(), bar.Shadow:GetAlpha(), bar.Progress:GetAlpha(), __sunk(bar) }`), "the reputation bar: bronze art faded, the progress kept, an inset behind").toEqual([true, 0, 0, 1, true]);
});

it("guild info and news: titles, section heads, counts and links in the theme, the news rows and the boss pop-out dressed", () => {
  const addon = loggedIn(PAGES_PARTS_ENV);
  addon.eval("CommunitiesFrame:Show() __n1 = __acquire(CommunitiesFrame.GuildDetailsFrame.News.ScrollBox, __news())");
  addon.eval(`__regions = function(f, text) local out = {} for _, r in ipairs({ f:GetRegions() }) do if r.GetText and r:GetText() == text then out[#out + 1] = r end end return out end`);
  expect(addon.eval(`local info = CommunitiesFrame.GuildDetailsFrame.Info
    return { __faded(info), __headed(info.TitleText), info.TitleText:GetText(), __looks(info.Header1Label, "section", "text2"), info.Header1Label:GetText(), __looks(info.Header2Label, "section", "text2"),
      info.Header2Label:GetText(), info.Challenges[1].count.__textColor[1] == ns.Theme.RGB("text"), info.EditMOTDButton:GetFontString().__textColor[1] == ns.Theme.RGB("text"),
      info.EditDetailsButton:GetFontString().__textColor[1] == ns.Theme.RGB("text") }`),
  "the Info page: art faded, the title heading text (words unchanged), the headers small capitals, counts and links light").toEqual([true, true, "Guild Information", true, "CHALLENGES", true, "MESSAGE OF THE DAY", true, true, true]);
  expect(addon.eval(`local out = {} for _, r in ipairs({ CommunitiesFrame.GuildDetailsFrame.Info:GetRegions() }) do if r.GetText and r:GetText() == "GUILD INFORMATION" then out[#out + 1] = __looks(r, "section", "text2") end end return out`),
    "the header the game draws unnamed is a section head too").toEqual([true]);
  expect(addon.eval(`local n = CommunitiesFrame.GuildDetailsFrame.News local m = n.BossModel
    local caps = {} for _, r in ipairs({ n:GetRegions() }) do if r.GetText and r:GetText() == "GUILD NEWS" then caps[#caps + 1] = __looks(r, "section", "text2") end end
    return { __faded(n), __headed(n.TitleText), n.TitleText:GetText(), caps[1], #caps, n.SetFiltersButton:GetFontString().__textColor[1] == ns.Theme.RGB("text"),
      __faded(m), __faded(m.TextFrame), not __sunk(m.TextFrame), m.BossName.__textColor[1] == ns.Theme.RGB("text"), ns.Theme.RowParts(__n1) ~= nil, __n1.header:GetAlpha(), __n1.icon:GetAlpha() }`),
  "the News page: art faded, title heading text, its header a section head, the link light, the boss pop-out's text box with no panel of its own, rows keeping their icon")
    .toEqual([true, true, "Guild News", true, 1, true, true, true, true, true, true, 0, 1]);
  // Blizzard_Communities/GuildNews.xml: the name plate and the location box hang under the model (H66-c-7), so one panel spans them all.
  expect(addon.eval(`local m = CommunitiesFrame.GuildDetailsFrame.News.BossModel local host = ns.FrameState("vgInsetFill")[m]
    local rel, relPoint for i = 1, host:GetNumPoints() do local p, r, rp = host:GetPoint(i) if p == "BOTTOMRIGHT" then rel, relPoint = r, rp end end
    local function shown(f) local n = 0 for _, r in ipairs({ f:GetRegions() }) do if r.__kind == "Texture" and r.__alpha ~= 0 then n = n + 1 end end return n end
    return { host:GetParent() == m, host:GetFrameLevel() < m:GetFrameLevel(), rel == m.TextFrame, relPoint, shown(host) > 0, shown(m) > 0 }`),
  "one host under the model from its top to the text box's bottom, painted; the model itself is not").toEqual([true, true, true, "BOTTOMRIGHT", true, false]);
  expect([windowErrors(addon), addon.eval("return #ns.errors")], "no errors").toEqual(["none", 0]);
});

// The game's own rename of the header (forever and live Blizzard_Communities/GuildInfo.lua:66-76, run from UpdateChallenges
// at :83-106 when the guild has no challenges); the model only follows its SetText (whether a guild reaches that branch needs the game).
const HIDE_CHALLENGES = `
  function CommunitiesGuildInfoFrame_HideChallenges(self) if self then self.Header1Label:SetText("Message of the Day") end end`;

it("guild info: the first header stays a section head after the game's HideChallenges renames it", () => {
  const addon = loggedIn(PAGES_PARTS_ENV + HIDE_CHALLENGES);
  addon.eval("CommunitiesFrame:Show() CommunitiesGuildInfoFrame_HideChallenges(CommunitiesFrame.GuildDetailsFrame.Info) CommunitiesGuildInfoFrame_HideChallenges()");
  expect(addon.eval(`local h = CommunitiesFrame.GuildDetailsFrame.Info.Header1Label return { __looks(h, "section", "text2"), h:GetText() }`),
    "the renamed header is a capitalised section head again").toEqual([true, "MESSAGE OF THE DAY"]);
  const off = loggedIn(PAGES_PARTS_ENV + HIDE_CHALLENGES, OFF);
  off.eval("CommunitiesFrame:Show() CommunitiesGuildInfoFrame_HideChallenges(CommunitiesFrame.GuildDetailsFrame.Info)");
  expect(off.eval("return CommunitiesFrame.GuildDetailsFrame.Info.Header1Label:GetText()"), "with the group off the game's text stays").toBe("Message of the Day");
});

it("preferred play settings: the title, labels and dropdowns in the theme beside the Apply buttons", () => {
  const addon = loggedIn(PAGES_PARTS_ENV);
  addon.eval("CommunitiesFrame:Show()");
  expect(addon.eval(`local p = CommunitiesFrame.GuildPreferredPlaySettingsFrame
    return { __headed(p.Title), p.LocaleLabel.__textColor[1] == ns.Theme.RGB("text"), p.DatacenterLabel.__textColor[1] == ns.Theme.RGB("text"),
      p.LocaleDropdown.Art:GetAlpha(), p.LocaleDropdown.Arrow:GetAlpha(), p.DatacenterDropdown.Art:GetAlpha(), ns.Theme.HoverParts(p.DatacenterDropdown) ~= nil, p.LocaleApplyButton.Art:GetAlpha() }`),
  "title heading text, labels light, dropdowns flat with their arrows, Apply buttons still flat").toEqual([true, true, true, 0, 0, 0, true, 0]);
});

it("guild pages: with the group off they stay the game's; a window with the new parts missing or odd loads cleanly", () => {
  const off = loggedIn(PAGES_PARTS_ENV, OFF);
  off.eval("CommunitiesFrame:Show()");
  expect(off.eval(`local i = CommunitiesFrame.GuildDetailsFrame.Info return { __faded(i), i.Header1Label:GetText(), __faded(CommunitiesFrame.GuildBenefitsFrame.Perks) }`), "left the game's").toEqual([false, "Challenges", false]);
  const odd = loggedIn(PAGES_PARTS_ENV + `
    CommunitiesFrame.GuildBenefitsFrame.Perks.ScrollBox = {} CommunitiesFrame.GuildBenefitsFrame.Rewards = {} CommunitiesFrame.GuildBenefitsFrame.FactionFrame.Bar = {}
    CommunitiesFrame.GuildDetailsFrame.Info.Challenges = {} CommunitiesFrame.GuildDetailsFrame.News.BossModel = {} CommunitiesFrame.GuildDetailsFrame.News.TitleText = nil
    CommunitiesFrame.GuildDetailsFrame.Info.EditMOTDButton = {} GUILD_INFORMATION = nil`);
  odd.eval("CommunitiesFrame:Show()");
  const bare = loggedIn(PAGES_PARTS_ENV + "CommunitiesFrame.GuildBenefitsFrame.FactionFrame = {} CommunitiesFrame.GuildDetailsFrame.News = {} CommunitiesFrame.GuildDetailsFrame.Info = {} CommunitiesFrame.GuildPreferredPlaySettingsFrame.Title = nil");
  bare.eval("CommunitiesFrame:Show()");
  const rowless = loggedIn(PAGES_PARTS_ENV + "local b = CommunitiesFrame.GuildBenefitsFrame table.insert(b.Perks.ScrollBox.rows, false) table.insert(b.Rewards.ScrollBox.rows, false)");
  rowless.eval("CommunitiesFrame:Show()");
  expect([windowErrors(odd), odd.eval("return #ns.errors"), windowErrors(bare), bare.eval("return #ns.errors"), windowErrors(rowless)], "parts that are not frames, strings the client lacks, rows that are not frames").toEqual(["none", 0, "none", 0, "none"]);
});

// Guild dialogs --------------------------------------------------------------------------------------

// Builds the guild dialogs as the game has them: translucent frames (a NineSlice, Bg), a log with a text "Close"
// button named like a close button, a settings dialog with a dark border frame, edit boxes and push buttons.
const DIALOG_ENV = WINDOWS_ENV + `
  function __dialog(name)
    local f = CreateFrame("Frame", name, UIParent)
    f.Bg = f:CreateTexture() f.NineSlice = CreateFrame("Frame", nil, f) f.NineSlice.Edge = f.NineSlice:CreateTexture()
    f.Title = f:CreateFontString(nil, "ARTWORK")
    f:Hide()
    return f
  end
  local log = __dialog("CommunitiesGuildLogFrame")
  local text = CreateFrame("Button", "CommunitiesGuildLogFrameCloseButton", log) text:SetText("Close")
  CreateFrame("Frame", "CommunitiesFrame", UIParent)
  local news = __dialog("CommunitiesGuildNewsFiltersFrame") news.CloseButton = CreateFrame("Button", nil, news)
  __dialog("CommunitiesGuildTextEditFrame") CreateFrame("Button", "CommunitiesGuildTextEditFrameAcceptButton", CommunitiesGuildTextEditFrame)
  __dialog("GuildInviteFrame")
  local set = __dialog("CommunitiesSettingsDialog")
  set.BG = CreateFrame("Frame", nil, set) set.BG.Edge = set.BG:CreateTexture() set.BG.NineSlice = CreateFrame("Frame", nil, set.BG) set.BG.NineSlice.Edge = set.BG.NineSlice:CreateTexture()
  set.NameEdit = CreateFrame("EditBox", nil, set) set.NameEdit.Art = set.NameEdit:CreateTexture()
  for _, k in ipairs({ "Accept", "Cancel", "Delete" }) do set[k] = CreateFrame("Button", nil, set) set[k].Art = set[k]:CreateTexture() end
  __dialog("CommunitiesAvatarPickerDialog")
  __dialog("CommunitiesTicketManagerDialog").Close = CreateFrame("Button", nil, CommunitiesTicketManagerDialog)
  __window("GuildRenameFrame")
`;

// The names of the guild dialogs.
const DIALOGS = ["CommunitiesGuildLogFrame", "CommunitiesGuildNewsFiltersFrame", "CommunitiesGuildTextEditFrame", "GuildInviteFrame",
  "CommunitiesSettingsDialog", "CommunitiesAvatarPickerDialog", "CommunitiesTicketManagerDialog"];

it("guild dialogs: every dialog's art faded and a panel painted, its buttons, boxes and close control themed", () => {
  const addon = loggedIn(DIALOG_ENV);
  for (const name of DIALOGS) {
    addon.eval(`${name}:Show()`);
    expect(addon.eval(`local f = ${name}
      local panel = false for _, r in ipairs({ f:GetRegions() }) do if r.__texture ~= "TEST-ONLY-ART" and r.__alpha ~= 0 and r ~= f.Bg then panel = true end end
      return { f.Bg.__alpha, f.NineSlice.Edge.__alpha, panel, __titled(f.Title) }`), `${name} dressed`).toEqual([0, 0, true, true]);
  }
  expect(addon.eval(`local s = CommunitiesSettingsDialog
    local function themed(x) for _, r in ipairs({ x:GetRegions() }) do if r.__alpha ~= 0 then return true end end return false end
    return { s.BG.Edge.__alpha, s.BG.NineSlice.Edge.__alpha, s.NameEdit.Art.__alpha, s.Accept.Art.__alpha, s.Cancel.Art.__alpha, s.Delete.Art.__alpha,
      themed(s.Accept), themed(s.NameEdit), themed(CommunitiesGuildTextEditFrameAcceptButton), themed(CommunitiesTicketManagerDialog.Close) }`),
  "the dark border, boxes and buttons").toEqual([0, 0, 0, 0, 0, 0, true, true, true, true]);
  expect(addon.eval(`local function glyph(b) for _, r in ipairs({ b:GetRegions() }) do if r.__texture and tostring(r.__texture):find("Close") then return true end end return false end
    return { glyph(CommunitiesGuildLogFrameCloseButton), glyph(CommunitiesGuildNewsFiltersFrame.CloseButton) }`),
  "a text Close button stays a text button, an X button gets the close glyph").toEqual([false, true]);
});

it("guild dialogs: the rename window is skinned like any window; a second show paints nothing more; the switch off leaves them the game's", () => {
  const addon = loggedIn(DIALOG_ENV);
  addon.eval("GuildRenameFrame:Show()");
  expect(windowState(addon, "GuildRenameFrame")).toMatchObject({ art: 0, nine: 0, panel: true, title: true });
  for (const name of DIALOGS) addon.eval(`${name}:Show()`);
  const painted = windowState(addon, "GuildRenameFrame").painted;
  for (const name of DIALOGS) addon.eval(`${name}:Hide() ${name}:Show()`);
  expect(windowState(addon, "GuildRenameFrame").painted, "painting again piles up nothing").toBe(painted);
  const off = loggedIn(DIALOG_ENV, OFF);
  for (const name of [...DIALOGS, "GuildRenameFrame"]) off.eval(`${name}:Show()`);
  expect(off.eval(`local n = 0 for _, name in ipairs({ ${DIALOGS.map((d) => `"${d}"`).join(", ")} }) do if ns.FrameState('vgWindow')[_G[name]] == nil and (_G[name].Bg.__alpha or 1) ~= 0 then n = n + 1 end end return n`), "all seven untouched").toBe(7);
});

it("guild dialogs: a client without them, or with their parts missing, loads cleanly", () => {
  const bare = loggedIn("");
  const odd = loggedIn(`CommunitiesSettingsDialog = CreateFrame("Frame", "CommunitiesSettingsDialog", UIParent) CommunitiesSettingsDialog.BG = {} CommunitiesSettingsDialog.Accept = {}
    CommunitiesSettingsDialog.Title = {} CommunitiesSettingsDialog.NameEdit = {} CommunitiesSettingsDialogCloseButton = {} CommunitiesSettingsDialogAcceptButton = {}`);
  odd.eval("CommunitiesSettingsDialog:Show()");
  expect([windowErrors(bare), windowErrors(odd), odd.eval("return #ns.errors")]).toEqual(["none", "none", 0]);
});

// Channels and friends dialogs -------------------------------------------------------------------------

// The channels window and the friends dialogs as the game builds them: a button-frame window, dialogs with a
// border frame, headers, named edit boxes and buttons.
const FRIENDS_ENV = DIALOG_ENV + `
  __window("ChannelFrame") __needs("ChannelFrame")
  local pop = __dialog("CreateChannelPopup")
  pop.Header = CreateFrame("Frame", nil, pop) pop.Header.Art = pop.Header:CreateTexture()
  pop.BG = CreateFrame("Frame", nil, pop) pop.BG.Art = pop.BG:CreateTexture()
  pop.Name = CreateFrame("EditBox", nil, pop) pop.Name.Art = pop.Name:CreateTexture()
  pop.Password = CreateFrame("EditBox", nil, pop) pop.OKButton = CreateFrame("Button", nil, pop) pop.OKButton.Art = pop.OKButton:CreateTexture()
  pop.CloseButton = CreateFrame("Button", nil, pop)
  local ff = __dialog("FriendsFriendsFrame")
  ff.Border = CreateFrame("Frame", nil, ff) ff.Border.Art = ff.Border:CreateTexture()
  ff.ScrollFrameBorder = CreateFrame("Frame", nil, ff) ff.ScrollFrameBorder.Art = ff.ScrollFrameBorder:CreateTexture()
  ff.FriendsDropdown = CreateFrame("Button", nil, ff) ff.FriendsDropdown.Art = ff.FriendsDropdown:CreateTexture() ff.FriendsDropdown.Arrow = ff.FriendsDropdown:CreateTexture(nil, "OVERLAY")
  ff.SendRequestButton = CreateFrame("Button", nil, ff)
  ff.CloseButton = CreateFrame("Button", nil, ff) ff.CloseButton:SetText("Close")
  local bn = __dialog("BattleNetInviteFrame") bn.SendButton = CreateFrame("Button", nil, bn) bn.CancelButton = CreateFrame("Button", nil, bn)
  local af = __dialog("AddFriendFrame") af.Border = CreateFrame("Frame", nil, af) af.Border.Art = af.Border:CreateTexture()
  af.CloseButton = CreateFrame("Button", nil, af)
  AddFriendNameEditBox = CreateFrame("EditBox", "AddFriendNameEditBox", af) AddFriendNameEditBox.Art = AddFriendNameEditBox:CreateTexture()
  for _, n in ipairs({ "AddFriendEntryFrameAcceptButton", "AddFriendEntryFrameCancelButton" }) do
    local b = CreateFrame("Button", n, af) b.Art = b:CreateTexture()
  end
`;

it("channels and friends dialogs: the window and each dialog skinned, borders faded, edit boxes and buttons themed", () => {
  const addon = loggedIn(FRIENDS_ENV);
  addon.eval("ChannelFrame:Show()");
  expect(windowState(addon, "ChannelFrame")).toMatchObject({ art: 0, nine: 0, panel: true, title: true });
  for (const name of ["CreateChannelPopup", "FriendsFriendsFrame", "BattleNetInviteFrame", "AddFriendFrame"]) addon.eval(`${name}:Show()`);
  expect(addon.eval(`local p, f, a = CreateChannelPopup, FriendsFriendsFrame, AddFriendFrame
    return { p.Header.Art.__alpha, p.BG.Art.__alpha, p.Name.Art.__alpha, p.OKButton.Art.__alpha, f.Border.Art.__alpha, f.ScrollFrameBorder.Art.__alpha,
      f.FriendsDropdown.Art.__alpha, a.Border.Art.__alpha, AddFriendNameEditBox.Art.__alpha, AddFriendEntryFrameAcceptButton.Art.__alpha, AddFriendEntryFrameCancelButton.Art.__alpha }`),
  "the game's art faded").toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  // The friend picker is a WowStyle1 dropdown (Blizzard_FriendsFrame/Mainline/FriendsFriendsFrame.xml:44): the game's arrow is faded and the theme's takes its place.
  expect(addon.eval(`local d, down, n = FriendsFriendsFrame.FriendsDropdown, ns.Theme.Icon("Down"), 0
    for _, r in ipairs({ d:GetRegions() }) do if r.GetTexture and r:GetTexture() == down and (r.__alpha or 1) ~= 0 then n = n + 1 end end
    return { d.Arrow.__alpha, n }`), "the friend picker keeps an arrow").toEqual([0, 1]);
  expect(addon.eval(`local function themed(x) for _, r in ipairs({ x:GetRegions() }) do if r.__alpha ~= 0 then return true end end return false end
    return { themed(AddFriendNameEditBox), themed(AddFriendEntryFrameAcceptButton), themed(CreateChannelPopup.Name), themed(CreateChannelPopup.OKButton),
      themed(FriendsFriendsFrame.SendRequestButton), themed(FriendsFriendsFrame.CloseButton), themed(BattleNetInviteFrame.SendButton), themed(ns.GetModule("Windows").MadeBackdrop(AddFriendFrame)), themed(BattleNetInviteFrame) }`),
  "edit boxes and buttons themed, each dialog panelled (Add Friend on its backdrop)").toEqual([true, true, true, true, true, true, true, true, true]);
  expect(addon.eval(`local n = 0 for _, r in ipairs({ AddFriendFrame:GetRegions() }) do if r:GetObjectType() == "Texture" and r.__alpha ~= 0 then n = n + 1 end end return n`),
  "no texture of Vanguard's is among the regions the game sizes Add Friend from").toBe(0);
});

it("channels and friends dialogs: a second show paints nothing more, the switch off leaves them the game's, missing parts load cleanly", () => {
  const addon = loggedIn(FRIENDS_ENV);
  const names = ["ChannelFrame", "CreateChannelPopup", "FriendsFriendsFrame", "BattleNetInviteFrame", "AddFriendFrame"];
  for (const name of names) addon.eval(`${name}:Show()`);
  const painted = windowState(addon, "ChannelFrame").painted;
  for (const name of names) addon.eval(`${name}:Hide() ${name}:Show()`);
  expect(windowState(addon, "ChannelFrame").painted, "painting again piles up nothing").toBe(painted);
  const off = loggedIn(FRIENDS_ENV, OFF);
  for (const name of names) off.eval(`${name}:Show()`);
  expect(off.eval(`local n = 0 for _, name in ipairs({ ${names.map((d) => `"${d}"`).join(", ")} }) do if ns.FrameState('vgWindow')[_G[name]] == nil then n = n + 1 end end return n`), "none hooked").toBe(5);
  const bare = loggedIn(`AddFriendFrame = CreateFrame("Frame", "AddFriendFrame", UIParent) AddFriendNameEditBox = {} AddFriendEntryFrameAcceptButton = {}`);
  bare.eval("AddFriendFrame:Show()");
  expect([windowErrors(bare), bare.eval("return #ns.errors")], "a client without the dialog's named parts").toEqual(["none", 0]);
});

// Guild creation ---------------------------------------------------------------------------------------

// The registrar, petition and tabard windows with their texts, buttons and game functions (the functions
// recolor the texts dark, as the game does for its parchment).
const CREATION_ENV = WINDOWS_ENV + `
  for _, n in ipairs({ "GuildRegistrarFrame", "PetitionFrame", "TabardFrame" }) do __window(n) end
  GuildRegistrarFrame.Bg = GuildRegistrarFrame:CreateTexture()
  __texts = { "GuildRegistrarText", "GuildRegistrarPurchaseText", "PetitionFrameCharterName", "PetitionFrameCharterTitle", "PetitionFrameMemberTitle", "PetitionFrameMemberName3" }
  for _, n in ipairs(__texts) do _G[n] = PetitionFrame:CreateFontString(n, "ARTWORK") end
  for _, n in ipairs({ "GuildRegistrarFrameGoodbyeButton", "GuildRegistrarFramePurchaseButton", "PetitionFrameSignButton", "TabardFrameAcceptButton" }) do
    local b = CreateFrame("Button", n, UIParent) b.Art = b:CreateTexture()
  end
  GuildRegistrarFrameEditBox = CreateFrame("EditBox", "GuildRegistrarFrameEditBox", GuildRegistrarFrame) GuildRegistrarFrameEditBox.Art = GuildRegistrarFrameEditBox:CreateTexture()
  __redraws = 0
  function __dark() for _, n in ipairs(__texts) do _G[n]:SetTextColor(0.2, 0.1, 0) end end
  function GuildRegistrar_OnShow() __redraws = __redraws + 1 __dark() end
  function PetitionFrame_Update() __redraws = __redraws + 1 __dark() end
`;

// The registrar's options and price, the tabard's pickers, cost box and money strip as the game builds them (QuestTitleButtonTemplate:
// a quest icon, a highlight strip, a title the game draws black; TabardFrameCustomizeTemplate: a label plate, its caption and two page
// arrows; the cost box a tooltip backdrop; the money strip a marble inset and a gold edge).
const CREATION_PARTS_ENV = CREATION_ENV + INSIDES_LUA + `
  AvailableServicesText, GuildRegistrarCostLabel, TabardFrameNameText = __text(GuildRegistrarFrame, "TEST-ONLY services"), __text(GuildRegistrarFrame, "Costs"), __text(TabardFrame, "TEST-ONLY vendor")
  for i = 1, 2 do
    local b = CreateFrame("Button", "GuildRegistrarButton" .. i, GuildRegistrarFrame)
    b.Icon, b.glow = __art(b), __art(b)
    b:SetFontString(__text(b, "TEST-ONLY option")) b:GetFontString():SetTextColor(0, 0, 0)
    b.GetHighlightTexture = function() return b.glow end
  end
  GuildRegistrarMoneyFrame, TabardFrameCostMoneyFrame, TabardFrameMoneyFrame = __moneyLine("GuildRegistrarMoneyFrame", GuildRegistrarFrame), __moneyLine("TabardFrameCostMoneyFrame", TabardFrame), __moneyLine("TabardFrameMoneyFrame", TabardFrame)
  TabardFrameCustomizationBorder = __art(TabardFrame, "TabardFrameCustomizationBorder")
  for i = 1, 5 do
    local p = CreateFrame("Frame", "TabardFrameCustomization" .. i, TabardFrame) __art(p) p.caption = __text(p, "TEST-ONLY caption")
    for _, side in ipairs({ "Left", "Right" }) do local b = CreateFrame("Button", p:GetName() .. side .. "Button", p) b.Art = b:CreateTexture() end
  end
  TabardFrameCostFrame, TabardFrameMoneyInset = __well("TabardFrameCostFrame", TabardFrame), __well("TabardFrameMoneyInset", TabardFrame)
  TabardFrameMoneyBg = CreateFrame("Frame", "TabardFrameMoneyBg", TabardFrame) __art(TabardFrameMoneyBg)
  -- Blizzard_UIPanels_Game/Mainline/TabardFrame.xml: two 35 x 35 turn buttons, the right one anchored 5 units over the left one.
  local left = CreateFrame("Button", "TabardCharacterModelRotateLeftButton", TabardFrame) left:SetSize(35, 35) left:SetPoint("BOTTOMLEFT", TabardFrame, "BOTTOMLEFT", 14, 33)
  local right = CreateFrame("Button", "TabardCharacterModelRotateRightButton", TabardFrame) right:SetSize(35, 35) right:SetPoint("TOPLEFT", left, "TOPRIGHT", -5, 0)
  left.Art, right.Art = left:CreateTexture(), right:CreateTexture()
`;

// The creation windows' names.
const CREATION = ["GuildRegistrarFrame", "PetitionFrame", "TabardFrame"];

it("guild creation: the three windows skinned, their texts and headings light, again after the game recolors them", () => {
  const addon = loggedIn(CREATION_ENV);
  for (const name of CREATION) {
    addon.eval(`${name}:Show()`);
    expect(windowState(addon, name), name).toMatchObject({ art: 0, nine: 0, panel: true, title: true });
  }
  expect(addon.eval("return GuildRegistrarFrame.Bg.__alpha"), "the parchment faded").toBe(0);
  // Whether a font string wears the theme color token (r, g, b of the text color).
  const color = (n) => addon.eval(`local c = ${n}.__textColor return { c[1], c[2], c[3] }`);
  const text = addon.eval('return { ns.Theme.RGB("text") }').slice(0, 3);
  const gold = addon.eval('return { ns.Theme.RGB("gold") }').slice(0, 3);
  expect(gold, "(gold is its own colour)").not.toEqual(text);
  expect(color("GuildRegistrarText"), "registrar text light").toEqual(text);
  expect(color("PetitionFrameCharterTitle"), "petition headings light, not gold").toEqual(text);
  addon.eval("GuildRegistrar_OnShow() PetitionFrame_Update()");
  expect([color("GuildRegistrarPurchaseText"), color("PetitionFrameMemberTitle"), color("PetitionFrameMemberName3")], "light again after the game's redraw").toEqual([text, text, text]);
  expect(addon.eval("return __redraws"), "the game's functions still run").toBe(2);
  expect(addon.eval(`local function themed(x) for _, r in ipairs({ x:GetRegions() }) do if r.__alpha ~= 0 then return true end end return false end
    return { GuildRegistrarFrameGoodbyeButton.Art.__alpha, PetitionFrameSignButton.Art.__alpha, TabardFrameAcceptButton.Art.__alpha, GuildRegistrarFrameEditBox.Art.__alpha,
      themed(GuildRegistrarFramePurchaseButton), themed(GuildRegistrarFrameEditBox) }`), "buttons and the name box themed").toEqual([0, 0, 0, 0, true, true]);
});

it("guild creation: a second show paints nothing more, the switch off leaves them the game's, a client without the texts loads cleanly", () => {
  const addon = loggedIn(CREATION_ENV);
  for (const name of CREATION) addon.eval(`${name}:Show()`);
  const painted = windowState(addon, "PetitionFrame").painted;
  for (const name of CREATION) addon.eval(`${name}:Hide() ${name}:Show()`);
  addon.eval("PetitionFrame_Update()");
  expect(windowState(addon, "PetitionFrame").painted, "painting again piles up nothing").toBe(painted);
  const off = loggedIn(CREATION_ENV, OFF);
  for (const name of CREATION) off.eval(`${name}:Show()`);
  off.eval("PetitionFrame_Update()");
  expect(off.eval("return { ns.FrameState('vgWindow')[GuildRegistrarFrame] == nil, PetitionFrameCharterTitle.__textColor[1] }"), "left the game's, its texts dark").toEqual([true, 0.2]);
  const bare = loggedIn(WINDOWS_ENV + `__window("PetitionFrame") __window("TabardFrame") GuildRegistrarFrameEditBox = {}`);
  bare.eval("PetitionFrame:Show() TabardFrame:Show()");
  expect([windowErrors(bare), bare.eval("return #ns.errors")], "no texts, no game functions, no buttons").toEqual(["none", 0]);
});

it("guild registrar and tabard: headings and labels light, the options rows keeping their icon, pickers and cost boxes sunk, prices in the number font", () => {
  const addon = loggedIn(CREATION_PARTS_ENV);
  for (const name of CREATION) addon.eval(`${name}:Show()`);
  expect([isText(addon, "AvailableServicesText"), isText(addon, "GuildRegistrarCostLabel"), isText(addon, "TabardFrameNameText"), addon.eval("return __headed(AvailableServicesText)")],
    "the services heading, the cost label and the vendor's name in the text colour").toEqual([true, true, true, true]);
  expect(addon.eval(`local b = GuildRegistrarButton1
    return { ns.Theme.RowParts(b) ~= nil, b.Icon.__alpha, b.glow.__alpha, ns.Theme.RowParts(GuildRegistrarButton2) ~= nil }`), "the options are theme rows, the quest icon kept, the hover strip faded").toEqual([true, 1, 0, true]);
  expect(isText(addon, "GuildRegistrarButton2:GetFontString()"), "the title in the text colour").toBe(true);
  addon.hover("GuildRegistrarButton1");
  expect(addon.eval("return ns.Theme.RowParts(GuildRegistrarButton1).hover:IsShown()"), "the hover wash under the mouse").toBe(true);
  addon.hover(null);
  expect(addon.eval(`local out = {}
    for i = 1, 5 do local p = _G["TabardFrameCustomization" .. i]
      out[i] = { __sunk(p), p.caption:GetAlpha(), ns.Theme.ArrowParts(_G[p:GetName() .. "LeftButton"]) ~= nil, ns.Theme.ArrowParts(_G[p:GetName() .. "RightButton"]) ~= nil } end
    return out`), "five pickers: an inset, the caption kept, two theme arrows each").toEqual(Array(5).fill([true, 1, true, true]));
  expect(addon.eval(`local l, r = TabardCharacterModelRotateLeftButton, TabardCharacterModelRotateRightButton
    local _, rel, relPoint, x = r:GetPoint(1)
    return { ns.Theme.ArrowParts(l) ~= nil, ns.Theme.ArrowParts(r) ~= nil, l.Art.__alpha, r.Art.__alpha, rel == l, relPoint, x == ns.Theme.SPACE.tight, r:GetNumPoints() }`),
    "H66-c-6: the turn buttons are theme arrows (the game's round art faded), side by side with a gap, not 5 units over each other").toEqual([true, true, 0, 0, true, "TOPRIGHT", true, 1]);
  expect(addon.eval(`return { TabardFrameCustomizationBorder.__alpha, __sunk(TabardFrameCostFrame), __sunk(TabardFrameMoneyInset), __faded(TabardFrameMoneyBg), __faded(TabardFrameCostFrame) }`),
    "the border art faded, the cost box and money inset faded with no box of their own, the gold edge faded").toEqual([0, false, false, true, true]);
  expect(addon.eval(`return { __themed(GuildRegistrarMoneyFrame.GoldButton.Text), __themed(TabardFrameCostMoneyFrame.GoldButton.Text), __themed(TabardFrameMoneyFrame.CopperButton.Text) }`), "the prices in the number font").toEqual([true, true, true]);
  addon.eval("GuildRegistrar_OnShow() TabardFrameNameText:SetTextColor(1, 0.8, 0)");
  expect([isText(addon, "AvailableServicesText"), windowErrors(addon), addon.eval("return #ns.errors")], "again after the game redraws").toEqual([true, "none", 0]);
});

it("guild registrar and tabard: a second show paints nothing more, the switch off leaves them the game's, missing parts load cleanly", () => {
  const addon = loggedIn(CREATION_PARTS_ENV);
  for (const name of CREATION) addon.eval(`${name}:Show()`);
  const painted = windowState(addon, "TabardFrame").painted;
  for (const name of CREATION) addon.eval(`${name}:Hide() ${name}:Show()`);
  expect(windowState(addon, "TabardFrame").painted, "painting again piles up nothing").toBe(painted);
  const off = loggedIn(CREATION_PARTS_ENV, OFF);
  for (const name of CREATION) off.eval(`${name}:Show()`);
  expect(off.eval("return { ns.Theme.RowParts(GuildRegistrarButton1) == nil, __faded(TabardFrameCustomization1), TabardFrameCustomizationBorder:GetAlpha(), GuildRegistrarButton1.glow:GetAlpha() }"), "left the game's").toEqual([true, false, 1, 1]);
  const odd = loggedIn(CREATION_ENV + `GuildRegistrarButton1 = {} TabardFrameCustomization1 = {} TabardFrameCustomization2 = CreateFrame("Frame", "TabardFrameCustomization2", TabardFrame)
    TabardFrameCostFrame = {} TabardFrameCustomizationBorder = {} TabardFrameMoneyBg = {}`);
  odd.eval("GuildRegistrarFrame:Show() TabardFrame:Show()");
  expect([windowErrors(odd), odd.eval("return #ns.errors")], "a client with the pickers and strips missing").toEqual(["none", 0]);
});

// Role poll and invite popups -----------------------------------------------------------------------------

// The role poll and dungeon invite popups: a dialog border, a close button, role buttons with an icon and a check, accept/decline.
const POPUP_ENV = WINDOWS_ENV + `
  for _, n in ipairs({ "RolePollPopup", "LFGInvitePopup" }) do
    local f = CreateFrame("Frame", n, UIParent) f:Hide()
    f.Border = CreateFrame("Frame", nil, f) f.Border.Art = f.Border:CreateTexture()
    f.Border.NineSlice = CreateFrame("Frame", nil, f.Border) f.Border.NineSlice.Edge = f.Border.NineSlice:CreateTexture()
    for _, role in ipairs({ "Tank", "Healer", "DPS" }) do
      local b = CreateFrame("Button", n .. "RoleButton" .. role, f) b.icon = b:CreateTexture() b:SetNormalTexture("TEST-ONLY-ICON")
      b.checkButton = CreateFrame("CheckButton", nil, b) b.checkButton.Check = b.checkButton:CreateTexture()
    end
    for _, k in ipairs({ "Accept", "Decline" }) do local b = CreateFrame("Button", n .. k .. "Button", f) b.Art = b:CreateTexture() end
  end
  RolePollPopup.CloseButton = CreateFrame("Button", "RolePollPopupCloseButton", RolePollPopup)
  RolePollPopup.acceptButton = RolePollPopupAcceptButton
`;

it("role poll and invite popups: border faded, panel painted, close and accept buttons themed, role icons untouched, the boxes under them themed", () => {
  const addon = loggedIn(POPUP_ENV);
  for (const name of ["RolePollPopup", "LFGInvitePopup"]) {
    addon.eval(`${name}:Show()`);
    expect(addon.eval(`local f = ${name}
      local panel = false for _, r in ipairs({ f:GetRegions() }) do if r.__alpha ~= 0 then panel = true end end
      local accept, decline = _G["${name}AcceptButton"], _G["${name}DeclineButton"]
      local tank = _G["${name}RoleButtonTank"]
      return { f.Border.Art.__alpha, f.Border.NineSlice.Edge.__alpha, panel, accept.Art.__alpha, decline.Art.__alpha,
        tank.icon.__alpha ~= 0, tank.checkButton.Check.__alpha == 0 }`), name).toEqual([0, 0, true, 0, 0, true, true]);
  }
  expect(addon.eval(`local function kind(n) local p = ns.Theme.CheckParts(_G[n .. "RoleButton" .. "Healer"].checkButton) return p and (p.ring and "radio" or "check") end
    return { kind("RolePollPopup"), kind("LFGInvitePopup") }`), "the box under a role icon: a radio on the role poll (one role), a check box on the dungeon invite").toEqual(["radio", "check"]);
  expect(addon.eval(`local glyph = false for _, r in ipairs({ RolePollPopupCloseButton:GetRegions() }) do if r.__texture and tostring(r.__texture):find("Close") then glyph = true end end return glyph`), "the close button wears the theme's X").toBe(true);
});

it("role poll and invite popups: a second show paints nothing more, the switch off leaves them the game's, missing parts load cleanly", () => {
  const addon = loggedIn(POPUP_ENV);
  addon.eval("RolePollPopup:Show() LFGInvitePopup:Show()");
  const painted = addon.eval("return ns.Theme.PaintedCount()");
  addon.eval("RolePollPopup:Hide() RolePollPopup:Show() LFGInvitePopup:Hide() LFGInvitePopup:Show()");
  expect(addon.eval("return ns.Theme.PaintedCount()"), "painting again piles up nothing").toBe(painted);
  const off = loggedIn(POPUP_ENV, OFF);
  off.eval("RolePollPopup:Show() LFGInvitePopup:Show()");
  expect(off.eval("return { ns.FrameState('vgWindow')[RolePollPopup] == nil, LFGInvitePopup.Border.Art.__alpha ~= 0 }"), "left the game's").toEqual([true, true]);
  const bare = loggedIn(`CreateFrame("Frame", "RolePollPopup", UIParent) RolePollPopup.Border = {} RolePollPopup.CloseButton = {} RolePollPopupAcceptButton = {}`);
  bare.eval("RolePollPopup:Show()");
  expect([windowErrors(bare), bare.eval("return #ns.errors")], "a popup with parts missing").toEqual(["none", 0]);
});

// Raid tab -----------------------------------------------------------------------------------------------

// The raid tab's frames as Blizzard_RaidUI makes them: eight group boxes with a label, member buttons, push buttons.
const RAID_PARTS = `
  for i = 1, 8 do
    local g = CreateFrame("Frame", "RaidGroup" .. i, RaidFrame) g.Outline = g:CreateTexture()
    local l = CreateFrame("Button", "RaidGroup" .. i .. "Label", g) l.Art = l:CreateTexture()
  end
  for i = 1, 40 do
    local b = CreateFrame("Button", "RaidGroupButton" .. i, RaidFrame, "SecureUnitButtonTemplate") b.Art = b:CreateTexture()
    b.name = b:CreateFontString("RaidGroupButton" .. i .. "Name", "ARTWORK") b.name:SetTextColor(0.1, 0.8, 0.2)
  end
  for _, n in ipairs({ "RaidFrameRaidInfoButton", "RaidFrameConvertToRaidButton" }) do local b = CreateFrame("Button", n, RaidFrame) b.Art = b:CreateTexture() end
  for i = 1, 16 do
    local b = CreateFrame("Button", "RaidClassButton" .. i, RaidFrame) b.Plate = b:CreateTexture() b.Plate:SetTexture("TEST-ONLY-ART")
    _G["RaidClassButton" .. i .. "IconTexture"] = b:CreateTexture() _G["RaidClassButton" .. i .. "IconTexture"]:SetTexture("TEST-ONLY-ART")
  end
  for i = 1, 8 do
    local fs = _G["RaidGroup" .. i .. "Label"]:CreateFontString(nil, "ARTWORK") fs:SetFont("TEST-ONLY-GAME", 12, "") fs:SetTextColor(1, 0.82, 0) _G["RaidGroup" .. i .. "Label"]:SetFontString(fs)
  end
  local info = CreateFrame("Frame", "RaidInfoFrame", RaidFrame) RaidInfoDetailHeader = info:CreateTexture() RaidInfoDetailHeader:SetTexture("TEST-ONLY-ART")
  info.Border = CreateFrame("Frame", nil, info) info.Border.Art = info.Border:CreateTexture() info.Border.Art:SetTexture("TEST-ONLY-ART")
  RaidInfoCloseButton = CreateFrame("Button", "RaidInfoCloseButton", info)
  for _, n in ipairs({ "RaidInfoInstanceLabel", "RaidInfoIDLabel" }) do local h = CreateFrame("Frame", n, info) h.Left = h:CreateTexture() h.Left:SetTexture("TEST-ONLY-ART") end
  for _, n in ipairs({ "RaidInfoExtendButton", "RaidInfoCancelButton" }) do local b = CreateFrame("Button", n, info) b.Art = b:CreateTexture() end
  info.ScrollBox = CreateFrame("Frame", nil, info) info.ScrollBox.Art = info.ScrollBox:CreateTexture() info.ScrollBox.Art:SetTexture("TEST-ONLY-ART")
  info.ScrollBox.rows = { CreateFrame("Button", nil, info.ScrollBox), false }
  info.ScrollBox.rows[1].name = info.ScrollBox.rows[1]:CreateFontString(nil, "ARTWORK") info.ScrollBox.rows[1].name:SetFont("TEST-ONLY-GAME", 12, "") info.ScrollBox.rows[1].name:SetTextColor(1, 0.82, 0)
  function info.ScrollBox:ForEachFrame(fn) for _, r in ipairs(self.rows) do fn(r) end end
  RaidFrameAllAssistCheckButtonText = RaidFrame:CreateFontString("RaidFrameAllAssistCheckButtonText", "ARTWORK")
  local c = CreateFrame("CheckButton", "RaidFrameAllAssistCheckButton", RaidFrame) c.Art = c:CreateTexture() c.text = RaidFrameAllAssistCheckButtonText c:SetChecked(true)
`;
// RaidFrame exists at login (Blizzard_RaidFrame); the groups and buttons come with Blizzard_RaidUI.
const RAID_ENV = WINDOWS_ENV + `local rf = CreateFrame("Frame", "RaidFrame", UIParent) rf:Hide() ` + RAID_PARTS;

it("raid tab: group boxes faded and panelled, member buttons flat with the game's class color kept, push buttons themed", () => {
  const addon = loggedIn(RAID_ENV);
  addon.eval("RaidFrame:Show()");
  expect(addon.eval(`local function themed(x) for _, r in ipairs({ x:GetRegions() }) do if r.__alpha ~= 0 then return true end end return false end
    local g = {} for i = 1, 8 do g[#g + 1] = RaidGroup1.Outline.__alpha == 0 and RaidGroup8.Outline.__alpha == 0 and _G["RaidGroup" .. i .. "Label"].Art.__alpha == 0 and themed(_G["RaidGroup" .. i]) end
    return { #g, g[1] and g[8], RaidGroupButton1.Art.__alpha, RaidGroupButton40.Art.__alpha, themed(RaidGroupButton40), themed(RaidFrameRaidInfoButton), RaidFrameRaidInfoButton.Art.__alpha,
      RaidFrameConvertToRaidButton.Art.__alpha, RaidGroupButton1Name.__textColor[2] }`), "the whole tab dressed").toEqual([8, true, 0, 0, true, true, 0, 0, 0.8]);
  expect(addon.eval(`local c = RaidFrameAllAssistCheckButtonText.__textColor return c[1] == ns.Theme.RGB("text")`), "the checkbox label in the text color").toBe(true);
  expect(addon.eval(`local function themed(x) for _, r in ipairs({ x:GetRegions() }) do if r.__alpha ~= 0 then return true end end return false end
    return { RaidGroup1Label:GetFontString().__textColor[1] == ns.Theme.RGB("text"), RaidGroup8Label:GetFontString().__textColor[1] == ns.Theme.RGB("text"), RaidClassButton1.Plate:GetAlpha(), RaidClassButton1IconTexture:GetAlpha(),
      RaidClassButton16.Plate:GetAlpha(), RaidClassButton16IconTexture:GetAlpha(), themed(RaidClassButton9) }`), "the group captions light, the class buttons' plates faded under a raised tile with their class icons kept")
    .toEqual([true, true, 0, 1, 0, 1, true]);
  expect(addon.eval(`local i = RaidInfoFrame local box = i.ScrollBox
    local function glyph(b) for _, r in ipairs({ b:GetRegions() }) do if r.__texture and tostring(r.__texture):find("Close") then return true end end return false end
    return { RaidInfoDetailHeader:GetAlpha(), i.Border.Art:GetAlpha(), glyph(RaidInfoCloseButton), RaidInfoInstanceLabel.Left:GetAlpha(), RaidInfoIDLabel.Left:GetAlpha(), RaidInfoExtendButton.Art:GetAlpha(),
      RaidInfoCancelButton.Art:GetAlpha(), box.Art:GetAlpha(), box.rows[1].name.__textColor[1] == ns.Theme.RGB("text") }`), "the saved-instance pop-out: art faded, its X the close glyph, headers and buttons flat, the list in an inset, the instance names light")
    .toEqual([0, 0, true, 0, 0, 0, 0, 0, true]);
  expect(addon.eval("local c = ns.Theme.CheckParts(RaidFrameAllAssistCheckButton) return { RaidFrameAllAssistCheckButton.Art.__alpha, c ~= nil and c.mark:IsShown() }"), "the All assist check button is a themed box, its art faded, its mark shown").toEqual([0, true]);
});

it("raid tab: the All assist box disabled before the tab shows greys its label after the label is painted, on a second show too, and gives it back enabled", () => {
  const addon = loggedIn(RAID_ENV + " RaidFrameAllAssistCheckButton:Disable()");
  addon.eval("RaidFrame:Show()");
  // Whether the All assist label is in the disabled tier.
  const label = () => isTok(addon, addon.eval("return RaidFrameAllAssistCheckButtonText.__textColor"), "disabled");
  expect(label(), "disabled: the label in the disabled tier, not the text colour painted before it").toBe(true);
  addon.eval("RaidFrame:Hide() RaidFrame:Show()");
  expect(label(), "shown again: still the disabled tier").toBe(true);
  addon.eval("RaidFrameAllAssistCheckButton:Enable()");
  expect(isTok(addon, addon.eval("return RaidFrameAllAssistCheckButtonText.__textColor"), "text"), "enabled: the text colour back").toBe(true);
});

it("raid tab: skinned when Blizzard_RaidUI loads after the tab, never in combat, a second show paints nothing more, the switch off leaves it the game's", () => {
  const addon = loggedIn(WINDOWS_ENV + `local rf = CreateFrame("Frame", "RaidFrame", UIParent) rf:Hide()`);
  addon.eval(RAID_PARTS);
  setCombat(addon, true);
  addon.fire("ADDON_LOADED", "Blizzard_RaidUI");
  expect(addon.eval("return { RaidGroup3.Outline.__alpha, RaidGroupButton5.Art.__alpha == nil }"), "the boxes at once, the secure buttons waiting out the fight").toEqual([0, true]);
  setCombat(addon, false);
  expect(addon.eval("return RaidGroupButton5.Art.__alpha"), "the buttons after it").toBe(0);
  addon.fire("ADDON_LOADED", "Blizzard_SomethingElse");
  addon.eval("RaidFrame:Show()");
  const painted = addon.eval("return ns.Theme.PaintedCount()");
  addon.eval("RaidFrame:Hide() RaidFrame:Show()");
  addon.fire("ADDON_LOADED", "Blizzard_RaidUI");
  expect(addon.eval("return ns.Theme.PaintedCount()"), "painting again piles up nothing").toBe(painted);
  const off = loggedIn(RAID_ENV, OFF);
  off.eval("RaidFrame:Show()");
  off.fire("ADDON_LOADED", "Blizzard_RaidUI");
  expect(off.eval("return { ns.FrameState('vgWindow')[RaidFrame] == nil, RaidGroup1.Outline.__alpha ~= 0, RaidGroupButton1.Art.__alpha ~= 0 }"), "left the game's").toEqual([true, true, true]);
});

it("raid tab: the parent window is skinned, and a client without the raid UI or some of its parts loads cleanly", () => {
  const addon = loggedIn(WINDOWS_ENV + `__window("RaidParentFrame")`);
  addon.eval("RaidParentFrame:Show()");
  expect(windowState(addon, "RaidParentFrame")).toMatchObject({ art: 0, nine: 0, panel: true, title: true });
  addon.fire("ADDON_LOADED", "Blizzard_RaidUI");
  const odd = loggedIn(`CreateFrame("Frame", "RaidFrame", UIParent) RaidGroup2 = {} RaidGroupButton3 = {} RaidFrameRaidInfoButton = {} RaidGroup4 = CreateFrame("Frame", nil, RaidFrame) RaidClassButton1 = {}
    RaidInfoFrame = CreateFrame("Frame", "RaidInfoFrame", RaidFrame) RaidInfoFrame.ScrollBox = {} RaidInfoInstanceLabel = {} RaidInfoExtendButton = {}`);
  odd.eval("RaidFrame:Show()");
  const noInfo = loggedIn(`CreateFrame("Frame", "RaidFrame", UIParent) RaidInfoFrame = {}`);
  noInfo.eval("RaidFrame:Show()");
  expect([windowErrors(addon), windowErrors(odd), windowErrors(noInfo), addon.eval("return #ns.errors"), odd.eval("return #ns.errors"), noInfo.eval("return #ns.errors")]).toEqual(["none", "none", "none", 0, 0, 0]);
});

// The social window (Forever's friends list) ------------------------------------------------------------

// The social window as Blizzard_SocialUI builds it: a portrait window with a Battle.net bar (plate, band, status
// dropdown, menu button with an icon), a friends pane (dividers, a search bar with a magnifier, a filter button,
// an action button, a list), a raid pane, side windows (a bordered broadcast dialog with an edit box and buttons,
// an ignore list that is a window) and side tabs from a pool, anchored again by every RefreshTabs.
const SOCIAL_ENV = WINDOWS_ENV + `
  local f = __window("SocialUIFrame")
  f.BattleNetBar = CreateFrame("Frame", nil, f) f.BattleNetBar.Background = f.BattleNetBar:CreateTexture()
  local box = CreateFrame("Frame", nil, f.BattleNetBar) f.BattleNetBar.ControlsContainer = box
  box.BattleNetBackground = box:CreateTexture()
  box.OnlineStatusDropdown = CreateFrame("Button", nil, box) box.OnlineStatusDropdown.Arrow = box.OnlineStatusDropdown:CreateTexture()
  box.BattleNetMenuButton = CreateFrame("Button", nil, box) box.BattleNetMenuButton.Icon = box.BattleNetMenuButton:CreateTexture()
  local function pane(key)
    local p = CreateFrame("Frame", nil, f) f[key] = p
    p.TopDivider = p:CreateTexture() p.BottomDivider = p:CreateTexture()
    p.FilterBar = CreateFrame("Frame", nil, p)
    p.FilterBar.SearchBar = CreateFrame("EditBox", nil, p.FilterBar)
    p.FilterBar.SearchBar.Background = p.FilterBar.SearchBar:CreateTexture() p.FilterBar.SearchBar.searchIcon = p.FilterBar.SearchBar:CreateTexture()
    p.FilterBar.SearchFilterDropdown = CreateFrame("Button", nil, p.FilterBar) p.FilterBar.SearchFilterDropdown.Arrow = p.FilterBar.SearchFilterDropdown:CreateTexture()
    p.ActionButton = CreateFrame("Button", nil, p)
    p.ScrollBox = CreateFrame("Frame", nil, p)
    return p
  end
  pane("FriendsList") pane("RecentAlliesList")
  f.RaidFrame = CreateFrame("Frame", nil, f) f.RaidFrame.RaidInfoButton = CreateFrame("Button", nil, f.RaidFrame) f.RaidFrame.ConvertToRaidButton = CreateFrame("Button", nil, f.RaidFrame)
  local cast = CreateFrame("Frame", nil, f) f.BattleNetBroadcastFrame = cast cast:Hide()
  cast.Border = CreateFrame("Frame", nil, cast) cast.Border.Edge = cast.Border:CreateTexture()
  cast.Title = cast:CreateFontString(nil, "OVERLAY")
  cast.EditBox = CreateFrame("EditBox", nil, cast) cast.EditBox.LeftBorder = cast.EditBox:CreateTexture()
  cast.UpdateButton = CreateFrame("Button", nil, cast) cast.CancelButton = CreateFrame("Button", nil, cast)
  f.IgnoreListFrame = __window("SocialUIIgnoreList") f.IgnoreListFrame:SetParent(f)
  f.IgnoreListFrame.BlockButton = CreateFrame("Button", nil, f.IgnoreListFrame)
  f.tabs, __refreshes = {}, 0
  function f:EnumerateTabs() local i = 0 return function() i = i + 1 return self.tabs[i] end end
  function f:RefreshTabs()
    __refreshes = __refreshes + 1
    for i = 1, 2 do
      local tab = self.tabs[i]
      if not tab then
        tab = CreateFrame("CheckButton", nil, self) self.tabs[i] = tab
        tab.Background = tab:CreateTexture() tab.SelectedTexture = tab:CreateTexture() tab.Icon = tab:CreateTexture() tab.Count = tab:CreateFontString(nil, "ARTWORK")
      end
      tab:ClearAllPoints()
      if i == 1 then tab:SetPoint("TOPLEFT", self, "TOPRIGHT", 0, -122) else tab:SetPoint("TOPLEFT", self.tabs[i - 1], "BOTTOMLEFT", 0, -3) end
      tab:Show()
    end
  end
  f:HookScript("OnShow", function(self) self:RefreshTabs() end)
`;

// Lua: whether a frame has a texture of its own that isn't the game's art and isn't faded (Vanguard painted it).
const PAINTED = `local function painted(x) for _, r in ipairs({ x:GetRegions() }) do if r.__texture ~= "TEST-ONLY-ART" and r.__alpha ~= 0 then return true end end return false end`;

it("social window: the window and its Battle.net bar, panes, side windows and tabs in the theme, the tabs again after the game makes them again", () => {
  const addon = loggedIn(SOCIAL_ENV);
  addon.eval("SocialUIFrame:Show()");
  expect(windowState(addon, "SocialUIFrame")).toMatchObject({ art: 0, nine: 0, portrait: 0, panel: true, title: true });
  expect(addon.eval(`local f, box = SocialUIFrame, SocialUIFrame.BattleNetBar.ControlsContainer ${PAINTED}
    return { f.BattleNetBar.Background.__alpha, box.BattleNetBackground.__alpha, painted(box.OnlineStatusDropdown), painted(box.BattleNetMenuButton), box.BattleNetMenuButton.Icon.__alpha, box.OnlineStatusDropdown.Arrow.__alpha }`),
  "the Battle.net bar: plate and band faded, dropdown and menu button flat, the menu icon and the dropdown's arrow kept").toEqual([0, 0, true, true, 1, 0]);
  expect(addon.eval(`local p = SocialUIFrame.FriendsList ${PAINTED}
    return { p.TopDivider.__alpha, p.BottomDivider.__alpha, painted(p.FilterBar.SearchBar), p.FilterBar.SearchBar.Background.__alpha, p.FilterBar.SearchBar.searchIcon.__alpha,
      painted(p.FilterBar.SearchFilterDropdown), painted(p.ActionButton), painted(SocialUIFrame.RecentAlliesList.ActionButton), painted(SocialUIFrame.RaidFrame.RaidInfoButton), painted(SocialUIFrame.RaidFrame.ConvertToRaidButton), p.FilterBar.SearchFilterDropdown.Arrow.__alpha }`),
  "a pane: dividers faded, the search box themed with its magnifier, the filter (theme arrow) and action buttons flat, the raid tab's buttons too").toEqual([0, 0, true, 0, 1, true, true, true, true, true, 0]);
  expect(addon.eval(`local f = SocialUIFrame ${PAINTED}
    local function tab(i) local t = f.tabs[i] return { t.Background.__alpha, t.Icon.__alpha == ns.Theme.TAB_DIM, painted(t) } end
    local _, rel, _, x = f.tabs[1]:GetPoint(1)
    return { tab(1), tab(2), rel == f, x == ns.GetModule("Windows").TabPad(f), __refreshes }`),
  "the side tabs: art faded, icons kept (greyed, none selected), flat, the first moved out to the panel's edge as every window's (H66-c-4)").toEqual([[0, true, true], [0, true, true], true, true, 1]);
  addon.eval("SocialUIFrame:RefreshTabs()");
  expect(addon.eval(`local f = SocialUIFrame local _, _, _, x = f.tabs[1]:GetPoint(1) return { __refreshes, x == ns.GetModule("Windows").TabPad(f), f.tabs[1].Background.__alpha }`), "made again: moved and skinned again").toEqual([2, true, 0]);
  addon.eval("SocialUIFrame.BattleNetBroadcastFrame:Show() SocialUIFrame.IgnoreListFrame:Show()");
  expect(addon.eval(`local cast, ignore = SocialUIFrame.BattleNetBroadcastFrame, SocialUIFrame.IgnoreListFrame ${PAINTED}
    return { cast.Border.Edge.__alpha, painted(cast), painted(cast.EditBox), cast.EditBox.LeftBorder.__alpha, painted(cast.UpdateButton), painted(cast.CancelButton), __titled(cast.Title),
      ignore.NineSlice.__alpha, painted(ignore), painted(ignore.BlockButton) }`),
  "the side windows: the broadcast dialog's border faded, a panel, its box, buttons and title themed; the ignore list a window with its button flat").toEqual([0, true, true, 0, true, true, true, 0, true, true]);
  expect([windowErrors(addon), addon.eval("return #ns.errors")], "no errors").toEqual(["none", 0]);
});

it("social window: a second show paints nothing more, the switch off leaves it the game's, missing parts load cleanly", () => {
  const addon = loggedIn(SOCIAL_ENV);
  addon.eval("SocialUIFrame:Show() SocialUIFrame.BattleNetBroadcastFrame:Show()");
  const painted = windowState(addon, "SocialUIFrame").painted;
  addon.eval("SocialUIFrame:Hide() SocialUIFrame:Show() SocialUIFrame.BattleNetBroadcastFrame:Hide() SocialUIFrame.BattleNetBroadcastFrame:Show() SocialUIFrame:RefreshTabs()");
  expect(windowState(addon, "SocialUIFrame").painted, "painting again piles up nothing").toBe(painted);
  const off = loggedIn(SOCIAL_ENV, OFF);
  off.eval("SocialUIFrame:Show()");
  expect([windowState(off, "SocialUIFrame").art !== 0, off.eval("return ns.FrameState('vgWindow')[SocialUIFrame] == nil and SocialUIFrame.tabs[1].Background.__alpha ~= 0")], "with the group off").toEqual([true, true]);
  const bare = loggedIn(WINDOWS_ENV + `__window("SocialUIFrame") SocialUIFrame.BattleNetBar = {} SocialUIFrame.FriendsList = CreateFrame("Frame", nil, SocialUIFrame) SocialUIFrame.FriendsList.FilterBar = {}
    SocialUIFrame.RaidFrame = {} SocialUIFrame.IgnoreListFrame = {} SocialUIFrame.BattleNetBroadcastFrame = CreateFrame("Frame", nil, SocialUIFrame)`);
  bare.eval("SocialUIFrame:Show()");
  expect([windowErrors(bare), bare.eval("return #ns.errors")], "a client with parts missing").toEqual(["none", 0]);
});

// The social window at Forever's size, its tabs 43 x 55 (LargeSideTabButtonTemplate) and the two side windows where
// SocialUIFrameMixin:InitializeSideWindowAnchoring puts them: TOPLEFT on the window's TOPRIGHT, the tab column's width
// (tab plus 7) over.
const SIDE_GEOMETRY_ENV = SOCIAL_ENV + `
  local f = SocialUIFrame f:SetSize(410, 675) f:SetPoint("CENTER")
  local refresh = f.RefreshTabs
  function f:RefreshTabs() refresh(self) for _, tab in ipairs(self.tabs) do tab:SetSize(43, 55) end end
  f.IgnoreListFrame:SetSize(300, 400)
  f.BattleNetBroadcastFrame:SetSize(300, 120)
  for _, side in ipairs({ f.IgnoreListFrame, f.BattleNetBroadcastFrame }) do side:ClearAllPoints() side:SetPoint("TOPLEFT", f, "TOPRIGHT", 43 + 7, 0) end
`;

// The gap (units) from the first side tab's right edge to each side window's panel (its left edge less its padding):
// the ignore list's, then the broadcast dialog's.
const sideGaps = (addon) => addon.eval(`local f, T = SocialUIFrame, ns.Theme
  local function gap(side) return math.floor(side:GetLeft() - T.Padding(side) - f.tabs[1]:GetRight() + 0.5) end
  return { gap(f.IgnoreListFrame), gap(f.BattleNetBroadcastFrame) }`);

// The gap (units) from each side window's painted panel to the panel of the window the game docks beside the social
// window while that side window is open: the panel manager reserves the window, the tab column (the tab art plus 7)
// and the side window's width, then leaves 32 (PANEl_SPACING_X) before the next window, a skinned FriendsFrame here.
const nextGaps = (addon) => addon.eval(`local f, T, nextWindow = SocialUIFrame, ns.Theme, FriendsFrame
  local function gap(side)
    nextWindow:ClearAllPoints() nextWindow:SetPoint("TOPLEFT", f, "TOPRIGHT", 43 + 7 + side:GetWidth() + 32, 0)
    return math.floor(nextWindow:GetLeft() - T.Padding(nextWindow) - (side:GetRight() + T.Padding(side)) + 0.5)
  end
  return { gap(f.IgnoreListFrame), gap(f.BattleNetBroadcastFrame) }`);
// Shows the social window, both side windows and the docked window beside them.
const openSide = (addon) => addon.eval("SocialUIFrame:Show() SocialUIFrame.IgnoreListFrame:Show() SocialUIFrame.BattleNetBroadcastFrame:Show() FriendsFrame:SetSize(384, 512) FriendsFrame:Show()");
it("social window: the side windows' panels stay between the side tabs and the next docked window's panel, tabs group on or off", () => {
  const addon = loggedIn(SIDE_GEOMETRY_ENV + '__window("FriendsFrame")');
  openSide(addon);
  expect(sideGaps(addon), "on: the tabs out past the panel as every window's (H66-c-4), both side panels the game's 7 past them").toEqual([7, 7]);
  expect(nextGaps(addon), "and the ignore list 1 short of the next window's panel; the dialog well short").toEqual([1, 9]);
  addon.eval("SocialUIFrame:Hide() SocialUIFrame:Show() SocialUIFrame:RefreshTabs() SocialUIFrame.IgnoreListFrame:Hide() SocialUIFrame.IgnoreListFrame:Show()");
  expect([sideGaps(addon), nextGaps(addon)], "moved once: showing again moves nothing further").toEqual([[7, 7], [1, 9]]);
  const noTabs = loggedIn(SIDE_GEOMETRY_ENV + '__window("FriendsFrame")', { savedVariables: "VanguardDB.profiles = { Default = { Windows = { tabs = false } } }" });
  openSide(noTabs);
  expect([sideGaps(noTabs), nextGaps(noTabs)], "off: the game's tabs where it puts them, both side panels still between them and the next window").toEqual([[7, 7], [12, 20]]);
});

it("social window: a side window that first shows up in a fight moves out once the fight is over; a hidden offset leaves it where it is", () => {
  const addon = loggedIn(SIDE_GEOMETRY_ENV + "__cast, SocialUIFrame.BattleNetBroadcastFrame = SocialUIFrame.BattleNetBroadcastFrame, nil");
  setCombat(addon, true);
  addon.eval("SocialUIFrame.BattleNetBroadcastFrame = __cast SocialUIFrame:Show() SocialUIFrame.IgnoreListFrame:Show() __cast:Show()");
  expect(sideGaps(addon)[1], "in the fight the broadcast dialog stays where the game put it (the tab column's 7, less the tabs' 11-unit move)").toBe(-4);
  setCombat(addon, false);
  expect(sideGaps(addon), "after it, both clear the tabs").toEqual([7, 7]);
  const hidden = loggedIn(SIDE_GEOMETRY_ENV + `
    local side = SocialUIFrame.IgnoreListFrame __gamePoint = side.GetPoint
    function side:GetPoint(i) local p, r, rp, x, y = __gamePoint(self, i) return p, r, rp, __wfgWorld.secret(x), y end`);
  hidden.eval("SocialUIFrame:Show() SocialUIFrame.IgnoreListFrame:Show()");
  expect([hidden.eval("return select(4, __gamePoint(SocialUIFrame.IgnoreListFrame, 1))"), windowErrors(hidden)], "a secret offset: left at the game's place, no error").toEqual([50, "none"]);
});

// TEST-ONLY social toasts as the game builds them: a hidden backdrop frame with its art, glow and X button;
// the Battle.net toast's icon, four lines and hover tooltip; the time-played alert's one line. The toast's
// ShowToast does what the game's BNToastMixin:ShowToast does as far as the look goes: sets the lines, greys
// the bottom one and shows the frame (Show() on a frame already up fires no OnShow); __showToast calls it.
const TOAST_ENV = WINDOWS_ENV + `
  function __toast(name)
    local f = CreateFrame("Frame", name, UIParent, "BackdropTemplate")
    f:Hide()
    for _ = 1, 3 do f:CreateTexture(nil, "BACKGROUND"):SetTexture("TEST-ONLY-ART") end
    f.glow = f:CreateTexture(nil, "OVERLAY") f.glow:SetTexture("TEST-ONLY-ART") f.glow:Hide()
    f.CloseButton = CreateFrame("Button", nil, f)
    f.CloseButton:CreateTexture(nil, "ARTWORK"):SetTexture("TEST-ONLY-ART")
    f.CloseButton:SetPoint("TOPRIGHT", -4, -3)
    return f
  end
  local bn = __toast("BNToastFrame")
  bn.IconTexture = bn:CreateTexture(nil, "ARTWORK") bn.IconTexture:SetTexture("TEST-ONLY-ICON")
  for _, key in ipairs({ "TopLine", "MiddleLine", "BottomLine", "DoubleLine" }) do
    bn[key] = bn:CreateFontString(nil, "ARTWORK") bn[key]:SetFont("TEST-ONLY-FONT", 12, "")
  end
  bn.TooltipFrame = CreateFrame("Frame", nil, bn, "BackdropTemplate")
  bn.TooltipFrame.NineSlice = CreateFrame("Frame", nil, bn.TooltipFrame)
  bn.TooltipFrame.Text = bn.TooltipFrame:CreateFontString(nil, "ARTWORK") bn.TooltipFrame.Text:SetFont("TEST-ONLY-FONT", 10, "")
  local time = __toast("TimeAlertFrame")
  time.Text = time:CreateFontString(nil, "ARTWORK") time.Text:SetFont("TEST-ONLY-FONT", 12, "")
  -- As BNToastMixin:ShowToast sets them (forever and live Blizzard_BNet/Mainline/BNet.lua): DoubleLine is plain text for a friend
  -- invite (BN_TOAST_NEW_INVITE) and holds a club name wrapped in a colour code for a community invitation; its grey is
  -- the XML's colour (BNet.xml), never a code. Only BottomLine for a friend coming online is wrapped whole in FRIENDS_GRAY_COLOR.
  function bn:ShowToast(online, club)
    self.DoubleLine:SetText(club and "You have been invited to join |cff82c5ffTEST-ONLY Club|r" or "TEST-ONLY single line") self.DoubleLine:SetTextColor(0.486, 0.518, 0.541)
    self.TopLine:SetText("|cff82c5ffTEST-ONLY Friend|r")
    if online then self.BottomLine:SetText("|cff999999TEST-ONLY has come online|r")
    else self.BottomLine:SetText("TEST-ONLY has gone offline") self.BottomLine:SetTextColor(0.5, 0.5, 0.5) end
    self:Show()
  end
  function __showToast(online, club) BNToastFrame:ShowToast(online, club) end
`;
// What the toasts look like: the Battle.net toast's art alphas, icon alpha, panel, bottom line colour and text, top line
// text, top and bottom line sizes, close glyph, whether the X kept the game's anchor, its tooltip's NineSlice alpha, panel
// and text colour; the time-played alert's panel and line size; the painted count.
const toastLook = (addon) => addon.eval(`
  local function painted(f) for _, r in ipairs({ f:GetRegions() }) do if r:GetObjectType() == "Texture" and r.__texture ~= "TEST-ONLY-ART" and r.__texture ~= "TEST-ONLY-ICON" and r:GetAlpha() ~= 0 then return true end end return false end
  local bn, time = BNToastFrame, TimeAlertFrame
  local art = {} for _, r in ipairs({ bn:GetRegions() }) do if r.__texture == "TEST-ONLY-ART" then art[#art + 1] = r:GetAlpha() end end
  local glyph = false for _, r in ipairs({ bn.CloseButton:GetRegions() }) do if r.__layer == "OVERLAY" and type(r.__texture) == "string" then glyph = r.__texture:match("Icons\\\\(%w+)$") or glyph end end
  return { art = art, icon = bn.IconTexture:GetAlpha(), panel = painted(bn), bottom = bn.BottomLine.__textColor, bottomText = bn.BottomLine:GetText(), topText = bn.TopLine:GetText(), top = select(2, bn.TopLine:GetFont()), small = select(2, bn.BottomLine:GetFont()),
    glyph = glyph, anchored = bn.CloseButton.__points.TOPRIGHT ~= nil, tipNine = bn.TooltipFrame.NineSlice:GetAlpha(), tipPanel = painted(bn.TooltipFrame), tipText = bn.TooltipFrame.Text.__textColor,
    timePanel = painted(time), timeText = select(2, time.Text:GetFont()), painted = ns.Theme.PaintedCount() }`);

it("social toasts: the Battle.net and time-played toasts are flat tooltip panels, lines in theme roles, the X the close glyph where the game put it", () => {
  const addon = loggedIn(TOAST_ENV);
  addon.eval("__showToast() TimeAlertFrame:Show()");
  const t = toastLook(addon);
  expect([t.art, t.icon, t.panel, t.glyph, t.anchored], "backdrop and glow at alpha 0, the Battle.net icon kept, a panel, the close glyph on the X, which stays in the toast's corner").toEqual([[0, 0, 0, 0], 1, true, "CloseMark", true]);
  expect([isTok(addon, t.bottom, "text2"), t.bottomText, t.top, t.small], "the bottom line the game greyed by SetTextColor: in secondary text, its words kept; top line at label size, bottom at small").toEqual([true, "TEST-ONLY has gone offline", 12, 10]);
  expect([isTok(addon, addon.eval("return BNToastFrame.DoubleLine.__textColor"), "text2"), addon.eval("return BNToastFrame.DoubleLine:GetText()")], "the single-line variant's grey in secondary text, its words as the game set them").toEqual([true, "TEST-ONLY single line"]);
  addon.eval("__showToast(false, true)");
  expect([isTok(addon, addon.eval("return BNToastFrame.DoubleLine.__textColor"), "text2"), addon.eval("return BNToastFrame.DoubleLine:GetText()")], "a community invitation: the line in secondary text, the community's own colour code kept (H44-16-1)").toEqual([true, "You have been invited to join |cff82c5ffTEST-ONLY Club|r"]);
  expect(addon.eval("BNToastFrame.BottomLine:SetText('|cff999999own |cffff0000words|r|r') BNToastFrame:Hide() BNToastFrame:Show() return BNToastFrame.BottomLine:GetText()"), "text with codes of its own that is not one whole wrap is left alone").toBe("|cff999999own |cffff0000words|r|r");
  expect([t.tipNine, t.tipPanel, isTok(addon, t.tipText, "text")], "its hover tooltip: NineSlice faded, a panel, light text").toEqual([0, true, true]);
  expect([t.timePanel, t.timeText], "the time-played alert: a panel, its line at label size").toEqual([true, 12]);
  addon.eval("__showToast(true)");
  const next = toastLook(addon);
  expect([addon.eval("return BNToastFrame:IsShown()"), next.painted, isTok(addon, next.bottom, "text2"), next.bottomText], "a friend coming online while the first toast is still up: the game sets the lines and shows the frame again with no OnShow, and the line is still re-dressed (from the ShowToast hook), the grey code stripped, nothing piling up")
    .toEqual([true, t.painted, true, "TEST-ONLY has come online"]);
  addon.eval("BNToastFrame:Hide() TimeAlertFrame:Hide() __showToast(true) TimeAlertFrame:Show()");
  const again = toastLook(addon);
  expect([again.painted, isTok(addon, again.bottom, "text2"), again.bottomText, again.topText], "the next toast, a friend coming online (the game writes the grey into the text): re-dressed without piling up, the grey code stripped so the line reads in secondary text, the name's Battle.net blue kept")
    .toEqual([t.painted, true, "TEST-ONLY has come online", "|cff82c5ffTEST-ONLY Friend|r"]);
  addon.eval("BNToastFrame:Hide() BNToastFrame.BottomLine:SetText(__wfgWorld.secret(1)) BNToastFrame:Show()");
  expect(addon.eval("return issecretvalue(BNToastFrame.BottomLine:GetText())"), "a line whose text the client hides is left as it is").toBe(true);
  expect([windowErrors(addon), addon.eval("return #ns.errors")], "no errors").toEqual(["none", 0]);
});

it("social toasts: the switch off leaves them the game's; a toast missing its parts shows cleanly", () => {
  const off = loggedIn(TOAST_ENV, OFF);
  off.eval("__showToast(true)");
  const t = toastLook(off);
  expect([t.art, t.panel, t.glyph, t.bottomText, off.eval("return ns.FrameState('vgWindow')[BNToastFrame] == nil")], "art kept, no panel, no glyph, the game's grey code left in the line, not watched").toEqual([[1, 1, 1, 1], false, false, "|cff999999TEST-ONLY has come online|r", true]);
  const bare = loggedIn(WINDOWS_ENV + 'local f = CreateFrame("Frame", "BNToastFrame", UIParent) f:Hide() function f:ShowToast() end');
  bare.eval("BNToastFrame:Show()");
  expect([windowErrors(bare), bare.eval("return #ns.errors"), bare.eval(`${PAINTED} return painted(BNToastFrame)`)], "a toast with no lines, icon, X or tooltip: a panel, no errors").toEqual(["none", 0, true]);
  const gone = loggedIn(WINDOWS_ENV + 'local f = CreateFrame("Frame", "BNToastFrame", UIParent) f:Hide()');
  gone.eval("BNToastFrame:Show()");
  expect([gone.eval(`${PAINTED} return painted(BNToastFrame)`), gone.eval("return ns.notes")], "a toast the game no longer shows through ShowToast keeps its look, said once").toEqual([false, ["window BNToastFrame: skin left off, the game's window has no ShowToast()"]]);
});

// TEST-ONLY voice chat prompts: toasts with their icon under Icon, one or two lines, and the offer's Join button.
const VOICE_ENV = TOAST_ENV + `
  local offer = __toast("VoiceChatPromptActivateChannel")
  offer.Icon = offer:CreateTexture(nil, "BORDER") offer.Icon:SetTexture("TEST-ONLY-ICON")
  offer.Text = offer:CreateFontString(nil, "BORDER") offer.Text:SetFont("TEST-ONLY-FONT", 12, "")
  offer.AcceptButton = CreateFrame("Button", nil, offer)
  local note = __toast("VoiceChatChannelActivatedNotification")
  note.Icon = note:CreateTexture(nil, "BORDER") note.Icon:SetTexture("TEST-ONLY-ICON")
  note.Text = note:CreateFontString(nil, "BORDER") note.Text:SetFont("TEST-ONLY-FONT", 12, "")
  note.Text2 = note:CreateFontString(nil, "BORDER") note.Text2:SetFont("TEST-ONLY-FONT", 12, "") note.Text2:SetText("|cff40bf40Party|r voice is on")
`;

it("voice chat prompts: flat tooltip panels, the icon kept, lines in theme roles with the game's colour codes, the Join button themed", () => {
  const addon = loggedIn(VOICE_ENV);
  addon.eval("VoiceChatPromptActivateChannel:Show() VoiceChatChannelActivatedNotification:Show()");
  expect(addon.eval(`local o, n = VoiceChatPromptActivateChannel, VoiceChatChannelActivatedNotification
    local function art(f) local a = {} for _, r in ipairs({ f:GetRegions() }) do if r.__texture == "TEST-ONLY-ART" then a[#a + 1] = r:GetAlpha() end end return a end
    return { art(o), art(n), o.Icon:GetAlpha(), n.Icon:GetAlpha(), select(2, o.Text:GetFont()) == ns.Theme.RoleSize("label"), select(2, n.Text2:GetFont()) == ns.Theme.RoleSize("small"),
      n.Text2:GetText(), select("#", o.AcceptButton:GetRegions()) > 0, o.CloseButton.__points.TOPRIGHT ~= nil }`),
    "both toasts' art faded, their icons kept, the offer's line at label size, the note's second line at small size with its colour code, the Join button themed, the X where it was")
    .toEqual([[0, 0, 0, 0], [0, 0, 0, 0], 1, 1, true, true, "|cff40bf40Party|r voice is on", true, true]);
  expect(addon.eval(`local c = ns.Theme.PaintedCount() VoiceChatPromptActivateChannel:Hide() VoiceChatPromptActivateChannel:Show() return ns.Theme.PaintedCount() == c`), "showing again paints nothing new").toBe(true);
  const off = loggedIn(VOICE_ENV, OFF);
  off.eval("VoiceChatPromptActivateChannel:Show()");
  expect(off.eval("return { VoiceChatPromptActivateChannel.Icon:GetAlpha(), ns.FrameState('vgWindow')[VoiceChatPromptActivateChannel] == nil }"), "switched off: not watched").toEqual([1, true]);
  const bare = loggedIn(WINDOWS_ENV + 'CreateFrame("Frame", "VoiceChatPromptActivateChannel", UIParent):Hide()');
  bare.eval("VoiceChatPromptActivateChannel:Show()");
  expect([windowErrors(bare), bare.eval("return #ns.errors")], "a prompt with no icon, lines or Join button: no errors").toEqual(["none", 0]);
});

// Guild dialogs and friends dialogs, R2.27 parts ----------------------------------------------------------

// Small builders for the dialogs' parts: a gold label, a flat button, a dropdown, a check box, a pool the game enumerates, a ScrollBox.
const PART_HELPERS_LUA = `
  function __lit(fs) local c, t = fs.__textColor, { ns.Theme.RGB("text") } return c ~= nil and c[1] == t[1] and c[2] == t[2] and c[3] == t[3] end
  function __gold(parent, key, text) local fs = __text(parent, text or key) fs:SetTextColor(1, 0.82, 0) if key then parent[key] = fs end return fs end
  function __btn(parent, text, key) local b = CreateFrame("Button", nil, parent) b.Art = __art(b) if text then b:SetText(text) end if key then parent[key] = b end return b end
  function __drop(parent, key) local d = CreateFrame("Button", nil, parent) d.Arrow, d.Art = __art(d), __art(d) parent[key] = d return d end
  function __check(parent, key) local c = CreateFrame("CheckButton", nil, parent) c.Box, c.Text = __art(c), __text(c, "label") if key then parent[key] = c end return c end
  function __pool(items) return { EnumerateActive = function() local i = 0 return function() i = i + 1 return items[i] end end } end
  function __box() local b = { rows = {}, callbacks = {} } function b:ForEachFrame(fn) for _, r in ipairs(self.rows) do fn(r) end end return b end
`;

// The dialogs' own parts on top of the ones above: the guild log's box, title and X button, the text edit's box and X button, the news
// filters' seven checks, the invite's tabard and named buttons, the settings dialog's text areas, checks, dropdowns and labels, the
// avatar picker's selection frame, the invite manager's list (marble, headers, striped rows), the channel popup's labels, the friends
// list's box, the invitee's name and the add-friend window's titles.
const DIALOG_PARTS_ENV = FRIENDS_ENV + INSIDES_LUA + PART_HELPERS_LUA + `
  ScrollUtil = { AddAcquiredFrameCallback = function(box, cb, owner) table.insert(box.callbacks, function(row) cb(owner, row) end) end }
  function __acquire(box, row) table.insert(box.rows, row) for _, cb in ipairs(box.callbacks) do cb(row) end return row end
  local log = CommunitiesGuildLogFrame
  log.Container = __well(nil, log) CommunitiesGuildLogFrameTitle = __gold(log, nil, "Guild Log") CreateFrame("Button", nil, log)
  local edit = CommunitiesGuildTextEditFrame
  CommunitiesGuildTextEditFrameAcceptButton:SetText("Accept")
  edit.Container = __well(nil, edit) edit.Container.ScrollFrame = CreateFrame("Frame", nil, edit.Container)
  edit.Container.ScrollFrame.EditBox = CreateFrame("EditBox", nil, edit.Container.ScrollFrame) edit.Container.ScrollFrame.EditBox.Art = __art(edit.Container.ScrollFrame.EditBox)
  CreateFrame("Button", nil, edit)
  local filters = CommunitiesGuildNewsFiltersFrame filters.GuildNewsFilterButtons = {}
  for i = 1, 7 do filters.GuildNewsFilterButtons[i] = __check(filters) end
  table.insert(filters.GuildNewsFilterButtons, {})
  GuildInviteFrameTabardBackground, GuildInviteFrameTabardEmblem, GuildInviteFrameTabardBorder = __art(GuildInviteFrame), __art(GuildInviteFrame), __art(GuildInviteFrame)
  for _, n in ipairs({ "GuildInviteFrameJoinButton", "GuildInviteFrameDeclineButton" }) do _G[n] = __btn(GuildInviteFrame, n) end
  GuildInviteFrameGuildName = __gold(GuildInviteFrame, nil, "TEST-ONLY guild")
  local set = CommunitiesSettingsDialog
  for _, k in ipairs({ "MessageOfTheDay", "Description", "MinIlvlOnly" }) do
    set[k] = CreateFrame("Frame", nil, set) __art(set[k]) set[k].EditBox = CreateFrame("EditBox", nil, set[k]) set[k].EditBox.Art = __art(set[k].EditBox)
  end
  for _, p in ipairs({ { "CrossFactionToggle", "CheckButton" }, { "ShouldListClub", "Button" }, { "AutoAcceptApplications", "Button" }, { "MaxLevelOnly", "Button" }, { "MinIlvlOnly", "Button" } }) do
    set[p[1]] = set[p[1]] or CreateFrame("Frame", nil, set) __check(set[p[1]], p[2])
  end
  for _, k in ipairs({ "ClubFocusDropdown", "LookingForDropdown", "LanguageDropdown" }) do __drop(set, k) end
  for _, k in ipairs({ "NameLabel", "ShortNameLabel", "DescriptionLabel", "MessageOfTheDayLabel" }) do __gold(set, k) end
  set.IconPreview = __art(set)
  local pick = CommunitiesAvatarPickerDialog pick.Selector = __well(nil, pick) __btn(pick.Selector, "Okay", "OkayButton") __btn(pick.Selector, "Cancel", "CancelButton")
  local tm = CommunitiesTicketManagerDialog
  tm.Icon, tm.Separator = __art(tm), __art(tm)
  __drop(tm, "ExpiresDropdown") __drop(tm, "UsesDropdown") tm.MaximizeButton = CreateFrame("Button", nil, tm) tm.MaximizeButton.Icon = __art(tm.MaximizeButton)
  for _, k in ipairs({ "LinkInstructions", "ExpandLabel", "ExpiresDropdownLabel", "UsesDropdownLabel" }) do __gold(tm, k) end
  local mgr = CreateFrame("Frame", nil, tm) tm.InviteManager = mgr __art(mgr)
  mgr.ArtOverlay, mgr.ScrollBox, mgr.ScrollBar = __well(nil, mgr), __box(), CreateFrame("Frame", nil, mgr)
  mgr.ScrollBox.Background, mgr.ScrollBar.Background = __art(mgr), __art(mgr.ScrollBar)
  mgr.ColumnDisplay = CreateFrame("Frame", nil, mgr) __art(mgr.ColumnDisplay) mgr.ColumnDisplay.columnHeaders = __pool({ __btn(mgr.ColumnDisplay) })
  function __ticket()
    local r = CreateFrame("Button", nil, mgr) r.Stripe = __art(r) __btn(r, "Copy", "CopyLinkButton") __btn(r, nil, "RevokeButton") r.RevokeButton.Icon = __art(r.RevokeButton)
    return r
  end
  __t1 = __ticket() table.insert(mgr.ScrollBox.rows, __t1)
  local pop = CreateChannelPopup
  pop.Header.Text = __gold(pop.Header, nil, "New channel") pop.Name.Label, pop.Password.Label = __gold(pop.Name, nil, "Channel name"), __gold(pop.Password, nil, "Password")
  __check(pop, "UseVoiceChat")
  FriendsFriendsFrame.ScrollFrameBorder.Art = FriendsFriendsFrame.ScrollFrameBorder.Art or __art(FriendsFriendsFrame.ScrollFrameBorder)
  BattleNetInviteFrame.InviteeName = __gold(BattleNetInviteFrame, nil, "TEST-ONLY invitee")
  local af = AddFriendFrame
  af.InfoFrame, af.EntryFrame = CreateFrame("Frame", nil, af), CreateFrame("Frame", nil, af)
  __btn(af.InfoFrame, "Okay", "OkayButton")
  af.InfoFrame.InfoContainer, af.EntryFrame.TitleContainer, af.EntryFrame.OptionsContainer = CreateFrame("Frame", nil, af.InfoFrame), CreateFrame("Frame", nil, af.EntryFrame), CreateFrame("Frame", nil, af.EntryFrame)
  __gold(af.EntryFrame.TitleContainer, "Title")
  for _, c in ipairs({ af.InfoFrame.InfoContainer, af.EntryFrame.OptionsContainer }) do
    for _, side in ipairs({ "LeftTextContainer", "RightTextContainer" }) do c[side] = CreateFrame("Frame", nil, c) __gold(c[side], "Title") end
  end
`;

it("social dialogs: the guild log's and text edit's boxes, titles and X buttons, the news filter checks, the invite's tabard and buttons", () => {
  const addon = loggedIn(DIALOG_PARTS_ENV);
  for (const name of DIALOGS) addon.eval(`${name}:Show()`);
  expect(addon.eval(`local log, edit = CommunitiesGuildLogFrame, CommunitiesGuildTextEditFrame
    local function glyph(b) for _, r in ipairs({ b:GetRegions() }) do if r.__texture and tostring(r.__texture):find("Close") then return true end end return false end
    local kids, tkids = { log:GetChildren() }, { edit:GetChildren() }
    return { __sunk(log.Container), __titled(CommunitiesGuildLogFrameTitle), glyph(kids[#kids]), glyph(CommunitiesGuildLogFrameCloseButton),
      __sunk(edit.Container), edit.Container.ScrollFrame.EditBox.Art:GetAlpha() == 0, glyph(tkids[#tkids]), glyph(CommunitiesGuildTextEditFrameAcceptButton) }`),
  "log and text edit: boxes sunk, the log's title a title, the X the close glyph, the text buttons not").toEqual([true, true, true, false, true, true, true, false]);
  expect(addon.eval(`local n = 0 for _, c in ipairs(CommunitiesGuildNewsFiltersFrame.GuildNewsFilterButtons) do if type(c.GetChecked) == "function" and ns.Theme.CheckParts(c) then n = n + 1 end end
    return { n, #CommunitiesGuildNewsFiltersFrame.GuildNewsFilterButtons }`), "seven news filter checks (the odd entry left alone)").toEqual([7, 8]);
  // The tab column's 32 (RightSideTab.xml), the tabs skin's padding, the flyout's own padding and a pixel.
  const reach = addon.eval("local f, w = CommunitiesGuildNewsFiltersFrame, CommunitiesFrame local T = ns.Theme return 32 + T.Padding(w) - T.Pixel(w) + T.Padding(f) + T.Pixel(f)");
  expect(addon.eval(`local f = CommunitiesGuildNewsFiltersFrame
    local function at() local p, rel, rp, x = f:GetPoint() return { p, rel == CommunitiesFrame, rp, x } end
    f:ClearAllPoints() f:Hide() f:Show()
    local shown = at() CommunitiesFrame:Show() CommunitiesFrame:Hide()
    return { shown, f:IsShown() }`), "the news filters flyout is attached beside the guild window (past its side tabs, H44-16-2) and closes with the window").toEqual([["TOPLEFT", true, "TOPRIGHT", reach], false]);
  expect(addon.eval(`return { GuildInviteFrameTabardBackground:GetAlpha(), GuildInviteFrameTabardEmblem:GetAlpha(), GuildInviteFrameTabardBorder:GetAlpha(),
      GuildInviteFrameJoinButton.Art:GetAlpha(), GuildInviteFrameDeclineButton.Art:GetAlpha(), __lit(GuildInviteFrameGuildName) }`),
  "the inviting guild's tabard kept, its border faded, Join and Decline flat, the guild name light").toEqual([1, 1, 0, 0, 0, true]);
});

// CommunitiesFrame.xml: ChatTab hangs 32 x 32 off the window's TOPRIGHT at y -36, each next tab 20 below the last (RightSideTab.xml
// is 32 x 32; GuildNews.xml's flyout is 264 x 230). The panel manager re-places a flyout it manages on every layout pass
// (Blizzard_UIParentPanelManager/Shared/UIParentPanelManager.lua: UpdateUIPanelPositions clears and sets its points on UIParent).
it("H44-16-2 social dialogs: the news filters flyout sits clear of the guild window's side tabs, and again after the game lays its panels out", () => {
  const tabs = `CommunitiesGuildNewsFiltersFrame:SetSize(264, 230)
    local f = CommunitiesFrame f:SetSize(814, 426) f:SetPoint("TOPLEFT", UIParent, "TOPLEFT", 20, -100)
    local prev for _, key in ipairs({ "ChatTab", "RosterTab", "GuildBenefitsTab", "GuildInfoTab" }) do
      local tab = CreateFrame("CheckButton", nil, f) tab:SetSize(32, 32) f[key] = tab
      if prev then tab:SetPoint("TOPLEFT", prev, "BOTTOMLEFT", 0, -20) else tab:SetPoint("TOPLEFT", f, "TOPRIGHT", 0, -36) end
      prev = tab
    end
    UpdateUIPanelPositions = function() local nf = CommunitiesGuildNewsFiltersFrame nf:ClearAllPoints() nf:SetPoint("TOPLEFT", UIParent, "TOPLEFT", 900, -100) end
    UpdateScaleForFitForOpenPanels = UpdateUIPanelPositions
    ShowUIPanel = UpdateUIPanelPositions`;
  const addon = loggedIn(DIALOG_PARTS_ENV + tabs);
  addon.eval("CommunitiesFrame:Show() CommunitiesGuildNewsFiltersFrame:Show()");
  // How many side tabs the news filter flyout covers.
  const covered = () => addon.eval(`local nf, f = CommunitiesGuildNewsFiltersFrame, CommunitiesFrame
    local function overlaps(a, b) return a:GetLeft() < b:GetRight() and b:GetLeft() < a:GetRight() and a:GetBottom() < b:GetTop() and b:GetBottom() < a:GetTop() end
    local n = 0 for _, key in ipairs({ "ChatTab", "RosterTab", "GuildBenefitsTab", "GuildInfoTab" }) do if overlaps(nf, f[key]) then n = n + 1 end end
    return { n, nf:GetLeft() > f:GetRight() }`);
  expect(covered(), "no side tab under the flyout, which starts past the window's right edge").toEqual([0, true]);
  addon.eval("UpdateUIPanelPositions()");
  expect(addon.eval("local p, rel = CommunitiesGuildNewsFiltersFrame:GetPoint() return rel == CommunitiesFrame"), "after the game's layout pass it is beside the window again").toBe(true);
  // H45-8-4: UI_SCALE_CHANGED -> UpdateScaleForFitForOpenPanels -> the delegate's UpdateUIPanelPositions re-places the panels
  // (Blizzard_UIParentPanelManager/Shared/UIParentPanelManager.lua), which the hook on the global UpdateUIPanelPositions misses.
  addon.eval("CommunitiesGuildNewsFiltersFrame:ClearAllPoints() CommunitiesGuildNewsFiltersFrame:SetPoint('TOPLEFT', UIParent, 'TOPLEFT', 900, -100) UpdateScaleForFitForOpenPanels()");
  expect(addon.eval("local p, rel = CommunitiesGuildNewsFiltersFrame:GetPoint() return rel == CommunitiesFrame"), "after a scale-fit pass it is beside the window again").toBe(true);
  // H64-w-1: a refused ShowUIPanel still ran the repair pass (same file), which the global hook alone missed.
  addon.eval("CommunitiesGuildNewsFiltersFrame:ClearAllPoints() CommunitiesGuildNewsFiltersFrame:SetPoint('TOPLEFT', UIParent, 'TOPLEFT', 900, -100) ShowUIPanel()");
  expect(addon.eval("local p, rel = CommunitiesGuildNewsFiltersFrame:GetPoint() return rel == CommunitiesFrame"), "after a ShowUIPanel it is beside the window again").toBe(true);
  addon.eval("CommunitiesGuildNewsFiltersFrame:Hide() UpdateUIPanelPositions()");
  expect(addon.eval("local p, rel = CommunitiesGuildNewsFiltersFrame:GetPoint() return rel == UIParent"), "a hidden flyout is left alone").toBe(true);
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});

it("social dialogs: the settings dialog's text areas, checks, dropdowns and labels, the avatar picker and the invite manager", () => {
  const addon = loggedIn(DIALOG_PARTS_ENV);
  for (const name of DIALOGS) addon.eval(`${name}:Show()`);
  expect(addon.eval(`local s = CommunitiesSettingsDialog
    local n = 0 for _, p in ipairs({ { "CrossFactionToggle", "CheckButton" }, { "ShouldListClub", "Button" }, { "AutoAcceptApplications", "Button" }, { "MaxLevelOnly", "Button" }, { "MinIlvlOnly", "Button" } }) do
      if ns.Theme.CheckParts(s[p[1]][p[2]]) then n = n + 1 end end
    return { __faded(s.MessageOfTheDay), s.MessageOfTheDay.EditBox.Art:GetAlpha(), __faded(s.Description), s.Description.EditBox.Art:GetAlpha(), s.MinIlvlOnly.EditBox.Art:GetAlpha(), n,
      s.ClubFocusDropdown.Art:GetAlpha(), s.ClubFocusDropdown.Arrow:GetAlpha(), s.LanguageDropdown.Arrow:GetAlpha(), __lit(s.NameLabel), __lit(s.ShortNameLabel), __lit(s.DescriptionLabel),
      __lit(s.MessageOfTheDayLabel), s.IconPreview:GetAlpha() }`),
  "two text areas and the item level box in the theme, five check boxes, three dropdowns that have theme arrows, four light labels, the avatar kept")
    .toEqual([true, 0, true, 0, 0, 5, 0, 0, 0, true, true, true, true, 1]);
  expect(addon.eval(`local p = CommunitiesAvatarPickerDialog return { __faded(p.Selector), p.Selector.OkayButton.Art:GetAlpha(), p.Selector.CancelButton.Art:GetAlpha() }`),
  "the selection frame faded, its two buttons flat").toEqual([true, 0, 0]);
  expect(addon.eval(`local t = CommunitiesTicketManagerDialog local m = t.InviteManager
    return { t.Icon:GetAlpha(), ns.Theme.DividerParts(t.Separator) ~= nil, t.ExpiresDropdown.Arrow:GetAlpha(), t.UsesDropdown.Art:GetAlpha(), t.MaximizeButton.Icon:GetAlpha(), __lit(t.LinkInstructions),
      __lit(t.ExpandLabel), __lit(t.ExpiresDropdownLabel), __lit(t.UsesDropdownLabel), __faded(m.ArtOverlay), m.ScrollBox.Background:GetAlpha(), m.ScrollBar.Background:GetAlpha(),
      __faded(m.ColumnDisplay), __sunk(m), ns.Theme.RowParts(__t1) ~= nil, __t1.Stripe:GetAlpha(), __t1.CopyLinkButton.Art:GetAlpha(), __t1.RevokeButton.Art:GetAlpha(), __t1.RevokeButton.Icon:GetAlpha() }`),
  "the invite manager: avatar kept, separator a line, dropdowns, labels light, marble and corners faded, an inset, headers flat, a row without its stripe, the revoke cross kept")
    .toEqual([1, true, 0, 0, 1, true, true, true, true, true, 0, 0, true, true, true, 0, 0, 0, 1]);
  addon.eval("__t2 = __acquire(CommunitiesTicketManagerDialog.InviteManager.ScrollBox, __ticket())");
  expect(addon.eval("return { ns.Theme.RowParts(__t2) ~= nil, __t2.Stripe:GetAlpha(), __t2.RevokeButton.Icon:GetAlpha() }"), "a row the game makes later is dressed too").toEqual([true, 0, 1]);
});

it("friends dialogs: the channel popup's title and labels, the friends list's box, the invitee's name and the add-friend window's titles", () => {
  const addon = loggedIn(DIALOG_PARTS_ENV);
  for (const name of ["CreateChannelPopup", "FriendsFriendsFrame", "BattleNetInviteFrame", "AddFriendFrame"]) addon.eval(`${name}:Show()`);
  expect(addon.eval(`local p = CreateChannelPopup return { __titled(p.Header.Text), __lit(p.Name.Label), __lit(p.Password.Label), ns.Theme.CheckParts(p.UseVoiceChat) ~= nil,
      __sunk(FriendsFriendsFrame.ScrollFrameBorder), __lit(BattleNetInviteFrame.InviteeName) }`),
  "the popup's header title and two labels, its voice check box, the friends list's box sunk, the invitee's name light").toEqual([true, true, true, true, true, true]);
  expect(addon.eval(`local f = AddFriendFrame local e, i = f.EntryFrame, f.InfoFrame
    return { f.InfoFrame.OkayButton.Art:GetAlpha(), __headed(e.TitleContainer.Title), __headed(i.InfoContainer.LeftTextContainer.Title), __headed(i.InfoContainer.RightTextContainer.Title),
      __headed(e.OptionsContainer.LeftTextContainer.Title), __headed(e.OptionsContainer.RightTextContainer.Title) }`),
  "Okay flat, the five titles heading text").toEqual([0, true, true, true, true, true]);
  expect([windowErrors(addon), addon.eval("return #ns.errors")], "no errors").toEqual(["none", 0]);
});

it("social dialogs: with the group off they stay the game's; dialogs with odd or missing parts load cleanly", () => {
  const off = loggedIn(DIALOG_PARTS_ENV, OFF);
  for (const name of DIALOGS) off.eval(`${name}:Show()`);
  expect(off.eval(`return { ns.Theme.CheckParts(CommunitiesSettingsDialog.ShouldListClub.Button) == nil, CommunitiesGuildLogFrame.Container.NineSlice:GetAlpha(), ns.Theme.RowParts(__t1) == nil }`), "left the game's").toEqual([true, 1, true]);
  const odd = loggedIn(DIALOG_PARTS_ENV + `
    CommunitiesGuildLogFrame.Container, CommunitiesGuildTextEditFrame.Container, CommunitiesGuildNewsFiltersFrame.GuildNewsFilterButtons = {}, {}, nil
    CommunitiesSettingsDialog.MessageOfTheDay, CommunitiesSettingsDialog.MinIlvlOnly, CommunitiesSettingsDialog.IconPreview = {}, {}, nil
    CommunitiesAvatarPickerDialog.Selector, CommunitiesTicketManagerDialog.InviteManager, CommunitiesTicketManagerDialog.Separator = {}, {}, {}
    GuildInviteFrameJoinButton, GuildInviteFrameTabardBackground = nil, nil CreateChannelPopup.Header, AddFriendFrame.InfoFrame = nil, nil`);
  for (const name of [...DIALOGS, "CreateChannelPopup", "AddFriendFrame"]) odd.eval(`${name}:Show()`);
  const rowless = loggedIn(DIALOG_PARTS_ENV + `CommunitiesTicketManagerDialog.InviteManager.ScrollBox.rows[1] = false CommunitiesTicketManagerDialog.InviteManager.ColumnDisplay = {} CommunitiesTicketManagerDialog.InviteManager.ScrollBar = nil`);
  rowless.eval("CommunitiesTicketManagerDialog:Show()");
  expect([windowErrors(odd), odd.eval("return #ns.errors"), windowErrors(rowless), rowless.eval("return #ns.errors")], "parts that are missing or not frames (a links list without its scroll bar too)").toEqual(["none", 0, "none", 0]);
});

// The guild window's own dialogs, R2.27 parts -------------------------------------------------------------

// The dialogs, pages and overlays that are parts of the guild window: the member detail pop-up (dark border, gold labels, buttons, rank
// dropdown, two note boxes), the channel edit dialog (name box, type check, description text area), the notification settings dialog
// (selection frame, dropdown, a scroll child with a check, two buttons and a divider, a pool of stream rows with two radios each), the
// invitation and ticket pages, the four reported-name overlays and the alert button.
const COMMUNITY_DIALOGS_ENV = PAGES_PARTS_ENV + PART_HELPERS_LUA + `
  local function sub(key) local d = CreateFrame("Frame", nil, f) __art(d) d.Bg = __art(d) f[key] = d return d end
  local md = sub("GuildMemberDetailFrame") md.Border = __well(nil, md) md.CloseButton = CreateFrame("Button", nil, md)
  for _, k in ipairs({ "Name", "ZoneLabel", "RankLabel", "OnlineLabel", "NoteLabel", "OfficerNoteLabel" }) do __gold(md, k) end
  __btn(md, "Remove", "RemoveButton") __btn(md, "Invite", "GroupInviteButton") __drop(md, "RankDropdown")
  md.NoteBackground, md.OfficerNoteBackground = __well(nil, md), __well(nil, md)
  local es = sub("EditStreamDialog") es.BG = __well(nil, es) es.NameEdit = CreateFrame("EditBox", nil, es) es.NameEdit.Art = __art(es.NameEdit)
  __gold(es, "NameLabel") __gold(es, "DescriptionLabel") __check(es, "TypeCheckbox")
  es.Description = CreateFrame("Frame", nil, es) __art(es.Description) es.Description.EditBox = CreateFrame("EditBox", nil, es.Description) es.Description.EditBox.Art = __art(es.Description.EditBox)
  for _, k in ipairs({ "Accept", "Cancel", "Delete" }) do __btn(es, k, k) end
  local notifDialog = sub("NotificationSettingsDialog") notifDialog.BG = __art(notifDialog) notifDialog.Selector = __well(nil, notifDialog) notifDialog.CloseButton = nil
  __btn(notifDialog.Selector, "Okay", "OkayButton") __btn(notifDialog.Selector, "Cancel", "CancelButton") __drop(notifDialog, "CommunitiesListDropdown")
  notifDialog.ScrollFrame = CreateFrame("Frame", nil, notifDialog) notifDialog.ScrollFrame.Child = CreateFrame("Frame", nil, notifDialog.ScrollFrame)
  local child = notifDialog.ScrollFrame.Child __check(child, "QuickJoinButton") __btn(child, "None", "NoneButton") __btn(child, "All", "AllButton") child.Separator = __art(child)
  function __stream()
    local e = CreateFrame("Button", nil, child) e.StreamName, e.Separator = __gold(e, nil, "TEST-ONLY stream"), __art(e)
    for _, k in ipairs({ "HideNotificationsButton", "ShowNotificationsButton" }) do e[k] = CreateFrame("CheckButton", nil, e) e[k].Art = __art(e[k]) end
    return e
  end
  notifDialog.active = { __stream() } notifDialog.buttonPool = __pool(notifDialog.active)
  function notifDialog:Refresh() end
  for _, k in ipairs({ "InvitationFrame", "TicketFrame" }) do
    local p = CreateFrame("Frame", nil, f) f[k] = p p.Backdrop, p.Icon, p.IconRing, p.InsetFrame = __art(p), __art(p), __art(p), __well(nil, p)
    __btn(p, "Accept", "AcceptButton") __btn(p, "Decline", "DeclineButton") p.Name = __text(p, "TEST-ONLY community")
    for _, t in ipairs({ "InvitationText", "Type", "MemberCount", "Leader" }) do __gold(p, t) end
  end
  for _, k in ipairs({ "GuildNameChangeFrame", "CommunityNameChangeFrame", "GuildPostingChangeFrame", "CommunityPostingChangeFrame" }) do
    local o = CreateFrame("Frame", nil, f) f[k] = o __art(o) __art(o) o.CloseButton = CreateFrame("Button", nil, o) __btn(o, "Go", "Button") __gold(o, "RenameText")
    o.EditBox = CreateFrame("EditBox", nil, o) o.EditBox.Art = __art(o.EditBox) o.Error = __text(o, "TEST-ONLY warning") o.Error:SetTextColor(1, 0, 0)
  end
  local alert = CreateFrame("Button", nil, f) f.GuildNameAlertFrame = alert
  for _, k in ipairs({ "BG", "GlowTopLeft", "GlowTop", "ShadowRight", "ShadowBottomLeft" }) do alert[k] = __art(alert) end
  alert.Icon = __art(alert)
`;

it("guild window dialogs: the member detail, channel edit and notification dialogs in the theme, the stream rows' radios and dividers", () => {
  const addon = loggedIn(COMMUNITY_DIALOGS_ENV);
  addon.eval("CommunitiesFrame:Show()");
  expect(addon.eval(`local d = CommunitiesFrame.GuildMemberDetailFrame
    return { d.Bg:GetAlpha(), __faded(d.Border), ns.Theme.PaintedCount and true, __lit(d.Name), __lit(d.ZoneLabel), __lit(d.RankLabel), __lit(d.OnlineLabel), __lit(d.NoteLabel), __lit(d.OfficerNoteLabel),
      d.RemoveButton.Art:GetAlpha(), d.GroupInviteButton.Art:GetAlpha(), d.RankDropdown.Art:GetAlpha(), d.RankDropdown.Arrow:GetAlpha(), __sunk(d.NoteBackground), __sunk(d.OfficerNoteBackground) }`),
  "the member pop-up: border faded, labels and name light, buttons flat, the rank dropdown has a theme arrow, both note boxes sunk")
    .toEqual([0, true, true, true, true, true, true, true, true, 0, 0, 0, 0, true, true]);
  expect(addon.eval(`local e = CommunitiesFrame.EditStreamDialog
    return { __faded(e.BG), e.NameEdit.Art:GetAlpha(), __lit(e.NameLabel), __lit(e.DescriptionLabel), ns.Theme.CheckParts(e.TypeCheckbox) ~= nil, __faded(e.Description),
      e.Description.EditBox.Art:GetAlpha(), e.Accept.Art:GetAlpha(), e.Cancel.Art:GetAlpha(), e.Delete.Art:GetAlpha() }`),
  "the channel edit dialog: boxes, check, text area and buttons themed, labels light").toEqual([true, 0, true, true, true, true, 0, 0, 0, 0]);
  // Reads what a notification stream row looks like.
  const stream = (e) => addon.eval(`local e = ${e} return { __lit(e.StreamName), ns.Theme.DividerParts(e.Separator) ~= nil, ns.Theme.CheckParts(e.HideNotificationsButton).ring ~= nil, ns.Theme.CheckParts(e.ShowNotificationsButton).ring ~= nil }`);
  expect(stream("CommunitiesFrame.NotificationSettingsDialog.active[1]"), "a stream row there from the start: name light, divider a line, two theme radios").toEqual([true, true, true, true]);
  addon.eval("local notifDialog = CommunitiesFrame.NotificationSettingsDialog table.insert(notifDialog.active, __stream()) notifDialog:Refresh()");
  expect(stream("CommunitiesFrame.NotificationSettingsDialog.active[2]"), "a row the game adds in a refresh").toEqual([true, true, true, true]);
  expect(addon.eval(`local n = CommunitiesFrame.NotificationSettingsDialog local c = n.ScrollFrame.Child
    return { n.BG:GetAlpha(), __faded(n.Selector), n.Selector.OkayButton.Art:GetAlpha(), n.Selector.CancelButton.Art:GetAlpha(), n.CommunitiesListDropdown.Arrow:GetAlpha(),
      ns.Theme.CheckParts(c.QuickJoinButton) ~= nil, c.NoneButton.Art:GetAlpha(), c.AllButton.Art:GetAlpha(), ns.Theme.DividerParts(c.Separator) ~= nil }`),
  "the notification dialog: black plate and selection frame faded, its buttons, dropdown, check and divider themed").toEqual([0, true, 0, 0, 0, true, 0, 0, true]);
});

it("guild window dialogs: the invitation and ticket pages, the reported-name overlays and their alert in the theme", () => {
  const addon = loggedIn(COMMUNITY_DIALOGS_ENV);
  addon.eval("CommunitiesFrame:Show()");
  for (const key of ["InvitationFrame", "TicketFrame"]) {
    expect(addon.eval(`local p = CommunitiesFrame.${key}
      return { p.Backdrop:GetAlpha(), p.Icon:GetAlpha(), p.IconRing:GetAlpha(), __sunk(p.InsetFrame), p.AcceptButton.Art:GetAlpha(), p.DeclineButton.Art:GetAlpha(), __lit(p.InvitationText), __lit(p.Type),
        __lit(p.MemberCount), __lit(p.Leader), __lit(p.Name) }`), `${key}: backdrop and ring faded, the avatar kept, an inset, buttons flat, the gold lines light, the name left`)
      .toEqual([0, 1, 0, true, 0, 0, true, true, true, true, false]);
  }
  for (const key of ["GuildNameChangeFrame", "CommunityNameChangeFrame", "GuildPostingChangeFrame", "CommunityPostingChangeFrame"]) {
    expect(addon.eval(`local o = CommunitiesFrame.${key}
      local panel = false for _, r in ipairs({ o:GetRegions() }) do if r.__texture ~= "TEST-ONLY-ART" and r.__alpha ~= 0 then panel = true end end
      return { __faded(o), panel, o.Button.Art:GetAlpha(), o.EditBox.Art:GetAlpha(), __lit(o.RenameText), o.Error.__textColor[2] }`), `${key}: art faded, a panel, button and box themed, the instruction light, the red warning kept`)
      .toEqual([true, true, 0, 0, true, 0]);
  }
  expect(addon.eval(`local a = CommunitiesFrame.GuildNameAlertFrame return { a.BG:GetAlpha(), a.GlowTopLeft:GetAlpha(), a.GlowTop:GetAlpha(), a.ShadowRight:GetAlpha(), a.ShadowBottomLeft:GetAlpha(), a.Icon:GetAlpha() }`),
  "the alert: the glow box faded, its icon kept").toEqual([0, 0, 0, 0, 0, 1]);
  expect([windowErrors(addon), addon.eval("return #ns.errors")], "no errors").toEqual(["none", 0]);
});

it("guild window dialogs: with the group off they stay the game's; a window with them missing or odd loads cleanly", () => {
  const off = loggedIn(COMMUNITY_DIALOGS_ENV, OFF);
  off.eval("CommunitiesFrame:Show()");
  expect(off.eval(`local f = CommunitiesFrame return { f.GuildMemberDetailFrame.Bg:GetAlpha(), ns.Theme.CheckParts(f.EditStreamDialog.TypeCheckbox) == nil, f.GuildNameAlertFrame.BG:GetAlpha(), f.InvitationFrame.Backdrop:GetAlpha() }`),
  "left the game's").toEqual([1, true, 1, 1]);
  const odd = loggedIn(COMMUNITY_DIALOGS_ENV + `
    local f = CommunitiesFrame f.GuildMemberDetailFrame, f.EditStreamDialog, f.InvitationFrame, f.GuildNameAlertFrame, f.GuildPostingChangeFrame = {}, false, {}, {}, nil
    f.NotificationSettingsDialog.buttonPool, f.NotificationSettingsDialog.ScrollFrame.Child, f.NotificationSettingsDialog.Refresh = {}, nil, nil
    f.TicketFrame.InsetFrame, f.GuildNameChangeFrame.RenameText = nil, nil`);
  odd.eval("CommunitiesFrame:Show()");
  const bare = loggedIn(PAGES_PARTS_ENV + `CommunitiesFrame.NotificationSettingsDialog = CreateFrame("Frame", nil, CommunitiesFrame)`);
  bare.eval("CommunitiesFrame:Show()");
  expect([windowErrors(odd), odd.eval("return #ns.errors"), windowErrors(bare), bare.eval("return #ns.errors")], "parts that are not frames or are missing").toEqual(["none", 0, "none", 0]);
});

// The channels window and the rename window, R2.28 parts ----------------------------------------------------

// The channels window with its buttons, insets, roster (heading, count, a ScrollBox of rows with a rank icon) and channel list (four
// pools of rows of its own: a header, text channels; each row's plate comes back on the game's Update), and the rename window with its
// descriptions, option rows, name box and money lines.
const CHANNEL_PARTS_ENV = FRIENDS_ENV + INSIDES_LUA + PART_HELPERS_LUA + `
  local cf = ChannelFrame
  __btn(cf, "New", "NewButton") __btn(cf, "Settings", "SettingsButton") cf.LeftInset, cf.RightInset = __well(nil, cf), __well(nil, cf)
  cf.ChannelRoster = CreateFrame("Frame", nil, cf) __gold(cf.ChannelRoster, "ChannelName") __gold(cf.ChannelRoster, "ChannelCount") cf.ChannelRoster.ScrollBox = __box()
  function __member() local r = CreateFrame("Button", nil, cf.ChannelRoster) r.NormalTexture, r.HighlightTexture, r.Rank = __art(r), __art(r), __art(r) return r end
  table.insert(cf.ChannelRoster.ScrollBox.rows, __member())
  local list = CreateFrame("Frame", nil, cf) cf.ChannelList = list list.items = { header = {}, text = {} }
  list.headerButtonPool, list.textChannelButtonPool = __pool(list.items.header), __pool(list.items.text)
  function list:Update() end
  function list:GetSelectedChannelButton() return self.items.text[1] end
  function __channel(header)
    local b = CreateFrame("Button", nil, list) b.NormalTexture, b.HighlightTexture = __art(b), __art(b)
    if header then b.Collapsed = __art(b) end
    function b:Update() self.NormalTexture:SetAlpha(1) end
    function b:SetIsSelectedChannel(on) end
    return b
  end
  __h, __c1, __c2 = __channel(true), __channel(), __channel()
  list.items.header[1], list.items.text[1], list.items.text[2] = __h, __c1, __c2
  local gr = GuildRenameFrame
  gr.TitleFlow, gr.RenameFlow = CreateFrame("Frame", nil, gr), CreateFrame("Frame", nil, gr)
  gr.TitleFlow.Description, gr.RenameFlow.Description, gr.RenameFlow.CostLabel = __text(gr.TitleFlow, "d1"), __text(gr.RenameFlow, "d2"), __text(gr.RenameFlow, "cost")
  for _, fs in ipairs({ gr.TitleFlow.Description, gr.RenameFlow.Description, gr.RenameFlow.CostLabel }) do fs:SetTextColor(0, 0, 0) end
  for _, k in ipairs({ "RenameOption", "RefundOption" }) do
    local b = CreateFrame("Button", nil, gr.TitleFlow) b.Icon, b.Art = __art(b), __art(b) b:SetFontString(__text(b, k)) b:GetFontString():SetTextColor(0, 0, 0) gr.TitleFlow[k] = b
  end
  gr.RenameFlow.NameBox = CreateFrame("EditBox", nil, gr.RenameFlow) gr.RenameFlow.NameBox.Art = __art(gr.RenameFlow.NameBox)
  gr.RenameFlow.CostFrame, gr.MoneyFrame = __moneyLine(nil, gr.RenameFlow), __moneyLine(nil, gr)
  __btn(gr, "Rename", "ContextButton")
`;

it("channels window: buttons, insets, roster heading and rows, and the channel list's rows in the theme, the selected one lit", () => {
  const addon = loggedIn(CHANNEL_PARTS_ENV);
  addon.eval("ChannelFrame:Show()");
  expect(windowState(addon, "ChannelFrame")).toMatchObject({ art: 0, nine: 0, panel: true, title: true });
  expect(addon.eval(`local f = ChannelFrame local r = f.ChannelRoster.ScrollBox.rows[1]
    return { f.NewButton.Art:GetAlpha(), f.SettingsButton.Art:GetAlpha(), __sunk(f.LeftInset), __sunk(f.RightInset), __faded(f.LeftInset) and __faded(f.RightInset), __lit(f.ChannelRoster.ChannelName), __lit(f.ChannelRoster.ChannelCount),
      ns.Theme.RowParts(r) ~= nil, r.NormalTexture:GetAlpha(), r.HighlightTexture:GetAlpha(), r.Rank:GetAlpha() }`),
  "New and Settings flat, both insets faded with no panel (the window's inset is the recess), the roster's heading and count light, its rows hoverable with the rank icon kept").toEqual([0, 0, false, false, true, true, true, true, 0, 0, 1]);
  // Reads what a channel list row looks like.
  const row = (r) => addon.eval(`local r = ${r} return { ns.Theme.RowParts(r) ~= nil, r.NormalTexture:GetAlpha(), r.HighlightTexture:GetAlpha(), ns.Theme.RowParts(r).rail:IsShown(), (r.Collapsed and r.Collapsed:GetAlpha()) or -1 }`);
  expect([row("__h"), row("__c1"), row("__c2")], "a header (its fold sign kept), the selected channel (lit), another channel").toEqual([[true, 0, 0, false, 1], [true, 0, 0, true, -1], [true, 0, 0, false, -1]]);
  addon.eval("__c1.NormalTexture:SetAlpha(1) __c1:Update() __c2.NormalTexture:SetAlpha(1) __c2:Update()");
  expect(addon.eval("return { __c1.NormalTexture:GetAlpha(), __c2.NormalTexture:GetAlpha() }"), "the game showing a plate again on its Update: faded again").toEqual([0, 0]);
  addon.eval("__c1:SetIsSelectedChannel(false) __c2:SetIsSelectedChannel(true)");
  expect([row("__c1")[3], row("__c2")[3]], "the selected look follows the game's selection").toEqual([false, true]);
  addon.eval("__late = __channel() table.insert(ChannelFrame.ChannelList.items.text, __late) ChannelFrame.ChannelList:Update()");
  expect(row("__late"), "a row the list gains in an Update").toEqual([true, 0, 0, false, -1]);
  expect([windowErrors(addon), addon.eval("return #ns.errors")], "no errors").toEqual(["none", 0]);
});

it("rename window: texts light, option rows with their icons, name box, button and money lines in the theme", () => {
  const addon = loggedIn(CHANNEL_PARTS_ENV);
  addon.eval("GuildRenameFrame:Show()");
  expect(windowState(addon, "GuildRenameFrame")).toMatchObject({ art: 0, nine: 0, panel: true, title: true });
  expect(addon.eval(`local g = GuildRenameFrame local t, r = g.TitleFlow, g.RenameFlow
    return { __lit(t.Description), __lit(r.Description), __lit(r.CostLabel), ns.Theme.RowParts(t.RenameOption) ~= nil, ns.Theme.RowParts(t.RefundOption) ~= nil, t.RenameOption.Icon:GetAlpha(), t.RenameOption.Art:GetAlpha(),
      __lit(t.RenameOption:GetFontString()), __lit(t.RefundOption:GetFontString()), g.ContextButton.Art:GetAlpha(), r.NameBox.Art:GetAlpha(), __themed(r.CostFrame.GoldButton.Text), __themed(g.MoneyFrame.GoldButton.Text) }`),
  "the three texts light, both options rows with icons kept and titles light, the button and name box flat, both money lines in the number font")
    .toEqual([true, true, true, true, true, 1, 0, true, true, 0, 0, true, true]);
});

it("channels and rename windows: with the group off they stay the game's; windows with parts missing or odd load cleanly", () => {
  const off = loggedIn(CHANNEL_PARTS_ENV, OFF);
  off.eval("ChannelFrame:Show() GuildRenameFrame:Show()");
  expect(off.eval(`return { ns.Theme.RowParts(__c1) == nil, __c1.NormalTexture:GetAlpha(), __lit(GuildRenameFrame.TitleFlow.Description), ns.Theme.RowParts(GuildRenameFrame.TitleFlow.RenameOption) == nil }`), "left the game's").toEqual([true, 1, false, true]);
  const odd = loggedIn(CHANNEL_PARTS_ENV + `
    ChannelFrame.ChannelRoster.ScrollBox, ChannelFrame.LeftInset, ChannelFrame.NewButton = {}, false, {}
    ChannelFrame.ChannelList.headerButtonPool, ChannelFrame.ChannelList.textChannelButtonPool, ChannelFrame.ChannelList.GetSelectedChannelButton = {}, { EnumerateActive = function() return function() return nil end end }, nil
    GuildRenameFrame.TitleFlow, GuildRenameFrame.RenameFlow.NameBox, GuildRenameFrame.MoneyFrame = nil, {}, {}`);
  odd.eval("ChannelFrame:Show() GuildRenameFrame:Show()");
  const rows = loggedIn(CHANNEL_PARTS_ENV + `ChannelFrame.ChannelList.items.text[2] = false ChannelFrame.ChannelList.items.header[1] = {}`);
  rows.eval("ChannelFrame:Show()");
  const bare = loggedIn(CHANNEL_PARTS_ENV + `ChannelFrame.ChannelList, ChannelFrame.ChannelRoster = nil, nil GuildRenameFrame.RenameFlow = nil`);
  bare.eval("ChannelFrame:Show() GuildRenameFrame:Show()");
  expect([windowErrors(odd), odd.eval("return #ns.errors"), windowErrors(rows), rows.eval("return #ns.errors"), windowErrors(bare), bare.eval("return #ns.errors")], "parts that are not frames, missing or rows that are not frames")
    .toEqual(["none", 0, "none", 0, "none", 0]);
});

// The social window's lists, cards and side windows, R2.29 parts ----------------------------------------------

// The social window with every list pane (a ScrollBox of cards and spacers; a card has a plate, a hover texture, icon buttons, an Accept
// button and a SetSelected the game calls), the quick join card's gold names, the recruit tab's reward card, the raid tab's check box,
// description and group cards (made again by UpdateContents, member buttons in each group's pool), and the side windows' headings and lists.
const SOCIAL_CARDS_ENV = SOCIAL_ENV + INSIDES_LUA + PART_HELPERS_LUA + `
  ScrollUtil = { AddAcquiredFrameCallback = function(box, cb, owner) table.insert(box.callbacks, function(row) cb(owner, row) end) end }
  function __acquire(box, row) table.insert(box.rows, row) for _, cb in ipairs(box.callbacks) do cb(row) end return row end
  local function listbox(p) local b = p.ScrollBox b.rows, b.callbacks = {}, {} b.Art = __art(b) function b:ForEachFrame(fn) for _, r in ipairs(self.rows) do fn(r) end end end
  pane("QuickJoinFrame") pane("FriendRequestsList") pane("RecruitAFriendFrame")
  for _, k in ipairs({ "FriendsList", "RecentAlliesList", "QuickJoinFrame", "FriendRequestsList", "RecruitAFriendFrame" }) do listbox(f[k]) end
  function __card(parent)
    local c = CreateFrame("Button", nil, parent) c.Background, c.HighlightTexture, c.Icon = __art(c), __art(c), __art(c)
    c.Highlight = __art(c, "BORDER") -- the quick join card's hover plate (QuickJoin.lua)
    for _, k in ipairs({ "PartyButton", "RAFSummonButton" }) do c[k] = CreateFrame("Button", nil, c) c[k].NormalTexture, c[k].ActionIcon = __art(c[k]), __art(c[k]) end
    __btn(c, "Accept", "AcceptButton")
    c.Members, c.Queues = { __gold(c, nil, "member") }, { __gold(c, nil, "queue") }
    function c:SetSelected(on) self.Highlight:SetAlpha(on and 0 or 0.5) end
    -- QuickJoinButtonMixin:SetEntry: the game adds a second queue line while it fills the card (CreateFontString in ApplyToFrame).
    function c:SetEntry() if not self.Queues[2] then self.Queues[2] = __gold(self, nil, "queue 2") end end
    return c
  end
  __k1 = __card(f.FriendsList.ScrollBox) table.insert(f.FriendsList.ScrollBox.rows, __k1) __spacer = CreateFrame("Frame", nil, f.FriendsList.ScrollBox) table.insert(f.FriendsList.ScrollBox.rows, __spacer)
  local rc = CreateFrame("Frame", nil, f.RecruitAFriendFrame) f.RecruitAFriendFrame.RewardClaiming = rc rc.Background, rc.Watermark = __art(rc), __art(rc)
  rc.MonthCount, rc.NextRewardName = CreateFrame("Frame", nil, rc), CreateFrame("Frame", nil, rc) __gold(rc.MonthCount, "Text") __gold(rc.NextRewardName, "Text") __btn(rc, "Claim", "ClaimOrViewRewardButton")
  local raid = f.RaidFrame
  raid.AllAssistCheckButton = __check(raid) raid.AllAssistCheckButton.Icon = __art(raid.AllAssistCheckButton) raid.AllAssistCheckButton.AllText = __gold(raid.AllAssistCheckButton, nil, "All")
  raid.RaidDescription = __gold(raid, nil, "TEST-ONLY description")
  function __group(parent) local g = CreateFrame("Frame", nil, parent) __art(g) g.playerPool = __pool({}) return g end
  function __player(parent) local p = CreateFrame("Button", nil, parent, "SecureUnitButtonTemplate") p.Background, p.DragBackground = __art(p), __art(p) p.DragBackground:Hide() return p end
  raid.groups = { __group(raid) } raid.groups[1].players = { __player(raid.groups[1]) }
  raid.groups[1].playerPool = __pool(raid.groups[1].players)
  function raid:UpdateContents() end
  local notice = CreateFrame("Frame", nil, f) f.BattleNetUnavailableNoticeFrame = notice notice:Hide() notice.Header = CreateFrame("Frame", nil, notice) __gold(notice.Header, "HeaderText")
  local info = CreateFrame("Frame", nil, f) f.RaidInfoFrame = info info:Hide() info.ScrollBox = CreateFrame("Frame", nil, info) info.ScrollBox.Art = __art(info.ScrollBox)
  info.ScrollBox.callbacks, info.ScrollBox.rows = {}, { CreateFrame("Button", nil, info.ScrollBox) } info.ScrollBox.rows[1].name = __gold(info.ScrollBox.rows[1], nil, "instance") table.insert(info.ScrollBox.rows, false)
  function info.ScrollBox:ForEachFrame(fn) for _, r in ipairs(self.rows) do fn(r) end end
  local ignore = f.IgnoreListFrame ignore.ScrollBox = CreateFrame("Frame", nil, ignore) ignore.ScrollBox.callbacks, ignore.ScrollBox.rows = {}, { CreateFrame("Button", nil, ignore.ScrollBox) }
  ignore.ScrollBox.rows[1].Name = __gold(ignore.ScrollBox.rows[1], nil, "ignored")
  function ignore.ScrollBox:ForEachFrame(fn) for _, r in ipairs(self.rows) do fn(r) end end
`;

it("social window cards: each list sits in an inset, its cards are theme rows with their icons kept, icon buttons on tiles, the selected look following the game", () => {
  const addon = loggedIn(SOCIAL_CARDS_ENV);
  addon.eval("SocialUIFrame:Show()");
  addon.eval("local f = SocialUIFrame __k2 = __acquire(f.RecentAlliesList.ScrollBox, __card(f.RecentAlliesList.ScrollBox)) __k3 = __acquire(f.QuickJoinFrame.ScrollBox, __card(f.QuickJoinFrame.ScrollBox)) __k4 = __acquire(f.FriendRequestsList.ScrollBox, __card(f.FriendRequestsList.ScrollBox)) __k5 = __acquire(f.RecruitAFriendFrame.ScrollBox, __card(f.RecruitAFriendFrame.ScrollBox))");
  expect(addon.eval(`local f = SocialUIFrame return { __sunk(f.FriendsList.ScrollBox), __sunk(f.RecentAlliesList.ScrollBox), __sunk(f.QuickJoinFrame.ScrollBox), __sunk(f.FriendRequestsList.ScrollBox), __sunk(f.RecruitAFriendFrame.ScrollBox), f.FriendsList.ScrollBox.Art:GetAlpha() }`),
  "five lists on sunk boxes without the game's art").toEqual([true, true, true, true, true, 0]);
  // Reads what a list card looks like.
  const card = (c) => addon.eval(`local c = ${c} return { ns.Theme.RowParts(c) ~= nil, c.Background:GetAlpha(), c.HighlightTexture:GetAlpha(), c.Icon:GetAlpha(), c.PartyButton.NormalTexture:GetAlpha(), c.PartyButton.ActionIcon:GetAlpha(),
    c.RAFSummonButton.NormalTexture:GetAlpha(), c.AcceptButton.Art:GetAlpha(), __lit(c.Members[1]), __lit(c.Queues[1]), ns.Theme.RowParts(c) and ns.Theme.RowParts(c).rail:IsShown() }`);
  for (const c of ["__k1", "__k2", "__k3", "__k4", "__k5"]) {
    expect(card(c), `${c}: a theme row, plate and hover texture faded, the icon and the action icon kept, the square plates faded, Accept flat, the names light`).toEqual([true, 0, 0, 1, 0, 1, 0, 0, true, true, false]);
  }
  expect(addon.eval("return ns.Theme.RowParts(__spacer) == nil"), "a spacer without a plate is left alone").toBe(true);
  expect(addon.eval("__k3:SetSelected(false) return { __k3.Highlight:GetAlpha(), __k3.Highlight.__alpha }"), "the game's init lights the hover plate at 0.5 after the card is dressed: it stays faded").toEqual([0, 0]);
  expect(addon.eval("__k3:SetEntry() return { #__k3.Queues, __lit(__k3.Queues[2]), __lit(__k3.Queues[1]) }"), "a queue line the game makes while filling the card is in the text colour too").toEqual([2, true, true]);
  addon.eval("__k1:SetSelected(true) __k3:SetSelected(true)");
  expect([card("__k1")[10], card("__k3")[10], card("__k2")[10]], "the game selecting a card lights it").toEqual([true, true, false]);
  addon.eval("__k1:SetSelected(false)");
  expect(card("__k1")[10], "and deselecting clears it").toBe(false);
  expect([windowErrors(addon), addon.eval("return #ns.errors")], "no errors").toEqual(["none", 0]);
});

// TEST-ONLY: the status dropdown keeps its presence in presenceTypeSelf and shows only a dot; the game's words for each presence.
const PRESENCE_ENV = SOCIAL_ENV + `
  SocialUIUtil = { GetLabelForPresenceType = function(t) return ({ "TEST-ONLY Available", "TEST-ONLY Away" })[t] end }
  __status = SocialUIFrame.BattleNetBar.ControlsContainer.OnlineStatusDropdown
  __status.presenceTypeSelf = 1
  function __status:UpdateToMenuSelections() end
`;

// Lua: the status dropdown's label text, and whether the dropdown is as wide as the dot, the label and the chevron.
const PRESENCE = `local label = ns.FrameState("vgPresenceLabel")[__status] local P = ns.GetModule("Windows").PRESENCE_LABEL
  return { label:GetText(), __status:GetWidth() == P.x + label:GetStringWidth() + P.chevron }`;

it("social window: the status dropdown shows its status in words after the dot, and follows the game's updates", () => {
  const addon = loggedIn(PRESENCE_ENV);
  addon.eval("SocialUIFrame:Show()");
  expect(addon.eval(PRESENCE), "the status now, the dropdown widened to hold it").toEqual(["TEST-ONLY Available", true]);
  addon.eval("__status.presenceTypeSelf = 2 __status:UpdateToMenuSelections()");
  expect(addon.eval(PRESENCE), "a new status after the game's update").toEqual(["TEST-ONLY Away", true]);
  addon.eval("SocialUIFrame:Hide() SocialUIFrame:Show()");
  expect(addon.eval("local n = 0 for _, r in ipairs({ __status:GetRegions() }) do if r.GetText and r:GetText() == 'TEST-ONLY Away' then n = n + 1 end end return n"), "one label, not one per show").toBe(1);
  const bare = loggedIn(SOCIAL_ENV);
  bare.eval("SocialUIFrame:Show()");
  expect([bare.eval("return ns.FrameState('vgPresenceLabel')[SocialUIFrame.BattleNetBar.ControlsContainer.OnlineStatusDropdown]:GetText()"), windowErrors(bare)], "a client without the game's words").toEqual(["", "none"]);
});

// TEST-ONLY: a friends or recent allies card with its presence dot and name block, placed as the game's
// LayoutScaledPresenceHolderAnchors and LayoutScaledTextHolderAnchors place them (19 px dot, the template's offsets).
const PRESENCE_CARD_LUA = `
  function __presenceCard(parent)
    local c = __card(parent)
    c.PresenceHolder, c.TextHolder = CreateFrame("Frame", nil, c), CreateFrame("Frame", nil, c)
    c.PresenceHolder:SetSize(19, 19)
    function c:LayoutScaledTextHolderAnchors()
      self.PresenceHolder:ClearAllPoints() self.PresenceHolder:SetPoint("CENTER", self, "TOPLEFT", 3, -4)
      self.TextHolder:ClearAllPoints() self.TextHolder:SetPoint("TOPLEFT", self.PresenceHolder, "BOTTOMRIGHT", -4, 3) self.TextHolder:SetPoint("BOTTOM", self, "BOTTOM", 0, 5)
    end
    c:LayoutScaledTextHolderAnchors()
    return c
  end
`;

// Lua: where a card's name block and presence dot are anchored.
const PLACED = (c) => `local c = ${c} local _, tr, tp, tx, ty = c.TextHolder:GetPointByName("TOPLEFT") local dp, dr, drp, dx, dy = c.PresenceHolder:GetPoint(1)
  return { tr == c, tp, tx, ty, dp, dr == c.TextHolder, drp, dx, dy, c.PresenceHolder:GetNumPoints() }`;

it("social window cards: the presence dot sits centred on the card's names, after each of the game's layouts", () => {
  const addon = loggedIn(SOCIAL_CARDS_ENV + PRESENCE_CARD_LUA);
  addon.eval("SocialUIFrame:Show() local f = SocialUIFrame __p1 = __acquire(f.FriendsList.ScrollBox, __presenceCard(f.FriendsList.ScrollBox)) __p2 = __acquire(f.RecentAlliesList.ScrollBox, __presenceCard(f.RecentAlliesList.ScrollBox))");
  // The block starts past the dot (3 + 9.5 + 4) at the game's height (-4 - 9.5 + 3); the dot keeps its centre 3 in.
  const centred = [true, "TOPLEFT", 16.5, -10.5, "CENTER", true, "LEFT", -13.5, 0, 1];
  expect([addon.eval(PLACED("__p1")), addon.eval(PLACED("__p2"))], "friends and recent allies cards").toEqual([centred, centred]);
  addon.eval("__p1:LayoutScaledTextHolderAnchors() __acquire(SocialUIFrame.FriendsList.ScrollBox, __p1)");
  expect(addon.eval(PLACED("__p1")), "laid out again by the game, and dressed again: the same place").toEqual(centred);
  expect([windowErrors(addon), addon.eval("return #ns.errors")], "no errors").toEqual(["none", 0]);
});

// A presence dot whose anchoring the client holds secret answers every GetPointByName value as a secret, relativeTo too
// (live Interface/AddOns/Blizzard_APIDocumentationGenerated/SimpleScriptRegionResizingAPIDocumentation.lua GetPointByName,
// SecretWhenAnchoringSecret): gamePresenceAnchors reads it through ns.PlainPoint, and the card keeps the game's layout.
it("H44-30-50 social window cards: a presence dot whose anchoring the client hides keeps the game's place, with no error", () => {
  const addon = loggedIn(SOCIAL_CARDS_ENV + PRESENCE_CARD_LUA);
  addon.eval("SocialUIFrame:Show() local f = SocialUIFrame __p1 = __presenceCard(f.FriendsList.ScrollBox) __wfgWorld.holdSecret(__p1.PresenceHolder, 'Anchoring') __acquire(f.FriendsList.ScrollBox, __p1)");
  expect(addon.eval("local d = __p1.PresenceHolder.__points.CENTER return { d.rel == __p1, d.x, d.y, #ns.errors }"),
    "the dot left on the card's corner as the game set it, nothing raised").toEqual([true, 3, -4, 0]);
  expect(windowErrors(addon), "no window errors").toBe("none");
});

it("social window: the reward card, the raid tab's check box, description and groups (the member buttons out of combat), the side windows' headings and lists", () => {
  const addon = loggedIn(SOCIAL_CARDS_ENV);
  addon.eval("SocialUIFrame:Show()");
  expect(addon.eval(`local rc = SocialUIFrame.RecruitAFriendFrame.RewardClaiming
    return { rc.Background:GetAlpha(), rc.Watermark:GetAlpha(), __lit(rc.MonthCount.Text), __lit(rc.NextRewardName.Text), rc.ClaimOrViewRewardButton.Art:GetAlpha() }`), "the reward card: backdrop faded, watermark kept, counts light, claim flat")
    .toEqual([0, 1, true, true, 0]);
  // Reads what the raid tab's groups look like.
  const raid = () => addon.eval(`local raid = SocialUIFrame.RaidFrame local g = raid.groups[1] local p = g.players[1]
    return { __faded(g), __sunk(g), p.Background:GetAlpha(), p.DragBackground:GetAlpha(), p.DragBackground:IsShown() }`);
  expect(addon.eval(`local raid = SocialUIFrame.RaidFrame local c = raid.AllAssistCheckButton
    return { ns.Theme.CheckParts(c) ~= nil, c.Icon:GetAlpha(), __lit(c.AllText), __lit(raid.RaidDescription) }`), "the All assist box a theme check box, its icon kept, its label and the description light").toEqual([true, 1, true, true]);
  expect(raid(), "the group card faded under an inset, the member button flat, its drag look kept (and still hidden)").toEqual([true, true, 0, 1, false]);
  addon.eval("SocialUIFrame.RaidFrame.groups = { __group(SocialUIFrame.RaidFrame) } SocialUIFrame.RaidFrame.groups[1].players = { __player(SocialUIFrame.RaidFrame.groups[1]) } SocialUIFrame.RaidFrame.groups[1].playerPool = __pool(SocialUIFrame.RaidFrame.groups[1].players)");
  setCombat(addon, true);
  addon.eval("SocialUIFrame.RaidFrame:UpdateContents()");
  expect(raid(), "the game making the groups again in combat: the group card dressed at once, the member button waiting").toEqual([true, true, 1, 1, false]);
  setCombat(addon, false);
  expect(raid(), "after the fight the member button is flat too").toEqual([true, true, 0, 1, false]);
  addon.eval("SocialUIFrame.BattleNetUnavailableNoticeFrame:Show() SocialUIFrame.RaidInfoFrame:Show()");
  expect(addon.eval(`local f = SocialUIFrame local row = f.RaidInfoFrame.ScrollBox.rows[1]
    return { __titled(f.BattleNetUnavailableNoticeFrame.Header.HeaderText), __sunk(f.RaidInfoFrame.ScrollBox), f.RaidInfoFrame.ScrollBox.Art:GetAlpha(), __lit(row.name), __lit(f.IgnoreListFrame.ScrollBox.rows[1].Name) }`),
  "the notice's heading a title, the saved-instance list inset with light names, the ignore list's names light").toEqual([true, true, 0, true, true]);
  expect([windowErrors(addon), addon.eval("return #ns.errors")], "no errors").toEqual(["none", 0]);
});

it("H66-c-8/c-9 social window: the reward card and every raid group are wells with no black edge, on both raid tabs", () => {
  // A theme token's colour now.
  const token = (addon, name) => addon.eval(`return { ns.Theme.RGB("${name}") }`);
  const social = loggedIn(SOCIAL_CARDS_ENV);
  social.eval("SocialUIFrame:Show()");
  expect(borderOf(social, "SocialUIFrame.RecruitAFriendFrame.RewardClaiming"), "the reward card's edge is the soft edge").toEqual(token(social, "softEdge"));
  expect(borderOf(social, "SocialUIFrame.RaidFrame.groups[1]"), "the social raid group's edge is the soft edge").toEqual(token(social, "softEdge"));
  const raid = loggedIn(RAID_ENV);
  raid.eval("RaidFrame:Show()");
  expect(borderOf(raid, "RaidGroup8"), "the old raid tab's group edge is the soft edge").toEqual(token(raid, "softEdge"));
  raid.slash("variant contrast");
  expect(borderOf(raid, "RaidGroup8"), "High contrast: its own soft edge").toEqual(token(raid, "softEdge"));
});

it("social window lists: with the group off they stay the game's; lists and side windows with parts missing or odd load cleanly", () => {
  const off = loggedIn(SOCIAL_CARDS_ENV, OFF);
  off.eval("SocialUIFrame:Show()");
  expect(off.eval("return { ns.Theme.RowParts(__k1) == nil, __k1.Background:GetAlpha(), __lit(SocialUIFrame.RaidFrame.RaidDescription), ns.Theme.CheckParts(SocialUIFrame.RaidFrame.AllAssistCheckButton) == nil }"), "left the game's").toEqual([true, 1, false, true]);
  const odd = loggedIn(SOCIAL_CARDS_ENV + `
    local f = SocialUIFrame f.RecruitAFriendFrame.RewardClaiming, f.FriendRequestsList.ScrollBox, f.QuickJoinFrame.ScrollBox = {}, {}, nil
    f.RaidFrame.groups, f.BattleNetUnavailableNoticeFrame.Header, f.RaidInfoFrame.ScrollBox = false, nil, {}
    __k1.Members, __k1.Queues, __k1.PartyButton, __k1.AcceptButton, __k1.SetSelected = false, {}, {}, false, nil
    f.IgnoreListFrame.ScrollBox.rows[1] = false table.insert(f.FriendsList.ScrollBox.rows, false)`);
  odd.eval("SocialUIFrame:Show()");
  const groups = loggedIn(SOCIAL_CARDS_ENV + `SocialUIFrame.RaidFrame.groups = { false, __group(SocialUIFrame.RaidFrame) } SocialUIFrame.RaidFrame.groups[2].playerPool = {} SocialUIFrame.RaidFrame.RaidDescription = nil`);
  groups.eval("SocialUIFrame:Show()");
  const bare = loggedIn(SOCIAL_CARDS_ENV + `SocialUIFrame.RaidFrame = {} SocialUIFrame.RecruitAFriendFrame = nil`);
  bare.eval("SocialUIFrame:Show()");
  expect([windowErrors(odd), odd.eval("return #ns.errors"), windowErrors(groups), groups.eval("return #ns.errors"), windowErrors(bare), bare.eval("return #ns.errors")], "parts missing or not frames")
    .toEqual(["none", 0, "none", 0, "none", 0]);
});

// Guild control window (R3.1) -----------------------------------------------------------------------------

// GuildControlUI as Blizzard_GuildControlUI builds it: a dialog frame (rock header, a bar under it, a close button, a title the game
// names, the page dropdown) and its four pages. The rank rows, bank tabs and Discord prompts are made by the game's page updates (global
// functions, which the window stores as its rankUpdate), here as small stand-ins that make a row the first time.
const CONTROL_PARTS = `
  GUILDCONTROL_SELECTRANK, GOLD_PER_DAY, COSTS_LABEL, DISCORD_SELECT_SERVER, DISCORD_SELECT_CHANNEL = "Select rank:", "Gold per day", "Costs:", "Server:", "Channel:"
  GUILD_BANK = "Guild Bank"
  function __fs(f) for _, r in ipairs({ f:GetRegions() }) do if r.GetText then return r end end end
  local f = CreateFrame("Frame", "GuildControlUI", UIParent) f:Hide() __art(f)
  f.NineSlice = CreateFrame("Frame", nil, f) f.NineSlice:CreateTexture(nil, "BORDER")
  f.CloseButton = CreateFrame("Button", "GuildControlUICloseButton", f)
  GuildControlUITitle = __gold(f, nil, "Guild Control")
  GuildControlUIHbar = CreateFrame("Frame", "GuildControlUIHbar", f) __art(GuildControlUIHbar)
  __drop(f, "dropdown")
  local function page(key, name) local p = CreateFrame("Frame", name, f) p:Hide() f[key] = p return p end
  local order = page("orderFrame", "GuildControlUIRankOrderFrame") __btn(order, "New rank", "newButton") __btn(order, "Duplicate", "dupButton")
  function __rankRow(i)
    local r = CreateFrame("Frame", "GuildControlUIRankOrderFrameRank" .. i, order)
    r.nameBox = CreateFrame("EditBox", nil, r) r.nameBox.Art = __art(r.nameBox)
    r.rankLabel = __gold(r, "rankLabel", "Rank " .. i .. ":")
    for _, k in ipairs({ "upButton", "downButton", "deleteButton" }) do __btn(r, nil, k) r[k].icon = __art(r[k]) end
    return r
  end
  __rankRow(1)
  __ranks = 2
  function GuildControlUI_RankOrder_Update(self) for i = 2, __ranks do if not _G["GuildControlUIRankOrderFrameRank" .. i] then __rankRow(i) end end end
  local perm = page("rankPermFrame", "GuildControlUIRankSettingsFrame")
  __drop(perm, "dropdown") __gold(perm.dropdown, nil, GUILDCONTROL_SELECTRANK)
  for i = 1, 3 do __check(perm) end
  perm.goldBox = CreateFrame("EditBox", nil, perm) perm.goldBox.Art = __art(perm.goldBox) __gold(perm.goldBox, nil, GOLD_PER_DAY)
  __gold(perm, "OfficerPermissions", "Access channels|nRemove from voice")
  GuildControlUIRankSettingsFrameBankLabel = __gold(perm, nil, "Guild Bank")
  function GuildControlUI_RankPermissions_Update(self) if not perm.extra then perm.extra = __check(perm) end end
  local bank = page("bankTabFrame", "GuildControlUIRankBankFrame")
  __drop(bank, "dropdown") __gold(bank.dropdown, nil, GUILDCONTROL_SELECTRANK)
  bank.inset = __well(nil, bank)
  function __bankTab(i)
    local t = CreateFrame("Frame", "GuildControlBankTab" .. i, bank.inset)
    t.owned, t.buy = CreateFrame("Frame", nil, t), CreateFrame("Frame", nil, t)
    __gold(t.owned, "tabName", "Tab " .. i) __check(t.owned, "viewCB") __check(t.owned, "depositCB")
    t.owned.editBox = CreateFrame("EditBox", nil, t.owned) t.owned.editBox.Art = __art(t.owned.editBox)
    __gold(t.buy, nil, COSTS_LABEL) t.buy.money = __moneyLine(nil, t.buy) __btn(t.buy, "Purchase", "button")
    return t
  end
  __bankTab(1)
  function GuildControlUI_BankTabPermissions_Update(self) if not GuildControlBankTab2 then __bankTab(2) end end
  local discord = page("discordFrame", "GuildControlUIRankDiscordFrame")
  __drop(discord, "serverDropdown") __gold(discord.serverDropdown, nil, DISCORD_SELECT_SERVER)
  __drop(discord, "channelDropdown") __gold(discord.channelDropdown, nil, DISCORD_SELECT_CHANNEL)
  __btn(discord, "Link", "channelButton")
  function GuildControlUI_Discord_Update(self)
    if DiscordLinkFrame then return end
    local l, u = CreateFrame("Frame", "DiscordLinkFrame", discord), CreateFrame("Frame", "DiscordUnlinkFrame", discord)
    __gold(l, "linkedTitle", "Linked") __gold(l, "linkedServer", "Server") __gold(l, "linkedChannel", "Channel")
    l.SeparateStream = CreateFrame("Frame", nil, l) __check(l.SeparateStream, "Button") __btn(l, "Unlink", "button")
    __gold(u, "unlinkedTitle", "Sign in") __btn(u, "Sign in", "button")
  end
  f:RegisterEvent("GUILD_RANKS_UPDATE")
  f.rankUpdate = GuildControlUI_RankOrder_Update
  f:SetScript("OnEvent", function(self) self.rankUpdate(self.orderFrame) end)
`;
const CONTROL_ENV = WINDOWS_ENV + INSIDES_LUA + PART_HELPERS_LUA + CONTROL_PARTS;

// Whether every game art texture on these frames is faded (alpha 0), by Lua expression list.
const faded = (addon, ...names) => addon.eval(`local out = {} for _, f in ipairs({ ${names.join(", ")} }) do out[#out + 1] = __faded(f) end return out`);

it("guild control: the window, its title, the bar under the header, the page dropdown and the rank rows in the theme", () => {
  const addon = loggedIn(CONTROL_ENV);
  addon.eval("GuildControlUI:Show()");
  expect(addon.eval(`local w = GuildControlUI
    return { __faded(w), w.NineSlice:GetAlpha(), __headed(GuildControlUITitle), ns.Theme.DividerParts(GuildControlUIHbar) ~= nil, __faded(GuildControlUIHbar), __faded(w.dropdown, w.dropdown.Arrow), w.dropdown.Arrow:GetAlpha() }`),
  "art faded, a title in the heading role, the bar a one-pixel line, the dropdown a flat button with its arrow").toEqual([true, 0, true, true, true, true, 0]);
  addon.eval("GuildControlUIRankOrderFrame:Show()");
  expect(addon.eval(`local r = GuildControlUIRankOrderFrameRank1
    return { __sunk(r.nameBox), __faded(r.nameBox), __lit(r.rankLabel), __themed(r.rankLabel), ns.Theme.ArrowParts(r.upButton) ~= nil, ns.Theme.ArrowParts(r.downButton) ~= nil,
      ns.Theme.ArrowParts(r.deleteButton) == nil, __faded(r.deleteButton, r.deleteButton.icon), r.deleteButton.icon:GetAlpha(), __faded(GuildControlUIRankOrderFrame.newButton), __faded(GuildControlUIRankOrderFrame.dupButton) }`),
  "a rank row: its name an edit box, the caption light, the move buttons theme arrows, the delete button a flat button keeping its cross, New and Duplicate flat")
    .toEqual([true, true, true, true, true, true, true, true, 1, true, true]);
  expect([windowErrors(addon), addon.eval("return #ns.errors")], "no errors").toEqual(["none", 0]);
});

it("guild control: the permission, bank tab and Discord pages in the theme, and what the game makes later dressed too", () => {
  const addon = loggedIn(CONTROL_ENV);
  addon.eval("GuildControlUI:Show()");
  expect(addon.eval(`local p = GuildControlUIRankSettingsFrame
    local boxes = 0 for _, c in ipairs({ p:GetChildren() }) do if ns.Theme.CheckParts(c) then boxes = boxes + 1 end end
    return { __faded(p.dropdown, p.dropdown.Arrow), __lit(__fs(p.dropdown)), boxes, __sunk(p.goldBox), __lit(__fs(p.goldBox)), __lit(p.OfficerPermissions),
      __looks(GuildControlUIRankSettingsFrameBankLabel, "section", "text2"), GuildControlUIRankSettingsFrameBankLabel:GetText() }`),
  "the permissions page: the rank dropdown flat with its caption light, the three check boxes, the gold box an edit box with its caption light, the officer list light, Bank a section head")
    .toEqual([true, true, 3, true, true, true, true, "GUILD BANK"]);
  addon.eval("GuildControlUI_RankPermissions_Update(GuildControlUIRankSettingsFrame)");
  expect(addon.eval("return ns.Theme.CheckParts(GuildControlUIRankSettingsFrame.extra) ~= nil"), "a check box the game makes later is a theme check box").toBe(true);
  expect(addon.eval(`local t = GuildControlBankTab1
    return { __faded(GuildControlUIRankBankFrame.dropdown, GuildControlUIRankBankFrame.dropdown.Arrow), __sunk(GuildControlUIRankBankFrame.inset), __lit(t.owned.tabName), __themed(t.owned.tabName),
      ns.Theme.CheckParts(t.owned.viewCB) ~= nil, ns.Theme.CheckParts(t.owned.depositCB) ~= nil, __sunk(t.owned.editBox), __lit(__fs(t.buy)), __faded(t.buy.button), __themed(t.buy.money.GoldButton.Text) }`),
  "the bank tab page: dropdown flat, the list in an inset, a tab's name light, its two check boxes and withdraw box, the price and Purchase button")
    .toEqual([true, true, true, true, true, true, true, true, true, true]);
  addon.eval("GuildControlUI_BankTabPermissions_Update(GuildControlUIRankBankFrame)");
  expect(addon.eval("local t = GuildControlBankTab2 return { ns.Theme.CheckParts(t.owned.viewCB) ~= nil, __faded(t.buy.button) }"), "a tab made later").toEqual([true, true]);
  addon.eval("GuildControlUI_Discord_Update(GuildControlUIRankDiscordFrame)");
  expect(addon.eval(`local d, l, u = GuildControlUIRankDiscordFrame, DiscordLinkFrame, DiscordUnlinkFrame
    return { __faded(d.serverDropdown, d.serverDropdown.Arrow), __lit(__fs(d.channelDropdown)), __faded(d.channelButton), __headed(l.linkedTitle), __lit(l.linkedServer), __lit(l.linkedChannel),
      ns.Theme.CheckParts(l.SeparateStream.Button) ~= nil, __faded(l.button), __lit(u.unlinkedTitle), __faded(u.button) }`),
  "the Discord page: its dropdowns and link button, and the two statuses the game makes on first use").toEqual([true, true, true, true, true, true, true, true, true, true]);
  expect([windowErrors(addon), addon.eval("return #ns.errors")], "no errors").toEqual(["none", 0]);
});

it("guild control: a rank added or removed (the game's event, its page update stored before the hooks) dresses the new row; the hooks go on once", () => {
  const addon = loggedIn(CONTROL_ENV);
  addon.eval("GuildControlUI:Show()");
  addon.eval("__ranks = 3 GuildControlUI:Hide() GuildControlUI:Show()");
  expect(addon.eval("return GuildControlUIRankOrderFrameRank3 == nil"), "no event yet, no row").toBe(true);
  addon.fire("GUILD_RANKS_UPDATE");
  expect(addon.eval("local r = GuildControlUIRankOrderFrameRank3 return { r ~= nil, ns.Theme.ArrowParts(r.upButton) ~= nil, __sunk(r.nameBox) }"), "the event made rank 3 through the stored update, and it is dressed").toEqual([true, true, true]);
  addon.eval("GuildControlUI_RankOrder_Update(GuildControlUIRankOrderFrame) GuildControlUI_RankOrder_Update(GuildControlUIRankOrderFrame)");
  const painted = addon.eval("return ns.Theme.PaintedCount()");
  addon.eval("GuildControlUI:Hide() GuildControlUI:Show() GuildControlUI_RankOrder_Update(GuildControlUIRankOrderFrame)");
  expect(addon.eval("return ns.Theme.PaintedCount()"), "painting again piles up nothing").toBe(painted);
  expect(addon.eval("local n = 0 for _, c in ipairs({ GuildControlUI:GetChildren() }) do n = n + 1 end return n"), "no extra frames").toBeGreaterThan(0);
  expect([windowErrors(addon), addon.eval("return #ns.errors")], "no errors").toEqual(["none", 0]);
});

it("guild control: skinned when Blizzard_GuildControlUI loads, a second show paints nothing more, the switch off leaves it the game's", () => {
  const addon = loggedIn(INSIDES_LUA + PART_HELPERS_LUA);
  addon.eval(CONTROL_PARTS);
  addon.fire("ADDON_LOADED", "Blizzard_GuildControlUI");
  expect(addon.eval("return { __faded(GuildControlUI), __faded(GuildControlUIRankOrderFrame.newButton), ns.FrameState('vgWindow')[GuildControlUI] }"), "dressed when its part of the game loads").toEqual([true, true, true]);
  addon.eval("GuildControlUI:Show()");
  const painted = addon.eval("return ns.Theme.PaintedCount()");
  addon.eval("GuildControlUI:Hide() GuildControlUI:Show()");
  addon.fire("ADDON_LOADED", "Blizzard_GuildControlUI");
  expect(addon.eval("return ns.Theme.PaintedCount()"), "painting again piles up nothing").toBe(painted);
  const off = loggedIn(CONTROL_ENV, OFF);
  off.eval("GuildControlUI:Show()");
  off.fire("ADDON_LOADED", "Blizzard_GuildControlUI");
  expect(off.eval(`return { ns.FrameState('vgWindow')[GuildControlUI] == nil, __faded(GuildControlUI), __faded(GuildControlUIRankOrderFrame.newButton), ns.Theme.DividerParts(GuildControlUIHbar) == nil }`), "with the group off: left the game's")
    .toEqual([true, false, false, true]);
});

it("guild control: a window with its pages, rows or parts missing or odd loads cleanly", () => {
  const bare = loggedIn(WINDOWS_ENV + `local f = CreateFrame("Frame", "GuildControlUI", UIParent) f:Hide()`);
  bare.eval("GuildControlUI:Show()");
  const odd = loggedIn(CONTROL_ENV + `
    local f = GuildControlUI GuildControlUIHbar, GuildControlUITitle, f.dropdown = {}, {}, {}
    f.orderFrame, f.rankPermFrame, f.bankTabFrame, f.discordFrame = {}, false, {}, {}
    GuildControlUIRankOrderFrameRank1 = {} GuildControlBankTab1 = { owned = {}, buy = false } DiscordLinkFrame, DiscordUnlinkFrame = {}, {}`);
  odd.eval("GuildControlUI:Show()");
  const tabs = loggedIn(CONTROL_ENV + `GuildControlBankTab1.owned, GuildControlBankTab1.buy = false, {}`);
  tabs.eval("GuildControlUI:Show()");
  const noHooks = loggedIn(CONTROL_ENV + `GuildControlUI_RankOrder_Update, GuildControlUI_Discord_Update = nil, nil`);
  noHooks.eval("GuildControlUI:Show()");
  expect([bare, odd, tabs, noHooks].map((a) => [windowErrors(a), a.eval("return #ns.errors")]), "parts missing or not frames").toEqual([["none", 0], ["none", 0], ["none", 0], ["none", 0]]);
});

// A pane's frame level, once the game set it from a secret, answers with one (FOREVER-API-FACTS 3): the fill under the guild
// window's rows is made without arithmetic on it. A text the client hides on a dialog button counts as a label, never compared.
it("guild window: a pane level the client hides is not used for the fill under its rows, and a hidden label counts as one", () => {
  const addon = loggedIn(GUILD_ENV + " CommunitiesFrame.MemberList.GetFrameLevel = function() return __wfgWorld.secret(100) end");
  addon.eval("CommunitiesFrame:Show()");
  expect(addon.eval(`local b = CreateFrame("Button", nil, UIParent) b.GetText = function() return __wfgWorld.secret("Close") end
    local fill = ns.FrameState("vgInsetFill")[CommunitiesFrame.MemberList.InsetFrame]
    return { fill ~= nil, ns.GetModule("Windows").HasLabel(b), #ns.errors }`), "the fill is made, the hidden label read as a label, nothing raised").toEqual([true, true, 0]);
});
