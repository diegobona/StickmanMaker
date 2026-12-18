# Local development only. Invoke from PowerShell with Docker Desktop's WSL integration enabled.
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$client = [System.Net.Sockets.TcpClient]::new()
try { $client.Connect('127.0.0.1',5194) } catch [System.Net.Sockets.SocketException] {}
$used = $client.Connected
$client.Dispose()
if ($used) {
  Write-Output 'Port 5194 is already active. Check http://127.0.0.1:5194/ before starting another preview.'
  return
}
node web/scripts/sync-renderer.mjs
if ($LASTEXITCODE) { throw 'Studio baseline verification failed' }
docker build --progress=plain --tag stickman-studio:local web/renderer
if ($LASTEXITCODE) { throw 'Renderer build failed. Check Docker Desktop.' }
if (Test-Path -LiteralPath web/renderer/local-voice/model.onnx) {
  docker build --tag stickman-studio:speech --file web/renderer/Dockerfile.local web/renderer
  if ($LASTEXITCODE) { throw 'Local voice build failed' }
}
$script = @'
set -eu
base="$HOME/.local/share/stickman-local-5194"
mkdir -p "$base/web"
export PATH="$base/bin:$PATH" CI=true DO_NOT_TRACK=1 CLOUDFLARE_CF_FETCH_ENABLED=false
if ! command -v node >/dev/null || ! command -v pnpm >/dev/null; then
  echo "Node 24.14.0 and pnpm 10.34.5 are required in WSL"
  exit 1
fi
docker version --format '{{.Server.Version}}'
tar -C web --exclude=node_modules --exclude=.cloudflare --exclude=.tanstack --exclude=.dev.vars --exclude='.env*' --exclude='*.secrets.json' --exclude=dist -cf - . | tar -C "$base/web" -xf -
export STICKMAN_LOCAL_VARS="$PWD/web/.dev.vars"
cd "$base/web"
pnpm install --frozen-lockfile
node commerce/local.mjs --port 5194
'@
wsl.exe -d waoowaoo-ubuntu --exec bash -c ($script.Replace([string][char]13,''))
if ($LASTEXITCODE) { throw 'WSL development server exited with an error.' }
