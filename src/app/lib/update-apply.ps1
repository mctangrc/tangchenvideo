param(
  [Parameter(Mandatory=$true)][string]$TargetDir,
  [Parameter(Mandatory=$true)][string]$Package,
  [Parameter(Mandatory=$true)][string]$Mode,
  [Parameter(Mandatory=$true)][int]$WaitPid,
  [string]$Shell = 'browser',
  [int]$WrapperPid = 0,
  [int]$BrowserPid = 0,
  [string]$LogFile = '',
  [string]$ExpectVersion = ''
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

function Get-ProcPath {
  param($Process)
  try { return [string]$Process.MainModule.FileName } catch {}
  try {
    $w = Get-WmiObject Win32_Process -Filter ("ProcessId=" + $Process.Id) -ErrorAction Stop
    if ($w) { return [string]$w.ExecutablePath }
  } catch {}
  return ''
}

# 旧进程退出后，再按安装目录清理残留的 VideoHub.exe / node.exe，
# 防止它们仍占用文件导致覆盖失败。
function Stop-Leftovers {
  param([string]$Dir)
  try { $norm = [System.IO.Path]::GetFullPath($Dir).TrimEnd('\').ToLower() } catch { return }
  if (-not $norm) { return }
  $prefix = $norm + '\'
  for ($attempt = 0; $attempt -lt 3; $attempt++) {
    $killed = $false
    foreach ($name in @('VideoHub', 'node')) {
      $procs = @()
      try { $procs = @(Get-Process -Name $name -ErrorAction SilentlyContinue) } catch {}
      foreach ($p in $procs) {
        $path = Get-ProcPath $p
        if (-not $path) { continue }
        $lp = ''
        try { $lp = [System.IO.Path]::GetFullPath($path).ToLower() } catch { continue }
        if ($lp.StartsWith($prefix)) {
          Write-Log ("stopping leftover process " + $name + " pid=" + $p.Id + " path=" + $path)
          try { Stop-Process -Id $p.Id -Force -ErrorAction Stop; $killed = $true } catch {}
        }
      }
    }
    if (-not $killed) { return }
    Start-Sleep -Milliseconds 700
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

function Test-UpdateFiles {
  param([string]$Dir)
  $exe = Join-Path $Dir 'VideoHub.exe'
  $server = Join-Path $Dir 'app\server.js'
  $node = Join-Path $Dir 'node\node.exe'
  if (-not (Test-Path -LiteralPath $exe)) { throw 'VideoHub.exe missing after update' }
  if (-not (Test-Path -LiteralPath $server)) { throw 'app\server.js missing after update' }
  if (-not (Test-Path -LiteralPath $node)) { throw 'node\node.exe missing after update' }
  if ($ExpectVersion) {
    try {
      $text = [System.IO.File]::ReadAllText($server)
      if ($text -notmatch ("const VERSION = '" + [regex]::Escape($ExpectVersion) + "'")) {
        throw ("version check failed, expected " + $ExpectVersion)
      }
      Write-Log ("version check ok: " + $ExpectVersion)
    } catch {
      if ($_.Exception.Message -like 'version check failed*') { throw }
      Write-Log ("version check skipped: " + $_.Exception.Message)
    }
  }
}

function Copy-AppFiles {
  param([string]$From, [string]$To)
  $last = ''
  for ($attempt = 1; $attempt -le 4; $attempt++) {
    try {
      Copy-Item -Path (Join-Path $From '*') -Destination $To -Recurse -Force -ErrorAction Stop
      return
    } catch {
      $last = $_.Exception.Message
      Write-Log ("copy attempt " + $attempt + " failed: " + $last)
      Start-Sleep -Milliseconds (500 * $attempt)
    }
  }
  throw ("copy failed: " + $last)
}

$extractRoot = ''
try {
  Write-Log ("update start: target=" + $TargetDir + " mode=" + $Mode + " shell=" + $Shell + " expect=" + $ExpectVersion)
  Wait-Exit -ProcessId $WaitPid -TimeoutMs 12000 -KillOnTimeout $true
  Write-Log 'server stopped'
  if ($Shell -eq 'webview') {
    Wait-Exit -ProcessId $WrapperPid -TimeoutMs 12000 -KillOnTimeout $true
    Write-Log 'window closed'
  } else {
    Wait-Exit -ProcessId $BrowserPid -TimeoutMs 5000 -KillOnTimeout $true
    Write-Log 'browser closed'
  }
  Stop-Leftovers $TargetDir
  Start-Sleep -Milliseconds 500

  if (-not (Test-Path -LiteralPath $TargetDir)) { throw 'target folder missing' }
  if (-not (Test-Path -LiteralPath $Package)) { throw 'update package missing' }
  $newDir = $TargetDir

  if ($Mode -eq 'setup') {
    Write-Log 'running installer silently'
    $installerArgs = @('/S', ('/D=' + $TargetDir))
    $p = Start-Process -FilePath $Package -ArgumentList $installerArgs -PassThru
    $exited = $p.WaitForExit(300000)
    if (-not $exited) {
      try { $p.Kill() } catch {}
      throw 'installer timed out'
    }
    $code = $p.ExitCode
    Write-Log ("installer exit code " + $code)
    if ($code -ne 0) { throw ("installer failed with code " + $code) }
    # 安装器使用 /D=$TargetDir 安装，直接校验该目录，避免读到其它安装位置的注册表值。
    $newDir = $TargetDir
    Start-Sleep -Milliseconds 1200
    Stop-Leftovers $newDir
    $already = @(Get-Process -Name VideoHub -ErrorAction SilentlyContinue)
    if ($already.Count -gt 0) {
      Write-Log 'installer started the new version'
      Write-Log 'update done'
      exit 0
    }
  } else {
    $extractRoot = Join-Path $env:TEMP ('VideoHubUpdate-' + [Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $extractRoot -Force | Out-Null
    Expand-Zip -ZipFile $Package -DestDir $extractRoot
    $src = Join-Path $extractRoot 'VideoHub'
    if (-not (Test-Path -LiteralPath (Join-Path $src 'app\server.js'))) {
      # 兼容根目录直接放 app / node 的旧压缩包布局
      if (Test-Path -LiteralPath (Join-Path $extractRoot 'app\server.js')) { $src = $extractRoot }
      else { throw 'package layout is not valid' }
    }
    if (-not (Test-Path -LiteralPath (Join-Path $src 'node\node.exe'))) { throw 'package layout is not valid' }
    Write-Log 'copying new files'
    Copy-AppFiles -From $src -To $TargetDir
    Write-Log 'copy complete'
    try { Remove-Item -LiteralPath $extractRoot -Recurse -Force -ErrorAction SilentlyContinue } catch {}
    $extractRoot = ''
  }

  Test-UpdateFiles -Dir $newDir
  $newExe = Join-Path $newDir 'VideoHub.exe'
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
