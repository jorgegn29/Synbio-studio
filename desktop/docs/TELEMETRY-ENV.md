# Telemetria remota

SynBio Studio puede cargar estas dos variables desde el entorno del sistema o desde un archivo `.env` / `.env.local`.

## Variables soportadas

`SENTRY_DSN`
DSN de Sentry para crash reporting remoto.

`SYNBIO_ANALYTICS_ENDPOINT`
Endpoint HTTPS que recibira los eventos de analitica de uso enviados por la app.

## Dónde colocar el archivo

Desarrollo:
- `synbio-studio/.env.local`
- `synbio-studio/.env`

Build empaquetada:
- `.env.local` junto al ejecutable
- `.env` junto al ejecutable

Tambien se puede forzar una ruta concreta con:

`SYNBIO_ENV_FILE=C:\ruta\telemetry.env`

## Ejemplo

```env
SENTRY_DSN=https://xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx@o000000.ingest.sentry.io/0000000
SYNBIO_ANALYTICS_ENDPOINT=https://telemetry.synbiostudio.io/v1/events
```

## Comportamiento

- Si una variable ya existe en el entorno del sistema, no se sobrescribe desde `.env`.
- Si faltan ambas variables, la telemetria remota no envia nada fuera de la maquina.
- El panel de configuracion sigue mostrando el estado local y el resumen de uso.