// The frames the addon's Lua built, as plain JS for the preview page to lay out (ui-preview-page.js).
// Kept apart from ui-preview.mjs, which draws Vanguard's art in Node, so the live page of
// scripts/try-change.mjs can bundle it for a browser (scripts/lib/try-live.mjs).

// Serialize every recorded widget. Widget references become ids.
export const DUMP_LUA = `
local out = {}
local function ref(w) return type(w) == "table" and w.__id or nil end
for i, w in ipairs(__wfgStub.frames) do
  local points = {}
  for _, p in pairs(w.__points or {}) do
    points[#points + 1] = { point = p.point, rel = ref(p.rel), relPoint = p.relPoint, x = p.x, y = p.y }
  end
  out[i] = {
    id = w.__id, kind = w.__kind, name = w.__name, parent = ref(w.__parent),
    template = w.__template, layer = w.__layer, sublevel = w.__sublevel, shown = w.__shown,
    level = w.__kind ~= "Texture" and w.__kind ~= "FontString" and w:GetFrameLevel() or nil,
    width = w.__width, height = w.__height, points = points,
    text = w.__text, textColor = w.__textColor, justifyH = w.__justifyH,
    backdrop = w.__backdrop and true or false, backdropColor = w.__backdropColor,
    borderColor = w.__borderColor, texture = w.__texture, color = w.__color,
    vertexColor = w.__vertexColor, alpha = w.__alpha, rotation = w.__rotation, texCoord = w.__texCoord,
    strata = w.__strata, scrollChild = ref(w.__scrollChild), scroll = w.__scroll, clips = w.__clips,
    fontSize = w.__font and w.__font[2] and w.__font[2] * (w.__textScale or 1), fontPath = w.__font and w.__font[1], fontFlags = w.__font and w.__font[3], value = w.__value, min = w.__min, max = w.__max,
    barColor = w.__barColor, barTexture = w.__barTexture and w.__barTexture.__texture, messages = w.__messages, checked = w.__checked,
    checkedTexture = w.__parent ~= nil and w.__parent.__checkedTexture == w or nil,
    barFill = w.__parent ~= nil and w.__parent.__barTexture == w or nil,
    noWrap = w.__noWrap,
    -- Mask textures (a region marked isMask draws nothing itself), the ones on this texture, and a map's own mask image.
    isMask = w.__mask, mapMask = w.__maskTexture,
    masks = (function() local ids = {} for i, m in ipairs(w.__masks or {}) do ids[i] = ref(m) end return #ids > 0 and ids or nil end)(),
    -- How large it is drawn against the screen (a frame drawn at SetScale 0.6 is 0.6).
    escale = (tonumber(w:GetEffectiveScale()) or 1) / UIParent:GetEffectiveScale(),
  }
end
return out`;

// Every widget the addon built, as plain JS (see DUMP_LUA).
export function dumpFrames(addon) {
  return addon.eval(DUMP_LUA) || [];
}
