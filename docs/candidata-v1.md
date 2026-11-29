# Candidata de producción de Thesaurus

| Estado | Resultado |
|---|---|
| Preparación técnica | Candidata ejecutable para aceptación docente |
| Certificación documental | Pendiente. Quedan 185 cotejos visuales históricos y los bytes originales de dos PDF que reúnen seis fichas nuevas. |
| Auditoría filológica | Se conserva la revisión ratificada de la V1, con sus indeterminaciones y sus vetos. D26 continúa pendiente. |
| Certificación de producción | `productionCertified=false` |

La carga local incorpora las 401 fichas y los 87 conceptos ratificados. El planificador está en el banco ordinario. La prosa es la opción inicial, el verso exige consentimiento booleano guardado con el cuaderno y las fichas sin clasificación quedan excluidas. Rescate PAU, precedencias y vetos siguen aplicándose. Los óptimos de referencia permanecen en 48/57 sin rescate y 56/57 con rescate.

En Canarias 2027, modelo A, se reproducen en negrita «His rebus» y «Coacto» en el banco, el cuaderno y Word. El documento imprime esas palabras en negrita. Los subrayados de ejercicios conservan su propio tipo de marca. [Facsímil oficial, página 1](https://www.gobiernodecanarias.org/cmsgob1/export/sites/educacion/web/bachillerato/_galerias/descargas/pau-2027/20261006_modelo-de-prueba-y-glosario-latin-ii-pau-27.pdf)

## Datos locales

El banco y el registro de incorporación se guardan en la misma transacción IndexedDB. Las fichas con un ID ya presente se conservan, también si el latín difiere. En ese caso quedan excluidas de la planificación ratificada y se avisa al arrancar. Los cuadernos y el historial editorial conservan sus revisiones. Una visita posterior lee el registro y evita nuevas escrituras.

En **Banco de textos → Importación y administración**, usa **Revertir incorporación del banco ratificado** para quitar solo las fichas instaladas que sigan intactas y sin referencias. El rollback conserva las fichas editadas, los cuadernos y las etiquetas que continúen en uso. **Incorporar banco ratificado** permite reactivar la semilla y completa las fichas que falten, respetando el criterio de ID de la primera incorporación.

Cada origen de previsualización tiene almacenamiento independiente. Para ensayar con datos previos exporta una copia desde la aplicación habitual, restáurala en la previsualización y recárgala para ejecutar la incorporación sobre esa copia.

## Compilación y comprobaciones

Prepara la entrada local siguiendo [la integración V1](integracion-v1-revisada.md). Node 22 verifica su huella y genera el recurso de ejecución automáticamente.

```sh
THESAURUS_V1_BANK="$PRUEBAS/entrega-ratificada-pruebas.json" npm run build
THESAURUS_CANDIDATE=1 node scripts/serve.mjs
```

La compilación candidata se escribe en `dist-candidate`. El flujo de publicación existente consume `dist`. La candidata arranca en `127.0.0.1:8125` o, para el iPad en la misma red privada, en el puerto 8443 con certificado TLS y contraseña. El servidor requiere `THESAURUS_PREVIEW_BIND`, `THESAURUS_PREVIEW_CERT`, `THESAURUS_PREVIEW_KEY` y `THESAURUS_PREVIEW_PASSWORD` para ese acceso.

```sh
THESAURUS_CANDIDATE=1 npm run test:webkit -- tests/ratified-candidate.spec.mjs
PAU_INDEPENDENT_CORPUS="/ruta/al/corpus-aragon" node --test tests/*.integration.mjs
```

La regresión del corpus de contraste aragonés se ejecutó con los tres PDF oficiales recuperados. La segunda regresión requiere los 16 PDF exactos del adjunto histórico `Archivo.zip`. Los nombres y el alcance constan en [la auditoría del importador nacional](auditoria-pau-nacional.md).
