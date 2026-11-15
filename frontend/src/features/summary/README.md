# Resúmenes (HU25–HU27)

## «Preparar un resumen» (`/resumenes`)

Pantalla protegida, con el enlace «Compartir resumen» del menú. La persona elige qué incluir, ve exactamente qué tendría el resumen y genera una versión inmutable. HU27 permite compartirla desde el detalle de la versión generada.

- **Categorías** (`categories.ts`): «Tu nombre», «Medicamentos actuales», «Tratamientos activos», «Tratamientos finalizados recientes» (últimos 90 días) y «Registro de tomas» (recuentos de los últimos 30 días cerrados, sin motivos de omisión). Todas empiezan sin marcar. `chosenCategories` y `categoryNames` traducen la selección a los nombres que usan la confirmación y el listado.
- **Medicamentos que incluye:** aparece cuando una categoría elegida nombra medicamentos. Todos empiezan marcados; destildar uno lo quita del resumen junto con sus tratamientos y su registro de tomas.
- **Vista previa:** `hooks/useSummaryPreview.ts` pide `POST /summaries/preview` (`services/summaryService.ts`) 250 ms después del último cambio y descarta respuestas de selecciones anteriores. Sin categorías no pide nada. Mientras actualiza, el panel tiene `aria-busy`, muestra «Actualizando…» y oculta la vista previa anterior. Las casillas conservan el foco. Si falla, muestra el error con «Reintentar». Si falta consentimiento vigente, el registro avisa que solo cuenta las tomas guardadas.
- **Vacío:** si con lo elegido el resumen no tendría información (por ejemplo, se quitaron todos los medicamentos), lo dice con un aviso y deshabilita la generación.
- **Generar (HU26):** el botón solo se habilita con una vista previa vigente y no vacía. `POST /summaries` crea la versión y responde con el contenido resuelto. Mientras envía, el botón dice «Generando…». Si sale bien, un aviso con foco anuncia «Versión N creada» y la versión se inserta al inicio del listado sin volver a pedir `GET /summaries` (`useGeneratedSummaries.prepend`). Si falla, el foco va al error; con `consent_required` aparece `ConsentRequiredLink`.
- **Versiones generadas:** `hooks/useGeneratedSummaries.ts` lista `GET /summaries` de la más nueva a la más vieja al entrar y al volver a la pestaña. Cada fila muestra número, fecha y categorías incluidas. «Ver resumen» lleva a `/resumenes/:id` con `aria-label` propio por versión. Estados de carga, error con «Reintentar» y vacío.
- **Honestidad:** la pantalla aclara que generar no modifica tratamientos, medicamentos ni historial y que nada se comparte desde ahí.

## «Resumen generado» (`/resumenes/:id`)

Detalle protegido de una versión inmutable (HU26).

- `hooks/useGeneratedSummary.ts` pide `GET /summaries/{id}`. Un UUID inválido (`utils/routeId.ts`) no dispara la petición y se trata como «no encontrado». Un `404` (inexistente o de otra cuenta) muestra «No encontramos ese resumen.» con una salida a `/resumenes`; otros errores muestran el mensaje con «Reintentar», que devuelve el foco al título al terminar.
- Encabezado con «Volver a resúmenes», versión, fecha de generación y el aviso de que es una copia que no cambia aunque después se editen los datos.
- El contenido reutiliza `SummarySections.tsx`, la misma composición de la vista previa. La sección tiene un `<h2 class="sr-only">Contenido de la versión N</h2>` para que el orden de encabezados sea `h1 → h2 → h3`.
- La región `status` anuncia la carga y la versión cargada.

Tipos en `types/summary.ts`, estilos `summary-*` en `src/index.css`. Tests: `tests/SummaryPage.test.tsx` y `tests/GeneratedSummaryPage.test.tsx`.


## Compartir una versión (HU27)

`SummarySharePanel` vive en el detalle generado y usa `useSummarySharing`, tipos
`summaryShare.ts` y el servicio `summaryShareService.ts`. Hay tres acciones
explícitas: crear, copiar y enviar el enlace por correo. La URL se devuelve una
sola vez y permanece en memoria mientras se consulta esta versión. SMTP no
configurado se informa; un fallo no borra el enlace.

`SharedSummaryPage` vive fuera de `ProtectedRoute`, en `/resumen-compartido#TOKEN`.
Usa `useSharedSummary` y el cliente público del servicio, sin auth ni refresh.
Solo muestra el snapshot recibido, no ids ni selección. Se retira al vencer y
muestra errores/reintento sin permitir edición. StrictMode comparte la petición
en curso para evitar doble registro por efectos repetidos.

Pruebas de creación, copia, email, validación y foco, Escape, consentimiento,
StrictMode, vencimiento, reintento y axe: `tests/SummarySharing.test.tsx`.
Contrato, trazabilidad, pruebas y QA visual pendiente en
`docs/hu27-enlace-temporal.md`.

## Revocar un enlace (HU28)

`SummaryShareAccesses`, en el detalle de la versión, ofrece «Revocar enlace» en
cada enlace vigente, con una confirmación en el lugar que empieza en «No,
mantenerlo» y se cancela con Escape. `useSummaryShareAccesses.revoke` llama a
`revokeSummaryShare` y marca el enlace como «Revocado» con su fecha, sin recargar
la lista. Revocar no borra los accesos. Pruebas en `tests/SummarySharing.test.tsx`;
contrato y decisiones en `docs/hu28-revocar-resumen.md`.
