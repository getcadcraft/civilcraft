---
title: Organiser votre propre disposition et enregistrer vos configurations
summary: Choisissez le panneau qui affiche le navigateur de projet, les Propriétés ou le contenu propre du panneau, l'emplacement de la boîte à outils et le contenu des barres ; enregistrez-la comme votre propre disposition, et conservez des configurations complètes sous un nom pour basculer de l'une à l'autre.
keywords: disposition, espace de travail, organiser, personnaliser, ma disposition, disposition personnelle, panneaux, éditeurs, navigateur de projet, propriétés, boîte à outils, barre rapide, boîte d'informations, environnement de travail, configuration, profil, enregistrer une configuration, basculer de configuration, exporter une configuration, importer une configuration, ccenv
from: 53e820be
---

En plus des trois dispositions intégrées, vous pouvez en organiser une à votre goût, et enregistrer l'ensemble de votre configuration sous un nom pour y revenir en une seule étape.

## Organiser votre propre disposition

1. Ouvrez {{ui:Paramètres}} (l'engrenage, ou {{key:Mod+,}}), choisissez {{ui:Général}}, puis {{ui:Disposition}}.
2. Choisissez {{ui:Organiser ma propre disposition…}}. La boîte de dialogue part de la disposition que vous utilisez actuellement.
3. Donnez-lui un nom, puis réglez :
   - **Au-dessus du dessin :** la barre d'outils de l'application, un ruban ou aucun des deux ; une barre de titre ; une boîte d'informations et les commandes qu'elle contient.
   - **À côté du dessin :** la boîte à outils à gauche, à droite ou pas du tout, avec ou sans {{ui:Mes outils}} ; le panneau qui porte les palettes, celui qui est au-dessus (le navigateur de projet ou les Propriétés, par exemple), et ceux qui sont en onglets dessous.
   - **La zone de dessin :** les onglets de vue, une barre rapide et une barre de vue avec les commandes que vous cochez, la palette d'édition, une barre d'état.
   - **Apparence :** taille, contours des boutons et style des onglets.
4. Choisissez {{ui:Utiliser cette disposition}}. L'application bascule immédiatement dessus, et toutes les applications qui gèrent des dispositions l'utilisent aussi.

Seuls les éléments disponibles dans cette application sont proposés. Votre disposition figure sous {{ui:Des modules complémentaires et des fichiers}} ; {{ui:Exporter cette disposition}} l'enregistre dans un fichier que vous pouvez transmettre à un collègue, et le bouton {{ui:Retirer}} la supprime. Les panneaux qu'elle contient peuvent toujours être ancrés, mis en flottement et déplacés dans leurs propres fenêtres, comme dans [Organiser les panneaux](common:arrange-panels).

## La ligne de commande sous le dessin uniquement

Une ligne de commande ancrée occupe normalement toute la largeur de la fenêtre. Un fichier de disposition (`.ccworkspace.json`) peut définir son étendue avec `span` sur le bloc de ligne de commande :

```json
{ "block": "commandline", "place": "bottom", "span": "drawing" }
```

- `"drawing"` place la ligne ancrée (saisie et historique) dans une bande sous le dessin uniquement. Les panneaux latéraux, comme Calques et Propriétés, descendent à côté d'elle jusqu'à la barre d'état.
- `"window"` est la valeur par défaut : la ligne occupe toute la largeur de la fenêtre.

La valeur appartient à la disposition : elle est conservée au redémarrage de l'application, à l'ouverture d'un autre fichier ou après une mise à jour, et elle suit les panneaux que vous redimensionnez, masquez ou regroupez. Une ligne de commande flottante ou masquée n'est pas concernée. Dans CadCraft, une largeur de ligne de commande que vous choisissez dans les Paramètres l'emporte sur la largeur donnée par la disposition. Les autres valeurs de la ligne de commande du fichier de disposition (`history`, `log`, `width`, `mode`) sont décrites dans le guide du fichier de disposition.

## Enregistrer votre configuration comme environnement de travail

Un environnement de travail regroupe toute votre configuration pour chaque application de ce navigateur : la disposition, le style de menu et vos raccourcis, le style de la barre d'outils, les panneaux et leurs tailles, et {{ui:Mes outils}}. Le thème et la langue n'en font pas partie.

- **Enregistrer :** saisissez un nom sous {{ui:Environnements de travail}} puis choisissez {{ui:Enregistrer ma configuration}}. Enregistrer sous un nom existant remplace cette configuration.
- **Basculer :** choisissez une configuration dans la liste et cliquez sur {{ui:Basculer dessus}}. L'application se recharge dans cette configuration ; si vous avez des modifications non enregistrées, l'application le demande d'abord, comme pour tout rechargement. En laboratoire, une configuration qui ne diffère de la vôtre que par ses dispositions bascule immédiatement, sans rechargement, et une configuration conserve aussi le style propre à chaque application.
- **Partager :** {{ui:Exporter}} enregistre la configuration choisie dans un fichier `.ccenv.json` ; {{ui:Importer une configuration…}} en ajoute une depuis un fichier. Un fichier ne règle jamais que ces choix, rien d'autre.
- **Retirer :** choisissez une configuration puis {{ui:Retirer}}.

Vous pouvez conserver jusqu'à douze configurations.

Pour modifier une disposition sans ouvrir la boîte de dialogue (faire glisser un bloc, faire un clic droit sur un outil), voir [Modifier une disposition à l'écran](common:layout-edit). Pour essayer d'abord les dispositions intégrées, voir [la disposition Boîte à outils et boîte d'informations](common:layout-toolbox), [la disposition Ruban et explorateur de projet](common:layout-ribbon) et [la disposition Dessin](common:layout-drafting).
