---
title: Laisser un assistant IA travailler sur votre site
summary: Activez les assistants dans Paramètres pour qu’un assistant sur votre ordinateur puisse lire le site ouvert (points, surfaces, volumes, profils, parcelles), ajouter des points topographiques, enregistrer et exporter LandXML ou DWG, par l’intermédiaire de CadCraft Studio. Désactivé tant que vous ne l’activez pas.
keywords: ia, assistant, mcp, script, automatisation, studio, points, altitude, station, décalage, tracé, volume, déblai, remblai, profil, parcelle, landxml, dwg, usd, dossiers, autorisations, déconnexion, activité
from: 264da0b8
---

## Ce que vous apprendrez

Comment laisser un assistant IA (tout assistant qui parle MCP) travailler sur le site que vous avez ouvert, ce qu’il peut et ne peut pas faire, et comment l’arrêter.

## Ce qu’un assistant peut faire dans CivilCraft

| Il demande | Ce qu’il obtient | Autorisation requise |
|---|---|---|
| Le site | Nom, unités, système de coordonnées, groupes de points, tracés, surfaces, plateformes, parcelles et canalisations | Lecture |
| Points topographiques | Numéro, Est, Nord, altitude et description, par groupe, par description ou à l’intérieur d’un cadre | Lecture |
| Altitudes de surface | Le terrain naturel (ou la surface terrassée) aux points qu’il indique | Lecture |
| Stations et décalages | La station et le décalage de points le long d’un tracé, ou les coordonnées et l’altitude du terrain des stations | Lecture |
| Un profil | Altitudes du terrain, du profil projet et de la surface terrassée le long d’un tracé, tous les tant de pieds ou de mètres | Lecture |
| Déblai et remblai | Volumes entre le terrain naturel et la surface terrassée (chaque plateforme et chaque corridor aussi), ou entre le terrain et un niveau | Lecture |
| Parcelles | Sommets, surface (en acres ou en hectares), périmètre et description légale | Lecture |
| Une sélection | Les points qu’il nomme sont sélectionnés sur le plan, comme si vous les aviez choisis | {{ui:Édition}} |
| Nouveaux points topographiques | Points ajoutés avec les numéros qu’il donne, ou les prochains libres. Chaque appel est une étape que vous pouvez annuler | {{ui:Édition}} |
| Enregistrer | {{ui:Enregistrer}}, propre à CivilCraft | Enregistrer |
| LandXML ou DWG | Les mêmes fichiers que les boutons {{ui:LandXML}} et {{ui:DWG}} | Exporter |
| Le site en 3D | OpenUSD (.usdz, .usda ou .usdc) du terrain, de la surface terrassée, des plateformes et des canalisations, tel que la vue 3D l’exporte | Exporter |
| Plantes et nomenclature des plantes | Plantes trouvées dans la liste des plantes par n’importe quel nom, et les quantités de la nomenclature | Lecture |
| Plantation et terrassement | Plantes, massif ou haie placés, ou plateforme, merlon, noue ou zone de terrassement ajoutés, chacun en une étape annulable, avec son déblai et remblai | {{ui:Édition}} |
| Vérification d’irrigation | Débit de chaque zone, pression nécessaire à sa vanne et à l’alimentation, charge la plus défavorable, durées d’arrosage, problèmes et liste des matériaux, comme aide au calcul que vérifie un concepteur d’irrigation | Lecture |

Il travaille avec le site ouvert. Dans Studio, il peut aussi enregistrer et exporter dans les dossiers que vous choisissez (voir ci-dessous) ; sans dossier, ses fichiers sont téléchargés comme le font les boutons.

## Activer

Les assistants accèdent à CivilCraft par l’intermédiaire de CadCraft Studio sur votre ordinateur ; le navigateur seul ne donne aucun accès.

1. Ouvrez {{ui:Paramètres}} et choisissez l’onglet **CivilCraft**.
2. Sous **Assistants**, cochez **Autoriser les assistants IA et les scripts à utiliser CivilCraft**.
3. **Lecture** est cochée pour vous. Cochez **Édition**, **Enregistrer** ou **Exporter** seulement si l’assistant en a besoin.
4. Pour lui permettre d’enregistrer et d’exporter dans un dossier, choisissez {{ui:Ajouter un dossier…}} sous **Dossiers autorisés**, puis choisissez le dossier dans la boîte de dialogue de Studio. {{ui:Supprimer}} le retire aussitôt ; tout autre chemin est refusé.
5. Connectez l’assistant dans Studio (Studio affiche l’adresse et les réglages à coller dans l’assistant).

## Pendant qu’un assistant est connecté

Une note en haut du panneau de droite indique quel assistant est connecté et ce qu’il peut faire. Cliquez sur {{ui:Déconnecter}} pour terminer sa session immédiatement ; il devra se reconnecter pour continuer.

**Activité**, sous **Assistants** dans Paramètres, liste chaque appel fait par l’assistant, du plus récent au plus ancien, avec son résultat.

:::tip
Demandez en termes simples, par exemple « quelle est l’altitude du terrain tous les 50 pieds le long de la rue Main ? », « quels volumes de déblai et de remblai les plateformes demandent-elles ? » ou « ajoute un point de contrôle à ces coordonnées ». L’assistant lit le site et répond, ou fait la modification en une étape que vous pouvez annuler.
:::

## Sans ouvrir CivilCraft

Le serveur de fichiers CadCraft pour assistants (`npx @getcadcraft/mcp`) et la ligne de commande `cadcraft` ouvrent les projets CivilCraft enregistrés (`.civilcraft`, ou un ancien `.civilcraft.json`) ainsi que les fichiers de points, avec le code propre de CivilCraft, sans fenêtre : les mêmes outils de lecture, l’ajout de points, l’enregistrement du projet, LandXML et le site en 3D au format OpenUSD. `cadcraft convert site.civilcraft.json site.xml` écrit du LandXML depuis la ligne de commande. L’ouverture de LandXML, l’export DWG et les outils de l’espace de travail Paysage exigent toujours la fenêtre de CivilCraft.

## Désactiver

Décochez **Autoriser les assistants IA et les scripts à utiliser CivilCraft**. Tous les assistants sont déconnectés immédiatement, et le réglage est conservé pour la prochaine fois.

## Commencer par ce qu’il peut faire, et les longs travaux

Avant de commencer, un assistant connecté par Studio peut demander une vue d’ensemble : quelles applications sont ouvertes et acceptent les assistants, ce que vous avez autorisé dans chacune, ce que peuvent lire, modifier, enregistrer ou exporter les outils de chaque application (une ligne pour chacun), lesquels ne font que vérifier, les unités de travail de l’application, les parcours prêts à l’emploi qui s’y rattachent, et les outils qui vont ensemble (par exemple : essayer d’abord une modification en aperçu, puis lancer une vérification). Elle est construite à partir de ce que les applications et vos modules autorisés proposent à l’instant : elle n’est donc jamais périmée.

L’assistant est aussi prévenu lorsque cette liste change. Lorsque vous ouvrez une application, activez ou désactivez les assistants, modifiez ce qui est autorisé, ou autorisez ou retirez les outils d’un module complémentaire, un assistant connecté avec la commande de connexion de Studio en est informé en quelques secondes et demande lui-même la nouvelle liste. Celui qui se connecte par adresse et jeton ne voit le changement qu’à sa prochaine demande.

Les longs travaux indiquent leur avancement et peuvent être arrêtés. Lorsqu’un assistant renonce à attendre un appel long, Studio cesse aussi d’attendre et demande à l’application de s’arrêter. Une modification déjà en cours est achevée, jamais laissée à moitié, si bien qu’elle reste une étape que vous pouvez annuler. Les notes d’avancement parviennent aux assistants qui utilisent le serveur en ligne de commande ; par Studio, elles ne sont pas encore transmises.

## Voir aussi

- [Recettes pour assistants IA](common:assistants-recipes) : exemples détaillés, chacun avec les outils qu’il appelle.
- [Implanter un tracé en plan](topic:alignment)
- [Construire et affiner la surface](topic:build-surface)
- [Sélectionner, copier et coller des points topographiques](topic:copy-paste-points)
- [Paramètres de CivilCraft](topic:settings)
