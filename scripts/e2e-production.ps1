# Run the every-role acceptance suite against production, then store the E2E secrets in GitHub.
# Reads the four handover accounts from .env.local (SEED_*_EMAIL / SEED_*_PASSWORD) into .env.e2e
# (gitignored). Never prints a password. Run from the repository folder:
#   powershell -ExecutionPolicy Bypass -File scripts\e2e-production.ps1
$ErrorActionPreference = "Stop"
$Repo = Split-Path -Parent $PSScriptRoot
Set-Location $Repo
$GhRepo = "HEYY-EJAYY/AgriCoop-Marketplace-Final-Capstone"
$map = [ordered]@{ BUYER = "BUYER"; SELLER = "SELLER"; OFFICER = "OFFICER"; SUPERADMIN = "SUPERADMIN_1" }

$local = [IO.File]::ReadAllText((Join-Path $Repo ".env.local"))
function Get-EnvValue([string]$text, [string]$key) {
  $m = [regex]::Match($text, "(?m)^$key=(""?)([^""\r\n]*)\1")
  if ($m.Success) { return $m.Groups[2].Value } else { return "" }
}
$lines = @("E2E_BASE_URL=https://agricoop-marketplace-final-capstone.vercel.app")
foreach ($role in $map.Keys) {
  $seed = $map[$role]
  $email = Get-EnvValue $local "SEED_${seed}_EMAIL"
  $pass = Get-EnvValue $local "SEED_${seed}_PASSWORD"
  if (-not $email -or -not $pass) { Write-Host "FAIL  .env.local is missing SEED_${seed}_EMAIL or SEED_${seed}_PASSWORD" -ForegroundColor Red; exit 1 }
  $lines += "E2E_${role}_EMAIL=$email"
  $lines += "E2E_${role}_PASSWORD=$pass"
}
[IO.File]::WriteAllText((Join-Path $Repo ".env.e2e"), ($lines -join "`n") + "`n", (New-Object System.Text.UTF8Encoding($false)))
$local = $null; $pass = $null
Write-Host "OK    .env.e2e written (gitignored)"

Write-Host ""
Write-Host "Running the production acceptance suite in a visible Chrome window (about 2-4 minutes)..." -ForegroundColor Green
& pnpm e2e
$e2eExit = $LASTEXITCODE

Write-Host ""
Write-Host "Storing the E2E secrets in GitHub (for the manual 'E2E (production, every role)' workflow)..."
$e2e = [IO.File]::ReadAllText((Join-Path $Repo ".env.e2e"))
foreach ($m in [regex]::Matches($e2e, "(?m)^(E2E_(BUYER|SELLER|OFFICER|SUPERADMIN)_(EMAIL|PASSWORD))=(.*)$")) {
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = (Get-Command gh).Source
  $psi.Arguments = "secret set $($m.Groups[1].Value) --repo $GhRepo"
  $psi.RedirectStandardInput = $true; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true; $psi.UseShellExecute = $false
  $p = [System.Diagnostics.Process]::Start($psi)
  $p.StandardInput.Write($m.Groups[4].Value.TrimEnd("`r")); $p.StandardInput.Close()
  $null = $p.StandardOutput.ReadToEnd(); $null = $p.StandardError.ReadToEnd(); $p.WaitForExit()
  if ($p.ExitCode -eq 0) { Write-Host "OK    $($m.Groups[1].Value)" } else { Write-Host "FAIL  $($m.Groups[1].Value)" -ForegroundColor Red }
}
$e2e = $null
Write-Host ""
if ($e2eExit -eq 0) { Write-Host "E2E: PASSED. Tell Claude: e2e done." -ForegroundColor Green } else { Write-Host "E2E: some checks failed. Tell Claude: e2e done (it will read e2e-results\summary.json)." -ForegroundColor Yellow }
