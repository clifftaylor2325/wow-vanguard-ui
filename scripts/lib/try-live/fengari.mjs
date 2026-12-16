// fengari, and each fengari/src module the harness imports, for the live page's worker. The worker runs the game's
// Lua 5.1 in WebAssembly (lua-wasm.mjs), the harness's default engine, so fengari is never called there; its
// modules are only read at load (a constant here, a function to patch there), which these stand-ins answer.

// fengari's string helpers, as plain passes.
const same = (s) => s;

const fengari = { lua: {}, lauxlib: {}, lualib: {}, to_luastring: same, to_jsstring: same };

// lobject's tostring, which lua-harness.mjs patches for fengari's "3.0".
export const luaO_tostring = () => {};

export default { ...fengari, luaO_tostring };
