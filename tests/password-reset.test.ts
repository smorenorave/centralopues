import assert from "node:assert/strict";
import test from "node:test";
import {
  createRecoveryChallenge,
  createRecoveryCode,
  decryptRecoveryCode,
  encryptRecoveryCode,
  normalizeIdentifier,
  normalizeRecoveryCode,
  readRecoveryChallenge,
  recoveryCodeHash,
  recoveryCodeMatches,
} from "../src/lib/password-reset";

process.env.AUTH_SECRET = "test-secret-with-more-than-thirty-two-characters";

test("normaliza correo, teléfono y códigos sin caracteres decorativos", () => {
  assert.equal(normalizeIdentifier("  Persona@Ejemplo.COM "), "persona@ejemplo.com");
  assert.equal(normalizeIdentifier("+57 (300) 123-4567"), "573001234567");
  assert.equal(normalizeRecoveryCode("abcde-f2345"), "ABCDEF2345");
});

test("genera códigos legibles con suficiente entropía práctica", () => {
  const codes = new Set(Array.from({ length: 100 }, createRecoveryCode));
  assert.equal(codes.size, 100);
  for (const code of codes) assert.match(code, /^[23456789A-HJ-NP-Z]{5}-[23456789A-HJ-NP-Z]{5}$/);
});

test("valida el código mediante hash y no acepta otro valor", () => {
  const hash = recoveryCodeHash("ABCDE-23456");
  assert.equal(recoveryCodeMatches("abcde 23456", hash), true);
  assert.equal(recoveryCodeMatches("ABCDE-23457", hash), false);
});

test("cifra el código para mostrarlo solo en el panel administrativo", () => {
  const encrypted = encryptRecoveryCode("ABCDE-23456");
  assert.notEqual(encrypted, "ABCDE-23456");
  assert.equal(decryptRecoveryCode(encrypted), "ABCDE-23456");
  assert.equal(decryptRecoveryCode(`${encrypted}alterado`), null);
});

test("el comprobante de validación queda ligado a solicitud y usuario", async () => {
  const token = await createRecoveryChallenge({ requestId: "request-1", userId: "user-1" });
  assert.deepEqual(await readRecoveryChallenge(token), { requestId: "request-1", userId: "user-1" });
  assert.equal(await readRecoveryChallenge(`${token}alterado`), null);
});
