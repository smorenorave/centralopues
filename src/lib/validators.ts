import { z } from "zod";
import { hasPackageContents } from "./package-rules";

const optionalText = (max: number) => z.string().trim().max(max).optional().nullable().transform((value) => value || null);

export const loginSchema = z.object({
  email: z.email().transform((value) => value.trim().toLowerCase()),
  password: z.string().min(8).max(128),
});

export const registerSchema = z.object({
  businessName: z.string().trim().min(2).max(120),
  ownerName: z.string().trim().min(2).max(120),
  email: z.email().transform((value) => value.trim().toLowerCase()),
  phone: optionalText(30),
  password: z.string().min(8).max(128),
});

export const platformLoginSchema = loginSchema;

export const adminBusinessUpdateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: optionalText(30),
  address: optionalText(200),
  taxId: optionalText(50),
  currency: z.string().trim().length(3).transform((value) => value.toUpperCase()),
  timezone: z.string().trim().min(3).max(80),
  status: z.enum(["ACTIVE", "SUSPENDED", "CANCELLED"]),
  supportNotes: optionalText(2000),
  suspensionReason: optionalText(500),
  planCode: z.string().trim().min(1).max(40),
  subscriptionStatus: z.enum(["TRIAL", "ACTIVE", "PAST_DUE", "CANCELLED", "EXPIRED"]),
  subscriptionEndsAt: z.union([z.iso.datetime(), z.literal(""), z.null()]).optional().transform((value) => value ? new Date(value) : null),
  autoRenew: z.boolean().default(false),
});

export const adminBusinessDeleteSchema = z.object({
  confirmationName: z.string().trim().min(2).max(120),
});

export const adminBusinessLifecycleSchema = z.object({
  action: z.enum(["RESTORE", "PURGE"]),
  confirmationName: z.string().trim().min(2).max(120),
});

export const adminUserUpdateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.email().transform((value) => value.trim().toLowerCase()),
  phone: optionalText(30),
  role: z.enum(["ADMIN", "STAFF"]),
  active: z.boolean(),
  temporaryPassword: z.union([z.string().min(8).max(128), z.literal(""), z.null()]).optional().transform((value) => value || null),
});

export const supportAccessSchema = z.object({
  reason: z.string().trim().min(8).max(500),
});

export const businessSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: optionalText(30),
  address: optionalText(200),
  taxId: optionalText(50),
  currency: z.string().trim().min(3).max(3).transform((value) => value.toUpperCase()),
  timezone: z.string().trim().min(3).max(80),
  appointmentsEnabled: z.boolean().optional(),
  businessMode: z.enum(["PRODUCTS", "SERVICES", "BOTH"]).optional(),
  logoSize: z.number().int().min(28).max(88).optional(),
  appearance: z.object({
    primary: z.string().regex(/^#[0-9a-fA-F]{6}$/), secondary: z.string().regex(/^#[0-9a-fA-F]{6}$/), background: z.string().regex(/^#[0-9a-fA-F]{6}$/), buttons: z.string().regex(/^#[0-9a-fA-F]{6}$/), menu: z.string().regex(/^#[0-9a-fA-F]{6}$/), headings: z.string().regex(/^#[0-9a-fA-F]{6}$/), highlights: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  }).optional(),
});

export const credentialsSchema = z.object({
  email: z.email("Escribe un correo válido.").transform((value) => value.trim().toLowerCase()),
  currentPassword: z.string().min(1, "Escribe tu contraseña actual.").max(128),
  newPassword: z.union([z.string().min(12, "La nueva contraseña debe tener al menos 12 caracteres.").max(128), z.literal("")]).default(""),
  confirmPassword: z.string().max(128).default(""),
}).superRefine((value, context) => {
  if (value.newPassword !== value.confirmPassword) context.addIssue({ code: "custom", path: ["confirmPassword"], message: "La confirmación no coincide con la nueva contraseña." });
  if (value.newPassword && value.newPassword === value.currentPassword) context.addIssue({ code: "custom", path: ["newPassword"], message: "La nueva contraseña debe ser diferente de la actual." });
});

export const recoveryRequestSchema = z.object({
  identifier: z.string().trim().min(3, "Escribe tu correo o teléfono.").max(160),
});

export const recoveryCodeSchema = z.object({
  identifier: z.string().trim().min(3, "Escribe tu correo o teléfono.").max(160),
  code: z.string().trim().min(8, "Escribe el código de recuperación.").max(20),
});

export const resetPasswordSchema = z.object({
  verificationToken: z.string().min(20, "Vuelve a validar tu código de recuperación."),
  password: z.string().min(12, "La nueva contraseña debe tener al menos 12 caracteres.").max(128),
  confirmPassword: z.string().max(128),
}).superRefine((value, context) => {
  if (value.password !== value.confirmPassword) context.addIssue({ code: "custom", path: ["confirmPassword"], message: "La confirmación no coincide con la nueva contraseña." });
});

export const productSchema = z.object({
  name: z.string().trim().min(2).max(120),
  type: z.enum(["PRODUCT", "SERVICE", "INPUT"]).default("PRODUCT"),
  category: optionalText(80),
  brand: optionalText(80),
  barcode: optionalText(80),
  description: optionalText(280),
  features: optionalText(2000),
  unit: z.string().trim().min(1).max(30).default("unidad"),
  cost: z.coerce.number().min(0).max(999999999),
  price: z.coerce.number().min(0).max(999999999),
  taxRate: z.coerce.number().min(0).max(100).default(0),
  weight: z.coerce.number().min(0).max(999999999).optional().nullable(),
  stock: z.coerce.number().min(0).max(999999999).default(0),
  minStock: z.coerce.number().min(0).max(999999999).default(0),
  trackStock: z.boolean().default(true),
  showInCatalog: z.boolean().default(true),
  showInSales: z.boolean().default(true),
  inputs: z.array(z.object({
    inputId: z.string().min(1),
    quantity: z.coerce.number().positive().max(999999999),
  })).max(100).default([]),
});

export const productVariantSchema = z.object({
  name: optionalText(120),
  barcode: optionalText(80),
  attributes: z.array(z.object({ name: z.string().trim().min(1).max(60), value: z.string().trim().min(1).max(100) })).max(12).default([]),
  description: optionalText(280),
  cost: z.coerce.number().min(0).max(999999999).optional().nullable(),
  price: z.coerce.number().min(0).max(999999999).optional().nullable(),
  taxRate: z.coerce.number().min(0).max(100).optional().nullable(),
  weight: z.coerce.number().min(0).max(999999999).optional().nullable(),
  stock: z.coerce.number().min(0).max(999999999).default(0),
  minStock: z.coerce.number().min(0).max(999999999).default(0),
  trackStock: z.boolean().default(true),
  active: z.boolean().default(true),
  inheritInputs: z.boolean().default(true),
  inputs: z.array(z.object({ inputId: z.string().min(1), quantity: z.coerce.number().positive().max(999999999) })).max(100).default([]),
}).superRefine((value, context) => {
  if (!value.name && !value.attributes.length) context.addIssue({ code: "custom", path: ["name"], message: "Escribe un nombre cuando la variante no tenga atributos." });
});

export const customerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: optionalText(30),
  email: z.union([z.email(), z.literal(""), z.null()]).optional().transform((value) => value || null),
  document: optionalText(40),
  notes: optionalText(800),
});

export const supplierSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: optionalText(30),
  email: z.union([z.email(), z.literal(""), z.null()]).optional().transform((value) => value || null),
  notes: optionalText(800),
  productIds: z.array(z.string()).max(500).default([]),
});

export const inventoryMovementSchema = z.object({
  productId: z.string().min(1),
  variantId: z.string().min(1).optional().nullable(),
  type: z.enum(["IN", "OUT", "ADJUSTMENT"]),
  quantity: z.coerce.number().positive().max(999999999),
  supplierId: z.string().optional().nullable(),
  unitCost: z.coerce.number().min(0).max(999999999).optional().nullable(),
  note: optionalText(300),
});

export const expenseSchema = z.object({
  category: z.string().trim().min(2).max(80),
  description: z.string().trim().min(2).max(200),
  amount: z.coerce.number().positive().max(999999999999),
  spentAt: z.coerce.date(),
  supplierId: z.string().optional().nullable().transform((value) => value || null),
  paymentMethod: z.enum(["CASH", "TRANSFER", "CARD", "CREDIT", "OTHER"]),
  recurring: z.boolean().default(false),
  recurrence: optionalText(30),
  notes: optionalText(800),
});

export const saleSchema = z.object({
  initialPayment: z.object({ amount: z.number().positive().multipleOf(0.01), paymentMethod: z.enum(["CASH", "TRANSFER", "CARD", "OTHER"]) }).optional(),
  customerId: z.string().optional().nullable(),
  paymentMethod: z.enum(["CASH", "TRANSFER", "CARD", "CREDIT", "OTHER"]),
  paymentReference: optionalText(120),
  discount: z.coerce.number().min(0).max(999999999).default(0),
  cashReceived: z.coerce.number().min(0).max(999999999999).optional().nullable(),
  notes: optionalText(500),
  items: z.array(z.object({
    productId: z.string().min(1).optional().nullable(),
    variantId: z.string().min(1).optional().nullable(),
    comboId: z.string().min(1).optional().nullable(),
    freeSale: z.object({ concept: z.string().trim().min(1).max(191), value: z.number().finite().min(0.01).max(999999999), type: z.enum(["PRODUCT", "SERVICE"]).optional() }).optional(),
    quantity: z.coerce.number().positive().max(999999),
    unitPrice: z.coerce.number().min(0).max(999999999).optional(),
    discount: z.coerce.number().min(0).max(999999999).default(0),
  }).superRefine((item, context) => {
    if (Number(!!item.productId) + Number(!!item.comboId) + Number(!!item.freeSale) !== 1) context.addIssue({ code: "custom", message: "Cada línea debe indicar un producto, un combo o una venta libre." });
    if (item.variantId && !item.productId) context.addIssue({ code: "custom", message: "La variante debe indicar su producto." });
  })).min(1).max(200),
});

const optionalDateTime = z.union([z.iso.datetime(), z.literal(""), z.null()]).optional().transform((value) => value ? new Date(value) : null);

export const promotionSchema = z.object({
  name: z.string().trim().min(2).max(120),
  type: z.enum(["FIXED_PRICE", "PERCENTAGE"]),
  fixedPrice: z.coerce.number().positive().max(999999999).optional().nullable(),
  discountPercent: z.coerce.number().positive().max(100).optional().nullable(),
  startsAt: optionalDateTime,
  endsAt: optionalDateTime,
  active: z.boolean().default(true),
  applyToChildren: z.boolean().default(false),
  productIds: z.array(z.string().min(1)).max(500).default([]),
  variantIds: z.array(z.string().min(1)).max(1000).default([]),
}).superRefine((value, context) => {
  if (!value.productIds.length && !value.variantIds.length) context.addIssue({ code: "custom", path: ["productIds"], message: "Selecciona al menos un producto o una variante." });
  if (value.type === "FIXED_PRICE" && value.fixedPrice == null) context.addIssue({ code: "custom", path: ["fixedPrice"], message: "Indica el precio promocional." });
  if (value.type === "PERCENTAGE" && value.discountPercent == null) context.addIssue({ code: "custom", path: ["discountPercent"], message: "Indica el porcentaje de descuento." });
  if (value.startsAt && value.endsAt && value.endsAt <= value.startsAt) context.addIssue({ code: "custom", path: ["endsAt"], message: "La fecha final debe ser posterior a la inicial." });
});

export const comboSchema = z.object({
  sessionPack: z.boolean().default(false),
  name: z.string().trim().min(2).max(120),
  description: optionalText(500),
  price: z.coerce.number().positive().max(999999999),
  active: z.boolean().default(true),
  startsAt: optionalDateTime,
  endsAt: optionalDateTime,
  items: z.array(z.object({ productId: z.string().min(1), variantId: z.string().min(1).optional().nullable(), quantity: z.coerce.number().positive().max(999999) })).min(1).max(100),
}).superRefine((value, context) => {
  if (!hasPackageContents(value.items)) context.addIssue({ code: "custom", path: ["items"], message: "Incluye dos referencias o al menos dos unidades de una misma referencia." });
  if (new Set(value.items.map((item) => `${item.productId}:${item.variantId ?? ""}`)).size !== value.items.length) context.addIssue({ code: "custom", path: ["items"], message: "Una misma referencia no puede repetirse dentro del combo." });
  if (value.startsAt && value.endsAt && value.endsAt <= value.startsAt) context.addIssue({ code: "custom", path: ["endsAt"], message: "La fecha final debe ser posterior a la inicial." });
});

export const comboBulkSchema = z.object({ combos: z.array(comboSchema).min(1).max(200) });

export const saleUpdateSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("UPDATE"), customerId: z.string().optional().nullable(), paymentMethod: z.enum(["CASH", "TRANSFER", "CARD", "CREDIT", "OTHER"]), notes: optionalText(500) }),
  z.object({ action: z.literal("VOID"), reason: z.string().trim().min(3).max(300) }),
]);
