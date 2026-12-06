---
title: Dallages, murs et marches
summary: Dallage avec pentes vers un drain ou une pente transversale, motif et structure ; chemins qui suivent le terrain ; murs de soutènement et murs libres à semelles en gradins ; bordures ; rampes et marches vérifiées par rapport à leurs limites ; export IFC.
keywords: aménagement dur, dallage, pavés, terrasse, pentes, drain, pente transversale, chevron, appareil à joints décalés, chemin, allée, mur de soutènement, mur de jardin, semelle, chaperon, bordure, rampe, accessibilité, marches, escalier, contremarches, girons, palier
from: cd9e2386
---

L’aménagement dur est recalculé à partir du terrain à chaque fois, donc il suit le relief et se régénère lorsque le terrain ou sa ligne bouge. Faites glisser ses angles sur le plan comme n’importe quelle ligne. Ouvrez-le depuis {{ui:Aménagements durs}} dans le groupe Paysage.

## Dallage

Cliquez sur les angles et appuyez sur {{key:Enter}}. Dans les propriétés :

- **Niveau** : vide = la moyenne du terrain en dessous.
- **Pentes** : niveau, une **pente transversale** (un % vers une direction) ou **vers un drain** : CivilCraft vous demande de cliquer où se trouve le drain, puis chaque angle remonte depuis le drain à la pente. Des flèches sur le plan montrent les pentes.
- **Motif** (quadrillage, appareil à joints décalés, chevron, appareil avec décalage d’un tiers, damier, pierre appareillée à longueurs aléatoires, dalles irrégulières, pavés ou galets, dalles hexagonales) avec la taille de l’élément, le joint et l’angle. Les motifs irréguliers sont identiques à chaque tracé. Dans le damier, la longueur d’élément fixe le bloc carré ; dans les dalles hexagonales, c’est la largeur d’un angle à l’autre ; les dalles irrégulières et les pavés font environ une unité de large ; **Largeur de bordure**. Sur une feuille, les joints inférieurs à un millimètre sont omis.
- Le dallage fait partie de la surface projet. Ses couches (pavés, lit de pose, fondation) entrent dans l’IFC et les quantités.

## Chemins

Cliquez le long du chemin et appuyez sur {{key:Enter}}. Il suit le terrain, avec sa **pente transversale** vers son côté droit. Un chemin plus raide que **Pente maximale admise** est marqué `!` sur le plan à l’endroit concerné, et les propriétés indiquent la pente maximale atteinte.

Là où un chemin rencontre une route construite par un corridor, il s’arrête au bord extérieur de la route, au niveau du trottoir ou de l’accotement à cet endroit, dans la surface projet et dans la vue 3D. Un chemin qui traverse une route est terrassé et montré en deux tronçons, et une extrémité tracée à deux fois la largeur du chemin de la route est prolongée jusqu’à son bord. Le plan montre encore le chemin tel que vous l’avez tracé, et sa longueur et son aire comptent toute la ligne. Voir [Balayer un corridor routier](topic:corridor).

## Murs

Cliquez le long du mur et appuyez sur {{key:Enter}}. Un mur est **de soutènement** ou **libre**. Sans **Dessus**, il s’élève de sa **Hauteur** au-dessus du terrain sur toute sa longueur ; saisissez un dessus pour le maintenir à niveau. Sa **semelle** se trouve à une profondeur fixe sous le terrain et descend par marches entières, si bien qu’elle reste de niveau entre elles. Les propriétés donnent sa longueur, ses hauteurs, son aire de parement et ses marches de semelle ; le plan indique le haut et le bas du mur (TW / BW) à chaque extrémité.

:::warning
Un mur de soutènement plus haut que 1.2 m (4 ft) est signalé : un ingénieur doit le concevoir.
:::

## Bordures

Cliquez le long de la bordure et appuyez sur {{key:Enter}} ; réglez sa largeur et sa hauteur hors sol.

## Rampes

Cliquez du bas vers le haut et appuyez sur {{key:Enter}}. Les niveaux proviennent du terrain à chaque extrémité, sauf si vous les saisissez. Une rampe reçoit un palier tous les 750 mm (2.5 ft) de montée et est vérifiée par rapport à la **Pente maximale admise** (1:12 pour commencer) et à une largeur minimale ; les propriétés indiquent la longueur qu’il lui faudrait.

## Marches

Cliquez sur le bord avant de la première marche, puis à l’endroit où les marches atteignent le haut, et appuyez sur {{key:Enter}}. Le nombre de contremarches vient de la hauteur et de la **Contremarche la plus haute** ; le giron vient de la règle de confort 2R + G ≈ 630 mm, sans descendre sous le **Giron le plus court** ; un palier tous les **Contremarches par volée au maximum**. Les propriétés indiquent si elles tiennent entre les deux points, ou de combien elles ont besoin d’être allongées.

:::note
Les limites des rampes et des marches sont des valeurs par défaut étiquetées. Réglez celles qu’exige votre code du bâtiment.
:::

## Hors de CivilCraft

- Plus › {{ui:Exporter l’IFC du paysage}} : dallages et chemins en `IfcPavement`, murs en `IfcWall` (murs de soutènement en RETAININGWALL) avec leurs couches, bordures en `IfcKerb`, rampes en `IfcRamp`, marches en `IfcStair` avec leurs contremarches et leur giron.
- {{ui:Envoyer à TakeoffCraft}}, depuis la nomenclature des plantes, transmet les aires de dallage et les volumes de couches, les aires de parement et longueurs des murs, les longueurs de bordures et le nombre de marches.
- La feuille de détails dessine la coupe de chaque mur, la structure de chaque dallage et chaque volée de marches. Voir [Feuilles du paysage](topic:landscape-sheets).
