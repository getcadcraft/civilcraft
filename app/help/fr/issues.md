---
title: Problèmes et BCF
summary: Épingler un problème sur le plan, à une station de tracé, à un point de surface ou à une canalisation, lui donner un statut et des commentaires, et échanger les problèmes sous forme de fichiers BCF 2.1 à côté du fichier LandXML.
keywords: problème, problèmes, bcf, commentaire, annotation, défaut, chantier, épingle, statut, ouvert, résolu, fermé, bim collaboration format, landxml, problèmes
from: b6e3a71f
---

Un problème est une note épinglée à un endroit de votre dessin CivilCraft, avec un titre, un statut et des commentaires. Utilisez-le pour indiquer au personnel de chantier ou à un autre logiciel ce qu’il faut regarder, et pour relire leurs réponses.

## Ajouter un problème

1. Ouvrez **Surface, Plus, Problèmes (BCF)...** (sur le ruban : l’onglet {{ui:Affichage}}, groupe {{ui:Revue}} ; en {{ui:Dessin classique}} : {{ui:Accueil}}, groupe {{ui:Affichage}}).
2. Saisissez un titre et ce qui ne va pas.
3. Choisissez où l’épingler : le centre de la vue du plan, le point de surface au centre, une station du tracé sélectionné (saisissez la station et un décalage, à droite positif), ou la canalisation, le regard ou la ligne caractéristique sélectionné.
4. Appuyez sur **Ajouter le problème**. L’épingle apparaît sur le plan sous forme de petit losange avec son numéro.

Cliquez sur le titre d’un problème pour zoomer dessus, changez son statut dans la liste (Ouvert, Actif, Résolu, Fermé) et ajoutez des commentaires. Chaque modification est une étape d’annulation, et les problèmes sont enregistrés dans le fichier de projet.

## Les échanger en BCF

- **Exporter le BCF** écrit un fichier BCF 2.1 avec un sujet par problème : titre, statut, commentaires, et une vue avec une caméra orthogonale en plan et l’épingle.
- **Importer le BCF** lit un fichier BCF (les fichiers 2.0 et 3.0 sont lus dans la mesure où ils correspondent à la version 2.1). Un sujet dont l’identifiant (guid) existe déjà met à jour ce problème (statut, nouveaux commentaires) au lieu d’en ajouter un second.
- **Depuis les Problèmes** crée un problème à partir de chaque entrée ouverte du panneau Problèmes qui indique où elle se trouve.

Le BCF transporte les mètres dans les coordonnées propres de ce projet, sans décalage. L’autre logiciel doit être dans le même système de coordonnées que votre fichier LandXML pour que les épingles tombent au bon endroit. L’élément visé par une épingle (tracé, station, décalage, canalisation) voyage sous forme d’étiquettes commençant par « cc: », que CivilCraft relit.

## Ce qui n’est pas vérifié

Les épingles et les vues n’ont été testées qu’en écrivant un fichier puis en le relisant dans CivilCraft. Aucun autre logiciel BIM ne les a encore ouvertes, et la question de savoir si « view to world scale » désigne la hauteur entière ou la moitié de la hauteur de la vue diffère d’un logiciel à l’autre : CivilCraft écrit la hauteur entière.
