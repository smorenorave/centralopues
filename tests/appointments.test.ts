import test from 'node:test';
import assert from 'node:assert/strict';
import { effectiveSeconds, localToUtc, localTime, withinHours, transitions, appointmentSchema } from '../src/lib/appointment-rules';
test('convierte la agenda en Madrid independientemente de la zona del ordenador',()=>{
  assert.equal(localToUtc('2026-07-10T10:30','Europe/Madrid').toISOString(),'2026-07-10T08:30:00.000Z');
  assert.equal(localToUtc('2026-12-10T10:30','Europe/Madrid').toISOString(),'2026-12-10T09:30:00.000Z');
  assert.equal(localTime('2026-07-10T08:30:00Z','Europe/Madrid'),'2026-07-10T10:30');
});
test('rechaza horas inexistentes, ambiguas y fechas imposibles',()=>{
  assert.throws(()=>localToUtc('2026-03-29T02:30','Europe/Madrid'));
  assert.throws(()=>localToUtc('2026-10-25T02:30','Europe/Madrid'));
  assert.throws(()=>localToUtc('2026-02-30T10:00','Europe/Madrid'));
});
test('respeta descansos y permite finalizar exactamente al cierre',()=>{
  const h=[{day:1,start:'09:00',end:'12:00'},{day:1,start:'14:00',end:'18:00'}];
  const d=(s:string)=>localToUtc(`2026-10-26T${s}`,'Europe/Madrid');
  assert.ok(withinHours(d('11:00'),d('12:00'),'Europe/Madrid',h));
  assert.equal(withinHours(d('11:30'),d('14:30'),'Europe/Madrid',h),false);
});
test('tiempo efectivo mantiene pausas fuera del cómputo',()=>{
  assert.equal(effectiveSeconds(120,null,new Date()),120);
  assert.equal(effectiveSeconds(120,'2026-01-01T00:00:00Z',new Date('2026-01-01T00:01:30Z')),210);
  assert.equal(effectiveSeconds(120,'2026-01-02T00:00:00Z',new Date('2026-01-01T00:00:00Z')),120);
});
test('estados terminales y validación de duración',()=>{
  assert.deepEqual(transitions.COMPLETED,[]);
  assert.ok(!transitions.IN_PROGRESS.includes('NO_SHOW'));
  const base={customerId:'test',localStart:'2026-10-26T10:00',requestKey:'request-key',items:[{productId:'service',durationMinutes:0}]};
  assert.equal(appointmentSchema.safeParse(base).success,false);
});
