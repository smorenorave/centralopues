import test from 'node:test';
import assert from 'node:assert/strict';
import {consentMatchesScope, consentValidity, type ConsentEvidence, type ConsentPolicy} from '../src/lib/consent-rules';

const policy:ConsentPolicy={versionId:'v1',everySession:false,validDays:30,signatureLevel:'SIMPLE'};
const evidence:ConsentEvidence={versionId:'v1',productId:'laser',appointmentItemId:'session1',bondLineId:'bond1-laser',clinicalRevision:2,signedAt:new Date('2026-10-01T12:00:00Z'),expiresAt:null,revokedAt:null,signatureLevel:'SIMPLE'};
const context={productId:'laser',itemId:'session2',bondLineId:'bond1-laser',clinicalRevision:2,now:new Date('2026-10-20T12:00:00Z')};

test('reutiliza consentimiento vigente para el mismo servicio y bono en otra sesión',()=>{
  assert.equal(consentMatchesScope(evidence,context),true);
  assert.equal(consentValidity(policy,evidence,context),'SIGNED');
});

test('un nuevo bono del mismo servicio requiere su propia firma',()=>{
  const anotherBond={...context,bondLineId:'bond2-laser'};
  assert.equal(consentMatchesScope(evidence,anotherBond),false);
  assert.equal(consentValidity(policy,evidence,anotherBond),'PENDING');
});

test('no aplica un consentimiento a otro servicio del bono mixto',()=>{
  assert.equal(consentValidity(policy,evidence,{...context,productId:'facial',bondLineId:'bond1-facial'}),'PENDING');
  assert.equal(consentValidity(policy,evidence,{...context,productId:'facial'}),'PENDING');
});

test('un servicio independiente conserva su firma solo para el mismo item de la cita',()=>{
  const single={...evidence,bondLineId:null};
  const sameItem={...context,bondLineId:null,itemId:evidence.appointmentItemId};
  assert.equal(consentMatchesScope(single,sameItem),true);
  assert.equal(consentValidity(policy,single,sameItem),'SIGNED');
  assert.equal(consentValidity(policy,single,{...sameItem,itemId:'another-item'}),'PENDING');
});

test('no reutiliza firmas entre bonos e independientes aunque coincida el item',()=>{
  const sameItem={...context,itemId:evidence.appointmentItemId};
  assert.equal(consentValidity(policy,evidence,{...sameItem,bondLineId:null}),'PENDING');
  assert.equal(consentValidity(policy,{...evidence,bondLineId:null},sameItem),'PENDING');
});

test('una firma de otro alcance queda pendiente aunque esté revocada, vencida o desactualizada',()=>{
  const anotherBond={...context,bondLineId:'bond2-laser'};
  const unrelated:ConsentEvidence[]=[
    {...evidence,revokedAt:new Date('2026-10-10')},
    {...evidence,expiresAt:new Date('2026-10-10')},
    {...evidence,versionId:'old-version'},
    {...evidence,clinicalRevision:1},
    {...evidence,signatureLevel:'ACKNOWLEDGEMENT'},
  ];
  for(const signature of unrelated) assert.equal(consentValidity(policy,signature,anotherBond),'PENDING');
});

test('reutiliza la primera firma del bono incluso con configuración antigua por sesión',()=>{
  for(const itemId of ['session1','session2','session3']) assert.equal(consentValidity({...policy,everySession:true},evidence,{...context,itemId}),'SIGNED');
  assert.equal(consentValidity({...policy,everySession:true},evidence,{...context,bondLineId:'bond2-laser'}),'PENDING');
  assert.equal(consentValidity({...policy,everySession:true},{...evidence,bondLineId:null},{...context,bondLineId:null}),'PENDING');
});

test('la configuración antigua no permite reutilizar una firma revocada ni de otro servicio',()=>{
  assert.equal(consentValidity({...policy,everySession:true},{...evidence,revokedAt:new Date()},context),'REVOKED');
  assert.equal(consentValidity({...policy,everySession:true},evidence,{...context,productId:'facial'}),'PENDING');
});

test('la confirmación de lectura se reutiliza solo dentro del mismo bono o item independiente',()=>{
  const acknowledgement={...policy,signatureLevel:'ACKNOWLEDGEMENT'};
  const confirmed={...evidence,signatureLevel:'ACKNOWLEDGEMENT'};
  assert.equal(consentValidity(acknowledgement,confirmed,context),'SIGNED');
  assert.equal(consentValidity(acknowledgement,confirmed,{...context,bondLineId:'bond2-laser'}),'PENDING');
  const single={...confirmed,bondLineId:null};
  assert.equal(consentValidity(acknowledgement,single,{...context,bondLineId:null,itemId:single.appointmentItemId}),'SIGNED');
  assert.equal(consentValidity(acknowledgement,single,{...context,bondLineId:null}),'PENDING');
});

test('caduca exactamente en el límite y respeta vigencia acortada',()=>{
  assert.equal(consentValidity(policy,evidence,{...context,now:new Date('2026-10-31T12:00:00Z')}),'EXPIRED');
  assert.equal(consentValidity({...policy,validDays:10},evidence,context),'EXPIRED');
});

test('ampliar vigencia no revive una firma que ya venció',()=>assert.equal(consentValidity({...policy,validDays:null},{...evidence,expiresAt:new Date('2026-10-15')},context),'EXPIRED'));

test('una nueva versión y cambios relevantes requieren renovación',()=>{
  assert.equal(consentValidity({...policy,versionId:'v2'},evidence,context),'RENEWAL');
  assert.equal(consentValidity(policy,evidence,{...context,clinicalRevision:3}),'RENEWAL');
});

test('revocación y nivel de firma impiden reutilización',()=>{
  assert.equal(consentValidity(policy,{...evidence,revokedAt:new Date()},context),'REVOKED');
  assert.equal(consentValidity({...policy,signatureLevel:'ACKNOWLEDGEMENT'},evidence,context),'RENEWAL');
});
