$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
Set-Location -LiteralPath $projectRoot
$git = 'C:\Program Files\Git\cmd\git.exe'
$ghFolder = 'C:\Program Files\GitHub CLI'
$env:Path = "$ghFolder;C:\Program Files\Git\cmd;$env:Path"
$env:GIT_TERMINAL_PROMPT = '0'
$env:GCM_INTERACTIVE = 'Never'
$stateDir = Join-Path $projectRoot '.sync'
New-Item -ItemType Directory -Force -Path $stateDir | Out-Null
$lock = $null
function Invoke-Git {
    $ErrorActionPreference = 'Continue'
    $result = & $git @args 2>&1
    $code = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    if ($code -ne 0) { throw "git $($args[0]) failed: $result" }
    return $result
}
try {
    try { $lock = [IO.File]::Open((Join-Path $stateDir 'lock'), 'OpenOrCreate', 'ReadWrite', 'None') }
    catch { exit 0 }
    if ((Invoke-Git branch --show-current) -ne 'main') { throw 'Auto sync only supports main; switch back manually.' }
    if (Invoke-Git ls-files -u) { throw 'Unresolved merge conflict; resolve manually.' }
    Invoke-Git fetch origin main | Out-Null
    & $git merge-base --is-ancestor origin/main HEAD
    if ($LASTEXITCODE -ne 0) { throw 'Remote changes detected. Review and integrate them manually before syncing.' }
    # Explicit project scope; ignored local data, downloads and build outputs stay local.
    Invoke-Git add -A -- .gitignore README.md docs electron examples index.html package.json package-lock.json public scripts src tests vite.config.js '*.cmd' | Out-Null
    $staged = @(Invoke-Git diff --cached --name-only)
    if ($staged | Where-Object { $_ -match '(^|/)(\.env($|\.)|credentials[^/]*\.json$|secrets[^/]*\.json$)|\.(pem|key|pfx|p12)$' -and $_ -notmatch '(^|/)\.env\.example$' }) {
        throw 'Potential credential file staged; review locally before uploading.'
    }
    if ($staged.Count -gt 0) { Invoke-Git commit -m "Auto sync $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')" | Out-Null }
    Invoke-Git push origin main | Out-Null
    Set-Content -LiteralPath (Join-Path $stateDir 'status.txt') -Value "OK $(Get-Date -Format o)" -Encoding UTF8
} catch {
    Set-Content -LiteralPath (Join-Path $stateDir 'status.txt') -Value "FAILED $(Get-Date -Format o): $($_.Exception.Message)" -Encoding UTF8
    exit 1
} finally { if ($lock) { $lock.Dispose() } }
