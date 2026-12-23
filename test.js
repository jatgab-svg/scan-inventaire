// Tests de la logique — exécution : node test.js (aucune dépendance).
// Les fichiers testés sont exactement ceux chargés par les pages.
"use strict";

process.env.TZ = "Europe/Paris"; // les horodatages attendus sont à l'heure française

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { execFileSync } = require("child_process");

const CSP = require("./csp.js");
const lire = function (f) { return fs.readFileSync(path.join(__dirname, f), "utf8"); };
const NOMS = ["isValidEan13", "lireEmplacement", "estJourValide", "pourNomFichier", "versCsv", "etatVide", "lireEtat",
  "actualiserDate", "cleLigne", "somme", "emplacementsComptes", "analyserCode", "traiterCode", "annulerDernierScan",
  "modifierLigne", "supprimerLigne", "genererIdTerminal", "genererIdSession", "lireIdTerminal", "horodatageIso", "fichierExport", "toucheQuantite", "nomExport", "contenuExport", "noterExport"];
const L = vm.runInNewContext(lire("js/commun.js") + "\n" + lire("js/scan-logique.js") + "\n;({ " + NOMS.join(", ") + " });", {});

let total = 0;
let echecs = 0;
function test(nom, fn) {
  total++;
  try { fn(); console.log("  ok    " + nom); }
  catch (err) { echecs++; console.log("  ÉCHEC " + nom + "\n        " + err.message); }
}
function egal(obtenu, attendu) {
  const o = JSON.stringify(obtenu);
  const a = JSON.stringify(attendu);
  if (o !== a) throw new Error("attendu " + a + ", obtenu " + o);
}
// EAN fictif valide : 200 + n sur 9 chiffres + clé
function ean(n) {
  const base = "200" + String(n).padStart(9, "0");
  for (let c = 0; c < 10; c++) if (L.isValidEan13(base + c)) return base + c;
}
function le(a, m, j, h, mn) { return new Date(a, m - 1, j, h === undefined ? 10 : h, mn || 0); }
function etatEn(emplacement) {
  const e = L.etatVide(le(2026, 12, 23), "SABCDEFG");
  if (emplacement) L.traiterCode(e, emplacement, 1);
  return e;
}
const A = ean(1), B = ean(2);

console.log("EAN et emplacements");
test("EAN fictif valide", function () { egal(L.isValidEan13(A), true); });
test("clé fausse refusée", function () { egal(L.isValidEan13(A.slice(0, 12) + (Number(A[12]) + 1) % 10), false); });
test("12 et 14 chiffres refusés", function () { egal([L.isValidEan13(A.slice(1)), L.isValidEan13(A + "0")], [false, false]); });
[["I012", "I012"], ["X", "X"], ["y01", "Y01"], [" i 012 ", "I012"], ["E-I012", "I012"], ["E005", "E005"], ["E-E005", "E005"],
  ["ABCDEFGHIJ", "ABCDEFGHIJ"], ["ABCDEFGHIJK", null], ["1A", null], ["BRESTI-34845", null], ["", null], ["E-", null]].forEach(function (c) {
  test("emplacement « " + c[0] + " » → " + c[1], function () { egal(L.lireEmplacement(c[0]), c[1]); });
});
test("un EAN n'est jamais un emplacement", function () { egal(L.analyserCode(A).type, "ean"); });

console.log("Scan");
test("article refusé sans emplacement", function () {
  const e = etatEn(null);
  egal(L.traiterCode(e, A, 1).resultat, "sans-emplacement");
  egal(e.lignes.length, 0);
});
test("deux scans s'additionnent sur la même ligne", function () {
  const e = etatEn("I012");
  L.traiterCode(e, A, 1);
  const r = L.traiterCode(e, A, 1);
  egal([r.resultat, r.cumul, e.lignes.length], ["ok", 2, 1]);
});
test("retenu = trouvé par défaut", function () {
  const e = etatEn("I012");
  egal(L.traiterCode(e, A, 1).ligne, { trouve: "I012", retenu: "I012", ean: A, choix: "1", quantite: 1 });
});
test("quantité de carton", function () { egal(L.traiterCode(etatEn("I012"), A, 24).cumul, 24); });
test("un choix différent fait une autre ligne", function () {
  const e = etatEn("I012");
  L.traiterCode(e, A, 1);
  e.choix = "S";
  const r = L.traiterCode(e, A, 1);
  egal([r.cumul, r.totalArticle, e.lignes.length], [1, 2, 2]);
});
test("le choix reste quand on change d'emplacement", function () {
  const e = etatEn("I012");
  e.choix = "2";
  L.traiterCode(e, "J003", 1);
  egal([e.choix, e.emplacement], ["2", "J003"]);
});
test("code invalide : rien n'est ajouté", function () {
  const e = etatEn("I012");
  egal([L.traiterCode(e, "1234567890123", 1).resultat, L.traiterCode(e, "BRESTI-34845", 1).resultat, e.lignes.length, e.emplacement],
    ["invalide", "invalide", 0, "I012"]);
});
test("emplacements comptés triés, avec totaux", function () {
  const e = etatEn("J003");
  L.traiterCode(e, A, 2); L.traiterCode(e, B, 1); L.traiterCode(e, "I012", 1); L.traiterCode(e, A, 5);
  egal(L.emplacementsComptes(e), [{ code: "I012", total: 5, lignes: 1 }, { code: "J003", total: 3, lignes: 2 }]);
});

console.log("Corrections");
test("annuler retire la quantité du dernier scan, puis du précédent", function () {
  const e = etatEn("I012");
  L.traiterCode(e, A, 1); L.traiterCode(e, A, 12);
  L.annulerDernierScan(e);
  egal(L.somme(e.lignes), 1);
  L.annulerDernierScan(e);
  egal([e.lignes.length, L.annulerDernierScan(e)], [0, null]);
});
test("annuler vise l'emplacement du dernier scan, même après en avoir changé", function () {
  const e = etatEn("I012");
  L.traiterCode(e, A, 1); L.traiterCode(e, "J003", 1);
  egal(L.annulerDernierScan(e).trouve, "I012");
});
test("modifier la quantité", function () {
  const e = etatEn("I012");
  const l = L.traiterCode(e, A, 1).ligne;
  L.modifierLigne(e, L.cleLigne(l), 7, "1");
  egal([e.lignes[0].quantite, e.annulables.length], [7, 0]);
});
test("changer le choix regroupe avec la ligne existante", function () {
  const e = etatEn("I012");
  const cle = L.cleLigne(L.traiterCode(e, A, 3).ligne);
  e.choix = "2"; L.traiterCode(e, A, 4);
  const r = L.modifierLigne(e, cle, 3, "2");
  egal([r.regroupee, e.lignes.length, e.lignes[0].quantite, e.lignes[0].choix], [true, 1, 7, "2"]);
});
test("quantité 0 ou trop grande refusée", function () {
  const e = etatEn("I012");
  const cle = L.cleLigne(L.traiterCode(e, A, 1).ligne);
  egal([L.modifierLigne(e, cle, 0, "1"), L.modifierLigne(e, cle, 10000, "1")], [null, null]);
});
test("supprimer une ligne", function () {
  const e = etatEn("I012");
  egal([L.supprimerLigne(e, L.cleLigne(L.traiterCode(e, A, 1).ligne)), e.lignes.length], [true, 0]);
});
test("pavé numérique : 1 puis 2 donne 12, jamais 0, plafond 9999", function () {
  let q = L.toucheQuantite(1, "1", true);
  q = L.toucheQuantite(q.valeur, "2", q.neuve);
  egal(q.valeur, 12);
  egal(L.toucheQuantite(12, "←", false).valeur, 1);
  egal(L.toucheQuantite(1, "0", true).valeur, 1);
  egal(L.toucheQuantite(9999, "9", false).valeur, 9999);
  egal(L.toucheQuantite(12, "C", false), { valeur: 1, neuve: true });
});

console.log("Sauvegarde");
test("un état relu est identique", function () {
  const e = etatEn("I012");
  L.traiterCode(e, A, 3);
  egal(L.lireEtat(JSON.stringify(e), le(2026, 12, 23)), e);
});
test("état d'avant les sessions : comptages gardés, identifiant ajouté", function () {
  const e = etatEn("I012");
  L.traiterCode(e, A, 3);
  delete e.idSession;
  const lu = L.lireEtat(JSON.stringify(e), le(2026, 12, 23), "SNEUVE22");
  egal([lu.idSession, L.somme(lu.lignes)], ["SNEUVE22", 3]);
});
test("un identifiant de session existant n'est jamais remplacé", function () {
  egal(L.lireEtat(JSON.stringify(etatEn("I012")), le(2026, 12, 23), "SNEUVE22").idSession, "SABCDEFG");
});
test("état illisible → null", function () { egal([L.lireEtat("{", le(2026, 1, 1)), L.lireEtat("{}", le(2026, 1, 1))], [null, null]); });
test("la date suit le jour tant que rien n'est compté, puis se fige", function () {
  const e = etatEn("I012");
  L.actualiserDate(e, le(2026, 12, 24));
  egal(e.date, "2026-12-24");
  L.traiterCode(e, A, 1);
  L.actualiserDate(e, le(2026, 12, 25));
  egal(e.date, "2026-12-24");
});
test("date choisie à la main conservée", function () {
  const e = etatEn(null);
  e.date = "2026-12-31"; e.dateChoisie = true;
  egal(L.actualiserDate(e, le(2027, 1, 2)).date, "2026-12-31");
});
test("31/02 refusé", function () { egal([L.estJourValide("2026-02-31"), L.estJourValide(""), L.estJourValide("2026-12-23")], [false, false, true]); });

console.log("Identifiants");
test("session : 8 caractères, commence par une lettre", function () {
  egal([L.genererIdSession([0, 1, 2, 11, 4, 5, 6]), /^S[2-9A-HJ-NP-Z]{7}$/.test(L.genererIdSession([255, 128, 77, 31, 32, 64, 9]))], ["S234D678", true]);
});
test("terminal : TC22- et 4 signes", function () {
  egal(L.genererIdTerminal([0, 31, 32, 255]), "TC22-2Z2Z");
  egal(L.lireIdTerminal(L.genererIdTerminal([7, 90, 200, 13])) !== null, true);
});
[["tc22-1", "TC22-1"], [" TC22 2 ", "TC22-2"], ["RESERVE", "RESERVE"], ["", null], ["-1", null], ["TC22;1", null], ["TC22_1", null],
  ["A".repeat(21), null]].forEach(function (c) {
  test("nom « " + c[0] + " » → " + c[1], function () { egal(L.lireIdTerminal(c[0]), c[1]); });
});
test("horodatage ISO, heure d'hiver et heure d'été", function () {
  egal([L.horodatageIso(le(2026, 12, 23, 16, 42)), L.horodatageIso(le(2026, 7, 1, 9, 5))],
    ["2026-12-23T16:42:00+01:00", "2026-07-01T09:05:00+02:00"]);
});

console.log("Export");
test("nom du fichier", function () {
  egal(L.nomExport("TC22-7F3A", "Zoé / Équipe 2", le(2026, 12, 23, 9, 5)), "inventaire_TC22-7F3A_Zoe_Equipe_2_2026-12-23_09h05.csv");
});
test("contenu exact, trié, BOM et CRLF", function () {
  const e = etatEn("J003");
  e.compteurs = "Zoé ; Tom";
  const t = "TC22-1;SABCDEFG;2026-12-23T16:42:00+01:00;";
  L.traiterCode(e, B, 2); e.choix = "2"; L.traiterCode(e, B, 1); L.traiterCode(e, "I012", 1); L.traiterCode(e, A, 1);
  egal(L.contenuExport(e, "TC22-1", le(2026, 12, 23, 16, 42)), "\ufeffid_terminal;id_session;horodatage_export;emplacement_trouve;emplacement_retenu;ean;choix;quantite;compteurs;date_inventaire\r\n" +
    t + "I012;I012;" + A + ";2;1;\"Zoé ; Tom\";2026-12-23\r\n" +
    t + "J003;J003;" + B + ";1;2;\"Zoé ; Tom\";2026-12-23\r\n" +
    t + "J003;J003;" + B + ";2;1;\"Zoé ; Tom\";2026-12-23\r\n");
});
test("nom et contenu du fichier portent la même heure", function () {
  const e = etatEn("I012");
  e.compteurs = "Zoé";
  L.traiterCode(e, A, 1);
  const f = L.fichierExport(e, "TC22-1", le(2026, 12, 23, 16, 42));
  egal([f.nom, f.contenu.includes("\r\nTC22-1;SABCDEFG;2026-12-23T16:42:00+01:00;I012;")], ["inventaire_TC22-1_Zoe_2026-12-23_16h42.csv", true]);
});
test("modifié / exporté", function () {
  const e = etatEn("I012");
  L.traiterCode(e, A, 1);
  egal(e.modifie, true);
  L.noterExport(e, le(2026, 12, 23));
  egal(e.modifie, false);
});

console.log("Dépôt");
test("les pages ne chargent rien d'extérieur, sauf cdn.jsdelivr.net", function () {
  fs.readdirSync(__dirname).filter(function (f) { return f.endsWith(".html"); }).forEach(function (f) {
    (lire(f).match(/(?:src|href)="(?:https?:)?\/\/[^"]+/g) || []).forEach(function (u) {
      if (!u.includes("//cdn.jsdelivr.net/")) throw new Error(f + " : " + u);
    });
    // Seules les pages PC pourront charger des librairies, et seulement depuis jsDelivr.
    const attendue = CSP[f === "index.html" || f === "scan.html" ? "sansLibrairie" : "avecLibrairies"];
    if (!lire(f).includes('<meta http-equiv="Content-Security-Policy" content="' + attendue + '">')) {
      throw new Error(f + " : politique de sécurité absente ou différente de celle de csp.js");
    }
  });
});
test("scan.html ne charge aucune librairie", function () { egal(/https?:\/\//.test(lire("scan.html")), false); });
test("aucun fichier de données suivi par git hors de /exemples", function () {
  const suivis = execFileSync("git", ["ls-files"], { cwd: __dirname, encoding: "utf8" }).split("\n");
  egal(suivis.filter(function (f) { return /(\.csv|\.xlsx?|\.xls[mb]|referentiel_tc22.*\.json)$/i.test(f) && !f.startsWith("exemples/"); }), []);
});
test("manifeste : identifiant distinct de scan-departs, icônes aux bonnes dimensions", function () {
  const m = JSON.parse(lire("manifest.json"));
  egal([m.id, m.start_url], ["/scan-inventaire/", "./scan.html"]);
  m.icons.forEach(function (i) {
    const png = fs.readFileSync(path.join(__dirname, i.src));
    egal(png.readUInt32BE(16) + "x" + png.readUInt32BE(20), i.sizes);
  });
});

console.log("\n" + (total - echecs) + " / " + total + " tests réussis");
process.exit(echecs ? 1 : 0);
