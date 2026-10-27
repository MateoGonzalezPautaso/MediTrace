# Catálogo compartido de medicamentos

`medicamentos.csv` es el archivo de producción provisto para el catálogo, con
15.866 presentaciones de 191 laboratorios. Fuente:
https://servicios.pami.org.ar/vademecum/views/consultaPublica/listado.zul.
Fecha de extracción informada por quien aportó el archivo: **15/10/2026**.

SHA-256: `111bf1071038d1d6eefba1ef8388d7175a3bd1fae019dfe3899b55d84e7d460e`.

Son datos públicos de productos, sin información de pacientes. Este archivo no
es un fixture: los tests y las capturas usan exclusivamente productos sintéticos.
La descarga contiene 1.019 filas sin código de barras y 588 composiciones que
terminan en puntos suspensivos. La aplicación conserva ese texto, lo identifica
como incompleto y no intenta reconstruirlo. No se importan imágenes, UUID de
componentes ni supuestos datos de disponibilidad.

La carga inicial y las actualizaciones están documentadas en
[`docs/catalogo-medicamentos.md`](../../docs/catalogo-medicamentos.md).
