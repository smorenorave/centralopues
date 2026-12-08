import assert from "node:assert/strict";
import test from "node:test";
import { checkOrigin } from "../src/lib/request-origin";

const publicOrigin = "https://centralopues.online";
function request(origin?: string, extra: Record<string, string> = {}) {
  return new Request("http://localhost:3100/api/auth/login", {method:"POST", headers:{...(origin?{origin}:{}),...extra}});
}
test("permite el origen HTTPS configurado detrás del proxy HTTP", () => {
  assert.doesNotThrow(()=>checkOrigin(request(publicOrigin, {"sec-fetch-site":"same-origin"}),publicOrigin));
});
test("rechaza otros orígenes, null, HTTP y cabeceras forwarded falsificadas", () => {
  for(const origin of ["https://attacker.example", "null", "http://centralopues.online", "https://centralopues.online.attacker.example"])
    assert.throws(()=>checkOrigin(request(origin,{"x-forwarded-host":"attacker.example","x-forwarded-proto":"https"}),publicOrigin),/Origen/);
  assert.throws(()=>checkOrigin(request(publicOrigin,{"sec-fetch-site":"cross-site"}),publicOrigin),/Origen/);
});
test("mantiene clientes internos sin Origin y desarrollo local", () => {
  assert.doesNotThrow(()=>checkOrigin(request(),publicOrigin));
  assert.doesNotThrow(()=>checkOrigin(request("http://localhost:3100"),""));
  assert.throws(()=>checkOrigin(request(publicOrigin),""),/Origen/);
});
