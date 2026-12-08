# Cierre integral de la auditoría verbal (rama de auditoría)

Se adopta un censo exhaustivo, no una exigencia de revisión humana de cada lema.
Los registros manuales y automáticos anteriores se preservan sin modificación.
Se reprocesan las 6.177 excepciones previas, incluidas las conversiones de la pasada
anterior, para detectar falsos perfectos automáticos de modelos no pertenecientes
a la primera conjugación (p. ej. influavi por influxi). Un tema explícito de
Collatinus puede reutilizarse; un tema heredado de la primera conjugación se
identifica como forma del motor y no como certificación externa. Gaffiot manda
cuando se puede expandir inequívocamente su forma, incluso si WORDS permite
recuperar la forma de cita que faltaba en el motor. PrinParLat se usa para
corroborar, nunca para redistribuir su inventario ni confundir un participio
neutro con un supino atestiguado. Un encabezado idéntico de dos acepciones
de Gaffiot puede compartir formato sin identificar sus sentidos.

Las cuatro disposiciones son certificado anterior, completo por conversión,
parcial y bloqueado. Cada identidad aparece exactamente una vez, con UID,
modelo, línea y procedencia por parte principal. El formato parcial de auditoría
omite las partes desconocidas; no las representa con una raya. Solo una ausencia
estructural o una indicación explícita de la fuente permite la raya. Las
discrepancias sin resolución y los casos especiales se mantienen separados; no
se declaran certificados. El registro no se utiliza todavía en producción y
no modifica el banco PAU, las copias ni el vocabulario guardado. La cobertura
PAU distingue las lecturas léxicas únicas, no certifica el contexto sintáctico.

El workflow verb-final.yml reproduce el censo con las fuentes fijadas y verifica
los casos límite antes de producir registro, estadísticas y excepciones.

## Resultado final comprobado

La [ejecución 48104384216](https://github.com/ArchaiosMagister/ThesaurusScriptorumLatinorum/actions/runs/48104384216) terminó correctamente y superó 41 pruebas. Se procesaron las 9.673 identidades sin excepción: 3.496 certificados anteriores, 3.452 completos por conversión, 2.385 parciales y 340 bloqueados. Los 6.948 completos cubren 7.223 de 7.382 lecturas léxicas únicas potencialmente verbales del PAU (97,85 %); quedan 114 lecturas parciales y 45 bloqueadas. Se corrigieron 20 partes principales mediante la concordancia explícita Gaffiot-WORDS y se documentaron 218 cuartas partes no consignadas en dos repertorios, sin tema contrario en los demás controles. Esta última marca expresa la convención lexicográfica de cita, no la inexistencia absoluta de una forma en todos los testimonios. Los 35 homógrafos de cita compartida conservan sus identificadores separados. Los casos con cabecera Gaffiot no resuelta que conservan las formas del motor no se certifican externamente. Las decisiones completas de conversión son una categoría distinta de los certificados; no deben equipararse.

El manifiesto y las nueve partes de disposicion-final/ conservan las 6.177 decisiones nuevas con procedencia por campo, UID, modelo, línea y prioridad PAU. El censo certificado anterior se conserva en sus cinco registros. El artefacto íntegro de ejecución se conserva temporalmente en [GitHub Actions](https://github.com/ArchaiosMagister/ThesaurusScriptorumLatinorum/actions/runs/48104384216/artifacts/16186717795). El formato parcial solo es una vista de auditoría, no una política de presentación en producción. La rama estable, los datos de usuario y el banco PAU permanecen intactos. Se ha cerrado el censo, no la certificación de todas las partes desconocidas.
