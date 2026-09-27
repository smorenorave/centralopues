import { hostname } from "node:os";
import { db } from "../src/lib/db";
import { enqueueJob, processNextJob } from "../src/lib/jobs";

const requestedConcurrency = Number(process.env.JOB_WORKER_CONCURRENCY ?? 2);
const concurrency = Number.isFinite(requestedConcurrency) ? Math.min(10, Math.max(1, Math.floor(requestedConcurrency))) : 2;
const workerBase = `${hostname()}:${process.pid}`;
let stopping = false;

function wait(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function maintenanceLoop() {
  while (!stopping) {
    const hour = new Date().toISOString().slice(0, 13);
    await enqueueJob(db, { type: "EXPIRE_PASSWORD_RECOVERIES", idempotencyKey: `maintenance:recovery:${hour}` });
    await wait(60_000);
  }
}

async function workerLoop(slot: number) {
  while (!stopping) {
    const processed = await processNextJob(`${workerBase}:${slot}`).catch((error) => {
      console.error("[jobs] Error al consultar la cola", error);
      return false;
    });
    if (!processed) await wait(1_000);
  }
}

function stop() {
  stopping = true;
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

async function main() {
  console.log(`[jobs] Worker iniciado con concurrencia ${concurrency}.`);
  await Promise.all([maintenanceLoop(), ...Array.from({ length: concurrency }, (_, index) => workerLoop(index + 1))]);
}

main()
  .catch((error) => { console.error("[jobs] El worker se detuvo por un error fatal", error); process.exitCode = 1; })
  .finally(() => db.$disconnect());
