# Bonos y paquetes comerciales

Función general de Centralo en **Promociones → Bonos y paquetes**, disponible también en negocios de solo servicios.

Reutiliza Combo/ComboItem y sus API, aislamiento por businessId, vigencia, imágenes, precio de servidor y registro de componentes históricos de venta. No requiere nuevas tablas ni migraciones y conserva los combos existentes.

Permite varias referencias (productos, variantes o servicios), o una referencia con cantidad de al menos dos. Ejemplos: cinco masajes por 200 EUR, dos cremas por 45 EUR, limpieza facial más crema por 60 EUR. Los importes son ejemplos, no tarifas aprobadas.

El formulario permite buscar referencias, configurar cantidades y precio total, consultar la suma de precios individuales y el ahorro, y establecer vigencia opcional. En venta rápida aparece la categoría Bonos y paquetes.

## Alcance de esta versión

Se vende el contenido completo. Productos e insumos se descuentan al registrar la venta; su anulación restaura las existencias con la lógica comercial existente. La vigencia limita la oferta, no representa caducidad de un derecho adquirido por un cliente.

No incluye monedero, código canjeable, sesiones pendientes por cliente ni consumo diferido en citas. Para bonos prepagados que se utilizan en distintas visitas se necesita un registro de derechos y consumos independiente; no deben interpretarse las cantidades de este paquete como sesiones ya atendidas.

Los bonos importados de las imágenes de Amoramí permanecen como referencias de servicios: no se convierten automáticamente, pues su composición y reglas no están confirmadas.

## Verificación

- Pruebas de validación de paquetes repetidos, mixtos, vacíos, duplicados, cantidades, precios y vigencia.
- Integración local en negocio temporal: precio recalculado por servidor, venta mixta, descuento de productos e insumos, reversión al anular, venta de cinco servicios, filtrado por modalidad y rechazo de referencias de otro negocio.
- Los datos temporales se eliminan al terminar la prueba, sin tocar los negocios existentes.

Comandos: `node scripts/run-tsx.cjs --test tests/packages.test.ts tests/promotions.test.ts tests/money.test.ts` y `node scripts/run-tsx.cjs --env-file=.env tests/integration/packages.integration.ts` (este último exige la base local verificada en el puerto 3308 y servidor en 3100).
