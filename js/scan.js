"use strict";
/* Écran Scan (TC22) : interface. Les règles de comptage sont dans scan-logique.js. */

// scan-departs partage la même adresse (github.io), donc le même stockage : la clé doit rester distincte.
const CLE_COMPTAGE = "scan-inventaire-comptage-v1";
const CLE_TERMINAL = "scan-inventaire-terminal"; // à part : conservé par « Nouvel inventaire »
const PARTAGE_FICHIERS = partagePossible("text/csv", "csv");
const TACTILE = window.matchMedia("(pointer: coarse)").matches;

const ecranListe = $("ecran-liste");
const ecranScan = $("ecran-scan");
const champScan = $("scan");
const champScanListe = $("scan-liste");
const msgListe = $("msg-liste");
const msgScan = $("msg-scan");
const dialogues = Array.from(document.querySelectorAll("dialog"));

let sauvegardeOk = true;
let enScan = false;           // vrai sur l'écran de scan, faux sur la liste des emplacements
let quantite = 1;             // quantité du prochain scan
let quantiteNeuve = true;     // le prochain chiffre du pavé remplace la valeur affichée
let etat = charger();
let idTerminal = null;        // nom du terminal, écrit dans chaque export
idTerminal = chargerTerminal();

/* --- Stockage --- */

function charger() {
  let brut = null;
  try { brut = localStorage.getItem(CLE_COMPTAGE); } catch (err) { brut = null; }
  if (brut === null) return etatVide(new Date());
  const lu = lireEtat(brut, new Date());
  if (lu) return lu;
  // État illisible : on en garde une copie au lieu de l'écraser.
  try { localStorage.setItem(CLE_COMPTAGE + "-illisible", brut); } catch (err) { /* ignoré */ }
  return etatVide(new Date());
}

function sauver() {
  try {
    localStorage.setItem(CLE_COMPTAGE, JSON.stringify(etat));
    sauvegardeOk = true;
  } catch (err) {
    sauvegardeOk = false;
    afficherMessage(zoneMessage(), "alerte", "⚠ Sauvegarde impossible sur ce terminal", "Exportez sans attendre.");
  }
}

// Reprend l'état sauvegardé si l'appli est ouverte dans deux onglets (sinon l'un écraserait l'autre).
function relire() {
  if (!sauvegardeOk) return;
  etat = charger();
  idTerminal = chargerTerminal();
}

// Identifiant fixe du terminal, créé au premier lancement.
function chargerTerminal() {
  let id = null;
  try { id = lireIdTerminal(localStorage.getItem(CLE_TERMINAL) || ""); } catch (err) { id = null; }
  if (id) return id;
  id = idTerminal || genererIdTerminal(crypto.getRandomValues(new Uint8Array(4)));
  enregistrerTerminal(id);
  return id;
}

function enregistrerTerminal(id) {
  try { localStorage.setItem(CLE_TERMINAL, id); return true; } catch (err) { return false; }
}

function zoneMessage() { return enScan ? msgScan : msgListe; }

/* --- Affichage --- */

function articles(n) { return n + (n > 1 ? " articles" : " article"); }

function afficher() {
  document.querySelectorAll(".id-terminal").forEach(function (n) { n.textContent = idTerminal; });
  if (enScan) afficherScan(); else afficherListe();
}

function afficherListe() {
  $("infos-compteurs").textContent = etat.compteurs || "Compteur(s) à renseigner";
  $("infos-date").textContent = "Inventaire du " + dayKeyToFr(etat.date);
  const total = somme(etat.lignes);
  $("total-global").replaceChildren(String(total), " ", creer("small", "", total > 1 ? "articles" : "article"));

  const infos = $("infos-export");
  infos.classList.toggle("a-faire", etat.modifie && total > 0);
  if (!etat.exporteLe) infos.textContent = total > 0 ? "Pas encore exporté" : "";
  else infos.textContent = (etat.modifie ? "⚠ Modifié depuis l'export du " : "✓ Exporté le ") +
    dayKeyToFr(localDayKey(new Date(etat.exporteLe))) + " à " + formatHeureCourte(etat.exporteLe);

  const frag = document.createDocumentFragment();
  const comptes = emplacementsComptes(etat);
  if (comptes.length === 0) frag.appendChild(creer("li", "vide", "Aucun. Scannez une étiquette d'emplacement ou touchez « + Emplacement »."));
  comptes.forEach(function (e) {
    const li = creer("li");
    const b = creerBouton("carte-emplacement");
    b.dataset.code = e.code;
    b.append(creer("span", "code", e.code), creer("span", "sous", e.lignes + (e.lignes > 1 ? " lignes" : " ligne")),
      creer("span", "nb", String(e.total)));
    li.appendChild(b);
    frag.appendChild(li);
  });
  $("liste-emplacements").replaceChildren(frag);
  $("btn-export").disabled = total === 0;
  $("btn-vider").disabled = total === 0;
}

function afficherScan() {
  const lignes = lignesEmplacement(etat, etat.emplacement);
  $("emplacement").textContent = etat.emplacement;
  $("emplacement").classList.toggle("long", etat.emplacement.length > 5);
  $("total-ici").textContent = somme(lignes);
  $("total-tout").textContent = somme(etat.lignes);

  const bandeau = $("bandeau-choix");
  bandeau.className = "choix-" + etat.choix;
  bandeau.textContent = etat.choix === "1" ? "" : "Choix " + etat.choix;
  majSegments($("choix"), etat.choix);
  afficherQuantite();
  $("btn-annuler").disabled = etat.annulables.length === 0;

  const frag = document.createDocumentFragment();
  if (lignes.length === 0) frag.appendChild(creer("li", "vide", "Rien de compté ici"));
  lignes.reverse().forEach(function (l) {
    const li = creer("li");
    const b = creerBouton("");
    b.dataset.cle = cleLigne(l);
    b.setAttribute("aria-label", "Modifier " + l.ean + ", choix " + l.choix + ", quantité " + l.quantite);
    b.appendChild(creer("span", "code", l.ean));
    if (l.choix !== "1") b.appendChild(creer("span", "pastille choix-" + l.choix, "Choix " + l.choix));
    b.append(creer("span", "nb", String(l.quantite)), creer("span", "crayon", "✎"));
    li.appendChild(b);
    frag.appendChild(li);
  });
  $("liste").replaceChildren(frag);
}

function afficherQuantite() {
  $("quantite").textContent = quantite;
  $("btn-quantite").classList.toggle("modifiee", quantite !== 1);
  $("pave-affichage").textContent = quantite;
}

/* --- Choix 1 / 2 / S et pavé numérique --- */

function creerSegments(zone, auChoix) {
  CHOIX.forEach(function (c) {
    const b = creerBouton("choix-" + c, c);
    b.dataset.choix = c;
    b.addEventListener("click", function () { auChoix(c); });
    zone.appendChild(b);
  });
}

function majSegments(zone, choix) {
  zone.querySelectorAll("button").forEach(function (b) {
    b.setAttribute("aria-pressed", String(b.dataset.choix === choix));
  });
}

function creerPave(zone, aLaTouche) {
  ["1", "2", "3", "4", "5", "6", "7", "8", "9", "C", "0", "←"].forEach(function (t) {
    const b = creerBouton("", t);
    b.addEventListener("click", function () { aLaTouche(t); });
    zone.appendChild(b);
  });
}

creerSegments($("choix"), function (c) {
  etat.choix = c;
  sauver();
  afficherScan();
});

creerPave($("pave-touches"), function (t) {
  const r = toucheQuantite(quantite, t, quantiteNeuve);
  quantite = r.valeur;
  quantiteNeuve = r.neuve;
  afficherQuantite();
});

function remettreQuantite() {
  quantite = 1;
  quantiteNeuve = true;
  $("pave-quantite").hidden = true;
}

$("btn-quantite").addEventListener("click", function () {
  quantiteNeuve = true;
  $("pave-quantite").hidden = false;
});
$("pave-ok").addEventListener("click", function () { $("pave-quantite").hidden = true; });

/* --- Navigation (la touche Retour d'Android ramène à la liste) --- */

function montrerListe() {
  enScan = false;
  remettreQuantite();
  ecranScan.hidden = true;
  ecranListe.hidden = false;
  afficher();
  reprendreFocus();
}

function montrerScan() {
  enScan = true;
  remettreQuantite();
  ecranListe.hidden = true;
  ecranScan.hidden = false;
  afficher();
  $("liste").scrollTop = 0;
  reprendreFocus();
}

// Ouvre un emplacement (ou en change si on est déjà en train de scanner).
function ouvrirEmplacement(code) {
  etat.emplacement = code;
  sauver();
  if (!enScan) {
    effacerMessage(msgListe);
    history.pushState({ scan: true }, "");
  }
  montrerScan();
  if (sauvegardeOk) afficherMessage(msgScan, "info", "Emplacement " + code, "Scannez les articles");
}

function retourListe() {
  if (history.state && history.state.scan) history.back(); // déclenche popstate
  else montrerListe();
}

window.addEventListener("popstate", function (ev) {
  dialogues.forEach(function (d) { if (d.open) d.close("annuler"); });
  if (ev.state && ev.state.scan && etat.emplacement) montrerScan();
  else montrerListe();
});

/* --- Focus permanent sur le champ de scan (même mécanisme que scan-departs) --- */

function dialogueOuvert() {
  return dialogues.some(function (d) { return d.open; });
}

function reprendreFocus() {
  if (dialogueOuvert()) return;
  const cible = enScan ? champScan : champScanListe;
  if (document.activeElement !== cible) cible.focus({ preventScroll: true });
}

[champScan, champScanListe].forEach(function (champ) {
  champ.addEventListener("blur", function () { setTimeout(reprendreFocus, 80); });
  champ.addEventListener("keydown", function (ev) {
    if (ev.key !== "Enter") return;
    ev.preventDefault();
    const code = champ.value.trim();
    champ.value = "";
    if (code !== "") traiterScan(code);
  });
});
document.addEventListener("click", function () { setTimeout(reprendreFocus, 0); });
document.addEventListener("visibilitychange", function () {
  if (document.visibilityState === "visible") rafraichir();
});
window.addEventListener("focus", reprendreFocus);
window.addEventListener("pageshow", reprendreFocus);
window.addEventListener("storage", function (ev) {
  if (ev.key === CLE_COMPTAGE || ev.key === CLE_TERMINAL || ev.key === null) rafraichir();
});

function rafraichir() {
  if (dialogueOuvert()) return;
  relire();
  if (enScan && !etat.emplacement) montrerListe();
  else afficher();
  reprendreFocus();
}

/* --- Scan --- */

// TODO étape 3, alerte « mal rangé » : elle ne suit PAS la règle « scan refusé pendant qu'une fenêtre est ouverte ».
// Un nouveau scan pendant l'alerte vaut « Compter ici » pour l'article en attente, puis il est traité normalement.
// L'alerte doit donc être un bloc de la page (comme #pave-quantite), jamais un <dialog> : le champ de scan garde
// le focus, et c'est ici, avant traiterCode(), que l'article en attente est validé.
function traiterScan(code) {
  const r = traiterCode(etat, code, quantite);
  if (r.resultat === "ok") {
    sauver();
    remettreQuantite();
    afficherScan();
    $("liste").scrollTop = 0;
    if (sauvegardeOk) {
      afficherMessage(msgScan, "ok",
        r.message + " — cumul ici : " + r.cumul,
        r.ligne.ean + (r.ligne.choix === "1" ? "" : " · choix " + r.ligne.choix) + (r.totalArticle !== r.cumul ? " · " + r.totalArticle + " en tout" : ""));
    }
    signal("ok", 60);
  } else if (r.resultat === "emplacement") {
    ouvrirEmplacement(etat.emplacement);
    signal("info", 60);
  } else {
    // Refus : rien n'est compté, la quantité préparée est conservée pour rescanner.
    afficherMessage(zoneMessage(), "erreur", r.message, code.slice(0, 40));
    signal("erreur", 500);
  }
}

$("btn-annuler").addEventListener("click", function () {
  const scan = annulerDernierScan(etat);
  if (!scan) return;
  sauver();
  afficherScan();
  if (sauvegardeOk) {
    afficherMessage(msgScan, "info", "Annulé : −" + scan.quantite + " en " + scan.trouve,
      scan.ean + (scan.choix === "1" ? "" : " · choix " + scan.choix));
  }
});

/* --- Dialogues --- */

// Le scanner envoie Entrée : dans un dialogue, Entrée ne doit jamais valider un bouton.
// Un scan fait pendant qu'un dialogue est ouvert n'est pas compté : on le dit à l'opérateur.
// (L'alerte « mal rangé » de l'étape 3 fera exception : voir traiterScan.)
dialogues.forEach(function (d) {
  let frappes = "";
  d.addEventListener("keydown", function (ev) {
    if (ev.key !== "Enter") {
      if (ev.key.length === 1) frappes = (frappes + ev.key).slice(-40);
      return;
    }
    ev.preventDefault();
    const scanne = /[0-9]{8}$/.test(frappes);
    frappes = "";
    if (scanne) refuserScanDialogue(d);
  });
  d.addEventListener("close", function () {
    frappes = "";
    const zone = d.querySelector(".erreur-saisie");
    if (zone) zone.textContent = "";
    setTimeout(reprendreFocus, 0);
  });
});

function refuserScanDialogue(d) {
  d.querySelector(".erreur-saisie").textContent = "Scan non compté : fermez d'abord cette fenêtre.";
  signal("erreur", 500);
}

function confirmer(options) {
  $("conf-titre").textContent = options.titre;
  $("conf-texte").textContent = options.texte;
  $("conf-alerte").textContent = options.alerte || "";
  $("conf-ok").textContent = options.ok;
  return ouvrirDialogue($("dlg-confirm")).then(function (v) { return v === "ok"; });
}

/* --- Emplacement saisi au clavier --- */

const saisieEmplacement = $("emp-saisie");

function demanderEmplacement() {
  saisieEmplacement.value = "";
  ouvrirDialogue($("dlg-emplacement")).then(function (v) {
    if (v === "ok") ouvrirEmplacement(lireEmplacement(saisieEmplacement.value));
  });
  saisieEmplacement.focus();
}

function validerEmplacement() {
  if (lireEmplacement(saisieEmplacement.value)) {
    $("dlg-emplacement").close("ok");
    return;
  }
  $("emp-erreur").textContent = "Une lettre, puis lettres ou chiffres (10 au plus). Exemple : I012";
  saisieEmplacement.focus();
}

$("btn-emplacement").addEventListener("click", demanderEmplacement);
$("btn-changer").addEventListener("click", demanderEmplacement);
$("emp-ok").addEventListener("click", validerEmplacement);
saisieEmplacement.addEventListener("keydown", function (ev) {
  if (ev.key !== "Enter") return;
  ev.preventDefault();
  if (retirerScan(saisieEmplacement)) return; // article scanné dans le champ : signalé par le dialogue
  ev.stopPropagation();
  validerEmplacement();
});

// Un article scanné pendant une saisie s'écrit dans le champ : on l'en retire. Renvoie vrai si c'est le cas.
function retirerScan(champ) {
  const fin = champ.value.trim().slice(-13);
  if (!isValidEan13(fin)) return false;
  champ.value = champ.value.trim().slice(0, -13);
  return true;
}

$("liste-emplacements").addEventListener("click", function (ev) {
  const b = ev.target.closest("button");
  if (b) ouvrirEmplacement(b.dataset.code);
});

/* --- Compteurs et date --- */

const saisieCompteurs = $("inf-compteurs");
const saisieDate = $("inf-date");

function demanderInfos(messageErreur) {
  saisieCompteurs.value = etat.compteurs;
  saisieDate.value = etat.date;
  const reponse = ouvrirDialogue($("dlg-infos"));
  $("inf-erreur").textContent = messageErreur || "";
  return reponse.then(function (v) {
    if (v !== "ok") return false;
    const compteurs = saisieCompteurs.value.trim().replace(/\s+/g, " ");
    if (compteurs !== etat.compteurs || saisieDate.value !== etat.date) {
      if (etat.lignes.length > 0) etat.modifie = true; // ces deux champs sont dans le fichier exporté
      if (saisieDate.value !== etat.date) etat.dateChoisie = true;
      etat.compteurs = compteurs;
      etat.date = saisieDate.value;
    }
    sauver();
    afficher();
    return true;
  });
}

$("btn-infos").addEventListener("click", function () { demanderInfos(); });
$("inf-ok").addEventListener("click", function () {
  if (!estJourValide(saisieDate.value)) {
    $("inf-erreur").textContent = "Date d'inventaire à renseigner";
    return;
  }
  $("dlg-infos").close("ok");
});
saisieCompteurs.addEventListener("keydown", function (ev) {
  if (ev.key === "Enter" && !retirerScan(saisieCompteurs)) saisieCompteurs.blur(); // ferme le clavier
});
// Sur le TC22 la date se choisit au doigt : on ignore les touches, sinon un scan la modifierait.
saisieDate.addEventListener("keydown", function (ev) { if (TACTILE) ev.preventDefault(); });

/* --- Nom du terminal --- */

const saisieTerminal = $("ter-saisie");

$("btn-terminal").addEventListener("click", async function () {
  saisieTerminal.value = idTerminal;
  // Renommer après un export laisserait deux fichiers aux noms différents : le PC les additionnerait.
  $("ter-alerte").textContent = etat.exporteLe && etat.lignes.length > 0
    ? "⚠ Déjà exporté sous « " + idTerminal + " ». Si vous changez le nom, supprimez ces fichiers et exportez de nouveau, sinon tout serait compté deux fois."
    : "";
  if (await ouvrirDialogue($("dlg-terminal")) !== "ok") return;
  const id = lireIdTerminal(saisieTerminal.value);
  if (id === idTerminal) return;
  idTerminal = id;
  if (etat.lignes.length > 0) etat.modifie = true; // le nom est dans le fichier exporté
  const ok = enregistrerTerminal(id);
  sauver();
  afficher();
  if (ok && sauvegardeOk) afficherMessage(msgListe, "info", "Terminal " + id);
});

function validerTerminal() {
  if (lireIdTerminal(saisieTerminal.value)) $("dlg-terminal").close("ok");
  else $("ter-erreur").textContent = "Lettres, chiffres et tirets, 20 caractères au plus. Exemple : TC22-1";
}
$("ter-ok").addEventListener("click", validerTerminal);
saisieTerminal.addEventListener("keydown", function (ev) {
  if (ev.key === "Enter" && !retirerScan(saisieTerminal)) saisieTerminal.blur(); // ferme le clavier
});

/* --- Correction d'une ligne --- */

const correction = { choix: "1", quantite: 1, neuve: true };

function afficherCorrection() {
  majSegments($("lig-choix"), correction.choix);
  $("lig-quantite").textContent = correction.quantite;
}

creerSegments($("lig-choix"), function (c) {
  correction.choix = c;
  afficherCorrection();
});
creerPave($("lig-touches"), function (t) {
  const r = toucheQuantite(correction.quantite, t, correction.neuve);
  correction.quantite = r.valeur;
  correction.neuve = r.neuve;
  afficherCorrection();
});

$("liste").addEventListener("click", async function (ev) {
  const b = ev.target.closest("button");
  if (!b) return;
  const cle = b.dataset.cle;
  const ligne = trouverLigne(etat, cle);
  if (!ligne) return;
  $("lig-ean").textContent = ligne.ean;
  correction.choix = ligne.choix;
  correction.quantite = ligne.quantite;
  correction.neuve = true;
  afficherCorrection();
  const v = await ouvrirDialogue($("dlg-ligne"));

  if (v === "supprimer") {
    const ok = await confirmer({
      titre: "Supprimer cette ligne ?",
      texte: ligne.ean + " — choix " + ligne.choix + " — " + articles(ligne.quantite) + " en " + ligne.trouve,
      ok: "Supprimer",
    });
    if (!ok || !supprimerLigne(etat, cle)) return;
    sauver();
    afficherScan();
    if (sauvegardeOk) afficherMessage(msgScan, "info", "Ligne supprimée", ligne.ean);
  } else if (v === "ok") {
    const r = modifierLigne(etat, cle, correction.quantite, correction.choix);
    if (!r) return;
    sauver();
    afficherScan();
    if (sauvegardeOk) {
      afficherMessage(msgScan, "info", r.regroupee ? "Regroupé avec la ligne existante" : "Ligne modifiée",
        r.ligne.ean + " · choix " + r.ligne.choix + " · " + articles(r.ligne.quantite));
    }
  }
});

$("btn-retour").addEventListener("click", retourListe);

/* --- Export --- */

let fichierPret = null; // fichier affiché dans la fenêtre d'export

if (!PARTAGE_FICHIERS) {
  $("exp-envoyer").parentElement.hidden = true;
  $("exp-telecharger").className = "valider"; // Télécharger devient le bouton principal
}

$("btn-export").addEventListener("click", async function () {
  if (etat.lignes.length === 0) return;
  // Les compteurs figurent sur la feuille de comptage (case NOMS) : ils sont exigés ici.
  if (!etat.compteurs) {
    const ok = await demanderInfos("Indiquez le ou les compteurs avant d'exporter.");
    if (!ok || !etat.compteurs) return;
  }
  fichierPret = fichierExport(etat, idTerminal, new Date());
  const n = emplacementsComptes(etat).length;
  $("exp-resume").textContent = articles(somme(etat.lignes)) + " dans " + n + (n > 1 ? " emplacements" : " emplacement");
  $("exp-nom").textContent = fichierPret.nom;
  const v = await ouvrirDialogue($("dlg-export"));
  if (v !== "envoye" && v !== "telecharger") return;
  if (v === "telecharger") telecharger(fichierPret);
  noterExport(etat, new Date());
  sauver();
  afficherListe();
  if (sauvegardeOk) afficherMessage(msgListe, "info", v === "envoye" ? "Envoyé" : "Téléchargé", fichierPret.nom);
});

// « Envoyer au PC » ne ferme pas la fenêtre : le partage doit partir directement du toucher.
$("exp-envoyer").addEventListener("click", async function () {
  const bouton = $("exp-envoyer");
  bouton.disabled = true;
  try {
    await partager(fichierPret);
  } catch (err) {
    // Menu fermé sans destination : on reste dans la fenêtre.
    if (!(err && err.name === "AbortError")) $("exp-erreur").textContent = "Envoi impossible — utilisez Télécharger";
    return;
  } finally {
    bouton.disabled = false;
  }
  $("dlg-export").close("envoye");
});

/* --- Nouvel inventaire --- */

$("btn-vider").addEventListener("click", async function () {
  const n = emplacementsComptes(etat).length;
  const ok = await confirmer({
    titre: "Nouvel inventaire ?",
    texte: articles(somme(etat.lignes)) + " dans " + n + (n > 1 ? " emplacements" : " emplacement") + " : tout sera effacé de ce terminal.",
    alerte: etat.modifie || !etat.exporteLe ? "⚠ Comptages non exportés : exportez d'abord." : "",
    ok: "Tout effacer",
  });
  if (!ok) return;
  const compteurs = etat.compteurs;
  etat = etatVide(new Date());
  etat.compteurs = compteurs;
  sauver();
  afficherListe();
  if (sauvegardeOk) afficherMessage(msgListe, "info", "Nouvel inventaire prêt", "Vérifiez les compteurs et la date");
});

/* --- Démarrage --- */

// Demande au navigateur de ne pas effacer les comptages s'il manque de place.
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () { /* ignoré */ });

sauver();
if (history.state && history.state.scan && etat.emplacement) {
  montrerScan(); // rechargement de la page pendant un comptage
} else {
  history.replaceState(null, "");
  montrerListe();
}
