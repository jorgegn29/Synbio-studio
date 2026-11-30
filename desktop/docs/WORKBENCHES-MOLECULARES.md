# Guía de los workbenches moleculares

SynBio Studio reúne análisis estructural, diseño de secuencias y comparación de constructos en tres espacios conectados. Abre la aplicación con `cd synbio-studio` y `npm start` y selecciona el icono correspondiente en la barra de actividad.

## Fold Studio Core

Importa una estructura PDB o ENT, o carga el ejemplo 1BRS incluido. Explora cadenas y residuos, visualiza contactos entre átomos Cα dentro de una cadena y entre cadenas, mide distancias y exporta datos CSV. El botón de diseño envía la estructura a Protein Design Studio. Una variante también puede enviarse a Fold para solicitar una predicción y compararla con la plantilla; la predicción depende del servicio ESMFold disponible.

## Protein Design Studio

Carga un PDB, usa la estructura abierta en Fold o abre el ejemplo 1BRS. Selecciona una cadena, fija residuos individuales o rangos y ejecuta ProteinMPNN para generar entre 1 y 32 candidatos con temperatura y semilla configurables. También puedes crear mutaciones manuales, importar FASTA, comparar secuencias, visualizar cambios en la estructura y exportar resultados o guardar un proyecto `.synprotein.json`.

ProteinMPNN se ejecuta localmente mediante Python con PyTorch y NumPy. La aplicación incluye el código y los pesos del modelo, pero cada equipo necesita un entorno Python compatible. La disponibilidad de GPU depende de PyTorch y CUDA. Las secuencias propuestas son predicciones computacionales y requieren validación experimental.

Para empezar, abre Protein Design Studio, pulsa **Ejemplo 1BRS** y después **Generar con ProteinMPNN** cuando el entorno esté disponible.

## Construct Forensics

Compara hasta ocho referencias con 24 muestras de ADN en una matriz local. Admite secuencias de 80 a 50.000 bases, FASTA, GenBank, texto de ADN y llamadas de bases de archivos Sanger AB1. Marca las muestras parciales y asigna el diseño esperado. Las referencias de texto y FASTA se consideran circulares por defecto y pueden cambiarse a lineales.

El motor reconoce coincidencias exactas de secuencias circulares aunque cambie el origen o se presente el complemento inverso. Localiza diferencias pequeñas y señala bloques candidatos a inversión, duplicación o cambio de orden. El mapa relaciona bloques y coordenadas originales; las anotaciones GenBank compatibles muestran regiones afectadas. La vista Huella del lote agrupa variantes pequeñas compartidas entre muestras asignadas a la misma referencia.

El botón **Investigar lote de ejemplo** ejecuta un caso sintético identificado como demostración. Se puede guardar el expediente `.synforensics.json`, exportar matriz y hallazgos CSV y generar un informe JSON con huellas SHA-256.

El análisis se basa en las secuencias aportadas. Las regiones repetitivas, ambiguas o con anclajes insuficientes pueden quedar sin resolver; las variantes estructurales se presentan como candidatas. Una coincidencia de secuencia no confirma por sí sola la identidad física, la función biológica ni la calidad de las lecturas originales.
