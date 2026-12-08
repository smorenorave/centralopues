/* eslint-disable @typescript-eslint/no-require-imports */
const { readdirSync } = require("node:fs");
const { spawnSync } = require("node:child_process");
const path = require("node:path");

// The deployment builds before applying migrations. Its checks must not query
// a production database using the candidate version's Prisma schema.
const databaseTests = new Set([
  "concurrency.test.ts", "jobs.test.ts", "platform-administration.test.ts",
  "product-variants.test.ts", "skus.test.ts", "tenant-isolation.test.ts",
]);
const mode = process.argv[2] || "unit";
if (!["unit", "database", "all"].includes(mode)) throw new Error("Unknown test mode");
const files = readdirSync(path.join(__dirname, "../tests"))
  .filter(file => file.endsWith(".test.ts"))
  .filter(file => mode === "all" || databaseTests.has(file) === (mode === "database"))
  .map(file => `tests/${file}`);
const result = spawnSync(process.execPath, [path.join(__dirname, "run-tsx.cjs"),
  ...(mode === "unit" ? [] : ["--env-file=.env"]), "--test", "--test-concurrency=2", ...files], { stdio: "inherit" });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
