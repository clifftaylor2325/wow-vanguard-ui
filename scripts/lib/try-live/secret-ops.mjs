// lua-secret-ops.mjs for the live page's worker. That file patches fengari's VM; the worker's engine, Lua 5.1 in
// WebAssembly, makes the same refusals in C (tools/lua51/vg_hooks.h), so these are never called there.

// fengari's secret mark and argument check: no work on the WebAssembly engine.
export const markSecretMeta = () => 0;
export const secretArgAt = () => 0;
