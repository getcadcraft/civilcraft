---
title: Fichiers que vous pouvez ouvrir, enregistrer et exporter
summary: Fichiers de points, LandXML et projets CivilCraft en entrée ; projets, LandXML, DXF et PDF en sortie ; ce que garde chacun, où vont les fichiers, et ce qui change hors ligne.
keywords: ouvrir, enregistrer, exporter, importer, formats de fichiers, csv, txt, landxml, xml, dxf, pdf, json, télécharger, fichier de projet
from: 47e5e581
---

CivilCraft ouvre des fichiers de votre ordinateur et enregistre en les téléchargeant. Rien n’est envoyé et rien n’est conservé sur un serveur. Voir aussi [Vos fichiers](common:your-files).

## Ce qu’il ouvre

Cliquez sur {{ui:Ouvrir}} (ou appuyez sur {{key:Mod+O}}) et choisissez un fichier, ou faites glisser le fichier depuis {{pick:mac=Finder|windows=Explorateur de fichiers|linux=votre gestionnaire de fichiers}} sur le plan. Un fichier à la fois ; les fichiers de plus de 200 MB sont refusés. Un fichier LandXML ou de projet de plus de 32 MB est lu par morceaux d’environ 4 MB, jamais comme un seul bloc de texte ; pendant qu’un LandXML s’ouvre, attendez-vous à ce qu’il occupe environ 13 fois la taille du fichier en mémoire (un fichier de 69 MB a utilisé environ 0.9 GB dans notre test).

| Type | Noms de fichiers | Ce qui se passe |
|---|---|---|
| Fichier de points | `.csv`, `.txt`, `.pnt`, `.xyz` (tout fichier texte) | La boîte de dialogue **Importer les points** s’ouvre. Les points remplacent les points du projet ; tracés, plateformes et canalisations restent. |
| LandXML | `.xml`, `.landxml` | Un **nouveau projet** est créé à partir du fichier (on vous demande d’abord si le projet actuel a des modifications non enregistrées). |
| Projet CivilCraft | `.civilcraft` (un ancien `.civilcraft.json`, ou tout projet `.json`, s’ouvre aussi) | Le projet s’ouvre tel qu’il a été enregistré (on vous demande d’abord si le projet actuel a des modifications non enregistrées). |

CivilCraft décide d’après l’extension du fichier, puis d’après ses premiers caractères : un texte commençant par `{` est lu comme un projet, un texte commençant par `<` comme du LandXML, tout autre contenu comme un fichier de points. Un fichier grisé dans la boîte d’ouverture peut tout de même être déposé sur le plan.

:::note
Importer un fichier de points dans un projet qui a déjà des points les remplace sans demander, et efface l’historique d’annulation (l’ouverture de tout fichier repart à zéro pour l’annulation). Si la surface vient d’un LandXML, importer des points la remet en surface construite à partir des points. Enregistrez d’abord si vous voulez peut-être récupérer les anciens points.
:::

Détails : [Formats de fichiers de points](topic:point-file-formats), [LandXML : ce qui est lu et écrit](topic:landxml-reference).

## Ce qu’il enregistre

{{ui:Fermer}} dans le groupe {{ui:Fichier}} ferme le projet ouvert et laisse un projet vide, en demandant d’abord s’il y a des modifications non enregistrées.

{{ui:Enregistrer}} ({{key:Mod+S}}) écrit deux fichiers côte à côte, nommés d’après **Nom** dans le panneau de gauche : `<name>.civilcraft`, le projet que vous continuez à modifier, et `<name>.ifc`, le même projet en IFC 4.3 pour les autres logiciels (voir [Export et import IFC](topic:ifc)). Chaque fichier mentionne l’autre, et l’IFC contient aussi une copie compressée du projet, si bien qu’un IFC envoyé seul se rouvre entièrement modifiable.

- **Dans Studio**, les deux fichiers sont écrits l’un à côté de l’autre, sur place.
- **Dans Chrome et Edge**, le premier enregistrement demande un dossier et y écrit les deux ; les enregistrements suivants vont dans le même dossier. Annulez la question du dossier pour télécharger les deux à la place.
- **Dans les autres navigateurs**, les deux fichiers sont téléchargés, le fichier de projet en premier.

L’ouverture de l’un des deux fichiers cherche l’autre. Ouvrez les deux ensemble (ou déposez-les ensemble), ou ouvrez-en un seul : dans Studio, l’autre est trouvé dans le même dossier ; dans un navigateur, CivilCraft vous demande de l’ajouter, ou de continuer avec celui que vous avez. Si l’IFC a été modifié par un autre logiciel après l’enregistrement par CivilCraft, ou si un fichier est plus ancien que l’autre, le projet s’ouvre à partir du plus récent, et le panneau Problèmes indique ce qui s’est passé, avec **Enregistrer maintenant** (réécrit les deux fichiers) et **Afficher la géométrie de l’IFC comme référence**. Un IFC seul, modifié par un autre logiciel, s’ouvre à partir de sa copie du projet, avec ce qui correspond encore : les tracés qu’il a modifiés prennent sa géométrie, les objets qu’il a supprimés sont exclus, et le reste de ses modifications est listé, non appliqué. Un fichier de projet antérieur à la version 0.7.1 s’ouvre comme avant.

Le fichier de projet conserve :

- chaque point (numéro, coordonnées, altitude, description) et le nom du fichier de points dont ils proviennent
- les réglages de surface : choix des groupes, lignes de rupture tracées, contour, arête extérieure la plus longue, et un TIN lu depuis du LandXML
- les réglages d’affichage
- les tracés avec leurs PI, rayons et station de départ, leurs profils projet (PIV et longueurs de courbe) et les réglages de corridor
- les plateformes et le réseau de canalisations avec ses règles

Il ne conserve pas l’historique d’annulation. Les surfaces, les courbes de niveau, les entrées en terre et les volumes ne sont pas enregistrés ; ils sont reconstruits à partir des données enregistrées à l’ouverture du projet. Un fichier de projet venant d’une version plus récente de CivilCraft est refusé, avec un message qui indique sa version.

## Ce qu’il exporte

| Bouton | Fichier | Contenu |
|---|---|---|
| {{ui:LandXML}} | `<name>.xml` | LandXML 1.2 : points, terrain naturel (et surface projet lorsqu’il en existe une) sous forme de surfaces TIN, tracés, profils du terrain et du projet, réseau de canalisations |
| {{ui:DXF}} | `<name>.dxf` | DXF R12 des tracés du plan tels qu’affichés, sur des calques nommés |
| {{ui:DWG}} | `<name>.dwg` | Les mêmes tracés en dessin DWG, au format choisi (2000 à 2018) |
| {{ui:PDF}} | `<name>.pdf` | Un tracé vectoriel du plan sur une feuille, à une échelle choisie |
| GLB ou OBJ (sur la barre de la vue 3D) | `<name>-3d.glb`, `<name>-3d.obj` | Ce que montre la vue 3D sous forme de modèle 3D : mètres, Y vers le haut, échelle réelle, autour d’une origine locale enregistrée |

Ce que laisse de côté chacun : [Échanger du LandXML](topic:landxml), [Exporter le plan en DXF](topic:dxf-export) (DWG aussi), [Tracer le plan en PDF](topic:plot-pdf), [Exporter le site en 3D](topic:export-3d).

## Où vont les fichiers

Les fichiers enregistrés et exportés vont là où votre navigateur place les téléchargements, généralement le dossier Téléchargements. Pour choisir un dossier à chaque fois :

:::chromium
Ouvrez les **Paramètres** du navigateur, puis **Téléchargements**, et activez **Demander où enregistrer chaque fichier avant de le télécharger**.
:::

:::firefox
Ouvrez **Paramètres**, puis **Général**, et sous **Fichiers et applications** choisissez **Toujours demander où enregistrer les fichiers**.
:::

:::safari
Ouvrez **Safari > Réglages > Général** et réglez **Emplacement des téléchargements** sur **Demander pour chaque téléchargement**.
:::

Si vous enregistrez deux fois avec le même nom, le navigateur peut ajouter un numéro au second fichier, par exemple `Site (1).civilcraft`. Ouvrez le plus récent la prochaine fois.

## En ligne et hors ligne

CivilCraft ne fonctionne que sur votre ordinateur dans tous les cas : l’ouverture lit le fichier dans le navigateur, et l’enregistrement le télécharge. Pour ouvrir CivilCraft sans aucune connexion, enregistrez-le d’abord pour une utilisation hors ligne :

1. En ligne, cliquez sur {{ui:Enregistrer pour le hors ligne}} dans la barre de l’application en haut.
2. Le bouton compte (« Enregistrement 12 sur 30 »), puis affiche {{ui:Prêt hors ligne}}. CivilCraft est petit (environ 0.6 MB), donc cela prend un moment. La copie enregistrée inclut cette aide et le site d’exemple.
3. Sans connexion, ouvrez la même adresse (ou un signet vers elle). Tout fonctionne, y compris l’ouverture du site d’exemple.

Les autres états du bouton :

- {{ui:Enregistrement impossible}} : certains fichiers n’ont pas été téléchargés. Vérifiez la connexion et cliquez dessus pour réessayer.
- {{ui:Hors ligne indisponible}} : cette fenêtre du navigateur ne peut pas garder une copie hors ligne (les fenêtres privées et certains ordinateurs gérés le bloquent). Utilisez une fenêtre normale.

Cliquez sur {{ui:Prêt hors ligne}} pour voir quand la copie a été enregistrée, avec deux choix : {{ui:Enregistrer à nouveau (obtenir la version la plus récente)}} et {{ui:Supprimer la copie hors ligne}}. Enregistrez à nouveau avant une visite de site, pour que la copie corresponde à la version la plus récente. Plus de détails dans [Hors ligne](common:offline).

:::offline
Vous êtes hors ligne actuellement. Si CivilCraft a été enregistré pour une utilisation hors ligne, tout fonctionne, y compris le site d’exemple. Sinon, continuez à travailler dans cet onglet, mais ne le rechargez pas avant d’être de nouveau en ligne ; sans copie enregistrée, l’ouverture du site d’exemple échoue avec « L’exemple n’a pas pu être chargé ».
:::

:::tip
Pour une utilisation sur le terrain, enregistrez CivilCraft pour une utilisation hors ligne et apportez vos fichiers de points sur l’ordinateur portable lui-même. Les projets et exports s’enregistrent comme téléchargements sans connexion, si bien que vous pouvez importer les relevés d’une journée, vérifier la surface et enregistrer le projet sur le terrain.
:::

L’enregistrement dans le cloud n’est pas encore disponible, et les versions de bureau ne sont pas encore sorties. Aujourd’hui, les fichiers que vous enregistrez sont la seule copie : conservez-les à un endroit sauvegardé.

## Modules complémentaires utilisés par un fichier

Lorsque vous enregistrez un projet qui contient des données d’un module complémentaire (les cases de Réglementations de construction, ou une source de De l’adresse au site), le fichier enregistre quels modules et quelles versions. Ouvert sur un ordinateur qui n’en a pas un, une barre au-dessus du plan le signale et propose de l’ajouter depuis la liste de votre compte. Cet enregistrement n’est qu’une note : le fichier s’ouvre dans tous les cas.

## Annuler depuis Studio

Dans CadCraft Studio, chaque étape que vous terminez dans CivilCraft est transmise à Studio, si bien que son annulation au niveau du projet peut annuler la dernière étape de toutes les applications. Studio n’annule une étape que si la pile d’annulation de CivilCraft est exactement dans l’état laissé par cette étape ; après l’ouverture d’un autre fichier, il ignore cette fenêtre.

## Fermeture avec modifications non enregistrées

Lorsque le projet a des modifications non enregistrées et que vous fermez l’onglet, rechargez la page ou quittez-la, le navigateur demande si vous voulez partir. Son texte et son aspect appartiennent au navigateur et ne peuvent pas être modifiés par CivilCraft. {{ui:Nouveau}}, ainsi que l’ouverture d’un projet ou d’un fichier LandXML, demandent plutôt dans la boîte propre à CivilCraft **Modifications non enregistrées**, avec {{ui:Annuler}}, {{ui:Ne pas enregistrer}} et {{ui:Enregistrer une copie}}.
