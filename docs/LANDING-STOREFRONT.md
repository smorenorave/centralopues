# Landing de productos: diseño, compra y publicación

Implementación: 27 de septiembre de 2026.

## Qué incluye
- Tarjetas completas clicables, fotos cuadradas sin recortar el producto, ofertas reales, categorías y búsqueda.
- Ficha accesible con galería, miniaturas, zoom, opciones, cantidad, precio unitario y total.
- WhatsApp valida nuevamente precio, opción y existencias en el backend. No registra ventas ni mueve inventario.
- Orden por unidades de ventas completadas, incluyendo componentes vendidos en combos. Las anuladas no cuentan; los empates conservan el orden por nombre.
- Logo propio de la landing, banner, nombre, colores y contacto desde el panel. El logo del negocio es el respaldo.
- Datos principales consultados desde los productos existentes; actualización cada 30 segundos y al recuperar el foco.
- Perfil comercial público: nombre, oferta, beneficio y diferenciador. Público objetivo, origen del tráfico y guía de precios siguen internos.
- URL única, cambio de dirección y desactivación conservan el comportamiento existente.

## Imágenes
Productos: recomendado 1200 × 1200 px, fondo limpio y producto completo.
Logo: recomendado 800 × 800 px.
Banner: recomendado 1920 × 960 px.
JPG, PNG o WebP, máximo 5 MB. Las imágenes se optimizan a WebP en almacenamiento privado por negocio.

## Validación realizada
- TypeScript en panel y storefront.
- ESLint en archivos de la funcionalidad.
- Pruebas unitarias de validación y mensaje de WhatsApp.
- Integración HTTP: autenticación, aislamiento, sincronización, promociones, ventas completadas/anuladas, personalización, imágenes, URL y desactivación.
- Navegador de prueba a 1440 px y 390 px: fichas, zoom, Escape, restauración de foco, búsqueda, cantidades, error de precio, contraste y ausencia de desbordamiento horizontal.
- Compilaciones de producción de ambas aplicaciones.
- Sin envío de mensajes ni compras reales.

## Activar las compilaciones preparadas
La migración aditiva 20260926090000_landing_appearance ya está aplicada en esta instalación.
Las compilaciones están en:
- C:\Medplay\centro-operaciones\.next-landing-shop-release
- C:\Medplay\centro-operaciones\apps\storefront\.next-landing-shop-release

En la consola de PowerShell que administra tu PM2:

    cd C:\Medplay\centro-operaciones
    $env:NEXT_DIST_DIR = ".next-landing-shop-release"
    node "$env:APPDATA\npm\node_modules\pm2\bin\pm2" restart centralopues-web --update-env
    node "$env:APPDATA\npm\node_modules\pm2\bin\pm2" save

No es necesario detener otros procesos de PM2. Este reinicio activa la compilación preparada; no ejecuta una compilación nueva.

Para el storefront que ejecutabas en una terminal en el puerto 3200, detén ese proceso con Ctrl+C y ejecuta:

    cd C:\Medplay\centro-operaciones\apps\storefront
    $env:NEXT_DIST_DIR = ".next-landing-shop-release"
    $env:CENTRALOPUES_API_ORIGIN = "http://127.0.0.1:3100"
    npm run start

Abre http://localhost:3200/lucasy-store para la tienda existente. La raíz / solo muestra la portada de la plataforma.

Si tu storefront ya está administrado por PM2, reinicia su proceso existente con NEXT_DIST_DIR actualizado; no inicies una segunda instancia en el mismo puerto.

Configura LANDING_PUBLIC_BASE_URL en el entorno del panel con el origen público real del storefront para que “Abrir página” use ese dominio. No se asignó un dominio inventado ni se cambió el túnel.

## Futuras compilaciones
Genera Prisma después de detener los procesos que tengan bloqueado su DLL en Windows, o durante tu ventana de despliegue. No cambies de motor Prisma para evitar ese bloqueo.
Desde la raíz, ejecuta prisma migrate deploy y prisma generate cuando cambie el esquema, luego compila el panel y apps/storefront con NEXT_DIST_DIR configurado antes de reiniciar sus procesos.

## Referencias de diseño
- https://baymard.com/research-articles/always-use-thumbnails-additional-images
- https://baymard.com/research-articles/ensure-sufficient-image-resolution-and-zoom
- https://www.nngroup.com/articles/ecommerce-product-pages/

Para administrar también el storefront con PM2, después de liberar el puerto 3200:

    cd C:\Medplay\centro-operaciones
    node "$env:APPDATA\npm\node_modules\pm2\bin\pm2" startOrRestart apps/storefront/ecosystem.config.cjs --only centralopues-storefront --update-env
    node "$env:APPDATA\npm\node_modules\pm2\bin\pm2" save

Se incluyó la configuración de este proceso, pero no se inició ni se modificaron procesos de tu PM2 desde esta sesión.
