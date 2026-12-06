---
title: Lignes caractéristiques
summary: Tracer des lignes 3D que vous calez sommet par sommet, faire des décalages en gradins, et les utiliser comme lignes de rupture du terrain ou comme plateformes inclinées dans le projet.
keywords: commandes de lignes caractéristiques, exécuter puis choisir, ruban, ajouter au terrain, ajouter au groupe d’éléments, pente jusqu’à la surface, élément longitudinal, lignes d’équipe, FLTRIM, FLEXTEND, FLBREAK, FLJOIN, FLREVERSE, FLTERRAIN, FLGROUP, FLOFFSET, FLSLOPE, FLLONG, FLTEAM, élément de construction, ligne de construction, ligne de contrôle, ligne cachée, ligne de contrôle de fossé, emprise, élargissement, cible, courbe tangente, PI, point d’intersection, courbe brisée, non tangente, raccord, ajuster, prolonger, couper, joindre, inverser, arc, courbe, rayon, arc 3D, hélice, bordure courbe, superposition de pente, superposition d’altitude, flèches de pente, ligne caractéristique, pente, altitude, décalage en gradins, décalage, ligne de rupture, bordure, fossé, merlon, plateforme inclinée, entrée en terre, terrassement, polyligne 3D
from: 801453b9
---

Une ligne caractéristique est une ligne ayant une altitude à chaque sommet : une bordure, une ligne d’écoulement de fossé, le sommet d’un merlon, le bord d’une plateforme inclinée. Vous réglez ses altitudes par nombre ou par pente, vous la recopiez latéralement avec une marche vers le haut ou vers le bas, et vous choisissez ce que font les surfaces avec elle.

## En tracer une

1. Choisissez **Surface** › {{ui:Plus}} › {{ui:Ligne caractéristique}}, ou appuyez sur {{key:L}}.
2. Cliquez sur ses sommets sur le plan. Un clic sur un point topographique prend la place et l’altitude de ce point ; ailleurs, le sommet prend l’altitude du terrain naturel à cet endroit.
3. Appuyez sur {{key:Enter}} pour terminer une ligne ouverte, ou cliquez de nouveau sur le premier sommet pour la fermer.

La nouvelle ligne est sélectionnée et débute comme une ligne de rupture du terrain naturel, posée sur le sol.

## Courbes

Une courbe dans une ligne caractéristique est une **courbe tangente** : un arc qui quitte la ligne avant et la rejoint après, sans cassure. Vous la placez par son **PI**, l’angle où ses deux tangentes se rejoignent, comme dans l’outil Tracé en plan. Ses extrémités sont à leurs propres altitudes, sa pente court régulièrement le long de l’arc, et sa longueur se mesure le long de la courbe.

**Pendant le tracé**

1. L’outil Ligne caractéristique étant actif, une barre en haut à gauche du plan affiche {{ui:Curve}}, {{ui:Radius}} et {{ui:Radius from a point}}.
2. Appuyez sur {{key:C}} (ou {{ui:Curve}}) pour activer les courbes. Saisissez le rayon dans la barre et appuyez sur {{key:Enter}}.
3. Cliquez sur les sommets. Chacun que vous cliquez pendant que les courbes sont actives est un PI : une fois que la ligne se poursuit au-delà, elle est arrondie avec une courbe de ce rayon, tangente à la ligne des deux côtés. Le plan montre la courbe telle qu’elle sera, et les PI reliés par une fine ligne en tirets.
4. Pour prendre le rayon depuis le dessin, placez le sommet après le PI, appuyez sur {{key:R}} (ou {{ui:Radius from a point}}), et cliquez sur un point que la courbe doit traverser. Vous pouvez l’accrocher.
5. Appuyez de nouveau sur {{key:C}} pour revenir aux tangentes droites. Les courbes déjà placées restent, et les sommets que vous cliquez ensuite sont des angles simples. Vous pouvez activer et désactiver les courbes autant de fois que vous voulez dans une même ligne.

Si une courbe ne tient pas (sa longueur de tangente est plus grande que la ligne à côté d’elle, ou elle entrerait dans la courbe suivante), la ligne est affichée en tirets dans la couleur d’avertissement, et {{key:Enter}} indique quel sommet pose problème. Utilisez un rayon plus petit, ou avancez davantage avant le sommet suivant.

**Ensuite**, sélectionnez la ligne. Les **Propriétés** ont un tableau **Courbes (par PI)** avec une ligne pour chaque angle et chaque courbe :

- Saisissez un **rayon** pour modifier une courbe. Le PI et les deux tangentes restent à leur place ; les extrémités de la courbe glissent le long des tangentes, aux pentes propres à chaque tangente.
- Saisissez un rayon à un angle simple pour l’arrondir.
- Videz la case pour retirer la courbe. L’angle revient au PI.
- Le réticule déplace le PI vers un endroit que vous cliquez. La cible prend le rayon d’un point que la courbe doit traverser.
- Sur le plan, faites glisser un PI (le petit triangle) et la courbe suit, toujours tangente.

Le tableau donne aussi la déviation de chaque courbe, la longueur de tangente et la longueur d’arc. Dans le tableau des **Sommets**, une courbe est listée par son **PI** (le sommet que vous avez dessiné, où se rejoignent les deux tangentes), avec ses PC et PT sur les lignes voisines pour leurs altitudes et pentes. Saisissez un **Rayon** à n’importe quel sommet intérieur pour l’arrondir avec une courbe tangente, le sommet étant le PI, exactement comme dans les propriétés de courbe du tracé ; modifiez le rayon d’une courbe existante sur sa ligne PI ; videz la case pour retirer la courbe et revenir au sommet. Un rayon qui ne tient pas est refusé avec le même message que dans le tableau ci-dessus. Le premier et le dernier sommet n’ont pas de case de rayon. Une seule annulation les reprend tous.

:::note
Une courbe **non** tangente (une courbe brisée) peut encore arriver depuis un fichier, ou depuis une ligne tracée avant la version 0.12 (le tableau des **Sommets** n’en crée plus : un rayon y est toujours une courbe tangente au sommet). Les **Propriétés** indiquent alors combien d’articulations ne sont pas tangentes et les entourent sur le plan. {{ui:Make tangent}} place une courbe du même rayon au PI où ses deux lignes se rejoignent. Lorsqu’un arc rencontre un autre arc à un angle, il n’existe pas de réponse unique : ce cas vous est laissé.
:::

Les spirales ne sont pas réalisées : les courbes d’une ligne caractéristique sont des arcs de cercle.

La ligne sélectionnée affiche le rayon de chaque arc à côté de sa pente. La **Longueur** se mesure le long des arcs en plan ; la **Longueur 3D** compte aussi la montée et la descente. Les décalages en gradins conservent les arcs : un arc à l’extérieur d’un virage s’agrandit, un arc à l’intérieur rétrécit, et un décalage au-delà du centre d’un arc est refusé.

Les surfaces, la vue 3D et les exports DXF et DWG représentent chaque arc par de courts tronçons droits restant à moins de 0.01 de la courbe. Le LandXML les garde en arcs (voir **Arcs dans d’autres fichiers** ci-dessous).

## Les commandes de ligne caractéristique

Les outils qui agissent sur une ligne caractéristique sont des commandes que vous lancez d’abord, puis que vous pointez sur une ligne, comme le font les autres logiciels de conception civile. Elles figurent dans le groupe **Lignes caractéristiques** de l’onglet {{ui:Site}} du ruban Civil (à côté de {{ui:Plateforme}}, {{ui:Ligne caractéristique}} et {{ui:Groupes d'éléments}} ; le grand bouton est {{ui:Add to terrain}}, les autres sont sous la flèche du groupe), dans **Surface** › {{ui:Plus}} de la barre d’outils, dans l’onglet {{ui:Site}} aussi en {{ui:Dessin classique}}, et se tapent dans la ligne de commande :

| Commande | Saisie | Choisit | Ensuite |
|---|---|---|---|
| {{ui:Ajuster la ligne}} | FLTRIM | une ligne | la ligne contre laquelle ajuster, puis la partie à retirer |
| {{ui:Prolonger la ligne}} | FLEXTEND | une ligne | la ligne jusqu’à laquelle la prolonger |
| {{ui:Couper la ligne}} | FLBREAK | une ligne | l’endroit où la couper |
| {{ui:Joindre les lignes}} | FLJOIN | une ligne | la ligne à lui joindre |
| {{ui:Inverser la ligne}} | FLREVERSE | une ligne | rien : elle est retournée |
| {{ui:Add to terrain}} | FLTERRAIN, ADDTOTERRAIN | une ou plusieurs lignes | un petit panneau : un terrain auquel les ajouter, ou un nouveau terrain |
| {{ui:Ajouter au groupe d'éléments}} | FLGROUP, ADDTOGROUP | une ou plusieurs lignes | un petit panneau : un groupe, ou un nouveau groupe |
| {{ui:Décalage avec dénivelé}} | FLOFFSET, STEPOFFSET | une ou plusieurs lignes | un petit panneau : distance, hauteur ou pente |
| {{ui:Pente jusqu'à la surface}} | FLSLOPE, SLOPETOSURFACE | une ou plusieurs lignes | un petit panneau : côté, pente, surface ; chaque ligne sur toute sa longueur lorsque plusieurs sont choisies |
| {{ui:Élément longitudinal}} | FLLONG, LONGITUDINAL | une ligne | un petit panneau : un décalage qui varie le long de la ligne |
| {{ui:Lignes d'équipe}} | FLTEAM, TEAMLINES | une ligne | un petit panneau : partage, envoi, obtention de la version de l’équipe, arrêt |

**Lancez-la, puis choisissez.** Démarrez la commande ; la ligne d’état indique sur quoi cliquer. Si une ligne caractéristique est déjà sélectionnée, elle est utilisée et rien d’autre n’est demandé. Pour les commandes qui prennent plusieurs lignes, cliquez sur chaque ligne (elle est entourée sur le plan ; cliquez-la de nouveau pour la retirer), puis appuyez sur {{key:Enter}} ; {{key:Esc}} annule. Chaque exécution est une étape pour {{key:Mod+Z}}, quel que soit le nombre de lignes choisies.

**Dans les Propriétés**, une ligne sélectionnée a une rangée compacte de boutons **Outils** qui lancent les mêmes commandes avec cette ligne déjà choisie, et une ligne indiquant les terrains et groupes d’éléments qui la contiennent.

## Ajuster, prolonger, couper et joindre

Lancez {{ui:Ajuster la ligne}}, {{ui:Prolonger la ligne}}, {{ui:Couper la ligne}}, {{ui:Joindre les lignes}} ou {{ui:Inverser la ligne}} (ou sélectionnez une ligne et utilisez la rangée **Outils**) :

| Bouton | Ce qu’il fait |
|---|---|
| {{ui:Ajuster la ligne}} | Cliquez sur la ligne contre laquelle couper, puis sur la partie de la ligne sélectionnée à retirer. La ligne s’arrête au croisement, à sa propre altitude à cet endroit. Une partie retirée au milieu laisse deux lignes. |
| {{ui:Prolonger la ligne}} | Cliquez sur la ligne à atteindre. L’extrémité la plus proche de la ligne sélectionnée est prolongée jusqu’à la rencontrer : une extrémité droite se poursuit tout droit, un arc suit son propre cercle. L’altitude se poursuit à la pente propre de l’extrémité. |
| {{ui:Couper la ligne}} | Cliquez à l’endroit où couper la ligne en deux. Une ligne fermée est ouverte à cet endroit. |
| {{ui:Joindre les lignes}} | Cliquez sur la ligne à ajouter à celle-ci. Les extrémités les plus proches sont jointes. Si elles ne se rejoignent pas, un segment droit comble l’écart, et le message indique la largeur de l’écart et la différence d’altitude. |
| {{ui:Inverser la ligne}} | La ligne va dans l’autre sens : les stations partent de l’autre extrémité et les pentes changent de signe. |

Lignes et arcs sont rencontrés exactement, et non sur les courts tronçons dont un arc est tracé. Chacun de ces outils compte pour une étape de {{key:Mod+Z}}. Un morceau coupé d’une ligne reste dans les terrains où se trouvait sa ligne (voir [Terrains issus des lignes caractéristiques](topic:terrains)).

## Régler les altitudes et les pentes

**Propriétés** liste les sommets avec leur distance le long de la ligne, leur **Altitude** et la **Pente jusqu’au suivant** (en pourcentage). Saisissez l’un ou l’autre et appuyez sur {{key:Enter}} :

- Une altitude ne déplace que ce sommet.
- Une pente fixe l’altitude à l’extrémité éloignée de son segment ; les sommets suivants restent en place, si bien que la pente du segment suivant change.

Également dans **Propriétés** :

| Action | Ce qu’elle fait |
|---|---|
| **Relever ou abaisser tout de** | Ajoute la hauteur que vous saisissez à chaque sommet. |
| {{ui:Altitudes du terrain}} | Replace chaque sommet sur le terrain naturel (les sommets hors de la surface gardent les leurs, et sont listés). |
| {{ui:Une seule pente, du premier au dernier}} | Conserve les altitudes du premier et du dernier sommet, et place les sommets entre eux sur une pente régulière. |

La ligne sélectionnée affiche ses altitudes aux sommets et ses pentes le long des segments sur le plan. Faites glisser un sommet avec {{ui:Sélectionner}} pour le déplacer ; son altitude reste la même.

## Décalages en gradins

Lancez {{ui:Décalage avec dénivelé}} et choisissez une ou plusieurs lignes. Dans son panneau, saisissez une **Distance** (positive à droite du sens de la ligne, négative à gauche), puis une hauteur (monter ou descendre de) ou une pente en pourcentage, et cliquez sur {{ui:Créer la ligne décalée}}. La copie est une nouvelle ligne caractéristique : par exemple le dos d’une bordure à 0.5 ft sur le côté et 0.5 ft plus haut, ou un bord de fossé à 6 ft en sortie à 2 %. Une distance qui replierait la copie sur elle-même dans un virage serré est refusée.

## Pente jusqu’à une surface

Lancez {{ui:Pente jusqu'à la surface}} et choisissez une ou plusieurs lignes. Dans son panneau, choisissez le **Côté**, la portion de la ligne et la pente (par exemple 3:1), et produisez soit la ligne d’entrée en terre, soit le contour fermé du talus. Un talus part d’équerre à la ligne, vers le haut là où la surface est plus haute et vers le bas là où elle est plus basse, jusqu’à rencontrer la surface.

À un angle **extérieur** d’un virage, là où la ligne s’éloigne du côté choisi, le talus est balayé autour de l’angle : un éventail de lignes de talus autour du point d’angle, si bien que la ligne d’entrée en terre est une courbe arrondie sans pointe vive ni trou. À l’**intérieur** d’un virage, les deux talus se coupent à l’angle et la ligne d’entrée en terre se rejoint proprement. Un virage qui a déjà un rayon est suivi selon sa courbe, comme auparavant.

## Pentes et altitudes à l’écran

Appuyez sur {{key:E}}, ou cochez **Pentes et altitudes sur les lignes caractéristiques** sous **Affichage**, pour voir la pente de chaque ligne caractéristique le long de chaque segment (avec une petite flèche pointant vers le bas) et son altitude aux sommets. Elles ne s’affichent qu’à l’écran : rien n’est ajouté au dessin, et le PDF, le DXF et le DWG restent inchangés. Les segments courts et les sommets serrés restent sans étiquette jusqu’à ce que vous zoomiez. La ligne sélectionnée montre toujours ses propres pentes et altitudes.

## Dans la vue de profil

Une ligne caractéristique qui croise un tracé apparaît dans la vue de profil de ce tracé, avec son nom et son altitude au croisement ; les lignes qui longent le tracé peuvent aussi être affichées. Voir [Concevoir un profil en long](topic:profile).

## Éléments de construction

Un **élément de construction** est une ligne utilisée seulement pour la conception : une ligne de contrôle pour le fond d’un fossé, le pied ou la crête d’un talus, une limite d’emprise que le terrassement doit respecter, une ligne qui élargit une chaussée, ou une forme dans laquelle vous découpez. Cochez **Élément de construction** dans les Propriétés de la ligne.

- Elle est tracée **en tirets dans sa propre couleur** (violet), sur son propre calque, C-GRAD-CONS.
- Elle **ne terrasse rien** : elle ne fait pas partie de la surface projet et n’est jamais une ligne de rupture d’un terrain, d’un groupe d’éléments ou d’un filtre de terrain (un filtre ne la retient pas, et l’ajouter à un terrain n’ajoute rien). Ses volumes et aires sont nuls.
- Elle **fonctionne toujours** comme forme de découpe, comme forme de gabarit de terrain, et comme cible pour un corridor ou un gabarit d’élément, partout où une ligne caractéristique peut être choisie. Les listes de choix la marquent « (élément de construction) ».
- Vous pouvez la masquer. Sous **Afficher**, décochez {{ui:Éléments de construction}} pour alléger l’écran. Une ligne masquée contrôle toujours chaque gabarit, cible et découpe comme avant ; seul l’écran change (et elle ne peut pas être cliquée tant qu’elle est masquée : réactivez-la pour la sélectionner).
- Elle est **exclue des plans imprimés, du PDF, du DXF, du DWG et du LandXML** par défaut. Les boîtes d’export DXF/DWG et PDF ont {{ui:Inclure les éléments de construction}}, désactivée tant que vous ne la cochez pas. Le LandXML ne contient jamais d’éléments de construction.
- Décochez la case et la ligne redevient une ligne ordinaire, avec l’usage qu’elle avait auparavant.
- Un **tracé** peut aussi être un élément de construction : cochez **Élément de construction** dans ses propriétés. Il est tracé seulement comme un axe en tirets, et les corridors et cibles l’utilisent toujours.

Les anciennes versions ouvrent le fichier et montrent une ligne de construction comme une simple ligne qui n’est que tracée.

Un corridor du type **Corridor - assemblage de lignes caractéristiques décalées** (voir [Corridors en objets](topic:corridors#the-two-ways-to-build-a-corridor)) fait ses bords de voie, d’accotement et de talus comme lignes caractéristiques décalées à partir du tracé ; un corridor **par gabarits** prend ses points dans des gabarits et peut utiliser une ligne caractéristique comme cible.

## Ce que les surfaces en font

Choisissez **Usage** :

| Usage | Ce qui se passe |
|---|---|
| Ligne de rupture du terrain naturel | Le terrain naturel passe par la ligne à ses altitudes, comme une ligne de rupture tracée. |
| Intégrée au projet | Une ligne **fermée** devient une plateforme inclinée : la surface projet à l’intérieur est terrassée jusqu’à son bord. Activez **Entrée en terre jusqu’au terrain** pour faire courir des talus de déblai et de remblai (horizontal sur 1 vertical) depuis son bord jusqu’au terrain, comme le fait une plateforme ; chaque talus part de l’altitude propre du bord à cet endroit. |
| Seulement tracée | Elle reste sur le plan et sort en DXF, DWG et PDF (calque C-GRAD-FEAT, polylignes 3D), mais les surfaces l’ignorent. |

Les volumes, les coupes et la vue 3D incluent les lignes caractéristiques intégrées au projet, comme les plateformes. Chaque modification est une étape : {{key:Mod+Z}} l’annule.

## Groupes d'éléments

Une ligne caractéristique peut appartenir à autant de [groupes d'éléments](topic:feature-groups) que vous voulez. Lancez {{ui:Ajouter au groupe d'éléments}} et choisissez une ou plusieurs lignes pour les placer dans un groupe, ou pour créer un nouveau groupe à partir d’elles. Les propriétés d’une ligne indiquent les groupes dont elle fait partie. Il en va de même pour les [terrains](topic:terrains) : {{ui:Add to terrain}}.

## Élément longitudinal

Lancez {{ui:Élément longitudinal}} et choisissez une ligne. Dans son panneau, choisissez le **Côté**, la portion de la ligne, le décalage à chaque extrémité et la manière dont les altitudes changent (par pente, jusqu’à des altitudes, par pente depuis une altitude, ou par pente jusqu’à une altitude cible). Le résultat est une nouvelle ligne caractéristique dont la distance à la ligne choisie et les altitudes varient le long de celle-ci.

## Intervalle de tracé et étiquettes

Dans les propriétés d’une ligne caractéristique :

- **Intervalle de tracé** ajoute des sommets cachés le long des segments droits de la ligne, à cette distance les uns des autres (vide = 10 ft, ou 3 m dans un projet métrique ; 0 = désactivé). Ils servent seulement à trianguler là où la ligne est une ligne de rupture d’un terrain ou du terrain naturel, si bien qu’une ligne de 500 ft avec deux sommets à côté d’une ligne avec un sommet tous les 5 ft ne forme plus de longs triangles minces qui se contourent mal. Les sommets cachés ne sont jamais enregistrés comme sommets de la ligne et ne sont jamais montrés, et leurs altitudes suivent la pente du segment. Les courbes sont déjà en petits tronçons et restent telles quelles. La valeur est enregistrée avec le fichier ; les anciennes versions l’ignorent.
- **Étiquette** est un texte libre comme *Bassin 1*. {{ui:Ajouter par filtre…}} dans le menu d’un terrain choisit des lignes par étiquette (voir [Terrains issus des lignes caractéristiques](topic:terrains)).

## Partager des lignes avec votre équipe

Dans un dessin ouvert depuis vos fichiers cloud dans CadCraft Studio, sur une offre d’équipe, les propriétés du projet (rien de sélectionné) ont une section **Équipe** avec {{ui:Lignes de l’équipe…}} : les lignes que votre équipe a partagées, chacune avec sa révision, sans avoir à sélectionner une ligne caractéristique au préalable. Pour partager une ligne, lancez {{ui:Lignes d'équipe}} (FLTEAM) et choisissez-la ; son panneau la partage, publie une nouvelle révision, récupère celle de l’équipe, ou arrête le partage. Hors de ce réglage, le panneau indique ce qu’il lui faut.

## Arcs dans d’autres fichiers

| Fichier | Ce qui arrive à une ligne caractéristique avec des arcs |
|---|---|
| Projet CivilCraft | Conservé exactement. |
| LandXML | Écrite comme élément de plan de lignes et d’arcs avec leurs altitudes, puis relue avec ses arcs. Une ligne caractéristique venant d’un autre logiciel arrive comme **Seulement tracée** : choisissez son **Usage** pour la faire entrer dans une surface. |
| DWG et DXF | Une polyligne 3D ne peut pas porter un arc, donc la ligne est écrite en courts tronçons restant à moins de 0.01 de chaque arc. CivilCraft note aussi dans le dessin quels tronçons étaient des arcs : lorsque vous ouvrez le dessin comme tracés, {{ui:Lignes caractéristiques}} ramène les lignes comme lignes caractéristiques avec leurs arcs. Les autres logiciels voient une polyligne 3D ordinaire. |
