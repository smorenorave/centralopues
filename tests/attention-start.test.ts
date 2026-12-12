import test from "node:test";
import assert from "node:assert/strict";
import { attentionStartItems } from "../src/lib/attention-start";
import { AppError } from "../src/lib/app-error";

const service = (id: string, complete = true, procedure: { completedAt: Date | null } | null = null) => ({ id, complete, procedure });
const consentRequired = (error: unknown) => error instanceof AppError && error.status === 409 && error.code === "CONSENT_REQUIRED";

test("un servicio sin documentos no inicia la cita si otro tiene firma pendiente", () => {
  const items = [service("unrestricted"), service("consent", false)];
  assert.throws(() => attentionStartItems(items, "SCHEDULED", "unrestricted"), consentRequired);
  assert.throws(() => attentionStartItems(items, "SCHEDULED"), consentRequired);
});

test("una firma parcial no permite iniciar ni reanudar atención", () => {
  const items = [service("signed", true, { completedAt: null }), service("pending", false)];
  for (const status of ["SCHEDULED", "IN_PROGRESS", "PAUSED"]) {
    assert.throws(() => attentionStartItems(items, status, "signed"), consentRequired);
    assert.throws(() => attentionStartItems(items, status), consentRequired);
  }
});

test("todos los documentos completos habilitan el servicio elegido o el inicio general", () => {
  const items = [service("one"), service("two")];
  assert.deepEqual(attentionStartItems(items, "SCHEDULED", "two"), [items[1]]);
  assert.deepEqual(attentionStartItems(items, "SCHEDULED"), items);
});

test("reanudar no inicia servicios nuevos ni reinicia los finalizados", () => {
  const items = [service("new"), service("open", true, { completedAt: null }), service("finished", true, { completedAt: new Date() })];
  assert.deepEqual(attentionStartItems(items, "PAUSED"), [items[1]]);
  assert.throws(() => attentionStartItems([items[0], items[2]], "PAUSED"));
});

test("una cita sin requisitos documentales sigue disponible y no admite identificadores ajenos", () => {
  const items = [service("unrestricted")];
  assert.deepEqual(attentionStartItems(items, "SCHEDULED"), items);
  assert.throws(() => attentionStartItems(items, "SCHEDULED", "other"));
  assert.throws(() => attentionStartItems([], "SCHEDULED"));
});
