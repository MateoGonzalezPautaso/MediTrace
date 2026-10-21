# Verificación de HU15 — Consultar historial de tomas

Fecha: 21/10/2026. Rama: `feature/HU15-historial-tomas`. Código revisado: `1ab6296`, que incluye los pasos 1–3. Esta revisión agrega tres casos de frontend y documentación; no cambia el comportamiento de la aplicación.

Fuente de los cinco criterios: [Jira SCRUM-16](https://meditrace.atlassian.net/browse/SCRUM-16). El dashboard visual pertenece a [HU16, SCRUM-17](https://meditrace.atlassian.net/browse/SCRUM-17) y queda fuera de esta historia.

## Trazabilidad de aceptación

| Criterio de HU15 | Evidencia automatizada | Revisión en la aplicación local |
| --- | --- | --- |
| El historial muestra las tomas del período seleccionado. | Backend: rango inclusivo, límites de fecha, cambio de horario de verano y paginación estable. Frontend: siete días en la zona de la cuenta, borrador separado y reinicio de página al confirmar. | Consulta 21–31/10: 50 tomas en la primera página y 11 en la segunda; el 22/10 continúa con su encabezado. |
| Cada toma muestra su estado: no registrada, realizada, pospuesta u omitida. | Las respuestas y la pantalla conservan los cuatro estados, con texto e ícono. | Los cuatro estados aparecen en las siete tomas sintéticas del 21/10. |
| Las tomas omitidas muestran el motivo cuando fue registrado. | Motivo preestablecido, «Otro» con nota y ausencia de motivo. | «No la tenía», nota ficticia y «Sin motivo registrado». |
| Las tomas realizadas muestran cuándo fueron registradas. | Registro en otro día, filtro por fecha programada y formato en la zona de la cuenta. | Alfa de las 08:00 muestra fecha completa y hora de registro: 21/10/2026, 14:08. |
| Se distingue una toma no registrada de una explícitamente omitida. | Una brecha de 30 días no cambia automáticamente estados; pruebas separadas de ambas representaciones. | Íconos y textos diferentes y aclaración «Sin registro no significa omitida». |

Los tests de backend están en `backend/tests/integration/test_dose_history_api.py`: 29 casos, todos aprobados en ambos motores. También cubren aislamiento de cuentas, autenticación, lectura tras revocar consentimiento sin crear tomas, idempotencia y conservación de medicamento/cantidad tras editar un tratamiento o eliminar el medicamento del catálogo.

Frontend: `DoseHistoryPage.test.tsx` tiene 14 casos y cuatro auditorías jest-axe sin infracciones. `useDoseHistory.test.tsx` y `doseService.test.ts` cubren HTTP, período/página confirmados, reintento y respuestas tardías, incluyendo StrictMode. `AuthNavigation.test.tsx` cubre restauración, protección, retorno tras login, menú activo, navegación y logout.

Los tres casos agregados en esta revisión comprueban que una limitación por consentimiento o por horizonte de generación conserva las tomas existentes en pantalla, y que un reintento consulta el período confirmado mientras conserva otro borrador para una consulta posterior.

## Checks locales finales

| Check | Resultado |
| --- | --- |
| Backend: `ruff check .` | Aprobado. |
| Backend: `pytest -q`, SQLite en memoria y `TEST_DATABASE_URL` sin definir, como en CI | 652 aprobados, 5 omitidos: cuatro casos de concurrencia y uno de migraciones exclusivos de PostgreSQL. |
| Backend: `pytest -q`, PostgreSQL 15 descartable | 657 aprobados, sin omisiones. Incluye concurrencia y comparación de migraciones con los modelos. |
| Alembic: `upgrade head`, `check`, `downgrade base` | Aprobados en SQLite descartable y PostgreSQL 15 descartable; sin operaciones nuevas de migración. |
| Frontend: `npm run typecheck`, `npm run lint` | Aprobados. |
| Frontend: `npm test` | 614 aprobados en 38 archivos. Incluye la suite de accesibilidad. |
| Frontend: `npm run build` | Aprobado. Persiste el aviso de chunk mayor a 500 kB: 555,47 kB, 164,51 kB gzip. |
| Docker: `docker compose config --quiet`, `docker compose build backend frontend` | Aprobados. |
| Higiene del índice Git y reglas de `.gitignore` de CI | Aprobadas: sin builds, dependencias, bytecode ni archivos de entorno versionados. |

Las migraciones SQLite emiten el aviso esperado sobre el índice por expresión que ese motor no puede reflejar; PostgreSQL sí lo compara. Vitest conserva avisos de `act` en Agenda y, en una ejecución, AuthProvider. No se retiraron pruebas ni se cambiaron dependencias para obtener estos resultados. Estos checks son locales; no equivalen a una ejecución remota de CI.

Las pruebas PostgreSQL usaron exclusivamente el contenedor temporal `meditrace-hu15-review-pg-20261021`, sin puerto publicado y con base/credenciales sintéticas. Se eliminó junto a su volumen al terminar. La base de desarrollo conserva los datos de demostración. Los tests SQLite usan su fixture en memoria; la base de migraciones también fue descartable.

## Revisión manual y accesibilidad

Chrome con la API local existente y datos sintéticos, sin mocks de navegador. Se usó una pestaña de revisión; al terminar se restauraron el tamaño de texto, el viewport y la consulta original 15–22/10 de la pestaña del usuario.

- Resoluciones CSS verificadas: 1440×900, 768×1024, 390×844 y 320×740. Un solo `main`, siete tomas visibles en la consulta inicial y sin desbordamiento horizontal general ni elementos del contenido fuera del viewport. Los controles de la página tienen al menos 48 px de alto.
- Validación por teclado: Desde posterior a Hasta muestra el error asociado y enfoca Hasta con contorno visible. Consultar y Siguiente mediante Enter actualizan los resultados y enfocan su encabezado.
- Texto al 200% desde las preferencias de MediTrace: raíz de 32 px, campos/filas apilados y sin desbordamiento horizontal a 768×1024. Se restableció el valor original, 100%.
- Los estados conservan texto e ícono. Contrastes sólidos medidos con el script de la skill: texto secundario 6,26:1, realizada/aviso 5,30:1, no registrada 5,56:1, pospuesta 6,21:1, botón primario 11,34:1, borde de control 3,53:1 y foco 5,65:1.
- La revisión del paso 3 ya verificó vacío real, límite futuro y los consumidores del menú: Agenda Día/Semana, Medicamentos, Tratamientos y Privacidad. Sigue documentada en [decisiones visuales](ui-decisions.md#historial-de-tomas-hu15--21-de-octubre-de-2026).

Artefactos locales, fuera de Git: `/tmp/meditrace-hu15-review/`. Incluyen los reportes `backend-sqlite.json`, `backend-postgres.json`, `frontend-checks.json`, `browser-checks.json`, `text-200.json`, `contrast.json`, el log de build Docker y capturas `history-1440.jpg`, `history-768.jpg`, `history-390.jpg`, `history-320.jpg`, `history-invalid.jpg` y `history-text-200.jpg`. Son capturas del área visible; sus dimensiones de imagen pueden diferir del viewport CSS informado por Chrome.

**Límites explícitos:** la herramienta solo ofrece control de viewport; no expone emulación de movimiento reducido. Chrome bloquea el acceso automatizado a sus páginas internas y el atajo de zoom no cambió la escala. Se verificó texto al 200%, pero siguen pendientes el zoom nativo al 200% y activar movimiento reducido en una revisión manual. Las reglas existentes de reducción de transiciones se revisaron en código; no se incorporan animaciones nuevas. Tampoco se probaron dispositivos físicos, teclado virtual ni lector de pantalla. Los errores de red/422, sesión y consentimiento revocado se cubren con fixtures automatizados; no se revocó el consentimiento ni se cerró la cuenta abierta. Axe no acredita por sí solo WCAG completa.

## Cierre según Definition of Done

| Punto | Estado |
| --- | --- |
| Cinco criterios de aceptación de HU15 | Verificados con la evidencia indicada. |
| Tests automatizados | Aprobados localmente; CI remota se verifica al abrir el PR. |
| Datos sintéticos | Verificado en fixtures y capturas de esta historia. |
| Documentación de API, rutas, dominio, estado, decisiones y mapa del frontend | Revisada y sincronizada. La API y las rutas no cambiaron durante esta revisión. |
| Accesibilidad | Controles automáticos y revisión manual disponible aprobados; completar los límites explícitos anteriores. |
| Revisión de otro integrante del equipo | Pendiente. Esta revisión del agente no reemplaza la revisión humana que exige `CONTRIBUTING.md`. |
| Entorno de prueba y demostración al PO | Pendiente: el proyecto todavía no dispone de ese entorno. |

HU15 permanece **En curso**. Los pasos 4 y 5 quedan documentados en su alcance local; el cierre completo depende de esos controles manuales, la revisión del equipo, CI y despliegue. No se publicaron cambios ni se modificó el estado de Jira.

## Recorrido para quien revisa

1. Abrir `/historial` con la cuenta local de demostración. Confirmar los siete días iniciales en su zona horaria.
2. Consultar el 21/10/2026 y contrastar los cuatro estados, los tres casos de motivo y la fecha/hora de registro de Alfa.
3. Consultar 21–31/10/2026, recorrer Siguiente/Anterior y comprobar que el encabezado conserva el período y repite el día que cruza páginas.
4. Editar Desde/Hasta sin confirmar: la consulta visible debe conservar su período. Enviar un rango invertido: Hasta debe recibir el foco y explicar el error.
5. Consultar 15–20/10/2026 para el vacío real y 1–2/02/2027 para la limitación de generación. No registrar ni corregir tomas desde esta pantalla.
6. Completar los controles de accesibilidad pendientes, revisar el PR como otro integrante y validar CI antes de cerrar la historia.
