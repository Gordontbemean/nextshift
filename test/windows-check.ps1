# Installs, checks and uninstalls nextshift in a made-up user folder, in both languages. Your own files are not touched.
# Windows PowerShell:  powershell -ExecutionPolicy Bypass -File test\windows-check.ps1
# PowerShell 7:        pwsh -File test\windows-check.ps1
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot
$place = Join-Path ([IO.Path]::GetTempPath()) ('nextshift-check-' + [Guid]::NewGuid().ToString('N'))
$user = Join-Path $place "it's a & demo"
$names = 'USERPROFILE', 'HOME', 'CODEX_HOME', 'CLAUDE_CONFIG_DIR', 'NEXTSHIFT_LANGUAGE'
$old = @{}
foreach ($name in $names) { $old[$name] = [Environment]::GetEnvironmentVariable($name) }
try {
  foreach ($name in $names) { [Environment]::SetEnvironmentVariable($name, $null) }
  $env:USERPROFILE = $user
  $env:HOME = $user
  foreach ($folder in "$user\.codex", "$user\.claude\projects\p", "$place\zip\nextshift") { New-Item -ItemType Directory $folder | Out-Null }
  if ((node -p 'os.homedir()') -ne $user) { throw 'the made-up user folder is not in use, so nothing was done' }
  Set-Content "$user\.codex\AGENTS.md" 'my own rules'
  Set-Content "$user\.claude\projects\p\a.jsonl" '{}'
  $before = (Get-FileHash "$user\.codex\AGENTS.md").Hash
  foreach ($part in 'bin', 'src', 'skill', 'package.json', 'LICENSE') { Copy-Item "$repo\$part" "$place\zip\nextshift" -Recurse }
  Compress-Archive "$place\zip\nextshift" "$place\n.zip"
  foreach ($language in 'en', 'zh') {
    $env:NEXTSHIFT_LANGUAGE = $language
    & "$repo\install.ps1" -Zip "$place\n.zip"
    $app = "$user\.nextshift\app\bin\nextshift.js"
    node $app doctor
    if ($LASTEXITCODE) { throw 'doctor' }
    $settings = Get-Content "$user\.nextshift\config.json" -Raw -ErrorAction SilentlyContinue
    if (($settings -match '"zh"') -ne ($language -eq 'zh')) { throw 'the language is wrong' }
    node $app uninstall
    if ($LASTEXITCODE) { throw 'uninstall' }
    if (Test-Path "$user\.nextshift") { throw 'something is left' }
    if ((Get-FileHash "$user\.codex\AGENTS.md").Hash -ne $before) { throw 'AGENTS.md is not as before' }
  }
  Write-Host "ALL PASSED in PowerShell $($PSVersionTable.PSVersion)"
} finally {
  foreach ($name in $names) { [Environment]::SetEnvironmentVariable($name, $old[$name]) }
  Remove-Item -LiteralPath $place -Recurse -Force -ErrorAction SilentlyContinue
}
