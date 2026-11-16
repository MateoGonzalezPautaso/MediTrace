# Configuración y privacidad

`/privacidad` toma como referencia `docs/wireframes/Configuración, recordatorios y privacidad.png`. Comparte `AgendaShell` con las demás pantallas privadas, con Privacidad y consentimiento como sección activa. Se preservan `ProtectedRoute`, sesión, cierre de sesión, título de documento, anuncio de navegación y salto al contenido. El contenido principal también admite foco al entrar directamente.

## Composición y comportamiento

El consentimiento aparece primero, junto a las condiciones **vigentes** consultadas por `GET /consent/notice`. Estas se despliegan inicialmente cuando falta consentimiento o hace falta aceptar una versión nueva. No se presenta el aviso actual como una copia de una versión histórica aceptada: el contrato no ofrece consulta de avisos por versión.

Se conservan las consultas de estado e historial, aceptación, revocación, motivo opcional de hasta 255 caracteres, consecuencias y opciones del servidor. Abrir la revocación enfoca su título; Cancelar y Escape descartan el motivo y devuelven el foco. Un rechazo enfoca el aviso de error. La aceptación enfoca el estado actualizado y la revocación sus consecuencias. La recarga posterior ocurre sin desmontar el resultado.

Las condiciones y el historial tienen carga, error y reintento propios: un fallo de estas consultas no impide mostrar el estado de consentimiento. Una revocación exitosa actualiza inmediatamente el estado con la fecha confirmada por la API y el motivo enviado, incluso si falla la recarga posterior. Si el historial no se puede actualizar, se informa que puede estar desactualizado y se ofrece reintentar solo esa consulta. El historial conserva su tabla, con una región nombrada y accesible con Tab y flechas cuando necesita desplazamiento horizontal. El ancho interno mínimo evita partir los rótulos en celular; el contenedor posiciona también el caption oculto para que no desborde la página.

La pantalla se ordena en cuatro grupos (`PrivacyGroup`): Consentimiento, Recordatorios, Lectura y accesibilidad, y Tu información y tu cuenta. Cada grupo tiene un `h2` con una línea que lo describe y sus tarjetas en una sola columna; desde 56 rem de ancho de contenido el título queda a la izquierda y las tarjetas a la derecha, y con menos espacio el título va arriba. Así un paso que se abre (revocar, exportar, eliminar) solo alarga su propia columna. Dentro de una tarjeta los bloques se separan con una línea (`privacy-block`), sin tarjetas anidadas. El grupo Consentimiento reúne estado, revocación, condiciones vigentes e historial de decisiones. Se reutilizan logo y tokens existentes, sin dependencias nuevas. Los ejemplos del wireframe, nombre ficticio, fecha fija y anotaciones de implementación no se muestran como datos de la cuenta.

## Preferencias de lectura (alcance global)

`ReadingPreferences.tsx` ofrece texto al 100%, 150% o 200% y contraste reforzado. Solo se aplican al pulsar Guardar preferencias. `utils/readingPreferences.ts` valida el almacenamiento y guarda únicamente tamaño y contraste en `meditrace.reading.preferences`, sin sesión, identidad ni datos de salud. `main.tsx` restaura los ajustes antes de montar React.

La persistencia corresponde a este navegador, no a la cuenta ni a otros dispositivos. Si el navegador bloquea el almacenamiento, la selección se aplica a la visita actual y se informa ese límite; volver a la pantalla conserva el ajuste aplicado. No se solicita a la API guardar preferencias. No se sincronizan cambios entre pestañas que ya están abiertas.

El contraste modifica los tokens semánticos y los colores oscuros de las utilidades slate/blue todavía usadas por pantallas anteriores. La tipografía cambia la escala de rem sin impedir el zoom propio del navegador. Para el reflow se permite cortar palabras que exceden su contenedor; Button limita su ancho y Alert y ConsentCheckbox permiten que su texto se reduzca dentro de filas flex. Estos ajustes afectan también acceso, registro, medicamentos, tratamientos y horarios, conservando sus contratos y acciones.

## Recordatorios (HU11)

`ReminderSettings.tsx` reemplaza la tarjeta «En progreso» del wireframe con los ajustes reales (`GET`/`PUT /reminders/settings`, `hooks/useReminderSettings.ts`):

- **Notificaciones del navegador:** el estado se dice con ícono y texto (compatible sin permiso, activadas, desactivadas, bloqueadas, navegador sin soporte, sin https o no disponibles en el servidor). «Solicitar permiso de notificaciones» pide el permiso recién al tocarlo, registra `public/sw.js`, suscribe el navegador con la clave VAPID del servidor (`utils/pushNotifications.ts`) y lo guarda con `POST /reminders/push-subscriptions`. «Desactivar en este navegador» lo da de baja en el navegador y en el servidor. Si el permiso está bloqueado, explica cómo habilitarlo desde el navegador.
- **Cerrar sesión** desactiva las notificaciones de ese navegador (`sessionController.logout` da de baja la suscripción en el navegador y en el servidor antes de cerrar la sesión): una computadora compartida no sigue mostrando los medicamentos de otra persona. Al volver a entrar se activan con un clic; el permiso del navegador se conserva.
- **Suscripciones reemplazadas:** el navegador puede descartar o cambiar su suscripción sin avisar (por ejemplo, al bloquear y volver a permitir el permiso). Este navegador guarda su último endpoint en `localStorage` (`meditrace.push.endpoint`, solo la URL del servicio de push) y, si ya no coincide, borra el viejo del servidor antes de leer los ajustes; así no figura como «otro navegador». Si no se puede, el backend lo borra cuando su servicio lo rechaza, y «Enviar recordatorio de prueba» actualiza el conteo.
- **Correo:** casilla «Recibir también los recordatorios por correo» y campo «Correo para los recordatorios», precargado con el de la cuenta. Avisa que el correo incluye el nombre del medicamento y la cantidad. Validación en el cliente y en el servidor; un error va al campo y el foco también. Si el servidor no tiene SMTP, se informa «No disponible» sin formulario.
- **La casilla se guarda sola** al tildarla o destildarla, así nunca muestra algo que el servidor no hace. Al tildarla se activa con la dirección guardada, que de entrada es la de la cuenta. «Guardar correo» aparece solo si se cambia la dirección. Si el guardado falla, la casilla vuelve a como estaba y se muestra el error. El correo arranca desactivado: es opt-in porque saca el nombre del medicamento de la app.
- **Probar los avisos:** con un canal activo, «Enviar recordatorio de prueba» (`POST /reminders/test`) manda un aviso sin datos de tomas e informa qué canales lo aceptaron.

Las acciones no aparecen si el canal no está disponible: no hay botones que no hagan nada.

## Actividad de tu cuenta

`AccountActivitySection.tsx` resume lo que guarda el registro de auditoría (`GET /auth/me/activity`, `hooks/useAccountActivity.ts`): los inicios de sesión, también los que no se completaron, y las acciones sobre los datos de la cuenta, de la más reciente a la más antigua. Es la primera tarjeta de «Tu información y tu cuenta», antes de Exportar y Eliminar, y no se mezcla con el Historial de decisiones: las decisiones son pocas y tienen versión y motivo; la actividad crece todos los días y ya incluye la aceptación y la revocación.

- **Vista previa y ventana aparte:** la tarjeta muestra solo los 5 eventos más recientes, así su alto no cambia y Exportar y Eliminar quedan siempre en el mismo lugar. Si hay más, «Ver toda la actividad» abre `AccountActivityDialog.tsx`, un `dialog` nativo como el de carga manual de medicamentos: el título y «Cerrar» quedan fijos y solo se desplaza la lista, que recibe el foco al abrir para que las flechas la muevan. La página de atrás no se mueve. Escape o «Cerrar» devuelven el foco a «Ver toda la actividad», y Tab no sale de la ventana. Tarjeta y ventana comparten la misma consulta (`useAccountActivity`) y la misma fila (`AccountActivityItem.tsx`).
- **Lista, no tabla:** cada evento muestra fecha y hora (`<time>`) y el texto que arma el backend (`action_label`). No se muestran `resource_type` ni `resource_id`: un identificador suelto no le dice nada a la persona.
- **Eventos fallidos:** borde lateral `danger`, ícono `ShieldAlert` y una frase según el código del motivo (contraseña incorrecta, cuenta desactivada, sesión cerrada por seguridad); un código desconocido dice «No se completó.». El color nunca es la única señal.
- **Páginas:** se leen 10 eventos por vez. El endpoint devuelve una lista sin total, así que cada pedido trae uno más de los que muestra para saber si hay otra página. Dentro de la ventana, «Ver más actividad» suma la página a la misma lista, descarta los eventos repetidos (los nuevos corren el resto entre pedidos) y lleva el foco al primer evento agregado. Al llegar al final dice «No hay actividad más antigua.».
- **Estados:** carga, lista vacía, error con «Reintentar» (al completarse, el foco vuelve al título) y, en la ventana, error al cargar más, que conserva lo ya cargado y ofrece «Reintentar carga».
- **Alcance:** no exige consentimiento vigente. La fecha usa la zona del navegador, igual que el Historial de decisiones. La lista se lee al abrir la pantalla: lo que se haga después en la misma visita aparece al volver a entrar.

## Integraciones pendientes

| Función de la imagen | Evidencia actual | Resultado visible |
| --- | --- | --- |
| Espera para alertar al cuidador | HU24 implementada: la espera la fija el servidor (`caregiver_alert_after_minutes`) y el permiso «Alertas de tomas sin registrar» se elige por cuidador. No hay endpoint para cambiar la espera por cuenta. | Una línea lleva a Mis cuidadores, donde se eligen las alertas; no se muestra el selector de la imagen. |
| Exportación (HU30) | `requestDataExport` en `services/userDataService.ts`. | `ExportDataSection`: contraseña actual y descarga real del PDF. La eliminación ofrece «Exportar mis datos primero», que cierra su paso y abre el de exportación. |
| Eliminación de cuenta (HU31) | `GET /user-data/deletion-info` y `POST /user-data/deletion`. | `DeleteAccountSection`: consecuencias versionadas, contraseña actual, casilla explícita, Escape/Cancelar y resultado real. El hard delete incluye auditoría identificable y no exige consentimiento vigente. |
| Registro de auditoría de mi cuenta | `GET /auth/me/activity` (`services/activityService.ts`). `/consent/history` devuelve exclusivamente decisiones de consentimiento. | `AccountActivitySection`, en «Tu información y tu cuenta», separada del Historial de decisiones. Ver «Actividad de tu cuenta». |
| Condiciones aceptadas de una versión anterior | `/consent/notice` solo devuelve el aviso vigente; el historial almacena el identificador de versión. | Enlace desplegable a las condiciones vigentes, sin inventar archivos o texto histórico. |
| Política de conservación separada | No hay recurso independiente en el contrato de privacidad. | Se mantienen las consecuencias y opciones que provee el aviso de la API, sin agregar un enlace inexistente. |

Hace falta implementar y conectar los contratos respectivos para habilitar estas funciones.

## Verificación — 13 de octubre de 2026

Pasan typecheck, ESLint, build y 385 tests en 27 archivos. Los nuevos tests verifican aplicación solo al guardar, restauración, retorno al tamaño estándar, rechazo de valores inválidos, almacenamiento bloqueado, condiciones consultables ante un error de consentimiento y ausencia de acciones ficticias. Se mantienen los tests de consecuencias, payloads, aceptación, revocación, motivo, errores, sesión, foco, Escape y acceso al historial.

Chromium headless, frontend real con respuestas sintéticas de API aisladas: 1440×2754 (tamaño del wireframe), 1440×900, 768×1024, 390×844, 320×740 y 844×390. Se verificaron condiciones vigentes y versión anterior, estado revocado, éxito, errores/reintentos de estado y aviso, rechazo de revocación, historial vacío, foco y teclado, persistencia real de lectura tras recarga, texto al 150% y 200%, contraste reforzado, zoom CSS al 200% y movimiento reducido. Regresiones de agenda, tratamientos, medicamentos, alta, detalle, horarios, landing, login y registro, incluidas rutas privadas sin sesión. Treinta y dos auditorías axe sin infracciones, sin desbordamiento general ni errores JavaScript. Las capturas usan exclusivamente datos sintéticos y se guardan fuera de Git.

Contrastes sólidos medidos: texto secundario/surface 6,26:1; foco/landing-soft 5,30:1; borde de control/surface 3,53:1. Con contraste reforzado, texto secundario/surface 11,54:1 y borde/surface 7,17:1. No se probó con lector de pantalla, dispositivos físicos ni zoom nativo del navegador; axe no certifica cumplimiento WCAG completo.

## Eliminación definitiva (HU31)

La tarjeta es neutra y solo la confirmación abierta lleva `danger-surface`, como en cuidadores y medicamentos. Cancelar va antes del botón destructivo (variante `danger` de `Button`). «Exportar mis datos primero» cierra el paso sin enviar nada, descarta la contraseña y lleva el foco al paso de exportación. Un 422 que señala un campo se muestra solo junto al campo. Fallos al cargar consecuencias bloquean el envío; un 409 obliga a releer y confirmar otra vez; un 422 enfoca su campo. Ante red/timeout/5xx se informa que el resultado es incierto, sin simular éxito. Tras éxito `SessionController` invalida renovaciones, limpia sesión y push local y señala el borrado a otras pestañas (BroadcastChannel; fallback de storage sin identidad). Login anuncia el resultado confirmado. No hay recuperación ni comprobante persistido.
