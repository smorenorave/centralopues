import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError } from "@/lib/errors";
import { businessRanges, monthKey } from "@/lib/dates";

const monthNames = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

export async function GET() {
  try {
    const session = await requireSession();
    const business = await db.business.findUniqueOrThrow({ where: { id: session.businessId } });
    const ranges = businessRanges(new Date(), business.timezone);
    const [sales, products, customers, expenses] = await Promise.all([
      db.sale.findMany({ where: { businessId: session.businessId, status: "COMPLETED", soldAt: { gte: ranges.year } }, include: { items: { include: { inputConsumptions: true } }, customer: { select: { id: true, name: true } } }, orderBy: { soldAt: "asc" } }),
      db.product.findMany({ where: { businessId: session.businessId, active: true }, include: { productVariants: { where: { active: true }, select: { id: true, name: true, sku: true, stock: true, minStock: true, cost: true, trackStock: true } } } }),
      db.customer.count({ where: { businessId: session.businessId, active: true } }),
      db.expense.findMany({ where: { businessId: session.businessId, active: true, spentAt: { gte: ranges.month } }, select: { amount: true } }),
    ]);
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
      business: { name: business.name, currency: business.currency, timezone: business.timezone },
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
