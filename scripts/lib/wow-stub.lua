-- Minimal WoW API stub so addon Lua runs under Node (fengari, Lua 5.3, or real Lua 5.1: lua-harness.mjs's ENGINE).
-- TEST-ONLY. Not listed in the TOC and never shipped in game.

-- The harness's own type(): the addon's is replaced once the client is built (wow-world.lua's
-- world.secretTypes), so a secret answers as the value it hides; every harness file reads this one.
__wfgRawType = __wfgRawType or type
local type = __wfgRawType

-- Lua 5.1 fidelity -----------------------------------------------------------------------
-- The game runs Lua 5.1; fengari is 5.3. These shims make the differences
-- the addon could meet behave as in game: 5.1 names, and numbers that print
-- as integers when they are whole (5.3 says "3.0" for 6 / 2; 5.1 says "3").
-- Concatenation (`..`) is patched in the harness (scripts/lib/lua-harness.mjs).
-- On the Lua 5.1 engine each `x = x or ...` keeps the real one, and the number shims stay out.

math.atan2 = math.atan2 or function(y, x)
  return math.atan(y, x)
end
unpack = unpack or table.unpack
math.pow = math.pow or function(x, y) return x ^ y end
math.mod = math.mod or math.fmod
math.log10 = math.log10 or function(x) return math.log(x, 10) end
loadstring = loadstring or load
table.getn = table.getn or function(t) return #t end
table.maxn = table.maxn or function(t)
  local n = 0
  for k in pairs(t) do if type(k) == "number" and k > n then n = k end end
  return n
end
string.gfind = string.gfind or string.gmatch
-- 5.1's getfenv: every function the addon and its libraries load runs in the
-- global table (the bundled LibSharedMedia-3.0 reads getfenv(0)).
getfenv = getfenv or function() return _G end
-- 5.3's bitwise and, compiled only where it parses (5.1 reads `&` as a syntax error).
local nativeAnd = loadstring("return function(a, b) return a & b end")

-- Bitwise and of two whole numbers from 0 to 2^53, in arithmetic (for a Lua without the operator).
local function arithmeticAnd(a, b)
  local out, bitValue = 0, 1
  while a > 0 and b > 0 do
    if a % 2 == 1 and b % 2 == 1 then out = out + bitValue end
    a, b, bitValue = math.floor(a / 2), math.floor(b / 2), bitValue * 2
  end
  return out
end

-- The game's bit library (LibSharedMedia-3.0 reads bit.band).
bit = bit or { band = nativeAnd and nativeAnd() or arithmeticAnd }

-- A whole float as the integer 5.1 would print; anything else as is (5.1 has one number type: always as is).
local function wholeNumber(v)
  if math.type and math.type(v) == "float" and v == math.floor(v) and v > -2^53 and v < 2^53 then
    return math.tointeger(v)
  end
  return v
end
__wfgWholeNumber = wholeNumber

local rawtostring = tostring
-- tostring as 5.1 prints numbers: whole floats without ".0" (5.1's own tostring already does).
if math.type then
  -- 5.1's tostring on 5.3.
  function tostring(v)
    return rawtostring(wholeNumber(v))
  end
end

-- Truncates toward zero, as 5.1's %d did with a fractional number.
local function truncated(v)
  if type(v) ~= "number" or math.type(v) == "integer" then return v end
  local t = v < 0 and math.ceil(v) or math.floor(v)
  return math.tointeger(t) or v
end

-- The conversion each % spec in a format string wants, in order.
local function formatSpecs(fmt)
  local specs = {}
  for spec in fmt:gmatch("%%[%-%+ #0]*%d*%.?%d*([%a%%])") do
    if spec ~= "%" then specs[#specs + 1] = spec end
  end
  return specs
end

local rawformat = string.format
-- string.format as 5.1 does it: %d truncates a fraction, %s prints whole floats as integers (5.1's own does).
local fivePointOneFormat = function(fmt, ...)
  local args, specs = { ... }, formatSpecs(fmt)
  for i, spec in ipairs(specs) do
    if spec:find("[dicxXo]") then args[i] = truncated(args[i])
    elseif spec == "s" then args[i] = wholeNumber(args[i]) end
  end
  return rawformat(fmt, unpack(args, 1, math.max(#specs, select("#", ...))))
end
if math.type then string.format = fivePointOneFormat end

local stub = { frames = {}, chat = {}, chatRaw = {}, now = 1000, inCombat = false }
__wfgStub = stub

-- How many aura buttons the client's frame provider makes at a time (Blizzard_AuraContainerShared.lua:105
-- FrameCreationBatchSize).
stub.auraFrameBatch = 10

-- 5.3's table.pack and table.unpack for the harness's own files, which run on both engines (5.1 has only unpack).
stub.pack = table.pack or function(...) return { n = select("#", ...), ... } end
stub.unpack = table.unpack or unpack

-- Test clock: only stub.update moves it.
function GetTime()
  return stub.now
end

-- Tests set stub.inCombat to simulate combat lockdown.
function InCombatLockdown()
  return stub.inCombat == true
end

-- Stands in for real methods the tests don't model.
local function noop() end

local methods = {}
stub.methods = methods

-- Widget methods resolve only if the real client has them for that widget
-- type (scripts/lib/wow-widget-api.lua). Real methods the tests don't model
-- are no-ops. Anything else is nil, so calling it fails as it would in game.
-- Lowercase keys are addon fields and stay nil until the addon sets them.
local API = __wfgWidgetApi

-- Whether the real client has this method on a widget of this kind (with or without the backdrop mixin).
local function hasMethod(kind, backdrop, key)
  local allowed = API.methods[kind]
  if allowed and allowed[key] then
    return true
  end
  return backdrop and API.backdrop[key] == true
end

-- What a key resolves to on a widget class: the stub method, a no-op, or false for nil.
local function resolve(kind, backdrop, key)
  if type(key) ~= "string" or key:sub(1, 2) == "__" or not hasMethod(kind, backdrop, key) then
    return false
  end
  return methods[key] or noop
end

-- One table of resolved methods per widget class (a kind, with or without the
-- backdrop mixin). A widget indexes its class table directly, so a method
-- call is not a Lua function call; a name the table does not hold yet is
-- resolved by the table's own __index and kept.
local classTables, classMisses, classMetas = {}, {}, {}
-- The __index of a class table: resolves a name once, keeps a method, remembers a miss.
local function lookup(kind, backdrop, misses)
  -- The resolved method, or nil.
  return function(self, key)
    if misses[key] then return nil end
    local found = resolve(kind, backdrop, key)
    if found then rawset(self, key, found) else misses[key] = true end
    return found or nil
  end
end
-- The method table of a class, made on first use.
local function classTable(kind, backdrop)
  local id = backdrop and kind .. "+backdrop" or kind
  if classTables[id] then return classTables[id] end
  local misses = {}
  classTables[id], classMisses[id] = setmetatable({}, { __index = lookup(kind, backdrop, misses) }), misses
  return classTables[id]
end

-- Empties the class tables: a method added later (the layout and world files
-- add theirs), or a test editing the widget API list (an older client).
local function forgetResolved()
  for id, t in pairs(classTables) do
    for key in pairs(t) do rawset(t, key, nil) end
    for key in pairs(classMisses[id]) do classMisses[id][key] = nil end
  end
end
-- The stub methods live in a store behind the methods table, so every write, a new method or one
-- replacing it (the taint file's rewrap, a test double), reaches __newindex and the class tables start over.
local methodStore = {}
-- Stores a method, new or replacing, and the class tables start over.
local function setMethod(_, key, fn) methodStore[key] = fn forgetResolved() end
setmetatable(methods, { __index = methodStore, __newindex = setMethod })

-- A set from the widget API list behind a proxy, so an edit to it reaches
-- the class tables; reads see the set as it is.
local function watched(store)
  -- The write goes to the set, and the class tables start over.
  local function edit(_, key, v) store[key] = v forgetResolved() end
  return setmetatable({}, { __index = store, __newindex = edit })
end
for kind, store in pairs(API.methods) do API.methods[kind] = watched(store) end
API.backdrop = watched(API.backdrop)

-- Writes to a game widget's fields go through this (set by wow-taint.lua).
stub.gameNewindex = nil
-- A game widget's public fields, kept off the widget so that every write, a new field or an overwrite,
-- reaches the field guard. The stub's own "__" fields stay on the widget.
stub.gameFields = setmetatable({}, { __mode = "k" })

-- Whether a key is one of the stub's own fields ("__kind"), kept raw on every widget.
function stub.isStubKey(key)
  return type(key) == "string" and key:sub(1, 2) == "__"
end

-- A field as the widget holds it, without its class's methods: raw, or a game widget's kept field.
function stub.ownField(w, key)
  local fields = stub.gameFields[w]
  if fields and not stub.isStubKey(key) then return fields[key] end
  return rawget(w, key)
end

-- The __index of a game widget's class: the widget's kept fields first, then the class's methods.
local function gameIndex(class)
  -- The kept field, else the class's answer.
  return function(w, key)
    local fields = stub.gameFields[w]
    local value = fields and fields[key]
    if value ~= nil then return value end
    return class[key]
  end
end
-- The metatable for a widget as it is now: its class's methods, and the game's
-- field guard when the game owns it. Called again when the backdrop mixin or the owner changes.
function stub.metaFor(w)
  local backdrop = rawget(w, "__backdrop_mixin") == true
  local guard = rawget(w, "__byGame") and stub.gameNewindex or nil
  local id = (backdrop and "b" or "-") .. (guard and "g" or "-") .. rawget(w, "__kind")
  local meta = classMetas[id]
  if not meta then
    local class = classTable(rawget(w, "__kind"), backdrop)
    meta = { __index = guard and gameIndex(class) or class, __newindex = guard }
    classMetas[id] = meta
  end
  return meta
end

-- Each widget's regions and child frames, kept in creation order, so
-- GetRegions and GetChildren need not scan every widget there is.
local childrenOf = setmetatable({}, { __mode = "k" })
-- Creation order, for sorting.
local function byId(a, b) return a.__id < b.__id end
-- Adds w to its parent's list, keeping creation order.
local function attach(parent, w)
  if not parent then return end
  local list = childrenOf[parent]
  if not list then
    list = {}
    childrenOf[parent] = list
  end
  list[#list + 1] = w
  if #list > 1 and list[#list - 1].__id > w.__id then table.sort(list, byId) end
end
-- Takes w out of its parent's list.
local function detach(parent, w)
  local list = parent and childrenOf[parent]
  if not list then return end
  for i, c in ipairs(list) do
    if c == w then table.remove(list, i) return end
  end
end

-- The last creation-order list made for each set, so an unchanged set is not sorted again.
local orderedSets = setmetatable({}, { __mode = "k" })
-- Whether the cached list holds exactly the widgets now in the set (n of them).
local function sameMembers(set, list, n)
  if not list or #list ~= n then return false end
  for i = 1, n do
    if not set[list[i]] then return false end
  end
  return true
end
-- The widgets in a set, in creation order. A caller may change the set while it
-- walks the list: the list is replaced, never edited.
local function inOrder(set)
  local n = 0
  for _ in pairs(set) do n = n + 1 end
  local list = orderedSets[set]
  if sameMembers(set, list, n) then return list end
  list = {}
  for w in pairs(set) do list[#list + 1] = w end
  table.sort(list, byId)
  orderedSets[set] = list
  return list
end

-- The internal state of a fresh widget.
local function widgetState(kind, name, parent, template, layer)
  return {
    __kind = kind, __name = name, __parent = parent, __template = template, __layer = layer,
    __shown = true, __scripts = {}, __events = {}, __attributes = {}, __points = {},
  }
end

-- Makes a widget, records it in stub.frames and names it globally if named.
local function newWidget(kind, name, parent, template, layer)
  local w = widgetState(kind, name, parent, template, layer)
  setmetatable(w, stub.metaFor(w))
  stub.frames[#stub.frames + 1] = w
  w.__id = #stub.frames
  attach(parent, w)
  if name then
    _G[name] = w
  end
  return w
end
stub.newWidget = newWidget

-- Layout recording. Only the UI preview (scripts/preview-ui.mjs) reads it;
-- in game these are the real widget methods.

-- A widget given as itself, a global name, or nil (the fallback).
local function widgetRef(value, fallback)
  if type(value) == "string" then
    return _G[value]
  end
  if value == nil then
    return fallback
  end
  return value
end

-- SetPoint's argument forms, as (relativeTo, relativePoint, x, y).
local function pointArgs(self, point, a, b, c, d)
  if type(a) == "number" then
    return self.__parent, point, a, b
  elseif type(b) == "number" then
    return widgetRef(a, self.__parent), point, b, c
  end
  return widgetRef(a, self.__parent), b or point, c, d
end

-- Whether region's anchors lead, through any chain of anchors, to target (seen guards against revisits).
local function anchoredTo(region, target, seen)
  if region == target then return true end
  if type(region) ~= "table" or type(region.__points) ~= "table" or seen[region] then return false end
  seen[region] = true
  for _, p in pairs(region.__points) do
    if anchoredTo(p.rel, target, seen) then return true end
  end
  return false
end

-- Fails the way the client does when an anchor would close a loop (rel already depends on self).
local function refuseLoop(self, rel)
  if rel ~= nil and anchoredTo(rel, self, {}) then
    error("Action[SetPoint] failed because[Cannot anchor to a region dependent on it]", 3)
  end
end

-- Records one anchor point.
function methods:SetPoint(point, ...)
  local rel, relPoint, x, y = pointArgs(self, point, ...)
  refuseLoop(self, rel)
  self.__points[point] = { point = point, rel = rel, relPoint = relPoint, x = x or 0, y = y or 0 }
end

-- Records a texture's blend mode ("ADD" for sparks).
function methods:SetBlendMode(mode) self.__blend = mode end

-- Records whether a texture snaps to the pixel grid.
function methods:SetSnapToPixelGrid(snap) self.__snapToPixelGrid = snap end

-- Records a texture's nine-slice margins (texture pixels: left, top, right, bottom).
function methods:SetTextureSliceMargins(l, t, r, b) self.__sliceMargins = { l, t, r, b } end

-- Records a texture's texel snapping bias.
function methods:SetTexelSnappingBias(bias) self.__texelBias = bias end

-- Forgets every anchor point.
function methods:ClearAllPoints() self.__points = {} end

-- Anchors TOPLEFT and BOTTOMRIGHT to the relative widget's corners.
function methods:SetAllPoints(rel)
  rel = widgetRef(rel, self.__parent)
  refuseLoop(self, rel)
  self.__points.TOPLEFT = { point = "TOPLEFT", rel = rel, relPoint = "TOPLEFT", x = 0, y = 0 }
  self.__points.BOTTOMRIGHT = { point = "BOTTOMRIGHT", rel = rel, relPoint = "BOTTOMRIGHT", x = 0, y = 0 }
end

-- Size, look and movement: each records what it was given.
function methods:SetSize(w, h) self.__width, self.__height = w, h end
function methods:SetWidth(w) self.__width = w end
function methods:SetHeight(h) self.__height = h end
function methods:GetWidth() return self.__width or 0 end
function methods:GetHeight() return self.__height or 0 end
function methods:SetTextColor(r, g, b, a) self.__textColor = { r, g, b, a or 1 } end
-- The text colour last set (white until one is).
function methods:GetTextColor() local c = self.__textColor or { 1, 1, 1, 1 } return c[1], c[2], c[3], c[4] end
function methods:SetJustifyH(j) self.__justifyH = j end
-- The justification last set; the client centres a text until told otherwise.
function methods:GetJustifyH() return self.__justifyH or "CENTER" end
-- A font object brings its own colour in the game, so the text colour set before is gone (nil reads as white).
function methods:SetFontObject(font) self.__template = type(font) == "string" and font or self.__template self.__fontObject, self.__textColor = font, nil end
function methods:SetBackdrop(b) self.__backdrop = b end
function methods:SetBackdropColor(r, g, b, a) self.__backdropColor = { r, g, b, a or 1 } end
function methods:SetBackdropBorderColor(r, g, b, a) self.__borderColor = { r, g, b, a or 1 } end
-- A texture's file, and the wrap modes given with it (a mask clamped to white, say).
function methods:SetTexture(t, wrapH, wrapV) self.__texture = t self.__wrap = wrapH and { wrapH, wrapV } or nil end
function methods:GetTexture() return self.__texture end
-- A region's draw layer and sublevel, as it was created (or moved) with.
function methods:SetDrawLayer(layer, sublevel) self.__layer = layer self.__sublevel = sublevel end
function methods:GetDrawLayer() return self.__layer, self.__sublevel or 0 end
function methods:SetAtlas(a, useSize) self.__atlas = a self.__atlasSize = useSize end
function methods:GetAtlas() return self.__atlas end
function methods:SetColorTexture(r, g, b, a) self.__color = { r, g, b, a or 1 } end
-- A texture's colour; one colour for every corner replaces a gradient, as in the client.
function methods:SetVertexColor(r, g, b, a) self.__vertexColor = { r, g, b, a or 1 } self.__gradient = nil end
-- The vertex colour last set (white until one is), as the client gives it back.
function methods:GetVertexColor() local c = self.__vertexColor or { 1, 1, 1, 1 } return c[1], c[2], c[3], c[4] end
-- Records a texture's gradient: { orientation, min colour, max colour } (each { r, g, b, a }).
function methods:SetGradient(o, lo, hi) self.__gradient = { o, { lo:GetRGBA() }, { hi:GetRGBA() } } end
function methods:SetAlpha(a) self.__alpha = a end
-- A frame's ID (0 until set, as in the client; secure action buttons read it to page).
function methods:SetID(id) self.__frameID = id end
function methods:GetID() return self.__frameID or 0 end
-- Records which clicks cancel an engine aura button's aura.
function methods:SetCancelAuraButtons(buttons) self.__cancelButtons = buttons end
-- Records the (possibly hidden) boolean a region's alpha follows.
function methods:SetAlphaFromBoolean(v) self.__alphaFromBoolean = v end
function methods:GetAlpha() return self.__alpha or 1 end
-- Whether a widget draws at its own alpha, not its parent's (the client keeps it until set again).
function methods:SetIgnoreParentAlpha(on) self.__ignoreParentAlpha = on == true end
function methods:IsIgnoringParentAlpha() return self.__ignoreParentAlpha == true end
function methods:SetTexCoord(...) self.__texCoord = { ... } end
function methods:SetScale(s) self.__scale = s end
function methods:GetScale() return self.__scale or 1 end
-- The coordinates SetTexCoord gave, as the client answers them: the four corners ulX, ulY, llX, llY, urX, urY, lrX,
-- lrY (SimpleTextureBaseAPIDocumentation.lua, both clients), from a left, right, top, bottom set too. Never nothing:
-- Blizzard passes an untouched texture's coordinates straight to SetTexCoord (forever FrameCloneManager.lua:119,
-- AnchorUtil.lua:374-380, TextureUtil.lua:67); the whole texture before a set is the stub's guess for the numbers.
function methods:GetTexCoord()
  local c = self.__texCoord or { 0, 1, 0, 1 }
  if c[5] == nil then return c[1], c[3], c[1], c[4], c[2], c[3], c[2], c[4] end
  return stub.unpack(c, 1, 8)
end

-- Its scale times every parent's, as the client computes it.
function methods:GetEffectiveScale()
  local parent = self.__parent
  return (self.__scale or 1) * (parent and parent:GetEffectiveScale() or 1)
end
-- Mouse: whether the frame takes the mouse, and whether it is under it
-- (only what a test sets in __mouseOver).
function methods:EnableMouse(on) self.__mouse = on == true end
-- Mouse motion (OnEnter/OnLeave) and clicks, each on its own.
function methods:SetMouseMotionEnabled(on) self.__mouseMotion = on == true end
-- Whether clicks land on the frame (false lets them through to what's under it).
function methods:SetMouseClickEnabled(on) self.__mouseClick = on == true end
function methods:IsMouseOver() return self.__mouseOver == true end
-- Whether the frame has the mouse's motion focus (the one OnEnter went to): the topmost of world.mouseFoci. A
-- boolean, never nil (Blizzard_APIDocumentationGenerated/SimpleScriptRegionAPIDocumentation.lua IsMouseMotionFocus,
-- both clients).
function methods:IsMouseMotionFocus() return GetMouseFoci()[1] == self end
-- Whether it takes the mouse (EnableMouse; a Button does from the start, as in game).
function methods:IsMouseEnabled() return self.__mouse == true or (self.__mouse == nil and self.__kind == "Button") end
-- Whether clicks land on it: as set, else whether it takes the mouse (a Button does from the start, as in game).
function methods:IsMouseClickEnabled()
  if self.__mouseClick ~= nil then return self.__mouseClick end
  return self.__mouse == true or (self.__mouse == nil and self.__kind == "Button")
end
-- Whether the mouse moving over it lands on it (OnEnter, OnLeave, tooltips): as set, else whether it takes the mouse.
function methods:IsMouseMotionEnabled()
  if self.__mouseMotion ~= nil then return self.__mouseMotion end
  return self.__mouse == true or (self.__mouse == nil and self.__kind == "Button")
end
-- The mouse wheel: whether the frame takes it (a frame with an OnMouseWheel script does too, as in game).
function methods:EnableMouseWheel(on) self.__mouseWheel = on ~= false end
-- Whether the frame takes the keyboard (EnableKeyboard), and whether a key it takes goes on to the game too.
function methods:EnableKeyboard(on) self.__keyboard = on == true end
function methods:IsKeyboardEnabled() return self.__keyboard == true end
function methods:SetPropagateKeyboardInput(on) self.__propagate = on == true end
function methods:IsMouseWheelEnabled() return self.__mouseWheel == true or self.__scripts.OnMouseWheel ~= nil end
-- Moving (recorded for the mover tests).
function methods:StartMoving() self.__moving = true end
function methods:StopMovingOrSizing() self.__moving = false end

-- How many anchor points a widget has.
function methods:GetNumPoints() local n = 0 for _ in pairs(self.__points) do n = n + 1 end return n end

-- The i-th anchor point, in a stable (alphabetical) order.
function methods:GetPoint(i)
  local list = {}
  for _, p in pairs(self.__points) do
    list[#list + 1] = p
  end
  table.sort(list, function(a, b) return a.point < b.point end)
  local p = list[i or 1]
  if p then
    return p.point, p.rel, p.relPoint, p.x, p.y
  end
end

-- The anchor point by its name ("TOPLEFT"), as GetPoint returns it.
function methods:GetPointByName(point)
  local p = self.__points[point]
  if p then
    return p.point, p.rel, p.relPoint, p.x, p.y
  end
end

-- Check buttons: checked state and the checked highlight texture.
function methods:SetChecked(on) self.__checked = on == true end
function methods:GetChecked() return self.__checked == true end

-- The checked highlight: one texture, created on first use.
function methods:SetCheckedTexture(t)
  self.__checkedTexture = self.__checkedTexture or newWidget("Texture", nil, self, nil, "OVERLAY")
  self.__checkedTexture:SetTexture(t)
end

-- The checked highlight texture, if set.
function methods:GetCheckedTexture() return self.__checkedTexture end

-- A button's state textures and their layers. Set*Texture makes the texture on first use and gives it the asset, and
-- Get*Texture answers it, as Blizzard's own code relies on (Blizzard_UIPanelTemplates/Shared/UIPanelTemplatesShared.lua
-- :147-151 sets the normal and highlight textures, then reads each back to set its coordinates). Before a set each
-- answers nil: what the client answers for an unset one is not settled by its source.
local STATE_TEXTURES = { Normal = "ARTWORK", Pushed = "ARTWORK", Disabled = "ARTWORK", Highlight = "HIGHLIGHT", DisabledChecked = "OVERLAY" }

-- The setter for one state's texture: a texture given is kept as it is, an asset goes on the state's own texture.
local function stateTextureSetter(key, layer)
  return function(self, asset)
    if type(asset) == "table" then self[key] = asset return end
    self[key] = self[key] or newWidget("Texture", nil, self, nil, layer)
    self[key]:SetTexture(asset)
  end
end

for state, layer in pairs(STATE_TEXTURES) do
  local key = "__" .. state:sub(1, 1):lower() .. state:sub(2) .. "Texture"
  methods["Set" .. state .. "Texture"] = stateTextureSetter(key, layer)
  methods["Get" .. state .. "Texture"] = function(self) return self[key] end
end

-- Cooldowns: the last start and duration given, or the duration object.
function methods:SetCooldown(start, duration) self.__cooldown = { start, duration } end
function methods:SetCooldownFromDurationObject(d) self.__durationObject = d end
-- Clearing a cooldown forgets what it was given.
function methods:Clear() self.__cooldown, self.__durationObject = nil, nil end
function methods:SetHideCountdownNumbers(hide) self.__hideNumbers = hide end
function methods:SetSwipeColor(r, g, b, a) self.__swipeColor = { r, g, b, a } end
function methods:SetReverse(on) self.__reverse = on end

-- The countdown numbers' font string: made on first use, as the client's cooldown has one.
function methods:GetCountdownFontString()
  self.__countdown = self.__countdown or newWidget("FontString", nil, self, nil, "OVERLAY")
  return self.__countdown
end

-- Frame levels: the level set.
function methods:SetFrameLevel(level) self.__level = level end

-- The level set, or one above the parent's, as the client stacks new frames.
function methods:GetFrameLevel()
  local parent = self.__parent
  return self.__level or ((parent and parent.GetFrameLevel and parent:GetFrameLevel() or 0) + 1)
end

-- Textures: desaturation, recorded, and read back.
function methods:SetDesaturated(on) self.__desaturated = on == true end
function methods:IsDesaturated() return self.__desaturated == true end

-- Frames: where clicks are taken, inset from each edge (left, right, top, bottom), recorded.
function methods:SetHitRectInsets(l, r, t, b) self.__hitInsets = { l, r, t, b } end

-- Edit boxes: the text's inset from each edge (left, right, top, bottom), recorded.
function methods:SetTextInsets(l, r, t, b) self.__textInsets = { l, r, t, b } end

-- Buttons: the click types registered, as given.
function methods:RegisterForClicks(...) self.__clicks = { ... } end

-- Buttons: whether they're enabled, recorded.
function methods:IsEnabled() return self.__disabled ~= true end

-- Buttons: whether the mouse scripts (OnEnter, OnLeave) still run while the button is disabled, recorded
-- (forever Blizzard_APIDocumentationGenerated/SimpleButtonAPIDocumentation.lua; Blizzard_SharedXML/UIDropDownMenu.lua
-- "a disabled button doesn't receive any events"; Blizzard_SharedXML/SharedTooltipTemplates.xml motionScriptsWhileDisabled).
function methods:SetMotionScriptsWhileDisabled(on) self.__motionWhileDisabled = on == true end

-- Buttons: the flag SetMotionScriptsWhileDisabled set (false until set).
function methods:GetMotionScriptsWhileDisabled() return self.__motionWhileDisabled == true end

-- Whether the mouse moving onto or off a frame reaches its scripts: not for a disabled button, unless it asked for
-- motion scripts while disabled.
local function takesMotion(frame)
  return not (frame.__disabled and not frame.__motionWhileDisabled)
end

-- Gives a button's label the face and colour of its state's font object (disabled, else
-- normal), as the client does when the font object or the state changes; no font object, no change.
local function stateFont(button)
  local font = button.__disabled and button.__disabledFont or button.__normalFont
  local fs = button.__fontString
  if font and fs then fs.__font, fs.__textColor = font.__font, font.__textColor end
end

-- Enables a button, running OnEnable if it was disabled, as the client does.
function methods:Enable()
  local was = self.__disabled
  self.__disabled = false
  stateFont(self)
  if was and self.__scripts.OnEnable then self.__scripts.OnEnable(self) end
end

-- Disables a button, running OnDisable if it was enabled, as the client does.
function methods:Disable()
  local was = self.__disabled
  self.__disabled = true
  stateFont(self)
  if not was and self.__scripts.OnDisable then self.__scripts.OnDisable(self) end
end

-- A button's font object per state (nil until one is set): the normal and disabled ones go on its label at once.
function methods:SetNormalFontObject(font) self.__normalFont = font stateFont(self) end
-- The disabled state's font object, put on the label while the button is disabled.
function methods:SetDisabledFontObject(font) self.__disabledFont = font stateFont(self) end
-- The mouse-over font object: only recorded (the stub has no mouse-over state).
function methods:SetHighlightFontObject(font) self.__highlightFont = font end
-- The font object SetNormalFontObject gave.
function methods:GetNormalFontObject() return self.__normalFont end
-- The font object SetDisabledFontObject gave.
function methods:GetDisabledFontObject() return self.__disabledFont end
-- The font object SetHighlightFontObject gave.
function methods:GetHighlightFontObject() return self.__highlightFont end
-- A font object takes another's face, colour and shadow.
function methods:CopyFontObject(src) self.__font, self.__textColor, self.__shadowColor = src.__font, src.__textColor, src.__shadowColor end

-- Whether the widget's kind has a script: the list SetScript and HookScript check (wow-widget-api.lua), as the
-- client's HasScript answers for its widget types.
function methods:HasScript(name)
  local scripts = API.scripts[self.__kind]
  return scripts ~= nil and scripts[name] == true
end

-- Not forbidden: wow-taint.lua's closing gives the widgets the client keeps from addons their own true.
function methods:IsForbidden() return false end

-- Errors as the client does on a script the widget's kind lacks, for SetScript and HookScript alike.
local function requireScript(w, name)
  local scripts = API.scripts[w.__kind]
  if not scripts or not scripts[name] then
    error(w.__kind .. " doesn't have a \"" .. tostring(name) .. "\" script", 3)
  end
end

-- The mouse scripts whose handler, set or hooked, takes the mouse for the frame: the client implies EnableMouse(true),
-- motion and clicks both, so a plain frame given one starts catching the clicks meant for what is under it
-- (warcraft.wiki.gg API ScriptRegion EnableMouse; seen in game on a unit frame's text layer, 0.9.8 /fstack).
local MOUSE_SCRIPTS = { OnEnter = true, OnLeave = true, OnMouseDown = true, OnMouseUp = true }

-- Takes the mouse as the client does when a mouse script is set or hooked (a nil handler leaves it as it is).
local function impliedMouse(w, name, fn)
  if fn == nil or not MOUSE_SCRIPTS[name] then return end
  w.__mouse, w.__mouseClick, w.__mouseMotion = true, nil, nil
end

-- Runs fn after a script's current handler, as HookScript does. Like the client, a frame it keeps from
-- addons (one whose IsForbidden says so), or a script whose handler it keeps (one in __forbiddenScripts),
-- refuses the hook with an error.
function methods:HookScript(name, fn)
  if self:IsForbidden() or (self.__forbiddenScripts or {})[name] then error(self:GetObjectType() .. ":HookScript(): Cannot assign script handler for '" .. name:lower() .. "' (cannot replace a forbidden script handler)", 2) end
  requireScript(self, name)
  local old = self.__scripts[name]
  stub.hooks = (stub.hooks or 0) + 1
  self.__scripts[name] = function(...)
    if old then old(...) end
    return fn(...)
  end
  if name == "OnUpdate" then stub.updaters[self] = true end
  impliedMouse(self, name, fn)
end

-- Fonts on font strings, edit boxes and chat frames: recorded and read back.
-- Like the client, a file it can't load (a path in stub.missingFonts) is refused with false and leaves the font as it was.
function methods:SetFont(path, size, flags)
  if stub.missingFonts[path] then return false end
  self.__font = { path, size, flags }
  return true
end
-- The font read back.
function methods:GetFont() local f = self.__font or {} return f[1], f[2], f[3] end
-- Shadow offset and colour, recorded.
function methods:SetShadowOffset(x, y) self.__shadowOffset = { x, y } end
function methods:SetShadowColor(r, g, b, a) self.__shadowColor = { r, g, b, a } end
-- Shadow offset and colour read back: as set, else none (offset 0, 0, a clear black), as a new font string has.
function methods:GetShadowOffset() local o = self.__shadowOffset or { 0, 0 } return o[1], o[2] end
function methods:GetShadowColor() local c = self.__shadowColor or { 0, 0, 0, 0 } return c[1], c[2], c[3], c[4] end

-- The minimap mask texture (square or round).
function methods:SetMaskTexture(t) self.__maskTexture = t end

-- Chat windows: the lines added, for the preview.
function methods:AddMessage(text) self.__messages = self.__messages or {}; self.__messages[#self.__messages + 1] = text end

-- Minimap zoom: the level, and how many levels there are (6 unless a test sets __zoomLevels).
function methods:SetZoom(z) self.__zoom = z end
function methods:GetZoom() return self.__zoom or 0 end
function methods:GetZoomLevels() return self.__zoomLevels or 6 end

-- A frame's regions: its textures and font strings, in creation order.
function methods:GetRegions()
  local out = {}
  for _, w in ipairs(childrenOf[self] or out) do
    if w.__kind == "Texture" or w.__kind == "FontString" then out[#out + 1] = w end
  end
  return unpack(out)
end

-- Screen edges: only what a test sets (__left, __bottom); nil like an unlaid-out frame.
function methods:GetLeft() return self.__left end
function methods:GetBottom() return self.__bottom end

-- The status bar's fill texture: made on first SetStatusBarTexture, returned after.
function methods:SetStatusBarTexture(t)
  self.__barTexture = self.__barTexture or newWidget("Texture", nil, self, nil, "ARTWORK")
  self.__barTexture:SetTexture(t)
end

-- The fill texture, if set.
function methods:GetStatusBarTexture() return self.__barTexture end

-- Status bars: range, value and color, recorded as given (secrets included).
function methods:SetMinMaxValues(lo, hi) self.__min, self.__max = lo, hi end
function methods:GetMinMaxValues() return self.__min or 0, self.__max or 0 end
function methods:SetValue(v, ease) self.__value, self.__ease = v, ease end
function methods:GetValue() return self.__value or 0 end
function methods:SetStatusBarColor(r, g, b, a) self.__barColor = { r, g, b, a or 1 } end
function methods:GetStatusBarColor() local c = self.__barColor or { 1, 1, 1, 1 } return c[1], c[2], c[3], c[4] end

-- Sliders: the orientation (HORIZONTAL unless set).
function methods:SetOrientation(o) self.__orientation = o end
function methods:GetOrientation() return self.__orientation or "HORIZONTAL" end

-- Sliders: the thumb texture, made on first set.
function methods:SetThumbTexture(t)
  self.__thumbTexture = self.__thumbTexture or newWidget("Texture", nil, self, nil, "ARTWORK")
  self.__thumbTexture:SetTexture(t)
end
-- The thumb texture, if set.
function methods:GetThumbTexture() return self.__thumbTexture end

-- Registers a unit event: delivered only when its first argument is one of the units.
function methods:RegisterUnitEvent(event, ...)
  self:RegisterEvent(event)
  self.__unitEvents = self.__unitEvents or {}
  self.__unitEvents[event] = { ... }
end

-- Reparents a region (the preview and tests read __parent). Like the game, a frame without a
-- fixed strata takes the strata its new parent has, its own or the one it inherits (forever
-- Blizzard_UnitFrame/Shared/PlayerFrame.lua:45-46: "Inherit parent strata" before SetParent(PlayerFrame)).
-- Approximation (H44-30-102): a reparent that takes a shown frame in or out of view runs no OnHide or OnShow here, and
-- since aa9dd03 a later Hide() under the hidden parent runs none either, so OnHide work after such a reparent goes
-- unexercised. Whether the client runs them at SetParent is not in Blizzard's source; smoke step 33.664a asks the game.
-- Change this only once that step has an answer, with a stub-harness case citing it.
function methods:SetParent(parent)
  detach(self.__parent, self)
  self.__parent = parent
  attach(parent, self)
  if parent and not self.__fixedStrata then self.__strata = parent.GetFrameStrata and parent:GetFrameStrata() or "MEDIUM" end
end

-- Strata and scroll child.
function methods:SetFrameStrata(s) self.__strata = s end
-- The strata set (or taken from the parent), MEDIUM when none was, as the client answers.
function methods:GetFrameStrata()
  local parent = self.__parent
  return self.__strata or (parent and parent.GetFrameStrata and parent:GetFrameStrata()) or "MEDIUM"
end

-- Whether w is frame or sits under it.
local function within(w, frame)
  while w do
    if w == frame then return true end
    w = w.__parent
  end
  return false
end

-- Raises a frame above every other frame of its strata (SimpleFrameAPIDocumentation.lua: Raise): its level becomes
-- one above the highest of theirs, never lower than it was, and its children, one above the parent's, move with it.
function methods:Raise()
  local strata, top = self:GetFrameStrata(), 0
  for _, w in ipairs(stub.frames) do
    if w.GetFrameLevel and not within(w, self) and w:GetFrameStrata() == strata then top = math.max(top, w:GetFrameLevel()) end
  end
  self.__level = math.max(self:GetFrameLevel(), top + 1)
end
-- Records whether a frame raises itself when it is clicked (SimpleFrameAPIDocumentation.lua: SetToplevel).
function methods:SetToplevel(on) self.__toplevel = on and true or nil end
-- Whether a frame raises itself when it is clicked.
function methods:IsToplevel() return self.__toplevel == true end
-- Keeps a frame's strata when it is reparented.
function methods:SetFixedFrameStrata(on) self.__fixedStrata = on and true or nil end
-- Records whether a frame's level is fixed (the tests read __fixedLevel; levels are not inherited here anyway).
function methods:SetFixedFrameLevel(on) self.__fixedLevel = on and true or nil end
-- Records whether a frame is drawn into its own buffer.
function methods:SetIsFrameBuffer(on) self.__frameBuffer = on end
-- The scroll frame each scroll child belongs to (the layout asks for it often).
stub.scrollOwners = setmetatable({}, { __mode = "k" })
-- Sets a scroll frame's child and records the owner.
function methods:SetScrollChild(child)
  local old = self.__scrollChild
  if old and stub.scrollOwners[old] == self then stub.scrollOwners[old] = nil end
  self.__scrollChild = child
  if child and not stub.scrollOwners[child] then stub.scrollOwners[child] = self end
end
-- Records whether a frame clips its children.
function methods:SetClipsChildren(on) self.__clips = on == true end
-- Whether a frame clips its children.
function methods:DoesClipChildren() return self.__clips == true end

-- Runs a script on each shown frame under a widget: the client fires OnShow and
-- OnHide down the tree when a frame's visibility changes (a dialog's buttons too).
local function cascade(w, script)
  for _, child in ipairs(childrenOf[w] or {}) do
    if child.__shown and child.__scripts then
      local fn = child.__scripts[script]
      if fn then fn(child) end
      cascade(child, script)
    end
  end
end

-- Whether a widget's parents are all shown (it shows when it is).
local function parentsShown(w)
  return w.__parent == nil or w.__parent:IsVisible()
end

-- Showing a hidden widget runs its OnShow and its shown children's when it comes into view; under a
-- hidden parent nothing runs until the parent shows (cascade). Blizzard relies on that:
-- Blizzard_EncounterTimeline/EncounterTimelineView.lua:192-203 ("the parent container may not be
-- visible - instead, allow the OnShow script to fire and handle that for us") and
-- Blizzard_GlueXML/Mainline/CharacterSelect.lua:2701.
local function showWidget(w)
  local was = w.__shown
  w.__shown = true
  local onShow = w.__scripts.OnShow
  if was or not parentsShown(w) then return end
  if onShow then onShow(w) end
  cascade(w, "OnShow")
end

-- Hiding a shown widget runs its OnHide and its shown children's when it was in view (the mirror of showWidget).
local function hideWidget(w)
  local was = w.__shown
  w.__shown = false
  local onHide = w.__scripts.OnHide
  if not was or not parentsShown(w) then return end
  if onHide then onHide(w) end
  cascade(w, "OnHide")
end

-- Shows a widget (showWidget).
function methods:Show() showWidget(self) end
-- Hides a widget (hideWidget).
function methods:Hide() hideWidget(self) end

-- The shown state.
function methods:IsShown() return self.__shown end

-- A scroll frame's offset.
function methods:SetVerticalScroll(y) self.__scroll = y end
function methods:GetVerticalScroll() return self.__scroll or 0 end

-- How far a scroll frame can scroll: its scroll child's height beyond its own (0 without a child, or a short one).
function methods:GetVerticalScrollRange()
  local child = self.__scrollChild
  return math.max(0, (child and child:GetHeight() or 0) - self:GetHeight())
end

-- Whether a widget and every parent are shown, read raw (a secret Shown aspect does not get in the way).
local function inView(w)
  local f = w
  while f do
    if not f.__shown then return false end
    f = f.__parent
  end
  return true
end

-- Visible only while it and every parent are shown, as in game.
function methods:IsVisible() return inView(self) end

-- Shows or hides by a flag (nil hides), running OnShow or OnHide as Show and Hide do. It calls the
-- locals, not self:Show(), so a hooksecurefunc on the frame's Show or Hide does not run, as in the client.
function methods:SetShown(shown)
  if shown then showWidget(self) else hideWidget(self) end
end

-- Script handlers: only ones the real widget type has.
function methods:SetScript(name, fn)
  requireScript(self, name)
  self.__scripts[name] = fn
  if name == "OnUpdate" then stub.updaters[self] = fn and true or nil end
  impliedMouse(self, name, fn)
end

-- Scripts, events, text, rotation, attributes and identity: recorded and read back.
function methods:GetScript(name) return self.__scripts[name] end
-- The frames registered for each event, so firing one visits only them.
stub.listeners = {}
stub.missingFonts = {}
-- The frames with an OnUpdate script, so a frame tick visits only them.
stub.updaters = {}
-- Puts a frame on (or takes it off) an event's list.
local function listen(frame, event, on)
  local set = stub.listeners[event]
  if not set then
    set = {}
    stub.listeners[event] = set
  end
  set[frame] = on or nil
end
-- Event registration, as the client keeps it per frame.
function methods:RegisterEvent(event)
  self.__events[event] = true
  listen(self, event, true)
end
-- One event off.
function methods:UnregisterEvent(event)
  self.__events[event] = nil
  listen(self, event, false)
end
-- Every event off, unit filters included.
function methods:UnregisterAllEvents()
  for event in pairs(self.__events) do listen(self, event, false) end
  self.__events = {}
  self.__unitEvents = nil
end
-- Whether the frame listens for an event.
function methods:IsEventRegistered(event) return self.__events[event] == true end
-- Text: a font string made with CreateFontString takes none until it has a font (SetFont, a font
-- object, or a template it inherits one from), as the client refuses it; the stub's own game font
-- strings have theirs from the game's XML. An edit box whose text code changes runs OnTextChanged(self, false)
-- (forever Blizzard_AutoComplete/AutoComplete.lua:401, Blizzard_ChatFrameBase/Shared/ChatFrameEditBox.lua:530; at once
-- and only on a change is the stub's guess); stub.type runs it itself, as typed.
function methods:SetText(text)
  if self.__needsFont and not (self.__font or self.__template or self.__fontObject) then error("FontString:SetText(): Font not set", 2) end
  local changed = tostring(self.__text or "") ~= tostring(text or "")
  self.__text = text
  if changed and self.__kind == "EditBox" and not self.__typing then stub.runScript(self, "OnTextChanged", false) end
end
-- A value as the client formats it: a secret's plain value (the harness reads it with rawget), anything else as it is.
local function formatValue(v)
  if type(v) == "table" and rawget(v, "__secret") == true then return rawget(v, "n") end
  return v
end

-- The text string.format(fmt, ...) makes, set as the client's SetFormattedText sets it (SimpleFontStringAPIDocumentation.lua
-- SetFormattedText, both clients), through the stub's SetText so its rules hold (a font first, an edit box's change
-- script); a hook on the widget's own SetText does not run, as SetFormattedText is its own call in game. A secret
-- argument (wow-aspects.lua lets the addon hand one) makes the text a secret: string.format never meets the secret.
function methods:SetFormattedText(fmt, ...)
  local args = { n = select("#", ...), ... }
  for i = 1, args.n do args[i] = formatValue(args[i]) end
  local text = string.format(formatValue(fmt), unpack(args, 1, args.n))
  if __wfgSecretAt(fmt, ...) then text = stub.world.secret(text) end
  methods.SetText(self, text)
end
-- An edit box's letter limit (0: none). The stub's SetText doesn't cut to it; a test that needs the cut models it.
function methods:SetMaxLetters(n) self.__maxLetters = n end
-- The edit box's letter limit.
function methods:GetMaxLetters() return self.__maxLetters or 0 end
-- A button's label font string (as a template's own would be), once one is set.
function methods:SetFontString(fs) self.__fontString = fs end
function methods:GetFontString() return self.__fontString end
-- The text set; an edit box with none answers "" as the client does (MailFrame's SendMailFrame_CanSend takes its length).
function methods:GetText()
  if self.__kind == "EditBox" then return self.__text or "" end
  return self.__text
end
-- Gives an edit box the keyboard focus or takes it off, running its script when the focus changes
-- (Blizzard_SharedXML/Shared/InputBox/InputBoxTemplates.lua:180-207 leans on OnEditFocusLost after ClearFocus; at once
-- and only on a change is the stub's guess).
local function moveFocus(box, focused, script)
  if (box.__focus == true) == focused then return end
  box.__focus = focused
  stub.runScript(box, script)
end
-- An edit box's keyboard focus (the client's name suggestions under a box hide when it loses it).
function methods:SetFocus() moveFocus(self, true, "OnEditFocusGained") end
-- Takes the keyboard focus off the edit box.
function methods:ClearFocus() moveFocus(self, false, "OnEditFocusLost") end
-- Whether the edit box has the keyboard focus.
function methods:HasFocus() return self.__focus == true end
-- The rotation field.
function methods:SetRotation(r) self.__rotation = r end
function methods:GetRotation() return self.__rotation or 0 end

-- Sets an attribute and runs OnAttributeChanged, as the client does.
function methods:SetAttribute(k, v)
  self.__attributes[k] = v
  local onChanged = self.__scripts.OnAttributeChanged
  if onChanged then onChanged(self, k, v) end
end

-- Whether the widget is of this type or one it inherits, as the client answers: every frame kind is a Frame (the
-- kinds with GetChildren), a CheckButton is a Button, and every widget is a Region.
function methods:IsObjectType(name)
  local kind = self.__kind
  if name == kind or name == "Region" then return true end
  if name == "Frame" then return hasMethod(kind, false, "GetChildren") end
  return name == "Button" and kind == "CheckButton"
end

-- Attributes and identity, read back.
function methods:GetAttribute(k) return self.__attributes[k] end
function methods:GetName() return self.__name end
function methods:GetObjectType() return self.__kind end
function methods:GetScrollChild() return self.__scrollChild end
function methods:GetParent() return self.__parent end
-- The frames parented to this one (not its textures or font strings), as the client returns them.
function methods:GetChildren()
  local out = {}
  for _, w in ipairs(childrenOf[self] or out) do
    if w.__kind ~= "Texture" and w.__kind ~= "FontString" then out[#out + 1] = w end
  end
  return unpack(out)
end
-- Textures record their draw layer and sublevel.
function methods:CreateTexture(name, layer, _, sublevel)
  local t = newWidget("Texture", name, self, nil, layer)
  t.__sublevel = sublevel
  return t
end

-- A mask texture on the frame (Frame:CreateMaskTexture): a texture region marked __mask, which
-- Texture:AddMaskTexture puts on a texture.
function methods:CreateMaskTexture(name, layer, _, sublevel)
  local t = newWidget("Texture", name, self, nil, layer or "ARTWORK")
  t.__sublevel, t.__mask = sublevel, true
  return t
end

-- Puts a mask on a texture (once, as the client does); the masks are listed in __masks, in order.
-- Like the client, a texture holds at most three masks and a fourth is an error.
function methods:AddMaskTexture(mask)
  self.__masks = self.__masks or {}
  for _, m in ipairs(self.__masks) do if m == mask then return end end
  if #self.__masks >= 3 then error("Texture:AddMaskTexture(): Texture already has the maximum number of mask textures (3)", 2) end
  self.__masks[#self.__masks + 1] = mask
end

-- Takes a mask off a texture.
function methods:RemoveMaskTexture(mask)
  for i, m in ipairs(self.__masks or {}) do if m == mask then return table.remove(self.__masks, i) end end
end

-- Font strings record their draw layer and template.
-- A font string on the frame; it needs a font before it takes text (methods:SetText).
function methods:CreateFontString(name, layer, template)
  local fs = newWidget("FontString", name, self, template, layer)
  fs.__needsFont = true
  return fs
end

-- Checks one template name against the frame type; true if it adds the backdrop mixin.
local function checkTemplate(t, kind)
  local info = API.templates[t]
  if not info then
    error("CreateFrame: unknown template " .. t, 4)
  end
  if info.kind and info.kind ~= kind then
    error("CreateFrame: template " .. t .. " is for " .. info.kind .. ", not " .. kind, 4)
  end
  return info.backdrop == true
end

-- Whether any of the comma-separated templates adds the backdrop mixin.
local function checkTemplates(template, kind)
  local backdrop = false
  for t in tostring(template or ""):gmatch("[^,%s]+") do
    backdrop = checkTemplate(t, kind) or backdrop
  end
  return backdrop
end

-- A font object (the client's CreateFont): a face and a colour, as a font string has. Not a region,
-- so it stays out of stub.frames; named globally like a frame.
function CreateFont(name)
  local font = widgetState("Font", name)
  setmetatable(font, stub.metaFor(font))
  if name then _G[name] = font end
  return font
end

-- Unknown frame types and templates are errors in game, so they are here.
function CreateFrame(kind, name, parent, template)
  local missing = kind == "AuraContainer" and stub.noAuraContainer
  if missing or not API.methods[kind] or kind == "Texture" or kind == "FontString" then
    error("CreateFrame: unknown frame type " .. tostring(kind), 2)
  end
  local backdrop = checkTemplates(template, kind)
  local w = newWidget(kind, name, parent, template)
  w.__backdrop_mixin = backdrop
  setmetatable(w, stub.metaFor(w))
  return w
end

-- Secure script wrappers (FrameXML): the pre-snippet and its header recorded per frame and script. Only a secure
-- button's click runs its OnClick pre-snippet (stub.secureActs, wow-world.lua); nothing else runs them.
function SecureHandlerWrapScript(frame, script, header, preBody)
  frame.__wraps, frame.__wrapHeaders = frame.__wraps or {}, frame.__wrapHeaders or {}
  frame.__wraps[script], frame.__wrapHeaders[script] = preBody, header
end

-- Secure frame references (FrameXML): recorded per frame and label.
function SecureHandlerSetFrameRef(frame, label, ref)
  frame.__frameRefs = frame.__frameRefs or {}
  frame.__frameRefs[label] = ref
end

-- TEST-ONLY: runs a snippet with self bound to the frame, as the client's restricted
-- environment does, without its restrictions (5.1's setfenv, or 5.3's load with an env table).
function SecureHandlerExecute(frame, body)
  local env = setmetatable({ self = frame }, { __index = _G })
  local fn = setfenv and setfenv(assert(loadstring(body, "=snippet")), env) or assert(load(body, "=snippet", "t", env))
  fn()
end

-- Removes a recorded wrapper.
function SecureHandlerUnwrapScript(frame, script)
  if frame.__wraps then frame.__wraps[script], frame.__wrapHeaders[script] = nil, nil end
end

-- Aura containers (TEST-ONLY model of the client's) ------------------------------------

-- Layout settings, recorded as given.
function methods:SetFlowLayoutAnchorPoint(point) self.__flowAnchor = point end
function methods:SetFlowLayoutGrowthDirection(h, v) self.__flowGrow = { h, v } end
function methods:SetFlowLayoutMaximumLineSize(size) self.__flowLine = size end

-- Makes count more buttons for a group, each dressed by initializeFrame as it is made, as the client's frame provider
-- does (Blizzard_AuraContainerFrameProviders.lua CreateFrame), then handed to stub.auraButtonMade (wow-taint.lua puts
-- the container's access hold on it there, after initializeFrame, as the client's :82-86 does).
local function addAuraButtons(c, g, count)
  for _ = 1, count do
    local b = newWidget("AuraButton", nil, c)
    b.__dispel, b.__pandemic = {}, {}
    -- The client keeps its aura buttons' tooltip handlers (in game 2026-11-04, a HookScript on one raised
    -- "cannot replace a forbidden script handler" though the button isn't forbidden).
    b.__forbiddenScripts = { OnEnter = true, OnLeave = true }
    g.buttons[#g.buttons + 1] = b
    if g.opts.initializeFrame then g.opts.initializeFrame(b) end
    if stub.auraButtonMade then stub.auraButtonMade(c, b) end
  end
end

-- The client's aura filter words (forever Blizzard_FrameXMLUtil/AuraUtil.lua:270-288, AuraUtil.AuraFilters).
local AURA_FILTER_WORDS = {}
for _, word in ipairs({ "HELPFUL", "HARMFUL", "PLAYER", "RAID", "CANCELABLE", "INCLUDE_NAME_PLATE_ONLY", "MAW", "EXTERNAL_DEFENSIVE",
  "CROWD_CONTROL", "RAID_IN_COMBAT", "RAID_PLAYER_DISPELLABLE", "BIG_DEFENSIVE", "IMPORTANT", "DISPELLABLE" }) do
  AURA_FILTER_WORDS[word] = true
end

-- Why the client refuses a filter string, nil when it takes it (AuraUtil.lua:298-320 IsValidFilterString: words split on
-- "|" and spaces, each a known word, a "!" in front allowed but not alone).
local function filterRefusal(filter)
  for word in tostring(filter):gmatch("[^| ]+") do
    local bare = word:gsub("^!", "")
    if bare == "" then return "A negation prefix ('!') must be followed by a filter component." end
    if not AURA_FILTER_WORDS[bare] then return string.format("Unknown aura filter component: '%s'", bare) end
  end
end

-- The layout fields the client checks and what each must be (Blizzard_CustomAuraContainer.lua:143-181).
local LAYOUT_KINDS = {
  elementSpacing = "number", lineSpacing = "number", groupSpacing = "number", groupLineSpacing = "number", layoutIndex = "number",
  forceNewLine = "boolean", elementWidth = "size", elementHeight = "size",
}
local LAYOUT_WORDS = { number = "a number", boolean = "a boolean", size = "a non-negative number" }

-- Why the client refuses a group's layout, nil when it takes it.
local function layoutRefusal(layout)
  if layout == nil then return end
  if type(layout) ~= "table" then return "layout must be a table or nil." end
  for field, kind in pairs(LAYOUT_KINDS) do
    local v = layout[field]
    local ok = v == nil or type(v) == (kind == "size" and "number" or kind) and (kind ~= "size" or v >= 0)
    if not ok then return field .. " must be " .. LAYOUT_WORDS[kind] .. "." end
  end
end

-- Whether a value is one of an enum table's values (nil when the world lacks the enum).
local function enumHas(enum, v)
  for _, x in pairs(enum or {}) do if x == v then return true end end
  return false
end

-- Whether a frame count is a non-negative whole number or infinity (Blizzard_CustomAuraContainer.lua:1-3).
local function frameCountOk(n)
  return n == math.huge or (type(n) == "number" and n >= 0 and n == math.floor(n))
end

-- Why the client refuses a group's options, nil when it takes them (Blizzard_CustomAuraContainer.lua:23-36, :185-194;
-- a nil field takes the client's default).
local function optionsRefusal(opts)
  if opts.maxFrameCount ~= nil and not frameCountOk(opts.maxFrameCount) then return "maxFrameCount must be a non-negative integer or infinity." end
  if opts.initializeFrame ~= nil and type(opts.initializeFrame) ~= "function" then return "initializeFrame must be a function or nil." end
  if opts.sortMethod ~= nil and not enumHas(AuraContainerSortMethod, opts.sortMethod) then return "sortMethod must be a valid AuraContainerSortMethod." end
  if opts.sortDirection ~= nil and not enumHas(AuraContainerSortDirection, opts.sortDirection) then return "sortDirection must be a valid AuraContainerSortDirection." end
  return layoutRefusal(opts.layout)
end

-- Why the client refuses a group, nil when it takes it: the key, the filter, a key already used, then the options, in
-- the client's order (Blizzard_CustomAuraContainer.lua:286-291).
local function groupRefusal(c, key, filter, opts)
  if type(key) ~= "string" or key == "" then return "groupKey must be a non-empty string." end
  local refused = filterRefusal(filter)
  if refused then return refused end
  for _, g in ipairs(c.__groups or {}) do if g.key == key then return string.format("aura group '%s' already exists with this key.", key) end end
  return optionsRefusal(opts)
end

-- A group: refused as the client refuses it (its asserts raise the message alone), else a first batch of ten buttons
-- is made now and dressed by initializeFrame, whatever its maxFrameCount, which caps only how many show
-- (Blizzard_CustomAuraContainer.lua:286-304 calls CreateFrameBatch before RegisterAuraGroup). No options, or no
-- layout, take the client's defaults (:228-256); the stub's readers default each field, so it keeps an empty table.
function methods:AddAuraGroup(key, filter, opts)
  opts = opts or {}
  local refused = groupRefusal(self, key, filter, opts)
  if refused then error(refused, 0) end
  local g = { key = key, filter = filter, opts = opts, layout = opts.layout or {}, buttons = {} }
  self.__groups = self.__groups or {}
  self.__groups[#self.__groups + 1] = g
  addAuraButtons(self, g, stub.auraFrameBatch)
  self:UpdateAllAuras()
end

-- The container's unit; a change reads the auras again.
function methods:SetUnit(unit) self.__unit = unit self:UpdateAllAuras() end
function methods:GetUnit() return self.__unit end

-- SetEnabled: an aura container switches on or off and reads its auras again; every other kind that lists it (a
-- button, an edit box, a slider) enables or disables itself through Enable or Disable, OnEnable, OnDisable and the
-- label's font included (SimpleButtonAPIDocumentation.lua:336 SetEnabled(enabled), both clients). Plain calls, no tail
-- call: wow-taint.lua's wrappers read the caller's stack frame.
function methods:SetEnabled(on)
  if self.__kind == "AuraContainer" then
    self.__enabled = on
    self:UpdateAllAuras()
  elseif on then
    self:Enable()
  else
    self:Disable()
  end
end

-- Aura buttons: the regions the addon hands the client, recorded.
function methods:SetIcon(t) self.__icon = t end
function methods:SetDurationCooldown(cd) self.__durationCooldown = cd end
function methods:SetApplicationCount(fs) self.__count = fs end
function methods:AddDispelTypeTexture(t, opts) self.__dispel[#self.__dispel + 1] = { texture = t, opts = opts } end
function methods:AddPandemicRegion(region) self.__pandemic[#self.__pandemic + 1] = region end

-- The timer text binding. A test can make the client refuse an option by
-- naming it in stub.refuseDurationOptions.
function methods:SetDurationText(fs, opts)
  for key in pairs(opts or {}) do
    if (stub.refuseDurationOptions or {})[key] then error("TEST-ONLY: option " .. key .. " refused") end
  end
  self.__durationText = { fontString = fs, opts = opts }
end

-- Under the CustomAsset style, sets a debuff-type texture's art from its asset map, as the client does: none
-- for a type the map leaves out, and a white vertex color before the color map applies.
local function dispelAsset(d, kind)
  local styles = Enum.CustomAuraButtonDispelTypeTextureStyle
  if not (styles and styles.CustomAsset and d.opts.style == styles.CustomAsset) then return end
  local entry = (d.opts.customDispelAssetMap or {})[kind]
  d.texture:SetTexture(entry and entry.asset or nil)
  d.texture:SetVertexColor(1, 1, 1, 1)
end

-- A color map entry's r, g, b, a as the client applies it. The map is typed colorRGB, and whether the game keeps
-- an alpha put in it is unknown: with stub.dispelColorRGB on, the alpha is dropped (reads 1), so a test can try both.
local function dispelRGBA(color)
  local r, g, b, a = color:GetRGBA()
  return r, g, b, stub.dispelColorRGB and 1 or a
end

-- Colors and shows a button's debuff-type textures for an aura, as the client does.
local function paintDispel(b, aura, harmful)
  for _, d in ipairs(b.__dispel) do
    local kind = type(aura.dispelName) == "string" and aura.dispelName or "None"
    local color = (d.opts.customDispelColorMap or {})[kind]
    d.texture:SetShown(harmful and (kind ~= "None" or d.opts.showWithoutDispelType == true))
    dispelAsset(d, kind)
    if color then d.texture:SetVertexColor(dispelRGBA(color)) end
  end
end

-- Fills one button from an aura (nil hides it).
local function fillButton(b, aura, harmful)
  b.__aura, b.__shown = aura, aura ~= nil
  if not aura then return end
  if b.__icon then b.__icon:SetTexture(aura.icon) end
  local n = aura.applications
  if b.__count then b.__count:SetText(type(n) == "number" and n > 1 and tostring(n) or "") end
  paintDispel(b, aura, harmful)
end

-- Edit Mode's preview: the template turns it on (Blizzard_CustomAuraContainer.xml:11 editModePreviewEnabled), and
-- while Edit Mode is open (stub.editMode: the client's SwitchAuraDataProvider, EditModeManager.lua EnterEditMode) a
-- container with it on shows sample auras instead of the unit's (Blizzard_ManagedAuraContainer.lua:142-168).
function methods:SetEditModePreviewEnabled(enabled)
  self.__editModePreview = enabled == true
  self:UpdateAllAuras()
end

-- The sample aura Edit Mode shows in place of index i (TEST-ONLY icon).
local function editModeSample()
  return { icon = "TEST-ONLY-EDIT-MODE-SAMPLE", auraInstanceID = 9999 }
end

-- How many auras a group shows: one per aura its filter gives, up to its maxFrameCount (math.huge when none is given,
-- Blizzard_AuraContainerGroups.lua:239-254 and :381).
local function aurasShown(c, g, get)
  if not (c.__enabled and c.__unit and get) then return 0 end
  local cap, n = g.opts.maxFrameCount or math.huge, 0
  while n < cap and get(c.__unit, n + 1, g.filter) do n = n + 1 end
  return n
end

-- Makes whole batches of ten buttons until the group has one for each aura it shows: the client's AcquireFrame makes a
-- batch when none is free (Blizzard_AuraContainerShared.lua:100-106 FrameCreationBatchSize = 10).
local function growGroup(c, g, wanted)
  while #g.buttons < wanted do addAuraButtons(c, g, stub.auraFrameBatch) end
end

-- Fills a group's buttons from C_UnitAuras through its filter (Edit Mode's samples while its preview shows), up to
-- its maxFrameCount. A switched-off container shows nothing, samples included: ParseAllAuras returns while not
-- IsEnabled(), before any aura source (Blizzard_AuraContainer/Blizzard_ManagedAuraContainer.lua:518-525, both
-- clients). Not modelled: the client moves a container to Edit Mode's source only on AURA_DATA_PROVIDER_SWITCH, so one
-- made after Edit Mode opened keeps the unit's auras there; stub.editMode covers every container at once.
local function fillGroup(c, g)
  local get = C_UnitAuras and C_UnitAuras.GetAuraDataByIndex
  local samples, cap = stub.editMode and c.__enabled and c.__editModePreview ~= false, g.opts.maxFrameCount or math.huge
  if not samples then growGroup(c, g, aurasShown(c, g, get)) end
  for i, b in ipairs(g.buttons) do
    local aura = i <= cap and (samples and editModeSample() or c.__enabled and c.__unit and get and get(c.__unit, i, g.filter)) or nil
    fillButton(b, aura, g.filter:find("HARMFUL") ~= nil)
  end
end

-- Flows the shown buttons from the anchor corner, wrapping at the line size (for the preview).
local function flowButtons(c)
  local grow, anchor, x, y, lineH = c.__flowGrow or { 1, 1 }, c.__flowAnchor or "TOPLEFT", 0, 0, 0
  for _, g in ipairs(c.__groups or {}) do
    local gap, newLine = g.layout.elementSpacing or 0, g.layout.forceNewLine
    for i, b in ipairs(g.buttons) do
      if b.__shown and x > 0 and ((i == 1 and newLine) or (c.__flowLine and x + b.__width > c.__flowLine)) then x, y, lineH = 0, y + lineH + gap, 0 end
      if b.__shown then b.__points = { [anchor] = { point = anchor, rel = c, relPoint = anchor, x = x * grow[1], y = y * grow[2] } } end
      if b.__shown then x, lineH = x + b.__width + gap, math.max(lineH, b.__height) end
    end
  end
end

-- Reads every group's auras again and lays the buttons out.
function methods:UpdateAllAuras()
  for _, g in ipairs(self.__groups or {}) do fillGroup(self, g) end
  flowButtons(self)
end

-- The client's Color objects (FrameXML CreateColor).
function CreateColor(r, g, b, a)
  local c = { r = r, g = g, b = b, a = a or 1 }
  -- r, g, b (and a) back.
  function c:GetRGB() return self.r, self.g, self.b end
  function c:GetRGBA() return self.r, self.g, self.b, self.a end
  return c
end

-- A name folded to lower case as the client's UTF-8 compare sees it: ASCII, and here the Latin-1
-- capitals (two bytes, \195\128 to \195\158, but not the sign ×) too, enough for character names.
local function foldUtf8(s)
  return (s:lower():gsub("\195([\128-\158])", function(c) return c == "\151" and "\195\151" or "\195" .. string.char(c:byte() + 32) end))
end

-- The client's case-blind UTF-8 compare (strcmputf8i): -1, 0 or 1.
function strcmputf8i(a, b)
  local x, y = foldUtf8(a), foldUtf8(b)
  return x == y and 0 or (x < y and -1 or 1)
end

UIParent = newWidget("Frame", "UIParent")
SlashCmdList = {}
DEFAULT_CHAT_FRAME = {
  -- Chat lines go to stub.chat for the tests to read, with the links Vanguard puts on its own "/vg ..." words
  -- (Core/Links.lua) read as the words a player sees; stub.chatRaw keeps each line as it was added.
  AddMessage = function(_, msg)
    stub.chatRaw[#stub.chatRaw + 1] = msg
    stub.chat[#stub.chat + 1] = type(msg) == "string" and msg:gsub("|c%x%x%x%x%x%x%x%x|Haddon:Vanguard:go:[^|]*|h(.-)|h|r", "%1") or msg
  end,
}

-- Whether a frame gets this event: registered, and for a unit event, for this unit.
local function wants(frame, event, unit)
  local units = frame.__unitEvents and frame.__unitEvents[event]
  if not frame.__events[event] or not units then
    return frame.__events[event] == true
  end
  for _, u in ipairs(units) do
    if u == unit then return true end
  end
  return false
end
-- The two an event's delivery turns on, for the harness file that delivers a hidden payload (wow-blackout.lua).
stub.inOrder, stub.wants = inOrder, wants

-- Fires an event at every frame registered for it, in creation order.
function stub.fire(event, ...)
  for _, frame in ipairs(inOrder(stub.listeners[event] or {})) do
    local onEvent = frame.__scripts.OnEvent
    if onEvent and wants(frame, event, ...) then
      onEvent(frame, event, ...)
    end
  end
end

-- Moves the clock by `elapsed` and runs one OnUpdate on each visible frame (it and every parent shown), in creation
-- order. Blizzard_APIDocumentationGenerated/SimpleFrameScriptObjectConstantsDocumentation.lua:13-17 (both clients)
-- has OnUpdateMode RunWhenVisible ("Run OnUpdate only while object is visible.") beside RunAlways, and
-- Blizzard_UnitFrame/Shared/CompactUnitFrame.lua:292 makes a parentless frame "so UpdateAll is called even when the
-- frame is hidden". SetOnUpdateMode is not modelled (the addon does not call it).
function stub.update(elapsed)
  stub.now = stub.now + elapsed
  for _, frame in ipairs(inOrder(stub.updaters)) do
    local onUpdate = frame.__scripts.OnUpdate
    if onUpdate and inView(frame) then
      onUpdate(frame, elapsed)
    end
  end
end

-- How close two clock readings may be and still count as the same moment (float sums of steps drift).
local CLOCK_SLACK = 1e-9

-- Moves the clock to now + seconds in frames of `step` seconds (a shorter last frame for the remainder), so
-- throttled OnUpdate drivers tick every frame and the clock ends exactly where asked.
function stub.advance(seconds, step)
  step = step or 0.25
  local target = stub.now + seconds
  while stub.now + step <= target + CLOCK_SLACK do stub.update(step) end
  if target - stub.now > CLOCK_SLACK then stub.update(target - stub.now) end
end

-- Forgets the chat lines seen so far.
function stub.clearChat()
  stub.chat, stub.chatRaw = {}, {}
end

-- Driving the mouse and keyboard (TEST-ONLY) -------------------------------------------------

-- Runs a script handler on a frame if it has one.
local function runScript(frame, name, ...)
  local fn = frame.__scripts[name]
  if fn then return fn(frame, ...) end
end
stub.runScript = runScript

-- Whether a button's click registration ("AnyUp", "RightButtonDown") takes this press or release.
-- With no RegisterForClicks call a button takes left releases only: that default is the engine's (Blizzard's
-- Lua shows it only by registering every other click by hand, e.g. GameTime.lua's "AnyUp"), not in its Lua.
function stub.clickRegistered(frame, button, down)
  local phase = down and "Down" or "Up"
  for _, reg in ipairs(frame.__clicks or { "LeftButtonUp" }) do
    if reg == "Any" .. phase or reg == button .. phase then return true end
  end
  return false
end

-- The scripts a click runs, in the client's order: all of them, or only the mouse ones when a button does not
-- take that click (RegisterForMouse, not RegisterForClicks, governs OnMouseDown and OnMouseUp).
local CLICK_SCRIPTS = {
  all = { "PreClick", "OnMouseDown", "OnMouseUp", "OnClick", "PostClick" },
  mouse = { "OnMouseDown", "OnMouseUp" },
}

-- The click flips an enabled check button's check before its OnClick, which reads the new state with no SetChecked of
-- its own (forever Blizzard_Transmog/Blizzard_Transmog.lua:1960-1966, live :1650; Blizzard_ActionBar's PostClick
-- UpdateState puts an action button's check right after, ActionButton.lua:1567-1569). Where the flip falls between
-- PreClick and OnClick is engine-side: the stub's guess is just before OnClick.
local function flipCheck(frame)
  if frame.__kind == "CheckButton" then frame.__checked = frame.__checked ~= true end
end

-- Runs one script of a click with the arguments the client gives it; a disabled button's OnClick does not run.
local function clickScript(frame, name, button, down)
  if name == "OnMouseDown" or name == "OnMouseUp" then return runScript(frame, name, button) end
  if name == "OnClick" and frame.__disabled == true then return end
  if name == "OnClick" then flipCheck(frame) end
  runScript(frame, name, button, down == true)
end

-- Runs a click's scripts (a CLICK_SCRIPTS list) on a frame. Every click goes through here (wow-world.lua
-- counts it as a hardware event).
function stub.runClick(frame, button, down, scripts)
  for _, name in ipairs(scripts) do clickScript(frame, name, button or "LeftButton", down) end
end

-- Whether a mouse click reaches a frame's OnClick: always, but on a Button or CheckButton only a registered click.
local function sendsClick(frame, button, down)
  local kind = frame.__kind
  return (kind ~= "Button" and kind ~= "CheckButton") or stub.clickRegistered(frame, button, down)
end

-- Clicks a frame with the mouse: PreClick, OnMouseDown, OnMouseUp, OnClick, PostClick, as the client does; a
-- button that did not register this button and phase runs only OnMouseDown and OnMouseUp.
function stub.click(frame, button, down)
  button = button or "LeftButton"
  stub.runClick(frame, button, down, sendsClick(frame, button, down == true) and CLICK_SCRIPTS.all or CLICK_SCRIPTS.mouse)
end

-- The widget's Click method, as buttons have in game: /click and button:Click() run OnClick whatever the button
-- registered (SlashCommands.lua drives /click through it, and the source does not show the engine filtering it).
function methods:Click(button, down) stub.runClick(self, button, down, CLICK_SCRIPTS.all) end

-- Takes the mouse off the frame it is over, running its OnLeave.
local function leave()
  local last = stub.hovered
  stub.hovered = nil
  if not last then return end
  last.__mouseOver = false
  if takesMotion(last) then runScript(last, "OnLeave") end
end

-- Moves the mouse onto a frame (nil: off everything): OnLeave on the last one, OnEnter on this.
function stub.hover(frame)
  if stub.hovered == frame then return end
  leave()
  stub.hovered = frame
  if frame then
    frame.__mouseOver = true
    if takesMotion(frame) then runScript(frame, "OnEnter") end
  end
end

-- Scrolls the mouse wheel over a frame (delta 1 up, -1 down). As in game, it
-- goes to the frame if it takes the wheel, else to the nearest parent that does
-- (a row inside a scroll view scrolls the view); nothing takes it otherwise.
function stub.wheel(frame, delta)
  local f = frame
  while f and not f:IsMouseWheelEnabled() do f = f.__parent end
  if f then runScript(f, "OnMouseWheel", delta or 1) end
end

-- Presses a key on a frame: OnKeyDown then OnKeyUp.
function stub.key(frame, key)
  runScript(frame, "OnKeyDown", key)
  runScript(frame, "OnKeyUp", key)
end

-- Drags a frame: OnDragStart, then moves it to a point on UIParent, then OnDragStop.
function stub.drag(frame, point, x, y)
  runScript(frame, "OnDragStart", "LeftButton")
  if point then
    frame:ClearAllPoints()
    frame:SetPoint(point, UIParent, point, x or 0, y or 0)
  end
  runScript(frame, "OnDragStop")
end

-- Types into an edit box: sets the text and runs OnTextChanged once, as user input.
function stub.type(frame, text)
  frame.__typing = true
  frame:SetText(text)
  frame.__typing = nil
  runScript(frame, "OnTextChanged", true)
end

-- Presses Enter in an edit box.
function stub.enter(frame)
  runScript(frame, "OnEnterPressed")
end
