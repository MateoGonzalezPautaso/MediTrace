# HU19 — Actualizar stock automáticamente

Implementación local en `feature/HU19-actualizar-stock-automaticamente`, pendiente
de revisión del equipo, CI y despliegue. Historia: SCRUM-20.

## Comportamiento

- Registrar una toma realizada descuenta la cantidad de su medicamento. Usa el
  medicamento y la cantidad conservados por la toma histórica, cuando existen.
- Las tomas según necesidad descuentan la cantidad efectivamente registrada.
  Repetir su clave idempotente devuelve la toma existente sin otro descuento.
- Una omisión o una postergación no descuenta stock. Corregir realizada a omitida
  devuelve únicamente las unidades efectivamente descontadas por esa toma.
- Si el stock no alcanza, se descuenta lo disponible y queda en cero. No se
  impide registrar una toma por una diferencia con el inventario informado.
- Si no hay stock informado (`null`), no se inventa un valor. Cero sigue siendo
  distinto de «sin informar».
- La edición manual de HU18 conserva su endpoint y formulario: reemplaza el valor
  vigente. Una corrección posterior de realizada a omitida suma su devolución
  sobre ese valor corregido; no restaura una fotografía antigua del stock. Si se
  había borrado el stock con `null`, la corrección lo conserva sin informar.
  Las devoluciones respetan el máximo representable de 999999999,999 unidades.
- No se descuentan tomas anteriores a la migración ni al consultar la agenda,
  el historial, los recordatorios o las alertas.

## Integración técnica

`dose_stock_service.py` se llama desde los registros existentes de HU12, HU14
y HU17. Stock, estado de toma, auditoría y estado de la alerta HU20 se guardan
en la misma transacción. No hay endpoints nuevos ni cambios en las respuestas;
Medicamentos y la vista del cuidador leen el stock vigente mediante sus contratos
existentes. No se cambió el frontend ni se agregó una nueva pantalla.

PostgreSQL bloquea la toma y luego el medicamento. El bloqueo del medicamento es
`FOR NO KEY UPDATE`, compatible con los bloqueos de FK de tomas según necesidad
insertadas en paralelo, y refresca el objeto ORM para leer el último stock.
La corrección manual usa el mismo bloqueo de fila del medicamento.

La auditoría agrega `medication_stock_adjusted` con id de medicamento, sin
cantidades ni nombres; las auditorías de registro de toma se mantienen.

## Base de datos

Migración `0018_dose_stock_deduction.py`, generada con Alembic y revisada para
agregar el check y preservar el índice de recordatorios en SQLite y PostgreSQL.
Agrega `doses.stock_deducted_quantity` (`numeric(12,3)`, default cero), con
restricción de cantidad no negativa y de coherencia con el estado realizado,
medicamento y cantidad de la toma.

Las tomas existentes comienzan con descuento cero: nunca se ejecuta un descuento
retroactivo ni una devolución de unidades que HU19 no hubiera descontado.
El downgrade se rechaza mientras haya descuentos pendientes de devolución para
no perder su trazabilidad. No se debe poner una toma como omitida para forzar un
downgrade: los estados deben reflejar el registro de la persona.

## Criterios y pruebas

| Criterio de Jira | Evidencia |
|---|---|
| Realizada descuenta la cantidad correspondiente | `test_taken_deducts_available_units_once`, `test_as_needed_retry_never_deducts_twice`, prueba de medicamento histórico |
| Omitida no descuenta | `test_skipping_and_postponing_do_not_deduct`, prueba de devolución parcial y correcciones repetidas |
| Posponer no modifica stock | `test_skipping_and_postponing_do_not_deduct` |
| Puede corregirse manualmente | `test_manual_stock_correction_remains_available` y suite de HU18 |
| No disminuye por debajo de cero | Casos parametrizados con stock parcial, cero y exactamente igual a la toma |

`tests/integration/test_dose_stock_api.py` incluye también rollback de registro,
stock y auditoría ante una falla; apertura y resolución inmediata de alerta; y
pruebas PostgreSQL de dos tomas concurrentes y de inserciones según necesidad
sobre tratamientos distintos que usan el mismo medicamento.

## Cómo probarlo

1. Ejecutar `docker compose up --build`: aplica la migración antes de arrancar.
2. Cargar un medicamento sintético con 10 unidades y un tratamiento de 1,25 por
   toma. Registrar una toma habilitada como realizada y volver a Medicamentos:
   quedan 8,75 unidades.
3. Marcar otra toma como omitida o posponerla: conservar 8,75.
4. Corregir la primera a omitida: volver a 10; registrarla de nuevo como realizada:
   volver a 8,75, sin acumular devoluciones.
5. Corregir manualmente el stock a 0,5 y registrar otra toma de 1,25: queda cero.
6. Borrar la cantidad disponible y registrar otra toma: sigue «Sin informar».
7. Registrar una toma según necesidad con cantidad fraccionaria y comprobar el
   descuento. Configurar un umbral y comprobar el aviso al cruzarlo.

Los datos de todas las pruebas son sintéticos. La revisión humana, CI remota y
despliegue quedan pendientes; los resultados de los checks locales se informan
al finalizar la implementación.

## Verificación local — 04/11/2026

- Ruff y `git diff --check`: aprobados.
- Suite completa del backend en SQLite: 906 aprobadas, 8 omitidas (casos que
  requieren PostgreSQL), 178,84 segundos. Advertencias de reflexión de índices
  SQLite y adaptación de fechas de Python en los tests de migraciones.
- PostgreSQL 15, base descartable: 21 pruebas aprobadas en
  `test_dose_stock_api.py` y `test_migrations.py`, 22,60 segundos. Incluye las dos
  pruebas de concurrencia de stock, comparación de modelos/migraciones y
  recorridos de upgrade/downgrade. Se inició también la suite PostgreSQL completa
  y se interrumpió; no se presenta como aprobada. Queda su ejecución en CI.
- Servidor Uvicorn real, base PostgreSQL separada y datos sintéticos: prueba HTTP
  aprobada de realizada, rechazo de repetición, devolución al corregir, toma
  según necesidad con reintento, edición manual y stock parcial hasta cero.
- `alembic check` en PostgreSQL sin diferencias. Downgrade de 0018 con descuentos
  activos rechazado y versión 0018 conservada, como protección contra pérdida de
  trazabilidad.
- No hubo cambios en componentes ni contratos HTTP del frontend. No se ejecutó
  su suite ni se hizo QA visual para esta implementación de backend.
