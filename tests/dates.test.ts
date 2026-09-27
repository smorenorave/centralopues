import assert from "node:assert/strict";
import test from "node:test";
import { businessRanges, monthKey, zonedDateToUtc } from "../src/lib/dates";

test("convierte el inicio de día de Bogotá a UTC", () => {
  assert.equal(zonedDateToUtc(2026, 9, 7, "America/Bogota").toISOString(), "2026-09-07T05:00:00.000Z");
});

test("calcula rangos del negocio con semana iniciando el lunes", () => {
  const ranges = businessRanges(new Date("2026-09-09T15:00:00.000Z"), "America/Bogota");
  assert.equal(ranges.day.toISOString(), "2026-09-09T05:00:00.000Z");
  assert.equal(ranges.week.toISOString(), "2026-09-07T05:00:00.000Z");
  assert.equal(ranges.month.toISOString(), "2026-09-01T05:00:00.000Z");
});

test("genera la clave mensual usando la zona del negocio", () => {
  assert.equal(monthKey(new Date("2026-10-01T03:00:00.000Z"), "America/Bogota"), "2026-09");
});
