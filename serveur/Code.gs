// Mémoire partagée du défi, et rangement des photos, vidéos et audios dans un dossier Drive.
// Droit demandé (drive.file) : uniquement les fichiers créés par ce script, jamais le reste du Drive.
var ESPACE_MAX = 5 * 1024 * 1024 * 1024; // 5 Go

// À lancer une fois dans l'éditeur pour donner l'autorisation.
function autoriser() { dossier_(); UrlFetchApp.getRequest("https://www.googleapis.com/"); }

function doGet() { return repondre_({ ok: true }); }

function doPost(e) {
  var demande;
  try { demande = JSON.parse(e.postData.contents); } catch (err) { return repondre_({ ok: false }); }
  if (demande.media) return repondre_(media_(demande));
  var depuis = Number(demande.depuis) || 0;
  var envoi = Array.isArray(demande.envoi) ? demande.envoi.slice(0, 200) : [];
  var memoire = PropertiesService.getScriptProperties();
  var verrou = null, refuses = [];
  if (envoi.length) {
    verrou = LockService.getScriptLock();
    if (!verrou.tryLock(10000)) return repondre_({ ok: false });
  }
  try {
    var tout = memoire.getProperties();
    var rev = Number(tout._r) || 0;
    var ajouts = {}, change = false;
    envoi.forEach(function (item) {
      var k = item && item.k, v = item && item.v;
      if (typeof k !== "string" || !/^(cfg|[swgfcm]:[A-Za-z0-9.\-]{1,40})$/.test(k) || !v || typeof v !== "object" || typeof v.u !== "number") {
        refuses.push(k); return;
      }
      var ancien = tout[k] ? JSON.parse(tout[k]) : null;
      // Un gage tiré ne se retire pas ; sinon la version la plus récente gagne.
      if (ancien && (k.indexOf("g:") === 0 || ancien.v.u >= v.u)) return;
      var texte = JSON.stringify({ r: rev + 1, v: v });
      if (Utilities.newBlob(texte).getBytes().length > 8900) { refuses.push(k); return; }
      rev++;
      tout[k] = ajouts[k] = texte;
      change = true;
      if (k.indexOf("m:") === 0 && v.x) effacer_(memoire, tout, k.slice(2));
    });
    if (change) { ajouts._r = String(rev); memoire.setProperties(ajouts); }
    var recu = [];
    if (depuis > rev) depuis = 0;
    if (depuis < rev) Object.keys(tout).forEach(function (k) {
      if (k.charAt(0) === "_") return;
      var o = JSON.parse(tout[k]);
      if (o.r > depuis) recu.push({ k: k, v: o.v });
    });
    return repondre_({ ok: true, rev: rev, recu: recu, refuses: refuses, medias: true });
  } finally { if (verrou) verrou.releaseLock(); }
}

function repondre_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- fichiers : un morceau = un fichier Drive, retrouvé par _d:<id>.<numéro> ---------- */
function media_(d) {
  if (!/^[a-z0-9]{6,30}$/.test(d.id) || !(d.i >= 0 && d.i < 40 && d.i % 1 === 0)) return { ok: false };
  var memoire = PropertiesService.getScriptProperties(), cle = "_d:" + d.id + "." + d.i;
  var connu = memoire.getProperty(cle);
  if (d.media === "lire") {
    if (!connu) return { ok: false };
    var r = UrlFetchApp.fetch("https://www.googleapis.com/drive/v3/files/" + connu.split(" ")[0] + "?alt=media", {
      headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) return { ok: false };
    return { ok: true, data: Utilities.base64Encode(r.getContent()) };
  }
  if (d.media !== "ecrire" || typeof d.data !== "string" || d.data.length > 6000000) return { ok: false };
  if (connu) return { ok: true }; // déjà reçu : la réponse s'était perdue
  var octets = Utilities.base64Decode(d.data);
  if ((Number(memoire.getProperty("_o")) || 0) + octets.length > ESPACE_MAX) return { ok: true, plein: true };
  var f = Drive.Files.create({ name: d.id + "." + d.i, parents: [dossier_()] }, Utilities.newBlob(octets, "application/octet-stream"), { fields: "id" });
  var verrou = LockService.getScriptLock();
  if (!verrou.tryLock(10000)) { Drive.Files.remove(f.id); return { ok: false }; }
  try {
    memoire.setProperty(cle, f.id + " " + octets.length);
    memoire.setProperty("_o", String((Number(memoire.getProperty("_o")) || 0) + octets.length));
  } finally { verrou.releaseLock(); }
  return { ok: true };
}

// Appelé sous verrou
function effacer_(memoire, tout, id) {
  var libere = 0;
  Object.keys(tout).forEach(function (k) {
    if (k.indexOf("_d:" + id + ".") !== 0) return;
    var p = tout[k].split(" ");
    try { Drive.Files.remove(p[0]); } catch (err) { return; }
    memoire.deleteProperty(k);
    libere += Number(p[1]);
  });
  if (libere) memoire.setProperty("_o", String(Math.max(0, (Number(memoire.getProperty("_o")) || 0) - libere)));
}

function dossier_() {
  var memoire = PropertiesService.getScriptProperties(), verrou = LockService.getScriptLock();
  var id = memoire.getProperty("_dossier");
  if (id) return id;
  verrou.waitLock(10000);
  try {
    id = memoire.getProperty("_dossier");
    if (!id) {
      id = Drive.Files.create({ name: "Défi sport (ne pas supprimer)", mimeType: "application/vnd.google-apps.folder" }, null, { fields: "id" }).id;
      memoire.setProperty("_dossier", id);
    }
    return id;
  } finally { verrou.releaseLock(); }
}
