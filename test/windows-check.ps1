# Installs, checks and uninstalls nextshift in a made-up user folder, in both languages. Your own files are not touched.
# Windows PowerShell:  powershell -ExecutionPolicy Bypass -File test\windows-check.ps1
# PowerShell 7:        pwsh -File test\windows-check.ps1
$ErrorActionPreference = 'Stop'
$repo = Split-Path -LiteralPath $PSScriptRoot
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
  Set-Content -LiteralPath "$user\.codex\AGENTS.md" -Value 'my own rules'
  Set-Content -LiteralPath "$user\.claude\projects\p\a.jsonl" -Value '{}'
  $before = (Get-FileHash -LiteralPath "$user\.codex\AGENTS.md").Hash
  $version = (Get-Content -LiteralPath "$repo\package.json" -Raw | ConvertFrom-Json).version
  $app = "$user\.nextshift\app\bin\nextshift.js"
  foreach ($part in 'bin', 'src', 'skill', 'package.json', 'LICENSE') { Copy-Item -LiteralPath "$repo\$part" -Destination "$place\zip\nextshift" -Recurse }
  Compress-Archive -LiteralPath "$place\zip\nextshift" -DestinationPath "$place\n.zip"
  foreach ($language in 'en', 'zh') {
    $env:NEXTSHIFT_LANGUAGE = $language
    & "$repo\install.ps1" -Zip "$place\n.zip"
    if ($LASTEXITCODE) { throw 'install' }
    if ($env:NEXTSHIFT_LANGUAGE) { throw 'language still set' }
    & "$repo\install.ps1" -Zip "$place\n.zip"
    if ($LASTEXITCODE) { throw 'upgrade without a language' }
    if ((node $app --version) -ne $version) { throw 'the archive installed an unexpected version' }
    & "$repo\install.ps1"
    if ($LASTEXITCODE -or (node $app --version) -ne $version) { throw 'local install did not use the source version' }
    if ((Get-FileHash -LiteralPath $app).Hash -ne (Get-FileHash -LiteralPath "$repo\bin\nextshift.js").Hash) { throw 'local entry point mismatch' }
    node $app doctor
    if ($LASTEXITCODE) { throw 'doctor' }
    $settings = Get-Content -LiteralPath "$user\.nextshift\config.json" -Raw -ErrorAction SilentlyContinue
    if (($settings -match '"zh"') -ne ($language -eq 'zh')) { throw 'upgrade changed the language' }
    node $app uninstall
    if ($LASTEXITCODE) { throw 'uninstall' }
    if (Test-Path -LiteralPath "$user\.nextshift") { throw 'something is left' }
    if ((Get-FileHash -LiteralPath "$user\.codex\AGENTS.md").Hash -ne $before) { throw 'AGENTS.md is not as before' }
  }
  Write-Host "ALL PASSED in PowerShell $($PSVersionTable.PSVersion)"
} finally {
  foreach ($name in $names) { [Environment]::SetEnvironmentVariable($name, $old[$name]) }
  Remove-Item -LiteralPath $place -Recurse -Force -ErrorAction SilentlyContinue
}
