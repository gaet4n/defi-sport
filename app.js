"use strict";
const $ = (s) => document.querySelector(s);
const h = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const GAGES_DEPART = ["100 pompes dans la journée", "Offrir un café à l'autre", "Douche froide de 2 minutes", "50 burpees d'affilée", "Une journée sans réseaux sociaux", "Footing à 6 h du matin"];
const JOURS = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];

/* ---------- mémoire du téléphone ---------- */
const CLE = "defi-sport-v1";
let M = { base: {}, dirty: [], rev: 0, moi: null, lien: null };
try { Object.assign(M, JSON.parse(localStorage.getItem(CLE)) || {}); } catch {}
const garder = () => localStorage.setItem(CLE, JSON.stringify(M));
const B = () => M.base;

const lien = new URLSearchParams(location.hash.slice(1));
if (/^[\w-]{4,200}$/.test(lien.get("s") || "") && lien.get("s") !== M.lien) {
  M.lien = lien.get("s"); M.rev = 0; M.dirty = Object.keys(M.base);
}
if (["a", "b"].includes(lien.get("p"))) M.moi = lien.get("p"); // le lien ouvert décide toujours du joueur
addEventListener("hashchange", () => location.reload());
garder();

function ecrire(k, v) {
  B()[k] = { ...v, u: Math.max(Date.now(), (B()[k]?.u || 0) + 1) };
  if (!M.dirty.includes(k)) M.dirty.push(k);
  garder(); dessiner(); synchro();
}
const nouvelId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/* ---------- partage entre les deux téléphones ---------- */
let reseau = "", enCours = false, encore = false;
const adresse = () => (M.lien === "test" && location.hostname === "localhost" ? "/api" : `https://script.google.com/macros/s/${M.lien}/exec`);
async function synchro() {
  if (!M.lien) return;
  if (enCours) { encore = true; return; }
  enCours = true; encore = false;
  const envoi = M.dirty.slice(0, 150).map((k) => ({ k, v: B()[k] }));
  let change = false;
  try {
    // text/plain : évite une vérification préalable que Google ne gère pas
    const r = await fetch(adresse(), { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify({ depuis: M.rev, envoi }), signal: AbortSignal.timeout(25000) });
    const d = await r.json();
    if (!d.ok) throw 0;
    M.dirty = M.dirty.filter((k) => { const e = envoi.find((x) => x.k === k); return !e || e.v.u !== B()[k].u; });
    if (d.rev < M.rev) M.dirty = Object.keys(B()); // mémoire partagée repartie de zéro : on renvoie tout
    for (const { k, v } of d.recu) {
      const a = B()[k];
      if (a && !k.startsWith("g:") && a.u >= v.u) continue;
      B()[k] = v; change = true;
      M.dirty = M.dirty.filter((x) => x !== k);
    }
    M.rev = d.rev; M.medias = !!d.medias; garder();
    if (d.refuses.length) dire("Un texte est trop long, il n'a pas été partagé.");
    if (M.dirty.length) encore = true;
    if (reseau !== "ok") { reseau = "ok"; change = true; }
  } catch { encore = false; if (reseau !== "non") { reseau = "non"; change = true; } }
  enCours = false;
  if (change) { dessiner(true); dessinerMedias(); }
  if (encore) synchro();
}
setInterval(() => document.hidden || synchro(), 20000);
document.addEventListener("visibilitychange", () => document.hidden || (dessiner(true), synchro()));
addEventListener("online", synchro);

/* ---------- petits outils ---------- */
const auj = () => L.iso(new Date());
const nom = (p) => B().cfg.noms[p];
const court = (d) => L.jour(d).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
const long = (d) => L.jour(d).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const numero = (w) => Math.round((L.jour(w) - L.jour(B().cfg.start)) / 6048e5) + 1;
const MOTS = { prevu: "Prévue", attente: "À confirmer", ok: "Validée", refus: "Refusée" };
const caseHtml = (e) => `<span class="case ${e}"></span>`;
const fiche = $("#fiche"), bulle = $("#message");
let minuteur;
function dire(t) {
  (fiche.open ? fiche : document.body).append(bulle); // visible aussi par-dessus une fiche
  bulle.textContent = t;
  clearTimeout(minuteur); minuteur = setTimeout(() => (bulle.textContent = ""), 3200);
}

let onglet = "semaine", vue = null, filtre = "tous";
const semaineVue = () => vue || (L.lundi(auj()) < B().cfg.start ? B().cfg.start : L.lundi(auj()));

/* ---------- affichage ---------- */
function dessiner(distant) {
  // ne pas effacer un champ que la personne est en train de remplir
  const actif = document.activeElement;
  if (distant && $("#page").contains(actif) && actif.matches("input:not([type=radio]), textarea")) return;
  const pret = B().cfg && M.moi;
  $("#onglets").hidden = !pret; $("#haut").hidden = !pret || onglet !== "semaine";
  if (!pret) return accueil();
  entete();
  const aFaire = L.gages(B(), auj()).filter((g) => (g.p === M.moi ? ["roue", "prevu", "refus"] : ["attente"]).includes(g.etat)).length;
  $("#onglets").innerHTML = [["semaine", "Semaine"], ["gages", "Gages" + (aFaire ? ` (${aFaire})` : "")], ["journal", "Journal"], ["reglages", "Réglages"]]
    .map(([k, t]) => `<button data-a="onglet" data-v="${k}" ${k === onglet ? 'aria-current="page"' : ""}>${t}</button>`).join("");
  $("#page").innerHTML = { semaine: pageSemaine, journal: pageJournal, gages: pageGages, reglages: pageReglages }[onglet]();
  rebours();
}

function accueil() {
  if (M.lien && !B().cfg && reseau !== "ok") {
    $("#page").innerHTML = `<h1 style="padding-top:80px">Défi sport</h1><p class="vide-txt">${reseau === "non" ? "Impossible de charger le défi. Vérifie ta connexion." : "Chargement du défi…"}</p>${reseau === "non" ? '<button class="btn plein" data-a="resync">Réessayer</button>' : ""}`;
    return;
  }
  if (B().cfg) {
    $("#page").innerHTML = `<h1 style="padding-top:80px">Tu es qui ?</h1><div class="actions" style="margin-top:22px">${["a", "b"].map((p) => `<button class="btn plein" data-a="moi" data-v="${p}">${h(nom(p))}</button>`).join("")}</div>`;
    return;
  }
  if (M.lien && M.moi === "b") {
    $("#page").innerHTML = `<h1 style="padding-top:80px">Défi sport</h1><p class="vide-txt">Le défi n'est pas encore lancé. Ton pote doit d'abord le créer avec son lien.</p><button class="btn plein" data-a="resync">Réessayer</button>`;
    return;
  }
  if ($("#creer")) return;
  $("#page").innerHTML = `<form id="creer" class="bloc" style="padding-top:44px"><h1>Défi sport</h1>
    <p class="gris" style="margin-top:8px">Une séance ratée, un gage.</p>
    <div class="deux"><label class="champ"><span>Ton prénom</span><input name="a" required maxlength="16" autocomplete="off"></label>
    <label class="champ"><span>Prénom de ton pote</span><input name="b" required maxlength="16" autocomplete="off"></label>
    <label class="champ"><span>Séances par semaine</span><input name="n" type="number" inputmode="numeric" min="1" max="7" value="3" required></label>
    <label class="champ"><span>Durée d'une séance (min)</span><input name="dur" type="number" inputmode="numeric" min="5" max="300" value="45" required></label></div>
    <p class="gris petit" style="margin-top:18px">Début : ${long(L.prochainDepart(auj()))}.</p>
    <div class="actions" style="margin-top:18px"><button class="btn plein">Lancer le défi</button></div></form>`;
}

const avantDebut = () => L.lundi(auj()) < B().cfg.start;
function entete() {
  const camp = (p) => {
    const b = avantDebut() ? { ok: 0, attente: 0, but: L.objectif(B().cfg, B().cfg.start) } : L.bilan(B(), p, L.lundi(auj()));
    const cases = Array.from({ length: Math.max(b.but, b.ok + b.attente) }, (_, i) => caseHtml(i < b.ok ? "ok" : i < b.ok + b.attente ? "attente" : "vide")).join("");
    return `<div class="camp"><b>${h(nom(p))}</b><div class="jauge" role="img" aria-label="${b.ok} sur ${b.but} cette semaine">${cases}</div></div>`;
  };
  $("#haut").innerHTML = `<div class="duel">${camp(M.moi)}${camp(L.autre(M.moi))}</div>`;
}
// Score, série et compte à rebours : en bas du Journal, pas sur l'écran principal
function pageScore() {
  const camp = (p) => {
    const n = L.serie(B(), p, auj());
    return `<div class="camp"><b>${h(nom(p))}</b><strong>${L.score(B(), p)}</strong><span class="gris petit">${n ? `${n} semaine${n > 1 ? "s" : ""} d'affilée` : "Pas encore de série"}</span></div>`;
  };
  return `<h2>Séances validées depuis le début</h2><div class="duel score">${camp(M.moi)}${camp(L.autre(M.moi))}</div>
    <p class="gris petit">${avantDebut() ? "Le défi commence dans" : "Fin de la semaine dans"} <output id="rebours" aria-live="off"></output></p>`;
}
let dernierJour = auj();
function rebours() {
  if (!B().cfg) return;
  if (auj() !== dernierJour) { dernierJour = auj(); return dessiner(true); }
  if (!$("#rebours")) return;
  const cette = L.lundi(auj()), cible = cette < B().cfg.start ? B().cfg.start : L.plus(cette, 7);
  let s = Math.max(0, Math.floor((L.jour(cible) - Date.now()) / 1000));
  const j = Math.floor(s / 86400), p2 = (n) => String(n).padStart(2, "0");
  s %= 86400;
  $("#rebours").textContent = `${j ? j + " j " : ""}${p2(Math.floor(s / 3600))}:${p2(Math.floor((s % 3600) / 60))}:${p2(s % 60)}`;
}
setInterval(rebours, 1000);

const reponses = (id, f) => `<div class="actions"><button type="button" class="btn" data-a="repondre" data-v="${h(id)}" data-f="${+f}" data-ok="0">Refuser</button><button type="button" class="btn plein" data-a="repondre" data-v="${h(id)}" data-f="${+f}" data-ok="1">Confirmer</button></div>`;

function pageSemaine() {
  const w = semaineVue(), moi = M.moi, o = L.autre(moi), t = auj();
  const toutes = L.vivants(B(), "s:").sort((a, b) => a.id.localeCompare(b.id));
  const attente = toutes.filter((s) => s.p === o && L.etatSeance(B(), s) === "attente");
  let out = "";
  if (attente.length) out += `<section class="alerte" aria-label="À confirmer">${attente.map((s) => `<div class="ligne"><div><b>${h(nom(o))}, ${h(s.sport)}</b> <span class="gris petit">${court(s.d)}, ${+s.dur || 0} min</span>${s.perf ? `<p>${h(s.perf)}</p>` : '<p class="gris">Aucune perf notée</p>'}${nbFichiers(s.id) ? `<button class="lien" data-a="fiche" data-v="${h(s.id)}">Voir ${nbFichiers(s.id)}</button>` : ""}</div>${reponses(s.id, s.f)}</div>`).join("")}</section>`;
  out += `<div class="semaine"><button class="fleche" data-a="sem" data-v="-7" aria-label="Semaine précédente" ${w <= B().cfg.start ? "disabled" : ""}>‹</button>
    <div><h1>Semaine ${numero(w)}</h1><span class="gris petit">${court(w)} au ${court(L.plus(w, 6))}</span></div>
    <button class="fleche" data-a="sem" data-v="7" aria-label="Semaine suivante">›</button></div>
    <div class="grille"><div class="tete" style="--j:0;--p:0"></div>${[moi, o].map((p, i) => `<div class="tete" style="--j:0;--p:${i + 1}"><b>${h(nom(p))}</b></div>`).join("")}`;
  for (let j = 0; j < 7; j++) {
    const d = L.plus(w, j);
    out += `<div class="tete ${d === t ? "auj" : ""}" style="--j:${j + 1};--p:0">${JOURS[j]}<b>${L.jour(d).getDate()}</b></div>`;
    [moi, o].forEach((p, i) => {
      out += `<div class="cellule" style="--j:${j + 1};--p:${i + 1}">${toutes.filter((s) => s.p === p && s.d === d).map((s) => {
        const e = L.etatSeance(B(), s);
        return `<div class="seance"><button class="cocher" data-a="${p === moi ? "cocher" : "fiche"}" data-v="${h(s.id)}" aria-label="${p === moi && (e === "prevu" || e === "refus") ? "Cocher la séance" : MOTS[e]}">${caseHtml(e)}</button>
          <button class="ouvrir" data-a="fiche" data-v="${h(s.id)}">${h(s.sport)}<small>${+s.dur || 0} min</small></button></div>`;
      }).join("")}${p === moi ? `<button class="ajout" data-a="ajout" data-v="${d}" aria-label="Ajouter une séance ${long(d)}">+</button>` : ""}</div>`;
    });
  }
  const visibles = toutes.filter((s) => s.d >= w && s.d <= L.plus(w, 6)).map((s) => L.etatSeance(B(), s));
  return out + `</div><div class="legende gris petit">${["attente", "refus"].filter((e) => visibles.includes(e)).map((e) => `<span>${caseHtml(e)}${MOTS[e]}</span>`).join("")}</div>`;
}

function pageJournal() {
  const l = L.vivants(B(), "s:").filter((s) => s.f && (filtre === "tous" || s.p === filtre)).sort((a, b) => b.d.localeCompare(a.d) || b.id.localeCompare(a.id));
  const sem = L.semainesFinies(B(), auj()).reverse(), o = L.autre(M.moi);
  const cel = (p, w) => { const b = L.bilan(B(), p, w); return `<td>${b.ok} / ${b.but}${b.attente ? ` (+${b.attente} à confirmer)` : ""}</td><td>${b.manque || "Aucun"}</td>`; };
  return `<h2>Perfs</h2><div class="choix">${[["tous", "Tous"], [M.moi, nom(M.moi)], [o, nom(o)]].map(([k, t]) => `<label><input type="radio" name="filtre" value="${k}" ${k === filtre ? "checked" : ""}><span>${h(t)}</span></label>`).join("")}</div>
    ${l.map((s) => `<button class="ligne ouvrir" style="width:100%" data-a="fiche" data-v="${h(s.id)}">${caseHtml(L.etatSeance(B(), s))}<div><b>${h(s.sport)}</b> <span class="gris petit">${h(nom(s.p))}, ${court(s.d)}, ${+s.dur || 0} min${nbFichiers(s.id) ? ", " + nbFichiers(s.id) : ""}</span>${s.perf ? `<p>${h(s.perf)}</p>` : ""}</div></button>`).join("") || '<p class="vide-txt">Coche une séance et note ta perf : elle apparaîtra ici.</p>'}
    <h2>Semaines terminées</h2>${sem.length ? `<div class="defile"><table><thead><tr><th>Semaine</th><th>${h(nom(M.moi))}</th><th>Gages</th><th>${h(nom(o))}</th><th>Gages</th></tr></thead><tbody>${sem.map((w) => `<tr><td>${numero(w)}</td>${cel(M.moi, w)}${cel(o, w)}</tr>`).join("")}</tbody></table></div>` : '<p class="vide-txt">Le bilan de chaque semaine arrive ici le dimanche à minuit.</p>'}${pageScore()}`;
}

function pageGages() {
  const dus = L.gages(B(), auj()), liste = L.vivants(B(), "w:");
  const droite = (g) => {
    const mien = g.p === M.moi;
    if (g.etat === "roue") return `<button class="btn plein" data-a="roue" data-v="${g.id}">Lancer la roue</button>`;
    if (g.etat === "attente") return mien ? '<span class="gris petit">À confirmer</span>' : reponses(g.id, B()["f:" + g.id].f);
    if (g.etat === "ok") return '<span class="gris petit">Fait</span>';
    return mien ? `<button class="btn" data-a="gagefait" data-v="${g.id}">C'est fait</button>` : '<span class="gris petit">Pas encore fait</span>';
  };
  return `<h2>Gages à faire</h2>${dus.map((g) => `<div class="ligne" style="flex-wrap:wrap"><div style="flex-basis:150px"><b>${g.texte ? h(g.texte) : "Gage à tirer"}</b><br><span class="gris petit">${h(nom(g.p))}, semaine ${numero(g.w)}${g.etat === "refus" ? ", refusé" : ""}</span></div>${droite(g)}</div>`).join("") || '<p class="vide-txt">Aucun gage. Chaque séance manquante le dimanche à minuit en ajoute un.</p>'}
    <h2>Dans la roue</h2>${liste.map((g) => `<div class="ligne"><div>${h(g.t)}</div><button class="lien" data-a="retirer" data-v="${h(g.id)}" aria-label="Retirer : ${h(g.t)}">Retirer</button></div>`).join("") || '<p class="vide-txt">La roue est vide. Ajoute au moins un gage.</p>'}
    <form class="ajouter" id="plusgage"><input name="t" required maxlength="80" placeholder="Nouveau gage" aria-label="Nouveau gage" autocomplete="off"><button class="btn plein">Ajouter</button></form>`;
}

function pageReglages() {
  const c = B().cfg, lance = L.lundi(auj()) > c.start, o = L.autre(M.moi);
  const invitation = `${location.origin}${location.pathname}#s=${M.lien}&p=${o}`;
  return `<div class="bloc"><form id="regler"><h2>Le défi</h2><div class="deux">
    <label class="champ"><span>Ton prénom</span><input name="moi" required maxlength="16" value="${h(nom(M.moi))}"></label>
    <label class="champ"><span>Prénom de ton pote</span><input name="lui" required maxlength="16" value="${h(nom(o))}"></label>
    <label class="champ"><span>Séances par semaine</span><input name="n" type="number" inputmode="numeric" min="1" max="7" required value="${+c.goals[c.goals.length - 1].n}"></label>
    <label class="champ"><span>Durée d'une séance (min)</span><input name="dur" type="number" inputmode="numeric" min="5" max="300" required value="${+c.dur}"></label></div>
    <p class="gris petit" style="margin-top:10px">${lance ? "Un nouveau nombre de séances compte à partir de lundi prochain." : "Tu peux encore changer le nombre de séances pour la semaine 1."}</p>
    <div class="actions" style="margin-top:14px"><button class="btn plein">Enregistrer</button></div></form>
    <h2>Partage</h2>${M.lien ? `<p>${reseau === "non" ? "Hors ligne. Tes changements partiront au retour du réseau." : reseau === "ok" ? "Le partage fonctionne." : "Connexion…"}</p>
      <div class="actions" style="margin-top:14px"><button class="btn" data-a="inviter" data-v="${h(invitation)}">Envoyer le lien à ${h(nom(o))}</button></div>`
    : `<p class="gris">Tout reste sur cet appareil pour l'instant.</p><form class="ajouter" id="relier"><input name="u" required placeholder="Adresse de partage Google" aria-label="Adresse de partage Google" autocomplete="off"><button class="btn plein">Relier</button></form>`}
    <details><summary>Changer de joueur sur cet appareil</summary><div class="choix">${["a", "b"].map((p) => `<label><input type="radio" name="moi" value="${p}" ${p === M.moi ? "checked" : ""}><span>${h(nom(p))}</span></label>`).join("")}</div></details></div>`;
}

/* ---------- fiche d'une séance ---------- */
const titre = (t) => `<div class="titre"><h2>${h(t)}</h2><button type="button" data-a="fermer" aria-label="Fermer">×</button></div>`;
let ouverte = null, ajoutMedia = false;
function ouvrirFiche(id, d, focus) {
  const s = id ? { id, ...B()["s:" + id] } : { id: null, p: M.moi, d, sport: "", dur: B().cfg.dur, plan: "", perf: "", f: 0 };
  const e = id ? L.etatSeance(B(), s) : "prevu";
  ouverte = s; ajoutMedia = false;
  if (s.p !== M.moi) {
    fiche.innerHTML = titre(`${nom(s.p)}, ${s.sport}`) + `<p class="gris">${long(s.d)}, ${+s.dur || 0} min. ${MOTS[e]}.</p>
      ${s.plan ? `<h2>Au programme</h2><p class="lu">${h(s.plan)}</p>` : ""}<h2>Perf</h2><p class="lu">${h(s.perf) || "Rien de noté"}</p>${zoneMedias(s)}${e === "attente" ? reponses(s.id, s.f) : ""}`;
  } else {
    const fige = e === "ok", futur = s.d > auj();
    fiche.innerHTML = `<form id="seance">${titre(id ? "Ma séance" : "Nouvelle séance")}<p class="gris petit">${id ? MOTS[e] : ""}${fige ? ` par ${h(nom(L.autre(M.moi)))}` : ""}</p>
      <fieldset ${fige ? "disabled" : ""}><label class="champ"><span>Sport</span><input name="sport" required maxlength="40" autocomplete="off" value="${h(s.sport)}"></label>
      <div class="deux"><label class="champ"><span>Jour</span><input type="date" name="d" required min="${B().cfg.start}" value="${h(s.d)}"></label>
      <label class="champ"><span>Durée (min)</span><input type="number" inputmode="numeric" name="dur" min="1" max="600" required value="${+s.dur}"></label></div></fieldset>
      ${s.f && !s.plan ? "" : `<label class="champ"><span>Au programme</span><textarea name="plan" maxlength="600">${h(s.plan)}</textarea></label>`}
      ${futur && !s.perf ? "" : `<label class="champ"><span>Ma perf</span><textarea id="perf" name="perf" maxlength="2500">${h(s.perf)}</textarea></label>`}
      ${zoneMedias(s)}
      <div class="actions">${id ? '<button type="button" class="btn" data-a="supprimer">Supprimer</button>' : ""}
      ${e === "attente" ? '<button type="button" class="btn" data-a="decocher">Décocher</button>' : ""}
      ${(e === "prevu" || e === "refus") && !futur ? '<button type="submit" class="btn" name="fait" value="1">Séance faite</button>' : ""}
      <button type="submit" class="btn plein">Enregistrer</button></div></form>`;
  }
  if (!fiche.open) fiche.showModal();
  dessinerMedias();
  if (focus) $("#perf")?.focus();
}
function enregistrer(form, fait) {
  const f = new FormData(form), s = B()["s:" + ouverte.id] || ouverte;
  const n = { p: M.moi, d: f.get("d") || s.d, sport: (f.get("sport") || "").trim() || s.sport, dur: +(f.get("dur") || s.dur), plan: (f.get("plan") ?? s.plan ?? "").trim(), perf: (f.get("perf") ?? s.perf ?? "").trim(), f: s.f || 0 };
  const futur = n.d > auj();
  if (fait) n.f = Date.now();
  if (futur) n.f = 0; // une séance déplacée dans le futur n'est plus faite
  fiche.close();
  vue = L.lundi(n.d);
  ecrire("s:" + (ouverte.id || nouvelId()), n);
  dire(fait && !futur ? `Fait. ${nom(L.autre(M.moi))} doit confirmer.` : "Enregistré");
}

/* ---------- roue ---------- */
function ouvrirRoue(id) {
  const l = L.vivants(B(), "w:"), g = L.gages(B(), auj()).find((x) => x.id === id);
  if (!l.length) return dire("Ajoute d'abord un gage dans la roue.");
  if (!g || g.texte) return;
  const n = l.length, pas = 360 / n, pt = (a, r) => [Math.sin(a * Math.PI / 180) * r, -Math.cos(a * Math.PI / 180) * r].map((x) => x.toFixed(2)).join(" ");
  const tons = ["#fff", "#000", "#8a8a8a"];
  const parts = l.map((x, i) => {
    const ton = n % 2 && i === n - 1 && n > 1 ? 2 : i % 2, t = x.t.length > 19 ? x.t.slice(0, 18) + "…" : x.t;
    const forme = n === 1 ? '<circle r="98" fill="#fff"/>' : `<path d="M0 0L${pt(i * pas, 98)}A98 98 0 0 1 ${pt((i + 1) * pas, 98)}Z" fill="${tons[ton]}" stroke="#555" stroke-width=".6"/>`;
    return forme + `<text transform="rotate(${(i + .5) * pas - 90})" x="92" dy=".35em" text-anchor="end" font-size="${n > 14 ? 5.5 : 7.4}" fill="${ton === 1 ? "#fff" : "#000"}">${h(t)}</text>`;
  }).join("");
  fiche.innerHTML = titre(`Gage pour ${nom(g.p)}`) + `<div class="roue"><svg viewBox="-100 -100 200 200" aria-hidden="true">${parts}<circle r="98" fill="none" stroke="#fff" stroke-width="1.6"/><circle r="7" fill="#000" stroke="#fff" stroke-width="1.6"/></svg></div>
    <p class="resultat" aria-live="polite"></p><div class="actions"><button type="button" class="btn plein" id="tourner">Tourner</button></div>`;
  fiche.showModal();
  $("#tourner").onclick = (ev) => {
    const b = ev.currentTarget, svg = fiche.querySelector("svg"), i = crypto.getRandomValues(new Uint32Array(1))[0] % n;
    b.disabled = true;
    svg.style.transform = `rotate(${360 * 7 - (i + .2 + Math.random() * .6) * pas}deg)`;
    if (!B()["g:" + id]) ecrire("g:" + id, { t: l[i].t }); // enregistré tout de suite : fermer ne permet pas de retenter
    setTimeout(() => {
      if (!b.isConnected) return;
      fiche.querySelector(".resultat").textContent = B()["g:" + id].t;
      b.disabled = false; b.textContent = "Fermer"; b.onclick = () => fiche.close();
    }, matchMedia("(prefers-reduced-motion: reduce)").matches ? 100 : 4700);
  };
}

/* ---------- actions ---------- */
const actions = {
  onglet: (v) => { onglet = v; vue = null; dessiner(); scrollTo(0, 0); },
  sem: (v) => { vue = L.plus(semaineVue(), +v); dessiner(); },
  moi: (v) => { M.moi = v; garder(); if (M.lien) history.replaceState(null, "", `#s=${M.lien}&p=${v}`); dessiner(); },
  resync: () => { reseau = ""; dessiner(); synchro(); },
  ajout: (v) => ouvrirFiche(null, v),
  fiche: (v) => ouvrirFiche(v),
  fermer: () => fiche.close(),
  cocher(v) {
    const s = { id: v, ...B()["s:" + v] }, e = L.etatSeance(B(), s);
    if (e === "attente" || e === "ok") return ouvrirFiche(v);
    if (s.d > auj()) return dire("Cette séance n'a pas encore eu lieu.");
    const { id, ...reste } = s;
    ecrire("s:" + v, { ...reste, f: Date.now() });
    ouvrirFiche(v, null, true); dire("Fait. Note ta perf.");
  },
  decocher() { const k = "s:" + ouverte.id; fiche.close(); ecrire(k, { ...B()[k], f: 0 }); },
  supprimer(v, b) {
    if (!b.dataset.sur) { b.dataset.sur = 1; b.textContent = "Supprimer pour de bon ?"; return; }
    fiche.close();
    for (const m of mediasDe(ouverte.id)) { ecrire("m:" + m.id, { x: 1 }); oublierMedia(m.id); }
    for (const [id, e] of envois) if (e.s === ouverte.id) annulerEnvoi(id);
    ecrire("s:" + ouverte.id, { x: 1 });
  },
  repondre(v, b) { if (fiche.open) fiche.close(); ecrire("c:" + v, { f: +b.dataset.f, ok: +b.dataset.ok }); dire(+b.dataset.ok ? "Confirmé" : "Refusé"); },
  roue: ouvrirRoue,
  gagefait: (v) => { ecrire("f:" + v, { f: Date.now() }); dire(`${nom(L.autre(M.moi))} doit confirmer.`); },
  retirer: (v) => ecrire("w:" + v, { x: 1 }),
  async inviter(v) {
    try { if (navigator.share) return await navigator.share({ title: "Défi sport", url: v }); } catch (e) { if (e.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(v); dire("Lien copié"); } catch { prompt("Copie ce lien :", v); }
  },
};
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-a]");
  if (b) actions[b.dataset.a](b.dataset.v, b);
});
document.addEventListener("change", (e) => {
  if (e.target.name === "filtre") { filtre = e.target.value; dessiner(); }
  if (e.target.name === "moi" && e.target.type === "radio") actions.moi(e.target.value);
});
document.addEventListener("submit", (e) => {
  e.preventDefault();
  const form = e.target, f = new FormData(form), t = (k) => String(f.get(k) || "").trim();
  document.activeElement?.blur();
  if (form.id === "creer") {
    if (!t("a") || !t("b")) return dire("Il manque un prénom.");
    const start = L.prochainDepart(auj());
    M.moi = "a";
    GAGES_DEPART.forEach((g, i) => { const k = "w:d" + i; B()[k] = { t: g, u: Date.now() }; M.dirty.push(k); });
    ecrire("cfg", { noms: { a: t("a"), b: t("b") }, start, goals: [{ w: start, n: +t("n") }], dur: +t("dur") });
  }
  if (form.id === "regler") {
    if (!t("moi") || !t("lui")) return dire("Il manque un prénom.");
    const c = B().cfg, n = +t("n"), dernier = c.goals[c.goals.length - 1].n;
    ecrire("cfg", { ...c, noms: { [M.moi]: t("moi"), [L.autre(M.moi)]: t("lui") }, dur: +t("dur"), goals: n === dernier ? c.goals : L.changerObjectif(c, n, auj()) });
    dire("Enregistré");
  }
  if (form.id === "relier") {
    const m = t("u").match(/\/macros\/s\/([\w-]+)\/exec/);
    if (!m) return dire("L'adresse doit finir par /exec.");
    M.lien = m[1]; M.rev = 0; M.dirty = Object.keys(B()); garder();
    history.replaceState(null, "", `#s=${M.lien}&p=${M.moi}`);
    dessiner(); synchro();
  }
  if (form.id === "plusgage" && t("t")) ecrire("w:" + nouvelId(), { t: t("t") });
  if (form.id === "seance") enregistrer(form, e.submitter?.name === "fait");
});

// Sur iPhone, l'icône d'accueil doit garder le lien complet : pas de manifeste.
if (!/iPhone|iPad/.test(navigator.userAgent)) document.head.insertAdjacentHTML("beforeend", '<link rel="manifest" href="manifest.webmanifest">');
if ("serviceWorker" in navigator && location.hostname !== "localhost") navigator.serviceWorker.register("sw.js");
addEventListener("DOMContentLoaded", () => { dessiner(); synchro(); }); // après medias.js
