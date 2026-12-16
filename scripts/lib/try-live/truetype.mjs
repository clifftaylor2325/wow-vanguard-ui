// truetype.mjs for the live page's worker: the fonts' advance widths, read in Node when the page was made
// (try-live.mjs puts them in the "vg:fonts" module), since the worker has no Buffer to read a font with.

import ems from "vg:fonts";

// A font's advance widths in ems by character code, by its file name.
export const advanceEms = (file) => ems[String(file).split("/").pop()] || {};
