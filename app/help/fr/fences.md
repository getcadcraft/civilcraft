---
title: Clôtures
summary: Une clôture le long d’une ligne, d’une parcelle ou d’une plateforme : poteaux, lisses, panneaux ou barreaux, portails, suivant la pente ou en gradins, un tableau, des symboles sur le plan et des éléments IFC. Également accessible à un assistant.
keywords: type de clôture, bibliothèque, clôture, poteaux, lisses, panneaux, barreaux, portail, suivant la pente, en gradins, terrain, nomenclature, ifc, garde-corps, limite
from: bdfeb7a9
---

Créez une clôture le long d’une ligne caractéristique, d’un tracé, d’une parcelle ou d’une plateforme, avec ses poteaux et ses portails placés pour vous.

## Créer une clôture

1. Sélectionnez une ligne, une parcelle ou une plateforme.
2. Ouvrez **Surface, Plus, Clôtures...** (sur le ruban : l’onglet {{ui:Site}}, groupe {{ui:Aménagement du site}}).
3. Choisissez le style (panneaux, lisses ou barreaux), suivant la pente ou en gradins, la hauteur, l’espacement des poteaux et la largeur du portail, puis **Clôture le long de la sélection**, ou **Avec un portail** pour placer un portail au milieu de la plus longue portion droite.

**Type de clôture** prend un type de clôture dans la Bibliothèque (Types, Barrières, avec le sous-type clôture) : son style, sa hauteur, son espacement des poteaux, ses lisses et les dimensions de ses barreaux deviennent ceux de la nouvelle clôture, et celle-ci garde le nom du type pour le tableau et l’IFC. Choisissez un type que la Bibliothèque liste, ou **Depuis un fichier d’élément de Bibliothèque...** pour lire celui que vous avez enregistré. Une hauteur ou un espacement de poteaux que vous saisissez dans la fenêtre l’emporte sur celui du type. **Aucun type de Bibliothèque** revient aux choix propres à la fenêtre.

Les poteaux se placent aux extrémités, à chaque angle (un sommet qui tourne d’au moins 20 degrés), aux deux bords de chaque portail et à intervalles égaux entre eux, jamais plus espacés que l’espacement choisi. Les panneaux **suivant la pente** épousent le terrain entre leurs poteaux. Les panneaux **en gradins** restent de niveau et font un palier aux poteaux ; l’écart sous un panneau est le plus grand à son poteau en contrebas, et la fenêtre prévient lorsque cet écart dépasse la limite, ou lorsque le terrain remonte à travers un panneau. Les portails de 6 ft (1.8 m) et plus ont deux vantaux ; le plan les montre ouverts avec leur débattement.

## Tableau et sorties

Chaque clôture indique sa longueur, ses poteaux par type, ses panneaux, ses portails et ses marches, avec un tableau **CSV** des poteaux, panneaux, lisses, barreaux et portails. Le plan a des calques de clôture (C-FENC, C-FENC-POST, C-FENC-GATE) pour le PDF, le DXF et le DWG. L’export IFC contient les poteaux (IfcMember, post), les panneaux (IfcRailing, user defined fence panel), les lisses (IfcMember) et les portails (IfcDoor, gate), un système par clôture.

## Depuis un assistant

`fence_build` crée une clôture (points, ou une ligne, une parcelle ou une plateforme nommée, portails par station) et `fence_list` liste les clôtures avec leur tableau.

## Ce qui n’est pas fait

Les dimensions de départ sont des choix courants, non un code. Les types de la Bibliothèque ne sont repris que comme nom. Les portails doivent se trouver dans une seule portion droite. BimCraft n’a pas encore cet outil.
