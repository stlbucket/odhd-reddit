// Asset export: saves the 3D prototype's code-built models and ground textures as files.
//
// The prototype has no art files: web/sheep/3d-assault.html builds every model from three.js primitives.
// This loads a temporary copy of that page in headless Chrome with tools/export-assets.hook.js appended to
// its render module, runs the page's own builders, and writes one folder per asset:
//   <out>/<Asset>/<Asset>.glb + preview.png    (models)
//   <out>/<Asset>/<Asset>.png                   (ground textures)
//   <out>/manifest.json                         (name, kind, note, triangles, size, files)
//
//   node tools/export-assets.cjs [out-dir]       default out-dir: .weld/out/asset-export (git-ignored)
//   CHROME=/path/to/chrome node tools/export-assets.cjs
// Needs node 22+ (global WebSocket / fetch), Google Chrome and network access (three.js loads from a CDN).
const { spawn } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os'), url = require('url')

const ROOT = path.join(__dirname, '..'), PAGE_DIR = path.join(ROOT, 'web', 'sheep')
const OUT = path.resolve(process.argv[2] || path.join(ROOT, '.weld', 'out', 'asset-export'))
const TMP_PAGE = path.join(PAGE_DIR, '__asset-export.html') // beside the real page, so its relative script paths resolve
const MARK = 'window.__sheep3dBooted = true', PORT = 9351
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function main() {
  const html = fs.readFileSync(path.join(PAGE_DIR, '3d-assault.html'), 'utf8')
  const at = html.lastIndexOf(MARK)
  if (at < 0) throw new Error('3d-assault.html no longer ends its render module with `' + MARK + '`: update MARK')
  fs.writeFileSync(TMP_PAGE, html.slice(0, at) + fs.readFileSync(path.join(__dirname, 'export-assets.hook.js'), 'utf8') + '\n' + html.slice(at))

  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'sheep-export-'))
  const chrome = spawn(process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
    '--headless=new', '--remote-debugging-port=' + PORT, '--user-data-dir=' + prof, '--enable-unsafe-swiftshader',
    '--window-size=1200,800', '--no-first-run', '--no-default-browser-check', '--allow-file-access-from-files', 'about:blank'], { stdio: 'ignore' })
  try {
    let wsUrl
    for (let i = 0; i < 60 && !wsUrl; i++) {
      try { wsUrl = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl } catch (e) {}
      if (!wsUrl) await sleep(250)
    }
    if (!wsUrl) throw new Error('Chrome did not start (set CHROME to its binary)')
    const ws = new WebSocket(wsUrl)
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('could not reach Chrome')) })
    let id = 0
    const pend = new Map(), errors = []
    ws.onmessage = (m) => {
      const d = JSON.parse(m.data)
      if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); return }
      if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text)
    }
    const send = (method, params = {}) => new Promise((res) => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })) })
    const ev = async (expression) => {
      const r = (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result
      if (!r || r.exceptionDetails) throw new Error(r ? r.exceptionDetails.exception?.description || r.exceptionDetails.text : 'no reply from Chrome')
      return r.result.value
    }
    await send('Runtime.enable'); await send('Page.enable')
    await send('Page.navigate', { url: url.pathToFileURL(TMP_PAGE).href + '?seed=1259' })
    let ready = false
    for (let i = 0; i < 120 && !ready; i++) { await sleep(250); ready = await ev('typeof window.__exportAssets === "function"').catch(() => false) }
    if (!ready) throw new Error('the page did not start: ' + (errors[0] || 'is the network reachable? (three.js loads from cdn.jsdelivr.net)'))

    const assets = await ev('window.__exportAssets()')
    fs.rmSync(OUT, { recursive: true, force: true })
    const manifest = []
    for (const a of assets) {
      const dir = path.join(OUT, a.name)
      fs.mkdirSync(dir, { recursive: true })
      for (const [file, data] of Object.entries(a.files)) fs.writeFileSync(path.join(dir, file), Buffer.from(data, 'base64'))
      manifest.push({ name: a.name, kind: a.kind, note: a.note, ...a.meta, files: Object.keys(a.files) })
      console.log(a.name.padEnd(13), a.kind.padEnd(12), a.meta.triangles ? String(a.meta.triangles).padStart(5) + ' tris  ' : ''.padStart(12), a.meta.size.join(' x '))
    }
    fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
    console.log(`\n${assets.length} assets written to ${OUT}`)
    ws.close()
  } finally {
    chrome.kill()
    fs.rmSync(TMP_PAGE, { force: true })
    await sleep(300)
    fs.rmSync(prof, { recursive: true, force: true })
  }
}
main().catch((e) => { console.error('export failed: ' + e.message); process.exit(1) })
