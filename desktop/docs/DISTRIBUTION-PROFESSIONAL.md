# Distribucion Profesional de SynBio Studio

## Objetivo

Esta configuracion deja preparada la app para distribucion profesional en Windows (principal) y Linux.

## Windows

- Formato principal: Electron `win-unpacked` empaquetado con Inno Setup 6.
- Instalador final: `release/inno/SynBio-Studio-<version>-Windows-x64-Setup.exe`.
- Portable final en un solo ejecutable: `release/SynBio-Studio-<version>-Windows-x64-Portable.exe`.
- Portable ZIP opcional: `release/portable/SynBio-Studio-<version>-Windows-x64-Portable.zip`.
- Incluye acceso directo de menu Inicio, acceso directo opcional en escritorio, desinstalador y asociaciones `.bio` / `.bioscript`.
- El EXE portable incluye runtime Electron, `resources/app.asar`, `resources/lsp/synbio-lsp.exe`, binarios nativos de `node-pty`, paneles, motores y dependencias.
- En modo portable, la app guarda datos, caches, sesiones y logs bajo `Data/` junto al ejecutable portable cuando Electron Builder expone `PORTABLE_EXECUTABLE_DIR` o cuando existe `portable.flag` junto al ejecutable.
- Firma de codigo: preparada por variables de entorno para certificado EV o OV.
- Riesgo real sin firma: Windows Defender y SmartScreen pueden marcar la app como no confiable o potencialmente maliciosa.

Variables soportadas:

- WINDOWS_CERT_FILE
- WINDOWS_CERT_PASSWORD
- WIN_CSC_LINK
- WIN_CSC_SUBJECT_NAME
- CSC_LINK
- CSC_KEY_PASSWORD
- CSC_NAME

## Linux

- Formatos activos: AppImage + DEB + Snap.
- Flatpak: se genera el manifest base con npm run release:manifest:flatpak.

## Comandos

- npm run assets:win
- npm run build:lsp
- npm run build:win:unpacked
- npm run build:inno
- npm run build:portable
- npm run build:portable:exe
- npm run build:portable:zip
- npm run dist:win:inno
- npm run dist:win:portable
- npm run dist:win:portable:zip
- npm run dist:win:all
- npm run build:linux
- npm run build:snap
- npm run release:manifest:flatpak

`npm run build:portable` genera el EXE portable autocontenido. `npm run build:win` ejecuta el pipeline profesional completo de Windows: notas de version, icono, servidor LSP Rust, paquete Electron unpacked, instalador Inno Setup y EXE portable autocontenido.

Si Inno Setup no esta en PATH, define `INNO_SETUP_ISCC` con la ruta completa a `ISCC.exe`.

## Flatpak

El manifest base queda en release/flatpak/io.synbiostudio.app.yml.

Despues de generar el binario Linux unpacked, se puede completar el pipeline con flatpak-builder en CI o en una maquina Linux.

## Publicacion automatica

- GitHub Releases: soportado por electron-builder.
- S3: soportado por electron-builder.

## Nota importante

La configuracion esta preparada, pero la firma y la notarizacion no pueden completarse sin los certificados y credenciales reales del proyecto.