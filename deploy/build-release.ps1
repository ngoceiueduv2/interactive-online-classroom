[CmdletBinding()]
param(
    [string] $SettingsPath,
    [switch] $IgnoreLocalSettings,
    [switch] $EnableStartupLog
)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$repo = Split-Path -Parent $PSScriptRoot
$name = 'english-mathbook-' + [DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss') + '-' + [Guid]::NewGuid().ToString('N').Substring(0, 8)
$output = Join-Path $repo '.local/releases'
$bundle = Join-Path $output $name
$site = Join-Path $bundle 'app'
$localSettings = Join-Path $repo '.local/english.mathbook.vn/settings.local.json'
if (!$SettingsPath -and !$IgnoreLocalSettings -and (Test-Path -LiteralPath $localSettings -PathType Leaf)) {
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
    dotnet publish $project -c Release --no-restore --no-self-contained -p:UseAppHost=false -p:AspNetCoreHostingModel=InProcess -o $site
    foreach ($file in 'ILW.Api.dll', 'web.config', 'wwwroot/index.html', 'lesson-content/lesson-001/v1/manifest.json') {
        if (!(Test-Path -LiteralPath (Join-Path $site $file) -PathType Leaf)) {
            throw "Missing published file: $file"
        }
    }
    if ($EnableStartupLog) {
        $webConfig = Join-Path $site 'web.config'
        [xml]$iisConfig = Get-Content -LiteralPath $webConfig -Raw
        $iisConfig.SelectSingleNode('//aspNetCore').SetAttribute('stdoutLogEnabled', 'true')
        $iisConfig.Save($webConfig)
        New-Item -ItemType Directory -Path (Join-Path $site 'logs') | Out-Null
    }
    $support = Join-Path $PSScriptRoot 'english.mathbook.vn'
    foreach ($file in 'Deploy-Iis.ps1', 'README.md', 'settings.example.json') {
        Copy-Item -LiteralPath (Join-Path $support $file) -Destination $bundle
    }
    if ($SettingsPath) {
        $settings | ConvertTo-Json -Depth 10 |
            Set-Content -LiteralPath (Join-Path $bundle 'settings.local.json') -Encoding utf8
    }
    $productionFile = Join-Path $site 'appsettings.Production.json'
    $production = if (Test-Path -LiteralPath $productionFile -PathType Leaf) {
        Get-Content -LiteralPath $productionFile -Raw | ConvertFrom-Json -AsHashtable
    } else {
        @{}
    }
    if (!$production.DataProtection) { $production.DataProtection = @{} }
    if (!$production.DataProtection.KeysPath) {
        $production.DataProtection.KeysPath = 'App_Data/ilw-keys'
        New-Item -ItemType Directory -Path (Join-Path $site $production.DataProtection.KeysPath) -Force | Out-Null
    }
    if ($SettingsPath) {
        if (!$production.ConnectionStrings) { $production.ConnectionStrings = @{} }
        $production.ConnectionStrings.LearningDb = $settings.ConnectionString
    }
    $production | ConvertTo-Json -Depth 10 |
        Set-Content -LiteralPath $productionFile -Encoding utf8
    $archive = Join-Path $output ($name + '-iis.zip')
    [IO.Compression.ZipFile]::CreateFromDirectory($bundle, $archive, [IO.Compression.CompressionLevel]::Optimal, $false)
    $siteArchive = Join-Path $output ($name + '-site.zip')
    [IO.Compression.ZipFile]::CreateFromDirectory($site, $siteArchive, [IO.Compression.CompressionLevel]::Optimal, $false)
    Write-Output "Folder: $bundle"
    Write-Output "IIS script ZIP: $archive"
    Write-Output "Website root ZIP: $siteArchive"
}
finally {
    Pop-Location
}
