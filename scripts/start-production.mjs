import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const env = { ...process.env, NODE_ENV: "production" };
const nextBin = path.join(scriptDirectory, "..", "node_modules", "next", "dist", "bin", "next");
const tsxRunner = path.join(scriptDirectory, "run-tsx.cjs");
const web = spawn(process.execPath, [nextBin, "start", "-p", process.env.PORT || "3100"], { stdio: "inherit", env });
const worker = spawn(process.execPath, [tsxRunner, ...(existsSync(".env") ? ["--env-file=.env"] : []), "scripts/job-worker.ts"], { stdio: "inherit", env });
let stopping = false;

function terminate(child, signal) {
  if (!child.pid || child.killed) return;
  if (process.platform === "win32") spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
  else child.kill(signal);
}
function stop(signal) {
  if (stopping) return;
  stopping = true;
  terminate(web, signal); terminate(worker, signal);
}
process.on("SIGINT", () => { stop("SIGINT"); process.exitCode = 0; });
process.on("SIGTERM", () => { stop("SIGTERM"); process.exitCode = 0; });
web.on("exit", (code) => { if (!stopping) { stop("SIGTERM"); process.exitCode = code ?? 1; } });
worker.on("exit", (code) => { if (!stopping && code) { stop("SIGTERM"); process.exitCode = code; } });
