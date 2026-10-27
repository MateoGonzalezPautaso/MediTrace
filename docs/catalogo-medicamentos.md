# Catálogo compartido de medicamentos

El catálogo del VNM está disponible para todas las cuentas desde el primer
ingreso. Se busca desde Medicamentos y desde el alta o la edición de un
tratamiento. La lista personal guarda únicamente lo que la persona selecciona
o carga manualmente; no se generan miles de registros por cuenta.

## Carga inicial

La migración `0010_shared_medication_catalog.py` crea el esquema y conserva los
medicamentos y tratamientos existentes. `backend/scripts/start.sh` aplica las
migraciones y ejecuta:

```sh
python -m app.cli.import_catalog data/medicamentos.csv \
  --extracted-on 2026-10-15 --complete-snapshot --if-empty
```

El CSV viaja con el backend. `--if-empty` carga la versión inicial solo cuando
todavía no hay importaciones, de modo que reiniciar una instancia no reemplaza
una actualización administrativa posterior. Al ejecutar uvicorn directamente,
aplicar Alembic y ejecutar este comando desde `backend/` una vez antes de usar
el catálogo. Con Docker ya lo hace el script de arranque.

## Actualizar el catálogo

Guardar la nueva descarga en una ruta accesible al backend. Desde `backend/`,
validar y revisar primero el reporte:

```sh
python -m app.cli.import_catalog /ruta/catalogo.csv \
  --extracted-on AAAA-MM-DD --complete-snapshot --dry-run
```

Después ejecutar el mismo comando sin `--dry-run`. Con Docker, anteponer
`docker compose exec -T backend` desde la raíz del repositorio y usar una ruta
del contenedor. `backend/` está montado en `/app` durante el desarrollo.

- `--extracted-on` es la fecha real de descarga. Si se omite, se conserva como
  desconocida y así se informa en la interfaz; nunca se inventa a partir de la
  fecha de importación.
- `--source-url` permite registrar la fuente HTTPS; por defecto es el VNM.
- `--complete-snapshot` declara que la descarga incluye todo el catálogo:
  las presentaciones ausentes dejan de aparecer en nuevas búsquedas. Usarlo
  únicamente después de confirmar que el scraper terminó la descarga completa.
- Sin `--complete-snapshot`, la carga es aditiva: las filas anteriores siguen
  disponibles. Cada resultado conserva el lote en que fue visto por última vez.
- `--dry-run` informa altas, coincidencias, duplicados exactos y presentaciones
  que saldrían de la búsqueda; no modifica datos.

El reporte usa solo conteos. Se valida el archivo completo antes de escribir;
la promoción es transaccional y las importaciones se serializan mediante un
candado de transacción en PostgreSQL. Una ejecución repetida de un archivo con
la misma procedencia, fecha y modo de importación es idempotente.

## Identidad y conservación

Cada versión de una presentación tiene un id interno y una huella de los siete
campos de datos de origen. El código de barras es opcional y se conserva como
texto de 14 dígitos. `codigo` tampoco identifica de forma única una presentación.
Los UUID y los índices de la interfaz del sitio no forman parte de la identidad.
Solo se consolidan filas con los siete campos exactamente iguales, recortando
espacios exteriores. Cambiar la composición u otro dato identificatorio crea
una nueva versión; las selecciones anteriores quedan intactas.

Al seleccionar se crea, o recupera si ya existe, un `Medication` de la cuenta.
Guarda `catalog_medication_id` y `catalog_snapshot` con datos y procedencia de
ese momento. La presentación visible combina forma, composición y envase para
que la agenda y los recordatorios también distingan concentraciones. Los datos
importados son de solo lectura; para otros datos se conserva la carga manual.

La incorporación requiere consentimiento vigente y registra `medication_created`
con ids, en la misma transacción. La búsqueda solo exige autenticación y sigue
disponible después de revocar el consentimiento. Borrar una selección conserva
las reglas de tratamientos activos e historial, sin modificar el catálogo global.

La presencia en una descarga no informa stock, disponibilidad actual ni una
recomendación de uso. Una ausencia posterior tampoco se interpreta como retiro
comercial. La selección no completa cantidad por toma, frecuencia ni horarios.

## Revertir la migración

El downgrade elimina las tablas compartidas y restaura el esquema anterior.
Se rechaza si hay medicamentos personales vinculados al catálogo: evita perder
sus datos o intentar reducir presentaciones extensas a 100 caracteres. Antes
de revertir en una base con uso real de esta función, preparar una migración
de conservación de esas selecciones y respaldar la base. Los tests verifican
upgrade, comparación de esquema y downgrade en bases descartables.
