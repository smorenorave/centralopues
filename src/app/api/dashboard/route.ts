import { withAuthorization } from "@/lib/authorization";
import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError } from "@/lib/errors";
import { businessRanges, monthKey } from "@/lib/dates";
import { allowedSaleTypes } from "@/lib/business-preferences";
import { splitIncome } from "@/lib/bank-core";
import { toCents, fromCents } from "@/lib/money";

const monthNames = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

async function handleGET(request: NextRequest) {
  try {
    const session = await requireSession();
    const business = await db.business.findUniqueOrThrow({ where: { id: session.businessId } });
    const ranges = businessRanges(new Date(), business.timezone);
    const [allSales, allProducts, customers, expenses] = await Promise.all([
      db.sale.findMany({ where: { businessId: session.businessId, status: "COMPLETED", soldAt: { gte: ranges.year } }, include: { items: { include: { inputConsumptions: true, product: { select: { type: true } } } }, customer: { select: { id: true, name: true } } }, orderBy: { soldAt: "asc" } }),
      db.product.findMany({ where: { businessId: session.businessId, active: true }, include: { productVariants: { where: { active: true }, select: { id: true, name: true, sku: true, stock: true, minStock: true, cost: true, trackStock: true } } } }),
      db.customer.count({ where: { businessId: session.businessId, active: true } }),
      db.expense.findMany({ where: { businessId: session.businessId, active: true, spentAt: { gte: ranges.month } }, select: { amount: true } }),
    ]);
    const historical = request.nextUrl.searchParams.get("historical") === "true";
    const allowed = historical ? ["PRODUCT", "SERVICE", "UNKNOWN"] : [...allowedSaleTypes(business.businessMode), ...(business.businessMode === "BOTH" ? ["UNKNOWN"] : [])];
    const products = allProducts.filter((p) => allowed.includes(p.type) || (p.type === "INPUT" && business.businessMode !== "SERVICES"));
    const sales = allSales.map((sale) => {
      const items = sale.items.filter((item) => allowed.includes(item.itemType ?? item.product?.type ?? "UNKNOWN"));
      const full = sale.items.reduce((sum, item) => sum + toCents(Number(item.lineTotal)), 0);
      const visible = items.reduce((sum, item) => sum + toCents(Number(item.lineTotal)), 0);
      return { ...sale, items, total: fromCents(full ? Math.round(toCents(Number(sale.total)) * visible / full) : 0) };
    }).filter((sale) => sale.items.length);
    const categoryIncome = { PRODUCT: 0, SERVICE: 0, UNKNOWN: 0 };
    for (const sale of allSales.filter((s) => s.soldAt >= ranges.month)) {
      const weights = { PRODUCT: 0, SERVICE: 0, UNKNOWN: 0 };
      for (const item of sale.items) {
        const candidate = item.itemType ?? item.product?.type;
        const type = candidate === "PRODUCT" || candidate === "SERVICE" ? candidate : "UNKNOWN";
        weights[type] += toCents(Number(item.lineTotal));
      }
      const parts = splitIncome(toCents(Number(sale.total)), weights);
      for (const type of ["PRODUCT", "SERVICE", "UNKNOWN"] as const) categoryIncome[type] += parts[type];
    }
    const incomeByType = (["PRODUCT", "SERVICE", "UNKNOWN"] as const).map((type) => ({ type, income: fromCents(categoryIncome[type]) }));
    const sumSince = (date: Date) => sales.filter((sale) => sale.soldAt >= date).reduce((sum, sale) => sum + Number(sale.total), 0);
    const countSince = (date: Date) => sales.filter((sale) => sale.soldAt >= date).length;
    const monthly = Array.from({ length: 12 }, (_, index) => ({ key: `${ranges.current.year}-${String(index + 1).padStart(2, "0")}`, month: monthNames[index], sales: 0, transactions: 0 }));
    for (const sale of sales) {
      const bucket = monthly.find((item) => item.key === monthKey(sale.soldAt, business.timezone));
      if (bucket) { bucket.sales += Number(sale.total); bucket.transactions += 1; }
    }
    const productSales = new Map<string, { id: string; name: string; quantity: number; revenue: number }>();
    const customerSales = new Map<string, { id: string; name: string; count: number; total: number }>();
    for (const sale of sales) {
      for (const item of sale.items) {
        const key = item.variantId ?? item.productId ?? item.sku; const current = productSales.get(key) ?? { id: key, name: item.productName, quantity: 0, revenue: 0 };
        current.quantity += Number(item.quantity); current.revenue += Number(item.lineTotal); productSales.set(key, current);
      }
      if (sale.customer) {
        const current = customerSales.get(sale.customer.id) ?? { ...sale.customer, count: 0, total: 0 };
        current.count += 1; current.total += Number(sale.total); customerSales.set(sale.customer.id, current);
      }
    }
    const monthSales = sales.filter((sale) => sale.soldAt >= ranges.month);
    const productCosts = monthSales.reduce((sum, sale) => sum + sale.items.reduce((itemSum, item) => itemSum + Number(item.unitCost) * Number(item.quantity), 0), 0);
    const inputCosts = monthSales.reduce((sum, sale) => sum + sale.items.reduce((itemSum, item) => itemSum + item.inputConsumptions.reduce((inputSum, consumption) => inputSum + Number(consumption.totalCost), 0), 0), 0);
    const operatingExpenses = expenses.reduce((sum, expense) => sum + Number(expense.amount), 0);
    const monthIncome = sumSince(ranges.month);
    const inventoryProducts = products.filter((product) => product.type === "PRODUCT").flatMap((product) => product.productVariants.length ? product.productVariants.map((variant) => ({ id: variant.id, name: variant.name ? `${product.name} · ${variant.name}` : product.name, sku: variant.sku, stock: variant.stock, minStock: variant.minStock, cost: variant.cost ?? product.cost, trackStock: variant.trackStock })) : [product]).filter((product) => product.trackStock);
    const inventoryInputs = products.filter((product) => product.type === "INPUT" && product.trackStock);
    const lowStock = inventoryProducts.filter((product) => Number(product.stock) <= Number(product.minStock)).sort((a, b) => Number(a.stock) - Number(b.stock)).slice(0, 8);
    const lowInputs = inventoryInputs.filter((product) => Number(product.stock) <= Number(product.minStock)).sort((a, b) => Number(a.stock) - Number(b.stock)).slice(0, 8);
    const slowMoving = inventoryProducts.map((product) => ({ id: product.id, name: product.name, sku: product.sku, stock: Number(product.stock), sold: productSales.get(product.id)?.quantity ?? 0 })).filter((product) => product.stock > 0).sort((a, b) => a.sold - b.sold).slice(0, 6);
    return NextResponse.json({
      business: { name: business.name, currency: business.currency, timezone: business.timezone, businessMode: business.businessMode },
      incomeByType,
      metrics: { today: sumSince(ranges.day), week: sumSince(ranges.week), month: monthIncome, year: sumSince(ranges.year), todayTransactions: countSince(ranges.day), monthTransactions: countSince(ranges.month), customers, products: products.filter((product) => product.type !== "INPUT").length, inputs: inventoryInputs.length, inventoryUnits: [...inventoryProducts, ...inventoryInputs].reduce((sum, product) => sum + Number(product.stock), 0), inventoryValue: [...inventoryProducts, ...inventoryInputs].reduce((sum, product) => sum + Number(product.stock) * Number(product.cost), 0), income: monthIncome, productCosts, inputCosts, expenses: operatingExpenses, estimatedProfit: monthIncome - productCosts - inputCosts - operatingExpenses },
      monthly: monthly.map((item) => ({ month: item.month, sales: item.sales, transactions: item.transactions })),
      lowStock: lowStock.map((product) => ({ id: product.id, name: product.name, sku: product.sku, stock: Number(product.stock), minStock: Number(product.minStock) })),
      lowInputs: lowInputs.map((product) => ({ id: product.id, name: product.name, sku: product.sku, stock: Number(product.stock), minStock: Number(product.minStock), unit: product.unit })),
      topProducts: [...productSales.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 6),
      slowMoving,
      frequentCustomers: [...customerSales.values()].sort((a, b) => b.total - a.total).slice(0, 6),
    });
  } catch (error) { return apiError(error); }
}

export const GET = withAuthorization("/api/dashboard", "GET", handleGET);
