# Revisión Amaor Ami — 3 de noviembre de 2026

## Diagnóstico y alcance comprobado

Arquitectura: Next.js/React, API por módulos, Prisma/MySQL, agenda transaccional con bloqueo por negocio, ventas con líneas e insumos, pagos separados y conciliación bancaria. Se conservaron los componentes y datos existentes.

| Prioridad | Hallazgo y causa | Resultado |
|---|---|---|
| Crítica | Finalizar cita solo cerraba procedimientos; no existía relación con Sale | Relación opcional y única Appointment.saleId; finalización y venta en la misma transacción |
| Crítica | Servicios sueltos no tenían cobro desde la cita | Sección de venta y pago de servicios; anticipos y pagos parciales reutilizan SalePayment |
| Alta | Duplicar una petición de abono podía duplicar un pago parcial | Clave de petición y comprobación bajo bloqueo del negocio |
| Alta | No había arqueo diario; conciliación bancaria no equivale a cierre de caja | Pantalla Caja con cobros por fecha, medio, origen y cierres conservados en auditoría |
| Alta | Bonos aparecían antes de servicios y ocupaban todo el formulario | SERVICIOS antes de BONOS, títulos grandes, secciones diferenciadas y lista de servicios acotada |
| Alta | No se podía retirar el bono completo de la selección ni gestionar sus reservas juntas | Quitar de selección, restaurar selección y cancelación confirmada de reservas programadas |
| Alta | Cambiar de cliente convertía sesiones de bono en servicios cobrables | Se retiran las sesiones del cliente anterior; se conservan solo servicios independientes |
| Media | Dashboard y reportes llamaban ingresos al total vendido, incluso crédito | Etiquetas de ventas registradas; caja muestra cobros efectivos |
| Media | Enlaces a citas fuera del intervalo visible no abrían el detalle | Consulta directa por ID, con aislamiento de negocio, y navegación a su fecha |
| Media | El pie del menú mostraba Administrador también a personal | Etiqueta según rol; caja solo para administración |
| Alta, datos | Nombre de un bono indica 4 sesiones, pero su composición visible tiene 5 | No se alteró el catálogo ni la historia. Revisar manualmente nombre y composición antes de nuevas ventas |

Se revisó el código de los módulos y las conexiones de agenda, clientes, servicios, bonos, ventas, pagos, dashboard, reportes, conciliación, permisos y documentos. Se recorrieron en navegador las pantallas principales de dashboard, clientes, servicios, ventas, promociones/bonos y conciliación, y se comprobó el orden del formulario de citas. Esto no equivale a una auditoría exhaustiva de todos los formularios y todas sus combinaciones.

## Implementación y decisiones

- Migración aditiva `20261103010000_appointment_sales`: campo nullable, unicidad y clave foránea compuesta que impide cruzar negocios. No se rellenan ventas históricas automáticamente.
- Motor de ventas extraído a `src/lib/sale-create.ts`, compartido con el punto de venta. Conserva consumo de insumos, costes, promociones del POS y auditoría. La cita factura su precio acordado, no el precio actual del catálogo.
- Al finalizar, se facturan exclusivamente líneas sin bono. Las citas que solo contienen bonos no generan otra venta. La venta nueva queda pendiente de cobro; no se inventa efectivo ni método de pago.
- Se puede preparar la venta antes de atender para registrar un anticipo. Finalizar reutiliza esa misma venta. Preparar una venta consume insumos conforme al comportamiento existente del motor de ventas y fija los servicios de la cita; la edición posterior queda bloqueada para evitar descuadres.
- Se puede vincular una venta previa completa del mismo cliente que coincida exactamente en productos, cantidades, importes y sin descuentos. No se admite reutilizarla en otra cita ni vincular una compra de bonos como venta de servicios. Ventas con varios consumos futuros, descuentos globales o cantidades destinadas a varias citas requieren un diseño de derechos de consumo más amplio.
- Quitar sesiones de esta cita es reversible y local al formulario; el bono continúa visible y disponible. La cancelación de reservas es una acción independiente de administración, y Ver venta abre la compra asociada. Cancelar reservas requiere confirmación con lista de citas e incluye la cita completa cuando mezcla servicios. Solo afecta a SCHEDULED; no borra citas, bonos, pagos, firmas ni atenciones realizadas. Solo administración puede ejecutar la cancelación conjunta.
- Caja cuenta pagos, no sesiones realizadas, y separa servicios, bonos y otros mediante reparto proporcional de los cobros de compras mixtas. Los medios se conservan por pago, incluso cuando la venta es a crédito.
- Cierre de efectivo = fondo inicial + cobros en efectivo − salidas declaradas. El importe contado genera una diferencia visible. Gastos no se descuentan automáticamente porque el módulo actual no especifica el medio de pago.
- Los cierres son instantáneas append-only guardadas en AuditLog, con usuario y momento. Un nuevo cierre conserva el anterior y exige motivo; no bloquea ventas o abonos posteriores. No constituye una liquidación fiscal ni un sistema contable completo.
- Permisos clínicos y bloqueos de consentimiento continúan operativos. Registrar abonos, preparar anticipos, vincular ventas y caja respetan el rol administrador existente.

## Validación

- Suite existente: 77/77 pruebas aprobadas.
- `tests/integration/appointment-billing.integration.ts`: aprobada. Servicios finalizados, no duplicación al repetir estado, caja sin cobro, pagos parciales y completos con distintos medios, reintento del mismo pago, anticipos, bonos puros, citas mixtas, venta anterior, restricciones por usuario/negocio, cancelación de reservas y conservación del cierre anterior.
- `tests/integration/clinical.integration.ts`: aprobada tras la integración. Consentimientos, bloqueos de inicio, firma PDF, renovación, fotos, retención, permisos y aislamiento.
- Compilación de producción completada correctamente (Next.js), TypeScript sin errores y lint aprobado con una advertencia preexistente de dependencia de useEffect en ProductVariantsManager.
- Las pruebas usan negocios temporales, sin modificar registros históricos de la demo.
- Verificación visual: orden SERVICIOS → BONOS comprobado en el navegador. Se añadieron reglas responsive. La herramienta de viewport falló con `browser.user is unavailable`; NO se da por validada la experiencia completa en móvil/tablet ni se sustituye esa comprobación por una afirmación de compatibilidad.

## Recomendaciones priorizadas

1. **Alta / media:** modelar devoluciones como movimientos propios. Anular una venta no debe confundirse con devolver físicamente dinero; los cierres guardados deben seguir conservándose.
2. **Alta / media:** registro estructurado del medio de pago en gastos y retiradas, para automatizar salidas de caja. Ahora son declaradas en el arqueo.
3. **Alta / baja:** revisar discrepancias entre nombre/composición del catálogo de bonos, sin reescribir compras históricas. Mostrar siempre las cantidades efectivas y el número de venta.
4. **Alta / media:** pruebas de aceptación en teléfonos y tablet reales, especialmente selección de varios servicios, firmas y formularios largos.
5. **Media / media:** derechos de consumo para compras anticipadas de varios servicios que se usan en distintas citas, con vinculación por línea y cantidad; no emparejar ventas automáticamente solo por precio.
6. **Media / baja:** buscador y filtros de saldo/fecha en ventas y bonos; resumen del día con próximas citas y pendientes de cobro.
7. **Media / media:** paginación de ventas (actualmente primeras 300), filtros server-side y consulta directa de ventas antiguas.
8. **Media / media:** completar auditoría visual de inventario, proveedores, importaciones, catálogo público, configuración avanzada y todos los estados vacíos/error. No se afirma haber probado exhaustivamente estos flujos.
9. **Media / alta:** permisos específicos de caja/cobro separados del rol administrador general y tratamiento formal de rectificaciones de citas ya facturadas.

## Uso

1. Citas → Nueva cita: servicios primero, bonos después; quitar sesiones desde el resumen o desde Quitar sesiones de esta cita; el bono permanece visible.
2. Cita → Finalizar: se registra la venta de servicios; revisar «Venta y pago de servicios» y registrar cobro.
3. Si pagó antes: preparar venta y registrar abono, o vincular la venta previa exacta antes de finalizar.
4. Cierre de caja: seleccionar día, revisar cobros, declarar fondo/salidas/efectivo contado y guardar el cierre.

## Ajuste de horarios (2026-11-03)

- La consulta de disponibilidad ya no abre un modal ni exige elegir una sugerencia. La hora manual se valida de forma independiente.
- Se muestran los huecos del día completo en pasos de 15 minutos, incluyendo alternativas anteriores a la hora seleccionada. Si ese día no hay huecos, se muestra el siguiente día disponible dentro del intervalo de búsqueda.
- Elegir una sugerencia conserva la asignación automática de espacio cuando estaba seleccionada.
- La consulta incluye desde medianoche para detectar reservas que afecten a sugerencias anteriores.
- Se conservan las validaciones del servidor: duración completa dentro del horario de atención, descansos, solapamientos del cliente y ocupación del espacio.
- Pruebas de reglas y disponibilidad: 10 aprobadas, incluyendo hora manual 15:07, exclusión de la propia cita y estados liberados.

## Reserva múltiple de sesiones

- Ventana independiente con preparación, revisión y confirmación de éxito.
- Frecuencia semanal, quincenal o fechas libres; cada fecha se edita individualmente y conserva la hora local al cambiar de mes o de horario estacional.
- Disponibilidad por sesión; sugerencias plegadas inicialmente y después de seleccionarlas.
- La API conserva el guardado atómico del grupo y las claves de reintento. Un conflicto identifica la sesión y revierte las nuevas reservas del grupo.
- Al volver al borrador, se retiran solo las sesiones de ese servicio incluidas en la reserva múltiple. Los otros servicios permanecen. Ver en la agenda abre otra pestaña para conservar el borrador.
- Verificado: 9 pruebas de fechas/disponibilidad; integración aislada de conflicto, reversión, tres reservas correctas y reintento sin duplicar citas ni ventas. Revisión visual en navegador de preparación y resumen quincenal, sin guardar citas de la demo.
