[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$repo = Split-Path -Parent $PSScriptRoot
$name = 'english-mathbook-' + [DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss') + '-' + [Guid]::NewGuid().ToString('N').Substring(0, 8)
$output = Join-Path $repo '.local/releases'
$bundle = Join-Path $output $name

Push-Location $repo
try {
    $npm = if ($IsWindows) { 'npm.cmd' } else { 'npm' }
    & $npm --prefix src/client ci
    & $npm --prefix src/client run build
    $project = 'src/server/ILW.Api/ILW.Api.csproj'
    dotnet restore $project --locked-mode
    dotnet publish $project -c Release --no-restore --no-self-contained -p:UseAppHost=false -p:AspNetCoreHostingModel=InProcess -o (Join-Path $bundle 'app')
    if (!(Test-Path (Join-Path $bundle 'app/wwwroot/index.html')) -or
        !(Test-Path (Join-Path $bundle 'app/web.config')) -or
        !(Test-Path (Join-Path $bundle 'app/lesson-content/lesson-001/v1/manifest.json'))) {
        throw 'The published frontend or sample PDF package is missing.'
    }
    Copy-Item (Join-Path $PSScriptRoot 'english.mathbook.vn/*') $bundle
    $archive = Join-Path $output ($name + '-iis.zip')
    Compress-Archive -Path (Join-Path $bundle '*') -DestinationPath $archive
    Write-Output "Bundle: $archive"
}
finally {
    Pop-Location
}
