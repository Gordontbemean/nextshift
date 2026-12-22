# Installs nextshift on Windows. Read it before you run it: it only checks Node.js, downloads the program from GitHub
# into a new temporary folder and runs its "install".
param([string]$Zip = 'https://github.com/Gordontbemean/nextshift/archive/refs/tags/v0.1.0.zip')
& {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'
  $node = Get-Command node -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $node) {
    Write-Host 'nextshift needs Node.js 20 or newer, and it is not on this computer.'
    Write-Host 'Install it from https://nodejs.org (or: winget install OpenJS.NodeJS.LTS), open a new window and run this line again.'
    return
  }
  $version = (& $node.Source --version).TrimStart('v')
  if ([int]$version.Split('.')[0] -lt 20) {
    Write-Host "nextshift needs Node.js 20 or newer, this is $version. Get a newer one from https://nodejs.org"
    return
  }
  $place = Join-Path ([IO.Path]::GetTempPath()) ('nextshift-' + [Guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory $place | Out-Null
  try {
    $file = Join-Path $place 'nextshift.zip'
    if (Test-Path -LiteralPath $Zip) { Copy-Item -LiteralPath $Zip $file }
    else {
      [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
      Invoke-WebRequest -UseBasicParsing -Uri $Zip -OutFile $file
    }
    Expand-Archive -LiteralPath $file -DestinationPath $place
    $app = Get-ChildItem -LiteralPath $place -Directory | Select-Object -First 1
    & $node.Source (Join-Path $app.FullName 'bin\nextshift.js') install
  } finally { Remove-Item -LiteralPath $place -Recurse -Force -ErrorAction SilentlyContinue }
}
