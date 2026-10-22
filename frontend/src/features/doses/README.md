# Historial y seguimiento — HU15 y HU16

`/historial` conserva su ruta protegida y el único enlace «Historial» de `AgendaShell`. El resumen visual y el detalle comparten un período y una respuesta de `GET /doses/history`. No se agrega otra ruta de seguimiento.

`DoseHistoryPage` integra `useDoseHistory`, `DoseHistoryPeriodPicker`, `DoseHistorySummary` y `DoseHistoryList`. Los cuatro recuentos y la barra corresponden al período completo; solo el detalle se pagina, de a diez tomas. El hook oculta juntos los resultados anteriores y descarta respuestas tardías, incluso al volver de A a B y luego a A. Reintentar conserva período y página; confirmar vuelve a la primera página.

El período inicial incluye los últimos siete días **cerrados**, hasta ayer en la zona de la cuenta. `today` y `last_selectable_date` del servidor son la referencia tras consultar. Se reutiliza `AgendaCalendarDialog` en modo `range`, con un máximo configurable que no afecta a Día/Semana de Agenda. Primer clic: inicio nuevo; segundo: fin, ordenando extremos si hace falta. Se admite un día con dos clics. Cambiar de mes/año conserva el inicio; Aplicar confirma; Cancelar, Escape y cerrar descartan el borrador y devuelven el foco. El intervalo tiene estado accesible, extremos identificados y color complementario. Atajos: últimos 7/30 días y mes anterior.

La URL conserva las fechas confirmadas, sin datos de salud; al abrirla se validan formato, fechas reales, orden y límite histórico antes de consultar. Una URL inválida muestra un aviso y permite corregir con calendario/atajos. La paginación se mantiene en memoria y se reinicia al recargar. Un 422 de fechas se asocia al selector con `aria-invalid` y descripción del error, y lleva el foco a ese control para corregir; otros errores permiten reintentar. Consultar/paginar con éxito lleva el foco al detalle.

El listado agrupa por fecha programada en la zona devuelta por la API, incluso cuando el registro o el recordatorio son posteriores. Conserva medicamento, presentación, cantidad, cuatro estados con ícono y texto, fecha/hora de cada registro, recordatorio, motivo y nota completa. Una toma no registrada nunca se interpreta como omitida. Los estados son autorreportes actuales, sin evaluación clínica ni acciones de registro en esta pantalla.

Sin consentimiento vigente se consultan las filas guardadas, sin completar faltantes; un aviso alcanza al resumen y al detalle. El vacío limitado no se presenta como ausencia confirmada de tomas. `available_until` sigue en el contrato por compatibilidad; no aparece una advertencia de futuro porque el historial ya no lo admite.

Las filas se apilan con menos de 48 rem de espacio de contenido; las cantidades pasan a dos o una columnas según el espacio. El diálogo tiene scroll interno y respeta movimiento reducido. No hay dependencias nuevas ni almacenamiento de resultados en el navegador.

Pruebas: `DoseHistoryPage.test.tsx`, `DoseHistoryPeriodPicker.test.tsx`, `useDoseHistory.test.tsx`, `doseService.test.ts`, `AgendaPeriodPicker.test.tsx` y `AuthNavigation.test.tsx`. Resultados de verificación y sus límites en [`docs/ui-decisions.md`](../../../../docs/ui-decisions.md#historial-y-seguimiento-hu15hu16--22-de-octubre-de-2026).
