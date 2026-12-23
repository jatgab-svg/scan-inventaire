"use strict";
/* Politique de sécurité (CSP) des pages, recopiée dans leur balise <meta> ; ce fichier n'est lu que par les tests.
   connect-src 'none' : aucun envoi ni appel réseau par le code, pas même vers jsDelivr. */

module.exports = {
  // index.html et scan.html : rien d'extérieur
  sansLibrairie: "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; manifest-src 'self'; connect-src 'none'; form-action 'self'; base-uri 'none'",
  // Écrans PC (étape 2 et suivantes) : librairies depuis cdn.jsdelivr.net uniquement.
  // TODO étape 2 : fixer la version exacte de chaque librairie et ajouter son empreinte (integrity) à la balise <script>.
  avecLibrairies: "default-src 'none'; script-src 'self' https://cdn.jsdelivr.net; style-src 'self'; img-src 'self'; manifest-src 'self'; connect-src 'none'; form-action 'self'; base-uri 'none'",
};
