# Medicamentos

`/medicamentos` implementa el wireframe aprobado en `docs/wireframes/medicamentos-propuesta.png`: pestañas de catálogo y lista personal, con carga manual en un diálogo. Usa `AgendaShell`, con Medicamentos como sección actual, el logo real y los tokens existentes. No agrega dependencias.

## Composición y accesibilidad

- «Catálogo argentino» es la vista inicial. «Mi lista» muestra el recuento personal solo después de una carga correcta. Las pestañas funcionan con clic, flechas, Inicio y Fin; mantienen montados sus paneles para conservar consultas, resultados y ediciones al alternar. El foco y el estado seleccionado siguen el patrón de pestañas.
- Catálogo con buscador destacado y filas comparables en escritorio desde 58 rem de contenido. En pantallas menores, tarjetas con etiquetas de presentación y laboratorio; datos completos y sin scroll horizontal general. «Ver detalles» despliega el producto y el código de barras; Escape cierra y devuelve el foco al control. La composición incompleta siempre se advierte, también en la fila cerrada.
- «Cargar manualmente» abre `ManualMedicationDialog`, un diálogo nativo con foco inicial en Nombre, navegación contenida, Cancelar/Escape y retorno al disparador. Mientras guarda, impide cerrar o duplicar el envío. Al confirmar el servidor, cierra y muestra Mi lista con foco en su encabezado.
- Una búsqueda exitosa con cero coincidencias ofrece «Cargar manualmente» dentro del estado vacío. Copia el texto buscado como nombre inicial editable, deja Presentación vacía y pide revisar los datos del envase. Cancelar conserva la búsqueda; no se ofrece esta salida por una falla de red, durante una búsqueda pendiente ni por una página vacía con coincidencias en otras páginas.
- Origen «Catálogo VNM» o «Carga manual», nombre y presentación completos, cantidad de medicamentos registrados y acciones Editar/Eliminar con texto. En importados, `MedicationDetails` muestra composición, forma, envase y laboratorio en campos diferenciados, sin repetir el texto combinado. La presentación identifica el envase; no define la cantidad indicada para cada toma.
- Cantidad disponible opcional al crear y editar (HU18). Se muestra en cada tarjeta con texto («20 unidades», «0 unidades (no queda ninguna)» o «Sin informar»), sin depender del color, también en los medicamentos del catálogo. `0` es un valor informado; vacío significa que la persona todavía no la indicó. Desde HU19, el backend descuenta al registrar una toma realizada y la pantalla lee el saldo vigente al consultar Medicamentos.
- Umbral de aviso opcional «Avisarme cuando queden (tomas)» al crear (HU20), de 1 a 365 tomas. Desde el 16/11 la cantidad y el umbral se editan solo en «Stock y reposición» (`/stock`, `src/features/stock/`): en Mi lista se muestran como lectura, con la etiqueta «Stock bajo» y el enlace «Actualizar stock» (`/stock?medicamento=ID`). El alta conserva los dos campos opcionales. Arriba de las pestañas, `StockAlertsNotice` resume los avisos abiertos y lleva a Stock. Los medicamentos del catálogo ya no tienen «Editar»: nombre y presentación son del catálogo.
- «Completar con una foto del envase» dentro de la carga manual (HU32, `MedicationPhotoScan.tsx`): subir una imagen o usar la cámara, y leerla con un botón explícito (`POST /medications/scan-photo`). Propone nombre y presentación en el formulario, ofrece presentaciones del catálogo y dice qué completar a mano; no guarda nada hasta confirmar el alta. `utils/image.ts` reduce las fotos de más de 1 MB antes de enviarlas.
- Tarjetas personales compactas: nombre y origen comparten encabezado, y los importados indican «Solo lectura» junto al origen. `MedicationDetails compact` alinea etiquetas y valores en grupos que se reacomodan sin recortar textos. Desde 52 rem de contenido, las acciones ocupan una columna a la derecha; por debajo, quedan bajo los datos, que aprovechan todo el ancho de la tarjeta. Los botones conservan al menos 44 px de alto. La variante por defecto de los detalles se mantiene en catálogo y tratamientos.
- Edición en la tarjeta, Escape y Cancelar, retorno de foco al botón que abrió el paso, confirmación de borrado con foco inicial en Cancelar y foco en el título de la lista después de eliminar. La edición envía solo los campos cambiados; en medicamentos del catálogo el nombre y la presentación son de solo lectura y únicamente se puede corregir el stock. El stock se compara sin ceros finales, así que «20.000» y «20» no generan un envío. Vaciar un stock informado envía `null` («sin informar»).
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
| Avisos de stock | `GET /stock-alerts` | Se consultan al abrir la pantalla y después de cada alta, edición o baja. |
| Leer foto | `POST /medications/scan-photo` | `multipart/form-data` con `photo`; solo devuelve una propuesta. |

`types/medication.ts` devuelve `id`, `name`, `presentation`, `stock_quantity`, `stock_updated_at`, `created_at` y los datos opcionales `catalog_medication_id` y `catalog_snapshot`. `stock_quantity` llega como decimal en texto (`"20.500"`) o `null`; `stock_updated_at` es el instante del último cambio manual o automático y también puede ser `null`. No incluye estado clínico, dosis ni asociaciones a tratamientos. La pantalla no infiere esas propiedades; el descuento de HU19 se aplica en el backend dentro de la transacción de la toma. Los duplicados, el rechazo de eliminación por un tratamiento activo y el consentimiento requerido se comunican desde los errores reales de la API.

Los datos sintéticos pertenecen exclusivamente a tests y sesiones aisladas de navegador; la pantalla usa los servicios de producción y el manejo existente de sesión. La feature agrega el catálogo y su importación en el backend, con la migración `0010`.

## Verificación

Tests de interacción en `frontend/tests/MedicationsPage.test.tsx`: operaciones reales de los servicios, validación de stock (vacío, cero, negativos, decimales y precisión), alta con stock, edición solo de stock, limpieza a «sin informar», comparación sin ceros finales, validación, errores, consentimiento, foco, Escape, encuadre, variantes de URL y respuestas tardías de carga. El QA visual y las capturas se guardan fuera de Git; el resumen de la verificación realizada figura en `docs/ui-decisions.md`. Axe no certifica cumplimiento completo de WCAG.

## Catálogo compartido — 22/10/2026

`CatalogSearch.tsx` usa `services/catalogService.ts` y `types/catalog.ts` para
consultar `GET /medication-catalog` y agregar mediante
`POST /medications/from-catalog`. La búsqueda explícita funciona con Enter y
botón; consulta de a 20 resultados, cancela pedidos anteriores y descarta sus
respuestas tardías. Al paginar conserva los resultados durante la consulta y
bloquea su selección; el recuento recibe el foco al llegar la nueva página. Los
errores de consultas cortas se asocian al buscador con `aria-invalid` y
`aria-describedby`. «Ya agregado» forma parte del nombre accesible y el estado
se identifica también como «En tu lista». Muestra composición, forma, envase, laboratorio, código de
barras opcional y procedencia fechada. Advierte composiciones incompletas.
La acción global de carga manual permanece en el encabezado; el estado sin
coincidencias ofrece además la carga con el texto buscado.

Las selecciones mantienen una copia personal, son de solo lectura y pueden
eliminarse con las reglas existentes. `useMedications.addFromCatalog` combina
las altas con una lista pendiente sin perderlas ni duplicarlas. Reincorporar un
producto existente recupera la misma selección. Buscar no completa dosis.

El componente se reutiliza dentro de `TreatmentFields` en alta y edición;
no anida formularios. Seleccionar agrega una opción personal y la elige sin
borrar el resto del formulario. Durante esa escritura se deshabilitan el envío
y los controles. El alta permite empezar con la lista personal vacía.

El foco pasa al recuento al terminar una búsqueda, al aviso después de un
rechazo y al buscador después de agregar. Los errores de consentimiento
incluyen el enlace real a privacidad. La fuente y las actualizaciones están en
[`docs/catalogo-medicamentos.md`](../../../../docs/catalogo-medicamentos.md).
Tests nuevos: `CatalogSearch.test.tsx`, además de las regresiones existentes.

Después de seleccionar una presentación desde un tratamiento, el buscador se
cierra, muestra una confirmación y devuelve el foco al selector de medicamento.
Esto mantiene accesibles los campos de cantidad y frecuencia sin recorrer
los resultados. La mejora pasó los 72 tests de las pantallas afectadas, tipos,
lint, build y la revisión de navegador.


## Verificación del wireframe aprobado — 22/10/2026

Pruebas de pestañas, búsqueda conservada, detalles, alta desde cero coincidencias,
precarga editable, Cancelar/Escape, foco y bloqueo durante guardado en
`MedicationsPage.test.tsx`. Se conservan los casos de edición, validación, 422,
consentimiento, eliminación, concurrencia y los contratos de sesión. Las pruebas
de autenticación abren el diálogo antes de verificar la conservación del borrador.

El buscador mantiene una variante compacta para alta y edición de tratamientos,
sin cambiar dosis, frecuencia ni fechas. No hay dependencias, endpoints ni
integraciones nuevas o pendientes. Tipos, lint, 655 tests y build aprobados en
el contenedor frontend. QA en Chromium: 1600/1440/768/390/320 px, teclado,
texto/zoom CSS 200%, movimiento reducido y 40 auditorías axe sin infracciones.
Verificación detallada y límites en `docs/ui-decisions.md`; capturas y scripts sintéticos fuera de Git en
`/tmp/meditrace-medications-tabs/`.
