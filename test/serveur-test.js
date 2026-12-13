// Sert l'appli et fait tourner serveur/Code.gs en local (adresse : /#s=test&p=a)
const http = require("http"), fs = require("fs"), path = require("path"), vm = require("vm");
const racine = path.join(__dirname, ".."), memoire = {};
const ctx = {
  PropertiesService: { getScriptProperties: () => ({ getProperties: () => ({ ...memoire }), setProperties: (o) => Object.assign(memoire, o) }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  Utilities: { newBlob: (t) => ({ getBytes: () => Buffer.from(t) }) },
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
  const f = path.join(racine, u === "/" ? "index.html" : u);
  if (!f.startsWith(racine) || !fs.existsSync(f)) { r.statusCode = 404; return r.end(); }
  r.setHeader("content-type", types[path.extname(f)] || "text/plain");
  r.setHeader("cache-control", "no-store");
  r.end(fs.readFileSync(f));
}).listen(8822, "127.0.0.1");
