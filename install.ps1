# Installs nextshift on Windows. Read it before you run it: it only checks Node.js, downloads the program from GitHub
# into a new temporary folder and runs its "install". With $env:NEXTSHIFT_LANGUAGE = 'zh' it installs the Chinese version.
# This file holds only plain letters, because Windows PowerShell can read others wrongly. The Chinese texts are written as codes.
param([string]$Zip = 'https://github.com/Gordontbemean/nextshift/archive/refs/tags/v0.1.1.zip')
& {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'
  $language = if ($env:NEXTSHIFT_LANGUAGE -ceq 'zh') { 'zh' } else { 'en' }
  Remove-Item Env:NEXTSHIFT_LANGUAGE -ErrorAction SilentlyContinue
  function Write-Text($en, $zh) { Write-Host $(if ($language -eq 'zh') { [regex]::Unescape($zh) } else { $en }) }
  $node = Get-Command node -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $node) {
    Write-Text 'nextshift needs Node.js 20 or newer, and it is not on this computer.' 'nextshift \u9700\u8981 Node.js 20 \u6216\u66f4\u65b0\u7684\u7248\u672c\uff0c\u8fd9\u53f0\u7535\u8111\u4e0a\u6ca1\u6709\u3002'
    Write-Text 'Install it from https://nodejs.org (or: winget install OpenJS.NodeJS.LTS), open a new window and run this line again.' '\u8bf7\u4ece https://nodejs.org \u5b89\u88c5\uff08\u6216\u8fd0\u884c winget install OpenJS.NodeJS.LTS\uff09\uff0c\u5f00\u4e00\u4e2a\u65b0\u7a97\u53e3\uff0c\u518d\u8fd0\u884c\u8fd9\u4e00\u884c\u3002'
    return
  }
  $version = (& $node.Source --version).TrimStart('v')
  if ([int]$version.Split('.')[0] -lt 20) {
    Write-Text "nextshift needs Node.js 20 or newer, this is $version. Get a newer one from https://nodejs.org" "nextshift \u9700\u8981 Node.js 20 \u6216\u66f4\u65b0\u7684\u7248\u672c\uff0c\u73b0\u5728\u662f $version\u3002\u8bf7\u4ece https://nodejs.org \u4e0b\u8f7d\u65b0\u7248\u3002"
    return
  }
  $place = Join-Path ([IO.Path]::GetTempPath()) ('nextshift-' + [Guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory $place | Out-Null
  try {
    $file = Join-Path $place 'nextshift.zip'
    if (Test-Path -LiteralPath $Zip) { Copy-Item -LiteralPath $Zip $file }
    else {
      [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
      try { Invoke-WebRequest -UseBasicParsing -Uri $Zip -OutFile $file } catch {
        Write-Text 'nextshift could not be downloaded. Nothing was changed. Check if you can open github.com and run this line again.' '\u4e0b\u8f7d\u5931\u8d25\uff0c\u6ca1\u6709\u6539\u52a8\u4efb\u4f55\u4e1c\u897f\u3002\u8bf7\u68c0\u67e5\u80fd\u4e0d\u80fd\u6253\u5f00 github.com\uff0c\u518d\u8fd0\u884c\u8fd9\u4e00\u884c\u3002'
        return
      }
    }
    Expand-Archive -LiteralPath $file -DestinationPath $place
    $app = Get-ChildItem -LiteralPath $place -Directory | Select-Object -First 1
    & $node.Source (Join-Path $app.FullName 'bin\nextshift.js') install --language $language
  } finally { Remove-Item -LiteralPath $place -Recurse -Force -ErrorAction SilentlyContinue }
}
