// Node's process and Buffer, as far as the harness touches them, for the live page's worker. worker.mjs imports
// this first, so they exist before any harness module reads process.env at load.

const decoder = new TextDecoder();

// A writer that sends each write to `log` as one console line.
const writer = (log) => (bytes) => log(typeof bytes === "string" ? bytes : decoder.decode(bytes));

// Lua's print and io.write: each write as a console line.
function stream(log) {
  return { write: writer(log) };
}

// The process's CPU clock in nanoseconds, from the page's clock (os.clock).
function nanoseconds() {
  return BigInt(Math.round(performance.now() * 1e6));
}

globalThis.process ??= { env: {}, stdout: stream(console.log), stderr: stream(console.error), hrtime: { bigint: nanoseconds } };

// Buffer.from over a WebAssembly memory range (lua-wasm.mjs's ioBuffers): a view of the same bytes.
globalThis.Buffer ??= { from: (buffer, offset, length) => new Uint8Array(buffer, offset, length) };
