const a = require("assert"), L = require("../logique.js");
a.equal(L.lundi("2026-12-13"), "2026-12-07");
a.equal(L.prochainDepart("2026-12-13"), "2026-12-14");
a.equal(L.prochainDepart("2026-12-14"), "2026-12-14");
a.equal(L.plus("2027-03-27", 2), "2027-03-29"); // heure d'été
const b = { cfg: { start: "2026-12-14", goals: [{ w: "2026-12-14", n: 3 }] } };
const s = (id, p, d, f, ok) => { b["s:" + id] = { p, d, f }; if (ok !== undefined) b["c:" + id] = { f, ok }; };
s("1", "a", "2026-12-14", 1, 1); s("2", "a", "2026-12-16", 1, 1); s("3", "a", "2026-12-20", 1, 1);
s("4", "b", "2026-12-15", 1, 1); s("5", "b", "2026-12-16", 1); s("6", "b", "2026-12-17", 1, 0); s("7", "b", "2026-12-18", 0);
a.equal(L.gages(b, "2026-12-20").length, 0); // semaine pas finie
let g = L.gages(b, "2026-12-21");
a.equal(g.length, 1); a.equal(g[0].p, "b"); a.equal(g[0].etat, "roue");
b["g:" + g[0].id] = { t: "x" }; a.equal(L.gages(b, "2026-12-21")[0].etat, "prevu");
b["f:" + g[0].id] = { f: 9 }; a.equal(L.gages(b, "2026-12-21")[0].etat, "attente");
b["c:" + g[0].id] = { f: 9, ok: 1 }; a.equal(L.gages(b, "2026-12-21")[0].etat, "ok");
a.equal(L.score(b, "a"), 3); a.equal(L.score(b, "b"), 1);
a.equal(L.serie(b, "a", "2026-12-21"), 1); a.equal(L.serie(b, "b", "2026-12-21"), 0);
a.equal(L.gages(b, "2026-12-28").length, 7); // semaine 2 vide : 3 chacun
b["s:1"].f = 2; a.equal(L.etatSeance(b, { id: "1", f: 2 }), "attente"); // recochée : à reconfirmer
a.deepEqual(L.changerObjectif(b.cfg, 4, "2026-12-13"), [{ w: "2026-12-14", n: 4 }]);
const c = { ...b.cfg, goals: L.changerObjectif(b.cfg, 4, "2026-12-23") };
a.equal(L.objectif(c, "2026-12-21"), 3); a.equal(L.objectif(c, "2026-12-28"), 4);
console.log("règles OK");
