---
title: Exporter le plan en DXF
summary: Écrire les tracés du plan en DXF R12 sur des calques nommés, avec les courbes de niveau à leurs altitudes et les lignes de rupture en 3D, pour n’importe quel logiciel de CAO.
keywords: dxf, dwg, cao, export, tracés, r12, 2000, 2004, 2007, 2010, 2013, 2018, calques, courbes de niveau, échange de dessins, fond de plan, arrière-plan
from: 34849cc2
---

{{ui:DXF}} écrit ce que montre le plan sous forme de fichier DXF au format R12, la version que tout logiciel de CAO ouvre. Si vous avez utilisé AutoCAD ou Civil 3D, ouvrez-le ou insérez-le comme n’importe quel DXF.

## Exporter

1. Réglez le plan comme vous voulez le dessin : sous **Affichage**, choisissez la surface (existante ou projet), l’équidistance des courbes, et ce qui est activé (courbes, étiquettes, points, libellés de points, triangles, lignes de rupture, bord de surface, canalisations, flèches de pente).
2. Cliquez sur {{ui:DWG/DXF}} dans le groupe **Exporter**, choisissez {{ui:DXF (R12, texte) — le fichier d’échange simple}}, puis {{ui:Télécharger}}.
3. Le navigateur télécharge `<name>.dxf`. La barre d’état indique par exemple « DXF R12 exporté : 2 140 objets ; étiquettes dimensionnées pour 1" = 40’. Les bandes ne sont pas exportées. »

Les coordonnées sont écrites dans les unités de votre projet, à leurs valeurs réelles (les coordonnées de système de projection restent telles quelles). Rien n’est mis à l’échelle ni déplacé.

## Contenu du fichier

| Élément | Entité DXF | Calque |
|---|---|---|
| Courbes mineures et maîtresses | Polylignes 2D à leur altitude | C-TOPO-MINR, C-TOPO-MAJR |
| Cotes des courbes de niveau | Texte | C-TOPO-TEXT |
| Triangles | Polylignes | C-TOPO-TINN |
| Lignes de rupture et contour | Polylignes 3D | C-TOPO-BRKL |
| Bord de surface | Polylignes | C-TOPO-BNDY |
| Flèches de pente | Polylignes | C-TOPO-SLOP |
| Points topographiques et leurs étiquettes | Points (avec altitude), texte | V-NODE, V-NODE-TEXT |
| Lignes issues de codes de lignes | Polylignes 3D | V-NODE-LINE |
| Axes des tracés | Lignes et arcs | C-ROAD-CNTR |
| Graduations et étiquettes de PK | Polylignes, texte | C-ROAD-STAN |
| Bords de corridor | Polylignes | C-ROAD-CORR |
| Tabulations | Polylignes | C-ROAD-SCTN |
| Plateformes, lignes d’entrée en terre, lignes de talus | Polylignes | C-GRAD-PADS, C-GRAD-DAYL, C-GRAD-SLOP |
| Lignes caractéristiques | Polylignes 3D (arcs en tronçons à 0.01 près ; voir [Lignes caractéristiques](topic:feature-lines)) | C-GRAD-FEAT |
| Trajectoires de giration | Polylignes, texte | C-ROAD-SWPT |
| Canalisations, regards, étiquettes | Polylignes, texte | C-STRM-PIPE, C-STRM-STRC, C-STRM-TEXT |
| Canalisations et regards avec problèmes | Polylignes | C-STRM-PROB |

Chaque calque a une couleur. La liste complète se trouve dans [Calques du plan](topic:plan-layers).

## Taille des étiquettes

Le texte doit avoir une taille en unités de dessin. CivilCraft dimensionne les étiquettes pour l’échelle à laquelle tout le plan tient sur une feuille Tabloïd (pieds) ou A3 (mètres), et indique cette échelle dans le message d’état. Si vous tracez à une autre échelle dans votre logiciel de CAO, mettez le texte à l’échelle là-bas.

## Ce qui n’est pas exporté

- Les bandes d’altitude (écran seulement).
- La vue de profil. Les profils sortent en LandXML, pas en dessin.
- La surface elle-même comme objet 3D. Utilisez LandXML pour le TIN, ou activez {{ui:Triangles}} pour obtenir ses arêtes en traits.
- Tout ce que vous avez désactivé sous **Affichage**.
- Les éléments de construction (lignes de conception en tirets), sauf si vous cochez {{ui:Inclure les éléments de construction}} dans la boîte d’export.

## DWG

{{ui:DWG/DXF}} écrit aussi le même tracé sous forme de dessin DWG. Sa boîte de dialogue demande le format : DXF, ou un DWG de 2000, 2004, 2007, 2010, 2013 ou 2018. Le 2000 s’ouvre dans presque tous les logiciels de CAO, anciens comme récents ; choisissez un format plus récent lorsque le destinataire du dessin le demande. Votre choix est mémorisé dans ce navigateur.

1. Cliquez sur {{ui:DWG}} dans le groupe **Exporter**.
2. Choisissez le **Format**, puis cliquez sur **Télécharger le DWG**.
3. Le navigateur télécharge `<name>.dwg`. La barre d’état indique ce qui a été écrit, par exemple « DWG exporté (format 2018) : 12 polylignes, 40 étiquettes sur 9 calques ».

Le DWG a les mêmes calques, couleurs, courbes de niveau (en polylignes à leur altitude), lignes de rupture 3D, étiquettes et points que le DXF, dans les mêmes coordonnées. Les noms de calques qu’un DWG ne peut pas contenir sont modifiés, et le message d’état le signale. CivilCraft écrit le DWG avec son propre code, donc rien ne quitte votre ordinateur.

### Couches cartographiques dans le DWG

Un dessin DWG ne peut pas contenir une image à l’intérieur de lui-même : les logiciels de CAO affichent une image placée à côté du dessin. Lorsque des couches cartographiques sont affichées, la boîte de dialogue propose **Couches cartographiques sous forme d’image à côté du dessin**. Cochée, le téléchargement est un `.zip` contenant `<name>.dwg`, `<name>-map.png` (les couches cartographiques sur tout le dessin, jusqu’à 4 096 pixels de large) et `<name>-map.pgw` (son fichier de géoréférencement, pour les logiciels SIG). Le dessin affiche l’image comme une image sur le calque G-MAP-IMAG, à sa place. Dézippez les fichiers dans un même dossier et gardez-les ensemble.
