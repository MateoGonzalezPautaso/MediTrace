# Tratamientos y detalle

`/tratamientos` implementa `docs/wireframes/Tratamientos y detalle.png` con los datos reales de HU07 y los horarios de HU06. Conserva las rutas de alta, detalle completo, edición y configuración de horarios. El encuadre comparte `AgendaShell` con `/agenda`; `MainLayout` mantiene protección, cierre de sesión, título, anuncio de navegación, salto al contenido y foco después de navegar.

Los botones Activos/Finalizados filtran los resultados ya cargados por `GET /treatments?status=all`, con contadores derivados de la respuesta. El estado viene del servidor; no se calcula por fechas en el navegador. Cada filtro selecciona inicialmente su primer elemento. Una consulta vacía de un filtro se distingue de una lista sin tratamientos y de un error de carga.

Toda la tarjeta permite seleccionar el tratamiento: el botón nativo «Ver detalle» amplía su área mediante un pseudo-elemento, sin añadir manejadores de teclado al artículo ni controles anidados. Enter/Espacio y `aria-expanded` se conservan; el foco visible rodea la tarjeta y la selección enfoca el título del detalle. Si se agregan otros controles a la tarjeta, habrá que revisar esta área para que no los cubra.

Una consulta exitosa de horarios con `times: []` muestra el bloque destacado «Sin horarios configurados». En activos incluye la única acción «Configurar horarios» y usa los tokens ámbar de estado operativo; en finalizados tiene fondo neutro y no habilita configuración. Carga, error y horarios existentes mantienen sus comportamientos. No se infieren horarios ni estados a partir de un fallo de consulta.

El detalle consulta `GET /treatments/{id}/schedule` únicamente para el elemento seleccionado. Se monta con una clave por tratamiento: una respuesta tardía de una selección anterior no puede reemplazar los horarios visibles. El error de horarios conserva los datos del tratamiento y permite reintentar solamente esa consulta. Una respuesta con `times: []` se muestra como «Sin horarios configurados». Configurar horarios aparece para tratamientos activos; los finalizados conservan sus datos y acceso al detalle completo.

Con más de 48 rem de ancho de contenido se presenta la lista a la izquierda y el detalle a la derecha. Con menos espacio, el mismo panel aparece inmediatamente después de la tarjeta elegida, manteniendo el orden de lectura y sin duplicar consultas ni regiones accesibles. Abrir el detalle enfoca su título; volver a elegirlo enfoca el mismo título. Cambiar de filtro conserva el foco en el botón. Los filtros usan botones nativos y `aria-pressed`; el cambio de colores es inmediato para evitar contraste bajo durante una transición.

Se reutilizan el logo transparente y los tokens de marca actuales. Los ejemplos del wireframe, el perfil ficticio, la fecha fija y el rótulo de demo no se incluyen como datos de la cuenta. Las cantidades y frecuencias se muestran como vienen del contrato: no se deduce una unidad por toma desde la presentación ni se convierte una frecuencia en una recomendación.

## Diferencias e integraciones pendientes

| Elemento del wireframe | Evidencia actual | Comportamiento implementado |
| --- | --- | --- |
| Horarios en cada tarjeta | `TreatmentDetail` no incluye horarios; el servicio de horarios expone una consulta por tratamiento (`services/scheduleService.ts`). | Se consultan y muestran en el detalle seleccionado, sin lanzar una consulta por tarjeta. |
| Editar tratamiento | `PATCH /treatments/{id}` (HU09) modifica medicamento, cantidad, frecuencia, horarios y período. | Implementado en `/tratamientos/:id/editar` para tratamientos activos; los finalizados quedan en solo lectura. |
| Indicación transcripta y autor | `backend/app/schemas/treatment.py` y `types/treatment.ts` no incluyen indicación ni autor de transcripción. | No se presenta una cita ficticia ni un aviso de función pendiente: el panel no muestra ese bloque. Ninguna historia del backlog lo pide. |
| Según necesidad (HU17) | Alta con `schedule_type=as_needed` y `frequency_hours=null`; registro real en Agenda. | El alta permite elegir el tipo. Detalle y edición no piden frecuencia ni horarios para este tipo; no se cambia el tipo después del alta. Ver `docs/hu17-segun-necesidad.md`. |
| Conservación de tomas pasadas al editar | `PATCH /treatments/{id}` regenera solo las tomas futuras no registradas; las pasadas y las registradas quedan intactas. | La edición no promete más de lo que hace el contrato: el aviso explica que alcanza a las tomas futuras sin registrar. |
| Activos y finalizados juntos en la captura | Ambos estados están disponibles en la lista real. | Se interpreta el selector como filtros excluyentes con contadores, evitando mostrar finalizados debajo del filtro Activos. |

Hace falta definir y conectar los contratos correspondientes antes de habilitar esas funciones. No se modificó backend ni se añadió persistencia local de tratamientos.

## Verificación

Los tests de `TreatmentListPage.test.tsx` comprueban filtros, acceso a rutas existentes, foco y teclado, respuestas tardías, carga de horarios, errores/reintento, vacío, sesión y axe. Los tests existentes de detalle, horarios y logout se preservan.

QA de Chromium con respuestas sintéticas aisladas: 1440×1426 (tamaño del wireframe), 1440×900, 768×1024, 390×844, 320×740 y 844×390, texto y zoom CSS al 200%, movimiento reducido, navegación con teclado y salto al contenido. Se revisaron Agenda, alta/detalle/horarios, medicamentos, privacidad, login, registro y landing. Veinticuatro auditorías axe sin infracciones ni desbordamiento general; sin errores JavaScript. Capturas y reporte fuera de Git. No se probó con lector de pantalla, dispositivos físicos ni zoom nativo; axe no certifica cumplimiento WCAG completo.

## Alta de tratamiento — 14/10/2026

`/tratamientos/nuevo` usa el mismo `AgendaShell` que la lista, con Tratamientos seleccionado y el logo real. No hay wireframe específico para el alta: se conserva el formulario existente de una pantalla, con los grupos nativos «Medicamento y toma» y «Duración del tratamiento». Los controles reutilizan la apariencia de marca; los pares se apilan cuando el contenido dispone de menos de 38 rem. Los estilos nuevos están limitados al alta.

Se mantienen `GET /medications`, `POST /treatments`, `useTreatmentForm`, campos y validaciones, tratamiento continuo, foco al primer error, mensajes 422, consentimiento, bloqueo durante envío, limpieza del formulario y foco al medicamento tras éxito. La confirmación aparece antes del formulario y el enlace de horarios utiliza el id devuelto por el servidor. El reintento de carga enfoca el título antes de retirar su botón. No se añadieron integraciones: los horarios se configuran en la ruta existente de HU06; el alta no inventa unidades, dosis ni indicaciones profesionales.

Los tests de alta cubren encuadre, marca, sección activa, título, salto al único main y variantes de barra final/mayúsculas, además del foco tras reintento. Se preservan las pruebas de payload, errores, fechas, consentimiento y teclado.

## Detalle completo — 14/10/2026

`/tratamientos/:id` comparte `AgendaShell` con Tratamientos seleccionado. Muestra nombre, presentación y estado, las acciones «Editar tratamiento» (solo activos) y «Configurar horarios», cantidad/frecuencia y duración. Conserva todos los datos anteriores, los formateadores y el enlace a horarios también en finalizados; no deduce unidades desde la presentación. La configuración sigue ocurriendo en su pantalla existente. Si `GET /treatments/{id}/schedule` devuelve `times: []`, muestra el mismo aviso «Sin horarios configurados» que el detalle integrado, con «Configurar horarios» para tratamientos activos. Consulta y error tienen mensajes/reintento propios; un error no se interpreta como horarios vacíos.

`TreatmentDetailContent` se monta con clave por ID y conserva `useTreatment`/`GET /treatments/{id}`. Así cada cambio de tratamiento comienza con carga y descarta la respuesta anterior. Carga y resultado se anuncian; errores de consulta ofrecen reintento con foco en el título, e IDs inválidos no lanzan consultas. No es un formulario: no tiene validaciones de escritura ni éxito de guardado. Consulta `GET /treatments/{id}/schedule` con `useTreatmentSchedule`, conservando carga, error/reintento y horarios existentes. No añade controles para contratos pendientes.

Los estilos `treatment-full-*` son locales al detalle. Las columnas dependen del espacio disponible, se apilan en celular y con texto ampliado; la acción principal queda después de la identificación en el orden de teclado. `MainLayout` es el único componente compartido modificado para el encuadre, incluyendo barra final/mayúsculas e IDs inválidos. Decisiones y resultados de QA en `docs/ui-decisions.md`.

## Configurar horarios — 14/10/2026

`/tratamientos/:treatmentId/horarios` comparte `AgendaShell` con Tratamientos seleccionado. Reutiliza la pantalla y el flujo de edición de HU06, con identidad real mediante `useTreatment`/`GET /treatments/{id}` y formulario de marca. La consulta contextual tiene reintento propio y no bloquea ni desmonta los horarios si falla. Se conservan `GET /treatments/{id}/schedule` y `PUT /treatments/{id}/schedule`, sus validaciones, consentimiento y contratos; no hay integraciones faltantes para configurar horarios.

La frecuencia y `required_times` del contrato de horarios determinan el texto y los campos iniciales; no se sugieren horas ni se calculan dosis. La frecuencia no diaria conserva un único horario de primera toma y la explicación existente. Una lista vacía confirmada se distingue de una consulta fallida. Campos persistentes, payload ordenado, validación de separación, errores del servidor y valores escritos permanecen. Los errores globales de validación del cliente enfocan el aviso, al igual que los rechazos sin campo señalado; los 422 mantienen su mapeo a los campos originales. Reintentar enfoca el título de la sección correspondiente. El éxito devuelve foco a la confirmación del servidor y se retira ante una nueva edición mediante `onEdit`, optativo en `ScheduleForm`.

Los estilos `treatment-schedule-*` quedan limitados a la ruta y dependen del ancho de contenido para apilarse en celular y con texto ampliado. No se modifican los componentes compartidos de formulario ni las reglas de negocio. Los tests de Horarios preservan los casos anteriores y cubren el nuevo encuadre, foco, reintento independiente y confirmación. Resultados y límites de QA en `docs/ui-decisions.md`; capturas sintéticas fuera de Git.

## Editar tratamiento — 14/10/2026

`/tratamientos/:id/editar` comparte `AgendaShell` con Tratamientos seleccionado y usa `PATCH /treatments/{id}` (HU09). Reutiliza los campos de alta mediante `TreatmentFields` y agrega un fieldset de horarios cuando el tratamiento ya tiene horarios, para poder cambiar frecuencia y horarios en un solo envío y evitar el `422` de coherencia del contrato. Se consultan `GET /treatments/{id}`, `GET /medications` y `GET /treatments/{id}/schedule`; cada uno tiene carga, error y reintento independientes y no descarta valores ya escritos.

El tratamiento finalizado se muestra en solo lectura, sin formulario ni campos habilitados, con acceso a su detalle. «Editar tratamiento» aparece en el detalle completo y en el panel de la lista únicamente para tratamientos activos. El panel integrado ya no muestra la nota «Funciones en progreso».

Los horarios solo se editan si existen. La cantidad de horarios requeridos se deriva de la frecuencia (`requiredTimesFor`, espeja `required_times_per_day`); no se autoajustan al cambiar la frecuencia, se validan al enviar para no alterar lo que la persona está escribiendo. Se conservan validación de fecha, mensajes `422` por campo y por grupo de horarios, consentimiento, bloqueo durante envío, foco al primer error y limpieza de la confirmación al editar. Tras el éxito se permanece en la página con una confirmación y un enlace al detalle; no se reinicia el formulario y el bloque de contexto (medicamento, presentación y configuración actual) muestra lo guardado, también después de volver a editar. Los estilos `treatment-full-actions` quedan locales al detalle. Sin endpoints faltantes ni cambios de backend. Los tests de `TreatmentEditPage.test.tsx` cubren encuadre, título, ocultar horarios sin horarios, bloqueo por frecuencia, validación de fecha, `422` por campo y de horarios, consentimiento, limpieza de confirmación, solo lectura de finalizados, reintentos, id inválido y navegación desde el detalle. Resultados y límites de QA en `docs/ui-decisions.md`.

Desde el 15/10/2026, «Configurar horarios» y «Editar tratamiento» calculan los horarios desde el primero cuando la frecuencia reparte el día: cargar el horario 1 completa los vacíos y los ya calculados, y «Calcular desde el horario 1» recalcula todos. Detalle en `docs/ui-decisions.md` («Horarios calculados desde el primero»). Los horarios se escriben en formato 24 horas con `TimeField` («Horarios en formato 24 horas»).

## Selección desde el catálogo compartido — 22/10/2026

`TreatmentFields` conserva el selector de medicamentos personales y agrega
`CatalogSearch` en alta y edición. La persona puede incorporar y seleccionar
una presentación del VNM desde el mismo formulario, incluso con la lista
personal vacía. `POST /medications/from-catalog` devuelve el id personal que
recibe el contrato existente de tratamientos. La operación deshabilita el
resto de los controles mientras guarda, mantiene los valores ya cargados y
nunca completa cantidad, frecuencia ni horarios. La búsqueda funciona por
Enter o botón, sin formularios anidados; muestra fuente, fecha, composición,
forma, envase y laboratorio. La carga manual sigue disponible en Medicamentos.

Después de seleccionar una presentación desde un tratamiento, el buscador se
cierra, muestra una confirmación y devuelve el foco al selector de medicamento.
Esto mantiene accesibles los campos de cantidad y frecuencia sin recorrer
los resultados. La mejora pasó los 72 tests de las pantallas afectadas, tipos,
lint, build y la revisión de navegador.
