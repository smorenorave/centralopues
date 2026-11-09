import test from 'node:test';
import assert from 'node:assert/strict';
import { availableSlots } from '../src/lib/available-slots';
const base={start:'2030-01-07T10:00',minutes:60,spaces:2,timezone:'Europe/Madrid',hours:Array.from({length:7},(_,day)=>({day,start:'09:00',end:'18:00'})),customerId:'client',records:[{id:'a',space:1,status:'SCHEDULED',customerId:'other',startsAt:'2030-01-07T09:00:00Z',endsAt:'2030-01-07T10:00:00Z'}]};
test('ofrece todo el día respetando espacio y cliente',()=>{
 assert.equal(availableSlots(base).current,2);
 const fixed=availableSlots({...base,space:1});assert.equal(fixed.current,null);
 assert.ok(fixed.suggestions.length>12);assert.equal(fixed.suggestions[0].localStart,'2030-01-07T09:00');
 assert.ok(fixed.suggestions.every(s=>s.localStart.startsWith('2030-01-07')));
 assert.equal(availableSlots({...base,customerId:'other'}).current,null);
});
test('acepta hora manual fuera de la cuadrícula y de las sugerencias',()=>{
 const result=availableSlots({...base,start:'2030-01-07T15:07'});
 assert.equal(result.current,1);assert.ok(!result.suggestions.some(s=>s.localStart==='2030-01-07T15:07'));
 assert.ok(result.suggestions.some(s=>s.localStart==='2030-01-07T09:00'));
});
test('no inventa disponibilidad fuera del horario y explica los descansos',()=>{
 assert.equal(availableSlots({...base,hours:[]}).suggestions.length,0);
 const result=availableSlots({...base,start:'2030-01-07T17:30'});
 assert.equal(result.current,null);assert.match(result.reason,/duración completa/);
});
test('editar excluye la propia cita y los estados liberados no bloquean',()=>{
 assert.equal(availableSlots({...base,space:1,excludeId:'a'}).current,1);
 for(const status of ['CANCELLED','COMPLETED','NO_SHOW','ARCHIVED'])assert.equal(availableSlots({...base,space:1,records:base.records.map(r=>({...r,status}))}).current,1);
});
test('si no quedan huecos ese día ofrece alternativas del siguiente disponible',()=>{
 const result=availableSlots({...base,hours:[{day:2,start:'09:00',end:'18:00'}]});
 assert.ok(result.suggestions.length>12);assert.ok(result.suggestions.every(s=>s.localStart.startsWith('2030-01-08')));
});
