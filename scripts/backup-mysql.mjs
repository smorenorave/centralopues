import { createWriteStream, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

function loadLocalEnv() {
  if (!existsSync(".env")) return;
  for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!match || process.env[match[1]]) continue;
    const raw = match[2].trim();
    process.env[match[1]] = raw.replace(/^(["'])(.*)\1$/, "$2");
  }
}

loadLocalEnv();
if (!process.env.DATABASE_URL) throw new Error("Falta DATABASE_URL.");
const database = new URL(process.env.DATABASE_URL);
if (database.protocol !== "mysql:") throw new Error("DATABASE_URL debe usar mysql://.");
const outputDirectory = path.resolve(process.env.BACKUP_DIRECTORY || "backups");
const root = path.parse(outputDirectory).root;
if (outputDirectory === root) throw new Error("BACKUP_DIRECTORY no puede ser la raíz del disco.");
mkdirSync(outputDirectory, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const filename = path.join(outputDirectory, `centralo-${stamp}.sql`);
const output = createWriteStream(filename, { flags: "wx", mode: 0o600 });
const commonDumpPaths = process.platform === "win32" ? [
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, "MySQL", "MySQL Server 8.0", "bin", "mysqldump.exe"),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, "MySQL", "MySQL Workbench 8.0 CE", "mysqldump.exe"),
  "C:\\xampp\\mysql\\bin\\mysqldump.exe",
] : [];
const dumpExecutable = process.env.MYSQLDUMP_PATH || commonDumpPaths.find((candidate) => candidate && existsSync(candidate)) || "mysqldump";
const dump = spawn(dumpExecutable, [
  "--single-transaction", "--quick", "--routines", "--events", "--no-tablespaces", "--set-gtid-purged=OFF",
  "--host", database.hostname, "--port", database.port || "3306", "--user", decodeURIComponent(database.username),
  decodeURIComponent(database.pathname.slice(1)),
], { env: { ...process.env, MYSQL_PWD: decodeURIComponent(database.password) }, stdio: ["ignore", "pipe", "inherit"] });

dump.stdout.pipe(output);
const outputClosed = new Promise((resolve, reject) => { output.once("close", resolve); output.once("error", reject); });
let exitCode;
try {
  exitCode = await new Promise((resolve, reject) => {
    dump.once("error", reject);
    dump.once("exit", (code) => resolve(code ?? 1));
  });
  await outputClosed;
} catch (error) {
  output.destroy();
  rmSync(filename, { force: true });
  throw error;
}
if (exitCode !== 0) {
  rmSync(filename, { force: true });
  throw new Error(`mysqldump terminó con código ${exitCode}.`);
}
console.log(`[backup] Copia creada: ${filename}`);
