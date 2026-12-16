// node:path (POSIX) for the live page's worker: the few calls the harness makes on its paths.

export const sep = "/";

// A path with "." and ".." folded and repeated slashes dropped; an absolute path stays absolute.
export function normalize(p) {
  const out = [];
  for (const part of p.split("/")) {
    if (part === "..") out.pop();
    else if (part && part !== ".") out.push(part);
  }
  return (p.startsWith("/") ? "/" : "") + out.join("/");
}

// The parts joined and normalized.
export const join = (...parts) => normalize(parts.filter(Boolean).join("/"));

// The parts resolved from the right, as an absolute path (the worker's folder is "/").
export function resolve(...parts) {
  let p = "";
  for (let i = parts.length - 1; i >= 0 && !p.startsWith("/"); i--) p = parts[i] + (p ? `/${p}` : "");
  return normalize(p.startsWith("/") ? p : `/${p}`);
}

// Everything before the last part.
export const dirname = (p) => normalize(p).replace(/\/[^/]*$/, "") || "/";
// The last part, without an extension when one is given and matches.
export const basename = (p, ext = "") => { const b = normalize(p).split("/").pop(); return ext && b.endsWith(ext) ? b.slice(0, -ext.length) : b; };
// The last part's extension, dot included.
export const extname = (p) => (basename(p).match(/\.[^.]*$/) || [""])[0];

// The path from one folder to another.
export function relative(from, to) {
  const a = resolve(from).split("/").filter(Boolean);
  const b = resolve(to).split("/").filter(Boolean);
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return [...a.slice(i).map(() => ".."), ...b.slice(i)].join("/");
}

export default { sep, normalize, join, resolve, dirname, basename, extname, relative };
