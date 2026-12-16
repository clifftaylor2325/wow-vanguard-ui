// node:fs for the live page's worker (scripts/lib/try-live.mjs bundles it in its place): the files the harness
// reads, from the bundle's own copy (the "vg:files" module try-live.mjs writes). Paths are under ROOT, which is
// where url.mjs puts the harness's scripts/lib. Reads only; anything else is refused.

import files from "vg:files";

export const ROOT = "/vg";

const encoder = new TextEncoder();

// A path as the key of the bundle's copy: relative to ROOT, forward slashes.
const keyOf = (file) => String(file).replace(/^\/vg\//, "");

// Whether the copy holds a file.
const has = (key) => key in files.text || key in files.binary;

// A file's bytes, from its base64 or its text.
function bytesOf(key) {
  if (key in files.text) return encoder.encode(files.text[key]);
  return Uint8Array.from(atob(files.binary[key]), (c) => c.charCodeAt(0));
}

// The file's text with an encoding, else its bytes; a file the copy lacks throws as Node's does.
export function readFileSync(file, encoding) {
  const key = keyOf(file);
  if (!has(key)) throw new Error(`ENOENT: the live page's copy has no ${key}`);
  return encoding ? files.text[key] ?? new TextDecoder().decode(bytesOf(key)) : bytesOf(key);
}

// Whether a file (or a folder holding one) is in the copy.
export function existsSync(file) {
  const key = keyOf(file);
  return has(key) || readdirSync(file).length > 0;
}

// A function that always answers `value` (a stat's isFile and isDirectory).
const always = (value) => () => value;

// A file's size, a fixed time (the copy never changes under the worker) and whether it is a folder.
export function statSync(file) {
  const key = keyOf(file);
  const size = has(key) ? bytesOf(key).length : 0;
  return { mtimeMs: 0, size, isDirectory: always(!has(key)), isFile: always(has(key)) };
}

// The names directly in a folder.
export function readdirSync(dir) {
  const prefix = `${keyOf(dir).replace(/\/$/, "")}/`;
  const names = [...Object.keys(files.text), ...Object.keys(files.binary)].filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length).split("/")[0]);
  return [...new Set(names)].sort();
}

export default { ROOT, readFileSync, existsSync, statSync, readdirSync };
