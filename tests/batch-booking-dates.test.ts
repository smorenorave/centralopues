import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSessionDates} from '../src/lib/batch-booking-dates';
test('sesiones semanales conservan la hora local al cruzar el cambio de horario',()=>assert.deepEqual(buildSessionDates('2027-03-21T10:15',3,7),['2027-03-21T10:15','2027-03-28T10:15','2027-04-04T10:15']));
test('sesiones quincenales cruzan mes y año',()=>assert.deepEqual(buildSessionDates('2026-12-25T16:07',3,14),['2026-12-25T16:07','2027-01-08T16:07','2027-01-22T16:07']));
test('fechas libres requieren completar cada sesión',()=>assert.deepEqual(buildSessionDates('2026-11-04T09:00',3,0),['2026-11-04T09:00','','']));
test('rechaza fecha imposible y cantidades fuera de límite',()=>{assert.throws(()=>buildSessionDates('2026-02-30T10:00',3,7));assert.throws(()=>buildSessionDates('2026-11-04T10:00',51,7));});
