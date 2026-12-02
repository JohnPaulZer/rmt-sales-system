#ifndef StageDir
  #error StageDir is required
#endif
#ifndef OutputDir
  #error OutputDir is required
#endif
[Setup]
AppId={{BA5C3877-E9C2-41FC-97C1-46D872D0D61D}
AppName=Ricky's Meat Shop
AppVersion={#AppVersion}
AppPublisher=Ricky's Meat Shop
DefaultDirName={localappdata}\Programs\RickysMeatShop
DefaultGroupName=Ricky's Meat Shop
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
DisableProgramGroupPage=yes
OutputDir={#OutputDir}
OutputBaseFilename=RickysMeatShop-Setup-{#AppVersion}-x64
SetupIconFile={#StageDir}\assets\icon.ico
UninstallDisplayIcon={app}\assets\icon.ico
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
CloseApplications=no
RestartApplications=no

[Files]
Source: "{#StageDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; Flags: checkedonce

[Icons]
Name: "{userdesktop}\Ricky's Meat Shop"; Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""{app}\desktop\start.ps1"""; WorkingDir: "{app}"; IconFilename: "{app}\assets\icon.ico"; Tasks: desktopicon
Name: "{group}\Ricky's Meat Shop"; Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""{app}\desktop\start.ps1"""; IconFilename: "{app}\assets\icon.ico"
Name: "{group}\Stop Ricky's Meat Shop"; Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""{app}\desktop\stop.ps1"""; IconFilename: "{app}\assets\icon.ico"
Name: "{group}\User guide"; Filename: "{app}\README-DESKTOP-OFFLINE.md"
Name: "{group}\Shop data folder"; Filename: "{localappdata}\RickysMeatShop\data"

[Run]
Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""{app}\desktop\start.ps1"""; Description: "Open Ricky's Meat Shop"; Flags: nowait postinstall skipifsilent

[Code]
function IsShopStopped(): Boolean;
var ResultCode: Integer; Script: String;
begin
  Result := True;
  Script := ExpandConstant('{app}\desktop\stop.ps1');
  if FileExists(Script) then
    Result := Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'),
      '-NoProfile -ExecutionPolicy Bypass -File "' + Script + '" -CheckOnly', '', SW_HIDE, ewWaitUntilTerminated, ResultCode) and (ResultCode = 0);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  Result := '';
  if not IsShopStopped() then Result := 'Log out, close the sales tabs, then use Start menu > Ricky''s Meat Shop > Stop Ricky''s Meat Shop. Click Next to retry.';
end;

function InitializeUninstall(): Boolean;
begin
  Result := IsShopStopped();
  if not Result then MsgBox('Log out and use Stop Ricky''s Meat Shop from the Start menu before uninstalling. Your saved shop data will be kept.', mbInformation, MB_OK);
end;
