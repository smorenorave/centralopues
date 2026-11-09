# Apariencia, modalidad y conciliación

Las migraciones añaden preferencias por negocio, cobros, extractos, movimientos,
relaciones y versiones de conciliación. No reemplazan ni eliminan ventas.
Antes de actualizar otro entorno, respalda su base y ejecuta `npm run db:deploy`
y `npm run db:generate` con la aplicación detenida.

## Configuración

En `/configuracion`, Información del negocio permite escoger Productos,
Servicios o ambas categorías. El menú, catálogo, venta rápida y dashboard
se adaptan. Las ventas y reportes históricos conservan las categorías anteriores.
Las líneas nuevas guardan su categoría para que cambiar un producto después
no reclasifique una venta. Los históricos ambiguos aparecen sin clasificación
verificable; los combos mixtos no reciben una categoría inventada.

Apariencia permite cambiar siete colores mediante selector o HEX, revisar
una vista previa y restaurar los originales. Guarda antes de salir. El logo
usa el procesamiento de imágenes existente; el tamaño conserva su proporción.
Las preferencias permanecen vinculadas al negocio y se aplican en móvil y escritorio.

## Conciliación

1. Un administrador abre `/conciliacion` y carga CSV, XLS/XLSX o PDF con texto.
2. Revisa banco, últimos cuatro dígitos, período, signos, filas y saldos.
   Confirma los medios bancarios y justifica exclusiones y correcciones.
3. El informe compara cobros del período exacto, incluyendo ambos días en
   la zona horaria del negocio. Efectivo y créditos sin abonos no son cobros bancarios.
4. Las sugerencias usan referencia, número, importe y cercanía de fechas.
   Siempre requieren confirmación. Permite agrupar varios pagos o dividir
   un pago entre movimientos, sin asignar el mismo importe dos veces.
5. Guarda una versión y exporta PDF o Excel. Para corregirla, reabre con una
   justificación: la versión anterior y el archivo original permanecen disponibles.

La diferencia principal es **ingresos bancarios clasificados como ventas menos
cobros bancarios esperados**. Préstamos, aportes, transferencias propias,
comisiones y devoluciones se muestran aparte. Un saldo cuadrado no confirma
por sí solo los movimientos. Las categorías del banco proceden exclusivamente
de las ventas relacionadas; ingresos sin identificar no son ventas automáticamente.
La auditoría registra revisiones, clasificaciones, relaciones, reversos y versiones.

Los archivos se almacenan fuera de las rutas públicas. Todas sus operaciones
y descargas requieren sesión administrativa y pertenencia al mismo negocio.
La huella del archivo evita importaciones idénticas y las huellas de movimientos
detectan solapamientos entre extractos de la misma cuenta declarada.

## Límites de lectura y evidencia

- Máximo 10 MB y 5.000 movimientos por archivo.
- La lectura de PDF reconoce líneas de fecha, concepto y valor firmado.
  Los PDF escaneados no tienen OCR; usa Excel/CSV o añade filas manualmente.
  Extractos con múltiples columnas requieren revisar los signos y filas.
- Si faltan las fechas declaradas, se propone el rango de movimientos con una
  advertencia. Confirma el período completo, incluidos días sin actividad.
- Los cobros históricos no contienen cuenta bancaria ni referencia independiente.
  Se utiliza su medio y fecha de venta como evidencia disponible, identificándolo
  en el informe. Selecciona únicamente medios que correspondan a la cuenta:
  no se puede deducir a qué banco pertenecen esos cobros.
- Las nuevas ventas guardan cobro, fecha, medio y referencia. Los abonos a
  crédito se registran desde el detalle de venta o el panel de conciliación,
  con fecha real, sin superar el saldo.
- Las correcciones modifican la versión revisada, conservando los valores
  originales en el archivo y las filas importadas, además de la auditoría.

## Pruebas locales

Con el servidor local encendido:

```powershell
npm run test:bank:local
npm test
npm run typecheck
```

La prueba de integración usa negocios temporales exclusivamente en
`centralopues_local:3307` y elimina sus propios registros al terminar.

Para preparar un ejemplo con las ventas ficticias existentes:

```powershell
npm run db:seed:local
npm run db:seed:bank:local
```

El ejemplo queda en `/conciliacion` y en `docs/examples/extracto-demo.csv`.
Incluye un cobro con diferencia, otro pendiente, comisión y préstamo.
La semilla conserva un extracto demo existente sin sobrescribirlo.
