// Règles du défi, sans affichage (testées par test/regles.js).
(function (racine) {
  const p2 = (n) => String(n).padStart(2, "0");
  const iso = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  const jour = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const plus = (s, n) => { const d = jour(s); d.setDate(d.getDate() + n); return iso(d); };
  const lundi = (s) => plus(s, -((jour(s).getDay() + 6) % 7));
  const prochainDepart = (auj) => (lundi(auj) === auj ? auj : plus(lundi(auj), 7));
  const autre = (p) => (p === "a" ? "b" : "a");

  // base : { clé: valeur }. cfg, s:<id> séance, w:<id> gage de la liste,
  // g:<case> gage tiré, f:<case> gage annoncé fait, c:<id ou case> réponse de l'autre
  const vivants = (base, prefixe) => Object.keys(base)
    .filter((k) => k.startsWith(prefixe) && !base[k].x)
    .map((k) => ({ id: k.slice(prefixe.length), ...base[k] }));

  function etat(base, id, f) {
    if (!f) return "prevu";
    const c = base["c:" + id];
    if (!c || c.f !== f) return "attente";
    return c.ok ? "ok" : "refus";
  }
  const etatSeance = (base, s) => etat(base, s.id, s.f);
  const etatGage = (base, g) => etat(base, g.id, (base["f:" + g.id] || {}).f);

  function objectif(cfg, semaine) {
    let n = cfg.goals[0].n;
    for (const g of cfg.goals) if (g.w <= semaine) n = g.n;
    return n;
  }
  // Un nouvel objectif ne change jamais une semaine déjà lancée, sauf la première.
  function changerObjectif(cfg, n, auj) {
    const cette = lundi(auj);
    const w = cette <= cfg.start ? cfg.start : plus(cette, 7);
    return [...cfg.goals.filter((g) => g.w < w), { w, n }];
  }

  function bilan(base, p, semaine) {
    const fin = plus(semaine, 6);
    const r = { ok: 0, attente: 0, but: objectif(base.cfg, semaine) };
    for (const s of vivants(base, "s:")) {
      if (s.p !== p || s.d < semaine || s.d > fin) continue;
      const e = etatSeance(base, s);
      if (e === "ok") r.ok++;
      else if (e === "attente") r.attente++;
    }
    // Une séance en attente ne donne pas de gage : c'est à l'autre de répondre.
    r.manque = Math.max(0, r.but - r.ok - r.attente);
    return r;
  }
  function semainesFinies(base, auj) {
    const l = [];
    for (let w = base.cfg.start; w < lundi(auj); w = plus(w, 7)) l.push(w);
    return l;
  }
  function gages(base, auj) {
    const l = [];
    for (const w of semainesFinies(base, auj)) for (const p of ["a", "b"]) {
      const { manque } = bilan(base, p, w);
      for (let i = 1; i <= manque; i++) {
        const g = { id: `${w}.${p}.${i}`, w, p, i };
        const t = base["g:" + g.id];
        g.texte = t ? t.t : null;
        g.etat = t ? etatGage(base, g) : "roue";
        l.push(g);
      }
    }
    return l.reverse();
  }
  function score(base, p) {
    return vivants(base, "s:").filter((s) => s.p === p && s.d >= base.cfg.start && etatSeance(base, s) === "ok").length;
  }
  function serie(base, p, auj) {
    const cette = lundi(auj);
    let n = 0;
    if (cette >= base.cfg.start) { const b = bilan(base, p, cette); if (b.ok >= b.but) n++; }
    for (const w of semainesFinies(base, auj).reverse()) {
      if (bilan(base, p, w).manque) break;
      n++;
    }
    return n;
  }
  const api = { iso, jour, plus, lundi, prochainDepart, autre, vivants, etatSeance, etatGage, objectif, changerObjectif, bilan, semainesFinies, gages, score, serie };
  if (typeof module !== "undefined") module.exports = api; else racine.L = api;
})(this);
