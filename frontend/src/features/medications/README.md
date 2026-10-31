# Medicamentos

`/medicamentos` presenta el catálogo personal y el formulario de alta siempre visible. Usa `AgendaShell`, con Medicamentos como sección actual, el logo real y los tokens existentes. No agrega dependencias.

## Composición y accesibilidad

- Lista alfabética a la izquierda y alta a la derecha cuando el contenido dispone de 52 rem. Por debajo, se apilan en ese orden. El encabezado no repite la acción de alta: el único botón «Agregar medicamento» envía el formulario. Cuando se apilan las columnas, un enlace «Ir al formulario» permite saltar la lista y enfocar Nombre del medicamento, también durante la carga o en el vacío. Se oculta cuando el formulario está al lado de la lista. El vacío conserva su explicación, sin otra acción de alta.
- Nombre y presentación completos, cantidad de medicamentos registrados y acciones Editar/Eliminar con texto. La presentación identifica el envase; no define la cantidad indicada para cada toma.
- Cantidad disponible opcional al crear y editar (HU18). Se muestra en cada tarjeta con texto («20 unidades», «0 unidades (no queda ninguna)» o «Sin informar»), sin depender del color. `0` es un valor informado; vacío significa que la persona todavía no la indicó. No se descuenta al registrar tomas: eso es HU19.
- Edición en la tarjeta, Escape y Cancelar, retorno de foco al botón que abrió el paso, confirmación de borrado con foco inicial en Cancelar y foco en el título de la lista después de eliminar. La edición envía solo los campos cambiados; el stock se compara sin ceros finales, así que «20.000» y «20» no generan un envío. Vaciar un stock informado envía `null` («sin informar»).
- Formulario recuperable ante rechazos: validaciones junto a sus campos, foco al primer campo del 422 o al aviso general, datos conservados, controles deshabilitados durante el envío y enlace al consentimiento cuando la API lo requiere.
- Carga, error/reintento, lista vacía y confirmaciones reales de éxito. El reintento enfoca el título de la lista antes de retirar su botón. El alta puede completarse durante la carga: `useMedications` combina las escrituras confirmadas con la respuesta pendiente, sin perderlas ni duplicarlas.
- Encabezado compacto exclusivo de Medicamentos en celular. Navegación en dos columnas; se apila con poco espacio o texto ampliado. Conserva privacidad, logout y el aviso sobre los límites del producto. No usa elementos fijos que tapen los campos.
- Un único `main`, salto al contenido, título de documento, anuncio de navegación, foco visible y controles de al menos 44 px. Movimiento limitado al feedback de los controles existentes, con movimiento reducido.

## Integraciones vigentes

`services/medicationService.ts` mantiene los contratos existentes:

| Operación | Endpoint | Comportamiento |
| --- | --- | --- |
| Listar | `GET /medications` | Datos de la cuenta, ordenados por nombre en el frontend. |
| Agregar | `POST /medications` | Nombre, presentación y, si se informa, `stock_quantity`; el éxito requiere respuesta del servidor. |
| Editar | `PATCH /medications/{id}` | Envía solo los campos cambiados. El stock puede corregirse con un tratamiento activo; el nombre y la presentación siguen rechazándose con 409. No envía una edición sin cambios. |
| Eliminar | `DELETE /medications/{id}` | Requiere confirmación; conserva el elemento ante un rechazo. |

`types/medication.ts` devuelve `id`, `name`, `presentation`, `stock_quantity`, `stock_updated_at` y `created_at`. `stock_quantity` llega como decimal en texto (`"20.500"`) o `null`; `stock_updated_at` es el instante del último cambio manual y también puede ser `null`. No incluye estado clínico, dosis ni asociaciones a tratamientos. La pantalla no infiere esas propiedades ni descuenta stock al registrar tomas (HU19). Los duplicados, el rechazo de eliminación por un tratamiento activo y el consentimiento requerido se comunican desde los errores reales de la API.

Los datos sintéticos pertenecen exclusivamente a tests y sesiones aisladas de navegador; la pantalla usa los servicios de producción y el manejo existente de sesión. La integración no modifica backend, contratos ni infraestructura.

## Verificación

Tests de interacción en `frontend/tests/MedicationsPage.test.tsx`: operaciones reales de los servicios, validación de stock (vacío, cero, negativos, decimales y precisión), alta con stock, edición solo de stock, limpieza a «sin informar», comparación sin ceros finales, errores, consentimiento, foco, Escape, encuadre, variantes de URL y respuestas tardías de carga. El QA visual y las capturas se guardan fuera de Git; el resumen de la verificación realizada figura en `docs/ui-decisions.md`. Axe no certifica cumplimiento completo de WCAG.
