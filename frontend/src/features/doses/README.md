# Historial de tomas — HU15

`/historial` es una ruta protegida de consulta, integrada en `AgendaShell` y accesible desde las vistas Día y Semana. `MainLayout` conserva un único `main`, título, salto al contenido y anuncio de navegación. El login permite volver a esta ruta mediante la lista segura de `authNavigation`.

`DoseHistoryPage` usa `useDoseHistory` y `getDoseHistory` (`GET /doses/history`), sin peticiones por día ni cambios al registro de tomas. El período inicial incluye los últimos siete días en la zona de la cuenta. `DoseHistoryPeriodForm` conserva un borrador separado: editar no consulta ni cambia el encabezado de los resultados. Confirmar vuelve a la primera página; cada página tiene hasta 50 tomas y conserva el orden del servidor.

`DoseHistoryList` agrupa por fecha programada en la zona devuelta por la API. Un día que continúa en otra página repite su encabezado. Reutiliza los cuatro estados con ícono y texto, el formato de cantidad y los tokens existentes. Las realizadas muestran fecha y hora completas de registro; las omitidas muestran el motivo guardado, la nota de «Otro» o «Sin motivo registrado». Las pospuestas muestran el nuevo recordatorio y permanecen bajo el día programado. El registro es un autorreporte, no una verificación de ingesta ni un historial de todos los cambios de estado.

El formulario valida fechas reales entre 1900 y 2100, ambos extremos incluidos y Desde ≤ Hasta. El foco va al primer error; los 422 de fechas se asocian a los campos y requieren corregir/confirmar. Otros errores ofrecen reintento del período y página confirmados, con foco en el aviso. Tras consultar, reintentar o paginar con éxito, el encabezado de resultados recibe el foco. Se ocultan filas anteriores durante la carga y las respuestas tardías se descartan en el hook.

La falta de consentimiento vigente permite leer tomas guardadas y muestra la limitación para completar nuevas. Un período que supera `available_until` informa el límite; ninguno de estos casos se presenta como ausencia confirmada de tomas. No hay acciones de registro, gráficos, exportaciones ni filtros de HU16/HU17.

Filtros y filas se apilan con menos de 36 rem de espacio de contenido, también al ampliar texto. No hay tabla con desplazamiento horizontal ni animaciones nuevas. Tests en `DoseHistoryPage.test.tsx`, `useDoseHistory.test.tsx`, `doseService.test.ts` y `AuthNavigation.test.tsx`; QA de navegador y sus límites en `docs/ui-decisions.md`.
