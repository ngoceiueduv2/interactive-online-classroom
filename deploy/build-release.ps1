[CmdletBinding()]
param(
    [string] $SettingsPath,
    [switch] $IgnoreLocalSettings,
    [string] $ServerTestConfigPath,
    [string] $ServerTestContentPath,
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
if ($ServerTestContentPath) {
    if (!$ServerTestConfigPath) { throw 'Provide a private configuration for the full server test package.' }
    $testContent = (Get-Item -LiteralPath $ServerTestContentPath).FullName
    foreach ($folder in 'lesson-content', 'private-rubrics') {
        if (!(Test-Path -LiteralPath (Join-Path $testContent $folder) -PathType Container)) {
            throw "Missing test content folder: $folder"
        }
    }
}
if ($ServerTestConfigPath) {
    if ($SettingsPath) { throw 'Provide the server test configuration or the installer settings separately.' }
    $serverTestConfig = Get-Item -LiteralPath $ServerTestConfigPath
    $testSettings = Get-Content -LiteralPath $serverTestConfig.FullName -Raw | ConvertFrom-Json -AsHashtable
    if (!$testSettings.ConnectionStrings.LearningDb -or !$testSettings.Recording.GoogleDrive.RefreshToken) {
        throw 'The private test configuration needs the database connection and Drive refresh token.'
    }
    $IgnoreLocalSettings = $true
}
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
    $databaseUpdate = Join-Path $bundle 'database-update.sql'
    Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot 'migrations') -Filter '*.sql' -File |
        Sort-Object Name |
        ForEach-Object {
            Get-Content -LiteralPath $_.FullName -Raw
            [Environment]::NewLine
        } |
        Set-Content -LiteralPath $databaseUpdate -Encoding utf8
    Copy-Item -LiteralPath $databaseUpdate -Destination (Join-Path $site 'database-update.sql')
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
        $productionFile = Join-Path $site 'appsettings.Production.json'
        $production = if (Test-Path -LiteralPath $productionFile -PathType Leaf) {
            Get-Content -LiteralPath $productionFile -Raw | ConvertFrom-Json -AsHashtable
        } else {
            @{}
        }
        if (!$production.DataProtection) { $production.DataProtection = @{} }
        if (!$production.DataProtection.KeysPath) {
            $production.DataProtection.KeysPath = 'App_Data/ilw-keys'
        }
        if (!$production.ConnectionStrings) { $production.ConnectionStrings = @{} }
        $production.ConnectionStrings.LearningDb = $settings.ConnectionString
        if ($settings.Brand) { $production.Brand = $settings.Brand }
        if ($settings.Recording) { $production.Recording = $settings.Recording }
        if ($settings.Study) { $production.Study = $settings.Study }
        if ($settings.StunUrl -or $settings.TurnUrl) {
            if (!$production.Turn) { $production.Turn = @{} }
            if ($settings.StunUrl) { $production.Turn.StunUrls = @($settings.StunUrl) }
            if ($settings.TurnUrl) {
                $production.Turn.Urls = @($settings.TurnUrl)
                $production.Turn.SharedSecret = $settings.TurnSharedSecret
            }
        }
        $production | ConvertTo-Json -Depth 10 |
            Set-Content -LiteralPath $productionFile -Encoding utf8
    }
    # The app discovers this directory when no DataProtection path is configured.
    New-Item -ItemType Directory -Path (Join-Path $site 'App_Data/ilw-keys') -Force | Out-Null
    $archive = Join-Path $output ($name + '-iis.zip')
    [IO.Compression.ZipFile]::CreateFromDirectory($bundle, $archive, [IO.Compression.CompressionLevel]::Optimal, $false)
    $siteArchive = Join-Path $output ($name + '-site.zip')
    [IO.Compression.ZipFile]::CreateFromDirectory($site, $siteArchive, [IO.Compression.CompressionLevel]::Optimal, $false)
    $updateArchive = Join-Path $output ($name + '-update.zip')
    $update = [IO.Compression.ZipFile]::Open($updateArchive, [IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($file in Get-ChildItem -LiteralPath $site -File -Recurse) {
            $entry = [IO.Path]::GetRelativePath($site, $file.FullName).Replace('\', '/')
            if ($entry -match '^(?:App_Data/|web\.config$|appsettings(?:\.[^/]+)?\.json$)') { continue }
            [IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
                $update, $file.FullName, $entry, [IO.Compression.CompressionLevel]::Optimal
            ) | Out-Null
        }
    } finally {
        $update.Dispose()
    }
    Write-Output "Folder: $bundle"
    Write-Output "IIS script ZIP: $archive"
    Write-Output "Website root ZIP: $siteArchive"
    Write-Output "Website update ZIP: $updateArchive"
    if ($ServerTestConfigPath) {
        $archiveSuffix = if ($ServerTestContentPath) { '-plesk-full-test.zip' } else { '-plesk-test.zip' }
        $testArchive = Join-Path $serverTestConfig.DirectoryName ($name + $archiveSuffix)
        $privateZip = [IO.Compression.ZipFile]::Open($testArchive, [IO.Compression.ZipArchiveMode]::Create)
        try {
            $entries = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
            foreach ($file in Get-ChildItem -LiteralPath $site -File -Recurse) {
                $entry = [IO.Path]::GetRelativePath($site, $file.FullName).Replace('\', '/')
                if ($entry -eq 'appsettings.Production.json') { continue }
                if (!$ServerTestContentPath -and $entry -match '^(?:App_Data/|web\.config$|appsettings(?:\.[^/]+)?\.json$)') { continue }
                $entries.Add($entry) | Out-Null
                [IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
                    $privateZip, $file.FullName, $entry, [IO.Compression.CompressionLevel]::Optimal
                ) | Out-Null
            }
            [IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
                $privateZip, $serverTestConfig.FullName, 'appsettings.Production.json',
                [IO.Compression.CompressionLevel]::Optimal
            ) | Out-Null
            if ($ServerTestContentPath) {
                $privateZip.CreateEntry('App_Data/ilw-keys/') | Out-Null
                foreach ($folder in 'lesson-content', 'private-rubrics') {
                    foreach ($file in Get-ChildItem -LiteralPath (Join-Path $testContent $folder) -File -Recurse) {
                        $entry = [IO.Path]::GetRelativePath($testContent, $file.FullName).Replace('\', '/')
                        if (!$entries.Add($entry)) { throw "Duplicate lesson package entry: $entry" }
                        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
                            $privateZip, $file.FullName, $entry, [IO.Compression.CompressionLevel]::Fastest
                        ) | Out-Null
                    }
                }
            }
        } finally {
            $privateZip.Dispose()
        }
        Write-Output "Private Plesk test ZIP: $testArchive"
    }
}
finally {
    Pop-Location
}
