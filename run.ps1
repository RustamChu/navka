# ============================================================
#  НАВЬ - запуск одним кликом
#  Дважды кликните PLAY.bat, либо ПКМ по этому файлу ->
#  "Выполнить с помощью PowerShell".
#
#  Устанавливать нечего: игра - обычная HTML-страница,
#  скрипт просто открывает её в вашем браузере.
# ============================================================
$ErrorActionPreference = "Continue"
trap {
    Write-Host ""
    Write-Host ("  Ошибка: " + $_.Exception.Message) -ForegroundColor Red
    Read-Host "Нажмите Enter, чтобы закрыть"
    exit 1
}

# скрипт нужно запускать файлом, а не вставлять его текст в консоль
if ([string]::IsNullOrEmpty($PSScriptRoot)) {
    Write-Host ""
    Write-Host "  Запускайте файлом: ПКМ по run.ps1 -> Выполнить с помощью PowerShell" -ForegroundColor Red
    Write-Host "  (или просто дважды кликните PLAY.bat, или сам index.html)" -ForegroundColor Yellow
    Write-Host ""
    return
}

$index = Join-Path $PSScriptRoot "index.html"
if (-not (Test-Path $index)) {
    Write-Host "  Рядом со скриптом нет index.html - похоже, это не папка игры." -ForegroundColor Red
    Read-Host "Нажмите Enter, чтобы закрыть"
    exit 1
}

Write-Host ""
Write-Host "  Н А В Ь" -ForegroundColor DarkGreen
Write-Host ""
Write-Host "==> Открываю игру в браузере..." -ForegroundColor Cyan
Start-Process $index
Write-Host "    Готово. Тихой тропы." -ForegroundColor Green
