// editmode-systems: Vanguard's real Lua in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).
//
// H82-S4-1: the game's frames Edit Mode manages (its "systems": the main chat window, the quest tracker, the bag and
// micro menu bars, the group finder eye) get Lua overrides of SetPoint, ClearAllPoints and SetScale on both clients
// (Blizzard_EditMode/Shared/EditModeSystemTemplates.lua EditModeSystemMixin:OnSystemLoad). SetPoint's override marks
// Edit Mode's anchors dirty (EditModeManager.lua OnEditModeSystemAnchorChanged writes
// EditModeManagerFrame.editModeSystemAnchorDirty), and the flag written from addon code taints what Edit Mode's OnUpdate
// runs from it (every system's anchor-changed handler). Vanguard moves these frames through the client's own methods
// the game keeps aside (SetPointBase, SetScaleBase), so the flag is only ever written by the game.

import { expect, it } from "vitest";
import { strips } from "./helpers.mjs";

// TEST-ONLY Edit Mode: its manager frame, and the overrides OnSystemLoad installs on each system frame, shaped as
// Blizzard's. __dirtyWrites lists each write of the anchor-dirty flag made with Vanguard's code (Core/ or Modules/)
// on the stack, and the line that made it.
const EDIT_MODE_ENV = `
  if not QueueStatusButton then CreateFrame("Button", "QueueStatusButton", UIParent) end
  EditModeManagerFrame = CreateFrame("Frame", "EditModeManagerFrame", UIParent) EditModeManagerFrame:Hide()
  __dirtyWrites = {}
  local function onAnchorChanged()
    local tb = debug.traceback()
    if tb:find("Core/") or tb:find("Modules/") then
      __dirtyWrites[#__dirtyWrites + 1] = tb:match("(Modules/[%w]+%.lua:%d+)") or tb:match("(Core/[%w]+%.lua:%d+)") or "?"
    end
    EditModeManagerFrame.editModeSystemAnchorDirty = true
  end
  local function system(f)
    f.SetPointBase, f.ClearAllPointsBase, f.SetScaleBase = f.SetPoint, f.ClearAllPoints, f.SetScale
    f.SetPoint = function(self, ...) self:SetPointBase(...) onAnchorChanged() end
    f.ClearAllPoints = function(self) self:ClearAllPointsBase() end
    f.SetScale = function(self, s)
      local old = self:GetScale()
      self:SetScaleBase(s)
      if old == s then return end
      for i = 1, self:GetNumPoints() do
        local p, r, rp, x, y = self:GetPoint(i)
        self:SetPoint(p, r, rp, x * old / s, y * old / s)
      end
    end
  end
  for _, f in ipairs({ ChatFrame1, ObjectiveTrackerFrame, BagsBar, MicroMenuContainer, QueueStatusButton }) do system(f) end
`;

// The game's tracker pinned under the info strip (Vanguard's own tracker off) and the chat window at 125%.
const SAVED = { savedVariables: "VanguardDB.profiles.Default = { QuestTracker = { own = false }, positions = { chat = { scale = 1.25 } } }" };

it("H82-S4-1 Edit Mode systems: Vanguard places them without ever marking Edit Mode's anchors dirty", () => {
  const addon = strips(EDIT_MODE_ENV, SAVED);
  // The Vanguard lines that wrote the flag since the last look, then forgotten.
  const writes = () => addon.eval("local w = table.concat(__dirtyWrites, '; ') __dirtyWrites = {} return w");
  expect(writes(), "at login: the chat mover and its pin, the tracker, the bars and the group finder eye").toBe("");
  addon.eval("EditModeManagerFrame:Show() EditModeManagerFrame:Hide()");
  expect(writes(), "Edit Mode closing (the pins run again)").toBe("");
  addon.eval("EditModeManagerFrame:Show() ns.PlaceMover('chat') EditModeManagerFrame:Hide()");
  expect(writes(), "the chat handle dropped while Edit Mode is open").toBe("");
  addon.eval("ObjectiveTrackerFrame:SetPoint('TOPRIGHT', UIParent, 'TOPRIGHT', 0, 0) ChatFrame1:SetPoint('CENTER')");
  expect(writes(), "the game moving them back (the pins answer)").toBe("");
});

it("H82-S4-1 Edit Mode systems: each still lands where Vanguard puts it, the game's own moves pinned back", () => {
  const addon = strips(EDIT_MODE_ENV, SAVED);
  addon.eval("ObjectiveTrackerFrame:SetPoint('TOPRIGHT', UIParent, 'TOPRIGHT', 0, 0) ChatFrame1:SetPoint('CENTER')");
  const placed = addon.eval(`local chat, tracker = ChatFrame1.__points.BOTTOMLEFT, ObjectiveTrackerFrame.__points.TOPRIGHT
    return { ChatFrame1:GetScale(), chat ~= nil and chat.rel == UIParent, ChatFrame1.__points.CENTER == nil,
      tracker ~= nil and tracker.rel == Vanguard_QuestTracker, QueueStatusButton:GetScale(),
      BagsBar:GetParent() == Vanguard_MenuStrip, MicroMenuContainer:GetParent() == Vanguard_MenuStrip }`);
  expect(placed, "chat at 125% on its spot, the tracker on its spot, the eye at 60%, both bars on the strip").toEqual([1.25, true, true, true, 0.6, true, true]);
});
