import { hostname } from "node:os";
import { db } from "../src/lib/db";
import { processNextJob } from "../src/lib/jobs";

const workerId = `${hostname()}:drain:${process.pid}`;
const maximumJobs = 100;

async function main() {
  let processed = 0;
  while (processed < maximumJobs && await processNextJob(workerId)) processed += 1;
  console.log(`[jobs] Cola drenada: ${processed} tarea(s) procesada(s).`);
}

main()
  .catch((error) => {
    console.error("[jobs] No se pudo drenar la cola", error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
