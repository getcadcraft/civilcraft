---
title: Travailler avec la disposition Boîte à outils et boîte d'informations
summary: Passez l'application à une colonne d'outils à gauche avec des emplacements pour les vôtres, une boîte d'informations en haut qui suit l'outil en cours ou ce que vous avez sélectionné, un navigateur à droite, un onglet pour chaque vue, des options rapides et une palette d'édition ; revenez à la disposition classique quand vous le souhaitez.
keywords: style d'interface, disposition, espace de travail, boîte à outils, colonne d'outils, boîte d'informations, barre d'informations, navigateur, carte du projet, barre rapide, options rapides, palette d'édition, palette, mes outils, outils favoris, onglets de vue, fenêtre de la boîte à outils, disposition classique, changer de disposition, basculer de disposition
from: 0d11b511
---

**Boîte à outils et boîte d'informations** est l'un des styles d'interface de l'application. Les outils de dessin se dressent en colonne à gauche, une boîte d'informations en haut affiche ce dont l'outil en cours a besoin ou ce que vous avez sélectionné, chaque vue a son onglet, et une barre rapide sous le dessin regroupe quelques options courantes. Les outils sont ceux de l'application : tout ce que vous pouvez faire dans la disposition classique fonctionne aussi ici, et votre dessin, votre style de menu et vos raccourcis restent inchangés.

## La choisir

1. Ouvrez {{ui:Paramètres}} (l'engrenage, ou {{key:Mod+,}}).
2. Choisissez l'onglet {{ui:Général}}, puis allez dans {{ui:Style d'interface}} › {{ui:Choisir un style}}.
3. Choisissez {{ui:Boîte à outils et boîte d'informations}}.

La disposition change immédiatement. Ce choix vaut pour toutes les applications de ce navigateur : chacune s'ouvre dans cette disposition à partir de maintenant, et elle est en place avant l'affichage de la page, de sorte que vous ne voyez jamais d'abord la disposition classique.

## Où se trouve quoi

- **Barre d'outils :** la barre d'outils propre à l'application reste en haut de la zone de dessin, avec ses menus.
- **Boîte d'informations :** sous la barre d'outils. Pendant qu'un outil fonctionne, elle affiche l'outil et ce qu'il demande. Quand vous sélectionnez quelque chose, elle affiche ses réglages principaux (pour un mur : son type, son épaisseur, sa longueur, sa ligne de position et sa hauteur), et vous pouvez les modifier directement : une modification faite ici équivaut à celle faite dans les Propriétés, et {{key:Mod+Z}} l'annule. Sans sélection, elle affiche « Rien n'est sélectionné ». Chaque application y ajoute ses propres zones, comme le calque ou le niveau courant, ou le document ouvert.
- **Boîte à outils :** la colonne de gauche, avec les outils de l'application par groupes. Cliquez sur le nom d'un groupe pour le replier ou le rouvrir. L'outil en cours est mis en évidence.
- **Mes outils :** le premier groupe de la boîte à outils, avec huit emplacements vides pour les outils que vous utilisez le plus. Cliquez sur un emplacement vide pour choisir n'importe quel outil ou commande de l'application ; ou faites un clic droit sur un outil de la boîte à outils et choisissez {{ui:Ajouter à Mes outils}} ; ou faites glisser un outil sur un emplacement. Faites un clic droit sur un emplacement pour le changer ou le vider. Vos emplacements sont conservés pour chaque application dans ce navigateur.
- **Navigateur :** le panneau de droite. Le navigateur de projet de l'application est en haut (plans, coupes, élévations, vues 3D, nomenclatures, feuilles, selon ce que l'application propose) : cliquez sur l'un d'eux pour l'ouvrir. Dessous, {{ui:Propriétés}} et un onglet avec les autres contenus du panneau de droite.
- **Onglets de vue :** un onglet pour chaque vue du fichier ouvert (une feuille, un plan, une scène…), au-dessus du dessin.
- **Barre rapide :** sous le dessin, les réglages de vue et les options courantes de l'application, comme l'échelle, le niveau de détail, la plage de vue, ajuster, plan, fractionner ou 3D, accrochages et unités.
- **Palette d'édition :** cliquez sur un élément du dessin et une petite palette apparaît près du pointeur avec les commandes d'édition de l'application pour cet élément, comme déplacer, copier, faire pivoter, symétrie, dupliquer ou supprimer, ainsi que {{ui:Propriétés}}. {{key:Esc}}, la molette de la souris, un autre clic ou son bouton de fermeture la fait disparaître.

Un outil qui ne peut pas fonctionner pour le moment est grisé, et son info-bulle indique pourquoi. Cliquez dessus, ou appuyez sur {{key:Enter}} quand il a le focus, pour lire la raison dans une boîte.

{{key:Esc}} arrête d'abord l'outil en cours, comme dans la disposition classique, et chaque raccourci ainsi que {{key:Ctrl+Shift+F}} (modes d'écran) fonctionnent comme avant.

## Donner à la boîte à outils sa propre fenêtre

Le bouton {{ui:Déplacer la boîte à outils}}, en haut de la boîte à outils, propose {{ui:Déplacer dans une nouvelle fenêtre}} : la boîte à outils s'ouvre dans une fenêtre étroite à part, que vous pouvez placer à côté de l'application ou sur un second écran. Les touches pressées là atteignent l'application. {{ui:Remettre la boîte à outils en place}}, ou la fermeture de cette fenêtre, la ramène à sa place.

Les réglages de la barre d'outils s'appliquent aussi à la boîte à outils : {{ui:Paramètres}} › {{ui:Général}} › {{ui:Barre d'outils}} › {{ui:Icônes et libellés}}, {{ui:Icônes seules}} ou {{ui:Libellés seuls}}, et {{ui:Afficher les noms de groupe (Fichier, Dessin, …)}}.

## Vos panneaux restent à vous

Les panneaux de gauche et de droite conservent tout ce qui est décrit dans [Organiser les panneaux](common:arrange-panels) : l'ancrage, le flottement, l'épinglage, le masquage, les onglets, {{ui:Déplacer dans une nouvelle fenêtre}} et {{ui:Réinitialiser la disposition}}.

## Revenir à la disposition classique

Ouvrez {{ui:Paramètres}} › {{ui:Général}} › {{ui:Style d'interface}} › {{ui:Choisir un style}} et choisissez {{ui:CadCraft classique}}. Chaque barre d'outils, onglet et panneau reprend sa place d'origine.

:::note
Sur un téléphone, ou dans une fenêtre de 760 pixels de large ou moins, l'application utilise sa disposition pour téléphone quel que soit votre choix. Une fenêtre plus large rétablit votre disposition.
:::

Pour essayer une autre disposition, voir [la disposition Ruban et explorateur de projet](common:layout-ribbon).

Pour modifier ce qu'affiche cette disposition, voir [Modifier une disposition à l'écran](common:layout-edit) ; pour une disposition sombre avec barre de menus et ruban, voir [la disposition Dessin](common:layout-drafting).
