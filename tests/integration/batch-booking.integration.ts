import assert from 'node:assert/strict';
import {PrismaClient} from '../../src/generated/prisma-client';
import {createSessionToken,SESSION_COOKIE} from '../../src/lib/session-token';
const db=new PrismaClient();
async function main(){
 const url=new URL(process.env.DATABASE_URL??'');assert.ok(['127.0.0.1','localhost'].includes(url.hostname)&&url.port==='3308'&&url.pathname==='/centralopues_local');
 const b=await db.business.create({data:{name:'TEST batch UX '+crypto.randomUUID(),timezone:'Europe/Madrid'}}),businessId=b.id;
 try{
 const u=await db.user.create({data:{businessId,name:'Test',email:crypto.randomUUID()+'@example.invalid',passwordHash:'test-only',role:'ADMIN'}});
 const c=await db.customer.create({data:{businessId,name:'Test batch customer'}});
 const p=await db.product.create({data:{businessId,sku:'BATCH',name:'Test service',type:'SERVICE',price:50,trackStock:false}});
 const combo=await db.combo.create({data:{businessId,name:'Test 5 sessions',price:200,sessionPack:true,items:{create:{productId:p.id,quantity:5}}}});
 await db.scheduleSettings.create({data:{businessId,spaces:1,hoursJson:JSON.stringify(Array.from({length:7},(_,day)=>({day,start:'09:00',end:'18:00'})))}});
 const cookie=`${SESSION_COOKIE}=${await createSessionToken({businessId,userId:u.id,name:u.name,role:u.role})}`;
 const post=(path:string,data:unknown)=>fetch('http://127.0.0.1:3100/api/'+path,{method:'POST',headers:{cookie,'content-type':'application/json'},body:JSON.stringify(data)});
 const sale=await post('sales',{customerId:c.id,paymentMethod:'CARD',items:[{comboId:combo.id,quantity:1}]});assert.equal(sale.status,201,await sale.clone().text());
 const bond=await db.customerBond.findFirstOrThrow({where:{businessId},include:{lines:true}});
 const item=(date:string)=>({customerId:c.id,localStart:date,space:null,requestKey:crypto.randomUUID(),items:[{productId:p.id,bondLineId:bond.lines[0].id,durationMinutes:60}]});
 let response=await post('appointments/batch',{appointments:[item('2030-01-07T10:00'),item('2030-01-07T10:30')]});assert.equal(response.status,409);assert.match((await response.json()).error,/Sesión 2/);assert.equal(await db.appointment.count({where:{businessId}}),0);
 const body={appointments:[item('2030-01-07T10:00'),item('2030-01-21T10:00'),item('2030-02-04T10:00')]};response=await post('appointments/batch',body);assert.equal(response.status,201,await response.clone().text());assert.equal((await response.json()).length,3);
 response=await post('appointments/batch',body);assert.equal(response.status,201);assert.equal(await db.appointment.count({where:{businessId}}),3);assert.equal(await db.sale.count({where:{businessId}}),1);
 console.log('PASS: conflict identifies session 2, rollback leaves zero appointments, three sessions reserved, retry creates no duplicates or extra sales');
 }finally{
 await db.appointment.deleteMany({where:{businessId}});await db.customerBond.deleteMany({where:{businessId}});await db.saleItem.deleteMany({where:{businessId}});await db.salePayment.deleteMany({where:{businessId}});await db.sale.deleteMany({where:{businessId}});await db.auditLog.deleteMany({where:{businessId}});await db.combo.deleteMany({where:{businessId}});await db.product.deleteMany({where:{businessId}});await db.customer.deleteMany({where:{businessId}});await db.business.delete({where:{id:businessId}});
 }
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>db.$disconnect());
