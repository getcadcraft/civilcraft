---
title: Lire les courbes de niveau, les altitudes et les pentes
summary: Régler l’équidistance des courbes et les courbes maîtresses, afficher les bandes d’altitude, les flèches de pente et les triangles, et lire les altitudes du terrain sous le pointeur.
keywords: courbes de niveau, équidistance, courbes maîtresses, étiquettes, bandes d’altitude, flèches de pente, triangles, cote ponctuelle, analyse de surface, analyse d’altitude, analyse de pente
from: 41170ae7
---

La surface est montrée avec ses courbes de niveau dès qu’elle existe. Tout ce qui est traité dans cette rubrique se règle sous **Affichage** dans le panneau de gauche. Les réglages d’affichage ne modifient que ce que vous voyez (et ce que vous exportez) ; ce ne sont pas des étapes d’annulation.

## Régler l’équidistance

1. Sous **Affichage**, choisissez une valeur dans {{ui:Courbes tous les}}.
   - En pieds : 0.25, 0.5, 1, 2, 5, 10 ou 20 ft.
   - En mètres : 0.1, 0.25, 0.5, 1, 2, 5 ou 10 m.
2. Choisissez **Maîtresses tous les** : la 2e, la 4e, la 5e ou la 10e courbe.
   Les courbes maîtresses sont tracées plus épaisses et étiquetées avec leur altitude. Elles tombent sur des multiples entiers de l’écart des maîtresses (avec des courbes de 1 ft et une maîtresse sur 5 : 245, 250, 255 …).
3. Désactivez {{ui:Cotes des courbes de niveau}} si les étiquettes encombrent un petit tracé.

Un nouveau projet commence à 1 unité avec une courbe maîtresse sur 5. Les courbes se plient aux lignes de rupture ; si elles coupent en ligne droite une ligne d’écoulement ou une crête, cette ligne n’est pas encore une ligne de rupture (voir [Construire et affiner la surface](topic:build-surface)).

:::note
Les courbes ne sont tracées que s’il y a au plus 2 000 niveaux entre le point le plus bas et le point le plus haut. Sur un site très accidenté avec une équidistance très petite, le plan n’affiche aucune courbe : choisissez une équidistance plus grande.
:::

## Lisser les courbes

Les courbes sont tracées en tronçons droits, un par triangle de la surface, si bien qu’elles tournent un petit coude à chaque arête de triangle. **Lissage des courbes** sous **Affichage** arrondit ces angles :

- **Aucun (tronçons droits)** : les lignes telles qu’elles ont été tracées. C’est ce que montre un dessin nouveau ou ancien.
- **Léger** : angles légèrement arrondis. Une ligne ne se déplace jamais de plus de 10 % du chemin vers la courbe suivante, et jamais plus loin de son tronçon droit que le sixième de la longueur de ce tronçon.
- **Fort** : une courbe fluide. Une ligne ne se déplace jamais de plus de 25 % du chemin vers la courbe suivante, et jamais plus loin de son tronçon droit que le tiers de la longueur de ce tronçon.

Avec l’un ou l’autre choix, une courbe lissée croise toujours chaque arête de triangle au même point que la courbe tracée, reste à l’intérieur du triangle que chaque tronçon traverse, et ne peut donc jamais en croiser ou toucher une autre. Là où une courbe croise une ligne de rupture ou le contour, elle garde son coude vif. Les lignes lissées sont celles qui sont tracées et exportées (DXF, DWG, PDF, SIG et 3D), avec plus de sommets que les lignes tracées.

Le lissage ne modifie que les lignes dessinées. Les altitudes, les volumes, les profils et les coupes sont toujours lus sur la surface elle-même. Une courbe qui passe exactement par des points topographiques (un point à 250.00 sur la courbe 250) garde un petit coude à chacun de ces points.

## Comment la surface sous les courbes est construite

Les courbes suivent la surface, et la surface suit la **Méthode des courbes de niveau** sous **Surface** dans le panneau de gauche. La valeur par défaut, **Triangulation avec interpolation linéaire**, relie vos points en triangles et conserve exactement chaque point et chaque ligne de rupture. Les autres méthodes ajustent d’abord une grille régulière aux points (krigeage, courbure minimale, voisin naturel, distance inverse et autres), ce qui donne des courbes plus arrondies entre les points, mais elles ne passent pas exactement par chaque point ; le rapport de surface sous **Surface** indique l’écart à vos points.

**ABOS (approximation par lissage)** est l’une des méthodes sur grille. Elle a deux réglages propres : **Lissage** (0.5 pour commencer ; plus bas = plus lisse) et **Précision** (1 pour commencer : la surface est ramenée à 1 % de l’étendue des altitudes du site aux points ; saisissez un nombre plus petit pour un ajustement plus serré). Si elle ne peut pas atteindre la précision sur la grille dont elle dispose, le rapport de surface le signale : saisissez un **Pas de grille** plus petit.

**Cokrigeage (l’altitude aidée par une seconde lecture)** est aussi une méthode sur grille. Elle sert pour un terrain où un second nombre est mesuré sur certains points (une profondeur, une épaisseur, un niveau) qui suit l’altitude : lorsque vous ajoutez des points depuis les blocs d’un dessin, vous pouvez garder un attribut de bloc comme **Seconde lecture** du point (voir [Ouvrir un dessin DWG ou DXF](topic:open-dwg-dxf)). Un point peut porter une seconde lecture sans aucune altitude ; un tel point n’aide que l’estimation et n’est jamais un point du terrain. La méthode utilise une structure sphérique pour les altitudes, la seconde lecture et leur covariation, et donne la corrélation croisée du rapport de surface ainsi que le nombre de points portant une seconde lecture. Elle exige une seconde lecture sur au moins 8 points, dont au moins 8 avec une altitude ; avec moins, ou aucun, il s’agit de krigeage, et le rapport de surface le dit. Un point reçoit une seconde lecture depuis un attribut de bloc (voir ci-dessus), depuis une colonne du fichier que vous importez ([Importer une liste de points](topic:import-points#give-points-a-second-reading)), ou saisie dans sa case **Seconde lecture** sous **Propriétés** ([Modifier des points](topic:edit-points#change-a-points-values)) ; les points d’un fichier de levé sans une telle colonne, d’un nuage ou créés par un outil de projet n’en portent aucune. Si la seconde lecture ne suit pas l’altitude, le cokrigeage ne fait pas mieux que le krigeage, et peut même être un peu moins bon : comparez l’écart quadratique moyen (RMS) dans le rapport de surface.

## Construire une zone avec sa propre méthode

Une méthode pour tout le site est le point de départ. Pour construire une partie du terrain d’une autre façon (krigeage dans un bassin, distance inverse sur un coteau), tracez ou choisissez un contour fermé, puis, dans {{ui:Propriétés}} sans rien de sélectionné, ouvrez **Fusion et découpe** et cliquez sur {{ui:Ajouter une zone de terrain}}. Choisissez la **Forme**, puis, sous **Méthode du terrain à l’intérieur**, la méthode de cette zone et sa propre **Puissance** ou son **Lissage** et sa **Précision**, lorsque la méthode les a (voir [Fusion et découpe](topic:merge-and-clip#build-the-ground-inside-a-shape-a-different-way)).

La surface est construite avec la méthode de tout le site partout, puis une seconde fois avec la méthode de la zone ; à l’intérieur du bord de la zone, les deux se fondent sur deux pas de grille, si bien qu’il n’y a aucun saut de surface au bord. Le pas de grille est celui de la surface entière. Le rapport de surface a une ligne pour chaque zone, indiquant la méthode utilisée. Le choix {{ui:Identique à toute la surface}} construit la zone comme le reste.

## Lire une altitude en un point quelconque

Placez le pointeur sur le plan. La barre d’état affiche :

- **E** et **N** sous le pointeur
- **Terrain** et l’altitude du terrain naturel en ce point, interpolée sur le triangle sous le pointeur
- **Terrassé** et l’altitude projet, lorsqu’une plateforme ou un corridor a modifié le terrain
- « Hors de la surface » en dehors de la surface

Pour lire exactement un point topographique, choisissez {{ui:Sélectionner}} et cliquez sur le point : le panneau de droite affiche son numéro, son Est, son Nord, son altitude, sa description et son groupe.

## Afficher les bandes d’altitude

1. Cochez {{ui:Tranches d’altitude}}.
   La surface est remplie de couleur, du bas (bleu-vert) au haut (ocre-brun). Une légende sous les cases liste la plage d’altitude de chaque bande.
2. Choisissez le nombre de bandes dans **Bandes** : 5, 8, 10 ou 12. Les bandes divisent l’étendue entre l’altitude la plus basse et la plus haute en pas égaux.

Les bandes ne servent qu’à regarder. Elles ne sont pas exportées en DXF ni tracées en PDF.

## Afficher les flèches de pente

Cochez {{ui:Flèches de pente}}. Une courte flèche sur chaque triangle assez grand pour en contenir une indique la descente. Les triangles plats n’en reçoivent aucune. Les flèches servent à vérifier rapidement le sens d’écoulement ; la valeur de pente elle-même n’est pas encore affichée.

## Afficher les triangles, les points et les arêtes

- {{ui:Triangles}} trace les arêtes du TIN. Activez-le pour vérifier comment la surface relie les points, surtout le long des lignes de rupture et à l’extérieur.
- {{ui:Points}} trace chaque point topographique ; {{ui:Libellés de points}} ajoute son numéro, son altitude et sa description (ou moins : voir **Libellés de points** dans [Paramètres de CivilCraft](topic:settings)).
- {{ui:Lignes de rupture}} trace les lignes de rupture (et le contour) en orange.
- {{ui:Bord de la surface}} trace le contour de la surface.

## Existant ou projet

Une fois qu’une plateforme ou un corridor se terrasse sans problème, **Surface** sous **Affichage** propose {{ui:Projet (terrassé)}}. Les courbes, bandes et flèches montrent alors la surface projet terrassée, pour voir le nouveau terrain et l’entrée en terre autour. Revenez à {{ui:Terrain naturel}} pour voir le levé.

## Ce qui est exporté

Les sorties DXF et PDF suivent ces réglages : ce que vous avez désactivé n’est pas écrit, et les courbes sont celles de la surface affichée. Les bandes d’altitude ne sont jamais exportées.
