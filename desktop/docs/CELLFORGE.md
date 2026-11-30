# CellForge: del diseño molecular al modelo celular

CellForge es un workbench de balance de flujos, capacidad enzimática y comparación de escenarios. Se abre desde el icono **CellForge** de la barra de actividades. Funciona localmente en Electron y en la vista de navegador; sus cálculos no necesitan un servicio remoto.

## Recorrido de trabajo

La entrada principal es ahora **Continuum · espacio de posibilidades**, un explorador espacial enlazado con los cálculos. Las otras cinco áreas siguen disponibles.

1. En **Sistema y recursos**, carga el modelo core de *E. coli*, una red ilustrativa o un modelo JSON compatible. Elige una reacción objetivo.
2. Declara el presupuesto proteico, la reserva del circuito y la demanda adicional de ATP. En los modelos con enzimas, modifica actividades relativas o asigna un catalizador a una reacción con masa, abundancia, kcat y fuente.
3. Ejecuta. El motor resuelve los balances y comprueba residuos y restricciones. Un sistema incompatible se presenta como tal y conserva sus entradas en el registro.
4. En **Escenarios**, guarda hasta seis conjuntos completos de entradas, modifica recursos, límites o genes y calcula la comparación. Cada escenario tiene su propio modelo, observaciones y proteínas.
5. En **Mapa funcional**, selecciona una reacción para recorrer sustratos, productos, genes, catalizador, ruta y recursos. Consulta los flujos y los rangos alternativos.
6. En **Datos y validación**, incorpora mediciones con unidades y roles explícitos. Revisa residuos y, cuando procede, ajusta un factor global de capacidad.
7. Conserva el expediente en **Registro de ejecuciones**, expórtalo, envía los flujos calculados a Results o registra la ejecución en Mapa Vivo.

## Continuum: red 3D y exploración de datos 4D

**Red viva 3D** representa metabolitos, reacciones y catalizadores mediante un grafo espacial interactivo. Se puede orbitar con el ratón, acercar con la rueda, seleccionar nodos, aislar sus conexiones y abrir su ficha funcional. Los trazadores siguen el signo y la intensidad normalizada de los flujos calculados. Sin solución activa no hay actividad simulada inventada. Los colores permiten consultar flujo, cambios frente a una ejecución compatible y uso del catalizador. La reducción de actividad del inspector modifica el parámetro y vuelve a ejecutar el solver.

**Paisaje de posibilidades** calcula una malla de escenarios. Dos parámetros definen las coordenadas del plano y el valor del objetivo define la altura. Un tercer parámetro selecciona la capa: son cortes navegables de un conjunto de datos de cuatro dimensiones. El deslizador **Recorrer cuarta dimensión** y la reproducción automática recorren estas capas. El inspector y la red se actualizan con la solución exacta de la muestra seleccionada.

La configuración inicial usa 8 × 8 muestras y cuatro capas: **256 problemas estacionarios resueltos de forma independiente**. Se admiten de 3 a 12 muestras por eje desde la API del motor, de 6 a 12 desde la interfaz, y de dos a seis capas: hasta **864 estados**. Para modelos con menos dimensiones disponibles se puede calcular una sola capa con dos ejes distintos. Los parámetros incluyen actividad de un catalizador, pool proteico, demanda ATP y capacidad directa o inversa de una reacción.

En *E. coli core*, las dimensiones iniciales son capacidad de entrada de glucosa, demanda ATP adicional y capacidad de entrada de oxígeno. La ejecución con los parámetros iniciales del explorador produce 197 muestras factibles y 59 incompatibles de 256; cambiar límites, datos o restricciones puede cambiar esos recuentos. Los puntos incompatibles se muestran como tales. Un error numérico se conserva como error, sin convertirlo en una predicción de viabilidad.

Explorar una muestra no modifica el modelo activo. **Adoptar muestra y ejecutar análisis completo** incorpora sus parámetros y ejecuta nuevamente los análisis de CellForge. El paisaje se utiliza solo con el mismo modelo, mediciones y restricciones que lo originaron, salvo los parámetros barridos explícitamente. Cambiar otros genes, datos o capacidades requiere recalcularlo. La comparación de flujo comunica su ejecución de referencia; sin referencia compatible o sin solución factible no se inventan deltas.

Se puede guardar una **captura PNG**, exportar el **expediente JSON del paisaje** con entradas, soluciones, vista y coordenadas del grafo, o registrar el conjunto completo en Mapa Vivo. Los paisajes se conservan durante la sesión; tras recargar la aplicación se recalculan. Las capturas no sustituyen al expediente numérico.

El término 4D describe la navegación por datos con cuatro coordenadas, no una cuarta dimensión física ni tiempo celular. La envolvente y las posiciones son un diseño conceptual reproducible basado en la topología, no anatomía o coordenadas moleculares medidas. La superficie entre puntos es una ayuda visual; solo las muestras discretas tienen una solución verificada. Los trazadores no representan difusión ni transporte de moléculas individuales.

El visor usa Three.js/WebGL y reutiliza su contexto gráfico. Libera geometrías, eventos, observadores y animaciones al cambiar de vista. Al cerrar CellForge libera también el renderer. Si WebGL no está disponible, conserva la navegación espacial mediante proyección en canvas. Una pérdida de contexto durante la sesión activa automáticamente ese modo compatible.

### Navegador de decisiones

La columna lateral separa **Inspector / Exploración / Decisiones**. La última área añade análisis derivados de la malla resuelta:

- **Umbral del objetivo:** cuenta muestras óptimas que cumplen un mínimo en la unidad del objetivo. Se aplica una tolerancia numérica relativa de 10⁻⁸; no es una banda de incertidumbre experimental.
- **Transiciones entre vecinos:** distingue cruces del umbral, fronteras entre muestras factibles e incompatibles y regiones con errores o soluciones ilimitadas. Un error numérico no se convierte en una predicción de inviabilidad.
- **Margen discreto:** número de pasos de malla hasta la muestra excluida más cercana. Si no hay muestras excluidas se informa como no determinado. No certifica robustez fuera de las muestras.
- **Frente de Pareto:** maximiza el objetivo y respeta las preferencias min/max/ignorar declaradas para cada parámetro. No suma recursos con unidades diferentes ni presupone qué parámetro conviene reducir.
- **Comparación A/B:** permite fijar dos muestras de la misma exploración, consultar sus cambios de flujo, detectar inversiones de sentido y ver el contraste en la red 3D. Sin dos soluciones óptimas no se producen deltas numéricos. Los flujos comparados son soluciones óptimas concretas y pueden no ser únicos.
- **Ruta entre A y B:** conecta vecinos que cumplan el umbral, incluyendo cambios de capa. Se puede minimizar el número de pasos o penalizar los saltos del objetivo. La reproducción recorre muestras ya calculadas; no crea estados interpolados. Una desconexión describe la malla, no una imposibilidad biológica.

El paisaje resalta transiciones, muestras de Pareto, anclas A/B y el itinerario elegido. **Exportar decisión y entradas** genera un expediente JSON con el umbral, preferencias, comparación, ruta y entradas para repetir la exploración. También puede registrarse en Mapa Vivo.

**Importar exploración** acepta los expedientes de paisaje y decisión de CellForge (hasta 24 MB). Valida modelo, configuración, datos y ejes antes de cambiar el caso activo. Descarta los resultados numéricos del archivo y recalcula la malla. Un archivo inválido conserva el estado anterior. Al reabrir una decisión se reconstruyen sus entradas de exploración; los anclajes y criterios de la decisión pueden revisarse de nuevo sobre el cálculo actualizado.

## Modelos incluidos y alcance

- **E. coli core:** modelo distribuido con COBRApy, 95 reacciones y 72 metabolitos. Se conserva el archivo JSON de referencia en `src/data/cellforge/ecoli-core.json`. El objetivo de biomasa de referencia es aproximadamente **0,87392150697 h⁻¹**. Se incluye como modelo metabólico reducido; no trae parámetros enzimáticos inventados.
- **Bacteria y cell-free ilustrativos:** redes de diez reacciones con ATP/ADP, NADPH/NADP, precursor, producto y tres catalizadores efectivos. Sus parámetros son ejemplos declarados. En cell-free, gDW es una normalización equivalente del ejemplo, no una masa seca celular medida.
- **Importación:** JSON COBRA con IDs, estequiometría, límites finitos y reglas GPR. Hasta **220 reacciones, 250 metabolitos y 100 enzimas**. Se usa un único objetivo seleccionado, no una combinación ponderada de múltiples objetivos. No se importa SBML directamente.

El límite corresponde al solver denso local y a los análisis repetidos de esta entrega. Modelos genómicos mayores necesitan un backend disperso especializado y validación adicional. No se anuncian como ejecutables sin ese backend.

## Formulación científica

El problema base maximiza el flujo objetivo sujeto a:

```text
S · v = 0
lower ≤ v ≤ upper
```

Las reacciones reversibles se desdoblan en variables no negativas. La capacidad de un catalizador se comparte entre sus reacciones:

```text
sum((v_forward + v_reverse) / (3600 · kcat)) ≤ abundance · activity
sum(allocated_enzyme · molecular_weight) + circuit_protein_cost ≤ protein_pool
```

`activity` incluye la actividad relativa y el factor global de capacidad. El uso efectivo y la masa se ajustan a ese factor. Las unidades son kcat en s⁻¹, abundancia en mmol/gDW, masa en kDa y pool en g/gDW. Las reacciones de biomasa pueden declarar h⁻¹ mediante `reactionUnits`; no admiten un kcat molecular directo.

Se admite **un catalizador efectivo por reacción**. Las reglas GPR evalúan `and`, `or` y paréntesis para comprobar complejos y alternativas ante genes inactivos. La asignación cuantitativa entre isoenzimas o subunidades requiere parametrización equivalente explícita; no se infiere de la regla textual.

La demanda ATP aumenta el mínimo de una reacción de mantenimiento declarada. El pool solo restringe las reacciones con parámetros enzimáticos. La estructura o una secuencia diseñada no determinan automáticamente kcat, abundancia, demanda ATP o eficacia funcional.

## Análisis ejecutados

- Solución óptima y comprobación numérica del balance y de las restricciones.
- Sensibilidad ante actividad −20 % para hasta veinte catalizadores.
- Frontera de reserva proteica en seis puntos.
- Veinticuatro realizaciones de actividades independientes uniformes, con semilla reproducible. Se informa la factibilidad y los percentiles 10–90; no son intervalos de confianza experimental.
- FVA en hasta diez reacciones, conservando un objetivo prácticamente óptimo. Permite detectar soluciones alternativas; no es un análisis exhaustivo ni elimina ciclos termodinámicamente inviables.

El motor no impone termodinámica, regulación completa, cinética temporal ni todas las restricciones de una célula. Sus resultados son consecuencias del modelo y sus supuestos. Sin datos enzimáticos ejecuta FBA y comunica su cobertura.

## Datos experimentales

CSV con cabecera:

```csv
kind,id,value,sd,role,unit,source
flux,REACTION_ID,1.2,0.1,validation,mmol/gDW/h,Referencia de la medición
enzyme,ENZYME_ID,0.0001,0,constraint,mmol/gDW,Referencia de proteómica
```

Sustituye los IDs por los del modelo. Se admiten de 1 a 300 observaciones y una observación por tipo/ID. La fuente es obligatoria en el CSV. El importador comprueba IDs, números, unidades y roles antes de incorporar las filas.

- `constraint`: un flujo queda restringido a valor ± 2 sd, intersectado con los límites del escenario. Una abundancia sustituye el valor declarado del catalizador; su sd no se utiliza para crear una distribución.
- `calibration`: flujos utilizados para seleccionar un factor global de capacidad.
- `validation`: flujos reservados, utilizados solo después de resolver.

El ajuste necesita dos flujos de calibración y uno reservado. Compara ocho factores y selecciona por RMSE de calibración; informa separadamente del RMSE reservado. No identifica kcat individuales ni demuestra identificabilidad. Los datos se retiran al cargar otro modelo.

## Conexiones con la plataforma

- **Fold Studio:** incorpora la secuencia modelada y su masa calculada. Se puede volver a abrir una proteína adjunta en Fold; esa predicción puede utilizar los proveedores configurados en Fold.
- **Protein Design Studio:** obtiene el candidato seleccionado, su secuencia y origen. La masa puede vincularse a un catalizador ya declarado; actividad y abundancia siguen siendo parámetros independientes.
- **Circuito activo:** conserva nombre, organismo, número de partes y huella del código. Sus costes cuantitativos necesitan una declaración independiente.
- **Simulación:** adjunta sus parámetros al expediente de CellForge y recibe la referencia de una ejecución metabólica, con valor, unidad y huella. No convierte automáticamente flujos estacionarios en concentraciones temporales.
- **Results:** recibe CSV de flujos con origen `calculated`. Sus mediciones pueden volver a CellForge cuando cumplen el esquema de observaciones. Los CSV calculados no se aceptan como mediciones experimentales de contraste.
- **Mapa Vivo:** recibe una copia de entradas y resultados, identificada con origen **CellForge**, y permanece pendiente de revisión.

## Ejecución, persistencia y reproducibilidad

`cellforge-core.js` separa normalización, reglas GPR, solver simplex de dos fases, restricciones enzimáticas y análisis. `cellforge-worker.js` realiza los cálculos fuera del hilo de la interfaz. La cancelación termina el worker y no crea una ejecución parcial.

Cada ejecución guarda versión del motor, modelo, restricciones, datos, vínculos, semilla, resultados y huella de las entradas. Se conservan hasta doce registros y seis escenarios. La huella detecta cambios y no constituye una firma criptográfica.

El proyecto se guarda en el almacenamiento local y se puede exportar a JSON. Si no hay espacio, la interfaz avisa. Al restaurar o importar, los registros conservan sus entradas para recalcular; sus resultados importados no se adoptan como evidencia numérica nueva. Los cambios de parámetros invalidan la salida activa sin alterar las ejecuciones anteriores.

## Verificación y referencias

```text
npm run test:cellforge
npm run test:cellforge:electron
npm run test:cellforge:continuum
npm run test:cellforge:decisions
```

Las pruebas cubren el óptimo publicado del modelo core, fases del solver, unidades, límites, GPR, abundancia, pool compartido, incertidumbre reproducible, FVA y separación entre calibración y validación. La prueba Electron usa un perfil aislado y comprueba workers, cancelación, escenarios, importación de datos, navegación, conectores y persistencia. Sus resultados y capturas se guardan en `tmp/`.

La formulación de restricciones enzimáticas se inspira en enfoques como [GECKO](https://sysbiochalmers.github.io/GECKO/). CellForge utiliza su propio motor local; no ejecuta GECKO ni reproduce toda su funcionalidad. El modelo core procede de los [datos distribuidos con COBRApy](https://github.com/opencobra/cobrapy/tree/main/src/cobra/data). La interpretación de rangos alternativos sigue el enfoque de [flux variability analysis](https://opencobra.github.io/cobratoolbox/stable/tutorials/analysis/FVA/tutorial_FVA.html).
