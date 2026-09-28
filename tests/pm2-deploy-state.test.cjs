/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { parsePm2State } = require("../scripts/pm2-deploy-state.cjs");
const input = [{ name: "centralopues-web", pm2_env: { status: "online", pm_cwd: "C:/app", pm_exec_path: "next", args: "start", exec_interpreter: "node", env: { PATH: "first", Path: "last", NODE_ENV: "production", ignoredMetadata: {} } } }];
const output = parsePm2State("PM2 version notice\n" + JSON.stringify(input));
assert.deepEqual(output[0].pm2_env.env, { Path: "last", NODE_ENV: "production" });
assert.equal(output[0].pm2_env.status, "online");
assert.deepEqual(parsePm2State("[]"), []);
assert.throws(() => parsePm2State("Not JSON"));
console.log("PASS: PM2 notices, Windows case-insensitive environment, empty list and malformed output.");
