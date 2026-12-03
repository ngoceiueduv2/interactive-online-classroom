[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [ValidateSet('Prepare', 'Migrate', 'CreateAdmin', 'Deploy')]
    [string] $Action,
    [string] $SiteName = 'english.mathbook.vn',
    [string] $DeployRoot = (Join-Path $env:ProgramData 'ILW-English'),
    [string] $SettingsPath,
    [string] $AdminUsername = 'minhngoc',
    [string] $ProbeAddress = '127.0.0.1'
)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$DeployRoot = [IO.Path]::GetFullPath($DeployRoot)
if (!$SettingsPath) {
    $bundledSettings = Join-Path $PSScriptRoot 'settings.local.json'
    if (Test-Path -LiteralPath $bundledSettings -PathType Leaf) {
        $SettingsPath = $bundledSettings
    } else {
        $SettingsPath = Join-Path $DeployRoot 'settings.local.json'
    }
}
$settings = Get-Content -LiteralPath $SettingsPath -Raw | ConvertFrom-Json
if (!$settings.ConnectionString -or $settings.ConnectionString.Contains('REPLACE_WITH_DATABASE_PASSWORD')) {
    throw "Fill in the MariaDB connection string in $SettingsPath."
}
if ($settings.TurnUrl -and !$settings.TurnSharedSecret) { throw 'TURN requires a shared secret.' }

$app = Join-Path $PSScriptRoot 'app'
if ($Action -in 'Migrate', 'CreateAdmin') {
    $previous = $env:ConnectionStrings__LearningDb
    try {
        $env:ConnectionStrings__LearningDb = $settings.ConnectionString
        if ($Action -eq 'Migrate') {
            dotnet (Join-Path $app 'ILW.Api.dll') migrate-db
        } else {
            $password = Read-Host 'Admin password' -MaskInput
            $password | dotnet (Join-Path $app 'ILW.Api.dll') create-admin $AdminUsername
        }
    } finally {
        $env:ConnectionStrings__LearningDb = $previous
    }
    return
}

if ($Action -eq 'Deploy') {
    $domain = 'english.mathbook.vn'
    $iis = Join-Path $env:windir 'System32/inetsrv/appcmd.exe'
    $siteRoot = "$SiteName/"
    $pool = & $iis list app $siteRoot /text:applicationPool
    $apps = @(& $iis list app "/apppool.name:$pool" /text:app.name)
    if ($apps.Count -ne 1 -or $apps[0] -ne $siteRoot) {
        throw 'The site needs a dedicated IIS application pool.'
    }
    $original = & $iis list vdir $siteRoot /text:physicalPath
    if (!$original -or !(Test-Path -LiteralPath ([Environment]::ExpandEnvironmentVariables($original)) -PathType Container)) {
        throw 'The existing IIS site needs a valid physical path for rollback.'
    }
}

$id = [guid]::NewGuid().ToString('N')
$release = Join-Path $DeployRoot "releases/$id"
$keys = Join-Path $DeployRoot 'keys'
New-Item -ItemType Directory -Path $release, $keys -Force | Out-Null
Copy-Item -Path (Join-Path $app '*') -Destination $release -Recurse
$file = Join-Path $release 'web.config'
[xml]$config = Get-Content -LiteralPath $file -Raw
$module = $config.SelectSingleNode('//aspNetCore')
$values = @{
    ASPNETCORE_ENVIRONMENT = 'Production'
    DOTNET_ENVIRONMENT = 'Production'
    ConnectionStrings__LearningDb = $settings.ConnectionString
    DataProtection__KeysPath = $keys
    Turn__StunUrls__0 = $settings.StunUrl
    Turn__Urls__0 = $settings.TurnUrl
    Turn__SharedSecret = $settings.TurnSharedSecret
}
$environment = $module.SelectSingleNode('environmentVariables')
if (!$environment) { $environment = $module.AppendChild($config.CreateElement('environmentVariables')) }
foreach ($value in $values.GetEnumerator()) {
    if ($value.Value) {
        $variable = $environment.AppendChild($config.CreateElement('environmentVariable'))
        $variable.SetAttribute('name', $value.Key)
        $variable.SetAttribute('value', $value.Value)
    }
}
$config.Save($file)
Set-Content (Join-Path $release 'wwwroot/release.txt') $id -NoNewline

if ($Action -eq 'Prepare') {
    Write-Output $release
    return
}

icacls.exe $release /grant "IIS AppPool\${pool}:(OI)(CI)(RX)" | Out-Null
icacls.exe $keys /grant "IIS AppPool\${pool}:(OI)(CI)(M)" | Out-Null
& $iis set vdir $siteRoot "/physicalPath:$release" | Out-Null
try {
    & $iis recycle apppool "/apppool.name:$pool" | Out-Null
    $probe = @('--noproxy', '*', '--resolve', "${domain}:443:$ProbeAddress", '-fsS', '--max-time', '4')
    for ($attempt = 0; $attempt -lt 20; $attempt++) {
        try {
            $marker = New-TemporaryFile
            try {
                curl.exe @probe "https://$domain/release.txt" -o $marker.FullName 2>$null
                if ((Get-Content $marker -Raw) -eq $id) {
                    curl.exe @probe "https://$domain/health/ready" -o NUL 2>$null
                    curl.exe @probe "https://$domain/admin" -o NUL 2>$null
                    Write-Output "Active IIS release: $release"
                    return
                }
            } finally {
                Remove-Item -LiteralPath $marker.FullName
            }
        } catch [System.Management.Automation.NativeCommandExitException] {
            # IIS and the worker process may still be starting.
        }
        Start-Sleep -Seconds 1
    }
    throw 'The new IIS release did not pass its HTTPS checks.'
} catch {
    & $iis set vdir $siteRoot "/physicalPath:$original" | Out-Null
    & $iis recycle apppool "/apppool.name:$pool" | Out-Null
    throw
}
