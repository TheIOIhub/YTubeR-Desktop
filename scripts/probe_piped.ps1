# Probe public Piped instances (Spike 0, Task 2).
# For each candidate: GET /trending?region=US, then GET /streams/{first item id}.
# Winner fixtures are saved to testdata/.
$ErrorActionPreference = 'Continue'

# Public instances list: https://github.com/TeamPiped/documentation/blob/main/content/docs/public-instances/index.md
$Candidates = @(
    'https://pipedapi.kavin.rocks',
    'https://pipedapi.leptons.xyz',
    'https://pipedapi.nosebs.ru',
    'https://pipedapi-libre.kavin.rocks',
    'https://piped-api.privacy.com.de',
    'https://pipedapi.adminforge.de',
    'https://api.piped.yt',
    'https://pipedapi.drgns.space',
    'https://pipedapi.owo.si',
    'https://pipedapi.ducks.party',
    'https://piped-api.codespace.cz',
    'https://pipedapi.reallyaweso.me',
    'https://api.piped.private.coffee',
    'https://pipedapi.darkness.services',
    'https://pipedapi.orangenet.cc'
)

function Invoke-Json($Url) {
    try {
        $resp = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 15
        return @{ Ok = $true; Status = [int]$resp.StatusCode; Body = ($resp.Content | ConvertFrom-Json) }
    } catch {
        $status = 0
        if ($_.Exception.Response) { $status = [int]$_.Exception.Response.StatusCode }
        return @{ Ok = $false; Status = $status; Error = $_.Exception.Message }
    }
}

function Get-VideoId($Url) {
    if ($Url -match '[?&]v=([^&]+)') { return $Matches[1] }
    return $null
}

$results = @()
foreach ($base in $Candidates) {
    $tr = Invoke-Json "$base/trending?region=US"
    if (-not $tr.Ok) {
        Write-Host ("FAIL {0,-38} trending status={1} {2}" -f $base, $tr.Status, $tr.Error)
        $results += @{ Base = $base; Pass = $false }
        continue
    }
    $items = @($tr.Body)
    $first = $items | Where-Object { Get-VideoId $_.url } | Select-Object -First 1
    if (-not $first) {
        Write-Host ("FAIL {0,-38} trending ok ({1} items) but no watch url" -f $base, $items.Count)
        $results += @{ Base = $base; Pass = $false }
        continue
    }
    $vid = Get-VideoId $first.url
    $st = Invoke-Json "$base/streams/$vid"
    if (-not $st.Ok) {
        Write-Host ("FAIL {0,-38} streams status={1} {2}" -f $base, $st.Status, $st.Error)
        $results += @{ Base = $base; Pass = $false }
        continue
    }
    $s = $st.Body
    $adaptive = @($s.videoStreams | Where-Object { $_.videoOnly -eq $true -and $_.indexEnd -gt 0 }).Count
    $progressive = @($s.videoStreams | Where-Object { $_.videoOnly -eq $false }).Count
    $pass = ($adaptive -gt 0 -or $progressive -gt 0)
    $isShort = if ($s.PSObject.Properties.Name -contains 'isShort') { $s.isShort } else { '(absent)' }
    Write-Host ("PASS={3} {0,-38} trending={1} dur={2}s dash={4} hls={5} adaptive={6} progressive={7} audio={8} isShort={9}" -f `
        $base, $items.Count, $s.duration, $pass, [bool]$s.dash, [bool]$s.hls, $adaptive, $progressive, @($s.audioStreams).Count, $isShort)
    $results += @{ Base = $base; Pass = $pass; VideoId = $vid; TrendBody = $tr.Body; StreamsBody = $s }
}

$passing = @($results | Where-Object { $_.Pass })
if ($passing.Count -eq 0) {
    Write-Host '`nNO PASSING INSTANCE - gate fails, see spike fallback order.'
    exit 2
}

$winner = $passing[0]
Write-Host "`nWinner (first passing in list order): $($winner.Base)"
Write-Host "Passing presets in order:"
$passing | ForEach-Object { Write-Host "  $($_.Base)" }

# Save fixtures for Task 3 tests (trimmed)
$root = Split-Path -Parent $PSScriptRoot
$td = Join-Path $root 'testdata'
New-Item -ItemType Directory -Force $td | Out-Null
($winner.TrendBody | Select-Object -First 3) | ConvertTo-Json -Depth 10 | Set-Content -Encoding UTF8 (Join-Path $td 'trending.json')
$winner.StreamsBody | ConvertTo-Json -Depth 10 | Set-Content -Encoding UTF8 (Join-Path $td 'streams.json')

$base = $winner.Base
$vid = $winner.VideoId

$search = Invoke-Json "$base/search?q=lofi&filter=videos"
if ($search.Ok) {
    $search.Body | ConvertTo-Json -Depth 10 | Set-Content -Encoding UTF8 (Join-Path $td 'search.json')
    Write-Host "search keys: $($search.Body.PSObject.Properties.Name -join ', ')"
    if ($search.Body.items) { Write-Host "search item[0] keys: $($search.Body.items[0].PSObject.Properties.Name -join ', ')" }
} else { Write-Host "search failed: $($search.Error)" }

$comments = Invoke-Json "$base/comments/$vid"
if ($comments.Ok) {
    $c = $comments.Body
    if ($c.comments) { $c.comments = @($c.comments | Select-Object -First 5) }
    $c | ConvertTo-Json -Depth 10 | Set-Content -Encoding UTF8 (Join-Path $td 'comments.json')
    Write-Host "comments keys: $($c.PSObject.Properties.Name -join ', ')"
} else { Write-Host "comments failed: $($comments.Error)" }

$firstTrend = @($winner.TrendBody)[0]
if ($firstTrend.uploaderUrl -match '/channel/([^/]+)') {
    $chId = $Matches[1]
    $ch = Invoke-Json "$base/channel/$chId"
    if ($ch.Ok) {
        if ($ch.relatedStreams) { $ch.relatedStreams = @($ch.relatedStreams | Select-Object -First 3) }
        $ch | ConvertTo-Json -Depth 10 | Set-Content -Encoding UTF8 (Join-Path $td 'channel.json')
        Write-Host "channel keys: $($ch.PSObject.Properties.Name -join ', ')"
    } else { Write-Host "channel failed: $($ch.Error)" }
}

$plSearch = Invoke-Json "$base/search?q=lofi&filter=playlists"
if ($plSearch.Ok -and $plSearch.Body.items) {
    $plItem = $plSearch.Body.items | Where-Object { $_.url } | Select-Object -First 1
    if ($plItem -and $plItem.url -match 'list=([^&]+)') {
        $pl = Invoke-Json "$base/playlists/$($Matches[1])"
        if ($pl.Ok) {
            if ($pl.relatedStreams) { $pl.relatedStreams = @($pl.relatedStreams | Select-Object -First 3) }
            $pl | ConvertTo-Json -Depth 10 | Set-Content -Encoding UTF8 (Join-Path $td 'playlist.json')
            Write-Host "playlist keys: $($pl.PSObject.Properties.Name -join ', ')"
        } else { Write-Host "playlist failed: $($pl.Error)" }
    }
}

Write-Host "`nFixtures saved to $td"
