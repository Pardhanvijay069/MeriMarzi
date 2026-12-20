param([switch]$Fish)
$ErrorActionPreference='Stop'
$php = 'C:\xampp\php\php.exe'
$origin = 'http://localhost:8086'
$root = (Resolve-Path $PSScriptRoot).Path
if (Get-NetTCPConnection -State Listen -LocalPort 8086 -ErrorAction SilentlyContinue) {
    throw 'Port 8086 is already in use. Check the running preview first.'
}
$previous = $env:MERIMARZI_CONFIG
$oldPreviewKey = $env:MM_PREVIEW_KEY
$oldKey = $env:FISH_API_KEY
$oldVoice = $env:FISH_REFERENCE_ID
try {
    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    $env:MM_PREVIEW_KEY = [BitConverter]::ToString($bytes).Replace('-','')
    $env:FISH_REFERENCE_ID = $null
    $env:FISH_API_KEY = $null
    if ($Fish) {
        $voice = Read-Host 'Fish Audio reference voice ID'
        if ($voice -notmatch '^[a-zA-Z0-9_-]{1,128}$') { throw 'Invalid voice ID.' }
        $key = Read-Host 'Private Fish Audio API key for this local server session' -AsSecureString
        if (!$key.Length) { throw 'No key supplied.' }
        $env:FISH_REFERENCE_ID = $voice
        $env:FISH_API_KEY = ([pscredential]::new('fish', $key)).GetNetworkCredential().Password
    }
    $env:MERIMARZI_CONFIG = Join-Path $root 'merimarzi_private\tools\preview-config.php'
    $server = Start-Process -FilePath $php -ArgumentList '-d','extension=gd','-S','localhost:8086','-t','public_html','merimarzi_private/router.php' -WorkingDirectory $root -WindowStyle Hidden -PassThru -RedirectStandardError (Join-Path $root '.local\ai-local-errors.log')
    $server.Id | Set-Content (Join-Path $root '.local\ai-server.pid')
} finally {
    $env:MM_PREVIEW_KEY = $oldPreviewKey
    $env:MERIMARZI_CONFIG = $previous
    $env:FISH_API_KEY = $oldKey
    $env:FISH_REFERENCE_ID = $oldVoice
}
Start-Sleep -Seconds 2
if ($server.HasExited) { throw 'PHP exited. See .local/ai-local-errors.log.' }
$response = Invoke-RestMethod -Uri "$origin/api/posts?view=summary" -TimeoutSec 8 -MaximumRedirection 0
if ($null -eq $response.posts) { throw 'The story API did not return its list.' }
Write-Host "Local admin ready at $origin/admin.html ($($response.posts.Count) stories)"
