# Usuarios y permisos

## Administración del negocio

El panel `/usuarios` permite crear colaboradores, asignar perfiles reutilizables,
permitir o denegar permisos individuales y cerrar sesiones. Una denegación
individual prevalece sobre los perfiles. Las cuentas ADMIN mantienen el control
del negocio; SuperAdmin pertenece a la administración de plataforma y se gestiona
por separado. La migración conserva como ADMIN a los usuarios empresariales
existentes, según la decisión del propietario.

Para delegar la agenda:

Para un colaborador externo que solo deba ver sus datos, editar el usuario y
pulsar **Configurar agenda y clientes propios**, luego guardar. Este ajuste activa
la consulta y creación, aplica el alcance `OWN` a citas y clientes y bloquea los
módulos comerciales, incluso si un perfil los concede. Las citas se filtran por
creador, no por profesional asignado. Los clientes antiguos sin evidencia de
autoría no se asignan al colaborador. La administradora conserva la consulta global.

En este modo las reservas se crean con cliente propio, servicios activos y sus
respectivas duraciones. El servidor utiliza el mismo flujo de reservas comercial,
pero solo devuelve nombres y duraciones al colaborador, sin precios ni costos.
Si el servicio no tiene una duración configurada, debe indicarse antes de reservar.
La agenda tiene vistas de día, semana y mes, usa la zona horaria del negocio y
consulta disponibilidad en servidor sin devolver citas ni clientes ajenos.
Las sugerencias de horarios son orientativas y se revalidan al guardar.
Las búsquedas, duplicados, enlaces directos, modificaciones y reintentos aplican el
mismo filtro por creador. Los cambios de alcance cierran las sesiones abiertas.

1. Añadir los perfiles iniciales desde Usuarios y permisos.
2. Crear tipos de reserva con nombres operativos y asociarlos a servicios internos.
3. Crear un colaborador con el perfil Asistente de agenda.
4. Elegir alcance de citas del negocio o solo asignadas, y autorizar por separado
   teléfono, notas operativas y cancelación cuando sean necesarios.

Los colaboradores usan `/api/calendar`, con respuestas limitadas. Los servicios,
precios, cobros y notas privadas de la agenda administrativa no forman parte de
esas respuestas. Catálogo e inventario sí contienen información comercial: sus
permisos no deben concederse a una cuenta destinada exclusivamente al calendario.

## Controles implementados

- Políticas de rutas y autorización en servidor, además de navegación y acciones.
- Perfiles por negocio, excepciones individuales y relaciones entre usuarios y
  perfiles restringidas al mismo negocio.
- Sesiones persistentes, revocación al cambiar accesos, expiración absoluta de
  diez horas y por inactividad de una hora.
- Revalidación de acceso en transacciones de escritura con bloqueo del negocio.
- Protección del último administrador y auditoría de cambios y denegaciones.
- Permiso independiente de inventario para crear o ajustar existencias desde
  productos y variantes; archivar variantes requiere permiso de eliminación.

## Validación local

En producción detrás de un proxy, configurar `APP_ORIGIN` con el origen público
exacto (por ejemplo, `https://centralopues.online`). La comprobación de solicitudes
de escritura usa este valor en lugar de la URL HTTP interna de Next. No confía en
cabeceras `X-Forwarded-*` suministradas por clientes. En desarrollo puede quedar
vacío para validar contra el origen local de la solicitud.

`npm test` ejecuta las pruebas unitarias con dos procesos concurrentes para evitar
agotar memoria al transformar TypeScript. `npm run typecheck` y `npm run lint`
comprueban tipos y código fuente; los directorios generados `.next*` se excluyen
del lint, también en aplicaciones anidadas.

Con MySQL local migrado y Next en el puerto 3107:

```powershell
node scripts/run-tsx.cjs --env-file=.env tests/integration/access-control.integration.ts
```

La prueba crea negocios temporales y elimina sus datos al terminar. Verifica
agenda mínima, denegaciones directas por API, aislamiento, revocación, permisos
por campo, último administrador, SuperAdmin y permisos de inventario en variantes.
`ACCESS_TEST_URL` permite elegir otro servidor local.

## Alcance pendiente

Esta entrega no implementa MFA, invitaciones por correo ni una copia externa
inmutable de auditoría. Importaciones, caja, conciliación, documentos y ciertas
operaciones comerciales amplias siguen reservados a administradores. La validación
local no equivale a un despliegue ni a una aceptación visual completa en producción.

## Valores por cita

Los permisos `appointments.price.override` y `appointments.duration.override` permiten fijar precio y duración al crear una cita propia. Se asignan por separado y no se incluyen en los perfiles básicos. No conceden acceso al catálogo, costos ni datos de otros usuarios. El servidor valida los permisos, recalcula disponibilidad y guarda el importe solo en la cita; reprogramar conserva ese importe.

Los servicios con `appointmentValuesRequired` abren precio y duración vacíos en cada nueva reserva. Ambos son obligatorios; el cero es un precio explícito válido. El valor interno de catálogo no se utiliza para reservarlos sin precio.

El permiso `appointments.service.detail` permite añadir un motivo al crear una valoración, por ejemplo «Valoración: masaje relajante». Se guarda en el nombre de la línea de esa cita y se conserva al reprogramar; el servicio general mantiene su nombre.

En Usuarios y permisos → Editar usuario → Servicios que puede agendar, el administrador puede limitar los servicios seleccionados. `allowedServiceIds=null` permite todos; una lista vacía no permite ninguno. El servidor filtra la oferta y rechaza reservas/disponibilidad de servicios fuera de la lista. La restricción no borra citas existentes ni limita al administrador.

El permiso `appointments.occupied.read` añade bloques anónimos de otras citas activas del negocio al calendario propio. Solo devuelve inicio, fin y espacio; no devuelve identificadores, clientes, servicios, precios ni notas. No concede lectura detallada ni edición de citas ajenas.
