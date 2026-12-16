// node:url for the live page's worker. Every module that asks is in scripts/lib, so each gets that folder under the
// copy's root (fs.mjs's ROOT): the harness then finds the addon at /vg, as it finds it at the repo in Node.

// The harness's own folder in the copy, whatever module asks.
export const fileURLToPath = () => "/vg/scripts/lib/live.mjs";
// The same path as a file URL.
export const pathToFileURL = (p) => new URL(`file://${p}`);

export default { fileURLToPath, pathToFileURL };
