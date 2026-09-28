/* eslint-disable @typescript-eslint/no-require-imports */
const { spawnSync } = require("node:child_process");

function parsePm2State(output) {
  let apps;
  const candidates = [output, ...output.split(/\r?\n/).reverse()];
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (Array.isArray(parsed)) { apps = parsed; break; }
    } catch { /* PM2 can print a version notice before its JSON line. */ }
  }
  if (!apps) throw new Error("PM2 no devolvió JSON válido.");
  return apps.map((app) => {
    const source = app.pm2_env || {};
    const values = new Map();
    // Windows environment keys are case-insensitive. PowerShell 5 rejects
    // JSON containing both PATH and Path, even though Node can parse it.
    for (const [key, value] of Object.entries(source.env || {})) {
      if (["string", "number", "boolean"].includes(typeof value)) values.set(key.toUpperCase(), [key, value]);
    }
    return { name: app.name, pm2_env: {
      status: source.status, pm_cwd: source.pm_cwd, pm_exec_path: source.pm_exec_path,
      args: source.args, exec_interpreter: source.exec_interpreter,
      env: Object.fromEntries(values.values()),
    } };
  });
}
module.exports = { parsePm2State };
if (require.main === module) {
  const result = spawnSync(process.execPath, [process.argv[2], "jlist"], { encoding: "utf8", windowsHide: true, timeout: 30000 });
  if (result.error || result.status !== 0) {
    console.error("No se pudo consultar PM2 con esta cuenta y elevación.");
    process.exit(1);
  }
  try { process.stdout.write(JSON.stringify(parsePm2State(result.stdout))); }
  catch (error) { console.error(error.message); process.exit(1); }
}
