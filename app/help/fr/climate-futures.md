---
title: "Climats futurs : crues, chaleur et feux de forêt en 2050 et 2080"
summary: Dans Adresse au site, relevez le niveau de crue du site pour un climat futur, évaluez l’exposition aux feux de forêt et modifiez un fichier météo, présent à côté du futur, à partir d’un jeu de données climatiques (SSP2-4.5 et SSP5-8.5, 2050 et 2080).
keywords: climat, changement climatique, futur, 2050, 2080, ssp, cmip6, scénario, niveau de la mer, crue, cote de crue de base, bfe, fema, chaleur, fichier météo, epw, morphing, feu de forêt, feu de brousse
from: 29994800
---

Les données climatiques proviennent d’un **jeu de données**, et non de l’application. Activez le module complémentaire {{ui:Climats futurs}} dans Paramètres › Modules complémentaires, ou chargez votre propre fichier de jeu dans le bloc {{ui:Climat futur}}.

:::warning
Le jeu fourni avec le module complémentaire est un **échantillon** : trois lieux (Denver, Miami, Johannesburg), un seul modèle climatique, cinq années dans chaque période de 20 ans. Il sert à essayer les outils, **pas à un projet**. Un jeu complet se construit avec `tools/climate/build-pack.mjs` à partir des données NEX-GDDP-CMIP6 de la NASA.
:::

## Où le trouver

Surface › Plus › De l’adresse au site (sur le ruban : l’onglet {{ui:Site}}, sous la flèche du groupe {{ui:Aménagement du site}}). Définissez le point, ajoutez les couches (une couche de crue FEMA fournit la cote de crue de base) et appuyez sur le bouton qui lit le site. Sous les lignes du site se trouve le bloc {{ui:Climat futur}} : choisissez un **Scénario** (SSP2-4.5 ou SSP5-8.5) et une **Année** (2050 = 2041-2060, 2080 = 2071-2090, toutes deux par rapport à 1995-2014). Le lieu du jeu le plus proche du point est utilisé, ou celui que vous choisissez ; loin de tous les lieux, ce sont les variations moyennes mondiales qui servent, et le panneau l’indique.

## Cote de crue de projet

Le niveau actuel est la cote de crue de base de FEMA lorsque la couche d’inondation en avait une (en pieds, NAVD 88) ; sinon, saisissez le vôtre. Choisissez le type de crue (côtière, fluviale ou forte pluie, ou les deux), la hauteur de submersion au site pour la part pluviale, et une revanche si vous en voulez une. {{ui:Relever la cote de crue}} affiche côte à côte le niveau actuel et le niveau futur, les parts dues à la mer et à la pluie, et les hypothèses : toute la montée du niveau de la mer s’ajoute à un niveau côtier ; le débit d’un cours d’eau augmente au même rythme que la pluie du jour le plus humide, et la hauteur suit le débit à la puissance 0.6 (Manning, lit large) ; les parts s’additionnent.

:::warning
Un criblage de l’évolution, et non une étude d’inondation. La cote de crue de projet relève de l’autorité compétente ou de votre ingénieur.
:::

## Exposition aux feux de forêt (criblage seulement)

La végétation la plus proche, la pente qui remonte depuis elle et la distance donnent une bande allant de très faible à extrême, actuelle et future (la valeur future est multipliée par la variation de l’indice météo-feu du jeu). **Criblage seulement :** notre propre échelle relative, pour savoir si un site a besoin d’une véritable évaluation du risque de feu de forêt ; ce n’est pas une classification réglementaire.

## Chaleur : un fichier météo futur

Choisissez un fichier `.epw` actuel et cliquez sur {{ui:Créer le fichier météo futur}} : il est modifié selon la méthode publiée de décalage et d’étirement (Belcher, Hacker et Powell 2005), puis la chaleur est comparée (température moyenne et maximale, températures de projet, heures au-dessus de 30 °C et 35 °C, degrés-jours). {{ui:Enregistrer le fichier météo futur}} l’enregistre pour le panneau Environnement, pour la vérification énergétique de BimCraft ou pour vos propres outils.

## D’où viennent les chiffres

NASA NEX-GDDP-CMIP6 (sorties de modèles CMIP6 désagrégées, CC BY 4.0 par modèle) pour la température, l’humidité, l’ensoleillement, la pluie et la météo des feux ; la moyenne mondiale du GIEC AR6 pour la montée du niveau de la mer, sauf si le jeu contient des chiffres locaux. Le panneau indique la source, la licence et la date du jeu.
