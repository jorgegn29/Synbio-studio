' ============================================================================
' SynBio Studio — lanzador silencioso (Windows)
' ============================================================================
' Arranca SynBio Studio SIN ventana de consola.
' Invoca electron.exe (subsistema GUI). No usa npm, npx, git ni cmd.exe.
' ============================================================================
Option Explicit

Dim fso, shell, scriptDir, appDir, electronExe, command, i, extra

Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
appDir = fso.GetParentFolderName(scriptDir)
electronExe = fso.BuildPath(appDir, "node_modules\electron\dist\electron.exe")

If Not fso.FileExists(electronExe) Then
    MsgBox "No se encontró Electron en:" & vbCrLf & vbCrLf & electronExe & vbCrLf & vbCrLf & _
           "Ejecuta 'npm install' dentro de la carpeta synbio-studio y vuelve a intentarlo.", _
           16, "SynBio Studio"
    WScript.Quit 1
End If

extra = ""
For i = 0 To WScript.Arguments.Count - 1
    extra = extra & " " & """" & WScript.Arguments(i) & """"
Next

shell.CurrentDirectory = appDir
command = """" & electronExe & """ """ & appDir & """" & extra

' 1 = ventana normal de la app. electron.exe es GUI: no crea consola.
' (0 ocultaría también la ventana de SynBio Studio.)
shell.Run command, 1, False
