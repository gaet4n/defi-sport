// Sert l'appli et fait tourner serveur/Code.gs en local (adresse : /#s=test&p=a)
const http = require("http"), fs = require("fs"), path = require("path"), vm = require("vm");
const racine = path.join(__dirname, ".."), memoire = {}, drive = {};
let numero = 0;
const ctx = {
  PropertiesService: { getScriptProperties: () => ({ getProperties: () => ({ ...memoire }), setProperties: (o) => Object.assign(memoire, o), getProperty: (k) => memoire[k] ?? null, setProperty: (k, v) => (memoire[k] = v), deleteProperty: (k) => delete memoire[k] }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock() {}, releaseLock() {} }) },
  Utilities: { newBlob: (t) => ({ getBytes: () => Buffer.from(t) }), base64Decode: (t) => Buffer.from(t, "base64"), base64Encode: (b) => b.toString("base64") },
  Drive: { Files: { create: (f, b) => { const id = "f" + ++numero; drive[id] = b ? b.getBytes() : null; return { id }; }, remove: (id) => { if (!(id in drive)) throw 0; delete drive[id]; } } },
  ScriptApp: { getOAuthToken: () => "x" },
  UrlFetchApp: { fetch: (u) => { const c = drive[u.match(/files\/(\w+)/)[1]]; return { getResponseCode: () => (c ? 200 : 404), getContent: () => c }; } },
  ContentService: { MimeType: { JSON: 1 }, createTextOutput: (t) => ({ setMimeType: () => t }) },
};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(racine, "serveur/Code.gs"), "utf8"), ctx);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".webmanifest": "application/manifest+json" };
http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split("?")[0]);
  if (u === "/api") {
    let t = ""; q.setEncoding("utf8"); q.on("data", (d) => (t += d));
    q.on("end", () => r.end(ctx.doPost({ postData: { contents: t } })));
    return;
  }
  if (u === "/etat") return r.end(JSON.stringify({ fichiers: Object.entries(drive).map(([k, v]) => [k, v && v.length]), o: memoire._o, d: Object.keys(memoire).filter((k) => k[0] === "_") }));
  const f = path.join(racine, u === "/" ? "index.html" : u);
  if (!f.startsWith(racine) || !fs.existsSync(f)) { r.statusCode = 404; return r.end(); }
  r.setHeader("content-type", types[path.extname(f)] || "text/plain");
  r.setHeader("cache-control", "no-store");
  r.end(fs.readFileSync(f));
}).listen(8822, "127.0.0.1");
