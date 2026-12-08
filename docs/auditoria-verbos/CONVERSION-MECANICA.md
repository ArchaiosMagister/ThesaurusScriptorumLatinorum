# Conversión mecánica de los enunciados existentes (solo auditoría)

La certificación filológica independiente y la presentación son operaciones distintas.
Las 3.496 decisiones previas conservan su autoridad y sus registros no se modifican.
El motor ya genera las formas completas de los enunciados anteriores a partir de las
celdas 121, 139, 187 y 265 y, para deponentes, se puede reutilizar la celda real 375.
La conjugación procede del modelo del mismo lema, no de deducir cantidades de un
infinitivo abreviado. Se conserva la primera variante del motor salvo preferencia
explícita de Gaffiot alineada inequívocamente con la identidad y las formas reales.

La nueva pasada procesa las 6.177 excepciones previas sin límite de tanda. Admite
la conversión de formas ya existentes sin corroboración externa completa cuando
la auditoría anterior no había detectado conflicto ni restricción y el control
actual confirma la identidad. Las formas heredadas del modelo quedan identificadas
como tales. No se proclaman supinos documentados, no se fabrican nuevos temas ni
se convierte una forma ausente del motor en un guion. Las formas incompletas,
los modelos especiales, las restricciones y las identidades ambiguas conservan
el formato anterior y quedan en una cola separada. Los registros de conversión
no se mezclan con los certificados ni se invocan todavía desde los editores.

El workflow independiente necesita únicamente el motor y Gaffiot fijados; reutiliza
el censo de excepciones de los contrastes externos anteriores sin repetir la
descarga ni la auditoría de las otras cuatro fuentes. Produce un registro de
conversión, el censo restante y estadísticas PAU, sin definiciones ni textos PAU.
La integración y publicación se decidirán después de validar los resultados.

## Resultado comprobado

La [ejecución 48102372033](https://github.com/ArchaiosMagister/ThesaurusScriptorumLatinorum/actions/runs/48102372033) terminó con éxito: 2.522 conversiones nuevas, 2.447 con alguna forma heredada del modelo y 75 con partes explícitas. Se respetó la preferencia explícita de Gaffiot en un caso. Total utilizable con el nuevo formato: 6.018/9.673; los 3.496 certificados anteriores no cambian. Quedan 3.655 excepciones, con 1.530 sin supino disponible en el motor y 919 con identidad o cabecera Gaffiot no resuelta. En PAU, 7.038/7.382 lecturas léxicas únicas potencialmente verbales son formateables, de las que 7.030 conservan la certificación previa. No equivale a certificar lecturas contextuales. El registro completo reproducible está en el [artefacto 16187680659](https://github.com/ArchaiosMagister/ThesaurusScriptorumLatinorum/actions/runs/48102372033/artifacts/16187680659) (retención de siete días); los resultados agregados quedan versionados en format-only-summary.json. No se ha modificado la webapp de producción.
