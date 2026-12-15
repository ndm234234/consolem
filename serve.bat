@echo off
rem Консоль (React) локально: двойной щелчок. Сборка webui (нужен Node.js 22), потом маленький сервер на localhost.
rem Сервер - PowerShell из Windows, его код - в конце этого файла, после строки-метки (её имя в тексте выше не пишите:
rem батник ищет первое вхождение). Старая консоль - serve.old.bat, она берёт сервер отсюда. Остановить - закрыть окно.
set "MK_SELF=%~f0"
set "MK_ROOT=%~dp0"
rem Как на Pages: та же сборка, рядом config.json с учебными данными (webui/tools/site.mjs)
set "MK_PAGE=webui/dist/site/index.html"
where node >nul 2>nul
if errorlevel 1 goto nonode
set "PNPM=pnpm"
where pnpm >nul 2>nul
if errorlevel 1 set "PNPM=npx --yes pnpm@12"
echo Building...
pushd "%~dp0webui"
call %PNPM% install --frozen-lockfile --silent
if errorlevel 1 goto failed
if exist dist\site rmdir /s /q dist\site
node tools/site.mjs dist/site --console
if errorlevel 1 goto failed
popd
:run
powershell -NoProfile -ExecutionPolicy Bypass -Command "$t = [IO.File]::ReadAllText($env:MK_SELF); iex $t.Substring($t.IndexOf('#POWER' + 'SHELL'))"
if errorlevel 1 pause
exit /b

:nonode
if exist "%~dp0webui\dist\site\index.html" goto run
echo Node.js 22 or newer is required: https://nodejs.org
pause
exit /b 1

:failed
popd
echo Build failed.
pause
exit /b 1

#POWERSHELL
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$root = [IO.Path]::GetFullPath($env:MK_ROOT)
$page = $env:MK_PAGE
if (-not $page) { $page = 'webui/dist/site/index.html' }
if (-not [IO.File]::Exists([IO.Path]::Combine($root, $page))) { Write-Host "Нет страницы $page в $root"; exit 1 }
# Тип .js задан явно: с другим типом браузер ES-модуль не выполнит
$types = @{ '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.mjs' = 'text/javascript; charset=utf-8';
            '.css' = 'text/css; charset=utf-8'; '.json' = 'application/json; charset=utf-8'; '.svg' = 'image/svg+xml';
            '.png' = 'image/png'; '.jpg' = 'image/jpeg'; '.jpeg' = 'image/jpeg'; '.gif' = 'image/gif'; '.webp' = 'image/webp';
            '.ico' = 'image/x-icon'; '.woff2' = 'font/woff2'; '.woff' = 'font/woff'; '.wasm' = 'application/wasm';
            '.md' = 'text/plain; charset=utf-8'; '.txt' = 'text/plain; charset=utf-8'; '.mp4' = 'video/mp4'; '.webm' = 'video/webm' }

function Send($res, [byte[]]$bytes, $type) {
  $res.ContentType = $type
  $res.ContentLength64 = $bytes.Length
  $res.OutputStream.Write($bytes, 0, $bytes.Length)
}

function Serve($ctx) {
  $res = $ctx.Response
  try {
    $method = $ctx.Request.HttpMethod
    if ($method -cne 'GET' -and $method -cne 'HEAD') { $res.StatusCode = 405; return }
    # RawUrl, а не Url: Url собран из уже раскодированного пути
    $rel = [Uri]::UnescapeDataString($ctx.Request.RawUrl.Split('?')[0]).TrimStart('/')
    if ($rel -eq '__consolem_root') {   # запуск проверяет, что на этом порту — сервер этой папки
      Send $res ([Text.Encoding]::UTF8.GetBytes($root)) 'text/plain; charset=utf-8'
      return
    }
    if ($rel -eq '') { $rel = 'index.html' }
    $path = [IO.Path]::GetFullPath([IO.Path]::Combine($root, $rel))
    if ([IO.Directory]::Exists($path)) { $path = [IO.Path]::Combine($path, 'index.html') }
    if ($path.StartsWith($root, [StringComparison]::OrdinalIgnoreCase) -and [IO.File]::Exists($path) -and
        -not $path.Substring($root.Length).StartsWith('.git', [StringComparison]::OrdinalIgnoreCase)) {
      $type = $types[[IO.Path]::GetExtension($path).ToLower()]
      if (-not $type) { $type = 'application/octet-stream' }
      $res.AddHeader('Cache-Control', 'no-store')   # без кэша: правка видна после F5
      Send $res ([IO.File]::ReadAllBytes($path)) $type
    } else {
      $res.StatusCode = 404
    }
  } catch {
    try { $res.StatusCode = 500 } catch {}
  } finally {
    try { $res.Close() } catch {}
  }
}

function Request($port) {
  $r = [Net.HttpWebRequest]::Create("http://localhost:$port/__consolem_root")
  $r.Timeout = 3000
  $r.Proxy = $null
  return $r
}

# На этом порту уже сервер этой папки?
function IsThisFolder($port) {
  try {
    $resp = (Request $port).GetResponse()
    $text = (New-Object IO.StreamReader($resp.GetResponseStream(), [Text.Encoding]::UTF8)).ReadToEnd()
    $resp.Close()
    return $text -eq $root
  } catch { return $false }
}

# Порты по порядку, обычно первый: у localStorage свой адрес, тот же порт — те же настройки и черновики.
# Порты других программ пропускаются
$listener = $null
foreach ($p in 8765..8784) {
  if (IsThisFolder $p) { Start-Process "http://localhost:$p/$page"; exit 0 }
  $l = New-Object Net.HttpListener
  $l.Prefixes.Add("http://localhost:$p/")
  try { $l.Start() } catch { continue }
  # Запросы на этот порт действительно приходят сюда (порт может держать другая программа)
  $req = Request $p
  $pending = $req.BeginGetResponse($null, $null)
  $ar = $l.BeginGetContext($null, $null)
  if ($ar.AsyncWaitHandle.WaitOne(4000)) {
    Serve ($l.EndGetContext($ar))
    try { $req.EndGetResponse($pending).Close() } catch {}
    $listener = $l; $port = $p
    break
  }
  $req.Abort()
  $l.Close()
}
if (-not $listener) { Write-Host "Не запустился: порты 8765-8784 заняты."; exit 1 }

$url = "http://localhost:$port/$page"
$host.UI.RawUI.WindowTitle = "Макет consolem - закройте окно, чтобы остановить"
Write-Host "Макет: $url"
Write-Host "Папка: $root"
Write-Host "Остановить - закрыть это окно."
Start-Process $url
while ($listener.IsListening) {
  Serve ($listener.GetContext())
}
