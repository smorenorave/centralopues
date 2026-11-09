import assert from 'node:assert/strict';
import {spawn, execFileSync} from 'node:child_process';
import {createServer} from 'node:net';
import {randomBytes,randomUUID} from 'node:crypto';


import {PrismaClient} from '../../src/generated/prisma-client';
import {createSessionToken,SESSION_COOKIE} from '../../src/lib/session-token';

const db=new PrismaClient(); let base='';
async function main(){
 const url=new URL(process.env.DATABASE_URL??'');
 assert.ok(['localhost','127.0.0.1'].includes(url.hostname)&&url.port==='3308'&&url.pathname==='/centralopues_local'&&process.env.NODE_ENV!=='production','Only the isolated local database is allowed');
 const port=await new Promise<number>(resolve=>{const probe=createServer();probe.listen(0,'127.0.0.1',()=>{const address=probe.address();assert.ok(address&&typeof address!=='string');const p=address.port;probe.close(()=>resolve(p));});});
 base='http://127.0.0.1:'+port;
 const server=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','-p',String(port)],{env:{...process.env,CLINICAL_ENCRYPTION_KEY:randomBytes(32).toString('hex'),NEXT_DIST_DIR:'.next-clinical-test'},windowsHide:true,stdio:['ignore','pipe','pipe']});
 let logs=''; server.stdout.on('data',b=>{logs=(logs+b.toString()).slice(-8000);});server.stderr.on('data',b=>{logs=(logs+b.toString()).slice(-8000);});
 const business=await db.business.create({data:{name:'TEST clinical '+randomUUID(),timezone:'Europe/Madrid',currency:'EUR'}}),businessId=business.id;
 const foreign=await db.business.create({data:{name:'TEST foreign '+randomUUID()}});
 try{
  for(let n=0;n<60;n++){try{await fetch(base+'/login');break;}catch{await new Promise(r=>setTimeout(r,1000));if(n===59)throw Error(logs);}}
  const admin=await db.user.create({data:{businessId,name:'Profesional prueba',email:randomUUID()+'@example.invalid',passwordHash:'test-only',role:'ADMIN'}});
  const staff=await db.user.create({data:{businessId,name:'Recepción',email:randomUUID()+'@example.invalid',passwordHash:'test-only',role:'STAFF'}});
  const outsider=await db.user.create({data:{businessId:foreign.id,name:'Otro centro',email:randomUUID()+'@example.invalid',passwordHash:'test-only',role:'ADMIN'}});
  const token=async(u:typeof admin)=>`${SESSION_COOKIE}=${await createSessionToken({businessId:u.businessId,userId:u.id,name:u.name,role:u.role})}`;
  const cookie=await token(admin),staffCookie=await token(staff),foreignCookie=await token(outsider);
  const req=(query:string,method='GET',body?:unknown,auth=cookie)=>fetch(base+'/api/'+query,{method,headers:{cookie:auth,...(body instanceof FormData?{}:{'content-type':'application/json'}),origin:base},...(body?{body:body instanceof FormData?body:JSON.stringify(body)}:{})});
  const productOrder:string[]=[];
  const ok=async(r:Response,status=200)=>{assert.equal(r.status,status,await r.clone().text());const data=await r.json();if(Array.isArray(data.items)&&productOrder.length)data.items.sort((a:{productId:string},b:{productId:string})=>productOrder.indexOf(a.productId)-productOrder.indexOf(b.productId));return data;};
  const post=(body:unknown,auth=cookie)=>req('clinical','POST',body,auth);
  const customer=await db.customer.create({data:{businessId,name:'Cliente Prueba'}});
  assert.deepEqual(await ok(await req('clinical?view=access')), {canRead:false,canWrite:false,canSign:false,canDownload:false}, 'An administrator can inspect their own permissions without reading clinical records');
  assert.equal((await req(`clinical?customerId=${customer.id}`)).status,403,'Admin has no implicit health access');
  await ok(await post({action:'ACCESS',userId:admin.id,canRead:true,canWrite:true,canSign:true,canDownload:true}));
  assert.deepEqual(await ok(await req('clinical?view=access')), {canRead:true,canWrite:true,canSign:true,canDownload:true});
  assert.deepEqual(await ok(await req('clinical?view=access&userId='+admin.id,'GET',undefined,staffCookie)), {canRead:false,canWrite:false,canSign:false,canDownload:false}, 'Permission lookup always refers to the authenticated user');
  assert.equal((await req(`clinical?customerId=${customer.id}`,'GET',undefined,staffCookie)).status,403);
  assert.equal((await post({action:'ACCESS',userId:staff.id,canRead:true,canWrite:true,canSign:true,canDownload:true},staffCookie)).status,403);

 const product=await db.product.create({data:{businessId,name:'Servicio prueba',sku:'BILL',type:'SERVICE',price:50,trackStock:false}});
 const appointment=async(bondLineId:string|null=null,mixed=false)=>{const a=await db.appointment.create({data:{businessId,customerId:customer.id,startsAt:new Date('2026-01-01T10:00Z'),endsAt:new Date('2026-01-01T11:00Z'),space:1,total:bondLineId&&!mixed?0:50,requestKey:randomUUID()}});await db.appointmentItem.create({data:{businessId,appointmentId:a.id,productId:product.id,name:product.name,bondLineId,durationMinutes:30,price:bondLineId?0:50,originalPrice:50}});if(mixed)await db.appointmentItem.create({data:{businessId,appointmentId:a.id,productId:product.id,name:product.name,durationMinutes:30,price:50,originalPrice:50}});return a;};
 const finish=async(id:string)=>{let a=await db.appointment.findUniqueOrThrow({where:{id}});await ok(await req('appointments/'+id,'PATCH',{status:'IN_PROGRESS',version:a.version}));a=await db.appointment.findUniqueOrThrow({where:{id}});return ok(await req('appointments/'+id,'PATCH',{status:'COMPLETED',version:a.version}));};
 const a=await appointment();assert.equal(await db.sale.count({where:{businessId}}),0,'Scheduling has no sale');await finish(a.id);
 const billed=await db.appointment.findUniqueOrThrow({where:{id:a.id},include:{sale:{include:{payments:true,items:true}}}});assert.ok(billed.sale);assert.equal(Number(billed.sale.total),50);assert.equal(billed.sale.payments.length,0,'Finalizing is not collecting money');assert.equal(billed.sale.items[0].itemType,'SERVICE');
 assert.equal((await req('appointments/'+a.id,'PATCH',{status:'COMPLETED',version:billed.version})).status,409);assert.equal(await db.sale.count({where:{businessId}}),1);
 const day=new Date().toLocaleDateString('en-CA',{timeZone:'Europe/Madrid'});
 let cash=await ok(await req('cash?date='+day));assert.equal(cash.collected,0);assert.equal(cash.invoiced,50);
 const pay={amount:20,paymentMethod:'CASH',reference:null,paidAt:new Date().toISOString(),requestKey:randomUUID()};await ok(await req('sales/'+billed.sale.id+'/payments','POST',pay),201);await ok(await req('sales/'+billed.sale.id+'/payments','POST',pay),201);assert.equal(await db.salePayment.count({where:{saleId:billed.sale.id}}),1,'Payment retries are idempotent');
 cash=await ok(await req('cash?date='+day));assert.equal(cash.collected,20);assert.equal(cash.categories.services,20);assert.equal(cash.unpaid,30);
 await ok(await req('sales/'+billed.sale.id+'/payments','POST',{...pay,amount:30,paymentMethod:'CARD',requestKey:randomUUID()}),201);
 const closing={date:day,opening:10,withdrawals:0,counted:30,notes:'Prueba cierre',requestKey:randomUUID()};await ok(await req('cash','POST',closing));await ok(await req('cash','POST',closing));assert.equal(await db.auditLog.count({where:{businessId,entity:'CASH_CLOSING'}}),1);
 assert.equal((await req('cash?date='+day,'GET',undefined,staffCookie)).status,403);
 const early=await appointment();await ok(await req('appointments/'+early.id+'/billing','POST',{version:early.version}));const earlyDb=await db.appointment.findUniqueOrThrow({where:{id:early.id}});await ok(await req('sales/'+earlyDb.saleId+'/payments','POST',{...pay,amount:50,requestKey:randomUUID()}),201);const before=await db.sale.count({where:{businessId}});await finish(early.id);assert.equal(await db.sale.count({where:{businessId}}),before,'Prepaid appointment reuses sale');
 const combo=await db.combo.create({data:{businessId,name:'Bono prueba',price:100,sessionPack:true,items:{create:{productId:product.id,quantity:3}}}});
 const purchase=await ok(await req('sales','POST',{customerId:customer.id,paymentMethod:'CARD',items:[{comboId:combo.id,quantity:1}]}),201);const bond=await db.customerBond.findFirstOrThrow({where:{businessId,saleItem:{saleId:purchase.id}},include:{lines:true}});
 const onlyBond=await appointment(bond.lines[0].id);const beforeBond=await db.sale.count({where:{businessId}});await finish(onlyBond.id);assert.equal(await db.sale.count({where:{businessId}}),beforeBond,'Bond session never invoices again');
 const mixed=await appointment(bond.lines[0].id,true);await finish(mixed.id);const mixedDb=await db.appointment.findUniqueOrThrow({where:{id:mixed.id},include:{sale:{include:{items:true}}}});assert.equal(Number(mixedDb.sale!.total),50);assert.equal(mixedDb.sale!.items.length,1);
 const reserve=await appointment(bond.lines[0].id,true);const preview=await ok(await req('appointments/bond-reservations?bondId='+bond.id));const cancel={bondId:bond.id,expected:preview.map((a:{id:string;version:number})=>({id:a.id,version:a.version}))};assert.equal((await req('appointments/bond-reservations','POST',cancel,staffCookie)).status,403);await ok(await req('appointments/bond-reservations','POST',cancel));assert.equal((await db.appointment.findUniqueOrThrow({where:{id:reserve.id}})).status,'CANCELLED');assert.equal((await db.appointment.findUniqueOrThrow({where:{id:mixed.id}})).status,'COMPLETED');assert.equal(await db.customerBond.count({where:{id:bond.id}}),1);assert.equal(await db.salePayment.count({where:{saleId:purchase.id}}),1);
 const existing=await ok(await req('sales','POST',{customerId:customer.id,paymentMethod:'CARD',items:[{productId:product.id,quantity:1}]}),201);const link=await appointment();await ok(await req('appointments/'+link.id+'/billing','POST',{version:link.version,saleId:existing.id}));const prior=await db.sale.count({where:{businessId}});await finish(link.id);assert.equal(await db.sale.count({where:{businessId}}),prior);
 const other=await appointment();assert.equal((await req('appointments/'+other.id+'/billing','POST',{version:other.version,saleId:existing.id})).status,409);assert.equal((await req('appointments/'+other.id+'/billing','GET',undefined,foreignCookie)).status,404);
 cash=await ok(await req('cash?date='+day));assert.equal(cash.categories.bonds,100);assert.equal(cash.categories.services,150);assert.equal(cash.collected,250);assert.equal(cash.closings[0].snapshot.collected,50,'A saved closing is immutable');
 const financed=await ok(await req('sales','POST',{customerId:customer.id,paymentMethod:'CREDIT',items:[{comboId:combo.id,quantity:1}]}),201);
 const financedBond=await db.customerBond.findFirstOrThrow({where:{businessId,saleItem:{saleId:financed.id}},include:{lines:true}});
 const checkout=await appointment(financedBond.lines[0].id,true);
 const path='appointments/'+checkout.id;
 const started=await ok(await req(path,'PATCH',{version:checkout.version,status:'IN_PROGRESS'}));
 const charges=await ok(await req(path+'?view=checkout'));
 const installment=charges.find((x:{kind:string})=>x.kind==='bond');
 assert.equal(installment.suggested,3333);
 const settlement={method:'CARD',lines:[{key:'services',expectedBalance:5000,cents:5000},{key:installment.key,expectedBalance:10000,cents:3333}]};
 const complete={version:started.version,status:'COMPLETED',settlement};
 const invalid={...complete,settlement:{...settlement,lines:[settlement.lines[0],{...settlement.lines[1],cents:11000}]}};
 assert.equal((await req(path,'PATCH',invalid)).status,409);
 assert.equal((await db.appointment.findUniqueOrThrow({where:{id:checkout.id}})).saleId,null,'Rollback includes service sale');
 const confirmation=await ok(await req(path,'PATCH',complete));
 assert.deepEqual(confirmation.receipts.map((r:{collected:number;pending:number})=>[r.collected,r.pending]),[[50,0],[33.33,66.67]]);
 assert.equal(confirmation.receipts[1].number,financed.number);
 assert.equal((await req(path,'PATCH',complete)).status,409);
 assert.equal(await db.salePayment.count({where:{saleId:financed.id}}),1);
 const endCash=await ok(await req('cash?date='+day));
 assert.equal(endCash.categories.services,200);
 assert.equal(endCash.categories.bonds,133.33);
 console.log('PASS: appointment billing, mixed bonds, prior sales, partial/prepaid collection, payment replay, cash totals/snapshot, cascade cancellation, permissions and isolation');
 }catch(e){console.error(logs);throw e;}finally{
  if(process.platform==='win32'&&server.pid){try{execFileSync('taskkill',['/PID',String(server.pid),'/T','/F'],{stdio:'ignore',windowsHide:true});}catch{server.kill();}}else server.kill();
  // Only generated test tenant IDs are removed; never use the application's purge workflow.
  for(const tenant of [businessId,foreign.id]){
   await db.clinicalHold.deleteMany({where:{businessId:tenant}});await db.clinicalGovernance.deleteMany({where:{businessId:tenant}});
   await db.clinicalPhoto.deleteMany({where:{businessId:tenant}});await db.consentUse.deleteMany({where:{businessId:tenant}});await db.procedureRecord.deleteMany({where:{businessId:tenant}});await db.consentSignature.deleteMany({where:{businessId:tenant}});await db.serviceDocumentRequirement.deleteMany({where:{businessId:tenant}});await db.documentVersion.deleteMany({where:{businessId:tenant}});await db.documentTemplate.deleteMany({where:{businessId:tenant}});await db.clinicalProfile.deleteMany({where:{businessId:tenant}});await db.clinicalAccess.deleteMany({where:{businessId:tenant}});await db.appointment.deleteMany({where:{businessId:tenant}});await db.customerBond.deleteMany({where:{businessId:tenant}});await db.saleItem.deleteMany({where:{businessId:tenant}});await db.salePayment.deleteMany({where:{businessId:tenant}});await db.sale.deleteMany({where:{businessId:tenant}});await db.auditLog.deleteMany({where:{businessId:tenant}});await db.customer.deleteMany({where:{businessId:tenant}});await db.combo.deleteMany({where:{businessId:tenant}});await db.product.deleteMany({where:{businessId:tenant}});await db.business.delete({where:{id:tenant}});
  }
  await db.$disconnect();
 }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
