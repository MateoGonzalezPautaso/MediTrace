# Resúmenes (HU25)

## «Preparar un resumen» (`/resumenes`)

Pantalla protegida, con el enlace «Compartir resumen» del menú. La persona elige qué incluir y ve exactamente qué tendría el resumen antes de generarlo. Desde acá no se genera ni se comparte nada: eso llega con HU26 (generar) y HU27 (enlace temporal).

- **Categorías** (`categories.ts`): «Tu nombre», «Medicamentos actuales», «Tratamientos activos», «Tratamientos finalizados recientes» (últimos 90 días) y «Registro de tomas» (recuentos de los últimos 30 días cerrados, sin motivos de omisión). Todas empiezan sin marcar.
- **Medicamentos que incluye:** aparece cuando una categoría elegida nombra medicamentos. Todos empiezan marcados; destildar uno lo quita del resumen junto con sus tratamientos y su registro de tomas.
- **Vista previa:** `hooks/useSummaryPreview.ts` pide `POST /summaries/preview` (`services/summaryService.ts`) 250 ms después del último cambio y descarta respuestas de selecciones anteriores. Sin categorías no pide nada. Mientras actualiza, el panel tiene `aria-busy`, muestra «Actualizando…» y oculta la vista previa anterior. Las casillas conservan el foco. Si falla, muestra el error con «Reintentar». Si falta consentimiento vigente, el registro avisa que solo cuenta las tomas guardadas.
- **Vacío:** si con lo elegido el resumen no tendría información (por ejemplo, se quitaron todos los medicamentos), lo dice con un aviso.
- Tipos en `types/summary.ts`. Tests: `tests/SummaryPage.test.tsx`.
