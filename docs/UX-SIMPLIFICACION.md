# Simplificación de interfaz

## Hallazgos y cambios

- Encabezados: descripciones largas repetían el título. Se sustituyen por una frase breve sobre el contenido en ventas, clientes, productos, servicios, insumos, inventario, promociones, gastos, reportes, catálogo, configuración, importación y administración.
- Agenda: se unifica el nombre «Citas» en la navegación. Se acortan acciones, mensajes y ayudas de bonos, sesiones y disponibilidad.
- Detalle de cita: se evita repetir «Sesión de bono» junto al mismo servicio. El importe adicional queda separado del pago del bono.
- Pagos: Total, Pagado y Pendiente se muestran en tres columnas adaptables. El saldo y la acción de pago permanecen visibles. La explicación de la compra se consulta bajo «Detalle de la compra».
- Tiempo y seguimiento: disponibles en secciones desplegables del detalle de la cita.
- Confirmaciones: permanecen explícitas las consecuencias de comprar un bono, archivar una cita y eliminar definitivamente un negocio.
- Reserva múltiple: ayudas más cortas; se mantiene el aviso de que un conflicto revierte todo el grupo.

## Criterios

Usar etiquetas de acción breves, evitar repetir datos, mostrar primero saldo y siguiente acción. Conservar importes, fechas, zona horaria, permisos, errores y consecuencias de acciones importantes. No cambiar reglas comerciales como parte de una edición de texto.

## Validación

TypeScript correcto; 70 pruebas superadas. ESLint sin errores, con un aviso existente sobre dependencias de un efecto en ProductVariantsManager. Revisión realizada sobre código y captura aportada; pendiente revisión visual completa en navegador y móvil. No se afirma validación visual de todas las pantallas.
