# Thesaurus V1 revisada en pruebas

La entrega local contiene 401 fichas, 259 PAU y 142 propias. Hay 374 textos en prosa, 27 en verso, 87 conceptos, 19 bloques y 57 objetivos. La validación recompone 34.887 estados (4.497 presencias, 30.029 ausencias y 361 indeterminaciones), 10.503 evidencias y 7.619 posiciones. Los 350 pasajes de la base ratificada conservan su latín. D26 sigue pendiente y veta siete fichas en la V1. `productionCertified=false`.

## Preparación y restauración local

Extrae el ZIP de la V1 fuera del repositorio. Verifica el manifiesto antes de ejecutar el verificador, que regenera tres informes de auditoría. Extrae únicamente `Thesaurus-bank-2026-11-28.json` del ZIP fuente anidado a otro directorio. Establece `ENTREGA` como el directorio de extracción de la V1, `ORIGINAL` como la ruta de ese JSON y `PRUEBAS` como un directorio local separado.

```sh
node scripts/ratified-stage.mjs dry-run "$ENTREGA" "$PRUEBAS" "$ORIGINAL"
node scripts/ratified-stage.mjs stage "$ENTREGA" "$PRUEBAS" "$ORIGINAL"
THESAURUS_RATIFIED_TEST=1 npm run build
THESAURUS_RATIFIED_TEST=1 node scripts/serve.mjs
```

Abre [la aplicación de pruebas](http://127.0.0.1:8124/ThesaurusScriptorumLatinorum/) y carga `entrega-ratificada-pruebas.json` en **Programación ratificada · Pruebas**. La entrega es un archivo de intercambio. Los cuadernos creados son ediciones nativas del origen de pruebas y admiten la copia de seguridad habitual. La guía del banco es global. La del cuaderno usa una selección válida o una copia nativa con posiciones verificadas.

El comando `stage` es idempotente y protege la copia histórica por SHA-256. El rollback elimina solamente la entrega preparada y conserva la copia del banco byte a byte. Los cuadernos se respaldan y recuperan mediante la copia nativa.

```sh
node scripts/ratified-stage.mjs rollback "$ENTREGA" "$PRUEBAS" "$ORIGINAL"
THESAURUS_DELIVERY="$ENTREGA" THESAURUS_ORIGINAL_BANK="$ORIGINAL" \
  THESAURUS_STAGED_BANK="$PRUEBAS/entrega-ratificada-pruebas.json" npm test
THESAURUS_RATIFIED_TEST=1 THESAURUS_STAGED_BANK="$PRUEBAS/entrega-ratificada-pruebas.json" \
  npm run test:webkit -- tests/ratified-planner.spec.mjs
```

- Manifiesto V1 verificado (145 archivos) · `c48b450139cc2a2d8060d3ac4ac9168fffd32d0c7b869ce7608ff4f49bebc58e`
- Banco histórico de entrada · `0f30e4c75c06aaa3985bb46da9d3981cacdd2324c0fe50a94f46b157ab4cdd33`
- Entrega preparada · `2b0a704524ad22d6b38f23cb5f3241accef7acf2c19bc49358870cb093aa69ee`

## Cobertura al cierre de trimestre

| Política | Objetivos | Fichas | Rescates PAU |
|---|---:|---:|---:|
| Prosa, sin rescate | 48/57 | 22 | 0 |
| Prosa, con rescate | 56/57 | 28 | 7 |
| Permiso expreso de verso, con rescate | 56/57 | 27 | 7 |

La relativa sustantivada sigue siendo el déficit con rescate. Los vetos por anticipación, indeterminación, exclusiones y pares coincidentes se aplican también al rescate.

## Contraste morfológico y fuentes

Se comprobaron las huellas, IDs y anclas UTF-16 de los cuatro lotes y del JSONL combinado. En 13.982 ocurrencias hay 6.040 con algún lema compartido, 839 con candidatos de ambos motores sin lema literal compartido, 7.061 exclusivas de Collatinus y 42 sin candidatos. La criba y las rectificaciones se conservan localmente en la entrega. El cribado por lema deja abiertas lecturas ambiguas y análisis contextuales.

El verificador cotejó SHA-256 y texto normalizado de 45 fichas nuevas. Faltan los bytes originales de dos PDF que afectan a seis fichas con cotejo visual previo, Aragón ordinaria 2023 (A–D) y Andalucía ordinaria 2024 (1–2). En Aragón constan las variantes `pravoque/pravaque`, `inbecilla/imbecilla` y `puella. Iam/puella, iam`.

El testigo `pau.national.seed.canarias-2027-modelo.a` coincide con el pasaje y sus límites en la página 1 del PDF oficial. Se verificaron visualmente la opción A y el texto. El facsímil resalta «His rebus» y «Coacto» en negrita y enumera «administrent» e «inimicorum» en las preguntas de morfología. La ficha histórica carece de subrayados importados. La huella del PDF recuperado coincide con la cola previa (`afcb9dfc05ae202f4d2b39d720e76422e0146a2c6cdd09f567c6738440e77213`). [Modelo oficial de Canarias](https://www.gobiernodecanarias.org/cmsgob1/export/sites/educacion/web/bachillerato/_galerias/descargas/pau-2027/20261006_modelo-de-prueba-y-glosario-latin-ii-pau-27.pdf)

Quedan 185 cotejos visuales PAU históricos de los 186 que estaban pendientes. Para 151 hay candidatos por huella local con coincidencia de capa textual documentada. Para 24 hay PDF candidatos por huella local y la cola carece de coincidencia textual. Para diez no se hallaron los bytes de los candidatos de la cola, que apunta a Andalucía, Asturias y Cantabria 2026. Incluye candidatos ordinarios que requieren localizar el facsímil de la extraordinaria correspondiente.
