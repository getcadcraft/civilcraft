---
title: Clavier et souris
summary: Chaque raccourci clavier et chaque action de souris, pavé tactile et écran tactile dans CivilCraft, regroupés, avec les différences de navigateur et de plateforme.
keywords: clavier, raccourcis, touches, souris, pavé tactile, tactile, panoramique, zoom, pincement, molette, clic droit, mac, touche commande
from: b6a25bd3
---

Les touches d’une seule lettre fonctionnent lorsque vous ne saisissez pas dans une case. Les raccourcis avec {{key:Mod}} utilisent Commande sur Mac et Ctrl ailleurs. Voir aussi [Touches dans le navigateur](common:keys).

## Fichiers et modifications

| Touche | Action |
|---|---|
| {{key:Mod+O}} | Ouvrir un fichier de points, LandXML ou projet |
| {{key:Mod+S}} | Enregistrer le projet (télécharge un fichier `.civilcraft`) |
| {{key:Mod+P}} | Tracer le plan en PDF (ouvre la boîte de tracé, et non l’impression du navigateur) |
| {{key:Mod+Z}} | Annuler |
| {{key:Mod+Y}} | Rétablir |
| {{key:Delete}} | Supprimer les points topographiques sélectionnés, le tracé, la plateforme, le regard, la canalisation ou le PIV |
| {{key:Mod+C}} | Copier les points topographiques sélectionnés (aussi sous forme de lignes de points pour un tableur) |
| {{key:Mod+X}} | Couper les points topographiques sélectionnés |
| {{key:Mod+V}} | Coller des points : ils suivent le pointeur, cliquez où les placer |
| {{key:Mod+Shift+V}} | Coller à la même position : aux coordonnées propres des points |
| {{key:Mod+D}} | Dupliquer les points sélectionnés : une copie suit le pointeur |
| {{key:Mod+A}} | Sélectionner tous les points topographiques |
| {{key:Esc}} | Ne rien sélectionner (et annuler un collage) |

{{key:Mod+S}}, {{key:Mod+O}} et {{key:Mod+P}} fonctionnent même lorsque vous saisissez dans une case. {{key:Mod+Z}} et {{key:Mod+Y}} dans une zone de texte annulent votre saisie, comme d’habitude ; il en va de même pour {{key:Mod+C}}, {{key:Mod+X}}, {{key:Mod+V}} et {{key:Mod+A}} : dans une case, ils copient, coupent, collent et sélectionnent son texte. Avec du texte sélectionné sur la page (dans un panneau), {{key:Mod+C}} copie ce texte. {{key:Mod+Shift+Z}} ne fait rien dans CivilCraft : utilisez {{key:Mod+Y}} ou le bouton {{ui:Rétablir}}.

:::mac
La touche Mac libellée **delete** correspond à {{key:Backspace}} pour le navigateur. Pour supprimer une sélection, appuyez sur {{key:Delete}} (Fn et supprimer), ou choisissez {{ui:Supprimer}} dans le menu {{ui:Plus}} de la barre d’outils.
:::

## Outils

| Touche | Outil |
|---|---|
| {{key:V}} | {{ui:Sélectionner}} |
| {{key:M}} | {{ui:Mesurer}} : distances, aires et pentes sur le plan ([Mesurer](topic:measure)) |
| {{key:A}} | {{ui:Tracé en plan}} |
| {{key:G}} | {{ui:Plateforme}} |
| {{key:P}} | {{ui:Canalisations}} |
| {{key:B}} | {{ui:Ligne de rupture}} |
| {{key:O}} | {{ui:Contour}} |
| {{key:R}} | Afficher ou masquer la vue de profil |
| {{key:I}} | Activer ou désactiver {{ui:Ajouter des PIV}} (ouvre la vue de profil si elle est fermée) |
| {{key:F}} | {{ui:Ajuster}} : tout afficher |
| {{key:D}} | {{ui:3D}} : afficher le site en 3D, ou revenir au plan |
| {{key:E}} | Afficher ou masquer les pentes et altitudes le long de chaque ligne caractéristique (à l’écran seulement) |

Appuyer de nouveau sur la touche de l’outil actif revient à {{ui:Sélectionner}}. Les lettres avec Maj ne font rien.

## Pendant le dessin

| Touche | Action |
|---|---|
| {{key:Enter}} | Terminer le tracé, la plateforme, la série de canalisations, la ligne de rupture ou le contour |
| {{key:Backspace}} | Supprimer le dernier point cliqué |
| {{key:C}} | Ligne caractéristique : activer ou désactiver les courbes tangentes (si elles sont activées, chaque sommet cliqué est un PI avec une courbe du rayon indiqué dans la barre) |
| {{key:R}} | Ligne caractéristique, courbes activées : prendre le rayon depuis un point que la courbe traverse |
| {{key:Esc}} | Annuler le dessin (ou le collage) ; appuyé de nouveau (ou sans rien de dessiné), revenir à {{ui:Sélectionner}} et effacer la sélection |

## Vue du plan

| Touche ou action | Résultat |
|---|---|
| Molette | Zoom avant ou arrière au pointeur |
| Glisser sur un espace vide | Panoramique (dans n’importe quel outil ; un simple clic reste un clic ; avec {{key:Shift}} maintenu, dessine un cadre de sélection) |
| Glisser avec le bouton central | Panoramique |
| Glisser avec le bouton droit | Panoramique (aucun menu ne s’ouvre) |
| {{key:Space}} et glisser | Panoramique |
| Clic | Sélectionner (avec {{ui:Sélectionner}}), ou placer un point (avec un outil de dessin) |
| {{key:Shift}} et clic | Ajouter un point topographique à la sélection, ou le retirer |
| {{key:Shift}} et glisser | Dessiner un cadre : les points topographiques à l’intérieur sont ajoutés à la sélection. Contournez-les pour un [lasso](topic:lasso-selection) |
| {{key:Space}} pendant le tracé d’un lasso | Fenêtre, puis capture, puis clôture |
| Clic pendant le collage | Pose les points collés ici ({{key:Enter}} les place à leurs propres coordonnées) |
| Glisser une poignée | Déplacer un PI, un angle de plateforme ou un regard (une étape d’annulation) |
| {{key:Up}} {{key:Down}} {{key:Left}} {{key:Right}} | Panoramique, lorsque le plan a le focus (cliquez-le d’abord) |
| {{key:Plus}} et {{key:Minus}} | Zoom avant et arrière au centre, lorsque le plan a le focus |

La touche = zoome comme {{key:Plus}}, donc vous n’avez pas besoin de Maj.

## Vue de profil

| Action | Résultat |
|---|---|
| Clic avec {{ui:Ajouter des PIV}} activé | Ajouter un PIV à cet endroit |
| Clic sur un PIV | Le sélectionner |
| Glisser un PIV | Le déplacer (une étape d’annulation) |
| {{key:Delete}} ou {{key:Backspace}} | Supprimer le PIV sélectionné ({{key:Backspace}} seulement lorsque la vue de profil a le focus) |

La vue de profil ne zoome ni ne se déplace.

## Écran et aide

| Touche | Action |
|---|---|
| {{key:F1}} | Ouvrir ou fermer cette aide (le panneau latéral) ; {{ui:Aide}} dans la barre de l’application fait de même |
| {{key:Esc}} | Fermer le panneau d’aide lorsqu’il est ouvert |
| {{key:Ctrl+Shift+F}} | Faire défiler les modes d’écran : plein écran, plein écran avec les barres masquées, normal |
| {{key:Esc}} | Quitter le plein écran (touche du navigateur) |

{{key:F1}} atteint l’aide avant que CivilCraft le voie, donc il fonctionne dans n’importe quel outil. Sur la plupart des claviers Mac, appuyez sur fn avec F1, ou cliquez sur {{ui:Aide}}. {{key:Ctrl+Shift+F}} utilise la touche Contrôle sur toutes les plateformes, y compris un Mac. Voir [Utiliser l’aide](common:help) pour savoir comment chercher dans cette aide.

## Souris, pavé tactile et écran tactile

:::mouse
- La molette zoome au pointeur. Une souris à molette libre zoome vite : donnez-lui des crans courts.
- Faites un panoramique avec n’importe quel glisser sur un espace vide, le bouton central, le bouton droit, ou {{key:Space}} et glisser.
:::

:::mac
Sur un pavé tactile Mac :

- Le défilement à deux doigts **zoome** (il ne fait pas de panoramique), et le pincement zoome aussi.
- Pour faire un panoramique, appuyez et glissez sur un espace vide avec un doigt, ou maintenez {{key:Space}} et glissez.
- Un clic à deux doigts (clic droit) n’ouvre aucun menu et ne fait rien par lui-même.
:::

:::touch
Sur un écran tactile :

- Le premier contact rend les boutons et les lignes de menu à la taille du doigt.
- Touchez pour sélectionner ou placer un point ; un doigt glissé sur un espace vide fait un panoramique. Un appui peut trembler un peu : il ne fait un panoramique qu’après que le doigt a bougé d’environ 10 pixels.
- Deux doigts pincent pour zoomer et se déplacent ensemble pour un panoramique.
- Glissez une poignée ou un PIV avec un doigt. Les poignées prennent la largeur d’un doigt autour d’elles.
- Pendant le tracé d’un alignement, d’une plateforme, d’une ligne de rupture, d’un contour, d’une série de canalisations, d’une ligne caractéristique ou d’une parcelle, une barre au-dessus du plan propose {{ui:Terminer}} ({{key:Enter}}), {{ui:Annuler le point}} ({{key:Backspace}}) et {{ui:Annuler}} ({{key:Esc}}). Un appui long (une demi-seconde sans bouger) termine aussi.
- Dans {{ui:Sélectionner}}, un appui long sur un point topographique l’ajoute à la sélection, ou le retire, comme le fait {{key:Shift}}+clic.
- Dans la vue 3D, un doigt orbite, deux doigts pincent et déplacent, et un tapotement sélectionne.
- Il n’y a pas de survol au tactile : les indications de la barre d’état ne se mettent à jour que lorsqu’un doigt est posé.
:::

## Raccourcis du navigateur prioritaires

Certaines touches appartiennent au navigateur et n’atteignent jamais CivilCraft, par exemple {{key:Mod+W}} (fermer l’onglet), {{key:Mod+T}} (nouvel onglet), {{key:Mod+N}} (nouvelle fenêtre) et {{key:F11}} (plein écran dans les navigateurs Windows et Linux). CivilCraft ne les utilise pas. Si un raccourci ouvre quelque chose dans le navigateur, cliquez une fois sur le plan pour que la page ait le focus, et réessayez.

## Où se trouve Déplacer

Il n’y a pas de commande Déplacer : choisissez {{ui:Sélectionner}} et faites glisser un point ou un sommet, ou modifiez ses coordonnées dans {{ui:Propriétés}}. Voir [Modifier des points](topic:edit-points).
