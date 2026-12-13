// Mémoire partagée du défi. N'accède à rien d'autre qu'à sa propre mémoire.
function doGet() { return repondre_({ ok: true }); }

function doPost(e) {
  var demande;
  try { demande = JSON.parse(e.postData.contents); } catch (err) { return repondre_({ ok: false }); }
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
      if (typeof k !== "string" || !/^(cfg|[swgfc]:[A-Za-z0-9.\-]{1,40})$/.test(k) || !v || typeof v !== "object" || typeof v.u !== "number") {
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
    });
    if (change) { ajouts._r = String(rev); memoire.setProperties(ajouts); }
    var recu = [];
    if (depuis > rev) depuis = 0;
    if (depuis < rev) Object.keys(tout).forEach(function (k) {
      if (k === "_r") return;
      var o = JSON.parse(tout[k]);
      if (o.r > depuis) recu.push({ k: k, v: o.v });
    });
    return repondre_({ ok: true, rev: rev, recu: recu, refuses: refuses });
  } finally { if (verrou) verrou.releaseLock(); }
}

function repondre_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
