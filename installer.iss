; Builds QuickCaptions-Setup.exe with Inno Setup: ISCC /DVersion=3.0.0 installer.iss
#ifndef Version
  #define Version "0.0.0"
#endif
#define Support "{commonappdata}\Blackmagic Design\DaVinci Resolve\Support"
#define Plugins Support + "\Workflow Integration Plugins"

[Setup]
; Never change AppId: it is how a newer version finds and updates an older one.
AppId={{7ABA0C0C-8DD6-41A8-A0C8-852E6EFBC37A}
AppName=QuickCaptions
AppVersion={#Version}
AppPublisher=aerocreative
AppPublisherURL=https://github.com/aerocreative/DavinciQuickCaptions
DefaultDirName={#Plugins}\com.aerocreative.quickcaptions
DisableDirPage=yes
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir=dist
OutputBaseFilename=QuickCaptions-Setup
WizardStyle=modern

[InstallDelete]
; Files from an older version that this one no longer has.
Type: files; Name: "{#Plugins}\QuickCaptions.lua"
Type: files; Name: "{app}\*.js"
Type: files; Name: "{app}\*.lua"

[Files]
Source: "plugin\*"; DestDir: "{app}"; Flags: ignoreversion
; The fonts the Snap Captions templates use. Other programs may use them too, so uninstalling leaves them.
Source: "fonts\Bangers-Regular.ttf"; DestDir: "{autofonts}"; FontInstall: "Bangers"; Flags: onlyifdoesntexist uninsneveruninstall
Source: "fonts\Hind-Bold.ttf"; DestDir: "{autofonts}"; FontInstall: "Hind Bold"; Flags: onlyifdoesntexist uninsneveruninstall
Source: "fonts\Montserrat-SemiBold.ttf"; DestDir: "{autofonts}"; FontInstall: "Montserrat SemiBold"; Flags: onlyifdoesntexist uninsneveruninstall
Source: "fonts\Montserrat-Bold.ttf"; DestDir: "{autofonts}"; FontInstall: "Montserrat Bold"; Flags: onlyifdoesntexist uninsneveruninstall
Source: "fonts\Roboto-Regular.ttf"; DestDir: "{autofonts}"; FontInstall: "Roboto"; Flags: onlyifdoesntexist uninsneveruninstall

[UninstallDelete]
; The window's browser cache. Looks and presets are in Resolve's own folder and stay there.
Type: filesandordirs; Name: "{userappdata}\quickcaptions"

[Messages]
FinishedLabel=QuickCaptions is installed.%n%nRestart DaVinci Resolve. You'll find it under Workspace > Workflow Integrations.

[Code]
function InitializeSetup: Boolean;
begin
  Result := DirExists(ExpandConstant('{#Support}'));
  if not Result then
    SuppressibleMsgBox('This PC doesn''t seem to have DaVinci Resolve. Install DaVinci Resolve Studio, open it once, then run this installer again.', mbError, MB_OK, IDOK);
end;
