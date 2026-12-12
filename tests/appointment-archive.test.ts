import test from 'node:test';
import assert from 'node:assert/strict';
import { appointmentArchiveChange } from '../src/lib/appointment-archive';
import { AppError } from '../src/lib/app-error';

const now = new Date('2026-12-12T15:00:00Z');
const base = {status:'SCHEDULED',version:3,activeSeconds:0,activeSince:null,hidden:false};
const statusError = (status:number) => (error:unknown) => error instanceof AppError && error.status === status;

test('solo administradores eliminan o recuperan citas aunque el usuario tenga permisos de agenda',()=>{
  for (const restore of [false,true]) assert.throws(()=>appointmentArchiveChange('STAFF',base,3,restore,now),statusError(403));
});

test('archivar una reserva o cancelación libera su espacio sin convertirla en atención finalizada',()=>{
  for (const status of ['SCHEDULED','CANCELLED','NO_SHOW']) {
    assert.deepEqual(appointmentArchiveChange('ADMIN',{...base,status},3,false,now),{
      status:'ARCHIVED',action:'ARCHIVED',activeSeconds:0,activeSince:null,
    });
  }
});

test('eliminar una atención activa detiene su reloj y conserva el tiempo efectivo',()=>{
  const active = {...base,status:'IN_PROGRESS',activeSeconds:120,activeSince:new Date('2026-12-12T14:58:30Z')};
  assert.deepEqual(appointmentArchiveChange('ADMIN',active,3,false,now),{
    status:'ARCHIVED',action:'ARCHIVED',activeSeconds:210,activeSince:null,
  });
  const paused = appointmentArchiveChange('ADMIN',{...base,status:'PAUSED',activeSeconds:120},3,false,now);
  assert.equal(paused.activeSeconds,120);assert.equal(paused.activeSince,null);assert.equal(paused.status,'ARCHIVED');
});

test('eliminar una finalizada conserva COMPLETED para mantener consumidas sus sesiones de bono',()=>{
  assert.deepEqual(appointmentArchiveChange('ADMIN',{...base,status:'COMPLETED',activeSeconds:1800},3,false,now),{
    status:'COMPLETED',action:'HIDDEN_FROM_AGENDA',activeSeconds:1800,activeSince:null,
  });
});

test('recuperar una archivada no reserva espacio ni una sesión de bono',()=>{
  assert.deepEqual(appointmentArchiveChange('ADMIN',{...base,status:'ARCHIVED',activeSeconds:120},3,true,now),{
    status:'CANCELLED',action:'RESTORED',activeSeconds:120,activeSince:null,
  });
  assert.throws(()=>appointmentArchiveChange('ADMIN',{...base,status:'COMPLETED',hidden:true},3,true,now),statusError(422));
});

test('rechaza versiones antiguas y una segunda eliminación',()=>{
  assert.throws(()=>appointmentArchiveChange('ADMIN',base,2,false,now),statusError(409));
  assert.throws(()=>appointmentArchiveChange('ADMIN',{...base,status:'ARCHIVED'},3,false,now),statusError(409));
  assert.throws(()=>appointmentArchiveChange('ADMIN',{...base,status:'COMPLETED',hidden:true},3,false,now),statusError(409));
});
