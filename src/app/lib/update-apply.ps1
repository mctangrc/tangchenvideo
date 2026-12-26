param(
  [Parameter(Mandatory=$true)][string]$TargetDir,
  [Parameter(Mandatory=$true)][string]$Package,
  [Parameter(Mandatory=$true)][string]$Mode,
  [Parameter(Mandatory=$true)][int]$WaitPid,
  [string]$Shell = 'browser',
  [int]$WrapperPid = 0,
  [int]$BrowserPid = 0,
  [string]$LogFile = ''
)

$ErrorActionPreference = 'Stop'

function Write-Log {
  param([string]$Message)
  $line = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss') + ' ' + $Message
  if ($LogFile) {
    try { Add-Content -Path $LogFile -Value $line -Encoding UTF8 -ErrorAction SilentlyContinue } catch {}
  }
}

function Test-Alive {
  param([int]$ProcessId)
  if ($ProcessId -le 0) { return $false }
  try { $null = Get-Process -Id $ProcessId -ErrorAction Stop; return $true } catch { return $false }
}

function Wait-Exit {
  param([int]$ProcessId, [int]$TimeoutMs, [bool]$KillOnTimeout)
  if ($ProcessId -le 0) { return }
  $deadline = (Get-Date).AddMilliseconds($TimeoutMs)
  while ((Get-Date) -lt $deadline) {
    if (-not (Test-Alive $ProcessId)) { return }
    Start-Sleep -Milliseconds 200
  }
  if ($KillOnTimeout -and (Test-Alive $ProcessId)) {
    Write-Log ("killing process " + $ProcessId)
    try { Stop-Process -Id $ProcessId -Force -ErrorAction Stop } catch {
      Write-Log ("kill failed: " + $_.Exception.Message)
    }
    Start-Sleep -Milliseconds 400
  }
}

function Expand-Zip {
  param([string]$ZipFile, [string]$DestDir)
  Write-Log ("extracting " + $ZipFile)
  $expand = Get-Command Expand-Archive -ErrorAction SilentlyContinue
  if ($expand) {
    Expand-Archive -LiteralPath $ZipFile -DestinationPath $DestDir -Force -ErrorAction Stop
    return
  }
  $useNet = $false
  try {
    Add-Type -AssemblyName System.IO.Compression.FileSystem -ErrorAction Stop
    [System.IO.Compression.ZipFile]::ExtractToDirectory($ZipFile, $DestDir)
    $useNet = $true
  } catch {
    Write-Log ("ZipFile extract unavailable: " + $_.Exception.Message)
  }
  if ($useNet) { return }
  try {
    foreach ($old in (Get-ChildItem -LiteralPath $DestDir -Force -ErrorAction Stop)) {
      Remove-Item -LiteralPath $old.FullName -Recurse -Force -ErrorAction SilentlyContinue
    }
  } catch {}
  $shell = New-Object -ComObject Shell.Application
  $nsZip = $shell.NameSpace($ZipFile)
  $nsDest = $shell.NameSpace($DestDir)
  if (-not $nsZip -or -not $nsDest) { throw 'cannot open zip file' }
  $expected = @{}
  Add-ZipEntries -Folder $nsZip -Prefix '' -Map $expected
  if ($expected.Count -lt 1) { throw 'zip file has no entries' }
  $nsDest.CopyHere($nsZip.Items(), 0x14)
  $deadline = (Get-Date).AddMinutes(5)
  while ((Get-Date) -lt $deadline) {
    $all = $true
    foreach ($rel in $expected.Keys) {
      $full = [System.IO.Path]::Combine($DestDir, $rel)
      if (-not (Test-Path -LiteralPath $full)) { $all = $false; break }
      try {
        $item = Get-Item -LiteralPath $full -ErrorAction Stop
        if ($item.PSIsContainer -or $item.Length -ne $expected[$rel]) { $all = $false; break }
      } catch { $all = $false; break }
    }
    if ($all) { Start-Sleep -Milliseconds 1200; return }
    Start-Sleep -Milliseconds 500
  }
  throw 'zip extraction did not finish'
}

function Add-ZipEntries {
  param($Folder, [string]$Prefix, [hashtable]$Map)
  foreach ($item in $Folder.Items()) {
    if ($item.IsFolder) {
      $sub = $Folder.ParseName($item.Name)
      if ($sub) {
        Add-ZipEntries -Folder $sub -Prefix ($Prefix + $item.Name + '\') -Map $Map
      }
    } else {
      $Map[$Prefix + $item.Name] = [long]$item.Size
    }
  }
}

function Get-InstallDir {
  param([string]$Fallback)
  $keys = @(
    'HKCU:\Software\VideoHub',
    'HKCU:\Software\WOW6432Node\VideoHub',
    'HKCU:\Software\VideoHub-Win7',
    'HKCU:\Software\WOW6432Node\VideoHub-Win7'
  )
  foreach ($k in $keys) {
    try {
      $v = (Get-ItemProperty -Path $k -Name InstallDir -ErrorAction Stop).InstallDir
      if ($v -and (Test-Path -LiteralPath (Join-Path $v 'VideoHub.exe'))) { return $v }
    } catch {}
  }
  return $Fallback
}

function Show-Fail {
  param([string]$Message)
  Write-Log ("FAILED: " + $Message)
  try {
    Add-Type -AssemblyName System.Windows.Forms -ErrorAction SilentlyContinue
    [System.Windows.Forms.MessageBox]::Show($Message, 'VideoHub Update', 'OK', 'Error') | Out-Null
  } catch {}
}

function Start-OldApp {
  param([string]$Dir)
  $exe = Join-Path $Dir 'VideoHub.exe'
  if (Test-Path -LiteralPath $exe) {
    try {
      Start-Process -FilePath $exe -WorkingDirectory $Dir
      Write-Log ("started old version " + $exe)
    } catch {
      Write-Log ("failed to start old version: " + $_.Exception.Message)
    }
  }
}

$extractRoot = ''
try {
  Write-Log ("update start: target=" + $TargetDir + " mode=" + $Mode + " shell=" + $Shell)
  Wait-Exit -ProcessId $WaitPid -TimeoutMs 20000 -KillOnTimeout $true
  Write-Log 'server stopped'
  if ($Shell -eq 'webview') {
    Wait-Exit -ProcessId $WrapperPid -TimeoutMs 20000 -KillOnTimeout $true
    Write-Log 'window closed'
  } else {
    Wait-Exit -ProcessId $BrowserPid -TimeoutMs 5000 -KillOnTimeout $true
    Write-Log 'browser closed'
  }
  Start-Sleep -Milliseconds 600

  if (-not (Test-Path -LiteralPath $TargetDir)) { throw 'target folder missing' }
  if (-not (Test-Path -LiteralPath $Package)) { throw 'update package missing' }
  $newDir = $TargetDir

  if ($Mode -eq 'setup') {
    Write-Log 'running installer silently'
    $p = Start-Process -FilePath $Package -ArgumentList '/S' -PassThru
    $exited = $p.WaitForExit(300000)
    if (-not $exited) {
      try { $p.Kill() } catch {}
      throw 'installer timed out'
    }
    $code = $p.ExitCode
    Write-Log ("installer exit code " + $code)
    if ($code -ne 0) { throw ("installer failed with code " + $code) }
    $newDir = Get-InstallDir $TargetDir
    Start-Sleep -Milliseconds 1500
    $already = Get-Process -Name VideoHub -ErrorAction SilentlyContinue
    if ($already) {
      Write-Log 'installer started the new version'
      Write-Log 'update done'
      exit 0
    }
  } else {
    $extractRoot = Join-Path $env:TEMP ('VideoHubUpdate-' + [Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $extractRoot -Force | Out-Null
    Expand-Zip -ZipFile $Package -DestDir $extractRoot
    $src = Join-Path $extractRoot 'VideoHub'
    if (-not (Test-Path -LiteralPath (Join-Path $src 'app\server.js'))) { throw 'package layout is not valid' }
    if (-not (Test-Path -LiteralPath (Join-Path $src 'node\node.exe'))) { throw 'package layout is not valid' }
    Write-Log 'copying new files'
    Copy-Item -Path (Join-Path $src '*') -Destination $TargetDir -Recurse -Force -ErrorAction Stop
    Write-Log 'copy complete'
    try { Remove-Item -LiteralPath $extractRoot -Recurse -Force -ErrorAction SilentlyContinue } catch {}
    $extractRoot = ''
  }

  $newExe = Join-Path $newDir 'VideoHub.exe'
  if (-not (Test-Path -LiteralPath $newExe)) { throw 'VideoHub.exe missing after update' }
  Write-Log ("starting new version " + $newExe)
  Start-Process -FilePath $newExe -WorkingDirectory $newDir
  Write-Log 'update done'
  exit 0
} catch {
  $msg = $_.Exception.Message
  Show-Fail ("Update failed: " + $msg + "`nPlease download the latest version from GitHub Releases. The old version will be started.")
  if ($extractRoot) {
    try { Remove-Item -LiteralPath $extractRoot -Recurse -Force -ErrorAction SilentlyContinue } catch {}
  }
  Start-OldApp $TargetDir
  exit 1
}
