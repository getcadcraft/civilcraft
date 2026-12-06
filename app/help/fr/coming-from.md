---
title: Venant d’autres logiciels civils
summary: Comment les flux de travail de conception civile qui vous sont familiers correspondent à CivilCraft, et les différences qui déroutent les utilisateurs expérimentés dans la première heure.
keywords: passage, migration, familier, différences, flux de travail, commandes, correspondance, cogo, corridor, terrassement, réseau de canalisations, styles, ligne de commande
from: 90bbcab0
---

Si vous avez utilisé Civil 3D, vous connaissez déjà les idées de CivilCraft : points et groupes de points, surfaces TIN avec lignes de rupture et contours, tracés par PI, profils par PIV, profils types assemblés en corridors, terrassement jusqu’au terrain naturel, réseaux gravitaires de canalisations, LandXML. Ce qui diffère, c’est presque tout ce qui les entoure : il n’y a pas de fichier de dessin, pas de ligne de commande (sauf si vous choisissez le style de menu {{ui:Dessin classique}}), pas de styles, pas de Prospector et pas de boîtes de dialogue de paramètres. CivilCraft est un outil petit et ciblé, dans un navigateur, et dans cette version il fait une fraction de ce que fait un logiciel civil complet. Cette page met en correspondance ce que vous connaissez avec ce qui existe ici.

:::tip
Si vous aimez le ruban de Civil 3D, choisissez le style de menu {{ui:Ruban civil}} dans {{ui:Paramètres}} › {{ui:CivilCraft}} › {{ui:Menus, touches et souris}} : onglets Accueil, Géométrie, Surfaces, Site, Corridors, Drainage et réseaux, Modifier, Géolocalisation, Affichage et Sortie (outils de terrain sur Surfaces, plateformes et lignes caractéristiques sur Site, corridors et outils routes et voies ferrées sur Corridors, canalisations, bassins et tronçons de réseaux sur Drainage et réseaux). Le bouton central fait un panoramique, et {{key:Shift}} avec le bouton central orbite la vue 3D. Si vous tapez des commandes, {{ui:Dessin classique}} ajoute une ligne de commande (ALIGNMENT, PAD, PROFILE, ZOOM …). Voir [Menus, touches et souris](topic:menus-keys-and-mouse).
:::

## Carte de correspondance

| Ce que vous voulez faire | Méthode habituelle | Dans CivilCraft |
|---|---|---|
| Importer des points topographiques | Importer des points avec un format de fichier de points | {{ui:Ouvrir}}, puis vérifiez l’ordre des colonnes dans **Importer les points** ([Importer des points topographiques](topic:import-points)) |
| Trier les points | Groupes de points, clés de description | Groupes automatiques par le premier mot de la description ; pas de clés de description |
| Modifier un point | Éditeur de points, poignées | Cliquez dessus et saisissez dans Propriétés, ou faites-le glisser ([Modifier un point topographique](topic:edit-points)) |
| Construire le terrain naturel | Créer une surface, ajouter des groupes de points comme données | Automatique : la surface se reconstruit dès que ses données changent |
| Ajouter des lignes de rupture | Ajouter des lignes de rupture à partir de polylignes ou de lignes caractéristiques | Réglez un groupe de points sur {{ui:Ligne de rupture}}, ou cliquez sur des points avec l’outil {{ui:Ligne de rupture}} ({{key:B}}) |
| Découper la surface | Contour extérieur, contour masqué, longueur maximale de triangle | {{ui:Contour}} ({{key:O}}, extérieur seulement) et **Arête extérieure la plus longue** |
| Afficher les courbes de niveau | Style de surface | **Affichage** dans le panneau de gauche : équidistance, maîtresses, étiquettes, bandes, flèches de pente |
| Tracer un axe | Outils de création de tracé, réglages de courbe et de spirale | {{ui:Tracé en plan}} ({{key:A}}) : cliquez sur les PI, {{key:Enter}} ; rayons et longueurs de spirale dans le tableau des PI |
| Créer une vue de profil | Assistant de vue de profil, bandes | {{ui:Profil}} ({{key:R}}) : une vue de profil sous le plan, toujours ajustée |
| Définir la pente | Outils de tracé du profil | {{ui:Commencer depuis le terrain}}, {{ui:Ajouter des PIV}} ({{key:I}}), faites glisser les PIV, saisissez **Courbe L** |
| Construire une route | Assemblage, sous-ensembles, corridor, cibles, régions | Cochez **Balayer un assemblage le long du profil projet** sous le tracé ; une voie, un accotement et un talus de chaque côté, ou chaque côté construit d’éléments (caniveau, bordure, trottoir …) |
| Terrasser une plateforme | Lignes caractéristiques, groupes de terrassement, critères de terrassement | {{ui:Plateforme}} ({{key:G}}) : une plateforme plane avec talus de déblai et de remblai jusqu’au terrain naturel |
| Calculer les terrassements | Surfaces de volume, tableau de bord des volumes | **Terrassements** dans le panneau de droite, méthode par maille, mise à jour en direct |
| Implanter un réseau pluvial ou d’eaux usées | Réseau de canalisations avec liste de pièces, règles | {{ui:Canalisations}} ({{key:P}}) : cliquez sur les regards en aval ; trois règles que vous définissez ; fils d’eau automatiques |
| Échanger avec d’autres | Import et export LandXML | {{ui:Ouvrir}} un fichier LandXML ; {{ui:LandXML}} pour exporter ([Échanger du LandXML](topic:landxml)) |
| Envoyer les tracés vers la CAO | Export vers DWG | {{ui:DWG}} (format 2000 à 2018) ou {{ui:DXF}} (R12) |
| Tracer | Présentations, fenêtres de présentation, jeux de feuilles | {{ui:PDF}} : une feuille paysage du plan à une échelle choisie ; plans et profils, et feuilles de profils en travers en PDF |
| Partager le travail entre fichiers | Raccourcis de données, références | Non disponible : un projet par fichier |
| Annuler | Annuler | {{key:Mod+Z}} et {{key:Mod+Y}}, 200 étapes ; les réglages d’affichage ne sont pas des étapes d’annulation |

## Différences qui déroutent

**Il n’y a pas de ligne de commande**, sauf si vous choisissez le style de menu {{ui:Dessin classique}}. Les outils sont des boutons de barre d’outils et des lettres seules : {{key:A}} tracé, {{key:G}} plateforme, {{key:P}} canalisations, {{key:B}} ligne de rupture, {{key:O}} contour, {{key:R}} profil, {{key:I}} ajouter des PIV, {{key:V}} sélection, {{key:F}} ajuster. Dans les autres styles de menu, taper un nom de commande ne fait rien. Voir [Clavier et souris](topic:keyboard).

**Entrée termine ; le double-clic est risqué.** Cliquez une fois sur le dernier point, puis appuyez sur {{key:Enter}}. Dans cette version, le double-clic termine aussi, mais supprime le point sur lequel vous double-cliquez. Le clic droit ne termine pas et ne répète pas ; il ne sert qu’à déplacer la vue lorsque vous le faites glisser.

**Tout est dynamique, en permanence.** Modifiez un groupe de points, un rayon, un PIV ou une pente de plateforme, et la surface, les courbes de niveau, le corridor, les entrées en terre et les volumes se mettent à jour immédiatement. Rien à reconstruire, rien ne devient périmé.

**Rien n’est un objet de dessin.** Le plan est une vue du projet, pas un dessin que vous modifiez avec des commandes de CAO. Vous ne pouvez pas ajouter vos propres lignes ou textes, changer la couleur d’un calque ou décomposer quoi que ce soit. Exportez en DXF et terminez le dessin dans un logiciel de CAO.

**Pas de styles.** Couleurs, épaisseurs de trait, tailles d’étiquette et noms de calques sont fixes (voir [Calques du plan](topic:plan-layers)). Papier et Objet, dans la barre de l’application, basculent entre un écran clair et un écran sombre.

**Un seul de chaque.** Un seul terrain naturel, un seul résultat terrassé, un seul réseau de canalisations par projet. Plusieurs tracés et plateformes sont sans problème.

**Les unités sont des étiquettes.** Choisir {{ui:pieds US}} ou {{ui:Mètres}} ne convertit rien. Il n’y a pas d’échelle de dessin. Un système de coordonnées est facultatif : définissez-le sous {{ui:Coordonnées}} et rien ne bouge ; il indique seulement ce que signifient les nombres (voir [Définir le système de coordonnées du projet](topic:coordinate-systems)). Les pieds sont traités comme des pieds US d’arpentage lors de l’écriture en LandXML.

**Les lignes de rupture regroupées se joignent dans l’ordre des numéros de points.** Un groupe réglé sur {{ui:Ligne de rupture}} devient une seule ligne passant par tous ses points, dans l’ordre des numéros. Des codes communs (deux lignes d’écoulement codées « FL ») forment une seule ligne en zigzag ; dessinez-les à la main.

**Les stations sont les mêmes, les mètres diffèrent.** Les pieds utilisent des stations de 100 ft (12+34.56) ; les mètres utilisent des stations de 1000 m (1+234.567).

**Suppression sur un Mac.** La touche libellée delete sur Mac correspond à {{key:Backspace}} pour le navigateur. Utilisez Fn et supprimer, ou le bouton {{ui:Supprimer}}, pour supprimer une sélection.

**Les fichiers sont des téléchargements.** {{ui:Enregistrer}} télécharge un fichier `.civilcraft` à chaque fois ; il n’y a pas d’enregistrement par-dessus le fichier ouvert. Une copie de récupération des travaux non enregistrés est conservée dans ce navigateur ([Récupérer un travail non enregistré](common:recover)). Ouvrir un fichier de points remplace les points sans demander. Voir [Fichiers que vous pouvez ouvrir, enregistrer et exporter](topic:files).

**Les règles vous appartiennent.** Les règles de réseau de canalisations et l’assemblage de corridor partent de valeurs provisoires qui ne sont pas une norme. Fixez les vôtres avant de vous fier à un contrôle.

**Les volumes sont sur maille.** Le déblai et le remblai proviennent d’une maille fine entre les deux surfaces, à l’intérieur des entrées en terre, sans foisonnement ni retrait. Ils sont proches, mais non identiques, d’un volume TIN à TIN.

## Ce qui manque

Spirales autres que clothoïdes, assemblages qui changent le long de la route, plateformes inclinées, capacité d’avaloir et rétention, catalogues d’éléments, canalisations en profil, lotissement de parcelles et dimensionnement de lots, compensation aux moindres carrés et bases de données de levés, ouverture de DWG, et plus encore. La liste complète, avec ce qu’il faut faire aujourd’hui, se trouve dans [Pas encore disponible](topic:not-built-yet).
