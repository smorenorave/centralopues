// Shared vocabulary only. Decisions and data access are enforced on the server.

export const modules = {

  appointments: "Calendario operativo", customers: "Clientes básicos", catalog: "Catálogo, servicios, precios y costos",

  sales: "Ventas y pagos", expenses: "Gastos", inventory: "Inventario y costos", suppliers: "Proveedores",

  reports: "Reportes financieros", settings: "Configuración", landing: "Página comercial",

} as const;

export const permissionCatalog = [

  ...Object.entries(modules).flatMap(([module, label]) => (module==="reports"?["read"]:module==="settings"?["read","update"]:["read", "create", "update", "delete"]).map(action => ({ key: `${module}.${action}`, label: `${label}: ${{read:"consultar",create:"crear",update:"editar",delete:"eliminar/archivar"}[action]}` }))),

  {key:"appointments.reschedule",label:"Calendario: reprogramar"}, {key:"appointments.cancel",label:"Calendario: cancelar"},

  {key:"appointments.name",label:"Calendario: ver nombre del cliente"}, {key:"appointments.phone",label:"Calendario: ver teléfono"},

  {key:"appointments.notes.read",label:"Calendario: leer notas operativas"}, {key:"appointments.notes.update",label:"Calendario: editar notas operativas"},

  {key:"appointments.customers.search",label:"Calendario: buscar clientes por nombre"},

  {key:"appointments.customers.create",label:"Calendario: crear cliente básico"},

  {key:"appointments.occupied.read",label:"Calendario: ver horarios ocupados de otros usuarios sin datos privados"},
  {key:"appointments.service.detail",label:"Calendario: especificar el motivo de la valoración al crear una cita"},
  {key:"appointments.price.override",label:"Calendario: cambiar precio solo al crear una cita"},

  {key:"appointments.duration.override",label:"Calendario: cambiar duración solo al crear una cita"},

  {key:"audit.read",label:"Consultar auditoría del negocio"},

] as const;

export const permissionKeys = new Set<string>(permissionCatalog.map(p=>p.key));

export type Access = { allowedServiceIds?:string[]|null; role: string; permissions?: string[]; appointmentScope?: string };

export function can(access: Access, permission: string) {

  if(access.role === "ADMIN") return true;

  if(access.appointmentScope === "OWN" && !/^(appointments|customers)\./.test(permission)) return false;

  return !!access.permissions?.includes(permission);

}

export const ownAgendaPermissions = ["appointments.read","appointments.create","appointments.update","appointments.reschedule","appointments.cancel","appointments.delete","appointments.name","appointments.phone","appointments.notes.read","appointments.notes.update","appointments.customers.search","appointments.customers.create","customers.read","customers.create","customers.update"];

export function effectivePermissions(roles: string[][], overrides: Record<string, "ALLOW"|"DENY">) {

  const result = new Set(roles.flat().filter(p=>permissionKeys.has(p)));

  for(const [key,effect] of Object.entries(overrides)) { if(!permissionKeys.has(key)) continue; if(effect === "DENY") result.delete(key); else if(effect === "ALLOW") result.add(key); }

  return [...result].sort();

}

export const profileTemplates: Record<string, {name:string; permissions:string[]}> = {

  ASSISTANT: {name:"Asistente de agenda",permissions:["appointments.read","appointments.create","appointments.update","appointments.reschedule","appointments.name","appointments.customers.search"]},

  RECEPTION: {name:"Recepcionista",permissions:["appointments.read","appointments.create","appointments.update","appointments.reschedule","appointments.name","appointments.phone","appointments.customers.search","appointments.customers.create","customers.read","customers.create","customers.update"]},

  READER: {name:"Solo lectura de agenda",permissions:["appointments.read","appointments.name"]},

  MANAGER: {name:"Gerente de reportes",permissions:["reports.read"]},

  PROFESSIONAL: {name:"Profesional (agenda asignada)",permissions:["appointments.read","appointments.name","appointments.notes.read"]},

};

export const pagePermissions: Record<string,string> = {

  dashboard:"reports.read", citas:"appointments.read", clientes:"customers.read", productos:"catalog.read", servicios:"catalog.read", insumos:"catalog.read", catalogo:"catalog.read", promociones:"catalog.read",

  ventas:"sales.read", gastos:"expenses.read", inventario:"catalog.read", proveedores:"suppliers.read", reportes:"reports.read", configuracion:"settings.read", "landing-page":"landing.read", importar:"ADMIN", actividad:"audit.read",

  caja:"ADMIN", conciliacion:"ADMIN", documentos:"ADMIN", usuarios:"ADMIN",

};

export function canVisit(access:Access,path:string) {

 const permission=pagePermissions[path.split("/").filter(Boolean)[0]];

 if(!permission || !(permission==="ADMIN" ? access.role==="ADMIN" : can(access,permission))) return false;

 if(path==="/ventas/nueva") return can(access,"sales.create");

 if(["/productos/nuevo","/insumos/nuevo"].includes(path)) return can(access,"catalog.create");

 return true;

}

export function homePath(access:Access) { return Object.keys(pagePermissions).map(p=>`/${p}`).find(p=>canVisit(access,p)) ?? "/sin-acceso"; }



export const protectedRoutes = new Set<string>([

  "/api/access",

  "/api/account/credentials",

  "/api/activity",

  "/api/appointments",

  "/api/appointments/[id]",

  "/api/appointments/[id]/billing",

  "/api/appointments/batch",

  "/api/appointments/bond-reservations",

  "/api/appointments/settings",

  "/api/bank-statements",

  "/api/bank-statements/[id]",

  "/api/bank-statements/[id]/export",

  "/api/business",

  "/api/business/logo",

  "/api/calendar",

  "/api/calendar/availability",

  "/api/calendar/customers",

  "/api/cash",

  "/api/catalog/pdf",

  "/api/clinical",

  "/api/clinical/photos",

  "/api/clinical/retention",

  "/api/combos",

  "/api/combos/[id]",

  "/api/combos/[id]/image",

  "/api/combos/bulk",

  "/api/customers",

  "/api/customers/[id]",

  "/api/customers/[id]/appointments",

  "/api/dashboard",

  "/api/expenses",

  "/api/expenses/[id]",

  "/api/imports/[id]/confirm",

  "/api/imports/preview",

  "/api/imports/template",

  "/api/inventory/movements",

  "/api/jobs/[id]",

  "/api/jobs/[id]/download",

  "/api/landing",

  "/api/landing/appearance",

  "/api/landing/availability",

  "/api/landing/products/[id]",

  "/api/landing/products/[id]/images",

  "/api/landing/products/[id]/images/[imageId]",

  "/api/me",

  "/api/products",

  "/api/products/[id]",

  "/api/products/[id]/image",

  "/api/products/[id]/variants",

  "/api/products/[id]/variants/[variantId]",

  "/api/products/[id]/variants/[variantId]/image",

  "/api/promotions",

  "/api/promotions/[id]",

  "/api/sales",

  "/api/sales/[id]",

  "/api/sales/[id]/payments",

  "/api/suppliers",

  "/api/suppliers/[id]"

]);



// Explicit route inventory; unknown endpoints fail closed, including for administrators.

export function routePermissions(path:string,method:string):string[]|null {

  if(!protectedRoutes.has(path)) return null;

  const part=path.split("/").filter(Boolean).slice(1);

  const root=part[0];

  if(root==="me" || root==="account" || root==="jobs") return [];

  if(root==="access") return ["ADMIN"];

  if(root==="calendar") return ["appointments.read"];

  if(["appointments","clinical","bank-statements","cash"].includes(root)) return ["ADMIN"];

  if(root==="business" && part[1]==="logo" && method==="GET") return [];

  if(root==="business" && method!=="GET") return ["settings.read","settings.update"];

  if(root==="activity") return ["audit.read"];

  if(root==="customers" && part.length>2) return ["ADMIN"];

  // Import jobs may change several modules, and existing commercial exports carry

  // broader data than one module. Keep them explicitly administrative.

  if(root==="imports" || root==="catalog") return ["ADMIN"];

  const mapping:Record<string,string>={dashboard:"reports",business:"settings",customers:"customers",products:"catalog",combos:"catalog",promotions:"catalog",catalog:"catalog",sales:"sales",expenses:"expenses",inventory:"inventory",suppliers:"suppliers",landing:"landing",imports:"imports"};

  const permissionModule=mapping[root]; if(!permissionModule) return null;

  const action=method==="GET"?"read":method==="DELETE"?"delete":method==="POST"?"create":"update";

  return [`${permissionModule}.${action}`, ...(method==="GET"?[]:[`${permissionModule}.read`])];

}


export function serviceAllowed(access:Access,id:string){return access.role==="ADMIN"||access.allowedServiceIds==null||access.allowedServiceIds.includes(id);}
export function serviceFilter(access:Access){return access.role==="ADMIN"||access.allowedServiceIds==null?{}:{id:{in:access.allowedServiceIds}};}
