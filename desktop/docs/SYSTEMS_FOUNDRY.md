# Systems Foundry · Ingeniería de sistemas ejecutables

Systems Foundry es una pestaña independiente que compila programas científicos declarativos, ejecuta sus dependencias en Web Workers locales y conserva artefactos, eventos y checkpoints. En la versión 1.1 sus áreas son **Control**, **Programa**, **Ejecución**, **Depuración** y **Alternativas**.

## Control 1.1: prueba exigente de ingeniería

La vista inicial ahora es un laboratorio de ejecución. **Cargar Reactor · 104 nodos** prepara veinte escenarios que comparten un modelo metabólico, un modelo cinético y una secuencia con su cálculo de propiedades. Cada escenario aporta cinco componentes propios: capacidad, demanda ATP, FBA, transformación explícita y respuesta temporal. Hay **104 nodos, cuatro niveles y cuarenta requisitos**. El número de nodos no se obtiene añadiendo constantes vacías: veinte solvers FBA alimentan veinte cálculos cinéticos a través de una relación declarada.

La relación ilustrativa es `amplitud = 0.4 × flujo + 0.1`, con sus unidades y justificación registradas en cada transformación. Permite probar una dependencia real entre cálculos; **no representa una calibración biológica validada**. Los requisitos de los escenarios no se fuerzan a pasar: algunos escenarios incumplen los umbrales. Un ensayo de recuperación puede superar sus comprobaciones de software y reproducir exactamente esos mismos incumplimientos científicos.

### Benchmark incremental con tres ejecuciones

**Medir frío / caché / cambio** ejecuta el programa actual tres veces en workers:

| Pasada sobre Reactor | Cálculos nuevos | Artefactos de caché |
|---|---:|---:|
| Fría | 104 | 0 |
| Reutilizada | 0 | 104 |
| Cambio selectivo de una capacidad, +5 % | 4 | 100 |

El cierre afectado es capacidad → FBA → transformación → respuesta. Las otras diecinueve rutas y las fuentes compartidas permanecen reutilizables. El benchmark comprueba además la igualdad exacta de artefactos entre la pasada fría y la reutilizada. **Abrir cambio incremental** recupera las entradas y resultados de la tercera pasada.

Una medición Electron de esta entrega registró **356 ms, 113 ms y 217 ms**, respectivamente. Son tiempos locales de pared; incluyen hashing, serialización, comunicación, planificación e intervención de la interfaz. No son tiempos de CPU, una garantía de rendimiento ni una medición de aceleración distribuida. Los informes JSON conservan los tiempos de cada ejecución concreta.

### Historial por eventos y ruta crítica

El selector de ejecución permite abrir registros del programa actual. El control de eventos reconstruye el estado del grafo desde el inicio, pasando por programación, comienzo, intento, caché, fusión, fallo inyectado, reintento, terminación y bloqueo. El tejido y el inspector muestran únicamente artefactos que ya habían sido publicados en el evento seleccionado; la cabecera sigue resumiendo la ejecución completa.

La línea temporal representa intervalos medidos en **carriles lógicos del planificador**. Estos no equivalen a núcleos físicos ni identificadores de procesos. El perfil calcula la ruta de dependencias de mayor suma de duraciones de tareas y la destaca. Las duraciones incluyen esperas del worker y reintentos; esta ruta ponderada no prueba qué limitación física domina el equipo. Las tareas de caché o fusionadas no se contabilizan como cálculos independientes en los intervalos.

El mapa de consecuencias representa pares de flujo FBA y pico cinético unidos por las dependencias explícitas del programa. No se superponen modelos con unidades de flujo diferentes. Los puntos no aparecen antes de que sus dos resultados estén disponibles en el historial seleccionado.

### Inyección de fallos y recuperación verificable

El ensayo de resiliencia ejecuta dos referencias con **cachés frías independientes**: una sin fallos y otra con 1–3 fallos sintéticos antes del cálculo del nodo elegido. La política admite 0–2 reintentos. El objetivo de fallo evita caché y fusión, incluso si un artefacto coincide, para que la inyección no pueda quedar silenciosamente omitida.

- Un fallo en `s01_fba` con un reintento produce un evento de fallo, un reintento y posteriormente artefactos idénticos a la referencia.
- Si se agota la política, fallan el nodo objetivo y sus dependencias quedan bloqueadas; las ramas independientes siguen ejecutándose.
- Fallar `cell` sin reintentos afecta a 61 nodos: falla la fuente y se bloquean sesenta descendientes. Terminan los 43 nodos ajenos a ese cierre de dependencias.
- Cancelar conserva un informe parcial con formato y versión; nunca se publica como recuperación verificada.

La comparación exige igualdad de todos los artefactos, no solamente del número de tareas. Los informes exportan ambas ejecuciones, eventos, política y diferencias. **La inyección es sintética y anterior al cálculo**: no mata un proceso del sistema operativo ni prueba recuperación ante averías de hardware, red o clúster.

### Correcciones de integridad y ejecución

La versión 1.1 corrige la propagación de resultados no disponibles: una transformación afín no convierte `null` en cero ni aplica su intercepto para inventar una capacidad. El estado no disponible se propaga a la respuesta cinética y a sus requisitos. Se incorporó una prueba con FBA inviable que atraviesa toda la cadena.

También incorpora **single-flight por contenido**: si varias tareas concurrentes solicitan el mismo cálculo, se ejecuta una sola vez y las otras reciben copias independientes del artefacto. El contador `coalesced` distingue esa fusión de una lectura de caché y de un cálculo nuevo. La versión de motor cambia, invalidando los checkpoints numéricos de la versión anterior.

La interfaz mantiene el estado ocupado hasta terminar el guardado final, evitando mostrar un veredicto de una ejecución anterior mientras se publica el nuevo informe. Al restaurar un programa, el objetivo de fallo se valida contra sus nodos actuales.

### Comprobaciones de la ampliación

Se añadieron trece pruebas de ingeniería: dependencias científicas, propagación de valores no disponibles, fusión concurrente, reintentos, alcance de un fallo compartido, inyección con caché caliente, políticas inválidas, impacto incremental, ocultación de artefactos futuros, ruta crítica, benchmark y cancelación. La suite general registra **246 pruebas aprobadas, cero fallos y una integración externa omitida**. La prueba Electron de ingeniería añade diecinueve comprobaciones y verifica dos exportaciones JSON, además de la suite anterior de veintinueve comprobaciones de interfaz.

```powershell
npm run test:systems-foundry
npm run test:systems-foundry:electron
npm run test:systems-foundry:engineering
```

## Recorrido reproducible

1. Abre Systems Foundry desde el icono de arquitectura de la barra izquierda.
2. En **Programa**, selecciona **Ejemplo completo** y **Compilar**. El ejemplo tiene nueve nodos: secuencia, propiedades de secuencia, modelo metabólico ilustrativo, capacidad, ATP, FBA, modelo cinético, amplitud y dinámica de expresión.
3. Pulsa **Ejecutar**. El solver FBA de CellForge calcula aproximadamente **1,8 mmol/gDW/h** de flujo objetivo. El integrador RK4 de Simulación calcula un pico de expresión de aproximadamente **322,793 nM**. Ambos superan los umbrales ilustrativos, 1,5 y 100 respectivamente. La secuencia aporta longitud y masa; no se utiliza para inventar actividad enzimática.
4. Ejecuta otra vez: se reutilizan los nueve artefactos. Selecciona `capacity` en el grafo, cambia su valor a `0.5` y aplica. La siguiente ejecución calcula dos nodos y reutiliza siete; el flujo pasa a aproximadamente **0,9**, incumpliendo el requisito.
5. En **Ejecución**, revisa la comparación con la ejecución anterior, los contratos y la telemetría medida. En **Depuración**, inspecciona entradas, salidas, parámetros, claves de contenido y secuencia de eventos; bifurca desde una ejecución anterior para recuperar sus entradas.
6. Recupera el ejemplo y pulsa **Explorar**. La malla combina cinco capacidades y tres amplitudes: **15 muestras**, **9 aceptadas**, **6 incumplimientos**, sin errores de ejecución en el ejemplo. El motor busca un contraejemplo y revierte parámetros individuales a sus valores base mientras se conserve algún incumplimiento. En este ejemplo la amplitud vuelve a 1 y permanece una capacidad insuficiente.
7. Pulsa **Reproducir contraejemplo** o **Adoptar y comprobar** en una muestra. Se recupera el programa de aquella búsqueda y se ejecutan de nuevo sus contratos. La búsqueda original conserva su snapshot y se marca como histórica si las entradas han cambiado.

Los tiempos y el número de tareas concurrentes dependen del equipo. Los valores anteriores son resultados del modelo ilustrativo, no mediciones celulares.

## Programa e IR

El formato de entrada es JSON, `format: "systems-foundry"`, `version: 1`, con `name`, `nodes`, `requirements` y opcionalmente `search.axes`. No admite código JavaScript arbitrario. Los identificadores de nodo empiezan por una letra y contienen letras, números, `_` o `-`, hasta 64 caracteres.

Una entrada referencia un puerto como `{ "node": "capacity", "port": "value" }`. El compilador construye una representación intermedia con tipos de salida, dependencias, aristas salientes, orden topológico y niveles de ejecución. Detecta IDs duplicados, dependencias y puertos ausentes, entradas desconocidas, ciclos, parámetros inválidos y requisitos incompatibles. Los errores impiden arrancar.

| Operación | Entradas | Salidas / cálculo |
|---|---|---|
| `scalar` | `params.value`, `kind`, `unit` | Cantidad numérica explícita |
| `sequence` | Secuencia estándar y procedencia | Artefacto de secuencia, hasta 20.000 aa |
| `protein-properties` | `sequence` | Longitud y masa molecular aproximada: suma de aminoácidos menos agua de los enlaces peptídicos |
| `circuit` | Código BioScript como snapshot | Contexto de procedencia; no compila BioScript a tasas |
| `metabolic-model` | Modelo, configuración y observaciones CellForge | Modelo normalizado y validado |
| `fba` | Modelo; capacidad, coste proteico, ATP y contexto opcionales | Objetivo, pool, estado y solución de flujos usando `CellForgeCore.solve` |
| `kinetic-model` | Parámetros y configuración de Simulación | Modelo temporal validado |
| `kinetic` | Modelo; amplitud y contexto opcionales | Trayectoria de 241 puntos, pico, valor final y AUC con `SimulationStudioCore.trajectory` y `metrics` |
| `transform` | Cantidad; unidades y magnitudes de entrada/salida, pendiente, intercepto, justificación | Conversión afín declarada, marcada como hipótesis |

Una cantidad lleva **tipo, significado y unidad**. `confidence [score]`, `factor [1]`, `flux [mmol/gDW/h]` y `concentration [nM]` son contratos distintos. Se exige coincidencia exacta, sin conversión implícita. Incluso dos cantidades adimensionales con significados distintos se rechazan. Una transformación explícita documenta una hipótesis; no la valida científicamente.

Cada requisito tiene `id`, `node`, `port`, `unit` y uno o ambos límites `min`/`max`. Los requisitos numéricos usan una tolerancia absoluta de comparación de 1e-9. Un modelo FBA inviable conserva su estado y produce un valor objetivo nulo: su requisito queda `unavailable`, nunca se convierte en un cero válido. Un error de software y un requisito incumplido se registran por separado.

## Planificador y caché incremental

El planificador despacha tareas cuyos padres ya terminaron, hasta una concurrencia configurable de **1 a 4**. Los cálculos se realizan en un pool de Web Workers reutilizados durante la operación. Los fallos bloquean sus descendientes; las ramas independientes pueden terminar. Cada tarea tiene un límite de 30 segundos. Cancelar termina los workers activos y conserva los artefactos ya completados.

La clave de caché usa **SHA-256 sobre una serialización canónica** de la versión del motor/adaptadores, operación, parámetros y valores completos de entrada. El orden de las claves de un objeto no altera el hash. Cambiar una entrada invalida sus consumidores; las ramas con entradas iguales pueden reutilizarse. Cambiar solo un requisito permite volver a evaluar el contrato sin repetir los cálculos.

La caché LRU tiene un presupuesto configurable de 4 a 64 MiB. El planificador limita también la suma de bytes serializados de entrada de tareas en vuelo y el tamaño de cada salida. **Ese presupuesto no representa un límite de toda la RAM del navegador**: el solver, las copias estructuradas, el historial y la interfaz tienen memoria adicional. La telemetría informa del pico de tareas despachadas y bytes de payload, no del uso total de CPU o memoria física.

IndexedDB conserva el borrador, hasta seis ejecuciones, la última búsqueda y hasta unos 2 MB de artefactos de caché. Cada artefacto persistido lleva un checksum asociado al motor y su clave. Restaurar comprueba su integridad antes de reutilizarlo; no constituye autenticación frente a una persona que manipule el almacenamiento local. Tras una interrupción se recuperan las entradas y los artefactos válidos; las tareas incompletas se recalculan. El checkpoint se guarda con debounce y al terminar: un cierre abrupto puede perder los últimos cálculos no guardados.

## Depuración y comparación

Cada ejecución conserva un snapshot completo del programa, su hash, fecha, versión del motor, artefactos por nodo, estados/duraciones de tareas y eventos con secuencia monotónica. El inspector de depuración resuelve cada referencia hasta el artefacto usado. Bifurcar recupera las entradas originales y permite editar otra rama; no altera los resultados históricos.

La comparación con la ejecución anterior muestra nodos añadidos, eliminados o modificados y diferencias de salidas numéricas. Solo resta cantidades finitas con tipo, significado y unidad coincidentes. Las salidas ausentes o incompatibles se identifican y no reciben una diferencia inventada. Estas comparaciones describen cálculos bajo supuestos, no causalidad experimental.

## Exploración y reducción de contraejemplos

`search.axes` admite de uno a tres nodos escalares distintos, con 1–16 valores por eje y un producto máximo de **256 configuraciones**. La búsqueda enumera la malla, ejecuta cada programa y evalúa sus requisitos. Reutiliza la caché entre muestras y distingue aceptación, incumplimiento y fallo de ejecución.

El primer incumplimiento se reduce mediante reversión de parámetros individuales al valor base. Se repite hasta que ninguna reversión individual conserve algún incumplimiento. El resultado es **1-mínimo respecto a esa operación de reversión**; no es un mínimo global, una demostración formal ni una garantía de mantener el mismo requisito fallido durante toda la reducción. Las ejecuciones extra de reducción se contabilizan aparte. Cancelar una búsqueda conserva las muestras terminadas, pero no publica un contraejemplo como reducido y completo.

No se interpolan garantías entre puntos. No se explora automáticamente todo el dominio continuo. La elección de variables y umbrales corresponde al problema científico; el ejemplo no pretende optimizar un organismo real.

## Conexiones con SynBio Studio

- **CellForge:** copia el modelo, configuración y observaciones actuales. Sincroniza los escalares que sustituyen capacidad, ATP o coste. Al cambiar el modelo, restablece los requisitos de su objetivo a ≥0 en la unidad nueva y avisa de que debes establecer el umbral adecuado.
- **Simulación:** copia los parámetros temporales y su configuración, manteniendo independiente la amplitud declarada.
- **Fold Studio / Protein Design:** copia la secuencia seleccionada y su procedencia para calcular propiedades. No ejecuta un predictor ni ProteinMPNN al importar, y no deriva kcat ni abundancia de una estructura.
- **BioScript:** adjunta el código activo como contexto a los cálculos. No asigna automáticamente costes celulares al circuito.
- **Results:** envía un CSV de métricas y contratos marcado `origin: calculated`.
- **Mapa Vivo:** registra el expediente de ejecución con sus entradas, hash, resultados y eventos.

La exportación incluye programas, expedientes y búsquedas. Al importar un expediente solo se recupera su programa validado: **los resultados y la caché del archivo nunca se incorporan como cálculos fiables**. Los archivos inválidos dejan intacto el programa actual.

## Alcance y validación

Esta versión es un motor local: hasta 120 nodos, 40 requisitos y 8 MB de programa; las restricciones de tamaño del solver de CellForge siguen aplicándose. No incluye un clúster, colas remotas, autenticación de servidores ni ejecución distribuida. La dinámica temporal usa la trayectoria determinista nominal; no ejecuta automáticamente el ensemble de incertidumbre de Simulación. La semilla y configuración se conservan como procedencia, sin atribuir aleatoriedad a un cálculo determinista.

Pruebas:

```powershell
npm run test:systems-foundry
npm run test:systems-foundry:electron
npm test
```

La prueba Electron comprueba workers reales, reutilización incremental, contratos, búsqueda, reproducción, Mapa Vivo, Results, snapshots de CellForge/Simulación, importación transaccional, exportaciones, restauración tras recargar, cancelación y navegación. Los informes y capturas se guardan en `tmp/systems-foundry-*`; cada ejecución usa un perfil de prueba aislado.

Verificación inicial de la versión 1.0: 26 pruebas de núcleo/runtime de Foundry; suite general con 233 pruebas aprobadas, cero fallos y una integración externa omitida; 29 comprobaciones de interfaz Foundry y 21 de interfaz CellForge aprobadas. Se descargaron tres JSON de exportación y se verificó la ausencia de errores de consola en la prueba Foundry. El límite de 120 nodos se ejercita en la prueba automatizada del planificador; no es un benchmark de clúster ni de cargas científicas genómicas.
