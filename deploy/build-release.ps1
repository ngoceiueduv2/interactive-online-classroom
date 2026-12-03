[CmdletBinding()]
param(
    [string] $SettingsPath
)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$repo = Split-Path -Parent $PSScriptRoot
$name = 'english-mathbook-' + [DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss') + '-' + [Guid]::NewGuid().ToString('N').Substring(0, 8)
$output = Join-Path $repo '.local/releases'
$bundle = Join-Path $output $name
$localSettings = Join-Path $repo '.local/english.mathbook.vn/settings.local.json'
if (!$SettingsPath -and (Test-Path -LiteralPath $localSettings -PathType Leaf)) {
    $SettingsPath = $localSettings
}
if ($SettingsPath) {
    $settings = Get-Content -LiteralPath $SettingsPath -Raw | ConvertFrom-Json -AsHashtable
    if (!$settings.ConnectionString -or $settings.ConnectionString.Contains('REPLACE_WITH_DATABASE_PASSWORD')) {
        throw 'Supply a MariaDB connection string in the local settings file.'
    }
    if ($settings.TurnUrl -and !$settings.TurnSharedSecret) { throw 'TURN requires a shared secret.' }
}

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
    $support = Join-Path $PSScriptRoot 'english.mathbook.vn'
    foreach ($file in 'Deploy-Iis.ps1', 'README.md', 'settings.example.json') {
        Copy-Item -LiteralPath (Join-Path $support $file) -Destination $bundle
    }
    if ($SettingsPath) {
        $settings | ConvertTo-Json -Depth 10 |
            Set-Content -LiteralPath (Join-Path $bundle 'settings.local.json') -Encoding utf8
        $productionFile = Join-Path $bundle 'app/appsettings.Production.json'
        $production = if (Test-Path -LiteralPath $productionFile -PathType Leaf) {
            Get-Content -LiteralPath $productionFile -Raw | ConvertFrom-Json -AsHashtable
        } else {
            @{}
        }
        if (!$production.ConnectionStrings) { $production.ConnectionStrings = @{} }
        $production.ConnectionStrings.LearningDb = $settings.ConnectionString
        $production | ConvertTo-Json -Depth 10 |
            Set-Content -LiteralPath $productionFile -Encoding utf8
    }
    $archive = Join-Path $output ($name + '-iis.zip')
    Compress-Archive -Path (Join-Path $bundle '*') -DestinationPath $archive
    Write-Output "Folder: $bundle"
    Write-Output "ZIP: $archive"
}
finally {
    Pop-Location
}
