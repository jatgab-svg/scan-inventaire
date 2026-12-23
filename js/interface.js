"use strict";
/* Outils d'interface communs à tous les écrans : affichage, sons, dialogues, fichiers. */

function $(id) { return document.getElementById(id); }

function creer(tag, classe, texte) {
  const n = document.createElement(tag);
  if (classe) n.className = classe;
  if (texte !== undefined) n.textContent = texte;
  return n;
}

function creerBouton(classe, texte) {
  const b = creer("button", classe, texte);
  b.type = "button";
  return b;
}

function afficherMessage(zone, type, texte, detail) {
  zone.className = "message " + type;
  zone.replaceChildren(creer("span", "", texte));
  if (detail) zone.appendChild(creer("span", "code", detail));
}

function effacerMessage(zone) {
  zone.className = "message";
  zone.replaceChildren();
}

function formatHeureCourte(iso) {
  const d = new Date(iso);
  return pad2(d.getHours()) + "h" + pad2(d.getMinutes());
}

/* --- Sons : [fréquence en Hz, début en s, durée en s] --- */

const SONS = {
  ok: [[2000, 0, 0.08]],
  info: [[1200, 0, 0.07], [1800, 0.09, 0.09]],
  erreur: [[320, 0, 0.22], [220, 0.26, 0.34]],
};
let contexteAudio = null;

function jouerSon(nom) {
  const notes = SONS[nom];
  if (!notes) return;
  try {
    if (!contexteAudio) contexteAudio = new (window.AudioContext || window.webkitAudioContext)();
    if (contexteAudio.state === "suspended") contexteAudio.resume();
    const t0 = contexteAudio.currentTime;
    notes.forEach(function (n) {
      const osc = contexteAudio.createOscillator();
      const gain = contexteAudio.createGain();
      osc.type = "square";
      osc.frequency.value = n[0];
      gain.gain.value = 0.25;
      osc.connect(gain).connect(contexteAudio.destination);
      osc.start(t0 + n[1]);
      osc.stop(t0 + n[1] + n[2]);
    });
  } catch (err) { /* pas de son : le retour visuel suffit */ }
}

// Retour à l'opérateur : flash plein écran + son + vibration. L'élément #flash doit exister.
function signal(type, dureeVibration) {
  const flash = $("flash");
  flash.className = "";
  void flash.offsetWidth; // relance l'animation
  flash.className = type;
  jouerSon(type);
  if (dureeVibration && navigator.vibrate) {
    try { navigator.vibrate(dureeVibration); } catch (err) { /* ignoré */ }
  }
}

/* --- Dialogues --- */

function ouvrirDialogue(d) {
  return new Promise(function (resolve) {
    d.returnValue = "";
    d.addEventListener("close", function () { resolve(d.returnValue); }, { once: true });
    d.showModal();
  });
}

/* --- Fichiers --- */

// Même objet File pour le partage et le téléchargement.
function versFichier(f) {
  return new File([f.contenu], f.nom, { type: f.type });
}

// Le navigateur sait-il partager ce type de fichier (Chrome Android) ? Sinon, seul « Télécharger » est proposé.
function partagePossible(type, extension) {
  try {
    if (typeof navigator.share !== "function" || typeof navigator.canShare !== "function") return false;
    return navigator.canShare({ files: [new File(["0"], "test." + extension, { type: type })] }) === true;
  } catch (err) {
    return false;
  }
}

// Partage : uniquement le fichier, sans title ni text (sinon Quick Share peut envoyer le texte).
function partager(f) {
  return navigator.share({ files: [versFichier(f)] });
}

function telecharger(f) {
  const url = URL.createObjectURL(versFichier(f));
  const a = document.createElement("a");
  a.href = url;
  a.download = f.nom;
  document.body.appendChild(a);
  a.click();
  setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 2000);
}
