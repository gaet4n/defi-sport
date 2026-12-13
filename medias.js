"use strict";
// Photos, vidéos et audios d'une séance. Envoyés par morceaux, rangés dans le Drive du créateur du défi,
// puis gardés sur le téléphone après le premier téléchargement.
const MORCEAU = 4 * 1024 * 1024, MAX = 100 * 1024 * 1024;
const GENRES = { image: "Photo", video: "Vidéo", audio: "Audio" };
const envois = new Map(); // id → { s, genre, blob, faits (morceaux arrivés), n, etat }
const adresses = new Map(); // id → adresse locale du fichier prêt à lire
const chargements = new Map(); // id → pourcentage, ou "non" si échec
const mediasDe = (s) => L.vivants(B(), "m:").filter((m) => m.s === s).sort((a, b) => a.id.localeCompare(b.id));
const genreDe = (m) => { const g = String(m.t).split("/")[0]; return GENRES[g] ? g : null; };
const poids = (o) => (o < 1e6 ? `${Math.max(1, Math.round(o / 1e3))} ko` : `${(o / 1e6).toFixed(1).replace(".", ",")} Mo`);
const nbFichiers = (s) => { const n = mediasDe(s).length; return n ? `${n} fichier${n > 1 ? "s" : ""}` : ""; };

async function demander(corps, essais = 3) {
  for (let k = 1; ; k++) {
    try {
      const r = await fetch(adresse(), { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify(corps), signal: AbortSignal.timeout(240000) });
      const d = await r.json();
      if (d.plein) return d;
      if (!d.ok) throw new Error("refus");
      return d;
    } catch (e) {
      if (k >= essais) throw e;
      await new Promise((f) => setTimeout(f, 1500 * k));
    }
  }
}
// Google est lent morceau par morceau : on en traite trois à la fois. Attend que tous soient finis avant de signaler un échec.
async function parTrois(numeros, tache) {
  let arret = false;
  const file = [...numeros], suivre = async () => {
    while (file.length && !arret) { try { if ((await tache(file.shift())) === false) arret = true; } catch (e) { arret = true; throw e; } }
  };
  const rate = (await Promise.allSettled([suivre(), suivre(), suivre()])).find((x) => x.status === "rejected");
  if (rate) throw rate.reason;
}
const enTexte = (blob) => new Promise((ok, non) => {
  const l = new FileReader();
  l.onload = () => ok(l.result.slice(l.result.indexOf(",") + 1));
  l.onerror = non;
  l.readAsDataURL(blob);
});

/* ---------- envoi ---------- */
async function reduirePhoto(fichier) {
  const img = await createImageBitmap(fichier, { imageOrientation: "from-image" });
  const r = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement("canvas");
  c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok, non) => c.toBlob((b) => (b ? ok(b) : non()), "image/jpeg", .82));
}
async function ajouterFichier(s, fichier) {
  let blob = fichier;
  const genre = fichier.type.split("/")[0];
  if (!GENRES[genre]) return dire("Choisis une photo, une vidéo ou un audio.");
  if (genre === "image") { try { blob = await reduirePhoto(fichier); } catch { return dire("Cette photo ne peut pas être lue."); } }
  if (blob.size > MAX) return dire("Fichier trop lourd : 100 Mo au maximum, soit environ 1 minute de vidéo.");
  if (!blob.size) return dire("Le fichier est vide.");
  const id = nouvelId();
  envois.set(id, { s, genre, blob, faits: new Set(), n: Math.ceil(blob.size / MORCEAU), etat: "envoi" });
  M.enVol = [...(M.enVol || []), id]; garder();
  adresses.set(id, URL.createObjectURL(blob));
  envoyer(id);
}
async function envoyer(id) {
  const e = envois.get(id);
  e.etat = "envoi"; dessinerMedias();
  try {
    let plein = false;
    await parTrois([...Array(e.n).keys()].filter((i) => !e.faits.has(i)), async (i) => {
      const data = await enTexte(e.blob.slice(i * MORCEAU, (i + 1) * MORCEAU));
      if (!envois.has(id)) return false;
      const r = await demander({ media: "ecrire", id, i, data });
      if (r.plein) { plein = true; return false; }
      e.faits.add(i); dessinerMedias();
      return envois.has(id);
    });
    if (!envois.has(id)) return ecrire("m:" + id, { x: 1 }); // annulé entre-temps : le serveur efface les morceaux
    if (plein) { annulerEnvoi(id); return dire("L'espace prévu pour les fichiers est plein. Supprimes-en quelques-uns."); }
    envois.delete(id); finEnvoi(id);
    const s = B()["s:" + e.s];
    ecrire("m:" + id, !s || s.x ? { x: 1 } : { s: e.s, p: M.moi, t: e.blob.type.split(";")[0], n: e.n, o: e.blob.size });
    if (!$("#medias")) dire(`${GENRES[e.genre]} : envoi terminé`);
  } catch {
    if (!envois.has(id)) return ecrire("m:" + id, { x: 1 });
    e.etat = "non";
    if (!$("#medias")) dire("Envoi interrompu. Rouvre la séance pour réessayer.");
  }
  dessinerMedias();
}
const finEnvoi = (id) => { M.enVol = (M.enVol || []).filter((x) => x !== id); garder(); };
function annulerEnvoi(id) { envois.delete(id); finEnvoi(id); ecrire("m:" + id, { x: 1 }); dessinerMedias(); }
addEventListener("beforeunload", (e) => { if (envois.size) e.preventDefault(); });

/* ---------- lecture ---------- */
async function charger(m) {
  if (adresses.has(m.id) || typeof chargements.get(m.id) === "number") return;
  chargements.set(m.id, 0); dessinerMedias();
  const cle = new URL("media/" + m.id, location.href.split("#")[0]).href;
  try {
    const cache = await caches.open("medias");
    let blob = await (await cache.match(cle))?.blob();
    if (!blob) {
      const parts = [];
      let recus = 0;
      await parTrois(Array(m.n).keys(), async (i) => {
        const { data } = await demander({ media: "lire", id: m.id, i });
        parts[i] = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
        chargements.set(m.id, Math.round((++recus / m.n) * 100)); dessinerMedias();
      });
      blob = new Blob(parts, { type: m.t });
      cache.put(cle, new Response(blob)).catch(() => {}); // téléphone plein : tant pis
    }
    adresses.set(m.id, URL.createObjectURL(blob)); chargements.delete(m.id);
  } catch { chargements.set(m.id, "non"); }
  dessinerMedias();
}

/* ---------- micro ---------- */
let micro = null;
async function enregistrerAudio() {
  if (micro) return micro.rec?.stop();
  const s = ouverte.id;
  micro = {};
  try {
    const flux = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (!fiche.open || ouverte.id !== s) { flux.getTracks().forEach((t) => t.stop()); micro = null; return; }
    const type = ["audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/webm;codecs=opus"].find((t) => MediaRecorder.isTypeSupported(t));
    const rec = new MediaRecorder(flux, type ? { mimeType: type } : {}), morceaux = [];
    rec.ondataavailable = (e) => e.data.size && morceaux.push(e.data);
    rec.onstop = () => {
      flux.getTracks().forEach((t) => t.stop());
      clearInterval(micro.horloge); micro = null; dessinerMedias();
      ajouterFichier(s, new Blob(morceaux, { type: rec.mimeType.split(";")[0] }));
    };
    const debut = Date.now();
    micro = { rec, texte: "0:00", horloge: setInterval(() => {
      const n = Math.floor((Date.now() - debut) / 1000);
      micro.texte = `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;
      const b = $("#micro"); if (b) b.textContent = "Arrêter " + micro.texte;
      if (n >= 300) rec.stop();
    }, 500) };
    rec.start(); dessinerMedias();
  } catch { micro = null; dire("Micro indisponible. Autorise-le dans ton navigateur."); }
}
fiche.addEventListener("close", () => { if (micro?.rec?.state === "recording") micro.rec.stop(); });

/* ---------- affichage dans la fiche ---------- */
// M.medias : le partage Google sait ranger des fichiers
const zoneMedias = (s) => (s.id && (mediasDe(s.id).length || (M.medias && s.f && s.p === M.moi)) ? '<section id="medias"></section>' : "");
function dessinerMedias() {
  const zone = $("#medias");
  if (!zone || !ouverte?.id) return;
  const s = { id: ouverte.id, ...B()["s:" + ouverte.id] }, mien = s.p === M.moi;
  const ligne = (id, genre, contenu, boutons) => `<div class="media" data-m="${h(id)}"><div class="media-tete"><span>${GENRES[genre]}</span>${boutons}</div>${contenu}</div>`;
  const lecteur = (genre, u) => genre === "image" ? `<a href="${u}" target="_blank"><img src="${u}" alt="Photo de la séance"></a>`
    : genre === "video" ? `<video src="${u}" controls playsinline preload="metadata"></video>` : `<audio src="${u}" controls preload="metadata"></audio>`;
  const liste = mediasDe(s.id).filter(genreDe).map((m) => {
    const genre = genreDe(m), u = adresses.get(m.id), c = chargements.get(m.id);
    if (!u && genre === "image" && c === undefined) setTimeout(charger, 0, m);
    const corps = u ? lecteur(genre, u) : typeof c === "number" ? `<p class="gris petit">Chargement ${c} %</p>`
      : `<button type="button" class="btn" data-a="voirmedia" data-v="${h(m.id)}">${c === "non" ? "Échec, réessayer" : "Lire"} (${poids(+m.o)})</button>`;
    return ligne(m.id, genre, corps, mien ? `<button type="button" class="lien" data-a="otermedia" data-v="${h(m.id)}">Supprimer</button>` : "");
  });
  for (const [id, e] of envois) if (e.s === s.id) liste.push(ligne(id, e.genre, e.etat === "non"
    ? `<button type="button" class="btn" data-a="renvoyer" data-v="${id}">Envoi interrompu, réessayer</button>`
    : `<p class="petit">Envoi ${Math.round((e.faits.size / e.n) * 100)} %. Garde la page ouverte.</p>`, `<button type="button" class="lien" data-a="annulerenvoi" data-v="${id}">Annuler</button>`));
  const bouton = (accept, texte) => `<label class="btn fichier">${texte}<input type="file" accept="${accept}" data-fichier></label>`;
  const ajout = !mien || !M.medias ? "" : !ajoutMedia && !micro ? '<button type="button" class="lien" data-a="ajoutmedia">Joindre une photo, une vidéo ou un audio</button>' : `<div class="actions">${bouton("image/*", "Photo")}${bouton("video/*", "Vidéo")}<button type="button" class="btn ${micro ? "plein" : ""}" id="micro" data-a="micro">${micro ? "Arrêter " + (micro.texte || "") : "Micro"}</button>${bouton("audio/*", "Fichier audio")}</div>`;
  const html = `${liste.join("")}${ajout}`;
  if (zone.dataset.html === html) return; // rien de neuf : ne pas couper une lecture en cours
  zone.dataset.html = html; zone.innerHTML = html;
}
document.addEventListener("change", (e) => {
  if (!e.target.matches("[data-fichier]")) return;
  const f = e.target.files[0]; e.target.value = "";
  if (f) { ajoutMedia = false; ajouterFichier(ouverte.id, f); }
});
Object.assign(actions, {
  ajoutmedia() { ajoutMedia = true; dessinerMedias(); },
  micro() { ajoutMedia = false; enregistrerAudio(); },
  renvoyer: (v) => envoyer(v),
  annulerenvoi: annulerEnvoi,
  voirmedia: (v) => { const m = mediasDe(ouverte.id).find((x) => x.id === v); if (m) charger(m); },
  otermedia(v, b) {
    if (!b.dataset.sur) { b.dataset.sur = 1; b.textContent = "Supprimer pour de bon ?"; return; }
    ecrire("m:" + v, { x: 1 }); oublierMedia(v); dessinerMedias();
  },
});
function oublierMedia(id) {
  adresses.delete(id);
  caches.open("medias").then((c) => c.delete(new URL("media/" + id, location.href.split("#")[0]).href)).catch(() => {});
}
// Envois coupés par une fermeture de la page : on efface leurs morceaux
(M.enVol || []).forEach((id) => { finEnvoi(id); ecrire("m:" + id, { x: 1 }); });
