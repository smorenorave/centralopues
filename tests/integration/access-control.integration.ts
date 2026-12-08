import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { db } from "../../src/lib/db";
import { createSessionToken, SESSION_COOKIE } from "../../src/lib/session-token";
import { profileTemplates, ownAgendaPermissions } from "../../src/lib/access-policy";

// Requires the migrated local database and a running isolated Next validation server.
const base=process.env.ACCESS_TEST_URL??"http://localhost:3107";
if(!["localhost","127.0.0.1"].includes(new URL(base).hostname))throw new Error("Estas pruebas solo se ejecutan contra un servidor local.");
const ids:string[]=[];const prefix=`access-test-${crypto.randomUUID()}`;
async function cookie(user:{id:string;businessId:string;name:string;role:string}) {
 const sessionId=crypto.randomUUID();
 await db.userSession.create({data:{id:sessionId,userId:user.id,businessId:user.businessId,expiresAt:new Date(Date.now()+3600000)}});
 return `${SESSION_COOKIE}=${await createSessionToken({sessionId,userId:user.id,businessId:user.businessId,name:user.name,role:user.role})}`;
}
async function request(path:string,token:string,method="GET",body?:unknown,headers?:Record<string,string>){
 return fetch(base+path,{method,redirect:"manual",headers:{cookie:token,...(body===undefined?{}:{"Content-Type":"application/json"}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
}
async function ok(response:Response,status=200){const body=await response.json();assert.equal(response.status,status,JSON.stringify(body));return body;}
async function main(){
 const platformBefore=await db.platformAdmin.findMany({select:{id:true,role:true,active:true},orderBy:{id:"asc"}});
 const business=await db.business.create({data:{name:prefix,businessMode:"SERVICES",timezone:"America/Bogota"}});ids.push(business.id);
 const other=await db.business.create({data:{name:prefix+"-other",businessMode:"SERVICES"}});ids.push(other.id);
 const password=`Test-${crypto.randomUUID()}!`,passwordHash=await bcrypt.hash(password,12);
 const admin=await db.user.create({data:{businessId:business.id,name:"Test admin",email:prefix+"@example.test",passwordHash,role:"ADMIN"}});
 const adminCookie=await cookie(admin);
 await db.scheduleSettings.create({data:{businessId:business.id,spaces:2,hoursJson:JSON.stringify(Array.from({length:7},(_,day)=>({day,start:"08:00",end:"18:00"})))}});
 const product=await db.product.create({data:{businessId:business.id,sku:"secret-service",name:"SERVICIO_PRIVADO",type:"SERVICE",price:123456,cost:98765}});
 const customer=await db.customer.create({data:{businessId:business.id,name:"Cliente Agenda",phone:"555123456",email:"private@example.test",notes:"NOTA_PRIVADA",document:"DOCUMENTO_PRIVADO"}});
 const outsideCustomer=await db.customer.create({data:{businessId:other.id,name:"OTRO_NEGOCIO"}});
 await ok(await request("/api/access",adminCookie,"POST",{action:"seedProfiles"}));
 let access=await ok(await request("/api/access",adminCookie));
 const role=access.roles.find((r:{name:string})=>r.name===profileTemplates.ASSISTANT.name);
 const staffData={name:"Asistente",email:prefix+"-staff@example.test",password,role:"STAFF",active:true,roleIds:[role.id],overrides:{},appointmentScope:"BUSINESS"};
 await ok(await request("/api/access",adminCookie,"POST",{action:"user",user:staffData}));
 const staff=await db.user.findUniqueOrThrow({where:{email:staffData.email}});
 let staffCookie=await cookie(staff);
 await ok(await request("/api/access",adminCookie,"POST",{action:"templates",name:"Reserva operativa",productId:product.id,durationMinutes:30,active:true}));
 const range="?start=2031-01-06T00:00:00Z&end=2031-01-08T00:00:00Z";
 const meta=await ok(await request("/api/calendar"+range,staffCookie));assert.ok(meta.templates.length);
 assert.ok(!JSON.stringify(meta).includes("SERVICIO_PRIVADO"));assert.ok(!JSON.stringify(meta).includes(product.id));
 console.log("OK: perfiles, creación de usuarios y plantilla operativa");
 for(const path of ["/api/products","/api/dashboard","/api/business","/api/access","/api/activity","/api/appointments","/api/appointments/settings","/api/appointments/batch","/api/customers","/api/sales","/api/expenses","/api/clinical","/api/cash","/api/jobs/fake/download"]){
  const r=await request(path,staffCookie,path.endsWith("/batch")?"POST":"GET",path.endsWith("/batch")?{}:undefined);assert.equal(r.status,path.includes("/jobs/")?404:403,path);
 }
 assert.equal((await request("/api/admin/businesses",staffCookie)).status,401,"Cookie de negocio no autoriza plataforma");
 assert.equal((await request("/api/products",staffCookie,"POST",{name:"hack"})).status,403);
 assert.equal((await request("/api/calendar"+range,"", "GET")).status,401);
 assert.equal((await request("/api/calendar",staffCookie,"POST",{}, {origin:"https://attacker.example"})).status,403);
 console.log("OK: rutas directas, API comerciales, SuperAdmin y origen cruzado bloqueados");
 const body={customerId:customer.id,templateId:meta.templates[0].id,localStart:"2031-01-06T10:00",requestKey:crypto.randomUUID()};
 let appointment=await ok(await request("/api/calendar",staffCookie,"POST",body),201);
 const replay=await ok(await request("/api/calendar",staffCookie,"POST",body),201);assert.equal(replay.id,appointment.id);
 for(const value of [appointment,await ok(await request("/api/calendar"+range,staffCookie))]){
  const serialized=JSON.stringify(value);for(const secret of ["total","price","saleId","originalPrice","NOTA_PRIVADA","DOCUMENTO_PRIVADO","private@example.test","555123456","SERVICIO_PRIVADO"])assert.ok(!serialized.includes(secret),secret);
 }
 assert.equal((await request(`/api/appointments/${appointment.id}/billing`,staffCookie)).status,403);
 assert.equal((await request("/api/calendar",staffCookie,"PATCH",{id:appointment.id,version:appointment.version,action:"cancel"})).status,403);
 assert.equal((await request("/api/calendar",staffCookie,"PATCH",{id:appointment.id,version:appointment.version,action:"update",notes:"no autorizado"})).status,403);
 assert.equal((await request("/api/calendar",staffCookie,"POST",{...body,requestKey:crypto.randomUUID(),total:1})).status,422);
 assert.equal((await request("/api/calendar",staffCookie,"POST",{...body,requestKey:crypto.randomUUID(),customerId:outsideCustomer.id})).status,422);
 assert.equal((await request("/api/calendar",staffCookie,"PATCH",{id:"other-tenant",version:1,action:"reschedule",localStart:"2031-01-06T12:00"})).status,404);
 const before=await db.appointment.findUniqueOrThrow({where:{id:appointment.id}});
 appointment=await ok(await request("/api/calendar",staffCookie,"PATCH",{id:appointment.id,version:appointment.version,action:"reschedule",localStart:"2031-01-06T11:00"}));
 const after=await db.appointment.findUniqueOrThrow({where:{id:appointment.id}});assert.equal(String(before.total),String(after.total));
 assert.equal((await request("/api/calendar",staffCookie,"PATCH",{id:appointment.id,version:before.version,action:"reschedule",localStart:"2031-01-06T12:00"})).status,409);
 console.log("OK: agenda sin precios, notas privadas ni teléfonos; cancelación separada, aislamiento y concurrencia de versiones");
 const forged=await createSessionToken({sessionId:(await db.userSession.findFirstOrThrow({where:{userId:staff.id,revokedAt:null}})).id,userId:staff.id,businessId:business.id,name:staff.name,role:"ADMIN"});
 assert.equal((await request("/api/access",`${SESSION_COOKIE}=${forged}`)).status,403,"El servidor no confía en el rol del JWT");
 await ok(await request("/api/access",adminCookie,"POST",{action:"user",user:{...staffData,id:staff.id,password:undefined,overrides:{"appointments.cancel":"ALLOW","appointments.phone":"ALLOW"}}}));
 assert.equal((await request("/api/calendar"+range,staffCookie)).status,401,"Modificar permisos revoca sesión abierta");
 staffCookie=await cookie(staff);
 const now=await ok(await request("/api/calendar"+range,staffCookie));assert.equal(now.appointments[0].customer.phone,"555123456");
 appointment=await ok(await request("/api/calendar",staffCookie,"PATCH",{id:appointment.id,version:appointment.version,action:"cancel"}));assert.equal(appointment.status,"CANCELLED");
 await ok(await request("/api/access",adminCookie,"POST",{action:"user",user:{...staffData,id:staff.id,password:undefined,overrides:{"appointments.read":"DENY"}}}));
 staffCookie=await cookie(staff);assert.equal((await request("/api/calendar"+range,staffCookie)).status,403,"DENY vence permiso heredado");
 await ok(await request("/api/access",adminCookie,"POST",{action:"user",user:{...staffData,id:staff.id,password:undefined,appointmentScope:"ASSIGNED"}}));
 staffCookie=await cookie(staff);assert.equal((await ok(await request("/api/calendar"+range,staffCookie))).appointments.length,0);
 assert.equal((await request("/api/calendar",staffCookie,"PATCH",{id:appointment.id,version:appointment.version,action:"reschedule",localStart:"2031-01-06T12:00"})).status,404);
 console.log("OK: permisos por campo, denegación individual y alcance por asignación");
 assert.equal((await request("/api/access",adminCookie,"POST",{action:"user",user:{id:admin.id,name:admin.name,email:admin.email,role:"STAFF",active:false,roleIds:[],overrides:{},appointmentScope:"BUSINESS"}})).status,409);
 const otherRole=await db.accessRole.create({data:{businessId:other.id,name:"Ajeno",permissionsJson:"[]"}});
 assert.equal((await request("/api/access",adminCookie,"POST",{action:"user",user:{...staffData,id:staff.id,password:undefined,roleIds:[otherRole.id]}})).status,422);
 await ok(await request("/api/auth/logout",staffCookie,"POST"));assert.equal((await request("/api/me",staffCookie)).status,401);
 const login=await request("/api/auth/login","","POST",{email:staffData.email,password},{origin:process.env.APP_ORIGIN || new URL(base).origin,"sec-fetch-site":"same-origin"});assert.equal(login.status,200);assert.ok(login.headers.get("set-cookie")?.includes("HttpOnly"));
 const noSessionToken=await createSessionToken({userId:staff.id,businessId:business.id,name:staff.name,role:"STAFF"});assert.equal((await request("/api/me",`${SESSION_COOKIE}=${noSessionToken}`)).status,401);
 assert.ok(await db.auditLog.count({where:{businessId:business.id,action:"ACCESS_DENIED"}}));
 assert.deepEqual(await db.platformAdmin.findMany({select:{id:true,role:true,active:true},orderBy:{id:"asc"}}),platformBefore);
 access=await ok(await request("/api/access",adminCookie));assert.ok(!JSON.stringify(access).includes(passwordHash));
 console.log("OK: último administrador protegido, roles entre negocios rechazados, logout y login seguros, SuperAdmin intacto");
 await ok(await request("/api/access",adminCookie,"POST",{action:"user",user:{...staffData,id:staff.id,password:undefined,roleIds:[],appointmentScope:"OWN",overrides:Object.fromEntries([...ownAgendaPermissions,"customers.delete","sales.read","audit.read"].map(p=>[p,"ALLOW"]))}}));
 staffCookie=await cookie(staff);
 assert.equal((await request("/api/sales",staffCookie)).status,403,"El alcance propio no abre información comercial aunque se conceda por error");
 assert.equal((await request("/api/activity",staffCookie)).status,403);
 assert.deepEqual(await ok(await request("/api/customers",staffCookie)),[]);
 assert.deepEqual(await ok(await request("/api/calendar/customers?search=Cliente",staffCookie)),[]);
 const ownCustomer=await ok(await request("/api/calendar/customers",staffCookie,"POST",{name:customer.name,phone:customer.phone}),201);
 assert.notEqual(ownCustomer.id,customer.id,"No reutiliza ni revela el cliente privado al coincidir sus datos");
 for(const suffix of ["","?search=C","?search=Cl","?search=Cli"]){
  const matches=await ok(await request("/api/calendar/customers"+suffix,staffCookie));
  assert.deepEqual(matches.map((c:{id:string})=>c.id),[ownCustomer.id],"Listado inicial y búsqueda solo incluyen clientes propios");
  assert.ok(!JSON.stringify(matches).includes("private@example.test"));
 }
 assert.equal((await db.customer.findUniqueOrThrow({where:{id:ownCustomer.id}})).createdById,staff.id);
 const ownBody={customerId:ownCustomer.id,localStart:"2031-01-07T10:00",items:[{productId:product.id,durationMinutes:45}],requestKey:crypto.randomUUID()};
 assert.equal((await request("/api/calendar",staffCookie,"POST",{...ownBody,items:[]})).status,422);
 assert.equal((await request("/api/calendar",staffCookie,"POST",{...ownBody,items:[{productId:product.id}]})).status,422);
 await db.serviceBookingProfile.create({data:{businessId:business.id,productId:product.id,durationMinutes:45}});
 const ownAppointment=await ok(await request("/api/calendar",staffCookie,"POST",ownBody),201);
 assert.equal((await ok(await request("/api/calendar",staffCookie,"POST",ownBody),201)).id,ownAppointment.id);
 assert.equal((await request("/api/calendar",staffCookie,"POST",{...ownBody,customerId:customer.id,requestKey:crypto.randomUUID()})).status,422);
 assert.equal((await request("/api/calendar",staffCookie,"POST",{...ownBody,createdById:admin.id,requestKey:crypto.randomUUID()})).status,422);
 const savedOwn=await db.appointment.findUniqueOrThrow({where:{id:ownAppointment.id},include:{items:true}});
 assert.equal(savedOwn.items.length,1);assert.equal(savedOwn.items[0].productId,product.id);assert.equal(Number(savedOwn.total),123456);assert.equal(savedOwn.items[0].durationMinutes,45);
 await db.scheduleSettings.update({where:{businessId:business.id},data:{spaces:1}});
 const hidden=await db.appointment.create({data:{businessId:business.id,createdById:admin.id,professionalId:staff.id,customerId:customer.id,startsAt:new Date("2031-01-07T17:00Z"),endsAt:new Date("2031-01-07T17:30Z"),space:1,total:0,requestKey:crypto.randomUUID()}});
 const ownCalendar=await ok(await request("/api/calendar"+range,staffCookie));
 assert.deepEqual(ownCalendar.appointments.map((a:{id:string})=>a.id),[ownAppointment.id]);
 assert.deepEqual(ownCalendar.occupied,[]);assert.deepEqual(ownCalendar.templates,[]);
 assert.equal(ownCalendar.services[0].name,"SERVICIO_PRIVADO");
 for(const secret of ["price","cost","total","saleId","promotion"])assert.ok(!JSON.stringify(ownCalendar).includes(secret),secret);
 const availability=(overrides:Record<string,string>={})=>"/api/calendar/availability?"+new URLSearchParams({start:"2031-01-07T12:00",customerId:ownCustomer.id,items:JSON.stringify(ownBody.items),...overrides});
 const occupiedSlot=await ok(await request(availability(),staffCookie));assert.equal(occupiedSlot.current,null);assert.ok(occupiedSlot.suggestions.length);
 assert.ok(!JSON.stringify(occupiedSlot).includes(hidden.id));assert.ok(!JSON.stringify(occupiedSlot).includes(customer.id));
 const freeSlot=await ok(await request(availability({start:"2031-01-07T13:00"}),staffCookie));assert.equal(freeSlot.current,1);
 const closedSlot=await ok(await request(availability({start:"2031-01-07T19:00"}),staffCookie));assert.equal(closedSlot.current,null);assert.match(closedSlot.reason,/horario/);
 assert.equal((await request(availability({customerId:customer.id}),staffCookie)).status,422);
 assert.equal((await request(availability({excludeId:hidden.id}),staffCookie)).status,404);
 assert.equal((await request("/api/calendar",staffCookie,"POST",{...ownBody,requestKey:crypto.randomUUID(),items:[{productId:product.id,durationMinutes:5}]})).status,403);
 console.log("OK: servicios reales con importes internos, duraciones verificadas y disponibilidad sin datos de citas ajenas");
 assert.equal((await request("/api/calendar",staffCookie,"PATCH",{id:hidden.id,version:1,action:"cancel"})).status,404);
 assert.equal((await request("/api/calendar",staffCookie,"POST",{...ownBody,requestKey:hidden.requestKey})).status,404);
 assert.equal((await request(`/api/customers/${customer.id}`,staffCookie,"PATCH",{name:"No autorizado"})).status,404);
 assert.equal((await request(`/api/customers/${customer.id}`,staffCookie,"DELETE")).status,404);
 assert.equal((await ok(await request("/api/customers",staffCookie,"DELETE",{ids:[customer.id]}))).count,0);
 assert.equal((await db.customer.findUniqueOrThrow({where:{id:customer.id}})).active,true);
 assert.equal((await request("/api/customers",staffCookie,"POST",{name:"Inyección",createdById:admin.id})).status,422);
 const directoryOwn=await ok(await request("/api/customers",staffCookie,"POST",{name:"Cliente directorio propio"}),201);
 await ok(await request(`/api/customers/${directoryOwn.id}`,staffCookie,"PATCH",{name:"Cliente propio editado"}));
 assert.equal((await ok(await request("/api/customers",staffCookie))).length,2);
 await ok(await request("/api/calendar",staffCookie,"PATCH",{id:ownAppointment.id,version:ownAppointment.version,action:"reschedule",localStart:"2031-01-07T11:00"}));
 assert.equal((await db.appointment.findUniqueOrThrow({where:{id:ownAppointment.id}})).createdById,staff.id);
 const adminDirectory=await ok(await request("/api/customers",adminCookie));assert.ok(adminDirectory.some((c:{id:string})=>c.id===ownCustomer.id));
 console.log("OK: citas y clientes propios aislados de la administradora, sin filtración por duplicados, asignación, búsquedas, IDs ni reintentos");
 // Independent override permissions, required blank values and persisted per-booking totals.
 const valuation=await db.product.create({data:{businessId:business.id,sku:"valuation",name:"Valoración",type:"SERVICE",price:0,appointmentValuesRequired:true}});
 const customItems=[{productId:valuation.id,durationMinutes:60,price:37.50}];
 const customBody={...ownBody,localStart:"2031-01-07T14:00",requestKey:crypto.randomUUID(),items:customItems};
 assert.equal((await request("/api/calendar",staffCookie,"POST",customBody)).status,403);
 const allowOverrides=async(extra:string[])=>{
  await ok(await request("/api/access",adminCookie,"POST",{action:"user",user:{...staffData,id:staff.id,password:undefined,roleIds:[],appointmentScope:"OWN",overrides:Object.fromEntries([...ownAgendaPermissions,...extra].map(p=>[p,"ALLOW"]))}}));
  staffCookie=await cookie(staff);
 };
 await allowOverrides(["appointments.price.override"]);
 assert.equal((await request("/api/calendar",staffCookie,"POST",customBody)).status,403);
 await allowOverrides(["appointments.duration.override"]);
 assert.equal((await request("/api/calendar",staffCookie,"POST",customBody)).status,403);
 await allowOverrides(["appointments.price.override","appointments.duration.override"]);
 const customMeta=await ok(await request("/api/calendar"+range,staffCookie));
 const blank=customMeta.services.find((s:{id:string})=>s.id===valuation.id);
 assert.equal(blank.price,null);assert.equal(blank.durationMinutes,null);
 for(const items of [[{productId:valuation.id,durationMinutes:60}],[{productId:valuation.id,price:37.5}],[{productId:valuation.id,durationMinutes:60,price:-1}],[{productId:valuation.id,durationMinutes:60,price:1.001}]]){
  assert.equal((await request("/api/calendar",staffCookie,"POST",{...customBody,items})).status,422);
 }
 const customAvailability=await ok(await request(availability({start:customBody.localStart,items:JSON.stringify(customItems)}),staffCookie));
 assert.equal(customAvailability.minutes,60);assert.equal(customAvailability.current,1);
 assert.equal((await request("/api/calendar",staffCookie,"POST",{...customBody,items:[{...customItems[0],detail:"masaje relajante"}]})).status,403);
 await allowOverrides(["appointments.price.override","appointments.duration.override","appointments.service.detail"]);
 const detailedBody={...customBody,items:[{...customItems[0],detail:"masaje relajante"}]};
 const booked=await ok(await request("/api/calendar",staffCookie,"POST",detailedBody),201);
 const persisted=await db.appointment.findUniqueOrThrow({where:{id:booked.id},include:{items:true}});
 assert.equal(persisted.items[0].name,"Valoración: masaje relajante");assert.equal((await db.product.findUniqueOrThrow({where:{id:valuation.id}})).name,"Valoración");
 assert.equal(Number(persisted.total),37.5);assert.equal(Number(persisted.items[0].price),37.5);assert.equal(+persisted.endsAt-+persisted.startsAt,3600000);
 assert.equal((await ok(await request("/api/calendar",staffCookie,"POST",customBody),201)).id,booked.id);
 assert.equal(Number((await db.product.findUniqueOrThrow({where:{id:valuation.id}})).price),0);
 assert.equal(await db.serviceBookingProfile.count({where:{productId:valuation.id}}),0);
 await ok(await request("/api/calendar",staffCookie,"PATCH",{id:booked.id,version:booked.version,action:"reschedule",localStart:"2031-01-07T15:00"}));
 assert.equal(Number((await db.appointment.findUniqueOrThrow({where:{id:booked.id}})).total),37.5);
 assert.equal((await db.appointmentItem.findFirstOrThrow({where:{appointmentId:booked.id}})).name,"Valoración: masaje relajante");
 assert.equal((await request("/api/products",staffCookie)).status,403);
 await ok(await request("/api/access",adminCookie,"POST",{action:"user",user:{...staffData,id:staff.id,password:undefined,roleIds:[],appointmentScope:"OWN",allowedServiceIds:[valuation.id],overrides:Object.fromEntries([...ownAgendaPermissions,"appointments.price.override","appointments.duration.override","appointments.service.detail"].map(p=>[p,"ALLOW"]))}}));
 staffCookie=await cookie(staff);
 const restricted=await ok(await request("/api/calendar"+range,staffCookie));
 assert.deepEqual(restricted.services.map((s:{id:string})=>s.id),[valuation.id]);
 assert.equal((await request("/api/calendar",staffCookie,"POST",{...ownBody,localStart:"2031-01-07T16:00",requestKey:crypto.randomUUID()})).status,403);
 assert.equal((await request(availability(),staffCookie)).status,403);
 const allowedAvailability=await ok(await request(availability({start:"2031-01-07T16:00",items:JSON.stringify(customItems)}),staffCookie));assert.equal(allowedAvailability.current,1);
 const adminServices=await ok(await request("/api/appointments/settings",adminCookie));assert.ok(adminServices.services.some((s:{id:string})=>s.id===product.id));
 assert.equal((await request("/api/access",adminCookie,"POST",{action:"user",user:{...staffData,id:staff.id,password:undefined,allowedServiceIds:["service-outside-business"]}})).status,422);
 console.log("OK: servicios permitidos por usuario filtran lista, reserva y disponibilidad; administrador conserva acceso");
 await allowOverrides(["appointments.occupied.read"]);
 const busyCalendar=await ok(await request("/api/calendar"+range,staffCookie));
 assert.deepEqual(busyCalendar.occupied,[{startsAt:hidden.startsAt.toISOString(),endsAt:hidden.endsAt.toISOString(),space:hidden.space}]);
 for(const value of [hidden.id,customer.id,customer.name,customer.phone,"SERVICIO_PRIVADO","price","notes","userId","customerId"])if(value!==null)assert.ok(!JSON.stringify(busyCalendar.occupied).includes(value));
 assert.equal((await request("/api/calendar",staffCookie,"PATCH",{id:hidden.id,version:1,action:"cancel"})).status,404);
 console.log("OK: ocupación ajena anónima con permiso, sin IDs ni datos privados ni acceso de edición");

 await allowOverrides([]);
 assert.equal((await request(availability({start:customBody.localStart,items:JSON.stringify(customItems)}),staffCookie)).status,403);
 assert.ok(!JSON.stringify(await ok(await request("/api/calendar"+range,staffCookie))).includes('"price"'));
 console.log("OK: precio y duración por cita requieren permisos separados, campos vacíos obligatorios, importes persistidos y catálogo intacto");
 const catalogOverrides = {"catalog.read":"ALLOW","catalog.create":"ALLOW","catalog.update":"ALLOW"};
 await ok(await request("/api/access",adminCookie,"POST",{action:"user",user:{...staffData,id:staff.id,password:undefined,roleIds:[],overrides:catalogOverrides}}));
 staffCookie=await cookie(staff);
 const physical=await db.product.create({data:{businessId:business.id,sku:"variant-test",name:"Producto",type:"PRODUCT",price:100,cost:50}});
 const variantPath=`/api/products/${physical.id}/variants`;
 assert.equal((await request(variantPath,staffCookie,"POST",{name:"Con stock",stock:5})).status,403);
 assert.equal(await db.productVariant.count({where:{productId:physical.id}}),0,"Denegar no crea variantes ni existencias");
 const variant=await ok(await request(variantPath,staffCookie,"POST",{name:"Sin stock",stock:0}),201);
 assert.equal((await request(`${variantPath}/${variant.id}`,staffCookie,"PATCH",{name:"Sin stock",stock:5})).status,403);
 assert.equal((await request(`${variantPath}/${variant.id}`,staffCookie,"PATCH",{name:"Sin stock",stock:0,active:false})).status,403);
 const unchanged=await db.productVariant.findUniqueOrThrow({where:{id:variant.id}});
 assert.equal(Number(unchanged.stock),0);assert.equal(unchanged.active,true);
 await ok(await request("/api/access",adminCookie,"POST",{action:"user",user:{...staffData,id:staff.id,password:undefined,roleIds:[],overrides:{...catalogOverrides,"inventory.create":"ALLOW","inventory.update":"ALLOW"}}}));
 staffCookie=await cookie(staff);
 await ok(await request(variantPath,staffCookie,"POST",{name:"Con stock autorizado",stock:5}),201);
 await ok(await request(`${variantPath}/${variant.id}`,staffCookie,"PATCH",{name:"Sin stock",stock:3}));
 assert.equal(await db.inventoryMovement.count({where:{businessId:business.id,productId:physical.id}}),2);
 console.log("OK: catálogo no permite crear o ajustar existencias ni archivar variantes sin permisos específicos");
}
main().finally(async()=>{
 if(ids.length) await db.$transaction(async tx=>{
  const where={businessId:{in:ids}};
  await tx.inventoryMovement.deleteMany({where});await tx.productVariant.deleteMany({where});
  await tx.auditLog.deleteMany({where});await tx.appointment.deleteMany({where});await tx.bookingTemplate.deleteMany({where});await tx.product.deleteMany({where});await tx.customer.deleteMany({where});await tx.user.deleteMany({where});await tx.business.deleteMany({where:{id:{in:ids}}});
 });await db.$disconnect();
}).catch(error=>{console.error(error);process.exitCode=1;});
