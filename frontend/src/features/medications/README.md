# Medicamentos

`/medicamentos` presenta el catálogo personal y el formulario de alta siempre visible. Usa `AgendaShell`, con Medicamentos como sección actual, el logo real y los tokens existentes. No agrega dependencias.

## Composición y accesibilidad

- Lista alfabética a la izquierda y alta a la derecha cuando el contenido dispone de 52 rem. Por debajo, se apilan en ese orden. El encabezado no repite la acción de alta: el único botón «Agregar medicamento» envía el formulario. Cuando se apilan las columnas, un enlace «Ir al formulario» permite saltar la lista y enfocar Nombre del medicamento, también durante la carga o en el vacío. Se oculta cuando el formulario está al lado de la lista. El vacío conserva su explicación, sin otra acción de alta.
- Nombre y presentación completos, cantidad de medicamentos registrados y acciones Editar/Eliminar con texto. La presentación identifica el envase; no define la cantidad indicada para cada toma.
- Edición en la tarjeta, Escape y Cancelar, retorno de foco al botón que abrió el paso, confirmación de borrado con foco inicial en Cancelar y foco en el título de la lista después de eliminar.
- Formulario recuperable ante rechazos: validaciones junto a sus campos, foco al primer campo del 422 o al aviso general, datos conservados, controles deshabilitados durante el envío y enlace al consentimiento cuando la API lo requiere.
- Carga, error/reintento, lista vacía y confirmaciones reales de éxito. El reintento enfoca el título de la lista antes de retirar su botón. El alta puede completarse durante la carga: `useMedications` combina las escrituras confirmadas con la respuesta pendiente, sin perderlas ni duplicarlas.
- Encabezado compacto exclusivo de Medicamentos en celular. Navegación en dos columnas; se apila con poco espacio o texto ampliado. Conserva privacidad, logout y el aviso sobre los límites del producto. No usa elementos fijos que tapen los campos.
- Un único `main`, salto al contenido, título de documento, anuncio de navegación, foco visible y controles de al menos 44 px. Movimiento limitado al feedback de los controles existentes, con movimiento reducido.

## Integraciones vigentes

`services/medicationService.ts` mantiene los contratos existentes:

| Operación | Endpoint | Comportamiento |
| --- | --- | --- |
| Listar | `GET /medications` | Datos de la cuenta, ordenados por nombre en el frontend. |
| Agregar | `POST /medications` | Nombre y presentación; el éxito requiere respuesta del servidor. |
| Editar | `PATCH /medications/{id}` | Actualiza los dos campos existentes; no envía una edición sin cambios. |
| Eliminar | `DELETE /medications/{id}` | Requiere confirmación; conserva el elemento ante un rechazo. |

`types/medication.ts` devuelve `id`, `name`, `presentation` y `created_at`. No incluye stock, estado clínico, dosis ni asociaciones a tratamientos. La pantalla no infiere esas propiedades. Los duplicados, el rechazo de eliminación por un tratamiento activo y el consentimiento requerido se comunican desde los errores reales de la API. Esta composición no necesita contratos nuevos.

Los datos sintéticos pertenecen exclusivamente a tests y sesiones aisladas de navegador; la pantalla usa los servicios de producción y el manejo existente de sesión. La integración no modifica backend, contratos ni infraestructura.

## Verificación

Tests de interacción en `frontend/tests/MedicationsPage.test.tsx`: operaciones reales de los servicios, validación, errores, consentimiento, foco, Escape, encuadre, variantes de URL y respuestas tardías de carga. El QA visual y las capturas se guardan fuera de Git; el resumen de la verificación realizada figura en `docs/ui-decisions.md`. Axe no certifica cumplimiento completo de WCAG.
