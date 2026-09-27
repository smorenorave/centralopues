# Arquitectura

## Principios

- **Aislamiento por negocio:** todas las entidades operativas tienen `businessId`; las API lo obtienen de la sesión y nunca del navegador.
- **Defensa en profundidad:** las relaciones críticas también usan claves foráneas compuestas con `businessId`, evitando relaciones entre filas de negocios diferentes a nivel de MySQL.
- **Cálculos del lado servidor:** el navegador ayuda a previsualizar, pero la API vuelve a validar precios, descuentos, pertenencia y existencias.
- **Consistencia transaccional:** venta, detalle, salida de inventario y auditoría se confirman o revierten como una unidad.
- **Idempotencia y concurrencia:** cada venta del navegador lleva una clave única; los descuentos de stock son actualizaciones condicionales y los deadlocks se reintentan de forma acotada.
- **Trabajo asíncrono:** tareas no interactivas viven en `BackgroundJob`; los workers reclaman filas de forma atómica y aíslan cada trabajo por `businessId`.
- **Historial antes que borrado:** productos, clientes y proveedores se archivan. Las ventas se anulan y su inventario se revierte con trazabilidad.
- **Capas pequeñas:** páginas y componentes presentan; rutas API validan y orquestan; `src/lib` concentra autenticación, fechas, dinero, datos y errores.

## Módulos y navegación

1. Dashboard: métricas accionables, balance mensual, ventas anuales, stock mínimo, insumos, rotación y clientes frecuentes.
2. Ventas: venta rápida, historial, detalle y anulación.
3. Productos: catálogo, variantes, precios heredados y recetas.
4. Servicios: referencias vendibles sin stock propio.
5. Insumos e inventario: materiales, costos, stock mínimo, alertas y movimientos.
6. Catálogo: vista comercial y PDF dinámico filtrable con productos, variantes, imágenes y precios actuales.
7. Clientes y proveedores: relaciones comerciales aisladas por negocio.
8. Gastos: costos operativos únicos o recurrentes.
9. Reportes: ingresos, costos directos, insumos, gastos y utilidad aproximada.
10. Configuración: perfil, logo, moneda y zona horaria del negocio.
11. Actividad: auditoría transversal por usuario, entidad, fecha y acción.
12. Administración principal: negocios, estados, usuarios, suscripciones, soporte temporal, eventos y auditoría global.

## Modelo de datos

```mermaid
erDiagram
  Business ||--o{ User : has
  Business ||--o{ Product : owns
  Business ||--o{ Customer : owns
  Business ||--o{ Supplier : owns
  Business ||--o{ Sale : owns
  Business ||--o{ Expense : owns
  User ||--o{ Sale : registers
  User ||--o{ Expense : registers
  Customer o|--o{ Sale : purchases
  Sale ||--|{ SaleItem : contains
  Product o|--o{ SaleItem : snapshots
  Product o|--o{ Product : variants
  Product ||--o{ ProductInput : recipe
  Product ||--o{ ProductInput : ingredient
  SaleItem ||--o{ SaleInputConsumption : snapshots
  Product ||--o{ InventoryMovement : tracks
  Sale o|--o{ InventoryMovement : causes
  Supplier }o--o{ Product : supplies
  Business ||--o{ AuditLog : records
  Business ||--o| Subscription : subscribes
  Plan ||--o{ Subscription : defines
  PlatformAdmin ||--o{ PlatformAdminAuditLog : performs
  Business ||--o{ PlatformAdminAuditLog : receives
  PlatformAdmin ||--o{ SupportSession : starts
  Business ||--o{ SupportSession : supports
  Business ||--o{ SystemEvent : reports
  Business ||--o{ BackgroundJob : schedules
```

`Product.type` diferencia `PRODUCT`, `SERVICE` e `INPUT`. Un producto puede tener variantes mediante `parentId`; `useParentPrice` decide si la variante hereda el precio. `ProductInput` representa la receta y `SaleInputConsumption` congela cantidad y costo de cada insumo realmente consumido.

`SaleItem` conserva nombre, SKU, costo y precio históricos aunque el producto cambie o sea archivado. `InventoryMovement` conserva el antes y después para reconstruir existencias. `Expense` registra costos operativos fuera de la venta. Los índices comienzan por `businessId` en las consultas habituales.

`Product.imagePath` y `Business.logoPath` guardan únicamente rutas privadas relativas. Los archivos normalizados se almacenan bajo `storage/businesses/<businessId>/products` o `business`; ninguna ruta se publica directamente. Los endpoints de medios obtienen el negocio de la sesión, consultan el registro dentro de ese negocio y verifican además que la ruta resuelta permanezca dentro de su carpeta. Una variante sin imagen propia puede presentar la imagen del producto padre.

## Catálogo PDF

`GET /api/catalog/pdf` consulta exclusivamente productos activos del negocio autenticado y calcula el precio efectivo de cada variante en el momento de la solicitud. La categoría, inclusión de productos agotados y orden se validan en el servidor. El PDF se genera en memoria, usa el logo o una marca de respaldo, convierte temporalmente WebP a JPEG compatible con PDF y se devuelve como descarga privada sin caché. No existe un archivo de catálogo fijo ni compartido entre negocios.

## Camino de una venta

1. La interfaz envía productos, cantidades, descuentos, cliente, método de pago y una clave de idempotencia.
2. La API valida el esquema y comprueba que todos los identificadores pertenecen al negocio autenticado.
3. El servidor recalcula el total en centavos.
4. Una transacción crea la venta y sus líneas, descuenta stock vendible y cada insumo de la receta con condiciones atómicas, congela costos y escribe movimientos y auditoría.
5. Si cualquier validación falla, no queda ningún cambio parcial.

Para efectivo, el servidor exige `cashReceived >= total` y guarda el cambio calculado. La interfaz solo lo previsualiza; la decisión final permanece en la transacción del servidor. Un índice único `(businessId, requestKey)` evita que un reintento HTTP cree otra venta.

## Cola y trabajos en segundo plano

`BackgroundJob` conserva tipo, negocio, carga JSON, planificación, intentos, propietario del bloqueo y error final. El worker recupera bloqueos abandonados después de 15 minutos, limita la concurrencia con `JOB_WORKER_CONCURRENCY` y reintenta a 1, 5 y 30 minutos. Actualmente procesa expiración de recuperaciones, purga diferida de negocios, generación de reportes e imágenes. Cada actualización de imagen incrementa una revisión en el producto: el worker descarta trabajos anteriores para impedir que una carga lenta sobrescriba la imagen más reciente.

Las operaciones de venta, inventario, promociones y combos siguen siendo síncronas porque el usuario necesita confirmación inmediata y consistencia transaccional. No se envían indiscriminadamente a la cola.

## Autenticación multi-negocio

El registro crea `Business` y su primer `User` administrador. El correo es globalmente único; al autenticarlo se obtiene automáticamente el `businessId`, que también se firma dentro del JWT. `requireSession` vuelve a consultar un usuario activo dentro del mismo negocio y exige que el negocio siga activo.

Se eligió inicialmente correo y contraseña con bcrypt. El teléfono está modelado para una fase OTP, pero SMS no se implementa sin un proveedor transaccional fiable; los niveles gratuitos no garantizan entrega para una plataforma productiva.

## Administración principal y soporte

`PlatformAdmin` es una identidad global separada de `User`: no tiene `businessId` y utiliza un JWT con audiencia propia y la cookie `centro_ops_platform_session`. Los endpoints bajo `/api/admin` revalidan que exista un superadministrador activo; una sesión normal de negocio no puede utilizarlos.

`Business.status` controla el estado operativo y se mantiene sincronizado con `active`, por lo que suspender o cancelar bloquea inmediatamente el acceso comercial. `Plan` y `Subscription` modelan el plan vigente, estado, periodo, vencimiento y renovación.

`SupportSession` requiere un motivo, pertenece a un administrador y a un negocio, expira en 30 minutos y habilita únicamente la vista central de diagnóstico. No sustituye la cookie del negocio ni permite ejecutar sus endpoints de escritura. `PlatformAdminAuditLog` registra inicio, consulta, cierre, cambios de cuenta, suscripción, usuarios y restablecimientos. `SystemEvent` conserva errores inesperados de API y los asocia al negocio cuando la sesión firmada permite identificarlo.

## Balance mensual

La utilidad estimada se calcula como ingresos de ventas completadas menos costo histórico de productos, costo congelado de insumos consumidos y gastos operativos activos. Es una métrica gerencial aproximada y no un estado contable ni tributario.

## Evolución recomendada

MySQL 8 es la base principal también en desarrollo local y aloja una cola adecuada para el volumen actual. Para muchas decenas de workers o tareas de altísimo volumen, se puede sustituir la implementación por Redis/SQS conservando la misma interfaz de encolado. Antes de operar con varias instancias se requieren limitación distribuida, sesiones revocables, pruebas E2E y copias automáticas. El directorio `storage/` requiere un volumen persistente en una sola instancia; para escalar horizontalmente debe reemplazarse por almacenamiento de objetos privado (S3, R2 o equivalente) manteniendo las mismas rutas autenticadas.
