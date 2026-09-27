# Centro Operaciones

Plataforma SaaS multi-negocio para administrar ventas, productos, servicios, variantes, insumos, inventario, clientes, proveedores, gastos, reportes y trazabilidad. Cada sesión queda vinculada a un único negocio y todas las operaciones se aíslan por `businessId` tanto en la API como en las relaciones críticas de base de datos.

## Tecnologías

- Next.js 15 con App Router, React 19 y TypeScript estricto.
- API HTTP dentro de Next.js con validación Zod.
- Prisma ORM con MySQL 8, migraciones versionadas y cola persistente de trabajos.
- Sharp para validar, orientar, reducir y convertir imágenes a WebP; PDFKit para catálogos A4 dinámicos.
- Sesión JWT firmada en cookie `httpOnly`, contraseñas con bcrypt.
- Recharts para visualización y CSS propio responsive.
- Node Test Runner para pruebas unitarias de dinero y zonas horarias.

## Inicio rápido

Requiere Node.js 20 o superior y MySQL 8 en ejecución.

```bash
npm install
copy .env.example .env
npm run db:mysql:setup
npm run db:migrate
npm run dev
```

Abre `http://localhost:3100`.

También puedes crear un negocio independiente desde `http://localhost:3100/registro`. El registro crea el negocio y su primer usuario administrador dentro de una sola transacción.

No existe un usuario predeterminado. Registra un negocio desde `/registro` o define explícitamente `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` y `SEED_BUSINESS_NAME` antes de ejecutar `npm run db:seed`. La contraseña de semilla debe tener al menos 12 caracteres.

## Comandos

```bash
npm run dev          # desarrollo en puerto 3100
npm run build        # compilación de producción
npm start            # servidor de producción
npm run start:production # servidor web y worker de cola
npm run worker       # worker de cola por separado
npm test             # pruebas unitarias
npm run typecheck    # revisión estricta de tipos
npm run lint         # reglas de calidad
npm run db:studio    # inspección visual de la base de datos
npm run db:mysql:setup # crear la base y el usuario local de forma interactiva
npm run db:migrate:sqlite-to-mysql # importar una instalación SQLite anterior
npm run db:migrate   # nueva migración local
npm run db:deploy    # aplicar migraciones en producción
npm run db:seed      # crear datos iniciales si no existen
```

## Migración local desde SQLite

El archivo anterior se conserva en `prisma/dev.db` y sus migraciones históricas están en `prisma/migrations-sqlite-archive`. Para crear MySQL sin escribir contraseñas en el historial de comandos:

```powershell
npm run db:mysql:setup
npm run db:deploy
npm run db:migrate:sqlite-to-mysql
```

El primer comando solicita de forma enmascarada la contraseña de `root` y una nueva contraseña para `centro_app`, crea `centro_operaciones` y actualiza únicamente `DATABASE_URL` en `.env`. El importador conserva identificadores, contraseñas cifradas, relaciones e historiales y compara los conteos de las 24 tablas al finalizar. No borres `prisma/dev.db` hasta comprobar el sistema en MySQL.

## Funciones implementadas

- Dashboard con ventas de hoy, semana, mes y año; transacciones; inventario valorizado; gráfico anual; stock bajo; alta y baja rotación; clientes frecuentes.
- Venta rápida con catálogo buscable, categorías, carrito, cantidades, precio, descuentos, cliente, método de pago, dinero recibido y cambio.
- Promociones por precio fijo o porcentaje, programación opcional, aplicación automática y regreso al precio normal al vencer.
- Combos de dos o más productos, precio especial y descuento transaccional de sus productos e insumos.
- Cálculo monetario en centavos y validación final en servidor.
- Historial y detalle de ventas; modal propio de anulación con motivo y devolución automática de stock.
- CRUD de productos y servicios, archivo lógico, costo, precio, SKU, categorías y stock mínimo.
- Catálogo profesional separado en productos, servicios e insumos.
- Imagen principal de producto con vista previa, reemplazo y eliminación; visible en productos, inventario, venta rápida y catálogo.
- Logo configurable del negocio y catálogo PDF dinámico con imágenes, precios vigentes, categorías, variantes, filtros de stock y ordenamiento.
- Variantes con SKU y stock propios, precio heredado del padre o precio independiente.
- SKU incremental automático, irreversible e independiente por negocio (`PROD-000001`, `PROD-000002`, etc.) y variantes jerárquicas (`PROD-000001-V001`), reservado bajo bloqueo transaccional.
- Visibilidad independiente de productos padre en catálogo y ventas, aplicada también por la API sin ocultar sus variantes ni afectar su uso interno.
- El formulario de alta recuerda por negocio los últimos valores repetibles (incluida la receta), con opción para limpiarlos; nunca reutiliza SKU ni imagen.
- Recetas de insumos por producto y descuento automático de materiales al vender.
- Restauración automática de productos e insumos cuando una venta se anula.
- Entradas, salidas, conteo físico e historial de movimientos con proveedor opcional.
- Edición directa del stock con movimiento de ajuste auditable.
- CRUD de clientes con total comprado, número de compras y última compra.
- CRUD de proveedores y relación con productos suministrados.
- Gastos por categoría, fecha, proveedor, pago y recurrencia, con archivo lógico.
- Balance mensual de ingresos, costos de productos, insumos, gastos y utilidad estimada.
- Registro autoservicio de nuevos negocios, configuración comercial y cambio seguro de correo/contraseña.
- Auditoría de creaciones, ediciones, archivos, ventas, anulaciones y cambios de stock.
- Separación multiempresa desde el modelo y alcance de datos derivado de la sesión.
- Navegación lateral con scroll; barra móvil; tablas convertidas en tarjetas.

## Seguridad aplicada

- La API ignora cualquier `businessId` enviado por el cliente y usa exclusivamente el de la sesión verificada.
- Las imágenes se guardan en `storage/businesses/<businessId>/...`; se sirven por rutas autenticadas que vuelven a comprobar el negocio y nunca se exponen como archivos públicos.
- Las relaciones sensibles usan claves foráneas compuestas `(id, businessId)` para bloquear cruces de datos incluso si una futura consulta contiene un error.
- El correo de acceso es globalmente único, de modo que identifica de forma inequívoca al usuario y a su negocio.
- Hash bcrypt con costo 12; la contraseña nunca se devuelve al navegador.
- Cookie de sesión `httpOnly`, `sameSite=lax` y `secure` en producción.
- El administrador principal usa otra tabla, otro JWT y otra cookie `httpOnly` con `sameSite=strict`; nunca se convierte un usuario del negocio en usuario global.
- Mensajes genéricos de autenticación y errores internos sin detalles sensibles.
- Validaciones de longitud, tipo y rango con Zod.
- Consultas parametrizadas por Prisma, índices de base de datos y límites de resultados.
- Operaciones críticas dentro de transacciones y protección contra doble anulación.
- Descuento atómico de stock, reintento de bloqueos y clave de idempotencia por venta para impedir dobles cobros por reenvío.
- Cola MySQL con trabajos bloqueados de forma atómica, concurrencia configurable, reintentos escalonados y estado final de fallos; procesa imágenes y catálogos PDF fuera de la petición HTTP.
- Archivo lógico para conservar referencias históricas.
- Archivos JPG, PNG y WebP de máximo 5 MB; el contenido se decodifica para rechazar imágenes corruptas y se normaliza a WebP antes de almacenarse.

Consulta [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) para el modelo y las decisiones de diseño.

## Panel del administrador principal

El panel central está en `http://localhost:3100/admin`. Incluye resumen global, **Gestión de negocios**, filtros, expediente de cuenta, usuarios, plan y vencimiento, estados, notas internas, actividad, errores y auditoría administrativa.

No existe una contraseña global predeterminada. Para aprovisionar el primer superadministrador, define credenciales únicas solo durante la ejecución de la semilla:

```powershell
$env:SEED_PLATFORM_ADMIN_EMAIL="tu-correo@dominio.com"
$env:SEED_PLATFORM_ADMIN_PASSWORD="una-clave-larga-y-unica"
npm run db:seed
Remove-Item Env:SEED_PLATFORM_ADMIN_EMAIL
Remove-Item Env:SEED_PLATFORM_ADMIN_PASSWORD
```

`SEED_ADMIN_EMAIL` y `SEED_ADMIN_PASSWORD` pertenecen al acceso comercial de un negocio y no funcionan en `/admin/login`. El acceso global requiere las dos variables `SEED_PLATFORM_ADMIN_*`. Después de crearlas o cambiarlas hay que ejecutar `npm run db:seed` contra la base de datos del entorno correspondiente; este comando también restablece la contraseña del administrador global existente.

`Ver como negocio` crea un acceso de soporte por 30 minutos, ligado al administrador y al negocio. La vista es de solo lectura; inicio, consultas y cierre quedan auditados. Las correcciones se realizan desde el expediente del negocio, donde se registra el valor anterior y el nuevo sin guardar contraseñas.

El Super Admin puede eliminar un negocio mediante doble confirmación por nombre. El acceso se desactiva de inmediato (eliminación lógica), la acción queda auditada y una tarea programa la purga definitiva para 30 días después.

## Ejecución de producción

```powershell
npm ci
npm run db:deploy
npm run build
npm run start:production
```

`start:production` fija `NODE_ENV=production`, ejecuta `next start` y levanta el worker. En una infraestructura con varios procesos, ejecuta `npm start` y `npm run worker` como servicios separados. No uses `npm run dev`: ese modo muestra Hot Reload, el overlay y el indicador de Next.js.

Configura el pool en `DATABASE_URL` (por ejemplo `connection_limit=10&pool_timeout=20`) calculando el límite total como conexiones por instancia multiplicadas por instancias. Ajusta `JOB_WORKER_CONCURRENCY` entre 1 y 10.

El endpoint `GET /api/health` comprueba MySQL y expone conteos operativos de la cola sin revelar credenciales. Para crear una copia consistente de MySQL ejecuta `npm run db:backup`; opcionalmente configura `BACKUP_DIRECTORY`. Programa ese comando con el planificador del servidor y verifica periódicamente una restauración en un entorno separado.

El atributo `__gcrremoteframetoken` no existe en el código de Centralo: lo inyecta software del navegador (habitualmente componentes de Google o una extensión). Si aparece en un aviso de hidratación, confirma en incógnito y con extensiones desactivadas. La aplicación no oculta el aviso con `suppressHydrationWarning`; el dashboard mantiene una salida inicial determinista hasta recibir sus datos de la API.

## Próximas fases recomendadas

1. Caja por turnos, egresos y cierres diarios.
2. Compras formales y órdenes a proveedores.
3. Cuentas por cobrar y abonos.
4. Roles y permisos granulares para cajero, inventario y administradores de plataforma adicionales.
5. Reportes adicionales exportables, facturación e integración tributaria según el país.
6. Importación masiva y lector de código de barras.
7. Sesiones revocables para despliegue distribuido; migrar la cola MySQL a Redis/SQS solo si el volumen futuro lo requiere.
8. OTP por teléfono mediante un proveedor transaccional. No se incluye un proveedor gratuito porque la entrega confiable de SMS tiene costo; el modelo ya reserva el teléfono del usuario y negocio.
9. Generación automática de ocurrencias para gastos recurrentes y conciliación contable.
10. Modo offline/PWA con sincronización y resolución de conflictos.
11. Sustituir el almacenamiento local por S3/R2 o equivalente antes de ejecutar varias instancias del servidor; las rutas privadas y los campos de base de datos ya permiten hacerlo sin cambiar la interfaz.
