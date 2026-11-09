# Actualización automática del servidor Windows

## Qué hace
La tarea de Windows Centralopues-Repository-Sync revisa origin/main cada tres minutos y al iniciar sesión. Usa las credenciales Git existentes de la cuenta del servidor; no necesita webhook ni GitHub Actions.

Descarga el commit en .deploy/releases, instala dependencias desde el lockfile, genera Prisma y compila panel y storefront sin detener la versión activa. Comparte storage con la carpeta original mediante una unión de directorios; copia los archivos de entorno locales a cada versión. No descarga bases de datos desde GitHub.

Después hace un respaldo MySQL, detiene únicamente centralopues-web, centralopues-worker y centralopues-storefront, aplica migraciones pendientes, arranca la nueva versión y comprueba salud. El túnel y los demás proyectos no se reinician. La activación produce una breve interrupción del servicio.

Si falla la compilación o el respaldo no se detiene producción. Si falla la activación se intenta arrancar la versión anterior. La base de datos no se revierte automáticamente: las migraciones deben ser compatibles con la versión anterior. No subir migraciones destructivas sin un despliegue supervisado.

Los cambios locales sin commit o una divergencia de main bloquean la actualización; nunca se usa reset --hard ni se borran tus cambios. Tras un fallo el mismo commit se reintenta después de 30 minutos. Cada ejecución queda registrada en .deploy/logs.

## Activar una sola vez

Guarda y sube los archivos de automatización desde la raíz:

    cd C:\Medplay\centro-operaciones
    git add scripts/server-deploy.ps1 scripts/install-server-updater.ps1 tests/server-deploy.test.ps1 docs/SERVER-AUTO-UPDATE.md .gitignore tsconfig.json eslint.config.mjs
    git commit -m "Configurar actualización automática del servidor"
    git push origin main

Abre PowerShell como administrador con la misma cuenta que administra PM2. Comprueba que los tres procesos existen y están online:

    node "$env:APPDATA\npm\node_modules\pm2\bin\pm2" list

Si el storefront se ejecuta en una consola, detén esa consola con Ctrl+C antes de iniciarlo en PM2 para no duplicar el puerto 3200:

    cd C:\Medplay\centro-operaciones
    node "$env:APPDATA\npm\node_modules\pm2\bin\pm2" startOrRestart apps/storefront/ecosystem.config.cjs --only centralopues-storefront --update-env
    node "$env:APPDATA\npm\node_modules\pm2\bin\pm2" save

Instala la tarea:

    cd C:\Medplay\centro-operaciones
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\install-server-updater.ps1

La instalación comprueba acceso a GitHub, rama limpia y PM2 antes de registrar la tarea. Requiere Node, npm, Git, PM2 y mysqldump (el script existente detecta MySQL 8.0). No es necesario compartir contraseñas.

La tarea funciona mientras esa cuenta mantiene sesión iniciada, incluso con la pantalla bloqueada. Para ejecución tras reiniciar, inicia sesión en esa cuenta. No se ha configurado inicio de sesión automático ni ejecución con credenciales almacenadas.

## Uso diario
Edita y sube los cambios a main desde tu equipo de trabajo. El servidor los detectará en unos tres minutos; la instalación y compilación tardan adicionalmente. No edites las carpetas .deploy/releases.

.deploy/state.json identifica el commit activo. .deploy/rollback.json contiene la configuración anterior de PM2 y puede incluir variables privadas: nunca publiques .deploy, .env, storage ni backups. Las versiones anteriores se conservan; revisa el espacio en disco periódicamente. No borres recursivamente una versión sin retirar primero su unión storage.

No ejecutes después el antiguo ecosystem.config.cjs para reiniciar la versión activa: sus rutas apuntan a la carpeta original. Usa pm2 restart centralopues-web, pm2 restart centralopues-worker o pm2 restart centralopues-storefront, que conservarán las rutas desplegadas.

El controlador instalado es una copia estable del script. Para actualizar la lógica de despliegue, vuelve a ejecutar el instalador después de revisar y guardar los cambios.

## Revisar, pausar o ejecutar

    Get-ScheduledTask -TaskName Centralopues-Repository-Sync
    Get-ScheduledTaskInfo -TaskName Centralopues-Repository-Sync
    Get-Content (Get-ChildItem .deploy\logs -Filter *.log | Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName -Tail 40
    Disable-ScheduledTask -TaskName Centralopues-Repository-Sync
    Enable-ScheduledTask -TaskName Centralopues-Repository-Sync
    Start-ScheduledTask -TaskName Centralopues-Repository-Sync

## Verificación

`npm test` ejecuta las pruebas sin base de datos: el servidor las corre antes de aplicar migraciones y no debe usar el esquema candidato contra la base activa. Para verificar también concurrencia, cola y aislamiento en una base de pruebas ya migrada, ejecuta `npm run test:all`; `npm run test:database` ejecuta solo esas pruebas y carga `.env`.
tests/server-deploy.test.ps1 valida sintaxis de los scripts y decisiones sobre cambios locales, divergencias, versiones nuevas y commits ya aplicados. La activación real requiere la consola que tiene acceso al daemon de PM2; no se considera activa solo por existir estos archivos.
