# HU29 — Consultar accesos al resumen

Historia SCRUM-30. Rama `feature/HU29-consultar-accesos-al-resumen`, sobre HU27.

> Como persona usuaria, quiero consultar cuándo se accedió a un resumen que
> compartí, para mantener el control sobre mi información.

## Recorrido

**Quien recibe el enlace** abre `/resumen-compartido#TOKEN`. Antes de ver el
contenido, la página pide «Tu nombre» y explica que quien compartió el enlace va
a ver ese nombre junto a la fecha y la hora de la consulta. Hasta que no escribe
un nombre válido no se pide el resumen ni se registra nada. Con el resumen
cargado, la página aclara a qué nombre quedó registrada la consulta. Cada vez
que se abre el enlace se vuelve a pedir el nombre: no se guarda en el navegador.

**La persona que compartió** entra a Resúmenes, abre una versión y baja hasta
«Enlaces y accesos». Ve cada enlace de esa versión (el más nuevo arriba), con:

- fecha de creación y de vencimiento;
- estado con ícono y texto: «Vigente» o «Vencido»;
- cantidad de accesos;
- la lista de accesos, del más reciente al más antiguo: nombre escrito y fecha
  y hora, en la zona horaria del dispositivo.

«Actualizar» vuelve a consultar sin recargar la página. Al crear un enlace nuevo
desde «Compartir esta versión», la lista se actualiza sola.

## Criterios de aceptación

| Criterio | Cómo se cumple | Evidencia |
|---|---|---|
| El sistema registra cada acceso | Cada lectura pública autorizada inserta una fila en `summary_share_accesses` (HU27), ahora con el nombre. Los intentos rechazados (token inválido, vencido, nombre inválido) no registran nada | `test_public_read_returns_only_the_immutable_snapshot_and_records_access`, `test_opening_asks_for_a_valid_name_and_records_nothing_without_it` |
| Consultar fecha y hora de cada acceso | `GET /summaries/{id}/share-links` y la sección «Enlaces y accesos» | `test_the_owner_sees_each_link_with_its_accesses_newest_first`; frontend «lists each link with its status…» |
| Mostrar la información disponible sin exponer datos innecesarios | Solo fecha/hora y nombre declarado. Sin IP, user agent, correo, token, huella ni URL. El nombre no va a auditoría ni a logs, y la lectura pública no lo devuelve | `test_the_name_is_normalized_and_kept_with_the_access`; assertions de claves exactas y ausencia del token |
| Los registros no pueden ser modificados por la persona usuaria | No hay endpoint de edición ni borrado: `PUT`, `PATCH` y `DELETE` responden `405`/`404`. La pantalla no ofrece acciones y lo aclara. Solo la eliminación de la cuenta (HU31) los borra | `test_the_owner_cannot_edit_or_delete_the_accesses`, `test_deleting_the_account_removes_links_and_accesses` |
| Cuando se accede al link se pregunta el nombre | `viewer_name` obligatorio en `POST /shared-summaries/open`; formulario previo en la página pública | Tests de backend parametrizados y «asks for a name first…», «does not open the summary without a name…» |

## Decisiones

- **El nombre no se verifica.** Es lo que la persona escribe: puede ser un
  apodo o «Dra. Ruiz». La pantalla de la dueña lo presenta como «el nombre que
  escribió», y la página pública avisa que se comparte con quien envió el enlace.
- **Normalización en el servidor:** se quitan los espacios de los extremos y se
  deja uno solo entre palabras; de 2 a 80 caracteres; se rechazan caracteres de
  control y de formato invisibles (por ejemplo, el de inversión de texto), que
  podrían disfrazar el nombre en la lista. El frontend aplica las mismas reglas
  para avisar antes de enviar, pero la regla vale en el servidor.
- **Accesos anteriores a HU29:** la columna es nulable para no inventar datos;
  se muestran como «Sin nombre registrado».
- **Estado del enlace:** lo calcula el servidor (`active`/`expired`) con su
  reloj. HU28 sumó `revoked` («Revocado»): ver [HU28](hu28-revocar-resumen.md).
- **Lectura sin consentimiento vigente:** como el resto de los resúmenes,
  consultar los accesos no exige consentimiento. Tampoco cambia que la lectura
  pública deja de funcionar si la dueña revoca el consentimiento (HU27).
- **Sin auditoría de la consulta:** leer los accesos no escribe nada. El acceso
  público tampoco genera un evento de auditoría: vive en su propia tabla, como
  en HU27.
- **Exportación (HU30):** la exportación de datos actual no incluye enlaces ni
  accesos. Queda fuera del alcance de esta historia.

## Contrato

Ver [API](api.md#enlaces-temporales-de-resúmenes-hu27) y
[modelo de datos](modelo-de-datos.md#enlaces-temporales-y-accesos-hu27).
Migración `0024_summary_share_access_viewer_name.py`, generada con Alembic y
revisada a mano (autogenerate no detecta el check del nombre). Se verificó
`upgrade`, `alembic check` y `downgrade -1` en la base PostgreSQL de desarrollo.

## Datos de demostración

`backend/scripts/demo_seed.py` carga una cuenta con dos semanas de uso, tres
versiones de resumen y cinco enlaces en distintos estados, con accesos a nombre
de personas sintéticas y uno sin nombre (anterior a HU29). Uso y credenciales en
el encabezado del script.

## Verificación

Resultados al 15/11/2026 en la rama, dentro de los contenedores de docker compose:

- Backend: `ruff check .` aprobado; `pytest` con SQLite: 1138 aprobadas y 21
  omitidas (las que requieren PostgreSQL). No se corrió la suite contra
  PostgreSQL; la migración se verificó a mano en la base de desarrollo.
- Frontend: `npm run lint`, `npm run typecheck` y `npm run build` aprobados;
  `npm test`: 906 pruebas aprobadas en 62 archivos.
- Chrome con los datos de `demo_seed.py`: en `/resumenes/:id` la sección lista
  enlaces vigentes y vencidos con sus accesos; en la página pública, enviar sin
  nombre (con Enter) deja el foco en el campo con el error, y con nombre muestra
  el resumen y el acceso aparece en la cuenta. Crear un enlace actualiza la lista
  sola. A unos 620 px de ancho no hay desplazamiento horizontal.
- Contraste: `--color-focus` 5,96:1 y `--color-muted` 6,26:1 sobre blanco.

No se revisó con lector de pantalla, zoom al 200 %, 320 px ni movimiento
reducido; axe (en las pruebas) no certifica por sí solo cumplimiento WCAG.
