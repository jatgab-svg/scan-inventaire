"use strict";
/* Fonctions pures communes à tous les écrans : ni DOM, ni stockage (testées par test.js). */

function pad2(n) {
  return String(n).padStart(2, "0");
}

// EAN-13 : 13 chiffres, clé de contrôle exacte.
function isValidEan13(code) {
  if (typeof code !== "string" || !/^[0-9]{13}$/.test(code)) return false;
  let somme = 0;
  for (let i = 0; i < 12; i++) {
    somme += Number(code[i]) * (i % 2 === 0 ? 1 : 3);
  }
  return (10 - (somme % 10)) % 10 === Number(code[12]);
}

// Emplacement Orli : majuscules, sans espaces.
function normaliserEmplacement(texte) {
  return String(texte).replace(/\s+/g, "").toUpperCase();
}

// Code scanné ou saisi -> emplacement (préfixe « E- » retiré), ou null si ce n'en est pas un.
function lireEmplacement(texte) {
  const t = normaliserEmplacement(texte);
  return /^(E-)?[A-Z][A-Z0-9]{0,9}$/.test(t) ? t.replace(/^E-/, "") : null;
}

// Ordre des emplacements : A2 avant A10.
function comparerCodes(a, b) {
  return a.localeCompare(b, "fr", { numeric: true });
}

// Date locale -> "AAAA-MM-JJ"
function localDayKey(date) {
  return date.getFullYear() + "-" + pad2(date.getMonth() + 1) + "-" + pad2(date.getDate());
}

// "AAAA-MM-JJ" -> "JJ/MM/AAAA"
function dayKeyToFr(jour) {
  const p = jour.split("-");
  return p[2] + "/" + p[1] + "/" + p[0];
}

function estJourValide(jour) {
  if (typeof jour !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(jour)) return false;
  const p = jour.split("-").map(Number);
  return localDayKey(new Date(p[0], p[1] - 1, p[2])) === jour;
}

// Texte utilisable dans un nom de fichier : accents retirés, caractères spéciaux remplacés par _.
function pourNomFichier(texte) {
  return String(texte).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9-]+/g, "_").replace(/^_+|_+$/g, "");
}

/* --- CSV des comptages (format commun à l'écran Scan et aux écrans PC) --- */

const COLONNES_COMPTAGE = ["emplacement_trouve", "emplacement_retenu", "ean", "choix", "quantite", "compteurs", "date_inventaire"];

function champCsv(valeur) {
  const t = String(valeur);
  return /[;"\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
}

// Point-virgule, UTF-8 avec BOM, une fin de ligne CRLF après chaque ligne.
function versCsv(lignes) {
  return "\ufeff" + lignes.map(function (l) { return l.map(champCsv).join(";") + "\r\n"; }).join("");
}
