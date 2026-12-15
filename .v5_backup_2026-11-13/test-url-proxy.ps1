<#
.SYNOPSIS
  Tests calling the Anthropic API directly (no proxy).

.USAGE
  .\test-url-proxy.ps1 -ApiKey "sk-ant-api03-..."
#>
param(
    [Parameter(Mandatory = $true)]
    [string]$ApiKey
)

$proxyUrl = "https://api.anthropic.com/v1/messages"

Write-Host "Sending test message directly to Anthropic..." -ForegroundColor Cyan

$headers = @{
    "x-api-key"          = $ApiKey
    "anthropic-version"  = "2023-06-01"
}

$body = @{
    model      = "claude-sonnet-4-6"
    max_tokens = 256
    messages   = @(
        @{ role = "user"; content = "Say hi in 3 words" }
    )
} | ConvertTo-Json -Depth 5

try {
    $response = Invoke-RestMethod -Uri $proxyUrl -Method Post -Headers $headers -ContentType "application/json" -Body $body

    if ($response.type -eq "error") {
        Write-Host "Anthropic returned an error:" -ForegroundColor Red
        $response | ConvertTo-Json -Depth 10
        exit 1
    }

    $text = $response.content | Where-Object { $_.type -eq "text" } | Select-Object -First 1 -ExpandProperty text
    Write-Host "SUCCESS - Claude replied: $text" -ForegroundColor Green
    Write-Host "`nFull response:" -ForegroundColor DarkGray
    $response | ConvertTo-Json -Depth 10
} catch {
    Write-Host "Request FAILED: $($_.Exception.Message)" -ForegroundColor Red

    $rawBody = $null
    if ($_.ErrorDetails.Message) {
        $rawBody = $_.ErrorDetails.Message
    } elseif ($_.Exception.Response) {
        # Windows PowerShell 5.1 doesn't populate ErrorDetails - read the stream manually
        $stream = $_.Exception.Response.GetResponseStream()
        $reader = New-Object System.IO.StreamReader($stream)
        $rawBody = $reader.ReadToEnd()
        $reader.Close()
    }

    if ($rawBody) {
        Write-Host "Response body:" -ForegroundColor Red
        Write-Host $rawBody
    }
    exit 1
}
