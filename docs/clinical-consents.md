# Historial clínico-estético y consentimientos

## Análisis de la arquitectura existente

El proyecto utiliza Next.js 15 App Router, React 19, Prisma 6 y MySQL. `Business` delimita los negocios; las relaciones comerciales utilizan identificadores compuestos con `businessId`. `requireSession` consulta al usuario activo en cada petición. Los roles existentes son `ADMIN` y `STAFF`.

Se reutilizan `Customer`, `Product` de tipo `SERVICE`, `CustomerBond` / `CustomerBondLine`, `Appointment` / `AppointmentItem`, `User`, `AppointmentEvent` y `AuditLog`. La agenda ya bloquea el negocio durante transiciones concurrentes y dispone de control optimista por versión. El historial anterior mostraba citas y bonos, pero no procedimientos individuales, documentos clínicos, versiones ni firmas.

No se han sustituido el motor comercial, los bonos, el calendario, las ventas ni los pagos. El árbol contenía cambios locales anteriores; permanecen en su sitio.

## Modelo añadido

| Entidad | Finalidad |
|---|---|
| DocumentTemplate / DocumentVersion | Banco de plantillas y PDF versionados; los originales históricos permanecen disponibles |
| ServiceDocumentRequirement | Documento obligatorio de un servicio, versión vigente, nivel de firma y vigencia; firma reutilizable entre sesiones |
| ClinicalAccess | Permisos explícitos por usuario: consultar, registrar, recoger firmas y descargar |
| ClinicalProfile | Antecedentes cifrados y revisión; las versiones anteriores se conservan cifradas en auditoría |
| ConsentSignature | PDF completo firmado, identidad, profesional, cita, sesión, servicio, bono, versión, fechas y evidencias |
| ProcedureRecord / ConsentUse | Inicio y finalización individual, observaciones y documentos efectivamente utilizados, incluyendo firmas reutilizadas |
| ClinicalPhoto | Fotografía cifrada vinculada a un procedimiento y a una autorización de fotografías |
| ClinicalGovernance / ClinicalHold | Política de conservación jurídicamente revisada y retención legal por cliente |

Migraciones aditivas: `20261023010000_clinical_consent`, `20261023020000_clinical_session_integrity` y `20261023030000_clinical_retention`. Las claves foráneas compuestas impiden cruces de negocio y protegen las relaciones de sesión. La información clínica utiliza `RESTRICT`; no desaparece al borrar comercialmente un negocio.

## Uso

1. Administración abre **Documentos** y concede acceso clínico únicamente al personal autorizado. Ser administrador no permite leer historias por sí solo.
2. Publica un PDF y selecciona una categoría: tratamiento, fotografías, valoración o privacidad. El PDF se normaliza, se retiran anotaciones y se conserva la versión que posteriormente se muestra al cliente. Revisar visualmente los formularios PDF antes de utilizarlos; la normalización está destinada a documentos estáticos.
3. En la creación/edición del servicio activa **Este servicio utiliza documentación**. La casilla muestra la carga de PDF para ese servicio; también puedes seleccionar documentos del banco. Los requisitos nuevos usan firma simple presencial. En un bono, el cliente firma una vez por servicio y reutiliza la firma vigente en las siguientes sesiones de ese mismo bono. Un bono nuevo exige otra firma; los servicios independientes se firman en cada cita. Servicio y requisitos se guardan en una misma transacción. También pueden administrarse desde el banco.
4. La cita calcula requisitos para cada servicio, incluidos los procedentes de bonos. Verde significa completo; amarillo, confirmación de lectura pendiente; rojo, firma obligatoria pendiente o inválida. Los colores tienen etiquetas de texto.
5. Al pulsar **Iniciar servicio** o **Iniciar atención**, se vuelven a consultar los requisitos y se abre el primer documento pendiente. Se presenta el PDF completo, nombre del cliente, confirmación de lectura y declaración de verificación presencial de identidad por el profesional. El cliente dibuja su firma con dedo, lápiz o ratón. **Guardar firma y continuar** conserva la copia firmada y presenta el siguiente documento pendiente; cuando se completan los requisitos se solicita el inicio al servidor. Cancelar interrumpe el inicio y conserva las copias ya firmadas. También se puede revisar y firmar anticipadamente con **Revisar y firmar consentimiento**.
6. El servidor vuelve a comprobar versión, permisos, vigencia y revisión clínica, y conserva el PDF original completo más una página de evidencias y un adjunto JSON. Un reintento válido no genera una segunda firma.
7. **Iniciar atención**, **Iniciar servicio** y **Reanudar** exigen que todos los documentos de la cita estén completos. Aunque el servicio elegido no tenga documentos, no se cambia la cita a «En atención» mientras otro servicio tenga una firma o confirmación pendiente. La interfaz presenta los documentos pendientes consecutivamente y el servidor vuelve a validarlos antes de iniciar. Cancelar la revisión no inicia la atención. Reanudar solo reactiva procedimientos ya iniciados, sin iniciar los restantes.
8. El profesional registra observaciones y finaliza cada procedimiento. La cita no puede finalizar si contiene procedimientos que nunca se iniciaron. Las sesiones comerciales mantienen el cómputo existente por estado de cita.
9. En **Clientes → Ver ficha y documentos firmados**, la sección **Documentos firmados** aparece al principio. **Ver documento firmado** abre la copia completa dentro de la ficha, con navegación entre páginas y **Ver firma · última página** (o **Ver confirmación** para lectura confirmada). Se conservan visibles las copias vencidas o revocadas. **Descargar PDF firmado** requiere permiso de descarga; las verificaciones y la revocación autorizada están en **Más opciones del documento**. El resto de la ficha mantiene procedimientos, antecedentes, pendientes, fotografías, bonos y citas.
10. Solo administración puede usar **Eliminar de la agenda**, también en citas iniciadas o finalizadas. Las iniciadas se archivan y su reloj se detiene; las finalizadas desaparecen de la agenda habitual conservando las sesiones consumidas. Se consultan en **Archivada** y mantienen documentos e historial. Una cita retirada no permite finalizar sus procedimientos abiertos.
11. En **Ventas**, administración dispone de **Eliminar venta** en la fila y el detalle. Debe indicar el motivo y retirar antes las citas o reservas vinculadas; los cobros conciliados deben desvincularse primero en Conciliación bancaria. La venta queda anulada y deja de contar en caja y estadísticas; sus bonos quedan inactivos. Los pagos y documentos históricos se conservan, sin efectuar devoluciones de dinero. Si hubo atención, no se repone automáticamente el inventario utilizado. Las ventas sin atención mantienen la devolución de stock existente. La vista inicial muestra **Vigentes**; el historial está en **Eliminadas / anuladas**.

Si una cita ya tiene firmas, su reprogramación se rechaza: se conserva la cita original y se crea una nueva reserva. No se cambian las asociaciones históricas. No hay bypass de consentimiento ni excepción administrativa silenciosa.

## Vigencia y automatización

- Sin requisitos configurados: no se exige documento ni firma.
- Una firma solo se reutiliza para el mismo cliente, negocio, servicio y línea del bono comprado, con la misma versión y revisión clínica, el nivel exigido y dentro de su vigencia. Comprar otro bono exige otra firma aunque contenga el mismo servicio.
- En servicios independientes, la firma solo sirve para su `AppointmentItem` original: otra cita o servicio independiente requiere una nueva firma. No se reutilizan firmas entre servicios independientes y bonos. Un reintento de firma en el mismo servicio de la cita sigue siendo idempotente.
- Dentro del mismo bono y servicio, cambiar de cita o sesión no renueva la firma. `ConsentUse` registra las sesiones posteriores. El campo heredado `everySession` no cambia este alcance y se guarda como `false` al editar requisitos. La confirmación de lectura y la autorización de fotografías respetan el mismo alcance.
- Se respeta tanto el vencimiento guardado al firmar como el plazo actual; ampliar el plazo no revive firmas vencidas.
- Publicar una nueva versión actualiza los requisitos asociados y exige renovación. No modifica los PDF anteriores.
- Cambiar antecedentes exige renovación; guardar exactamente el mismo contenido no incrementa la revisión. Esta política es deliberadamente conservadora: actualmente cualquier cambio del bloque clínico cuenta como relevante.
- Las firmas revocadas permanecen visibles con su estado; no habilitan tratamientos nuevos.
- El bono muestra requisitos por servicio y reutiliza su primera firma vigente; las firmas de otros bonos no completan sus requisitos. La vigencia se vuelve a comprobar al iniciar cada sesión.
- `ConsentUse` documenta la reutilización en cada nuevo procedimiento y permite seguir el bono a través de su línea y sesión.

## Firma y seguridad

La implementación disponible es **firma electrónica simple presencial** y confirmación electrónica de lectura. No se presenta como firma avanzada, cualificada, firma PAdES ni sello de tiempo cualificado. Los niveles `ADVANCED` y `QUALIFIED` se pueden configurar, pero quedan bloqueados: requieren integrar un proveedor de confianza, validar sus resultados y conservar sus evidencias. Nunca se sustituyen automáticamente por un dibujo.

Se conservan UUID, fecha UTC del servidor, identidad del cliente, profesional que identifica al firmante, consentimiento de lectura, versión y hash del documento, revisión clínica y asociaciones de tratamiento. El desafío de firma autenticado caduca a los 30 minutos. No se recogen biometría dinámica, copias de DNI ni IP por defecto.

PDF, evidencias, fotografías, antecedentes y notas se cifran con AES-256-GCM y datos autenticados del negocio. Los PDF llevan SHA-256 y las evidencias HMAC-SHA256 con contexto de uso. La verificación compara también los metadatos críticos con la evidencia autenticada. El inicio comprueba la integridad de los documentos utilizados. No existen endpoints para sobrescribir un PDF firmado; revocar y renovar son operaciones distintas.

Las claves están en `CLINICAL_ENCRYPTION_KEY`, separadas de `AUTH_SECRET`. El administrador de infraestructura que controle simultáneamente aplicación, clave y base de datos no queda neutralizado por este diseño: para ese riesgo deben añadirse custodia externa, sellado de tiempo y almacenamiento inmutable. Las auditorías existentes no constituyen un registro WORM.

Se auditan accesos, descargas, verificaciones, cambios, firmas, procedimientos y fotografías. Las rutas privadas usan `Cache-Control: no-store`, consultas por negocio y permisos en servidor. Las fotografías se decodifican y regeneran, eliminando EXIF/GPS. Tener permiso de visualización permite técnicamente capturar el contenido mostrado; el permiso de descarga controla la acción explícita de exportar, no es DRM.

## Conservación, eliminación y copias

La política se configura en el banco con comunidad autónoma, actividad (no sanitaria, sanitaria o mixta), días y base jurídica; exige confirmación de revisión jurídica. El usuario ha confirmado que los centros realizan tanto estética no sanitaria como medicina estética; la interfaz propone actividad mixta. Para centros sanitarios y mixtos se impone un suelo conservador de 1.827 días, que **no sustituye** plazos autonómicos o especiales superiores. La comunidad autónoma todavía debe concretarse. Al aplicarse una política por expediente completo, los centros mixtos conservan el conjunto conforme al plazo sanitario configurado; una clasificación más granular exige validar finalidad y conservación por tipo documental.

El cálculo toma la última finalización/inicio de procedimiento, firma, actualización clínica o fotografía del cliente. Es un criterio conservador por expediente completo, no una clasificación legal por tipo de documento. No se elimina automáticamente. Desde la ficha, administración con permiso clínico puede eliminar después del plazo y mediante confirmación expresa. Se bloquea con citas o procedimientos abiertos y con retención legal. Se eliminan también versiones clínicas cifradas en auditoría y motivos de revocación; queda una constancia mínima con cantidades y hashes. Las citas y ventas permanecen sujetas a su política comercial propia. Revisar cualquier información sanitaria que se hubiera escrito previamente en campos generales.

`scripts/backup-mysql.mjs` ya copia toda la base, incluyendo los nuevos blobs cifrados. Mantener la clave en una copia separada y protegida; probar restauración y definir caducidad de copias y propagación de supresiones. El módulo no configura el proveedor de backups ni borra automáticamente sus copias. No ejecutar una purga genérica del negocio para resolver un expediente sujeto a conservación.

## Instalación y operación

1. Instalar dependencias (`npm install`) y aplicar migraciones (`npx prisma migrate deploy`) en el entorno elegido con su copia de seguridad.
2. Configurar una clave independiente de 32 bytes expresada en 64 caracteres hexadecimales en un gestor de secretos. No sustituirla mientras existan documentos sin un proceso de recifrado. `node scripts/init-clinical-key.mjs` está limitado a la base local de desarrollo y no imprime la clave.
3. Regenerar Prisma (`npx prisma generate`) y reiniciar la aplicación. Si Windows mantiene el DLL del motor abierto, detener el servidor durante la regeneración normal.
4. Activar HTTPS, control de acceso al servidor/BD, copias cifradas, monitorización y restauraciones verificadas. Los documentos no se sirven desde directorios públicos.
5. Conceder permisos, revisar las plantillas completas y configurar los requisitos. Validar la política jurídica antes de usar eliminación. No cambiar la zona horaria ni moneda de otros negocios: para España configurar `Europe/Madrid` o la zona correspondiente y EUR en las preferencias existentes.

## Validación jurídica pendiente

El software no determina si un establecimiento es sanitario ni la licitud de cada tratamiento. Deben validarse la comunidad autónoma, actividad, profesional habilitado, bases de los artículos 6 y 9 RGPD, información al interesado, contratos de encargados, transferencias, evaluación de impacto cuando proceda, conservación por clase documental y riesgo probatorio de cada consentimiento.

El consentimiento para el procedimiento, el eventual consentimiento de protección de datos y la autorización de fotografías son finalidades distintas. Una fotografía de seguimiento no autoriza publicidad ni redes sociales. La aplicación solo admite firmas del cliente presente: menores, representantes, apoyos a personas con discapacidad y firma remota necesitan flujos específicos antes de habilitarse.

Fuentes oficiales consultadas el 23/10/2026:

- [RGPD, Reglamento (UE) 2016/679](https://eur-lex.europa.eu/legal-content/ES/TXT/?uri=CELEX:32016R0679): finalidad, minimización, datos de salud y seguridad.
- [LOPDGDD, Ley Orgánica 3/2018](https://www.boe.es/eli/es/lo/2018/12/05/3/): obligaciones nacionales, incluyendo bloqueo de datos cuando corresponda. La retención legal implementada evita la eliminación; no equivale al flujo completo de bloqueo del artículo 32, que exige restringir también la visualización y debe desarrollarse según el procedimiento jurídico del centro.
- [eIDAS, Reglamento (UE) 910/2014](https://eur-lex.europa.eu/legal-content/ES/TXT/?uri=CELEX:32014R0910), con sus modificaciones: la firma cualificada tiene equivalencia con la manuscrita; una firma dibujada no acredita por sí sola los requisitos de firma avanzada.
- [Ley 41/2002](https://www.boe.es/buscar/act.php?id=BOE-A-2002-22188): información, consentimiento e historia clínica cuando sea aplicable.
- [AEPD: derechos sobre datos de salud](https://www.aepd.es/areas-de-actuacion/salud/tus-derechos-en-relacion-con-tus-datos-de-salud): conservación mínima sanitaria y variaciones autonómicas.

## Pruebas

### Asociación desde servicios

En el detalle de la cita, los componentes de documentación y pago del bono utilizan claves independientes para impedir duplicados al actualizar. Antes de cargar documentación clínica se consultan únicamente los permisos del usuario autenticado. Si carece de acceso, se muestra una explicación y un enlace de administración a «Acceso a datos clínicos», sin conceder permisos ni solicitar datos protegidos. La agenda sigue disponible; las validaciones del servidor para iniciar procedimientos y firmar permanecen activas. La integración verifica la consulta de permisos propios y el aislamiento respecto de otros usuarios.

En Servicios → Crear/Editar, la sección «Documentos y consentimientos del servicio» aparece debajo del nombre. Permite seleccionar PDFs activos, añadir varios requisitos, configurar renovación y subir un PDF sin salir del formulario. La subida conserva la plantilla en el banco; guardar el servicio confirma la asociación en la misma transacción que sus datos. Los errores de carga se muestran con reintento y no ocultan la sección. El selector comienza vacío para evitar asociar accidentalmente la primera plantilla.

La integración HTTP también comprueba el guardado desde la API de servicios, la reversión completa ante una versión inválida y el rechazo de cambios documentales por personal sin rol administrador. Se verificó visualmente la sección y sus controles en la demo local. El cliente Prisma de desarrollo se renueva al cambiar el esquema para evitar reutilizar instancias sin los modelos documentales nuevos.

`node scripts/run-tsx.cjs --env-file=.env --test tests/**/*.test.ts`: suite del proyecto con MySQL local (77 pruebas al incorporar el módulo). El comando `npm test` original no carga `.env`; las pruebas de base de datos necesitan `DATABASE_URL`.

`node scripts/run-tsx.cjs --env-file=.env tests/integration/clinical.integration.ts`: crea negocios de prueba en `127.0.0.1:3308/centralopues_local`, levanta un servidor en puerto libre con salida `.next-clinical-test`, utiliza una clave efímera y elimina sus propios datos al terminar. Comprueba permisos explícitos, aislamiento, bonos mixtos, bloqueo de inicio, pausa/reanudación, PDF multipágina, idempotencia, reutilización, revocación, versión nueva, revisión clínica, autorización de fotos y auditoría.

Los tests unitarios verifican adicionalmente vencimiento exacto, reducción y ampliación de vigencia, reutilización entre sesiones del mismo servicio y bono (incluida configuración antigua), nueva firma para otra compra o cita independiente y nivel de firma. Los proveedores de firma avanzada/cualificada, copias externas, restauración y conformidad autonómica requieren pruebas de aceptación específicas al desplegar.

Resultado de validación local: 77/77 pruebas de la suite aprobadas; integración HTTP aprobada, incluyendo fotos autorizadas y revocadas, modalidad mixta, retención legal, purga de un expediente sintético vencido y servicios individuales sin consentimiento. TypeScript y lint de los archivos nuevos pasan. La compilación de producción en `.next-clinical-build` termina correctamente; conserva un aviso preexistente de dependencias de `useEffect` en `ProductVariantsManager.tsx`. No se realizó una prueba visual manual en dispositivos físicos ni un despliegue en producción.
