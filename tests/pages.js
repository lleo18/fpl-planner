// node tests/pages.js           opens every page of web/ in Chrome and looks for errors. Run python -m fpl.run first.
// node tests/pages.js week      only the front page
// It uses the Chrome that is on the computer (or CHROME=path) and nothing from the internet.
const http = require("node:http"), fs = require("node:fs"), os = require("node:os"), path = require("node:path"), {spawn} = require("node:child_process");
const WEB = path.join(__dirname, "../web"), TYPES = {".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webmanifest": "application/manifest+json"};
const HIDDEN = ["setup", "devices"];      // pages that aren't in the menu
const wait = ms => new Promise(r => setTimeout(r, ms));

function chrome() {
  const places = [process.env.CHROME, "/usr/bin/google-chrome", "/usr/bin/chromium", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ...["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"].map(k => process.env[k] && path.join(process.env[k], "Google/Chrome/Application/chrome.exe"))];
  const found = places.find(p => p && fs.existsSync(p)); if (!found) throw Error("Chrome was not found"); return found;
}
const server = http.createServer((q, a) => {
  const name = path.normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)), file = path.join(WEB, name.endsWith(path.sep) ? name + "index.html" : name);
  if (!file.startsWith(WEB) || !fs.existsSync(file)) { a.writeHead(404); return a.end(); }
  a.writeHead(200, {"Content-Type": TYPES[path.extname(file)] || "text/plain"}); fs.createReadStream(file).pipe(a);
});

async function main(only) {
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  const site = `http://127.0.0.1:${server.address().port}/`, home = fs.mkdtempSync(path.join(os.tmpdir(), "pages-"));
  const browser = spawn(chrome(), ["--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--no-first-run", "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
    "--remote-debugging-port=0", "--user-data-dir=" + home, "about:blank"], {stdio: ["ignore", "ignore", "pipe"]});
  try {
    const port = await new Promise((done, fail) => { let t = ""; browser.stderr.on("data", d => { t += d; const m = t.match(/DevTools listening on ws:\/\/[^:]+:(\d+)/); if (m) done(m[1]); }); browser.on("exit", () => fail(Error("Chrome stopped: " + t.slice(-500)))); setTimeout(() => fail(Error("Chrome didn't start")), 3e4); });
    const tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === "page");
    const ws = new WebSocket(tab.webSocketDebuggerUrl), waiting = new Map(); let n = 0, errors = [];
    await new Promise((r, f) => { ws.onopen = r; ws.onerror = () => f(Error("no answer from Chrome")); });
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { waiting.get(m.id)?.(m.result); waiting.delete(m.id); }
      if (m.method === "Runtime.exceptionThrown") { const d = m.params.exceptionDetails; errors.push((d.exception?.description || d.text).split("\n").slice(0, 2).join(" ")); } };
    const ask = (method, params = {}) => new Promise((r, f) => { const id = ++n; waiting.set(id, r); ws.send(JSON.stringify({id, method, params})); setTimeout(() => f(Error("Chrome didn't answer: " + method)), 3e4).unref(); });
    const read = async expression => (await ask("Runtime.evaluate", {expression, returnByValue: true}))?.result?.value;
    await ask("Runtime.enable"); await ask("Page.enable");

    async function open(name) {      // from nothing each time, as when someone opens a link
      await ask("Page.navigate", {url: "about:blank"}); errors = [];
      await ask("Page.navigate", {url: site + (name ? "#" + name : "")});
      let text = ""; for (let i = 0; i < 60; i++) { await wait(100); text = await read("document.readyState === 'complete' && document.querySelector('main')?.innerText.trim()") || ""; if (text.length > 40 || errors.length) break; }
      await wait(300); text = await read("document.querySelector('main')?.innerText") || "";      // what comes right after
      const odd = text.match(/.{0,30}(\bundefined\b|\bNaN\b|\[object Object\]).{0,30}/);
      return errors.length ? errors[0] : text.trim().length <= 40 ? "the page is empty" : odd ? `shows "${odd[0].trim()}"` : null;
    }
    const links = async () => await read("[...document.querySelectorAll('nav a[href^=\"#\"]')].map(a => a.hash.slice(1))") || [];
    const first = await open(""); if (first) { console.log("BROKEN  the first visit: " + first); return 1; }
    /* then with the site's own team, because most pages show little without one */
    const team = await read("window.FPL?.team ? (document.querySelector('[data-act=site]')?.click(), 2) : 1"); await wait(200);
    if (team === 2 && !await read("document.querySelector('#whobox')?.hidden === false")) { console.log("BROKEN  the team doesn't open"); return 1; }
    const pages = new Set(only.length ? only : ["week"]); let bad = 0;
    for (const p of pages) {      // pages found on the way are added to the end
      const why = await open(p); console.log(why ? `BROKEN  ${p}: ${why}` : `ok      ${p}`); if (why) bad++;
      if (!only.length) { (await links()).forEach(l => pages.add(l)); if (p === "week") { if (pages.size < 4) { console.log("BROKEN  the menu is missing"); bad++; } HIDDEN.forEach(l => pages.add(l)); } }
    }
    return bad ? 1 : 0;
  } finally { browser.removeAllListeners("exit"); const gone = new Promise(r => browser.on("exit", r)); browser.kill(); await Promise.race([gone, wait(3000)]); server.close(); try { fs.rmSync(home, {recursive: true, force: true, maxRetries: 5, retryDelay: 200}); } catch {} }
}
main(process.argv.slice(2)).then(code => process.exit(code), e => { console.error(e.message); process.exit(1); });
