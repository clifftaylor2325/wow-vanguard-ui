-- The widget API the test stub allows: real WoW (Retail / Midnight-era)
-- widget methods, script handlers, frame types and templates. Test-only.
--
-- wow-stub.lua resolves a widget method only if it is listed here for that
-- widget's type, so a misspelled or nonexistent method fails the tests the
-- way it fails in game ("attempt to call a nil value"). Add a name only after
-- checking it exists in the client, never to make a test pass.

-- One lookup set (name -> true) from any number of name lists.
local function set(...)
  local out = {}
  for _, list in ipairs({ ... }) do
    for _, name in ipairs(list) do
      out[name] = true
    end
  end
  return out
end

-- Every region (frames, textures, font strings).
local REGION = {
  "AdjustPointsOffset", "ClearAllPoints", "ClearPoint", "ClearPointsOffset",
  "CreateAnimationGroup", "EnableMouse", "EnableMouseMotion", "EnableMouseWheel",
  "GetAlpha", "GetAnimationGroups", "GetBottom", "GetCenter", "GetDebugName",
  "GetEffectiveScale", "GetHeight", "GetLeft", "GetName",
  "GetNumPoints", "GetObjectType", "GetParent", "GetParentKey", "GetPoint",
  "GetPointByName", "GetRect", "GetRight", "GetScale", "GetScaledRect",
  "GetScript", "GetSize", "GetSourceLocation", "GetTop", "GetWidth",
  "HasScript", "Hide", "HookScript", "IsAnchoringRestricted", "IsDragging",
  "IsForbidden", "IsIgnoringParentAlpha", "IsIgnoringParentScale",
  "IsMouseClickEnabled", "IsMouseEnabled", "IsMouseMotionEnabled",
  "IsMouseMotionFocus", "IsMouseOver", "IsMouseWheelEnabled", "IsObjectType",
  "IsProtected", "IsRectValid", "IsShown", "IsVisible", "SetAllPoints",
  "SetAlpha", "SetAlphaFromBoolean", "SetHeight", "SetIgnoreParentAlpha", "SetIgnoreParentScale",
  "SetMouseClickEnabled", "SetMouseMotionEnabled", "SetParent", "SetParentKey",
  "SetPassThroughButtons", "SetPoint", "SetScale", "SetScript", "SetShown", "SetSize",
  "SetWidth", "Show", "StopAnimating",
  -- The secret-aspect checks: SimpleFrameScriptObjectAPIDocumentation.lua:197, :211, :228 (HasAnySecretAspect, HasSecretAspect,
  -- HasSecretValues) on both clients, and SimpleScriptRegionAPIDocumentation.lua:414 (forever; :390 on Retail 12.1.5, IsAnchoringSecret).
  "HasAnySecretAspect", "HasSecretAspect", "HasSecretValues", "IsAnchoringSecret",
  -- Whether the current Lua may reach the object: SimpleFrameScriptObjectAPIDocumentation.lua:45 on both clients.
  "CanBeAccessedInContext",
}

-- Textures, font strings and lines.
local LAYERED = {
  "GetDrawLayer", "GetVertexColor", "SetDrawLayer", "SetVertexColor",
}

local TEXTURE = {
  "AddMaskTexture", "GetAtlas", "GetBlendMode", "GetRotation", "GetTexCoord",
  "GetTexture", "GetTextureFileID", "IsDesaturated", "RemoveMaskTexture",
  "SetAtlas", "SetBlendMode", "SetColorTexture", "SetDesaturated",
  "SetDesaturation", "SetGradient", "SetHorizTile", "SetMask", "SetRotation",
  "SetSnapToPixelGrid", "SetTexCoord", "SetTexelSnappingBias", "SetTexture", "SetTextureSliceMargins",
  "SetVertTile", "SetVertexOffset",
}

-- Shared by font strings and edit boxes (FontInstance).
local FONT = {
  "GetFont", "GetFontObject", "GetJustifyH", "GetJustifyV", "GetShadowColor",
  "GetShadowOffset", "GetSpacing", "GetTextColor", "SetFont", "SetFontObject",
  "SetJustifyH", "SetJustifyV", "SetShadowColor", "SetShadowOffset",
  "SetSpacing", "SetTextColor",
}

local FONT_STRING = {
  "CanNonSpaceWrap", "CanWordWrap", "GetLineHeight", "GetMaxLines",
  "GetNumLines", "GetStringHeight", "GetStringWidth", "GetText", "GetTextScale",
  "GetUnboundedStringWidth", "IsTruncated", "SetFormattedText",
  "SetIndentedWordWrap", "SetMaxLines", "SetNonSpaceWrap", "SetText",
  "SetTextHeight", "SetTextScale", "SetWordWrap",
}

-- GetEffectiveAlpha is a frame's only: SimpleFrameAPIDocumentation.lua:366 on both clients, in no region, texture or
-- font string docs file.
local FRAME = {
  "CreateFontString", "CreateLine", "CreateMaskTexture", "CreateTexture",
  "DisableDrawLayer", "DoesClipChildren", "EnableDrawLayer", "EnableKeyboard",
  "GetAttribute", "GetChildren", "GetEffectiveAlpha", "GetFrameLevel", "GetFrameStrata", "GetID",
  "GetNumChildren", "GetRegions", "IsClampedToScreen", "IsEventRegistered",
  "IsKeyboardEnabled", "IsMovable", "IsResizable", "IsToplevel", "IsUserPlaced",
  "Lower", "Raise", "RegisterAllEvents", "RegisterEvent", "RegisterForDrag",
  "RegisterUnitEvent", "SetAttribute", "SetClampRectInsets",
  "SetClampedToScreen", "SetClipsChildren", "SetDontSavePosition",
  "SetFixedFrameLevel", "SetFixedFrameStrata", "SetFrameLevel",
  "SetFrameStrata", "SetHitRectInsets", "SetHyperlinksEnabled", "SetID", "SetIsFrameBuffer",
  "SetMovable", "SetPropagateKeyboardInput", "SetResizable",
  "SetResizeBounds", "SetToplevel", "SetUserPlaced", "StartMoving",
  "StartSizing", "StopMovingOrSizing", "UnregisterAllEvents",
  "UnregisterEvent",
}

local BUTTON = {
  "Click", "Disable", "Enable", "GetButtonState", "GetDisabledTexture",
  "GetFontString", "GetHighlightTexture", "GetNormalTexture",
  "GetNormalFontObject", "GetPushedTexture", "GetText", "IsEnabled", "LockHighlight",
  "RegisterForClicks", "SetButtonState", "SetDisabledTexture", "SetEnabled",
  -- SetMotionScriptsWhileDisabled: forever SimpleButtonAPIDocumentation.lua.
  "SetMotionScriptsWhileDisabled", "GetMotionScriptsWhileDisabled",
  "SetFontString", "SetHighlightTexture", "SetNormalFontObject",
  "SetNormalTexture", "SetPushedTexture", "SetText", "UnlockHighlight",
  -- The label's font object per state (SimpleButtonAPIDocumentation, forever branch of wow-ui-source).
  "GetDisabledFontObject", "GetHighlightFontObject", "SetDisabledFontObject", "SetHighlightFontObject",
}

-- A font object made by CreateFont (SimpleFontAPIDocumentation, forever branch of wow-ui-source).
local FONT_OBJECT = { "CopyFontObject" }

local SCROLL_FRAME = {
  "GetHorizontalScroll", "GetHorizontalScrollRange", "GetScrollChild",
  "GetVerticalScroll", "GetVerticalScrollRange", "SetHorizontalScroll",
  "SetScrollChild", "SetVerticalScroll", "UpdateScrollChildRect",
}

local EDIT_BOX = {
  "AddHistoryLine", "ClearFocus", "Disable", "Enable", "GetCursorPosition",
  "GetMaxBytes", "GetMaxLetters", "GetNumLetters", "GetText", "HasFocus",
  "HighlightText", "Insert", "IsAutoFocus", "IsEnabled", "IsMultiLine",
  "IsNumeric", "SetAutoFocus", "SetCountInvisibleLetters",
  "SetCursorPosition", "SetEnabled", "SetFocus", "SetHistoryLines",
  "SetMaxBytes", "SetMaxLetters", "SetMultiLine", "SetNumeric", "SetText",
  "SetTextInsets",
}

local STATUS_BAR = {
  "GetFillStyle", "GetMinMaxValues", "GetOrientation", "GetReverseFill",
  "GetRotatesTexture", "GetStatusBarColor", "GetStatusBarTexture", "GetValue",
  "SetFillStyle", "SetMinMaxValues", "SetOrientation", "SetReverseFill",
  "SetRotatesTexture", "SetStatusBarColor", "SetStatusBarTexture", "SetValue",
}

-- A slider (warcraft.wiki.gg UIOBJECT_Slider, 19 methods): range, step, orientation, thumb and enabled state.
local SLIDER = {
  "Disable", "Enable", "GetMinMaxValues", "GetObeyStepOnDrag", "GetOrientation",
  "GetStepsPerPage", "GetThumbTexture", "GetValue", "GetValueStep", "IsDraggingThumb",
  "IsEnabled", "SetEnabled", "SetMinMaxValues", "SetObeyStepOnDrag", "SetOrientation",
  "SetStepsPerPage", "SetThumbTexture", "SetValue", "SetValueStep",
}

local CHECK_BUTTON = {
  "GetChecked", "GetCheckedTexture", "GetDisabledCheckedTexture",
  "SetChecked", "SetCheckedTexture", "SetDisabledCheckedTexture",
}

local COOLDOWN = {
  "Clear", "GetCooldownDuration", "GetCooldownTimes", "GetCountdownFontString",
  "IsPaused", "Pause", "Resume", "SetCooldown", "SetCooldownDuration",
  "SetCooldownFromDurationObject", "SetCountdownAbbrevThreshold",
  "SetCountdownFont", "SetCountdownFormatter", "SetDrawBling", "SetDrawEdge",
  "SetDrawSwipe", "SetHideCountdownNumbers", "SetMinimumCountdownDuration",
  "SetReverse", "SetSwipeColor", "SetSwipeTexture",
}

-- The client's aura container (12.1+, Blizzard_AuraContainer) and the aura
-- buttons it makes, as their public mixins define them. SetEditModePreviewEnabled:
-- Blizzard_AuraContainer/Blizzard_ManagedAuraContainer.lua:49, on the shared mixin that
-- ManagedAuraContainerInboundMixin takes (:67), public through CustomAuraContainerInboundMixin
-- (Blizzard_CustomAuraContainer.lua:574, .xml:7); the same on WoW Forever and Retail.
local AURA_CONTAINER = {
  "AddAuraGroup", "AddAuraSlot", "AddItemEnchantment", "GetUnit",
  "SetAuraProcessingPolicy", "SetEditModePreviewEnabled", "SetEnabled",
  "SetFlowLayoutAnchorPoint", "SetFlowLayoutAxis", "SetFlowLayoutGrowthDirection",
  "SetFlowLayoutMaximumLineSize", "SetFlowLayoutPadding", "SetUnit",
  "UpdateAllAuras",
}

local AURA_BUTTON = {
  "AddDispelTypeTexture", "AddPandemicRegion", "ClearDispelTypeTextures",
  "SetApplicationCount", "SetCancelAuraButtons", "SetDurationCooldown",
  "SetDurationText", "SetHideTooltipInCombat", "SetIcon",
  "SetTooltipAnchorPoint",
}

-- MinimapFrameAPIDocumentation.lua (both clients); it has no SetBlipTexture.
local MINIMAP = {
  "GetPingPosition", "GetZoom", "GetZoomLevels", "PingLocation",
  "SetArchBlobInsideTexture", "SetMaskTexture", "SetZoom",
}

-- ScrollingMessageFrameMixin (Blizzard_SharedXML/ScrollingMessageFrame.lua): the line fade's three
-- settings are SetFading, SetTimeVisible and SetFadeDuration, each with a getter.
local SCROLLING_MESSAGE_FRAME = {
  "AddMessage", "Clear", "GetFadeDuration", "GetFading", "GetMaxLines", "GetNumMessages", "GetTimeVisible",
  "ScrollDown", "ScrollToBottom", "ScrollToTop", "ScrollUp", "SetFadeDuration", "SetFading", "SetMaxLines",
  "SetTimeVisible", "TransformMessages",
}

-- BackdropTemplateMixin. Only frames created with "BackdropTemplate" (or a
-- template that inherits it) have these since 9.0.
local BACKDROP = {
  "ApplyBackdrop", "ClearBackdrop", "GetBackdrop", "GetBackdropBorderColor",
  "GetBackdropColor", "SetBackdrop", "SetBackdropBorderColor",
  "SetBackdropColor",
}

local FRAME_SCRIPTS = {
  "OnAttributeChanged", "OnDragStart", "OnDragStop", "OnEnter", "OnEvent",
  "OnHide", "OnKeyDown", "OnKeyUp", "OnLeave", "OnLoad", "OnMouseDown",
  "OnMouseUp", "OnMouseWheel", "OnReceiveDrag", "OnShow", "OnSizeChanged", "OnUpdate",
}

-- Textures and font strings are script regions: the mouse scripts, OnShow and OnHide
-- (SimpleScriptRegionAPIDocumentation.lua on both clients gives them HasScript, HookScript and SetScript; Cliff's
-- 1.2.0 bug log shows a font string answering HasScript("OnEnter") true).
local REGION_SCRIPTS = { "OnEnter", "OnHide", "OnLeave", "OnMouseDown", "OnMouseUp", "OnShow" }

return {
  methods = {
    Frame = set(REGION, FRAME),
    Button = set(REGION, FRAME, BUTTON),
    ScrollFrame = set(REGION, FRAME, SCROLL_FRAME),
    StatusBar = set(REGION, FRAME, STATUS_BAR),
    CheckButton = set(REGION, FRAME, BUTTON, CHECK_BUTTON),
    Slider = set(REGION, FRAME, SLIDER),
    Minimap = set(REGION, FRAME, MINIMAP),
    ScrollingMessageFrame = set(REGION, FRAME, FONT, SCROLLING_MESSAGE_FRAME),
    Cooldown = set(REGION, FRAME, COOLDOWN),
    AuraContainer = set(REGION, FRAME, AURA_CONTAINER),
    AuraButton = set(REGION, FRAME, AURA_BUTTON),
    EditBox = set(REGION, FRAME, FONT, EDIT_BOX),
    Texture = set(REGION, LAYERED, TEXTURE),
    FontString = set(REGION, LAYERED, FONT, FONT_STRING),
    Font = set(FONT, FONT_OBJECT),
  },
  scripts = {
    Texture = set(REGION_SCRIPTS),
    FontString = set(REGION_SCRIPTS),
    Frame = set(FRAME_SCRIPTS),
    Button = set(FRAME_SCRIPTS, { "OnClick", "OnDisable", "OnDoubleClick", "OnEnable", "PostClick", "PreClick" }),
    StatusBar = set(FRAME_SCRIPTS, { "OnMinMaxChanged", "OnValueChanged" }),
    Minimap = set(FRAME_SCRIPTS),
    ScrollingMessageFrame = set(FRAME_SCRIPTS, { "OnHyperlinkClick", "OnHyperlinkEnter", "OnHyperlinkLeave", "OnMessageScrollChanged" }),
    Slider = set(FRAME_SCRIPTS, { "OnDisable", "OnEnable", "OnMinMaxChanged", "OnValueChanged" }),
    CheckButton = set(FRAME_SCRIPTS, { "OnClick", "OnDisable", "OnDoubleClick", "OnEnable", "PostClick", "PreClick" }),
    Cooldown = set(FRAME_SCRIPTS, { "OnCooldownDone" }),
    AuraContainer = set(FRAME_SCRIPTS),
    AuraButton = set(FRAME_SCRIPTS),
    ScrollFrame = set(FRAME_SCRIPTS, { "OnHorizontalScroll", "OnScrollRangeChanged", "OnVerticalScroll" }),
    EditBox = set(FRAME_SCRIPTS, {
      "OnChar", "OnCursorChanged", "OnDisable", "OnEditFocusGained", "OnEditFocusLost", "OnEnable",
      "OnEnterPressed", "OnEscapePressed", "OnTabPressed", "OnTextChanged",
      "OnTextSet",
    }),
  },
  backdrop = set(BACKDROP),
  -- Template -> whether it brings the backdrop mixin.
  templates = {
    BackdropTemplate = { backdrop = true },
    UIPanelButtonTemplate = { kind = "Button" },
    -- WoW Forever's only (Blizzard_GameMenu/Shared/GameMenuFrame.xml); the Retail stubs drop it (wow-retail-core.lua).
    GameMenuFrameButtonTemplate = { kind = "Button" },
    UIPanelCloseButton = { kind = "Button" },
    AuctionHouseFrameDisplayModeTabTemplate = { kind = "Button" },
    UIPanelScrollFrameTemplate = { kind = "ScrollFrame" },
    SecureUnitButtonTemplate = { kind = "Button" },
    SecureActionButtonTemplate = {},
    InsecureActionButtonTemplate = { kind = "Button" },
    SecureHandlerStateTemplate = {},
    SecureHandlerAttributeTemplate = {},
    SecureGroupHeaderTemplate = { kind = "Frame" },
    SecureHandlerBaseTemplate = {},
    SecureHandlerShowHideTemplate = {},
    SecureHandlerClickTemplate = { kind = "Button" },
    CooldownFrameTemplate = { kind = "Cooldown" },
    CustomAuraContainerTemplate = { kind = "AuraContainer" },
  },
}
