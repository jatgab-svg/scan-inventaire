# scan-inventaire

Application web d'inventaire : comptage par scan sur terminaux Zebra TC22, puis contrôle sur PC.
Pages statiques (HTML/CSS/JS), sans serveur ni compilation. Les données restent dans le navigateur.

> **Règle absolue : aucun vrai export Orli (EAN, stock, emplacements) ni fichier de comptage dans ce dépôt, qui est public.**
> Seules les fausses données de `/exemples` peuvent y être ajoutées. `.gitignore` bloque les CSV et Excel ailleurs,
> mais il n'a aucun effet sur un fichier déposé à la main depuis le site GitHub.

## Avancement

| Étape | Contenu | État |
|---|---|---|
| 1 | Écran Scan sans référentiel | fait |
| 2 | Imports, grille de tailles, Paramètres, référentiel pour TC22 | à venir |
| 3 | Alertes « mal rangé » et « annulé » sur TC22 | à venir |
| 4 | Panneau Rangement | à venir |
| 5 | Feuilles de comptage PDF | à venir |
| 6 | Écarts | à venir |
| 7 | Exemples et README complet | à venir |

## Mise en ligne

Dépôt GitHub → *Settings* → *Pages* → *Deploy from a branch* → `main`, dossier `/ (root)`.
L'appli est ensuite à l'adresse `https://<compte>.github.io/scan-inventaire/`.

## Écran Scan (TC22)

Réglage DataWedge : sortie clavier + touche Entrée, comme pour scan-departs. Couper le bip de décodage de DataWedge
pour cette appli : l'appli émet elle-même un bip différent selon que le scan est compté ou refusé.

- **Emplacement** : scanner son étiquette (`I012` ou `E-I012`) ou toucher « + Emplacement ». Aucun article n'est accepté sans emplacement.
- **Choix 1 / 2 / S** : reste sur la valeur choisie jusqu'à ce qu'on la change. Un bandeau jaune (2) ou violet (S) le rappelle.
- **Qté** : à régler avant de scanner un carton complet ; revient à 1 après le scan.
- **Corrections** : « Annuler le dernier scan », ou toucher une ligne pour changer la quantité ou le choix, ou la supprimer.
  Une correction à la main remet à zéro la liste des scans annulables.
- **Exporter** : « Envoyer au PC » (partage Android) ou « Télécharger ». On peut continuer à compter puis exporter de nouveau :
  chaque export contient tout l'inventaire du terminal, le dernier fichier remplace donc les précédents.
- **Nouvel inventaire** : efface les comptages du terminal, après confirmation.

Fichier produit : `inventaire_<compteurs>_<AAAA-MM-JJ_HHhMM>.csv`, UTF-8 avec BOM, séparateur point-virgule :

```
emplacement_trouve;emplacement_retenu;ean;choix;quantite;compteurs;date_inventaire
```

## Tests

```bash
node test.js
```

Tests navigateur (nécessitent Playwright et Chromium) :

```bash
npm run test:navigateur
```
