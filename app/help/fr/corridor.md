---
title: Balayer un corridor routier
summary: Activer un corridor pour un tracé, régler les valeurs de voie, d’accotement et de talus, et lire les coupes, les entrées en terre et les terrassements qu’il produit.
keywords: carrefour, rayon de raccordement d’angle, voie de virage, voie tournante, intersection biaise, carrefour, route sur route, route secondaire, intersection en T, croisement, niveau de plateforme, raccordement, dévers, transition, rattrapage, table de taux, pente transversale, rotation, corridor, assemblage, sous-assemblage, coupe type, route, voie, accotement, talus, entrée en terre, déblai, remblai, coupes, cible, cibles, cible de largeur, cible d’altitude, cible de décalage, élargissement, bord de chaussée, suivre un autre corridor
from: b2f49c27
---

Un corridor balaie une coupe type simple (un assemblage) le long d’un tracé et de son profil projet, la raccorde au terrain naturel et ajoute le résultat à la surface projet. Un tracé peut porter plusieurs corridors sur des plages de stations différentes, et un corridor peut être construit à partir de gabarits réutilisables par station ([Gabarits de corridor](topic:corridor-templates)). L’assemblage simple ci-dessous est le même des deux côtés ; pour donner à chaque côté ses propres éléments, voir [Construire chaque côté à partir d’éléments](topic:corridor#build-each-side-from-parts).

## L’assemblage

De l’axe vers l’extérieur, de chaque côté :

1. une **voie** d’une largeur donnée, descendant depuis le faîte à la **pente de voie**
2. un **accotement** d’une largeur donnée à la **pente d’accotement**
3. un **talus** depuis le bord de l’accotement jusqu’à sa rencontre avec le terrain : le **talus de déblai** là où le terrain est au-dessus, le **talus de remblai** là où il est en dessous

Les valeurs de départ sont des valeurs provisoires, pas une norme de projet :

| Valeur | Pieds US | Mètres |
|---|---|---|
| Largeur de voie | 12 ft | 3.6 m |
| Pente de voie | 2 % | 2 % |
| Largeur d’accotement | 4 ft | 1.2 m |
| Pente d’accotement | 4 % | 4 % |
| Talus de déblai | 2 : 1 | 2 : 1 |
| Talus de remblai | 3 : 1 | 3 : 1 |
| Coupe tous les | 10 ft | 5 m |

Les pentes des talus sont horizontales sur verticales (H:V) : 3 : 1 signifie 3 en travers pour 1 en descente.

## Construire le corridor

Il faut un tracé sans erreur et un profil projet avec au moins deux PIV et aucune erreur.

1. Sélectionnez le tracé.
2. Dans le panneau de droite, sous **Corridor - assemblage de lignes caractéristiques décalées**, cochez **Balayer un assemblage le long du profil projet**.
   Les champs apparaissent et le corridor est construit aussitôt. Le plan montre les bords de voie et d’accotement et les entrées en terre ; avec {{ui:Projet (terrassé)}} choisi sous **Affichage**, les courbes montrent le nouveau terrain.
3. Modifiez une valeur : **Largeur de voie**, **Pente de voie**, **Largeur d’accotement**, **Pente d’accotement**, **Talus de déblai**, **Talus de remblai**, **Coupe tous les**. Appuyez sur {{key:Enter}} après chacune. Les talus, et l’espacement des coupes, doivent être supérieurs à 0.
4. Lisez la ligne sous les champs, par exemple « 39 coupes de 0+00.00 à 3+86.36 ; déblai 240.2 cu yd, remblai 556.0 cu yd. »

Les coupes sont faites à chaque pas de **Coupe tous les**, aux extrémités, et au début et à la fin de chaque courbe horizontale et verticale. Chaque coupe et les lignes qui la traversent (axe, bords de voie et d’accotement, entrée en terre) deviennent des lignes de rupture de la surface projet.

Pour désactiver le corridor, décochez la case. Ses valeurs sont conservées pour la prochaine fois.

## Quand il ne se construit pas

Une case rouge sous les champs indique la cause :

| Message | Que faire |
|---|---|
| « Le corridor a besoin d’un profil projet sans erreur. » | Ajoutez des PIV, ou corrigez les courbes verticales qui se chevauchent (voir [Concevoir un profil en long](topic:profile)). |
| « Le profil projet ne chevauche pas le tracé. » | Déplacez les PIV dans la plage de stations du tracé. |
| « Le corridor a besoin d’au moins deux coupes sur la surface. » | La plus grande partie du corridor est hors du terrain naturel. |
| « 4 talus sortent de la surface avant de rejoindre le terrain. » | Près du bord de la surface, le talus ne peut pas atteindre le terrain. Éloignez la route du bord, ou abaissez la hauteur de remblai ou de déblai à cet endroit. |
| « Les lignes d’entrée en terre du corridor se croisent (des coupes se chevauchent, par exemple à l’intérieur d’une courbe serrée). Utilisez un rayon plus grand ou un assemblage plus étroit. » | Les coupes à l’intérieur d’une courbe serrée se chevauchent. Augmentez le rayon ou rétrécissez l’assemblage. |

Un corridor avec un problème n’est pas raccordé et ne compte pas dans les terrassements.

## Corridors et plateformes ensemble

La surface projet se construit dans l’ordre : d’abord chaque corridor, puis chaque plateforme. Là où le terrassement d’une plateforme chevauche un corridor, la plateforme l’emporte. Là où un élément ultérieur chevauche une route, seule la partie de la route dans l’entrée en terre de cet élément est remplacée ; le reste de la route, et toute ligne de rupture du terrain que la route traverse, garde sa forme. Les volumes sont calculés à l’intérieur de l’ensemble des entrées en terre ; voir [Volumes de terrassement](topic:volumes).

## Dévers

Dans une courbe, la route peut s’incliner vers l’intérieur, pour que la circulation soit moins poussée vers l’extérieur. Cochez **Appliquer le dévers aux courbes** sous **Dévers** dans les propriétés du tracé :

- Chaque courbe circulaire prend un taux **e** dans la table des taux : la première ligne dont le rayon est atteint par la courbe (une ligne au taux vide conserve le bombement normal). La table et la **Pente relative maximale** (0.5 % pour commencer) sont des valeurs provisoires, pas une norme : réglez-les d’après vos propres critères de projet. Ajoutez ou supprimez des lignes selon vos besoins.
- Les voies tournent autour de l’axe. Avant la courbe, la voie extérieure s’aplanit sur le **rattrapage** (bombement normal ÷ e × transition), puis, sur la **transition** (largeur de voie × e ÷ la pente), la voie extérieure continue à tourner jusqu’à ce que toute la route penche à e vers l’intérieur ; les deux tiers de la transition se trouvent avant la courbe et un tiers sur la courbe. Après la courbe, la même chose se produit à l’envers.
- Un accotement du côté bas n’est jamais plus plat que sa voie ; du côté haut, il garde sa propre pente (il roule par-dessus).
- Le tableau dessous liste le rayon, le taux, la transition et le rattrapage de chaque courbe, et l’endroit où le dévers complet commence et se termine. Le **diagramme du dévers** trace les pentes transversales des deux voies le long des stations (voie gauche en trait plein, droite en tirets).
- Une courbe trop courte pour atteindre le dévers complet, ou deux courbes dont les transitions se chevauchent, est signalée dans une case au-dessus du tableau.

Les coupes, les volumes, la vue 3D et les feuilles montrent la route inclinée. Chaque modification est une étape : {{key:Mod+Z}} l’annule.

## Cibles

Une cible déplace un point d’un côté de la route jusqu’à une ligne : le **bord de chaussée** ou le **bord d’accotement**, à **gauche** ou à **droite**. Chaque coupe rejoint la ligne d’équerre à l’axe, en allant vers l’extérieur de ce seul côté ; une cible à droite ne déplace donc jamais le côté gauche.

| Définit | Ce qui se passe là où une coupe rencontre la ligne |
|---|---|
| **Largeur** | Le point se place sur la ligne : la voie (ou l’accotement) s’élargit ou se rétrécit jusqu’à elle, en conservant sa pente transversale. |
| **Altitude** | Le point prend l’altitude de la ligne à cet endroit, à son propre décalage : la pente transversale de la voie (ou de l’accotement) suit. |

La ligne peut être une ligne caractéristique (quel que soit son **Usage**) ou une ligne d’un autre corridor : son axe, ses bords de chaussée, ses bords d’accotement ou ses entrées en terre. La ligne d’un corridor suit ce corridor : si vous modifiez l’autre route, celle-ci suit. CivilCraft construit d’abord l’autre corridor ; deux corridors qui se cibleraient mutuellement en boucle sont refusés d’un côté, et le tableau indique lequel.

1. Sélectionnez le tracé et activez son corridor.
2. Sous **Cibles**, cliquez sur {{ui:Ajouter une cible}}.
3. Choisissez le **Côté**, le **Point**, ce qu’elle **Définit** et **Jusqu’à la ligne**. Chaque modification est une étape d’annulation.

**Résultat** indique à combien de coupes la ligne a été atteinte. Les coupes qui ne l’atteignent pas (au-delà de ses extrémités, ou là où elle est derrière l’axe) conservent les valeurs de l’assemblage. Une ligne supprimée laisse le corridor tel qu’il était avant la cible, et le tableau l’indique. Un côté peut avoir une cible de largeur et une cible d’altitude pour chaque point.

## Construire chaque côté à partir d’éléments

Activez **Construire chaque côté à partir d’éléments** sous les réglages du corridor. Chaque côté a alors sa propre liste, de l’axe vers l’extérieur : voies, un accotement, un caniveau, une bordure, une bande plantée, un trottoir et, en dernier, le talus jusqu’au terrain (avec ses propres taux de déblai et de remblai). Partez de {{ui:Route rurale}} ou de {{ui:Rue urbaine}}, ajoutez et retirez des éléments, déplacez-les avec les flèches, et {{ui:Copier}} un côté vers l’autre. Chaque modification est une étape d’annulation.

Une pente transversale est la pente qui s’éloigne de la route : un trottoir qui évacue vers la route est donc négatif. Une bordure est une face de la hauteur que vous donnez, un dessus de la largeur que vous donnez, et une chute facultative à l’arrière. Le dévers incline toutes les voies de la première ligne ; le caniveau, la bordure, la bande et le trottoir se suspendent au bord des voies telles que construites. Les cibles déplacent toujours l’extrémité des voies et le dernier élément. Les coupes transversales indiquent la ligne de fil d’eau du caniveau, le dessus et l’arrière de la bordure, et le reste. Dans une courbe avec spirales, la transition est la spirale : bombement nul au TS, dévers complet au SC.

## Couches de chaussée

Une voie, un accotement, un caniveau, une bande plantée ou un trottoir peut porter sa structure : sous l’élément, {{ui:Ajouter une couche}} ajoute une couche avec un nom, un matériau, une épaisseur et son genre (surface, liaison, fondation, sous-fondation, couche de forme ou autre), de haut en bas. Les couches ne déplacent pas la surface de la route (son dessus est la surface projet) ; chacune se trouve sous son élément, sa profondeur étant mesurée verticalement. Les coupes transversales tracent le bas de chaque couche en tirets, et {{ui:Couches de chaussée : quantités}} liste l’aire en plan et le volume de chaque couche (aire le long du corridor à partir de ses coupes, volume = aire × épaisseur). L’export IFC écrit chaque couche comme un élément propre avec son épaisseur et son matériau (voir [Export et import IFC](topic:ifc)). L’épaisseur que vous saisissez est la vôtre : CivilCraft ne dimensionne pas les chaussées.

## Là où les routes rencontrent des routes, des plateformes et des chemins

Avec {{ui:Raccorder les routes et les plateformes qu'elle rencontre}} activé (il l’est pour chaque corridor), CivilCraft raccorde un corridor à ce qu’il rencontre en plan :

- **Une route qui se termine sur une autre route** (l’extrémité de son tracé se trouve sur l’autre route, ou à moins d’environ la moitié de sa propre largeur de chaussée du bord de cette route) est la route secondaire d’un carrefour. La route rencontrée ouvre son bord pour la chaussée de la route secondaire : à travers l’embouchure, l’accotement, la bordure, la bande et le trottoir sont posés sur le taux transversal de la voie et dessinés comme chaussée. La route secondaire est posée sur la surface de la route principale là où les deux se recouvrent, et relevée ou abaissée jusqu’à elle sur l’approche.
- **Deux routes qui se croisent** sont raccordées de la même façon des deux côtés. La route listée la première sous Tracés est la route principale ; l’autre suit sa surface à travers le croisement.
- **Une route qui se termine sur une plateforme** (à l’intérieur, ou à moins d’environ la moitié de sa largeur de chaussée de son bord) arrive au niveau de la plateforme et s’y raccorde sur l’approche.
- **Un chemin** (Paysage › Aménagements durs) s’arrête au bord extérieur d’une route, au niveau du trottoir ou de l’accotement à cet endroit, au lieu de passer par-dessus la route. Un chemin qui traverse une route devient deux tronçons. Une extrémité tracée un peu en retrait d’une route (à moins du double de la largeur du chemin) est prolongée jusqu’à son bord.

Les propriétés indiquent ce que chaque corridor a raccordé, de combien il a été relevé ou abaissé à cet endroit, et sur quelle longueur. Cette longueur est la plus grande de 10 m (30 ft) et de vingt fois la variation, et jamais plus de 45 % du corridor. **Le profil projet n’est pas modifié** : la vue de profil montre toujours la ligne de projet que vous avez tracée, et les coupes, la surface projet, les volumes et la vue 3D montrent la route telle qu’elle est raccordée. Pour rendre le raccord exact par conception, déplacez le dernier PIV au niveau indiqué dans les propriétés.

Désactivez l’interrupteur d’un corridor pour le laisser exactement tel que son profil et son assemblage le décrivent ; il ne prend alors part à aucun carrefour, ni comme route secondaire ni comme route principale. Les routes qui se rejoignent presque en ligne (à moins d’environ 20°) sont laissées telles quelles, de même que les pistes.

### Rayons d’angle, voies tournantes et carrefours biais

Les angles d’un carrefour sont arrondis. Sous **Carrefours** dans les propriétés d’une route, chaque carrefour qu’elle rencontre (comme route secondaire ou route principale) a un **rayon de raccordement d’angle**, puis un rayon par angle. Le raccordement d’un angle est l’arc de cercle compris entre le bord de chaussée de la route secondaire et celui de la route principale : la longueur de tangente est le rayon divisé par tan(ψ/2), pour l’angle ψ entre les deux bords ; ainsi, sur un carrefour biais, l’angle aigu reçoit un raccordement plus long que l’angle obtus. Laissé vide, le rayon suit l’intersection en plan voisine (Sols, routes, levé, mines et liaisons), ou 9 m (30 ft) s’il n’y en a pas. Un rayon qui ne tient pas sur la route est raccourci, et les propriétés le signalent.

La surface à l’intérieur de chaque raccordement est terrassée à partir du bord de chaussée de la route principale, du bord de chaussée de la route secondaire et de l’arc entre les deux (son altitude passant en douceur d’un point de tangence à l’autre), si bien que les courbes de niveau, les coupes transversales, les volumes et la vue 3D suivent l’angle arrondi. Les éléments de bordure et de caniveau ne sont pas prolongés autour du raccordement : celui-ci est terrassé au niveau de la voie de la route, prolongé au taux transversal de la voie.

Une **voie tournante** élargit la chaussée d’une route à mesure qu’elle approche d’un carrefour. Pour chaque approche (circulation venant d’un côté ou de l’autre), choisissez pas de voie tournante, une voie de virage à gauche ou une voie de virage à droite, puis sa largeur, la longueur de son effilement et la longueur de stockage : rien avant l’effilement, l’effilement jusqu’à la pleine largeur, la pleine largeur sur la longueur de stockage jusqu’au carrefour. Le bord de chaussée et tout ce qui se trouve au-delà se déplacent vers l’extérieur, terrassés au taux transversal de la route, et le raccordement d’angle de ce côté part du bord élargi.

Les routes qui se rencontrent selon un angle autre que 90° sont raccordées le long du bord de l’autre route, à cet angle. Sous **45°**, un raccordement d’angle ne peut pas être tracé : les propriétés le disent, les angles restent droits et les routes sont tout de même raccordées.

Ce qu’un carrefour ne fait pas encore : pas d’îlots ; la bordure et le caniveau ne sont pas tracés autour d’un raccordement ; une voie tournante n’est que l’élargissement (sans marquage) ; et un corridor construit à partir de gabarits ouvre son bord de façon simple (un fossé ou un mur de sa condition de fin est mis à niveau à travers l’embouchure, sans ponceau). Pour les raccordements d’angle en plan, la visibilité et le marquage, voir [Sols, routes, levé, mines et liaisons](topic:soils-roads-survey-mines-links).

## Ce qui n’est pas encore réalisé

Les cibles pour la pente d’entrée en terre ne sont pas encore disponibles. Pour un corridor qui change le long de la route, avec gauche et droite séparées, utilisez [Gabarits de corridor](topic:corridor-templates). Voir [Pas encore disponible](topic:not-built-yet).
