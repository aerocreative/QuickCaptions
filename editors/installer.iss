; Builds one editor's installer with Inno Setup: ISCC /DEditor=blender /DName=Blender /DVersion=1.0.0 editors\installer.iss
; It takes the app that editors\pack.js put in dist\app.
#define App "QuickCaptions for " + Name
; Never change these: they are how a newer version finds and updates an older one.
#if Editor == "blender"
  #define Id "42A23662-7C77-4873-951D-A3C7C42D7DC7"
#elif Editor == "premiere"
  #define Id "46CF47FE-72D9-4EC4-B1BD-38316769646C"
#elif Editor == "shotcut"
  #define Id "E5EE912C-F266-4066-B896-0670C662CEC0"
#else
  #error Pick blender, premiere or shotcut
#endif

[Setup]
AppId={{{#Id}}
AppName={#App}
AppVersion={#Version}
AppPublisher=aerocreative
AppPublisherURL=https://github.com/aerocreative/QuickCaptions
DefaultDirName={localappdata}\Programs\{#App}
DisableDirPage=yes
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
SourceDir=..
OutputDir=dist
OutputBaseFilename=QuickCaptions-{#Name}-Setup
UninstallDisplayIcon={app}\{#App}.exe
Compression=lzma2
SolidCompression=yes
WizardStyle=modern

[InstallDelete]
; Files from an older version that this one no longer has.
Type: filesandordirs; Name: "{app}\resources\app"

[Files]
Source: "dist\app\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs

[Icons]
Name: "{autoprograms}\{#App}"; Filename: "{app}\{#App}.exe"

[Run]
Filename: "{app}\{#App}.exe"; Description: "Open {#App}"; Flags: nowait postinstall skipifsilent
; After an update that the app started itself. Blender's add-on is still listening in the same folder.
Filename: "{app}\{#App}.exe"; Parameters: """--link={param:link}"""; Flags: nowait; Check: IsUpdate

[UninstallDelete]
; The window's browser cache. Looks and presets are in "QuickCaptions Looks" and stay there.
Type: filesandordirs; Name: "{userappdata}\{#App}"

[Code]
function IsUpdate: Boolean;
begin
  Result := ExpandConstant('{param:update|0}') = '1';
end;

// The app that started an update is still closing. Windows keeps its program locked until every part of it is gone.
function InitializeSetup: Boolean;
var
  Exe: String;
  Tries: Integer;
  Free: Boolean;
begin
  Result := True;
  Exe := ExpandConstant('{localappdata}\Programs\{#App}\{#App}.exe');
  Free := not IsUpdate or not FileExists(Exe);
  Tries := 0;
  while not Free and (Tries < 60) do
  begin
    try
      TFileStream.Create(Exe, fmOpenReadWrite or fmShareExclusive).Free;
      Free := True;
    except
      Sleep(250);
      Tries := Tries + 1;
    end;
  end;
end;
