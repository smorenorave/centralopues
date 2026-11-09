import assert from 'node:assert/strict';
import test from 'node:test';
import { paymentSummary } from '../src/lib/payment-summary';
test('distingue abono, deuda y pago completo por los cobros recibidos',()=>{
 assert.deepEqual(paymentSummary({status:'COMPLETED',total:150,payments:[{amount:50}]}),{paid:50,balance:100,label:'Abono parcial'});
 assert.equal(paymentSummary({status:'COMPLETED',total:150,payments:[]}).label,'Pendiente de pago');
 assert.deepEqual(paymentSummary({status:'COMPLETED',total:150,payments:[{amount:50},{amount:100}]}),{paid:150,balance:0,label:'Pagada'});
 assert.equal(paymentSummary({status:'VOIDED',total:150,payments:[]}).label,'Anulada');
});
