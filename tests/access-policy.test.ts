import assert from "node:assert/strict";
import test from "node:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { can, canVisit, effectivePermissions, homePath, permissionKeys, profileTemplates, routePermissions } from "../src/lib/access-policy";

test("denegación explícita prevalece sobre todos los perfiles y permisos desconocidos no conceden acceso",()=>{
 assert.deepEqual(effectivePermissions([["appointments.read","sales.read"],["sales.read","invented.permission"]],{"sales.read":"DENY","appointments.cancel":"ALLOW"}),["appointments.cancel","appointments.read"]);
 assert.equal(can({role:"STAFF"},"appointments.read"),false);
 assert.equal(can({role:"SUPER_ADMIN"},"appointments.read"),false,"El rol de plataforma no se admite como administrador del negocio");
});
test("perfil de agenda no abre módulos comerciales ni administrativos",()=>{
 const access={role:"STAFF",permissions:profileTemplates.ASSISTANT.permissions};
 assert.equal(homePath(access),"/citas");
 for(const path of ["/usuarios","/dashboard","/servicios","/productos","/ventas","/configuracion","/reportes","/actividad","/clientes","/importar"]) assert.equal(canVisit(access,path),false,path);
 for(const path of ["/api/products","/api/dashboard","/api/appointments","/api/appointments/[id]/billing","/api/customers/[id]/appointments","/api/access"]) assert.ok(routePermissions(path,"GET")!.some(p=>!can(access,p)),path);
 assert.equal(can(access,"appointments.cancel"),false);
});
test("una cuenta sin perfil no recibe módulos; lectura no habilita formularios de alta",()=>{
 assert.equal(homePath({role:"STAFF"}),"/sin-acceso");
 assert.equal(canVisit({role:"STAFF",permissions:["sales.read"]},"/ventas/nueva"),false);
 assert.equal(canVisit({role:"STAFF",permissions:["catalog.read"]},"/productos/nuevo"),false);
 assert.equal(routePermissions("/api/not-registered","POST"),null);
 for(const profile of Object.values(profileTemplates))for(const p of profile.permissions)assert.ok(permissionKeys.has(p),p);
});
test("el alcance propio limita perfiles amplios a calendario y clientes",()=>{
 const own={role:"STAFF",appointmentScope:"OWN",permissions:[...permissionKeys]};
 assert.equal(homePath(own),"/citas");
 for(const path of ["/citas","/clientes"])assert.equal(canVisit(own,path),true,path);
 for(const path of ["/dashboard","/ventas","/inventario","/servicios","/actividad","/configuracion","/usuarios"])assert.equal(canVisit(own,path),false,path);
 assert.equal(can({...own,role:"ADMIN"},"reports.read"),true,"La administradora conserva la vista global");
});
function walk(dir:string):string[]{return readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(dir,e.name)):[join(dir,e.name)]);}
test("cada endpoint privado tiene guardia y política para cada método exportado",()=>{
 const root=join(process.cwd(),"src/app/api");let count=0;
 for(const file of walk(root).filter(f=>f.endsWith("route.ts"))){
  const path="/api/"+relative(root,file).replaceAll("\\","/").replace(/\/route.ts$/,"");
  if(/^\/api\/(auth\/|admin\/|public\/|health$)/.test(path))continue;
  const source=readFileSync(file,"utf8");
  assert.equal(/export async function (GET|POST|PATCH|PUT|DELETE)/.test(source),false,`${path}: handler sin guardia`);
  const handlers=[...source.matchAll(/export const (GET|POST|PATCH|PUT|DELETE)\s*=\s*withAuthorization\("([^"]+)",\s*"([^"]+)"/g)];
  assert.ok(handlers.length,path);
  for(const [,method,declared,verb] of handlers){assert.equal(declared,path);assert.equal(verb,method);assert.notEqual(routePermissions(path,method),null,`${method} ${path}`);count++;}
 }
 assert.ok(count>80);
});
test("migración preserva usuarios empresariales como ADMIN sin modificar PlatformAdmin",()=>{
 const sql=readFileSync("prisma/migrations/20261128010000_business_access_control/migration.sql","utf8");
 assert.match(sql,/UPDATE `User` SET `role` = 'ADMIN'/);
 assert.doesNotMatch(sql,/(UPDATE|ALTER TABLE|DELETE FROM) `PlatformAdmin`/);
 assert.match(sql,/DEFAULT 'STAFF'/);
});
