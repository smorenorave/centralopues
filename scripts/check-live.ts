import { db } from "../src/lib/db";
import { createSessionToken, SESSION_COOKIE } from "../src/lib/auth";

async function main() {
  const baseUrl = process.env.CHECK_BASE_URL ?? "http://localhost:3100";
  const user = await db.user.findFirst({ where: { active: true, business: { active: true, deletedAt: null } }, select: { id: true, businessId: true, name: true, role: true } });
  if (!user) throw new Error("No existe un usuario activo para verificar la instancia.");
  const token = await createSessionToken({ userId: user.id, businessId: user.businessId, name: user.name, role: user.role });
  const headers = { cookie: `${SESSION_COOKIE}=${token}` };
  const [productsResponse, dashboardResponse] = await Promise.all([
    fetch(`${baseUrl}/api/products?type=PRODUCT`, { headers }),
    fetch(`${baseUrl}/api/dashboard`, { headers }),
  ]);
  const products = await productsResponse.json().catch(() => null) as unknown;
  const dashboard = await dashboardResponse.json().catch(() => null) as { metrics?: unknown } | null;
  if (!productsResponse.ok || !Array.isArray(products)) throw new Error(`Productos respondió ${productsResponse.status}: ${JSON.stringify(products)}`);
  if (!dashboardResponse.ok || !dashboard?.metrics) throw new Error(`Dashboard respondió ${dashboardResponse.status}: ${JSON.stringify(dashboard)}`);
  console.log(`[live-check] OK ${baseUrl}: ${products.length} productos y dashboard disponible.`);
}

main().finally(() => db.$disconnect()).catch((error) => { console.error(error); process.exitCode = 1; });
