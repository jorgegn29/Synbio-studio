#define AppName "SynBio Studio"
#define AppPublisher "SynBio Studio"
#define AppExeName "SynBio Studio.exe"
#define AppWebsite "https://synbiostudio.io"

#ifndef AppVersion
#define AppVersion "1.0.0"
#endif

#ifndef AppVersionInfo
#define AppVersionInfo "1.0.0.0"
#endif

#ifndef SourceDir
#define SourceDir "..\release\win-unpacked"
#endif

#ifndef OutputDir
#define OutputDir "..\release\inno"
#endif

#ifndef IconFile
#define IconFile "..\build\icon.ico"
#endif

#ifndef LicenseFile
#define LicenseFile "..\..\LICENSE"
#endif

[Setup]
AppId={{93C5A05E-1C74-4C49-9230-69F981F6E1F5}
AppName={#AppName}
AppVersion={#AppVersion}
AppVerName={#AppName} {#AppVersion}
AppPublisher={#AppPublisher}
AppPublisherURL={#AppWebsite}
AppSupportURL={#AppWebsite}
AppUpdatesURL={#AppWebsite}
DefaultDirName={autopf}\SynBio Studio
DefaultGroupName=SynBio Studio
DisableProgramGroupPage=auto
OutputDir={#OutputDir}
OutputBaseFilename=SynBio-Studio-{#AppVersion}-Windows-x64-Setup
SetupIconFile={#IconFile}
UninstallDisplayIcon={app}\{#AppExeName}
UninstallDisplayName={#AppName}
LicenseFile={#LicenseFile}
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=admin
PrivilegesRequiredOverridesAllowed=dialog
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
ChangesAssociations=yes
CloseApplications=yes
RestartApplications=no
VersionInfoCompany={#AppPublisher}
VersionInfoDescription=Professional IDE for synthetic biology
VersionInfoProductName={#AppName}
VersionInfoProductVersion={#AppVersionInfo}
VersionInfoVersion={#AppVersionInfo}

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"
Name: "spanish"; MessagesFile: "Spanish.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\SynBio Studio"; Filename: "{app}\{#AppExeName}"; WorkingDir: "{app}"; IconFilename: "{app}\{#AppExeName}"; AppUserModelID: "io.synbiostudio.app"
Name: "{group}\Uninstall SynBio Studio"; Filename: "{uninstallexe}"
Name: "{autodesktop}\SynBio Studio"; Filename: "{app}\{#AppExeName}"; WorkingDir: "{app}"; IconFilename: "{app}\{#AppExeName}"; Tasks: desktopicon; AppUserModelID: "io.synbiostudio.app"

[Registry]
Root: HKA; Subkey: "Software\Classes\.bio"; ValueType: string; ValueName: ""; ValueData: "SynBioStudio.bio"; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.bioscript"; ValueType: string; ValueName: ""; ValueData: "SynBioStudio.bioscript"; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\SynBioStudio.bio"; ValueType: string; ValueName: ""; ValueData: "SynBio Studio Biological Design"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\SynBioStudio.bio\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: "{app}\{#AppExeName},0"
Root: HKA; Subkey: "Software\Classes\SynBioStudio.bio\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\{#AppExeName}"" ""%1"""
Root: HKA; Subkey: "Software\Classes\SynBioStudio.bioscript"; ValueType: string; ValueName: ""; ValueData: "SynBio Studio BioScript Program"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\SynBioStudio.bioscript\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: "{app}\{#AppExeName},0"
Root: HKA; Subkey: "Software\Classes\SynBioStudio.bioscript\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\{#AppExeName}"" ""%1"""

[Run]
Filename: "{app}\{#AppExeName}"; Description: "{cm:LaunchProgram,SynBio Studio}"; Flags: nowait postinstall skipifsilent