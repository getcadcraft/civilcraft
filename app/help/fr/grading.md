---
title: Terrasser une plateforme de bâtiment
summary: Dessiner une plateforme plane, régler sa cote et ses talus de déblai et de remblai, et laisser CivilCraft la raccorder au terrain naturel et l’ajouter à la surface projet.
keywords: mur de soutènement, murs de soutènement, côté vertical, mur au lieu de talus, talus par côté, remblai, terrassement, plateforme, plateforme de bâtiment, entrée en terre, ligne caractéristique, groupe de terrassement, talus de déblai, talus de remblai, terrassement final, surface projet, terrassement de site
from: ea5c7719
---

Une plateforme est une zone plane à une seule altitude. Depuis son bord, CivilCraft terrasse vers l’extérieur, à votre talus de déblai là où le terrain est plus haut que la plateforme, et à votre talus de remblai là où il est plus bas, jusqu’à ce que le talus rejoigne le terrain naturel. Cette ligne de rencontre est la ligne d’entrée en terre. La plateforme et ses talus remplacent le terrain naturel à l’intérieur de la ligne d’entrée en terre pour former la surface projet.

## Dessiner la plateforme

Vous avez besoin d’une surface de terrain naturel au préalable.

1. Appuyez sur {{key:G}}, ou cliquez sur {{ui:Plateforme}} (onglet Site, groupe Aménagement du site ; dans la disposition classique, le groupe **Conception**).
   L’indication dit : « Plateforme : cliquez sur ses angles. Entrée ou double-clic termine, Retour arrière supprime le dernier, Échap annule. »
2. Cliquez sur les angles de la plateforme dans l’ordre, dans un sens ou dans l’autre. Un contour bleu suit le pointeur.
3. Appuyez sur {{key:Enter}} après le dernier angle (au moins trois).
   La plateforme est dessinée et sélectionnée. Elle part de l’altitude du terrain à son milieu, arrondie à 0.1, avec un talus de déblai de 2 : 1 et un talus de remblai de 3 : 1. La barre d’état indique par exemple « Plateforme 1 à l’altitude 254.3 (le terrain à son milieu), déblai 2:1, remblai 3:1. Modifiez-les dans Propriétés. »

:::warning
Terminez avec {{key:Enter}}. Le double-clic termine aussi, mais dans cette version il supprime l’angle sur lequel vous double-cliquez. Cliquez une fois sur le dernier angle, puis appuyez sur {{key:Enter}}.
:::

Le contour de la plateforme ne doit pas se croiser lui-même (« Le contour de la plateforme se croise lui-même. »).

## Régler l’altitude et les pentes

Avec la plateforme sélectionnée, le panneau de droite affiche **Plateforme** :

1. **Nom**.
2. **Altitude** : l’altitude plane de la plateforme. Si les angles portent leurs propres altitudes (le tableau des angles, ou une rampe), modifier cette valeur relève ou abaisse toute la plateforme : chaque angle se déplace de la même quantité.
3. **Talus de déblai** et **Talus de remblai**, en H:V (2 signifie 2 : 1). Les deux doivent être supérieurs à 0.
4. **Surface de la plateforme** et **Angles** sont affichés à titre indicatif.

Appuyez sur {{key:Enter}} après chaque valeur. La ligne d’entrée en terre, la surface projet et les volumes se mettent à jour aussitôt.

Sous les champs, une ligne indique par exemple « Ligne d’entrée en terre : 48 lignes de talus (20 en déblai, 28 en remblai), la plus éloignée à 31.20 ft. » Le plan trace la ligne d’entrée en terre et les lignes de talus en magenta.

## Comment l’entrée en terre est trouvée

- Les lignes de talus partent de chaque bord d’équerre, environ tous les vingtièmes de la taille de la plateforme.
- Aux angles saillants, elles s’éventaillent tous les 10°, si bien que le talus contourne l’angle.
- Aux angles rentrants, une ligne court le long de la bissectrice, là où les talus des deux bords se rencontrent.
- Chaque ligne monte au talus de déblai ou descend au talus de remblai jusqu’à atteindre le terrain.

## Talus par côté et murs de soutènement

Sous **Côtés et murs de soutènement** dans les propriétés d’une plateforme, d’un palier ou d’un merlon, chaque côté peut être terrassé à sa manière. Le côté 1 va du premier angle que vous avez cliqué au deuxième, le côté 2 du deuxième au troisième, et ainsi de suite.

- **Tous les côtés** : **Incliné** utilise les talus de déblai et de remblai ci-dessus sur chaque côté ; **Vertical : murs de soutènement** met un mur sur chaque côté.
- Par côté : **Talus ci-dessus**, **Ses propres talus** (saisissez un talus de déblai et de remblai pour ce côté) ou **Vertical (mur de soutènement)**.
- Saisissez un talus sous la forme `3` ou `3:1` (horizontal pour 1 vertical), `33%` ou `18.4°` ; il est affiché en H:1. Les talus de déblai et de remblai propres à la plateforme acceptent la même chose.
- Un côté vertical n’a pas de remblai en talus : un mur de soutènement longe le bord, de la plateforme jusqu’au terrain naturel (en remblai) ou du terrain jusqu’à la plateforme (en déblai). **Épaisseur du mur** (0.3 m ou 1 ft pour commencer) est la distance dont le terrain se décale du bord de la plateforme jusqu’au terrain naturel. Les volumes de déblai et de remblai excluent le talus que ce côté n’a plus.
- Là où un mur rencontre un côté incliné, le talus contourne l’extrémité du mur ; deux murs qui se rencontrent forment un onglet.
- Sous les champs : la longueur des murs, la face exposée (hauteur × longueur), la hauteur la plus grande et la hauteur moyenne.

Le plan trace la face extérieure de chaque mur avec de courts traits transversaux, et sa hauteur à ses deux extrémités et à son point le plus haut (sur le calque des murs de soutènement, qui passe aussi dans le DXF et le DWG). La vue 3D montre les murs comme des solides (Afficher › Murs de soutènement), et les exports GLB, OBJ et USD les incluent. Les coupes à travers le bord montrent le décrochement.

**Avertissements** (dans les propriétés et dans le panneau Problèmes) : un mur plus haut que **Avertir au-delà d’une hauteur de mur de** (1.0 m ou 3.3 ft pour commencer) « peut nécessiter un mur d’ingénieur ou un permis ; vérifiez les règles locales », et, lorsque vous saisissez la **Pente la plus raide que le sol tient**, tout côté dont le talus de déblai ou de remblai est plus raide que cette valeur. Ce sont des avertissements : le terrassement se construit quand même. Chaque modification est une étape pour {{key:Mod+Z}}.

## Déplacer les angles

Sélectionnez la plateforme, puis faites glisser une poignée carrée à un angle. Chaque glissement est une étape d’annulation. Ajouter ou supprimer un angle n’est pas encore disponible : supprimez la plateforme et redessinez-la.

## Quand elle ne se termine pas

Une case rouge sous **Terrassements** indique la plateforme et le problème :

| Message | Que faire |
|---|---|
| « 3 lignes de talus sortent de la surface avant de la rejoindre : la plateforme est trop près du bord de la surface, ou trop haute ou trop basse. » | Déplacez la plateforme vers l’intérieur du bord de la surface, ou rapprochez son altitude du terrain. |
| « La ligne d’entrée en terre se croise elle-même (les talus de différents côtés de la plateforme se heurtent). Remodelez la plateforme ou modifiez les talus. » | Cas typique des plateformes étroites ou en L, en déblai profond ou en remblai élevé. Élargissez la plateforme, réduisez l’écart de niveau ou rendez les talus plus raides. |
| « Le contour de la plateforme se croise lui-même. » | Redessinez les angles dans l’ordre autour de la plateforme. |

Une plateforme avec un problème est exclue de la surface projet et des volumes tant qu’elle n’est pas corrigée.

## Voir le résultat

1. Dans le navigateur du projet, sous **Surfaces**, cliquez sur {{ui:Projet (terrassé)}}. (Dans la disposition classique, réglez **Surface** dessus sous **Affichage**.)
   Les courbes de niveau courent maintenant à plat à travers la plateforme et suivent les talus jusqu’à la ligne d’entrée en terre.
2. Placez le pointeur sur la plateforme : la barre d’état affiche les altitudes **Terrain** et **Terrassé**.
3. Lisez le déblai et le remblai sous **Terrassements** ; voir [Volumes de terrassement](topic:volumes).

Les plateformes sont terrassées après les corridors, dans l’ordre où elles ont été dessinées. Une plateforme ultérieure remplace tout ce qui est antérieur à l’intérieur de sa propre ligne d’entrée en terre.

## Supprimer une plateforme

Sélectionnez-la et appuyez sur {{key:Delete}} (sur un Mac, Fn et supprimer), ou cliquez sur {{ui:Supprimer}}.

## Pas encore disponible

Les plateformes sont planes : les plateformes inclinées, les lignes caractéristiques à pente variable, les gradins, et le terrassement vers une cible de distance ou d’altitude ne sont pas encore disponibles. Voir [Pas encore disponible](topic:not-built-yet).
