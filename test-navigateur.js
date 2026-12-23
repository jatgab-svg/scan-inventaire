// Tests de l'écran Scan dans Chromium, au format du TC22 — exécution : npm run test:navigateur
// Le scanner est simulé comme DataWedge : frappe du code puis Entrée, sans toucher au champ.
"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const CSP = require("./csp.js");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".png": "image/png" };
const CAPTURES = process.env.CAPTURES || null; // dossier de captures d'écran, facultatif

let total = 0;
let echecs = 0;
function verifier(nom, obtenu, attendu) {
  total++;
  const o = JSON.stringify(obtenu);
  const a = JSON.stringify(attendu);
  if (o === a) console.log("  ok    " + nom);
  else { echecs++; console.log("  ÉCHEC " + nom + "\n        attendu " + a + "\n        obtenu  " + o); }
}

function ean(n) {
  const base = "200" + String(n).padStart(9, "0");
  let s = 0;
  for (let i = 0; i < 12; i++) s += Number(base[i]) * (i % 2 === 0 ? 1 : 3);
  return base + (10 - (s % 10)) % 10;
}
const A = ean(101), B = ean(102);

(async function () {
  const serveur = http.createServer(function (req, res) {
    const csp = req.url.match(/^\/essai-csp\/(\w+)$/); // page fictive portant une des politiques de csp.js
    if (csp) {
      res.writeHead(200, { "Content-Type": TYPES[".html"] });
      res.end('<!DOCTYPE html><meta http-equiv="Content-Security-Policy" content="' + CSP[csp[1]] + '"><title>essai</title>');
      return;
    }
    const f = path.join(__dirname, path.normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^\/$/, "/index.html"));
    if (!f.startsWith(__dirname) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" });
    res.end(fs.readFileSync(f));
  });
  await new Promise(function (r) { serveur.listen(0, "127.0.0.1", r); });
  const base = "http://127.0.0.1:" + serveur.address().port + "/";

  const options = {};
  if (process.env.CHROMIUM) options.executablePath = process.env.CHROMIUM;
  const navigateur = await chromium.launch(options);
  const contexte = await navigateur.newContext({
    viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, acceptDownloads: true, locale: "fr-FR",
  });
  // Partage Android simulé
  await contexte.addInitScript(function () {
    window.__partages = [];
    window.__refusPartage = null;
    Object.defineProperty(Navigator.prototype, "canShare", { configurable: true, value: function () { return true; } });
    Object.defineProperty(Navigator.prototype, "share", { configurable: true, value: async function (d) {
      if (window.__refusPartage) throw new DOMException("x", window.__refusPartage);
      window.__partages.push({ cles: Object.keys(d), nom: d.files[0].name, type: d.files[0].type, octets: Array.from(new Uint8Array(await d.files[0].arrayBuffer())) });
    } });
  });
  const page = await contexte.newPage();
  const erreurs = [];
  page.on("pageerror", function (e) { erreurs.push(e.message); });
  page.on("console", function (m) { if (m.type() === "error" || m.type() === "warning") erreurs.push(m.text()); });
  const requetes = [];
  page.on("request", function (r) { requetes.push(r.url()); });

  const texte = function (s) { return page.locator(s).innerText(); };
  const scanner = async function (code) { await page.keyboard.type(code); await page.keyboard.press("Enter"); };
  const pause = function (ms) { return page.waitForTimeout(ms || 150); };
  const capture = async function (nom) { if (CAPTURES) { await pause(900); await page.screenshot({ path: path.join(CAPTURES, nom + ".png") }); } };
  const tap = async function (s) { await page.locator(s).tap(); await pause(); };
  const lignes = function () {
    return page.locator("#liste li button").evaluateAll(function (bs) {
      return bs.map(function (b) { return b.dataset.cle + "=" + b.querySelector(".nb").textContent; });
    });
  };

  await page.goto(base);
  await page.locator('a[href="scan.html"]').tap();
  await page.waitForSelector("#btn-emplacement");
  await capture("1-liste-vide");

  console.log("Emplacement");
  await scanner(A);
  verifier("article refusé sans emplacement", await texte("#msg-liste span >> nth=0"), "Indiquez d'abord l'emplacement");
  await tap("#btn-emplacement");
  verifier("le champ de saisie a le focus", await page.evaluate(function () { return document.activeElement.id; }), "emp-saisie");
  await scanner(A);
  await pause();
  verifier("article scanné dans la fenêtre : refusé et retiré du champ", [await texte("#emp-erreur"), await page.inputValue("#emp-saisie")],
    ["Scan non compté : fermez d'abord cette fenêtre.", ""]);
  await page.fill("#emp-saisie", "12");
  await tap("#emp-ok");
  verifier("saisie incorrecte refusée", await page.locator("#dlg-emplacement").evaluate(function (d) { return d.open; }), true);
  await page.fill("#emp-saisie", "i 012");
  await page.keyboard.press("Enter");
  await pause();
  verifier("saisie au clavier normalisée", await texte("#emplacement"), "I012");

  console.log("Scan");
  verifier("le champ de scan a le focus", await page.evaluate(function () { return document.activeElement.id; }), "scan");
  await scanner(A);
  await scanner(A);
  verifier("cumul", await texte("#msg-scan span >> nth=0"), "✓ +1 — cumul ici : 2");
  await capture("2-scan-ok");
  await scanner("2001234567890");
  verifier("code invalide refusé, rien d'ajouté", [await texte("#msg-scan span >> nth=0"), await lignes()],
    ["Code-barres invalide", ["I012|I012|" + A + "|1=2"]]);
  await capture("3-erreur");

  console.log("Quantité et choix");
  await tap("#btn-quantite");
  await page.locator("#pave-touches button", { hasText: /^1$/ }).tap();
  await page.locator("#pave-touches button", { hasText: /^2$/ }).tap();
  await capture("4-pave");
  await pause();
  await scanner(B);
  verifier("scan pavé ouvert : quantité 12 appliquée puis remise à 1", [(await lignes())[0], await texte("#quantite"), await page.locator("#pave-quantite").isVisible()],
    ["I012|I012|" + B + "|1=12", "1", false]);
  await tap('#choix button[data-choix="2"]');
  await scanner(B);
  await scanner(B);
  verifier("choix 2 maintenu, bandeau affiché", [(await texte("#bandeau-choix")).toLowerCase(), (await lignes())[0]], ["choix 2", "I012|I012|" + B + "|2=2"]);
  await capture("5-choix-2");
  verifier("la liste garde une hauteur utile", (await page.locator("#liste").boundingBox()).height > 120, true);
  await scanner("E-J003");
  verifier("étiquette scannée : change d'emplacement", [await texte("#emplacement"), await lignes()], ["J003", []]);
  await tap('#choix button[data-choix="S"]');
  await scanner(A);
  verifier("totaux", [await texte("#total-ici"), await texte("#total-tout")], ["1", "17"]);

  console.log("Nom du terminal et session");
  const session = function () { return page.evaluate(function () { return JSON.parse(localStorage.getItem("scan-inventaire-comptage-v1")).idSession; }); };
  const sessionInitiale = await session();
  verifier("session créée au premier lancement", /^S[2-9A-HJ-NP-Z]{7}$/.test(sessionInitiale), true);
  const idInitial = await page.evaluate(function () { return localStorage.getItem("scan-inventaire-terminal"); });
  verifier("créé au premier lancement", /^TC22-[2-9A-HJ-NP-Z]{4}$/.test(idInitial), true);
  verifier("affiché pendant le scan", await texte("#btn-changer .intitule"), "Emplacement ✎ · " + idInitial);

  console.log("Persistance");
  await page.reload();
  await pause(300);
  verifier("rechargement : emplacement, choix et lignes conservés", [await texte("#emplacement"), (await texte("#bandeau-choix")).toLowerCase(), await lignes()],
    ["J003", "choix s", ["J003|J003|" + A + "|S=1"]]);
  await scanner(A);
  verifier("on scanne aussitôt après", await texte("#total-ici"), "2");

  console.log("Corrections");
  await tap("#btn-annuler");
  verifier("annuler le dernier scan", await texte("#total-ici"), "1");
  await page.locator("#liste button").first().tap();
  await pause();
  await scanner(B);
  verifier("scan pendant une fenêtre : refusé avec message", [await texte("#dlg-ligne .erreur-saisie"), await page.locator("#lig-quantite").innerText()],
    ["Scan non compté : fermez d'abord cette fenêtre.", "1"]);
  await capture("6-correction");
  await page.locator("#lig-touches button", { hasText: /^5$/ }).tap();
  await page.locator('#lig-choix button[data-choix="1"]').tap();
  await page.locator('#dlg-ligne button[value="ok"]').tap();
  await pause();
  verifier("quantité et choix modifiés", await lignes(), ["J003|J003|" + A + "|1=5"]);
  await page.goBack();
  await pause(300);
  verifier("touche Retour : liste des emplacements", await page.locator("#liste-emplacements .carte-emplacement").allInnerTexts().then(function (t) {
    return t.map(function (x) { return x.replace(/\s+/g, " "); }); }), ["I012 3 lignes 16", "J003 1 ligne 5"]);
  await capture("7-liste");
  await page.locator(".carte-emplacement").nth(1).tap();
  await pause();
  await page.locator("#liste button").first().tap();
  await page.locator('#dlg-ligne button[value="supprimer"]').tap();
  await pause();
  await page.locator("#conf-ok").tap();
  await pause();
  verifier("ligne supprimée après confirmation", await lignes(), []);
  await tap("#btn-retour");

  console.log("Renommer le terminal");
  verifier("terminal et session inchangés après rechargement", [await texte("#btn-terminal .id-terminal"), await session()], [idInitial, sessionInitiale]);
  await tap("#btn-terminal");
  await page.fill("#ter-saisie", "TC22;1");
  await tap("#ter-ok");
  verifier("nom incorrect refusé", await page.locator("#ter-erreur").isVisible(), true);
  await page.fill("#ter-saisie", "tc22 1");
  await scanner(A);
  verifier("scan retiré du champ", [await page.inputValue("#ter-saisie"), await page.locator("#dlg-terminal").evaluate(function (d) { return d.open; })], ["tc22 1", true]);
  await capture("11-terminal");
  await tap("#ter-ok");
  verifier("renommé", await texte("#btn-terminal .id-terminal"), "TC22-1");

  console.log("Export");
  await tap("#btn-export");
  verifier("compteurs exigés à l'export", await texte("#inf-erreur"), "Indiquez le ou les compteurs avant d'exporter.");
  await page.fill("#inf-compteurs", "Zoé, Tom");
  await capture("8-compteurs");
  await tap("#inf-ok");
  await capture("9-export");
  await page.evaluate(function () { window.__refusPartage = "AbortError"; });
  await tap("#exp-envoyer");
  verifier("partage abandonné : la fenêtre reste ouverte", await page.locator("#dlg-export").evaluate(function (d) { return d.open; }), true);
  await page.evaluate(function () { window.__refusPartage = null; });
  await tap("#exp-envoyer");
  const p = (await page.evaluate(function () { return window.__partages; }))[0];
  const jour = await page.evaluate(function () { return localDayKey(new Date()); });
  const sansHeure = function (t) { // chaque export a son propre horodatage
    return t.replace(/;\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d:\d\d;/g, ";<ISO>;");
  };
  const contenu = Buffer.from(p.octets).toString("utf8");
  verifier("partage : le fichier seul", [p.cles, p.type, /^inventaire_TC22-1_Zoe_Tom_\d{4}-\d\d-\d\d_\d\dh\d\d\.csv$/.test(p.nom)], [["files"], "text/csv", true]);
  verifier("contenu exporté", sansHeure(contenu), "\ufeffid_terminal;id_session;horodatage_export;emplacement_trouve;emplacement_retenu;ean;choix;quantite;compteurs;date_inventaire\r\n" +
    ["I012;I012;" + A + ";1;2", "I012;I012;" + B + ";1;12", "I012;I012;" + B + ";2;2"].map(function (l) { return "TC22-1;" + sessionInitiale + ";<ISO>;" + l + ";Zoé, Tom;" + jour + "\r\n"; }).join(""));
  await tap("#btn-export");
  const [telechargement] = await Promise.all([page.waitForEvent("download"), page.locator("#exp-telecharger").tap()]);
  verifier("téléchargement : même contenu", sansHeure(fs.readFileSync(await telechargement.path(), "utf8")), sansHeure(contenu));
  await pause();
  await tap("#btn-terminal");
  await page.fill("#ter-saisie", "TC22-9");
  await tap("#ter-ok");
  verifier("renommer après un export : sans conséquence", [await texte("#btn-terminal .id-terminal"), await session(), (await texte("#infos-export")).startsWith("✓ Exporté")],
    ["TC22-9", sessionInitiale, true]);

  console.log("Deux onglets et nouvel inventaire");
  const autre = await contexte.newPage();
  await autre.goto(base + "scan.html");
  await autre.waitForTimeout(200);
  await autre.keyboard.type("I012"); await autre.keyboard.press("Enter");
  await autre.keyboard.type(A); await autre.keyboard.press("Enter");
  await pause(300);
  verifier("l'autre onglet voit le scan", [(await texte("#total-global")).replace(/\s+/g, " "), await session()], ["17 articles", sessionInitiale]);
  await autre.close();
  await page.bringToFront();
  await tap("#btn-vider");
  verifier("rappel d'exporter", await texte("#conf-alerte"), "⚠ Comptages non exportés : exportez d'abord.");
  await capture("10-nouvel-inventaire");
  await page.locator('#dlg-confirm button[value="annuler"]').tap();
  await pause();
  verifier("annuler ne vide rien", (await texte("#total-global")).replace(/\s+/g, " "), "17 articles");
  await tap("#btn-vider");
  await tap("#conf-ok");
  verifier("vidé, compteurs et terminal conservés", [await page.locator(".carte-emplacement").count(), await texte("#infos-compteurs"), await texte("#btn-terminal .id-terminal")],
    [0, "Zoé, Tom", "TC22-9"]);
  const sessionSuivante = await session();
  verifier("nouvelle session", [/^S[2-9A-HJ-NP-Z]{7}$/.test(sessionSuivante), sessionSuivante !== sessionInitiale], [true, true]);
  await page.reload();
  await pause(300);
  verifier("nouvelle session conservée après rechargement", await session(), sessionSuivante);

  verifier("aucune erreur dans la page", erreurs, []);
  verifier("aucune requête hors de l'appli", requetes.filter(function (u) { return !u.startsWith(base) && !u.startsWith("blob:"); }), []);

  // Politique de sécurité : tous les hôtes répondent (réponses simulées), seul le navigateur bloque.
  console.log("Réseau");
  const ctx = await navigateur.newContext();
  await ctx.route(function (u) { return u.hostname !== "127.0.0.1"; }, function (route) {
    route.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "*" }, contentType: "text/javascript", body: "window.charge = (window.charge || 0) + 1;" });
  });
  const essayer = async function (politique) {
    const p = await ctx.newPage();
    await p.goto(base + "essai-csp/" + politique);
    const r = await p.evaluate(async function () {
      const script = function (u) { return new Promise(function (ok) {
        const s = document.createElement("script");
        s.onload = function () { ok(true); }; s.onerror = function () { ok(false); };
        s.src = u; document.head.appendChild(s);
      }); };
      const image = function (u) { return new Promise(function (ok) {
        document.addEventListener("securitypolicyviolation", function (e) { if (e.blockedURI.startsWith(u)) ok(false); });
        const i = new Image(); i.onload = i.onerror = function () { ok("non bloquée"); }; i.src = u + "/x.png";
        setTimeout(function () { ok("sans réponse"); }, 2000);
      }); };
      const appel = function (u) { return fetch(u, { method: "POST", body: "x" }).then(function () { return true; }, function () { return false; }); };
      return {
        scriptJsdelivr: await script("https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js"),
        scriptJsdelivrHttp: await script("http://cdn.jsdelivr.net/npm/x.js"),
        scriptAutreSousDomaine: await script("https://autre.jsdelivr.net/x.js"),
        scriptAutreHote: await script("https://exemple.com/x.js"),
        envoiJsdelivr: await appel("https://cdn.jsdelivr.net/x"),
        envoiAutreHote: await appel("https://exemple.com/x"),
        imageAutreHote: await image("https://exemple.com"),
        imageJsdelivr: await image("https://cdn.jsdelivr.net"),
      };
    });
    await p.close();
    return r;
  };
  const tout = { scriptJsdelivr: false, scriptJsdelivrHttp: false, scriptAutreSousDomaine: false, scriptAutreHote: false,
    envoiJsdelivr: false, envoiAutreHote: false, imageAutreHote: false, imageJsdelivr: false };
  const pc = await essayer("avecLibrairies");
  verifier("écrans PC : seuls les scripts de https://cdn.jsdelivr.net passent", pc, Object.assign({}, tout, { scriptJsdelivr: true }));
  const scan = await essayer("sansLibrairie");
  verifier("accueil et Scan : rien ne passe", scan, tout);
  CSP.aucune = "";
  const temoin = await essayer("aucune");
  verifier("témoin sans politique : tout passerait", [temoin.scriptAutreHote, temoin.envoiAutreHote], [true, true]);

  await navigateur.close();
  serveur.close();
  console.log("\n" + (total - echecs) + " / " + total + " vérifications réussies");
  process.exit(echecs ? 1 : 0);
})().catch(function (err) { console.error(err); process.exit(1); });
