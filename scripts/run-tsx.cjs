/* eslint-disable @typescript-eslint/no-require-imports */
// Some Windows/Node installations fail inside os.userInfo(), which tsx only uses
// to name its temporary directory. Supplying a stable synthetic uid avoids that
// platform lookup; POSIX systems keep their native geteuid implementation.
const path = require("node:path");
require("./tsx-process-shim.cjs");
const shim = path.resolve(__dirname, "tsx-process-shim.cjs");
process.env.NODE_OPTIONS = [process.env.NODE_OPTIONS, `--require=${shim}`].filter(Boolean).join(" ");
void import("../node_modules/tsx/dist/cli.mjs");
