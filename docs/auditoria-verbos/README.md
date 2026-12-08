# Auditoría verbal preliminar (no certificada)

Base: `8061def707690189f1d3b5aa2f2c3cf1326ea182`. Gaffiot: [JSON fijado](https://github.com/Gaffiot/digital-gaffiot-json/blob/f88dc7480d44e6f3713e46770ef2c473fee77694/gaffiot.json).
No se incluye ni se consulta el diccionario en la aplicación.

Se ejecutan las funciones reales de los dos motores vendorizados con los mismos datos Collatinus.
Se conservan `cle` (incluidos números de homógrafos), UID y posición de la fila original.
La matriz compacta contiene todos los lemas verbales, modelos, referencias y señales de revisión.
Los índices de señales apuntan a `flagNames`. Las puntuaciones solo permiten priorizar candidatos:
no constituyen verificación filológica. Una coincidencia de sufijo puede ser accidental.
La ausencia de un tema o de una forma en una fuente no prueba que la forma sea inexistente.
No se debe trasladar automáticamente la matriz al vocabulario.

## Reproducción

```sh
node scripts/audit-verbal-paradigms.mjs /ruta/gaffiot.json /ruta/auditoria-nueva
```

El directorio no debe existir. El informe detallado generado incluye las formas originales,
los temas, los duplicados y los candidatos; no contiene definiciones francesas.
La base y la versión de Gaffiot deben coincidir con las referencias del informe.
No se han modificado los motores de producción, datos personales, PAU ni flujos de exportación.
No se han lanzado GitHub Actions. Este informe no autoriza la publicación.
