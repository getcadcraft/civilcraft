---
title: Travailler avec la disposition Ruban et explorateur de projet
summary: Passez l'application à un ruban d'onglets au-dessus du dessin, avec Propriétés et un explorateur de projet à gauche et un onglet pour chaque vue ouverte ; revenez à la disposition classique quand vous le souhaitez.
keywords: style d'interface, disposition, espace de travail, ruban, onglets du ruban, explorateur de projet, navigateur, palettes, palette Propriétés, onglets de vue, barre d'état, accès rapide, réduire le ruban, fenêtre du ruban, disposition classique, changer de disposition, basculer de disposition, ancré
from: b2410f4c
---

**Ruban et explorateur de projet** est l'un des styles d'interface de l'application. Un ruban d'onglets s'étend en haut, les Propriétés et un explorateur de projet se partagent le panneau de gauche, chaque vue ouverte reçoit un onglet au-dessus du dessin, et une barre d'état se trouve en bas. Les outils sont ceux de l'application : tout ce que vous pouvez faire dans la disposition classique fonctionne aussi ici, et votre dessin, votre style de menu et vos raccourcis restent inchangés.

## La choisir

1. Ouvrez {{ui:Paramètres}} (l'engrenage, ou {{key:Mod+,}}).
2. Choisissez l'onglet {{ui:Général}}, puis allez dans {{ui:Style d'interface}} › {{ui:Choisir un style}}.
3. Choisissez {{ui:Ruban et explorateur de projet}}.

La disposition change immédiatement. Ce choix vaut pour toutes les applications de ce navigateur : chacune s'ouvre dans cette disposition à partir de maintenant, et elle est en place avant l'affichage de la page, de sorte que vous ne voyez jamais d'abord la disposition classique.

## Où se trouve quoi

- **Barre de titre :** le nom de l'application, les boutons d'accès rapide (ouvrir, enregistrer, annuler, rétablir), le nom du fichier ouvert, {{ui:Ce que fait chaque outil ici}} (la liste de tous les outils avec une zone de recherche, indiquant lesquels sont disponibles maintenant et pourquoi les autres ne le sont pas), plein écran, {{ui:Aide}} et {{ui:Paramètres}}. Dans cette disposition, la barre de titre remplace la barre d'application.
- **Ruban :** les outils de l'application, répartis en onglets, chaque onglet en groupes. {{ui:Fichier}}, à gauche, regroupe l'ouverture, l'enregistrement et le reste. Certaines applications ajoutent un onglet propre pendant que vous travaillez dans un mode ou un espace de travail particulier ; il est mis en évidence tant qu'il s'applique, puis disparaît.
- **Barre d'options :** sous le ruban, ce dont l'outil en cours a besoin de votre part, ou ce qui est sélectionné.
- **Panneau de gauche :** {{ui:Propriétés}} au-dessus, et en dessous les palettes (le navigateur de projet et le contenu propre du panneau) sous forme d'onglets. Faites glisser la ligne qui les sépare pour répartir l'espace.
- **Onglets de vue :** un onglet par vue ouverte (une feuille, un plan, une scène…). Fermez-en un avec son bouton de fermeture ; le fichier reste ouvert.
- **Barre de vue et barre d'état :** sous le dessin, les commandes propres à la vue (échelle, zoom) ; en bas, les messages de l'application.

Un outil qui ne peut pas fonctionner pour le moment est grisé, et son info-bulle indique pourquoi (par exemple « Ouvrez d'abord un fichier », ou que l'application ne dispose pas encore de cet outil). Cliquez dessus, ou appuyez sur {{key:Enter}} quand il a le focus, pour lire la raison dans une boîte.

## Utiliser le ruban au clavier

Lorsqu'un onglet du ruban a le focus, {{key:Left}} et {{key:Right}} passent d'un onglet à l'autre, et {{key:Home}} et {{key:End}} vont au premier et au dernier. {{key:Esc}} arrête d'abord l'outil en cours, comme dans la disposition classique, et chaque raccourci ainsi que {{key:Ctrl+Shift+F}} (modes d'écran) fonctionnent comme avant.

## Replier le ruban ou lui donner sa propre fenêtre

- Double-cliquez sur un onglet du ruban pour replier le ruban sur ses onglets ; un clic sur un onglet affiche alors ses outils jusqu'à ce que vous passiez ailleurs. Double-cliquez à nouveau pour le garder ouvert. Le bouton {{ui:Déplacer le ruban}}, à l'extrémité droite du ruban, propose aussi {{ui:Réduire le ruban}} et {{ui:Garder le ruban ouvert}}. Chaque application s'en souvient.
- {{ui:Déplacer le ruban}} › {{ui:Déplacer dans une nouvelle fenêtre}} place le ruban dans une fenêtre à part, par exemple sur un second écran. Les touches pressées là atteignent l'application. {{ui:Remettre le ruban en place}}, ou la fermeture de cette fenêtre, le ramène à sa place.

Les réglages de la barre d'outils s'appliquent au ruban : {{ui:Paramètres}} › {{ui:Général}} › {{ui:Barre d'outils}} › {{ui:Icônes et libellés}}, {{ui:Icônes seules}} (le ruban affiche alors deux lignes de petites icônes par groupe) ou {{ui:Libellés seuls}}, et {{ui:Afficher les noms de groupe (Fichier, Dessin, …)}}.

## Vos panneaux restent à vous

Les panneaux de gauche et de droite conservent tout ce qui est décrit dans [Organiser les panneaux](common:arrange-panels) : l'ancrage, le flottement, l'épinglage, le masquage, les onglets, {{ui:Déplacer dans une nouvelle fenêtre}} et {{ui:Réinitialiser la disposition}}.

## Revenir à la disposition classique

Ouvrez {{ui:Paramètres}} › {{ui:Général}} › {{ui:Style d'interface}} › {{ui:Choisir un style}} et choisissez {{ui:CadCraft classique}}. Chaque barre d'outils, onglet et panneau reprend sa place d'origine.

:::note
Sur un téléphone, ou dans une fenêtre de 760 pixels de large ou moins, l'application utilise sa disposition pour téléphone quel que soit votre choix. Une fenêtre plus large rétablit votre disposition.
:::

Pour essayer une autre disposition, voir [la disposition Boîte à outils et boîte d'informations](common:layout-toolbox).

Pour modifier ce qu'affiche cette disposition, voir [Modifier une disposition à l'écran](common:layout-edit) ; pour une disposition sombre avec barre de menus et ruban, voir [la disposition Dessin](common:layout-drafting).
