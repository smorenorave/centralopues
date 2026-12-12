import test from 'node:test';
import assert from 'node:assert/strict';
import type { Prisma } from '../src/generated/prisma-client';
import type { ConsentEvidence } from '../src/lib/consent-rules';
import { appointmentDocuments, finishProcedure } from '../src/lib/consents';
import { bondDocuments } from '../src/lib/bond-documents';

const signature = (id:string,bondLineId:string|null,overrides:Partial<ConsentEvidence>={}) => ({
  id,versionId:'version',productId:'laser',appointmentItemId:'original-item',bondLineId,
  clinicalRevision:0,signedAt:new Date('2026-01-01'),expiresAt:null,revokedAt:null,
  signatureLevel:'SIMPLE',version:{templateId:'template'},...overrides,
});
const item = (id:string,bondLineId:string|null) => ({id,productId:'laser',bondLineId,name:'Laser'});

// Every database operation used by these readers is replaced by an in-memory fixture.
function fixture(signatures:ReturnType<typeof signature>[],items=[item('next-session','line1')],requiresSignature=true) {
  const requirement={
    id:'requirement',productId:'laser',templateId:'template',versionId:'version',
    requiresSignature,signatureLevel:'SIMPLE',everySession:false,validDays:null,
    template:{name:'Consentimiento',active:true,category:'TREATMENT'},version:{number:1,sha256:'hash'},
  };
  return {
    appointment:{findFirst:async()=>({id:'appointment',customerId:'customer',items})},
    clinicalProfile:{findUnique:async()=>null},
    serviceDocumentRequirement:{findMany:async()=>[requirement]},
    consentSignature:{findMany:async(query:{where:{businessId:string;customerId:string};select:{bondLineId?:boolean}})=>{
      assert.equal(query.where.businessId,'business');
      assert.equal(query.where.customerId,'customer');
      assert.equal(query.select.bondLineId,true,'Signature queries must load the purchased bond scope');
      return signatures;
    }},
    procedureRecord:{findMany:async()=>[]},
    customerBond:{findMany:async()=>['1','2'].map(n=>({
      id:'bond'+n,name:'Bono '+n,lines:[{id:'line'+n,productId:'laser',name:'Laser',product:{documentRequirements:[requirement]}}],
    }))},
  } as unknown as Prisma.TransactionClient;
}

test('los lectores de cita e historial reutilizan la firma únicamente en su bono comprado',async()=>{
  const tx=fixture([signature('signed','line1')],[item('next-session','line1'),item('new-purchase','line2'),item('single',null)]);
  const appointment=await appointmentDocuments(tx,'business','appointment');
  assert.deepEqual(appointment.items.map(i=>i.documents[0].status),['SIGNED','PENDING','PENDING']);
  assert.equal(appointment.items[0].documents[0].signatureId,'signed');
  assert.equal(appointment.complete,false);
  const bonds=await bondDocuments(tx,'business','customer');
  assert.deepEqual(bonds.map(b=>b.complete),[true,false]);
  assert.deepEqual(bonds.map(b=>b.lines[0].documents[0].status),['SIGNED','PENDING']);
});

test('una firma ajena más reciente no oculta la revocación, caducidad o renovación del bono propio',async()=>{
  const cases:[string,Partial<ConsentEvidence>][]=[
    ['REVOKED',{revokedAt:new Date('2026-01-02')}],
    ['EXPIRED',{expiresAt:new Date('2000-01-01')}],
    ['RENEWAL',{versionId:'previous-version'}],
  ];
  for(const [status,overrides] of cases) {
    const tx=fixture([signature('newer-other-bond','line2'),signature('own-bond','line1',overrides)]);
    const appointment=await appointmentDocuments(tx,'business','appointment');
    assert.equal(appointment.items[0].documents[0].status,status);
    assert.equal(appointment.items[0].documents[0].signatureId,null);
    const bonds=await bondDocuments(tx,'business','customer');
    assert.equal(bonds[0].lines[0].documents[0].status,status);
    assert.equal(bonds[1].complete,true);
  }
});

test('la firma revocada de otro bono no convierte una compra nueva en renovación',async()=>{
  const tx=fixture([signature('unrelated','line2',{revokedAt:new Date('2026-01-02')})]);
  assert.equal((await appointmentDocuments(tx,'business','appointment')).items[0].documents[0].status,'PENDING');
  assert.equal((await bondDocuments(tx,'business','customer'))[0].lines[0].documents[0].status,'PENDING');
});

test('dos servicios independientes iguales en una cita requieren evidencias para cada item',async()=>{
  const tx=fixture([signature('single-signature',null,{appointmentItemId:'signed-item'})],
    [item('signed-item',null),item('other-item',null),item('bond-session','line1')]);
  const appointment=await appointmentDocuments(tx,'business','appointment');
  assert.deepEqual(appointment.items.map(i=>i.documents[0].status),['SIGNED','PENDING','PENDING']);
  assert.equal(appointment.items[0].documents[0].signatureId,'single-signature');
  assert.ok((await bondDocuments(tx,'business','customer')).every(b=>!b.complete));
});

test('los lectores aplican el alcance también a confirmaciones de lectura',async()=>{
  const tx=fixture([signature('acknowledged','line1',{signatureLevel:'ACKNOWLEDGEMENT'})],
    [item('next-session','line1'),item('new-purchase','line2')],false);
  const appointment=await appointmentDocuments(tx,'business','appointment');
  assert.deepEqual(appointment.items.map(i=>i.documents[0].status),['SIGNED','PENDING']);
  assert.equal(appointment.items[0].documents[0].signatureLevel,'ACKNOWLEDGEMENT');
  assert.deepEqual((await bondDocuments(tx,'business','customer')).map(b=>b.complete),[true,false]);
});

test('una cita eliminada no permite finalizar procedimientos históricos abiertos',async()=>{
  let updated=false;
  const tx={
    clinicalAccess:{findUnique:async()=>({canWrite:true})},
    procedureRecord:{
      findFirst:async(query:{where:{businessId:string;appointment:{status:{in:string[]}}}})=>{
        assert.equal(query.where.businessId,'business');
        const allowed=query.where.appointment.status.in;
        assert.ok(allowed.includes('IN_PROGRESS'));
        assert.ok(allowed.includes('PAUSED'));
        assert.ok(!allowed.includes('ARCHIVED'));
        assert.ok(!allowed.includes('COMPLETED'));
        return null;
      },
      update:async()=>{updated=true;},
    },
  } as unknown as Prisma.TransactionClient;
  await assert.rejects(finishProcedure(tx,{businessId:'business',userId:'admin',role:'ADMIN',name:'Admin'},'removed-appointment','item',''),/Procedimiento no disponible/);
  assert.equal(updated,false);
});
