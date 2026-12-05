# Paso previo a la publicación de Scrinium

> Referencia histórica. Desde la PR #76 el banco se compila desde `data/pau/bank.json` y Pages publica mediante `.github/workflows/teaching-bank.yml`.


La CI ordinaria y la compilación privada R16 son contratos diferentes.
No se debe alterar el hash ni los recuentos R16 para hacer pasar una ampliación.

Se ha preparado un contrato de **prevalidación**, no una entrega certificada.
El empaquetado y Pages siguen sin activar ese contrato. El responsable de la
auditoría debe proporcionar el paquete final sin indeterminaciones, su
manifiesto verificado y un sello independiente vinculado a sus bytes. El
sello no puede generarse desde un candidato sin revisar.

El comando es:

```sh
node scripts/verify-production-bank.mjs banco-certificado.json sello-certificado.json
```

El paquete debe utilizar `thesaurus-ratified-production-v1`, la estructura de
intercambio v5, `productionCertified: true`, la huella del manifiesto y perfiles
de ficha certificados. Conserva los 87 conceptos, 19 bloques y 57 objetivos.
El sello utiliza `scrinium-production-seal-v1`, `scope` (`local` o
`public-pau`), `packageSha256`, `manifestSha256` y `counts` con los
recuentos exactos: `texts`, `pau`, `prose`, `poetry`, `blockedD26`,
`pairs`, `evidence` y `states` (los cuatro estados gramaticales).
El contrato final deberá conciliarse con la estructura real de la auditoría.

La comprobación verifica hashes, recuentos, referencias de evidencias,
anclas UTF-16, estados completos, incompatibilidades, colocación y un óptimo
de cobertura 57/57 con rescate PAU y sin poesía. D26 permanece pendiente:
una presencia del imperativo presente excluye la ficha de la planificación,
pero no del archivo documental. La validación no certifica por sí misma
la calidad filológica ni la autorización para distribuir datos.

**Distribución:** el corpus local completo y el corpus PAU público no son
necesariamente idénticos. No publicar textos propios, cuadernos, revisiones
ni notas privadas sin autorización. Antes de empaquetar el corpus público
hay que verificar su proyección documental y ejecutar la aceptación con
los datos reales. No distribuir modelos orientativos. No fusionar la PR
para publicar hasta que se cumplan estas condiciones y se haya ensayado
la migración desde las versiones existentes sin pérdida de datos.

## Entrega pública R30

R30 utiliza `thesaurus-ratified-production-r30-v1` y el sello `scrinium-production-seal-r30-v1`, con alcance `public-pau`. El sello incluye las huellas de la matriz R10, de la matriz entregada y del dictamen independiente en `r10MatrixSha256`, `matrixSha256` e `independentReviewSha256`. El banco conserva las parejas en `commonOptions` y los datos de migración en `legacyMigration`. El validador exige 1.219 fichas físicas, 1.194 visibles y los 25 alias históricos.

Compila con `SCRINIUM_CERTIFIED_BANK` y `SCRINIUM_CERTIFIED_SEAL`. Extrae el archivo público definitivo en `dist-candidate` para ejecutar la aceptación WebKit con `THESAURUS_CANDIDATE=1 SCRINIUM_ACCEPTANCE_SCOPE=r30-public npx playwright test --config playwright.candidate.config.mjs`. Publica el mismo archivo en Releases y proporciona a Pages las huellas del archivo y del dictamen verificados.
