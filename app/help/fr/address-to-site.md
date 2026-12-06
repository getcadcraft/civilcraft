---
title: De l’adresse au site
summary: Transformez une adresse en ce qu’un site doit savoir : la parcelle, les bâtiments alentour, le zonage, le sol et la zone inondable, à partir de données ouvertes que vous demandez par bouton ou apportez sous forme de fichiers, et transmettez-les à BimCraft comme suggestions.
keywords: adresse, géocodage, site, parcelle, bâtiments, zonage, sol, inondation, données ouvertes, openstreetmap, fema, ssurgo, usgs, contexte, ccsite, bimcraft
from: a4ef1a55
---

## Ce que cela fait

Surface › Plus › De l’adresse au site (sur le ruban : l’onglet {{ui:Site}}, sous la flèche du groupe {{ui:Aménagement du site}}) indique, pour un point : la parcelle dans laquelle il se trouve, les bâtiments alentour, le zonage, le sol et la zone inondable. Les données sont ouvertes : des fichiers que vous ajoutez (GeoJSON, shapefile, KML, GeoPackage) et, lorsque vous activez les modules complémentaires, des boutons qui interrogent chacun un service ouvert.

## Comment l’utiliser

1. Saisissez une adresse et appuyez sur le bouton de recherche d’adresse (le module complémentaire « Recherche d’adresse »), ou saisissez la latitude et la longitude.
2. Ajoutez des couches : des fichiers avec « Ajouter des fichiers », ou les autres boutons de source (zone inondable, bâtiments, sol, altitude du terrain, parcelles du comté). Un service n’est interrogé que lorsque vous appuyez sur son bouton ; rien n’est récupéré au démarrage.
3. Appuyez sur le bouton d’exécution pour obtenir la réponse en mots, avec un CSV.
4. « Enregistrer le site dans un fichier » ou « Envoyer à BimCraft comme suggestions » transmet les contours à BimCraft ou à ModelCraft ; ils les listent et n’ajoutent que ce que vous cochez.

## Points d’attention

- La recherche d’adresse passe par getcadcraft.com, qui interroge Nominatim d’OpenStreetMap à votre place (une requête par seconde au maximum ; réponses conservées 90 jours, pour qu’une même adresse ne soit jamais demandée deux fois ; seul un condensé de l’adresse est stocké, jamais l’identité du demandeur). Les autres boutons vont directement de votre navigateur vers leur service.
- Chaque source a sa propre licence (OpenStreetMap est sous ODbL : conservez la mention d’attribution).
- Les couches sont aussi bonnes que les données ouvertes de votre région. Vérifiez ce qui compte par rapport à un levé.
