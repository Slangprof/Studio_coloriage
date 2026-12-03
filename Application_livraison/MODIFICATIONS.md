# Lignes franches — modifications du 30 novembre 2026 (2e livraison)

## Pourquoi les lignes étaient « perlées »
Le moteur trace les frontières le long des pixels. Une frontière oblique ou courbe devient donc un escalier, et une ligne en diagonale d'un pixel d'épaisseur se coupe en un chapelet de minuscules sections : les perles. Réparer le tracé après coup ne pouvait pas marcher, le défaut était déjà dans la découpe en zones.

## Ce qui a changé
Avant de tracer, chaque couleur est **floutée comme une image en noir et blanc** (1 là où elle est présente, 0 ailleurs), puis chaque pixel prend la couleur la plus présente autour de lui. Un escalier devient une pente régulière, une bande d'un pixel disparaît, et chaque pixel garde une seule couleur : les frontières restent communes, sans trou ni chevauchement. L'image est aussi traitée à **2 000 px** de côté long (au lieu de 1 000) pour que les détails restent assez larges pour survivre au lissage.

| Fichier | Rôle |
|---|---|
| `js/smooth-field.js` (nouveau) | Le lissage décrit ci-dessus. |
| `js/engine.js` (modifié) | Option `fieldSigma` (force du lissage). À 0 ou absente, le résultat est identique à l'ancien. |
| `js/app.js` (modifié) | Profil **Adulte avancé** à 2 000 px, lissage proportionnel à la résolution. |
| `js/regularize.js`, `js/thin-lines.js` | Déjà livrés la première fois; ils restent nécessaires (importés par `engine.js`), mais sont désactivés. |
| `test/field.test.js` (nouveau) | 4 tests. `test/cleaning.test.js` : les 4 de la première livraison. |

## Mesures sur « Homme au turban original.png » (26 couleurs, seuil 1 px²)
| Réglage | Sections | Aire | Reproductible | Pixels dessinés dans la mauvaise section |
|---|---:|---|---|---|
| Départ, 1 000 px | 33 962 | complète | oui | — |
| 2 000 px, lissage 1,5 | 8 726 | complète | oui | 233 sur 2,67 M (0,009 %), tous sur une frontière |
| **2 000 px, lissage 2** | **4 707** | complète | oui | 135 sur 2,67 M (0,005 %), tous sur une frontière |

À 2 000 px sans lissage, le même portrait donne 74 406 sections dont 62 797 d'un seul pixel.

## Ce que les tests établissent
- 8 tests passent (Node 22) : escalier irrégulier ramené à la droite parfaite permise par la grille, bande d'un pixel absorbée, bloc de 8 × 8 conservé, résultat reproductible, aire complète, adjacences symétriques.
- Le lissage ne peut pas faire disparaître une zone de plus de quelques pixels de large. Il **peut** faire disparaître un trait de moins de 3 px à 2 000 px (moins de 0,5 mm sur la feuille). Les yeux, sourcils, plis du front et mèches principales sont conservés sur les comparatifs; les cils et les rides les plus fines ne le sont pas toujours.

## Ce qui n'est PAS réglé
1. **Les lettres.** Seulement 460 à 630 sections (selon le réglage) sont assez grandes pour une lettre de 2,5 à 5 pt. Les autres sont de vrais petits détails de 1 à 2 mm. Estimation prudente faite sans `document.js` : le validateur réel peut donner un meilleur chiffre. L'imprimable ne passera donc probablement pas la validation tel quel. Il faudra choisir entre garder ces détails (et accepter des zones sans lettre), les fusionner (seuil de fusion plus élevé), ou une autre stratégie à discuter.
2. **Les droites ne sont pas encore tirées à la règle.** Les barreaux du portail et les bambous n'ont plus d'escaliers ni de perles, mais leurs côtés ondulent d'environ un pixel à 2 000 px (0,15 mm). Prochaine étape : redresser les tronçons presque droits.
3. Les 14 tests d'origine n'ont pas pu tourner ici (`document.js` manquant). Le studio n'a pas été essayé dans Safari : je n'ai pas `index.html`, `document.js`, `storage.js` ni `style.css`.
4. Le champ « côté long » de l'interface peut avoir un maximum inférieur à 2 000 (je ne vois pas `index.html`). Si c'est le cas, le lissage s'ajuste tout seul, mais dis-le-moi.
5. Un seul portrait essayé. Temps de calcul : environ 11 s ici; Safari peut être plus lent.

## Pour essayer dans Safari
1. Remplace/ajoute les fichiers dans `Application/js/` et `Application/test/`.
2. Double-clique sur `Lancer le studio.command`, importe le PNG, choisis **Adulte avancé** (26 couleurs, seuil 1 px², 2 000 px), nettoyage des transitions **décoché**, puis **Segmenter**.
3. Compare : bambous, barreaux du portail, visage, manche gauche.
4. Pour revoir l'ancien résultat : mets `fieldSigma:0` dans `cleaning` de `app.js`.

---
## Mise à jour : moins de détails (30 novembre, après-midi)
Constat tiré des pages du livre : 11 à 15 couleurs par dessin, de grandes zones. Le niveau **Adulte avancé** devient donc **13 couleurs, fusion des zones sous 40 px², lissage 2,5, 2 000 px**.

Mesures sur le portrait **recadré sans le cadre ni la rangée de nuances** (990 × 1 426 px d'origine, agrandi à 1 388 × 2 000), 13 couleurs :

| Lissage | Fusion | Sections | Lettre de 5 pt tient | Lettre de 2,5 pt tient | Sans place (2,5 pt) |
|---:|---:|---:|---:|---:|---:|
| 2 | 1 px² | 2 730 | 313 (11 %) | 431 (16 %) | 2 299 |
| 2,5 | 12 px² | 1 047 | 317 (30 %) | 435 (42 %) | 612 |
| **2,5** | **40 px²** | **830** | 319 (38 %) | 434 (52 %) | 396 |
| 3 | 40 px² | 791 | 321 (41 %) | 430 (54 %) | 361 |
| 3 | 100 px² | 656 | 324 (49 %) | 432 (66 %) | 224 |

Estimations prudentes, faites sans `document.js` : le vrai validateur peut donner mieux. Il reste donc des zones sans place pour une lettre : c'est là que servira l'export SVG « brouillon » pour la retouche manuelle (pas encore fait).
**Recadre l'illustration avant de segmenter** (cadre et rangée de nuances du PNG), avec les réglages de recadrage du studio.

---
## Mise à jour : droites redressées + export brouillon (30 novembre, soir)
- **`js/straighten.js` (nouveau)** : un tronçon de frontière qui s'écarte de moins d'environ 1 px de la ligne droite entre ses deux bouts (et long d'au moins ~1/70 de l'image) est ramené exactement sur cette droite. Les courbes réelles ne sont pas touchées. Option `straighten` d'`engine.js`, activée par `app.js` (valeur proportionnelle à la résolution). Aire toujours complète, résultat reproductible, adjacences symétriques. Comparatif : `Comparatifs/cmp_straight.png` (gauche : avant, droite : après; les barreaux du portail).
- **`index.html`** : valeurs de départ 13 couleurs / fusion 40 px² / 2 000 px; case **Brouillon** (export SVG imprimable même si des zones n'ont pas de lettre, pour retouche dans CorelDraw).
- Tests : 24 passent (les 14 d'origine + 10 nouveaux).

---
## Mise à jour : fusion des zones sans lettre + correction (3 décembre)
- **Correction importante** : le redressement des droites déplaçait parfois des points du bord de la page, ce qui faisait échouer la validation (« La somme des aires vectorielles diffère… ») et bloquait l'export. Les points du bord ne bougent plus. Test ajouté.
- **Nouveau** : case « Fusionner les zones trop petites pour une lettre » (cochée par défaut). Après la segmentation, chaque zone où aucune lettre ne tient est fusionnée avec sa voisine de couleur la plus proche (jusqu'à 4 tours). Fonction `mergeSections` dans `engine.js`.
- Exemple : Tour Eiffel (illustration de GPT) → 798 zones dont 328 sans place pour une lettre → 470 zones, toutes avec une lettre, aucune autre erreur de validation. Les formes sont toutes fermées (vérifié par remplissage).
- Tests : 26 passent.

---
## Mise à jour : lisibilité de la charte de couleurs (3 décembre)
- Le texte dans les rectangles de la charte est foncé sur les couleurs claires et blanc sur les couleurs foncées (avant : blanc avec contour noir, illisible sur les teintes pâles). `document.js`.
- Réglage du contraste de l'image de départ : dans le prétraitement, **Contraste +15** et **Saturation +10** donnent un ciel moins « heure dorée » et une eau plus profonde sur la Tour Eiffel; +30 / +25 est trop fort.

---
## Mise à jour : trois niveaux (3 décembre)
Niveaux conservés : **Débutant**, **Intermédiaire**, **Avancé** (+ Personnalisé). « Adulte avancé » devient « Avancé »; l'ancien « Avancé » et « Expert » sont retirés.
| Niveau | Couleurs | Fusion sous | Lissage | Tour Eiffel (zones, toutes avec lettre) |
|---|---:|---:|---:|---:|
| Débutant | 6 | 800 px² | fort | 144 |
| Intermédiaire | 9 | 250 px² | moyen | 293 |
| Avancé | 13 | 40 px² | normal | 538 |
Tous à 2 000 px. Comparatif : `Comparatifs/eiffel_trois_niveaux.png`.

---
## Mise à jour : lisibilité, charte à gauche, icône (3 décembre)
- Valeurs de départ plus lisibles : lignes `#7a7a7a` à 0,13 mm (avant `#bcbcbc`, 0,09), lettres `#555555` (avant `#aaaaaa`). Les projets déjà enregistrés gardent leurs anciennes valeurs.
- La charte de couleurs est alignée à gauche, sur le bord gauche du dessin.
- Icône (crayon) : `icons/`, `manifest.webmanifest` et balises dans `index.html`. Sur iPad/iPhone : Safari, bouton Partager, « Sur l'écran d'accueil ».
