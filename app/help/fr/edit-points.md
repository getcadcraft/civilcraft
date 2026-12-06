---
title: Modifier un point topographique
summary: Modifier le numéro, les coordonnées, l’altitude ou la description d’un point, ou le faire glisser à un nouvel emplacement sur le plan.
keywords: modifier un point, déplacer un point, changer l’altitude, renuméroter, numéro de point, description, glisser, nord, est, fixer un point, tir erroné
from: 235d8727
---

Un tir erroné, une mauvaise hauteur de jalon, une description mal saisie : corrigez le seul point, et la surface suit.

## Modifier les valeurs d’un point

1. Avec {{ui:Sélectionner}}, cliquez sur le point sur le plan. Les **Propriétés** affichent son numéro, son Est, son Nord, son altitude et sa description dans des cases.
2. Saisissez la nouvelle valeur et appuyez sur {{key:Enter}} (ou cliquez ailleurs). Laissez **Altitude** vide pour un point sans altitude.
3. La surface, les courbes de niveau et tout ce qui en dépend se mettent à jour aussitôt.

Chaque modification est une étape : {{key:Mod+Z}} l’annule et {{key:Mod+Y}} la rétablit. Une valeur que CivilCraft ne peut pas utiliser (un numéro déjà pris par un autre point, des lettres dans une coordonnée) est refusée : la case est encadrée et la barre d’état indique pourquoi.

**Seconde lecture** est un nombre facultatif pour le point (utilisé seulement par la méthode de courbes de niveau Cokrigeage, voir [Courbes de niveau](topic:contours)). Saisissez-en un, ou laissez la case vide. Un point créé depuis un bloc ou lu dans une colonne peut en porter un aussi.

Une nouvelle description (code) crée un nouveau groupe de points, comme le fait un import (voir [Construire une surface](topic:build-surface)).

## Déplacer un point sur le plan

1. Sélectionnez le point (il reçoit un anneau).
2. Faites glisser l’anneau. La barre d’état indique l’Est et le Nord où il ira.
3. Relâchez pour le déplacer ; son altitude reste la même. Appuyez sur {{key:Esc}} avant de relâcher pour le remettre en place.

## Les lignes de rupture suivent le point

Une ligne de rupture tracée avec l’outil {{ui:Ligne de rupture}} copie les points qu’elle traverse. Lorsque vous déplacez un point ou modifiez son altitude, les sommets de la ligne de rupture qui s’y trouvent le suivent, dans la même étape. Les groupes de lignes de rupture créés à partir des descriptions sont toujours reconstruits à partir des points.

:::note
Une surface lue depuis un fichier LandXML conserve ses propres triangles : les modifications de points ne la changent qu’après {{ui:Reconstruire la surface à partir des points}}.
:::

## Points de projet

Un point de projet est un point que vous placez vous-même, et non un point lu dans un fichier de levé. Ouvrez l’onglet **Géométrie** (dans la disposition de barre d’outils : **Surface**, **Plus**), choisissez **Point de projet** et cliquez sur le plan : le clic s’accroche aux points topographiques et de projet, aux sommets et arêtes des lignes caractéristiques, et aux angles des plateformes ou des tracés (maintenez {{key:Alt}} pour ne pas accrocher). Son altitude est celle saisie dans la barre, sinon celle de l’élément accroché (l’altitude de la ligne caractéristique à cet endroit, celle du point lui-même), sinon le terrain naturel. Le numéro est le prochain libre, ou le suivant dans la plage de projet que vous saisissez dans la barre (par exemple 5000 à 5099). Chaque clic est une étape d’annulation.

Les points de projet sont dessinés en losanges rouges avec leur numéro, leur altitude et leur description. Ils se modifient, se déplacent, se suppriment, se sélectionnent, s’ajoutent à un terrain, s’accrochent, s’implantent et s’exportent exactement comme les points topographiques, et sont enregistrés dans le fichier de projet (une version antérieure les lit comme des points topographiques). Ils ne servent jamais à construire le terrain naturel.

## Groupes de points

**Surface**, **Plus**, **Groupes de points…** conserve des groupes nommés de points pour les rapports, les exports et les modifications en lot. Un groupe se forme par des règles (le code de description avec `*` et `?`, la description entière, les numéros de points comme `1-100, 205`, levé ou projet, une plage d’altitude), plus des listes de points à inclure ou exclure. Les groupes suivent les points lorsqu’ils changent. Depuis un groupe, vous pouvez afficher ou masquer ses points sur le plan, sélectionner ses membres, les modifier ensemble (définir, ajouter ou remplacer du texte dans la description, relever ou abaisser l’altitude), ouvrir un tableau de rapport, le télécharger en CSV, exporter les points en PNEZD, ou les ajouter à un terrain. Les groupes automatiques par clé de description fonctionnent comme avant.

## Onglet Géométrie, boutons Choisir et boutons de point

Sur le ruban, l’onglet **Géométrie** contient les outils dont chaque discipline part : **Points** (Point de projet, Groupes de points), **Tracés**, **Profils**, **Coupes** et **Importer et exporter** (LandXML, Importer des données SIG, Exporter des données SIG). Les points ne font pas toujours partie d’une surface : les limites de propriété, les repères d’emprise, les points de canevas de levé, les points « tels que construits », les repères de crue et les points de projet provisoires vivent tous ici.

Sélectionnez un seul point : ses propriétés affichent un bouton **Choisir** à côté de **Est**, **Nord** et **Altitude**. Appuyez dessus, puis cliquez sur le plan. Le clic s’accroche (maintenez {{key:Alt}} pour ne pas accrocher). L’Est et le Nord prennent tous deux l’emplacement accroché. L’altitude prend celle de l’élément accroché (un point topographique, un sommet ou un angle, ou une ligne à cet endroit), sinon celle du terrain ; la ligne d’état indique laquelle. Chaque choix est une étape d’annulation.

Faire glisser un point sur le plan s’accroche aussi, aux points, sommets, angles et lignes, mais jamais au point lui-même.

Sous les champs se trouve une rangée de boutons pour les raccourcis de point : ajouter des points à la sélection, retirer des points de la sélection, sélection par cadre, copier, dupliquer, supprimer et tout désélectionner. Ajouter, retirer et sélection par cadre restent actifs jusqu’à ce que vous appuyiez de nouveau sur le bouton ou sur {{key:Esc}} ; tant que l’un est actif, un clic simple (ou un glisser simple pour le cadre) fait ce que font {{key:Shift}}+clic et {{key:Shift}}+glisser. Les raccourcis fonctionnent toujours une fois que vous avez cliqué sur le plan : {{key:Shift}}+clic, {{key:Shift}}+glisser un cadre, {{key:Mod+C}}, {{key:Mod+D}} (les copies suivent le pointeur jusqu’à ce que vous cliquiez pour les placer), {{key:Delete}} et {{key:Esc}}.
