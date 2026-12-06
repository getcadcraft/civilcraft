---
title: Gabarits de corridor et gabarits de terrain
summary: Créer de petits gabarits réutilisables (bordure et caniveau, trottoir, mur, fossé), construire un corridor à partir d’eux par station avec gauche et droite séparées, diviser un tracé en plusieurs corridors, et plaquer des couches de matériaux sur un terrain.
keywords: gabarit, gabarits, bibliothèque de gabarits, création de gabarit, coupe type, assemblage, sous-assemblage, composants, codes de points, condition de fin, entrée en terre, fossé, mur de soutènement, bordure, caniveau, trottoir, régions, plage de stations, plusieurs corridors, gauche et droite, gabarit de terrain, terre végétale, chaussée, fondation, plaquer, matériaux, quantités
from: be942855
---

Un **gabarit** est une petite coupe transversale que vous dessinez une fois et réutilisez : des points avec décalages, pentes et codes de points, et des composants avec matériaux. Un corridor peut être construit à partir de gabarits par station, chaque côté avec ses propres gabarits de chaussée et sa propre condition de fin, et les mêmes gabarits peuvent être plaqués sur un terrain.

:::warning
Les gabarits d’exemple sont des valeurs provisoires à partir desquelles partir. Leurs chiffres ne sont tirés d’aucune norme ni d’aucun organisme. Un ingénieur doit vérifier chaque gabarit et chaque valeur que vous lui donnez avant de l’utiliser pour un projet.
:::

## Ouvrir les gabarits

Ouvrez {{ui:Surface}} › {{ui:Plus}} › {{ui:Gabarits de corridor…}} (sur le ruban : l’onglet {{ui:Corridors}} ; ou tapez {{cmd:TEMPLATES}}). La fenêtre comporte trois listes :

- **Dans ce projet** : les gabarits qu’utilisent les corridors et les gabarits de terrain de ce projet. Ils sont enregistrés dans le fichier de projet.
- **Ma bibliothèque** : des gabarits conservés dans ce navigateur et proposés dans chaque projet. Utilisez {{ui:Enregistrer dans Ma bibliothèque}} sur un gabarit de projet pour le conserver.
- **Exemples** : deux voies avec couches, bordure et caniveau, trottoir, entrée en terre, fossé, mur de soutènement, terre végétale sous le terrain, et chaussée sur le terrain. Chacun est marqué « À vérifier par un ingénieur ».

{{ui:Utiliser dans ce projet}} copie un gabarit de bibliothèque ou d’exemple dans le projet. {{ui:Exporter les gabarits de ce projet}} les enregistre dans un fichier `.cctemplates.json`, et {{ui:Importer un fichier}} en lit un dans le projet et dans Ma bibliothèque. Utilisez ce fichier pour partager des gabarits ou les transférer sur un autre ordinateur.

## Créer un gabarit

{{ui:Nouveau gabarit}} (ou {{ui:Modifier}} sur un gabarit de projet) ouvre l’éditeur de gabarit. Dessinez le côté droit, vers l’extérieur à partir du point 0,0 du gabarit ; le côté gauche utilise le même gabarit vers l’extérieur, à gauche.

1. Donnez-lui un nom et un genre : **Chaussée** (le gabarit suivant s’y raccorde à son extrémité), **Condition de fin** (il rejoint le terrain) ou **Gabarit de terrain**.
2. Ajoutez des **valeurs** : des nombres nommés, comme une largeur `w` ou une pente `s`. Une case de nombre, n’importe où dans le gabarit, accepte un nombre ou le nom d’une valeur ; `-t` est la valeur `t` rendue négative. Un corridor peut donner à chaque emploi du gabarit ses propres valeurs, si bien qu’un seul gabarit de bordure sert à toutes les hauteurs de bordure.
3. Ajoutez des **points** dans l’ordre. Chacun est placé à partir d’un point antérieur (ou du point 0,0) selon sa contrainte :

| Contrainte | Place le point |
|---|---|
| Décalage à une pente | Un décalage vers l’extérieur et une pente (montée par course ; −0.02 descend de 2 %) |
| Décalage et montée | Un décalage et une montée |
| Verticale vers le haut ou vers le bas | Une montée seulement |
| Talus jusqu’au terrain | Depuis son point, jusqu’au terrain, au taux de déblai là où le terrain est au-dessus et au taux de remblai là où il est en dessous |
| Jusqu’au terrain | Un décalage, puis verticalement jusqu’au terrain, vers le haut ou vers le bas |
| Mur de soutènement | Un mur de l’épaisseur que vous donnez : en déblai, son sommet rejoint le terrain au parement de la route ; en remblai, la route passe au-dessus et sa face extérieure descend jusqu’au terrain |

   Cochez **Dessus** pour les points que traverse la surface finie. Le dernier point « dessus » est là où commence le gabarit suivant de ce côté. Une **Cible** permet à un corridor de déplacer le point : son décalage ou son altitude vient d’une ligne.
4. Ajoutez des **composants** : des formes fermées passant par des codes de points (`0` est le point 0,0), chacune avec un nom, un matériau et un genre. Leurs surfaces donnent les volumes.

Le dessin suit chaque modification à l’échelle réelle, et la liste en dessous indique ce qui ne va pas (un point qui rejoint le terrain avant la fin, une valeur que le gabarit n’a pas, un composant sans surface). {{ui:Ajouter à ce projet}} ou {{ui:Enregistrer}} le conserve, en une seule étape d’annulation.

## Construire un corridor à partir de gabarits

Sélectionnez un tracé avec un corridor et, dans ses propriétés, cherchez le bloc **Corridor - par gabarits** et activez {{ui:Construire à partir de gabarits par PK}}. Le corridor commence avec les exemples deux voies et entrée en terre des deux côtés.

- **Régions.** Chaque région commence à une station et va jusqu’à la suivante. {{ui:Ajouter une région}} en ajoute une ; modifiez sa station de début dans sa case.
- **Gauche et droite séparées.** Chaque côté de chaque région a sa propre liste de **Chaussée**, du pied de l’axe vers l’extérieur, et sa propre **Condition de fin** : entrée en terre, fossé, mur, ou tout gabarit qui rejoint le terrain. Sans condition de fin, le côté se raccorde au terrain aux talus de déblai et de remblai du corridor. {{ui:Copier de gauche à droite}} copie un côté.
- **Valeurs et cibles.** Sous chaque gabarit d’un côté, une case par valeur (vide = la valeur propre au gabarit) et, pour un point qui prend une cible, la ligne caractéristique ou la ligne d’un autre corridor qui le déplace.
- **Du PK et Au PK** limitent le corridor à une partie du tracé.

Les coupes, les lignes en plan de chaque code de point, la surface projet, l’implantation et les terrassements suivent. Les propriétés listent le volume de chaque composant par côté et par région (méthode des aires d’extrémité moyennes le long de l’axe). Le dévers et les cibles de bord du corridor ne sont pas utilisés tant que le corridor est construit à partir de gabarits.

## Plusieurs corridors sur un tracé

Sous {{ui:Corridors sur ce tracé en plan}}, {{ui:Ajouter un corridor}} ajoute un corridor sur le reste du tracé : le premier corridor reçoit une station de fin au milieu (ou garde la sienne), et le nouveau commence là avec la dernière région de gabarits du premier. Chaque corridor a son propre nom, sa plage de stations, ses gabarits et ses terrassements. Désactivez-en un avec sa case {{ui:Activé}}. Là où deux plages se chevauchent, le corridor le plus récent se raccorde sur le plus ancien.

## Gabarits de terrain

Un gabarit de terrain plaque les couches d’un gabarit sur un terrain à partir de son point 0,0 : une couche sous le point 0,0 va dans le sol (terre végétale à décaper), une couche au-dessus se pose sur le sol (fondation et chaussée sur un parking). Largeurs et pentes n’ont pas d’importance ; seule compte la profondeur de chaque composant au-dessus ou au-dessous du point 0,0.

Ouvrez {{ui:Surface}} › {{ui:Plus}} › **Gabarits de terrain…** (sur le ruban : l’onglet {{ui:Surfaces}}, groupe {{ui:Terrains}} ; ou tapez {{cmd:TERRAINTEMPLATES}}) ; le bloc figure aussi dans les propriétés du projet. {{ui:Ajouter un gabarit de terrain}} en ajoute un avec l’exemple de terre végétale. Pour chacun, choisissez :

- le **gabarit** (ses valeurs peuvent être modifiées pour celui-ci),
- le **terrain** : le terrain naturel ou la surface projet,
- la **forme** qui le découpe : tout le terrain, une parcelle, une plateforme ou une ligne caractéristique fermée. Plusieurs gabarits de terrain peuvent utiliser des formes différentes sur un même terrain.

Chaque couche indique son épaisseur, son aire en plan et son volume. Le volume est l’aire en plan multipliée par l’épaisseur, mesurée verticalement ; l’aire est mesurée sur une grille, et l’aire inclinée (plaquée) est aussi donnée. Les formes sont dessinées sur le plan sur le calque C-TOPO-TMPL. Les couches sont dessinées dans les coupes en travers, dans une coupe libre et dans la vue 3D ([Couper un modèle en coupe](topic:model-cut)). Les gabarits de terrain ne modifient pas la surface projet, mais le bas de leurs couches fait partie de la surface de fond à laquelle se mesurent le déblai et le remblai (voir [Tabulations et coupes transversales](topic:sections)) : une couche de terre végétale de 0.5 ft sur une plateforme retire 0.5 ft de la profondeur de remblai du volume de la plateforme, dans le tableau des coupes comme dans les totaux de terrassement. Choisissez là la surface de dessus pour ne mesurer que jusqu’au dessus du projet.

## Matériaux et quantités

Le bloc Terrassements du projet liste les **Matériaux des gabarits** : chaque composant de corridor et chaque couche de gabarit de terrain avec son volume. {{ui:Envoyer à TakeoffCraft}} les écrit dans le fichier de quantités après le déblai et le remblai, un poste chacun, en yards cubes (projets en pieds) ou en mètres cubes.

## Fichiers

Les gabarits, les régions, les corridors supplémentaires et les gabarits de terrain sont enregistrés dans le fichier de projet. Un projet qui n’en utilise aucun est enregistré exactement comme avant, et les anciennes versions de CivilCraft ouvrent un projet qui les utilise (elles ignorent les gabarits et construisent l’assemblage propre au corridor).
