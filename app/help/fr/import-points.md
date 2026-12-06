---
title: Importer des points topographiques
summary: Ouvrir un fichier de points CSV ou texte, vérifier l’ordre des colonnes dans la boîte de dialogue Importer les points, corriger les lignes illisibles et classer les points en groupes.
keywords: importer des points, csv, txt, pnezd, penzd, fichier de points, levé, points de calcul, groupes de points, colonnes, nord est
from: 96460ef8
---

Un fichier de points est un fichier texte avec un point par ligne : numéro de point, nord, est, altitude et description, dans un certain ordre, séparés par des virgules, des tabulations, des points-virgules ou des espaces. CivilCraft le lit dans le navigateur et construit aussitôt une surface à partir de lui.

## Avant de commencer

- Connaissez l’ordre des colonnes si possible (PNEZD et PENZD se ressemblent pour un ordinateur).
- Connaissez ses unités. CivilCraft ne convertit rien : réglez **Unités** dans le panneau de gauche pour qu’elles correspondent au fichier (voir [Unités, stations et formats de nombres](topic:units-and-stations)).
- Les coordonnées peuvent être grandes (les nord et est en système state plane à plusieurs millions sont acceptés).

## Importer le fichier

1. Cliquez sur {{ui:Ouvrir}} dans la barre d’outils, ou appuyez sur {{key:Mod+O}}, et choisissez le fichier. Vous pouvez aussi le faire glisser sur le plan.
   La boîte de dialogue **Importer les points** s’ouvre, avec le nom du fichier, une liste **Colonnes** réglée sur {{ui:Détecter}}, une ligne de synthèse et les six premiers points.
2. Lisez la ligne de synthèse. Elle indique combien de points ont été lus, dans quel ordre de colonnes, comment cet ordre a été trouvé, et ce qui sépare les colonnes. Les trois façons de trouver l’ordre :
   - « depuis la ligne d’en-tête » : la première ligne nomme ses colonnes (Point, Nord, Est, Altitude, Description, ou X, Y, Z …). C’est le plus sûr.
   - « choisi » : vous avez choisi un ordre dans **Colonnes**.
   - « deviné d’après le nombre de colonnes et votre réglage de lignes de point (PNEZD) — vérifiez que le nord et l’est ne sont pas inversés » : il n’y avait pas d’en-tête utilisable. Si vos fichiers commencent d’habitude par l’est, réglez **Lignes de points** sur P, E, N, Z, D dans [Paramètres de CivilCraft](topic:settings).
3. Vérifiez le tableau d’aperçu. Ses colonnes sont toujours **Point**, **Nord**, **Est**, **Altitude**, **Description**, quel que soit l’ordre du fichier. Les nord et est d’un site réel ont en général des ordres de grandeur nettement différents : si on dirait qu’ils sont inversés, la devinette était fausse.
4. Si l’ordre est mauvais, choisissez le bon dans **Colonnes** (par exemple {{ui:PENZD — point, X (est), Y (nord), Z, description}}). La synthèse et l’aperçu se mettent à jour aussitôt.
5. Regardez sous l’aperçu **Lignes non lues**. Chaque ligne indique son numéro dans le fichier, la raison et le début de la ligne. Voir [Lignes non lues](topic:import-points#rows-that-are-not-read).
6. Cliquez sur {{ui:Importer}}.
   Les points apparaissent sur le plan, la vue fait un zoom sur eux et la surface se construit. La barre d’état indique par exemple « 276 points importés depuis site.csv ; surface : 546 triangles. »

Si le projet n’avait pas encore de nom, il prend celui du fichier.

## Donner aux points une seconde lecture

Si le fichier a, après les colonnes des points, une colonne qui contient un autre nombre mesuré à chaque point (une profondeur, une épaisseur, un niveau), la boîte de dialogue affiche **Seconde lecture (pour le cokrigeage)** sous **Colonnes**. Elle commence sur {{ui:Aucune}} : rien n’est deviné. Choisissez la colonne (nommée d’après la première ligne du fichier lorsqu’il y en a une) et la synthèse ajoute combien de points portent une lecture, et combien n’en avaient aucune qui soit un nombre (une cellule vide ou un mot). La lecture est conservée avec chaque point et utilisée seulement par la méthode de courbes de niveau **Cokrigeage** ([Courbes de niveau](topic:contours)). Placez la colonne après la description, séparée par des virgules, des tabulations ou des points-virgules ; avec des espaces entre les colonnes, la description doit être un seul mot.

## Vérifier les groupes

Chaque point appartient à un groupe nommé d’après le **premier mot de sa description**, en majuscules : « GRD », « FL 12 » et « fl » sont les groupes GRD, FL et FL. Les points sans description vont dans « (sans description) ».

1. Regardez le tableau sous **Points** dans le panneau de gauche : groupe, nombre de points et un choix **Surface**.
2. Chaque groupe commence comme {{ui:Points}}. Passez en {{ui:Ligne de rupture}} les lignes d’écoulement, bords de chaussée, arêtes et pieds de talus, crêtes et lignes codées similaires. Réglez sur {{ui:Écarté}} les groupes qui ne doivent pas façonner le terrain (points de canevas, sommets d’arbres, poteaux levés au sommet).
3. Cliquez sur un point sur le plan (avec {{ui:Sélectionner}}) pour voir son numéro, ses coordonnées, son altitude, sa description et son groupe dans le panneau de droite.

:::warning
Un groupe de lignes de rupture relie **tous** ses points en **une** seule ligne, dans l’ordre des numéros. Cela fonctionne lorsque chaque ligne codée a été levée dans l’ordre, avec son propre code. Deux lignes d’écoulement séparées codées toutes deux « FL » deviennent une seule ligne en zigzag entre elles. Si vos codes sont partagés, utilisez l’outil {{ui:Ligne de rupture}} pour cliquer sur les points de chaque ligne (voir [Construire et affiner la surface](topic:build-surface)).
:::

## Lignes non lues

| Raison affichée | Ce que cela signifie | Que faire |
|---|---|---|
| « le nord ou l’est n’est pas un nombre » | Une colonne de coordonnées contient du texte | Vérifiez l’ordre des colonnes, ou une ligne de texte perdue au milieu du fichier |
| « l’altitude n’est pas un nombre » | La colonne d’altitude contient du texte | Mauvais ordre de colonnes, ou une description dans la colonne d’altitude |
| « aucun numéro de point » | La colonne de point est vide | Numérotez le point, ou choisissez un ordre sans P (NEZD, NEZ …) : les points sont alors numérotés 1, 2, 3 … |
| « le point 12 apparaît deux fois (le premier est conservé) » | Deux lignes partagent un numéro | Renumérotez l’une d’elles dans le fichier si les deux sont de vrais tirs |
| « 3 colonnes, 5 attendues (PNEZD) » | La ligne est trop courte | Une ligne cassée, ou le mauvais ordre de colonnes |

Un point sans altitude est conservé, mais n’est pas utilisé dans la surface. Les **Données des points** indiquent combien de points ont une altitude.

Les lignes commençant par `#`, `;` ou `//` sont des commentaires et sont ignorées. Les lignes vides sont ignorées.

## Remplacer ou ajouter des points

Importer à nouveau **remplace** tous les points ; il n’ajoute pas à eux. Vos tracés, plateformes, canalisations, lignes de rupture tracées et contour restent. L’historique d’annulation est effacé ; enregistrez donc le projet d’abord si vous voulez peut-être retrouver les anciens points. Pour combiner deux fichiers, réunissez-les dans un éditeur de texte ou un tableur avant d’importer (attention aux numéros de points répétés).

Les points ne peuvent pas encore être déplacés, modifiés ou supprimés dans CivilCraft. Corrigez-les dans le fichier et importez de nouveau.

## Liens

- [Formats de fichiers de points](topic:point-file-formats) : chaque ordre de colonnes et la façon dont les en-têtes sont reconnus.
- [Construire et affiner la surface](topic:build-surface).
