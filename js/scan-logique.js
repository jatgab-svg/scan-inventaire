"use strict";
/* Logique de l'écran Scan : fonctions pures sur l'état, ni DOM ni stockage (testées par test.js).
   Nécessite commun.js.

   Une ligne de comptage = { trouve, retenu, ean, choix, quantite }, unique par (trouve, retenu, ean, choix).
   Les lignes sont rangées de la plus ancienne à la plus récemment scannée. */

const CHOIX = ["1", "2", "S"];
const QUANTITE_MAX = 9999;
const ANNULATIONS_MAX = 50; // nombre de scans que l'on peut annuler à la suite

function etatVide(maintenant, idSession) {
  return {
    version: 1,
    idSession: idSession, // identifie cet inventaire dans les exports ; change à chaque « Nouvel inventaire »
    compteurs: "",
    date: localDayKey(maintenant),
    dateChoisie: false,   // vrai si la date a été fixée à la main
    choix: "1",
    emplacement: null,    // emplacement courant
    lignes: [],
    annulables: [],       // derniers scans, pour « Annuler le dernier scan »
    exporteLe: null,
    modifie: false,       // comptages changés depuis le dernier export
  };
}

function ligneValide(l) {
  return Boolean(l) && typeof l.trouve === "string" && typeof l.retenu === "string" && isValidEan13(l.ean) &&
    CHOIX.includes(l.choix) && Number.isInteger(l.quantite) && l.quantite > 0;
}

// Relit un état sauvegardé. Renvoie null s'il est inexploitable.
// idSecours : identifiant de session donné à un état sauvegardé avant l'ajout des sessions.
function lireEtat(brut, maintenant, idSecours) {
  let e = null;
  try { e = JSON.parse(brut); } catch (err) { return null; }
  if (!e || e.version !== 1 || !Array.isArray(e.lignes)) return null;
  const etat = Object.assign(etatVide(maintenant, idSecours), e);
  if (!/^S[2-9A-Z]{7}$/.test(etat.idSession)) etat.idSession = idSecours;
  etat.lignes = etat.lignes.filter(ligneValide);
  etat.annulables = Array.isArray(etat.annulables) ? etat.annulables.filter(ligneValide) : [];
  if (!CHOIX.includes(etat.choix)) etat.choix = "1";
  if (!estJourValide(etat.date)) { etat.date = localDayKey(maintenant); etat.dateChoisie = false; }
  return actualiserDate(etat, maintenant);
}

// Tant que rien n'est compté et que la date n'a pas été fixée à la main, elle suit le jour courant.
function actualiserDate(etat, maintenant) {
  if (!etat.dateChoisie && etat.lignes.length === 0) etat.date = localDayKey(maintenant);
  return etat;
}

function cleLigne(l) {
  return [l.trouve, l.retenu, l.ean, l.choix].join("|");
}

function trouverLigne(etat, cle) {
  return etat.lignes.find(function (l) { return cleLigne(l) === cle; }) || null;
}

function lignesEmplacement(etat, code) {
  return etat.lignes.filter(function (l) { return l.trouve === code; });
}

function somme(lignes) {
  return lignes.reduce(function (t, l) { return t + l.quantite; }, 0);
}

// Emplacements déjà comptés : [{ code, total, lignes }], par ordre de code.
function emplacementsComptes(etat) {
  const parCode = new Map();
  etat.lignes.forEach(function (l) {
    const e = parCode.get(l.trouve) || { code: l.trouve, total: 0, lignes: 0 };
    e.total += l.quantite;
    e.lignes += 1;
    parCode.set(l.trouve, e);
  });
  return Array.from(parCode.values()).sort(function (a, b) { return comparerCodes(a.code, b.code); });
}

// Nature d'un code scanné : { type: "ean" | "emplacement" | "invalide", valeur, message }
function analyserCode(code) {
  const t = String(code).trim();
  if (isValidEan13(t)) return { type: "ean", valeur: t };
  const emplacement = lireEmplacement(t);
  if (emplacement) return { type: "emplacement", valeur: emplacement };
  return { type: "invalide", valeur: t, message: /^[0-9]+$/.test(t) ? "Code-barres invalide" : "Code non reconnu" };
}

// Traite un code scanné. Renvoie { resultat, message, ... } ; resultat :
// "ok" (compté) | "emplacement" (changement d'emplacement) | "sans-emplacement" | "invalide"
function traiterCode(etat, code, quantite) {
  const a = analyserCode(code);
  if (a.type === "invalide") return { resultat: "invalide", message: a.message };
  if (a.type === "emplacement") {
    etat.emplacement = a.valeur;
    return { resultat: "emplacement", message: "Emplacement " + a.valeur };
  }
  if (!etat.emplacement) return { resultat: "sans-emplacement", message: "Indiquez d'abord l'emplacement" };

  const scan = { trouve: etat.emplacement, retenu: etat.emplacement, ean: a.valeur, choix: etat.choix, quantite: quantite };
  const existante = trouverLigne(etat, cleLigne(scan));
  const ligne = existante || Object.assign({}, scan, { quantite: 0 });
  ligne.quantite += quantite;
  // La ligne scannée passe en fin de liste : elle s'affiche en premier.
  etat.lignes = etat.lignes.filter(function (l) { return l !== ligne; });
  etat.lignes.push(ligne);
  etat.annulables = etat.annulables.concat([scan]).slice(-ANNULATIONS_MAX);
  etat.modifie = true;
  return {
    resultat: "ok",
    message: "✓ +" + quantite,
    ligne: ligne,
    cumul: ligne.quantite,
    // Même article ailleurs ou dans un autre choix : utile à l'opérateur
    totalArticle: somme(etat.lignes.filter(function (l) { return l.ean === ligne.ean; })),
  };
}

// Annule le dernier scan. Renvoie le scan annulé, ou null.
function annulerDernierScan(etat) {
  const scan = etat.annulables.pop();
  if (!scan) return null;
  const ligne = trouverLigne(etat, cleLigne(scan));
  if (!ligne) return null;
  ligne.quantite -= scan.quantite;
  if (ligne.quantite <= 0) etat.lignes = etat.lignes.filter(function (l) { return l !== ligne; });
  etat.modifie = true;
  return scan;
}

// Une correction à la main vide la liste des scans annulables : ils ne correspondent plus aux lignes.
function noterCorrection(etat) {
  etat.annulables = [];
  etat.modifie = true;
}

// Change la quantité et le choix d'une ligne. Si une ligne identique existe déjà, les deux sont regroupées.
// Renvoie { ligne, regroupee } ou null si la correction est refusée.
function modifierLigne(etat, cle, quantite, choix) {
  const ligne = trouverLigne(etat, cle);
  if (!ligne || !CHOIX.includes(choix) || !Number.isInteger(quantite) || quantite < 1 || quantite > QUANTITE_MAX) return null;
  if (ligne.quantite === quantite && ligne.choix === choix) return { ligne: ligne, regroupee: false };
  const cible = trouverLigne(etat, cleLigne(Object.assign({}, ligne, { choix: choix })));
  noterCorrection(etat);
  if (cible && cible !== ligne) {
    cible.quantite += quantite;
    etat.lignes = etat.lignes.filter(function (l) { return l !== ligne; });
    return { ligne: cible, regroupee: true };
  }
  ligne.quantite = quantite;
  ligne.choix = choix;
  return { ligne: ligne, regroupee: false };
}

function supprimerLigne(etat, cle) {
  const ligne = trouverLigne(etat, cle);
  if (!ligne) return false;
  etat.lignes = etat.lignes.filter(function (l) { return l !== ligne; });
  noterCorrection(etat);
  return true;
}

// Pavé numérique : nouvelle quantité après appui sur une touche ("0" à "9", "C", "←").
// « neuve » : la valeur affichée est remplacée par le premier chiffre tapé. Toujours entre 1 et 9999.
function toucheQuantite(valeur, touche, neuve) {
  if (touche === "C") return { valeur: 1, neuve: true };
  if (touche === "←") {
    const reste = Math.floor(valeur / 10);
    return reste === 0 ? { valeur: 1, neuve: true } : { valeur: reste, neuve: false };
  }
  const n = neuve ? Number(touche) : valeur * 10 + Number(touche);
  if (n < 1 || n > QUANTITE_MAX) return { valeur: valeur, neuve: neuve };
  return { valeur: n, neuve: false };
}

/* --- Identifiants du terminal et de la session --- */

const SIGNES_ID = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // 32 signes, sans 0/O ni 1/I

function signesAleatoires(octets) {
  return Array.from(octets).map(function (o) { return SIGNES_ID[o % 32]; }).join("");
}

// 4 octets aléatoires -> « TC22-7F3A »
function genererIdTerminal(octets) {
  return "TC22-" + signesAleatoires(octets);
}

// 7 octets aléatoires -> 8 caractères. Le « S » initial évite qu'Excel lise un identifiant comme 2345E678 en nombre.
function genererIdSession(octets) {
  return "S" + signesAleatoires(octets);
}

// Nom saisi -> majuscules, espaces remplacés par des tirets ; null s'il est refusé.
function lireIdTerminal(texte) {
  const t = String(texte).trim().replace(/\s+/g, "-").toUpperCase();
  return /^[A-Z0-9][A-Z0-9-]{0,19}$/.test(t) ? t : null;
}

/* --- Export --- */

// inventaire_<id_terminal>_<compteurs>_<AAAA-MM-JJ_HHhMM>.csv (date et heure de l'export)
function nomExport(idTerminal, compteurs, maintenant) {
  return "inventaire_" + pourNomFichier(idTerminal) + "_" + (pourNomFichier(compteurs) || "sans_nom") + "_" + localDayKey(maintenant) + "_" +
    pad2(maintenant.getHours()) + "h" + pad2(maintenant.getMinutes()) + ".csv";
}

function contenuExport(etat, idTerminal, maintenant) {
  const horodatage = horodatageIso(maintenant);
  const lignes = etat.lignes.slice().sort(function (a, b) {
    return comparerCodes(a.trouve, b.trouve) || comparerCodes(a.retenu, b.retenu) ||
      (a.ean < b.ean ? -1 : a.ean > b.ean ? 1 : 0) || CHOIX.indexOf(a.choix) - CHOIX.indexOf(b.choix);
  });
  return versCsv([COLONNES_COMPTAGE].concat(lignes.map(function (l) {
    return [idTerminal, etat.idSession, horodatage, l.trouve, l.retenu, l.ean, l.choix, l.quantite, etat.compteurs, etat.date];
  })));
}

function fichierExport(etat, idTerminal, maintenant) {
  return {
    nom: nomExport(idTerminal, etat.compteurs, maintenant),
    contenu: contenuExport(etat, idTerminal, maintenant),
    type: "text/csv",
  };
}

function noterExport(etat, maintenant) {
  etat.exporteLe = maintenant.toISOString();
  etat.modifie = false;
}
