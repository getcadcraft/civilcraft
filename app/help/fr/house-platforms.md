---
title: Plateformes de maison sur terrain en pente
summary: Terrasser une plateforme sur une colline : murs de soutènement en bord de plateforme, carte des déblais et remblais ombrée selon la profondeur avec des cotes ponctuelles (plan et 3D), une coupe libre tracée n’importe où à travers le terrain et le projet, et des rampes ou plateformes inclinées pour les accès.
keywords: plateforme, plateforme de maison, terrain en pente, colline, mur de soutènement, carte déblai-remblai, cotes ponctuelles, coupe libre, ligne de coupe, dossiers d’urbanisme, accès, rampe, plateforme inclinée, pente, terrassement
from: cb7e5060
---

Une plateforme de maison est une **plateforme** (**Conception** › {{ui:Plateforme}}) : un polygone plat à un seul niveau, terrassé dans le terrain. Quatre choses aident sur une pente.

## Murs de soutènement en bord de plateforme

Sélectionnez la plateforme et réglez un côté sur {{ui:Vertical (mur de soutènement)}} au lieu d’un talus ({{ui:Propriétés}} › {{ui:Côtés et murs de soutènement}}, ou {{ui:Vertical : murs de soutènement}} pour chaque côté à la fois). La hauteur du mur est lue sur le terrain le long de lui : dessus au terrain, pied à la plateforme, affichée à ses deux extrémités et à son point le plus haut sur le plan, avec un avertissement lorsqu’il dépasse la limite que vous avez fixée. Murs et talus peuvent être mélangés côte à côte.

## La carte des déblais et remblais

Cochez {{ui:Carte déblai-remblai}} sous **Affichage**. Le plan est ombré selon la profondeur du déblai ou du remblai, par pas égaux (déblai chaud, remblai bleu, quasi plat pâle) avec une légende ; les **cotes ponctuelles** sont imprimées sur la plateforme : la variation de niveau en des points d’une grille, et le déblai le plus profond et le remblai le plus haut marqués ▲. Les cellules sont les mêmes que celles des volumes de terrassement, si bien que la carte et les chiffres concordent toujours.

Dans la vue 3D, choisissez **Déblai et remblai** dans la liste des couleurs pour plaquer les mêmes couleurs sur le terrain et le projet.

Un coefficient de foisonnement ou de retrait se trouve dans l’outil de mouvement des terres ({{ui:Conception}} › {{ui:Mouvement des terres}}) ; il n’est pas appliqué aux volumes d’une plateforme.

## Une coupe libre

Sous {{ui:Surface}} › {{ui:Plus}}, choisissez {{ui:Coupe libre}}, cliquez sur les points de la ligne de coupe n’importe où (elle peut être coudée) et appuyez sur {{key:Enter}}. Une boîte de dialogue dessine la coupe : le terrain naturel, le projet terrassé (en tirets) et le déblai et remblai entre les deux, ombrés, avec leurs aires (le projet ne compte qu’à l’intérieur des plateformes et des routes). {{ui:Exagération verticale}} est par défaut ajustée au dessin ; {{ui:Enregistrer en SVG}} et {{ui:Enregistrer en CSV}} donnent un dessin pour la commune et les chiffres. La coupe montre aussi ce que traverse la ligne : couches de gabarits de terrain, canalisations, regards, lignes qui se croisent et masses de bâtiments ([Couper un modèle en coupe](topic:model-cut)).

## Rampes et plateformes inclinées

Sous {{ui:Surface}} › {{ui:Plus}}, choisissez {{ui:Rampe ou plateforme inclinée}}, cliquez sur l’extrémité basse puis sur l’extrémité haute, appuyez sur {{key:Enter}}, et donnez la largeur, le niveau à l’extrémité basse et la pente. La plateforme est une bande dont les angles portent ces niveaux (l’arête entre deux angles suit une pente constante), et elle se terrasse dans le terrain comme toute plateforme. Les angles de n’importe quelle plateforme peuvent aussi porter leurs propres niveaux, si bien qu’un accès, une rampe ou une terrasse inclinée est une plateforme avec un niveau à chaque angle.
