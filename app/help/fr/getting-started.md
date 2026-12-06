---
title: Premiers pas avec CivilCraft
summary: Ce qu’est CivilCraft, comment l’ouvrir, et les dix premières minutes avec le site d’exemple, des points jusqu’à une courbe de niveau, une route et un projet enregistré.
keywords: démarrer, premier lancement, site d’exemple, introduction, démarrage rapide, tutoriel, commencer, nouveau projet
from: 644186c2
---

CivilCraft est l’application de conception civile et de sites de la famille CadCraft. Il prend des points topographiques et en fait une surface (un TIN) avec des courbes de niveau, puis vous laisse tracer des tracés avec des profils projet, balayer un corridor routier simple, terrasser des plateformes de bâtiment jusqu’au terrain, vérifier un réseau de canalisations gravitaire par rapport à vos règles et voir les volumes de déblai et de remblai. Il lit et écrit du LandXML, exporte le plan en DXF et le trace en PDF.

Si vous avez utilisé Civil 3D, les idées vous seront familières : points, groupes de points, lignes de rupture, tracés par PI, profils par PIV, corridors, terrassement, réseaux de canalisations. La façon de travailler est différente, et bien plus réduite : il n’y a pas de ligne de commande, pas de styles et pas de fichier de dessin. Lisez [Venant d’autres logiciels civils](topic:coming-from) une fois avant votre premier vrai chantier.

## Ce qu’il vous faut

- Un navigateur de bureau récent : Chrome, Edge, Firefox ou Safari. Voir [Navigateurs](common:browsers).
- Une souris ou un pavé tactile et un clavier, ou un écran tactile : le dessin dispose de boutons à l’écran {{ui:Terminer}}, {{ui:Annuler le point}} et {{ui:Annuler}} (voir [Souris, pavé tactile et tactile](topic:keyboard#mouse-trackpad-and-touch)).
- Le plan se dessine en 2D avec le canevas du navigateur. La [vue 3D](topic:site-3d) utilise les graphismes WebGL du navigateur ; si elle ne peut pas démarrer, la barre d’état indique pourquoi et le plan fonctionne toujours.
- Aucun compte et aucun envoi. Les fichiers s’ouvrent sur votre ordinateur et s’enregistrent par téléchargement. Voir [Vos fichiers](common:your-files).

:::note
CivilCraft fonctionne aujourd’hui comme une version navigateur précoce, encore en construction. Les versions de bureau ne sont pas encore disponibles, et l’enregistrement dans le cloud non plus. Tout ce que vous créez reste sur votre ordinateur jusqu’à ce que vous l’enregistriez ou l’exportiez.
:::

## Ouvrir CivilCraft

1. Ouvrez CivilCraft dans votre navigateur.
2. Attendez que l’écran se remplisse : une barre d’outils en haut, un panneau à gauche, le plan au centre et un panneau **Propriétés** à droite.
3. Sur un plan vide, vous voyez une boîte intitulée **Commencer avec des points topographiques**. Elle liste les premières étapes et contient un lien, « Ouvrir le site d’exemple ».

Pour utiliser CivilCraft plus tard sans connexion, cliquez sur {{ui:Enregistrer pour le hors ligne}} dans la barre de l’application et attendez {{ui:Prêt hors ligne}}. Cela inclut cette aide, le site d’exemple, ainsi que les bibliothèques 3D et SIG. Voir [Hors ligne](common:offline). Appuyez sur {{key:F1}} ou cliquez sur {{ui:Aide}} à tout moment pour ouvrir cette aide à côté de l’application.

## Vos dix premières minutes : le site d’exemple

Le site d’exemple est un petit levé en pieds US : 276 points en coordonnées state plane, une crête, une noue avec une ligne d’écoulement et deux sommets de berge. Il est fourni avec l’application, si bien que vous pouvez suivre sans fichier à vous.

1. Cliquez sur « Ouvrir le site d’exemple » dans la boîte sur le plan.
   La boîte de dialogue **Importer les points** s’ouvre. Elle indique « 276 points lus comme PNEZD (depuis la ligne d’en-tête), séparés par des virgules. » et affiche les premières lignes.
2. Cliquez sur {{ui:Importer}}.
   Le plan se remplit de points, de courbes de niveau et du bord de surface. La barre d’état en bas indique que les points ont été importés et combien de triangles compte la surface (546).
3. Regardez sous **Points** dans le panneau de gauche. Les points sont groupés par le premier mot de leur description : CP, FL, GRD, RIDGE, TBN, TBS et TREE.
4. Dans la colonne **Surface** de ce tableau, réglez **FL**, **RIDGE**, **TBN** et **TBS** sur {{ui:Ligne de rupture}}.
   La surface se reconstruit aussitôt. Les **Données de surface** indiquent maintenant « Lignes de rupture : 4 », et les courbes de niveau se plient brusquement le long de la ligne d’écoulement et de la crête au lieu de les croiser.
5. Placez le pointeur sur le plan. La barre d’état affiche l’Est et le Nord sous le pointeur, et l’altitude du terrain à cet endroit.
6. Sous **Affichage**, réglez {{ui:Courbes tous les}} sur 0.5 ft et activez {{ui:Tranches d’altitude}}. Une échelle de couleurs apparaît avec une légende sous les cases. Désactivez de nouveau les bandes lorsque vous avez fini.

Vous disposez maintenant d’une surface de terrain naturel. Ensuite, une route.

## Tracer une courte route

1. Appuyez sur {{key:A}} (ou cliquez sur {{ui:Tracé en plan}} dans le groupe **Conception**).
2. Cliquez sur trois points à travers le site, l’un après l’autre. Une ligne rouge suit le pointeur et indique la longueur et le gisement de l’alignement suivant.
3. Appuyez sur {{key:Enter}} pour terminer.
   Le tracé apparaît avec sa numérotation. Le panneau de droite affiche **Tracé en plan** : sa longueur, le tableau des PI et la courbe au PI du milieu (rayon de 100 ft, ou plus petit si 100 ft ne tient pas).
4. Dans le panneau de droite, sous **Profil projet**, cliquez sur {{ui:Commencer depuis le terrain}}.
   La vue de profil s’ouvre sous le plan avec le terrain naturel et une pente projet droite d’une extrémité à l’autre.
5. Appuyez sur {{key:I}} pour activer {{ui:Ajouter des PIV}}, puis cliquez une fois dans la vue de profil, près du milieu. Un PIV apparaît.
6. Dans le tableau des PIV à droite, saisissez une longueur de courbe (par exemple 100) dans la case **Courbe L** du PIV du milieu, et appuyez sur {{key:Enter}}. Le profil comporte maintenant une courbe verticale, avec sa valeur K indiquée.
7. Sous **Corridor**, cochez **Balayer un assemblage le long du profil projet**.
   La route est terrassée dans le terrain : voies, accotements et talus jusqu’à l’entrée en terre. Le bloc **Terrassements** indique le déblai et le remblai.

Ne vous souciez pas des valeurs exactes. Chaque nombre peut être modifié dans le panneau de droite, et {{key:Mod+Z}} annule la dernière modification.

## Enregistrer votre travail

1. Saisissez un nom dans **Nom** en haut du panneau de gauche.
2. Appuyez sur {{key:Mod+S}} (ou cliquez sur {{ui:Enregistrer}}).
   Le navigateur télécharge un fichier nommé d’après le site, se terminant par `.civilcraft`. Il contient les points, les réglages de surface, les tracés, les profils, les corridors, les plateformes et les canalisations.
3. Pour continuer plus tard, cliquez sur {{ui:Ouvrir}} (ou appuyez sur {{key:Mod+O}}) et choisissez ce fichier, ou déposez-le sur le plan.

:::warning
Il n’y a pas d’enregistrement automatique. Si vous fermez l’onglet avec des modifications non enregistrées, le navigateur demande si vous voulez partir ; si vous partez, les modifications sont perdues. Enregistrez souvent.
:::

## Où aller ensuite

- [Importer des points topographiques](topic:import-points) avec vos propres fichiers.
- [Construire et affiner la surface](topic:build-surface) avec des lignes de rupture et un contour.
- [L’écran, pièce par pièce](topic:workspace).
- [Clavier et souris](topic:keyboard).
