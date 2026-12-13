<#
  AgriCoop one-time service setup (staging Supabase project, Auth SMTP + branded emails, Vercel Preview env).

  Run from the repo root in PowerShell 7:
    pwsh -File scripts/handover/setup-services.ps1

  Every secret is typed into a hidden prompt (Read-Host -AsSecureString) and only used in memory, except the
  staging values the app needs later, which go to .env.staging (gitignored, never committed). Nothing secret is
  printed. Safe to re-run: an existing agricoop-staging project is reused and settings are overwritten.
#>
[CmdletBinding()]
param(
  [string]$StagingName = "agricoop-staging",
  [string]$Region = "ap-southeast-1",
  [string]$ProductionRef = "adxprwseqawqrwuijata",
  [string]$VercelProjectId = "prj_LCxJgY2qeXdRNBgOnTeXvJbgXXDI",
  [string]$VercelTeamId = "team_LtSA5AC82wgxRFMGAzHCHIWR",
  [switch]$SkipStaging,
  [switch]$SkipEmail,
  [switch]$SkipVercel
)
$ErrorActionPreference = "Stop"
Set-Location (Resolve-Path "$PSScriptRoot/../..")

function Read-Secret([string]$Prompt) {
  $secure = Read-Host -Prompt $Prompt -AsSecureString
  $plain = [System.Net.NetworkCredential]::new("", $secure).Password
  if (-not $plain) { throw "Nothing entered for: $Prompt" }
  return $plain.Trim()
}
function New-RandomPassword([int]$Length = 32) {
  $chars = [char[]]"ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"
  $bytes = [byte[]]::new($Length)
  [System.Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
  -join ($bytes | ForEach-Object { $chars[$_ % $chars.Length] })
}
function Step([string]$Text) { Write-Host "`n== $Text" -ForegroundColor Cyan }
function Ok([string]$Text) { Write-Host "   OK  $Text" -ForegroundColor Green }

$sb = $null
if (-not ($SkipStaging -and $SkipEmail)) {
  $pat = Read-Secret "Supabase personal access token (hidden)"
  $sb = @{ Authorization = "Bearer $pat"; "Content-Type" = "application/json" }
}
function Invoke-Supabase([string]$Method, [string]$Path, $Body = $null) {
  $params = @{ Method = $Method; Uri = "https://api.supabase.com$Path"; Headers = $sb }
  if ($null -ne $Body) { $params.Body = ($Body | ConvertTo-Json -Depth 6 -Compress) }
  Invoke-RestMethod @params
}

# ---------------------------------------------------------------- Email (production + staging Auth)
$authEmail = $null
if (-not $SkipEmail) {
  Step "Email: Brevo SMTP for Supabase Auth"
  $smtpLogin = Read-Host -Prompt "Brevo SMTP login (shown in Brevo > SMTP & API > SMTP, looks like 9xxxxx001@smtp-brevo.com)"
  $smtpKey = Read-Secret "Brevo SMTP key (hidden)"
  $sender = Read-Host -Prompt "Sender email you verified in Brevo (Senders, domains & dedicated IPs > Senders)"
  $authEmail = [ordered]@{
    external_email_enabled = $true
    smtp_host = "smtp-relay.brevo.com"
    smtp_port = "587"
    smtp_user = $smtpLogin.Trim()
    smtp_pass = $smtpKey
    smtp_admin_email = $sender.Trim()
    smtp_sender_name = "AgriCoop"
    smtp_max_frequency = 60
    rate_limit_email_sent = 30
    mailer_subjects_confirmation = "Confirm your AgriCoop email"
    mailer_templates_confirmation_content = (Get-Content -Raw supabase/templates/confirmation.html)
    mailer_subjects_recovery = "Reset your AgriCoop password"
    mailer_templates_recovery_content = (Get-Content -Raw supabase/templates/recovery.html)
    mailer_subjects_email_change = "Confirm your new AgriCoop email"
    mailer_templates_email_change_content = (Get-Content -Raw supabase/templates/email_change.html)
  }
  Invoke-Supabase PATCH "/v1/projects/$ProductionRef/config/auth" $authEmail | Out-Null
  Ok "Production Auth now sends through Brevo with the AgriCoop templates"
  # Read back the non-secret settings to prove they are live (the SMTP password is never returned).
  $live = Invoke-Supabase GET "/v1/projects/$ProductionRef/config/auth"
  Write-Host ("   check: host={0} port={1} sender={2} name={3}" -f $live.smtp_host, $live.smtp_port, $live.smtp_admin_email, $live.smtp_sender_name)
  Write-Host ("   check: subjects = '{0}' / '{1}' / '{2}'" -f $live.mailer_subjects_confirmation, $live.mailer_subjects_recovery, $live.mailer_subjects_email_change)
  Write-Host ("   check: branded templates installed = {0}" -f ([bool]($live.mailer_templates_recovery_content -match "AgriCoop")))
}

# ---------------------------------------------------------------- Staging project
$staging = $null
if (-not $SkipStaging) {
  Step "Staging: Supabase project '$StagingName'"
  $existing = Invoke-Supabase GET "/v1/projects" | Where-Object { $_.name -eq $StagingName } | Select-Object -First 1
  $dbPass = $null
  if ($existing) {
    $ref = $existing.id
    Ok "Reusing existing project $ref"
    if (Test-Path .env.staging) {
      $dbPass = (Get-Content .env.staging | Where-Object { $_ -like "STAGING_DB_PASSWORD=*" }) -replace "^STAGING_DB_PASSWORD=", ""
    }
    if (-not $dbPass) {
      $dbPass = New-RandomPassword
      Invoke-Supabase PATCH "/v1/projects/$ref/database/password" @{ password = $dbPass } | Out-Null
      Ok "Set a new random database password (stored only in .env.staging)"
    }
  } else {
    $prodProject = Invoke-Supabase GET "/v1/projects/$ProductionRef"
    $dbPass = New-RandomPassword
    $created = Invoke-Supabase POST "/v1/projects" @{ name = $StagingName; organization_id = $prodProject.organization_id; db_pass = $dbPass; region = $Region }
    $ref = $created.id
    Ok "Created project $ref (free tier); waiting until it is healthy"
  }
  for ($i = 0; $i -lt 60; $i++) {
    $status = (Invoke-Supabase GET "/v1/projects/$ref").status
    if ($status -eq "ACTIVE_HEALTHY") { break }
    Start-Sleep -Seconds 10
  }
  if ($status -ne "ACTIVE_HEALTHY") { throw "Staging project is not healthy yet (status: $status). Re-run this script in a few minutes." }
  $keys = Invoke-Supabase GET "/v1/projects/$ref/api-keys?reveal=true"
  $anon = ($keys | Where-Object { $_.name -eq "anon" }).api_key
  $service = ($keys | Where-Object { $_.name -eq "service_role" }).api_key
  $pooler = @(Invoke-Supabase GET "/v1/projects/$ref/config/database/pooler") | Select-Object -First 1
  $poolHost = $pooler.db_host
  $dbUrl = "postgresql://postgres.${ref}:$dbPass@${poolHost}:6543/postgres"
  $sessionUrl = "postgresql://postgres.${ref}:$dbPass@${poolHost}:5432/postgres"
  $url = "https://$ref.supabase.co"
  @(
    "# Staging (agricoop-staging) - written by scripts/handover/setup-services.ps1. Never commit.",
    "STAGING_REF=$ref",
    "STAGING_DB_PASSWORD=$dbPass",
    "DATABASE_URL=$dbUrl",
    "STAGING_SESSION_DATABASE_URL=$sessionUrl",
    "SUPABASE_URL=$url",
    "NEXT_PUBLIC_SUPABASE_URL=$url",
    "VITE_SUPABASE_URL=$url",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY=$anon",
    "VITE_SUPABASE_ANON_KEY=$anon",
    "SUPABASE_SERVICE_ROLE_KEY=$service"
  ) | Set-Content -Encoding utf8 .env.staging
  Ok "Wrote .env.staging (gitignored)"
  # Auth for staging: previews redirect back to *.vercel.app preview URLs; same branded emails.
  $stagingAuth = [ordered]@{
    site_url = "https://agricoop-marketplace-final-capstone-git-main-ejay5.vercel.app"
    uri_allow_list = "https://agricoop-marketplace-final-capstone-*-ejay5.vercel.app/**,http://localhost:3000/**"
  }
  if ($authEmail) { foreach ($k in $authEmail.Keys) { $stagingAuth[$k] = $authEmail[$k] } }
  Invoke-Supabase PATCH "/v1/projects/$ref/config/auth" $stagingAuth | Out-Null
  Ok "Staging Auth configured"
  $staging = @{ ref = $ref; url = $url; anon = $anon; service = $service; dbUrl = $dbUrl }
}

# ---------------------------------------------------------------- Vercel Preview env (staging only)
if (-not $SkipVercel) {
  if (-not $staging) {
    if (-not (Test-Path .env.staging)) { throw "No .env.staging yet: run without -SkipStaging first." }
    $vals = @{}; Get-Content .env.staging | Where-Object { $_ -match "^[A-Z_]+=" } | ForEach-Object { $k, $v = $_ -split "=", 2; $vals[$k] = $v }
    $staging = @{ ref = $vals.STAGING_REF; url = $vals.SUPABASE_URL; anon = $vals.NEXT_PUBLIC_SUPABASE_ANON_KEY; service = $vals.SUPABASE_SERVICE_ROLE_KEY; dbUrl = $vals.DATABASE_URL }
  }
  Step "Vercel: Preview deployments use staging only"
  $vtoken = Read-Secret "Vercel access token (hidden)"
  $vh = @{ Authorization = "Bearer $vtoken"; "Content-Type" = "application/json" }
  $vars = @(
    @{ key = "NEXT_PUBLIC_SUPABASE_URL"; value = $staging.url; type = "plain" },
    @{ key = "NEXT_PUBLIC_SUPABASE_ANON_KEY"; value = $staging.anon; type = "plain" },
    @{ key = "SUPABASE_SERVICE_ROLE_KEY"; value = $staging.service; type = "encrypted" },
    @{ key = "DATABASE_URL"; value = $staging.dbUrl; type = "encrypted" },
    @{ key = "AGRICOOP_ENVIRONMENT"; value = "staging"; type = "plain" }
  )
  foreach ($v in $vars) {
    $body = @{ key = $v.key; value = $v.value; type = $v.type; target = @("preview"); comment = "Staging Supabase ($($staging.ref)). Preview only." } | ConvertTo-Json -Compress
    Invoke-RestMethod -Method POST -Uri "https://api.vercel.com/v10/projects/$VercelProjectId/env?upsert=true&teamId=$VercelTeamId" -Headers $vh -Body $body | Out-Null
    Ok "Preview $($v.key) set"
  }
  $envs = Invoke-RestMethod -Method GET -Uri "https://api.vercel.com/v10/projects/$VercelProjectId/env?teamId=$VercelTeamId" -Headers $vh
  foreach ($k in @("NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "DATABASE_URL")) {
    $targets = ($envs.envs | Where-Object { $_.key -eq $k } | ForEach-Object { ($_.target -join "+") }) -join ", "
    Write-Host "   check: $k targets -> $targets"
  }
}

if ($staging) { Write-Host "   staging project ref: $($staging.ref)" }
Write-Host "`nAll done. Nothing secret was printed. Tell Claude: 'setup-services finished'." -ForegroundColor Green
