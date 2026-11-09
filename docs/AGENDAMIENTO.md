# Agendamiento de citas y bonos por cliente

Implementación local: 22 de octubre de 2026.

## Puesta en marcha

1. Abrir Configuración del negocio → **Agenda y espacios**.
2. Elegir la cantidad de espacios de trabajo simultáneos y agregar los intervalos de atención por día. Dos intervalos permiten dejar un descanso. Guardar agenda.
3. Opcionalmente definir la duración habitual de los servicios. Cuando no está definida, el formulario propone 30 minutos y pide revisarlos; cada cita conserva su duración acordada.
4. Abrir **Citas**, desde el menú, el acceso inferior o el dashboard. Hay vistas de día, semana, mes y listado.

No se ha supuesto el horario ni la cantidad real de cabinas de Amoramí. Su configuración inicial queda pendiente de completar por el administrador. Se usa la zona horaria del negocio (Europe/Madrid en Amoramí), independientemente de la del ordenador.

## Flujo comercial de bonos

En una cita nueva, cada tratamiento de un bono adquirido ofrece **Agendar varias sesiones**: fechas manuales o repetición semanal editable, hasta 50 citas por grupo y hasta el saldo disponible. Cada cita mantiene su hora local en la zona del negocio. La confirmación es transaccional: un conflicto de horarios, saldo o espacio revierte todo el grupo; reintentar con las mismas claves no duplica reservas. Las sesiones quedan reservadas, no consumidas. El grupo reemplaza en el borrador la sesión de esa misma línea de bono que aún no se había guardado; no modifica citas existentes. Los bonos con varios tratamientos se programan por tratamiento.

- **Promociones**: definir un paquete con servicios/cantidades/precio y activar **Bono de sesiones por cliente**. Este apartado solo configura la oferta; no administra atenciones.
- **Ventas**: vender el bono a un cliente identificado. La transacción crea su bono personal con nombre, servicios y cantidades adquiridas. Reintentar la misma venta no duplica el bono.
- **Citas**: seleccionar el cliente, consultar disponibles/reservadas/consumidas y pulsar **Agendar sesión**. Se pueden combinar sesiones cubiertas y servicios adicionales. Los adicionales muestran su precio; las sesiones cubiertas no vuelven a cobrarse.
- **Clientes → Bonos e historial de citas**: consultar saldos y antecedentes, con acceso a la agenda.

En Nueva cita también se puede abrir **Asignar un nuevo bono al cliente**. Usa las ofertas activas de Promociones y el mismo endpoint transaccional de Ventas, con clave de idempotencia. Permite pagar completo o después; los administradores también pueden registrar un anticipo inicial, creado junto con la venta y el bono en la misma transacción. No hay migración adicional. La compra es una confirmación independiente: cerrar o no guardar la cita no la anula. Tras asignar, se actualizan los bonos y se elige **Agendar sesión**. Los pagos completos en efectivo requieren confirmar el importe exacto; los abonos posteriores se mantienen en Ventas.

Los cambios posteriores de la promoción no alteran bonos vendidos. Los bonos sin utilizar de una venta anulada quedan inhabilitados. No se permite cambiar el cliente de una venta con bonos ni anularla mientras tenga sesiones reservadas o consumidas.

Los paquetes antiguos mantienen su comportamiento. Los servicios importados cuyo nombre contiene «bono» no se convierten automáticamente en derechos de sesiones: deben configurarse como paquetes con la opción correspondiente para futuras ventas. No se han reconstruido saldos históricos sin evidencia.

En la demo local de Amoramí se realizó una limpieza explícita: 28 bonos configurados y 39 referencias antiguas archivadas, con 10 casos pendientes de definición. Véase [el informe de limpieza](AMORAMI-LIMPIEZA-BONOS.md). Esta operación no se aplica a otros negocios.

Los servicios de bonos requieren cantidades enteras y referencias sin variantes. Los productos de paquetes mixtos son entregas, no sesiones. Se conserva la política de inventario existente: productos e insumos de la receta se descuentan al vender el paquete; finalizar sesiones no vuelve a descontarlos. El consumo de insumos por visita sería un cambio comercial posterior.

## Citas y atención

- Seleccionar un cliente existente o registrarlo en el formulario con los mismos campos y API de Clientes. La creación detecta coincidencias por documento, correo o nombre y teléfono dentro del negocio.
- Una cita puede tener varios servicios secuenciales. Se suman sus duraciones y ocupa un espacio durante ese intervalo.
- Se muestran los espacios libres antes de guardar y se vuelven a validar dentro de la transacción.
- No hay profesional fijo al reservar. Quien inicia queda como responsable. Una persona o un espacio con atención en curso o pausada no puede iniciar otra simultáneamente.
- Programada → En curso → Pausada → En curso → Finalizada. Se puede finalizar desde Pausada.
- Programada también admite Cancelada y No asistió; la ausencia solo después de la hora prevista. Cancelar o marcar ausencia libera la sesión reservada.
- Solo una cita Programada se edita o reprograma. Estados terminales no se reabren y las atenciones iniciadas no se cancelan mediante una transición ambigua.
- Los eventos llevan usuario y hora del servidor. Se muestran tiempo efectivo, transcurrido y pausas.
- Finalizar consume la sesión vinculada exactamente una vez. No genera automáticamente otra venta ni un cobro.
- Una cita conserva su precio acordado al editar notas o duración. Si cambia la fecha/hora se revisan las promociones vigentes al efectuar la reprogramación, se advierte en el formulario y el detalle muestra el total guardado.
- La agenda y el detalle se actualizan tras cada acción, al recuperar el foco y cada 30 segundos. Las acciones usan versión para evitar cambios sobre datos obsoletos.

## Configuración y permisos

- ADMIN configura espacios, horarios y duraciones, y controla cualquier atención.
- STAFF puede reservar y gestionar citas programadas. Una vez iniciada, controla su propia atención; no puede pausar/finalizar la de otro profesional.
- Retirar un espacio exige resolver previamente sus citas Programadas, En curso o Pausadas. Los cambios de horario no mueven ni eliminan citas existentes.
- Las pausas mantienen ocupado al profesional y al espacio. Una atención que se prolonga bloquea el inicio de otra en ese espacio; no reprograma automáticamente las siguientes citas.
- La agenda se ofrece en modalidades Servicios y Productos y servicios; no en Productos únicamente.

## Arquitectura e impacto

Se reutilizan Next.js App Router, Prisma/MySQL, autenticación y auditoría, Customer/Product/Promotion/Combo, cálculo de promociones, componentes visuales y tema del negocio. No se instalaron dependencias.

Migración aditiva `20261022010000_appointments_customer_bonds`:

- `ScheduleSettings`: capacidad y horarios por negocio.
- `ServiceBookingProfile`: duración habitual, sin duplicar el catálogo.
- `Appointment`, `AppointmentItem`, `AppointmentEvent`: reserva, importes/duraciones acordados y seguimiento.
- `CustomerBond`, `CustomerBondLine`: adquisición vinculada a una línea de venta y derechos de sesiones.
- `Combo.sessionPack`, false por defecto: opción explícita para nuevas adquisiciones de bonos.

Relaciones compuestas con businessId mantienen el aislamiento. El servidor obtiene el negocio de la sesión. Las mutaciones de agenda y las operaciones pertinentes de venta se serializan con bloqueo del negocio y transacciones ReadCommitted; así se validan tanto intervalos solapados como saldo de bonos. No se depende de una comprobación en el navegador.

La limpieza definitiva existente de negocios contempla las referencias nuevas antes de retirar ventas. No se alteran los controles que autorizan esa limpieza.

Se creó respaldo local antes de aplicar la migración, sin eliminaciones ni reconstrucción de datos. No se desplegó en producción.

## Validación

- TypeScript y ESLint en archivos del módulo e integración.
- Pruebas unitarias de zona horaria, cambio de horario estacional, intervalos/descansos, transiciones y tiempo efectivo.
- Integración local con negocio temporal: compra y saldo, repetición idempotente, concurrentes por espacio y por última sesión, cancelación/ausencia, pausas/finalización, reprogramación/precios, permisos, aislamiento y anulaciones.
- Regresión de paquetes existentes: productos, servicios, insumos, stock, anulación y modalidades.
- Batería general del proyecto: 67 pruebas.
- Revisión visual de agenda y configuración, incluida pantalla móvil.

Comandos:

```powershell
npm run typecheck
npm test
node scripts/run-tsx.cjs --env-file=.env tests/integration/appointments.integration.ts
node scripts/run-tsx.cjs --env-file=.env tests/integration/packages.integration.ts
```

Las pruebas de integración requieren el servidor local en 3100 y verifican que MySQL sea la demo local de 3308. Usan negocios temporales y limpian exclusivamente sus datos.

## Fuera de esta etapa

Recordatorios WhatsApp/correo, reservas públicas, vencimientos o transferencias de bonos, penalizaciones automáticas por ausencia, buffers de preparación no aprobados, y automatización del cobro al finalizar. Tampoco se gestionan equipos concretos ni especialidades de profesionales: la capacidad acordada corresponde a espacios numerados.

## Activar o desactivar Citas por negocio

En Configuración del negocio > Información del negocio > Módulo de citas, un administrador puede elegir Activado o Desactivado y guardar la configuración.

El campo Business.appointmentsEnabled es independiente por negocio. Su valor inicial es true para conservar el comportamiento existente. La migración 20261022020000_business_appointments_toggle añade el campo sin borrar registros.

Al desactivar, se ocultan los accesos de navegación, inicio y creación desde Clientes. La ruta /citas redirige al inicio y las API de agenda rechazan lecturas operativas y modificaciones. Los bonos y el historial siguen consultables desde Clientes; las ventas y los pagos permanecen disponibles. Las citas, los saldos, los horarios y los espacios se conservan al reactivar.

Validado con TypeScript, ESLint de archivos modificados y la prueba de integración local de agenda: permisos de administrador, bloqueo de API/ruta, reactivación, conservación de registros y aislamiento entre negocios. No se realizó revisión visual en navegador en esta entrega.
