# Atlas Azure

Atlas dessine l’architecture visible d’un abonnement depuis Azure CLI. À partir des types de ressources et des propriétés de configuration, il distingue l’hébergement, l’implantation réseau, les dépendances, l’identité et la supervision. Un même moteur construit la carte de chaque abonnement, quelles que soient les conventions de nommage ou la répartition des groupes de ressources.

**[Télécharger les quatre exemples interactifs](https://github.com/liesai/az-atlas/releases/latest/download/atlas-exemples.html)**. Ouvrez le fichier HTML dans votre navigateur et utilisez les onglets pour comparer un portail web, un environnement de science des données, un traitement événementiel et une architecture mêlant AKS, App Service et SQL. Le fichier est autonome et ne contient que des données fictives.

Les rapports fonctionnent hors ligne, sans serveur ni dépendance npm. Aucun service d’IA externe ne reçoit le contenu de l’abonnement.

![Exemple fictif avec Application Gateway, App Service, ses sous-réseaux et ses dépendances](docs/portail-web.png)

## Démarrage

Sur Linux ou macOS, utilisez Node.js 18.17 ou supérieur, de préférence une version LTS maintenue. [Téléchargez la version complète](https://github.com/liesai/az-atlas/releases/latest/download/az-atlas.zip) et décompressez-la, ou clonez le dépôt avec `gh repo clone liesai/az-atlas`. Exécutez les commandes depuis le dossier du projet. La démo se lance sans compte Azure.

```bash
./atlas.mjs --demo --open

# Régénérer les quatre jeux de données et leurs schémas dans rapports/
npm run examples
```

Le comparateur est dans `rapports/exemples/index.html`. Les dossiers `rapports/web`, `rapports/ia`, `rapports/evenements` et `rapports/demo` contiennent les exports individuels.

Pour interroger Azure, vérifiez d’abord le contexte. Si nécessaire, ouvrez une session avec `az login`. Vérifiez la présence de l’[extension Azure Resource Graph](https://learn.microsoft.com/fr-fr/cli/azure/graph?view=azure-cli-latest) avec `az extension show --name resource-graph`. Si elle manque, installez-la avec `az extension add --name resource-graph`.

```bash
az account list --query "[].{Nom:name,Actif:isDefault,Etat:state}" --output table
./atlas.mjs --subscription "Nom de l’abonnement" --check --out rapports/mon-projet --open
```

Sans `--subscription`, Atlas choisit l’abonnement actif. Il résout son identifiant une seule fois, puis limite chaque appel Azure à cet abonnement. Il ne change pas la sélection de la CLI. Le script n’exécute aucune commande de modification Azure, aucune demande de clé et aucune connexion au plan de données.

```bash
# Abonnement actif, lecture des diagnostics incluse
./atlas.mjs --check --diagnostics --out rapports/actuel --open

# Deux groupes d’un même abonnement
./atlas.mjs -s "Nom de l’abonnement" -g rg-applications -g rg-reseau -o rapports/application

# Créer une copie masquée sans nouvel appel Azure
./atlas.mjs --from rapports/actuel/architecture.json --anonymize -o rapports/masque

# Générer à nouveau le rapport local depuis une capture existante
./atlas.mjs --from rapports/actuel/architecture.json -o rapports/lecture --open

./atlas.mjs --help
```

Sur une machine sans bureau, omettez `--open` et récupérez le fichier `index.html`. Si le système ne conserve pas le droit d’exécution, remplacez `./atlas.mjs` par `node atlas.mjs`.

## Lire la carte

- **Architecture** dessine les services avec les icônes Azure. Les cadres montrent les limites d’un réseau, d’un sous-réseau ou d’une ressource qui en contient d’autres. L’implantation de chaque élément est expliquée dans sa fiche. Les autres relations sont des flèches que vous pouvez sélectionner.
- **Analyse** résume les rôles détectés, retrouve les ensembles connectés et compte les éléments isolés ou hors inventaire. Choisissez un rôle pour filtrer la carte ou un ensemble pour le parcourir.
- **Chercher un lien entre deux ressources**, dans Analyse, recherche une chaîne de références dans toute la capture. Le parcours accepte les deux sens et conserve la direction de chaque flèche. Par défaut il écarte les correspondances DNS, l’identité et la supervision. Ces options sont activables séparément. Cliquez sur **Isoler sur la carte** pour examiner ou exporter la chaîne. Deux ressources qui ont le même réseau ou le même collecteur de journaux ne communiquent pas nécessairement entre elles.

- **Par groupe de ressources** affiche les ressources et les sous-réseaux intégrés. Les groupes sans ressource visible sont repliés au départ. Le bouton sous la liste permet de les inclure.
- **Services par groupe** rassemble les éléments du même type et du même service dans chaque groupe. Cliquez sur un bloc pour le déplier.
- **Liens entre groupes** montre les relations qui traversent les groupes. Une flèche rassemble les relations de même sens et de même catégorie. Cliquez dessus pour examiner les preuves individuelles.
- **Par région** utilise la région de chaque ressource. La région des métadonnées du groupe est indiquée dans sa fiche.
- **Par catégorie** répartit les services entre réseau, calcul, applications, données, identités, supervision, IA et autres.
- **Réseau** conserve les composants réseau et les ressources qui leur sont directement liées par une relation réseau.
- **Inventaire** présente les types ARM, les groupes, les régions, les états et le nombre de relations connues. Les titres de colonnes permettent de trier.
- **Relations** donne la source, la cible et le chemin de la propriété Azure. Les cibles hors inventaire sont signalées séparément.
- **Collecte en lecture seule** présente la portée, la date, les contrôles effectués et les échecs éventuels.

Pour alléger le dessin, **Regrouper les répétitions** rassemble à partir de trois instances les services sans enfant de même type, du même groupe, avec le même hébergement et les mêmes relations visibles. Les réseaux, sous-réseaux et interfaces restent individuels. Cliquez sur le symbole multiple pour voir chaque membre ou le déplier. Si plus de 200 symboles subsistent, la carte s’ouvre sur une synthèse par groupes ou services. Le menu au-dessus du dessin redonne accès à **Architecture**.

Les compteurs des groupes incluent les sous-réseaux intégrés. Les relations représentées par un cadre comptent aussi parmi les liens. Les libellés sont masqués lorsque l’espace manque. Passez la souris sur une flèche pour la lire ou cliquez pour retrouver la preuve.

| Action | Résultat |
| --- | --- |
| Clic sur un groupe dans la barre de gauche | Isoler le groupe ou annuler la sélection |
| Ctrl ou ⌘ et clic | Combiner plusieurs groupes |
| Clic sur le titre d’un cadre | Détail du groupe et liens avec les autres cadres |
| Clic sur une ressource | Propriétés, identifiant ARM, voisins directs et lien vers le portail |
| Clic sur une flèche | Type de relation et propriété d’origine |
| Clic sur une entrée de légende | Masquer ou rétablir ce type de lien |
| Inclure les voisins directs | Ajouter les ressources liées à la sélection, y compris dans d’autres groupes de la capture |
| Glisser le fond, molette ou pincement | Déplacer la carte ou zoomer |
| `/`, `F`, `+` et `-` | Rechercher, cadrer et régler le zoom |
| Échap | Fermer la fiche ou quitter le voisinage |

## Comment Atlas choisit les cadres et les flèches

La hiérarchie ARM donne la première indication. Un serveur SQL entoure par exemple ses bases. Un hébergement explicite relie ensuite une application à un plan App Service ou à un environnement Container Apps. Enfin, certains composants qui déclarent un unique sous-réseau sont dessinés à l’intérieur. Une hiérarchie ambiguë ou cyclique reste représentée par des liens.

Un [Private Endpoint](https://learn.microsoft.com/fr-fr/azure/private-link/private-endpoint-overview) est placé dans son sous-réseau. Le service cible garde son propre périmètre. De même, [l’intégration réseau sortante d’App Service](https://learn.microsoft.com/fr-fr/azure/app-service/overview-vnet-integration) est une flèche vers le sous-réseau. Ces choix suivent les [recommandations de conception de schémas Azure](https://learn.microsoft.com/en-us/azure/well-architected/architect-role/design-diagrams).

Le moteur distingue 22 rôles, dont « Rôle à préciser ». Le catalogue comprend 141 types ARM et des variantes selon le champ `kind`. Un service inconnu garde son type, ses propriétés prises en charge et ses références. Un nouveau type peut donc apparaître avant que le catalogue dispose d’une icône dédiée.

La flèche exprime la relation inscrite dans la configuration. Un rattachement à un sous-réseau, une règle d’accès et une destination de diagnostic ont des significations différentes. Une flèche ne garantit ni la connectivité, ni l’autorisation effective, ni la présence de trafic. L’absence de flèche ne démontre pas l’absence d’échanges.

| Catégorie | Exemples de relations |
| --- | --- |
| Hiérarchie | Réseau virtuel vers sous-réseau, serveur SQL vers base de données, ressource parente vers ressource enfant |
| Réseau | Interface, IP publique, sous-réseau, peering, NSG, NAT, route, Private Endpoint et service cible |
| Dépendance | Plan App Service, environnement Container Apps, disque attaché, registre ou compte de stockage |
| Identité et clés | Identité managée affectée par l’utilisateur, référence à un coffre ou au chiffrement |
| Supervision | Application Insights, Log Analytics, règles de surveillance et destinations Azure Monitor |
| Cible DNS | Correspondance exacte et unique d’un nom d’hôte configuré avec celui qu’une ressource déclare, en pointillés orange |

Atlas réconcilie les identifiants ARM sans tenir compte de la casse et conserve les chemins qui justifient les liens. Il peut ramener une référence à un sous-composant connu, comme une configuration IP, à sa ressource parente. Les autres références absentes restent dans la liste des cibles non résolues. Il ne relie pas deux services sur la seule base de leur nom, de leur groupe ou de leur région.

Le rapprochement DNS utilise certains champs structurés, par exemple les [cibles d’Application Gateway](https://learn.microsoft.com/en-us/azure/templates/microsoft.network/applicationgateways), les origines de Front Door, les services cibles d’API Management ou les registres Container Apps. Les noms d’hôte ambigus, les jokers et les URL contenant des paramètres ou des identifiants sont exclus. Aucun appel DNS ni test réseau n’est effectué. Seuls les chemins des deux propriétés sont conservés pour ce rapprochement.

**Limites de couverture.** [Resource Graph dépend des droits de lecture et des propriétés indexées](https://learn.microsoft.com/fr-fr/azure/governance/resource-graph/overview). Un compte peut ne voir qu’une partie de l’abonnement. Certains services, ressources enfants, réglages applicatifs et liens définis par DNS, IP ou chaîne de connexion peuvent manquer. Les applications installées à l’intérieur des VM et des clusters AKS, les règles RBAC effectives et les flux applicatifs ne sont pas inventoriés. Un accès réseau public déclaré comme activé peut être soumis à un pare-feu ou à d’autres restrictions.

## Collecte et contrôles

| Option | Effet |
| --- | --- |
| `-s`, `--subscription` | Nom ou identifiant d’un seul abonnement |
| `-g`, `--group` | Groupe à inclure, répétable. Une cible exclue reste hors inventaire |
| `--check` | Compare les ID complets avec `az group list` et `az resource list`. Le contrôle lit les listes de l’abonnement, puis limite la comparaison aux groupes retenus |
| `--diagnostics` | Appelle [az monitor diagnostic-settings list](https://learn.microsoft.com/fr-fr/cli/azure/monitor/diagnostic-settings?view=azure-cli-latest#az-monitor-diagnostic-settings-list) par ressource Azure, avec trois appels simultanés au maximum. Peut être lent sur un gros abonnement |
| `--page-size` | 1 à 1 000 entrées, 300 par défaut |
| `--from` | Relit un fichier `architecture.json` produit par Atlas. La date de capture est conservée |
| `--demo` | Utilise le scénario fictif local |
| `--anonymize` | Remplace les noms, enlève les ID, les adresses et les attributs détaillés. Les types, régions, volumes et relations restent reconnaissables |
| `-o`, `--out` | Dossier de destination. Par défaut, un sous-dossier de `rapports/` |
| `--open` | Ouvre la page via `xdg-open` ou `open` |

La collecte lit `ResourceContainers` et `Resources` avec `az graph query`. Le tri par ID, les jetons et la vérification des totaux permettent de [parcourir plusieurs pages](https://learn.microsoft.com/fr-fr/azure/governance/resource-graph/concepts/work-with-data). Un doublon ou une pagination incohérente interrompt la production du rapport. Avec `--check`, un écart entre les deux sources reste signalé. Les sources peuvent évoluer pendant la lecture.

## Livrables et confidentialité

| Fichier | Usage |
| --- | --- |
| `index.html` | Carte interactive autonome, inventaire et relations |
| `architecture.svg` | Schéma vectoriel de la capture complète, icônes incorporées |
| `architecture.drawio` | Conteneurs imbriqués, formes et connecteurs modifiables dans diagrams.net |
| `architecture.mmd` | Source Mermaid avec sous-graphes imbriqués pour la documentation |
| `groupes.svg`, `groupes.drawio` | Inventaire graphique par groupe de ressources, groupes vides compris |
| `architecture.json` | Modèle horodaté, rôles, relations et preuves réutilisables avec `--from` |
| `inventaire.csv`, `relations.csv` | Données tabulaires UTF-8, séparateur virgule |

Le bouton **Exporter** applique les filtres et la vue aux schémas. Il ajoute le format PNG. Les CSV conservent le détail des ressources sélectionnées. Le JSON contient toujours la capture entière. Les fichiers générés par la CLI couvrent la collecte complète.

Chaque champ `nodes[].architecture` expose le rôle et, quand il existe, le conteneur, la raison et la clé du lien justificatif. Chaque champ `links[].architecture` décrit le libellé, le rendu (`containment` ou `connector`) et la source (`hierarchy`, `arm-reference` ou `dns-match`). `links[].evidence` contient les propriétés à l’origine de la relation. Avec `--from`, la structure peut être recalculée à partir d’une ancienne capture. Les propriétés écartées par une ancienne version, notamment les valeurs DNS, nécessitent une nouvelle collecte pour détecter de nouvelles relations.

Les propriétés brutes sont traitées en mémoire. Les rapports n’en conservent qu’une sélection. Les valeurs des tags, les réglages applicatifs, les secrets et les chaînes de connexion ne sont pas des champs exportés. Par défaut, **les noms, ID, adresses IP et préfixes sont sensibles**. Relisez aussi une copie masquée avant toute diffusion. Utilisez un éditeur local pour les fichiers sensibles.

La page ne demande aucune ressource distante. Le bouton du portail ouvre un site Microsoft à votre demande. Le projet exclut `rapports/` du suivi Git. Les dossiers de rapport sont créés en mode `0700` et les fichiers en `0600` sur les systèmes POSIX. Un nouveau lancement dans le même dossier géré par Atlas remplace les versions précédentes. Enregistrez les modifications manuelles du fichier draw.io sous un autre nom et choisissez un nouveau dossier pour conserver l’historique.

## Développement et vérification

```bash
npm test
npm run examples
```

Les tests intégrés utilisent `node:test`. Le test facultatif du navigateur utilise Chrome et Playwright Core dans un répertoire temporaire. Il ouvre les fichiers en mode hors ligne, vérifie plusieurs tailles d’écran et télécharge les exports dans un dossier temporaire local.

```bash
outils="$(mktemp -d)"
npm install --prefix "$outils" --ignore-scripts --no-audit --no-fund playwright-core@1.56.1
NODE_PATH="$outils/node_modules" CHROME=/usr/bin/google-chrome node tools/smoke.cjs
NODE_PATH="$outils/node_modules" CHROME=/usr/bin/google-chrome node tools/smoke.cjs rapports/exemples/index.html
```

Pour étendre Atlas, ajoutez un type et son icône dans `azatlas/catalog.mjs`. Les propriétés Azure autorisées et le sens des relations se trouvent dans `azatlas/model.mjs`, les règles de rôle et d’imbrication dans `azatlas/semantics.mjs`. Les modules `scenes.mjs`, `layout.mjs` et `architecture-art.mjs` dessinent à partir du graphe. Les exemples ne fournissent ni position, ni rôle, ni connexion prédessinée. Ajoutez une capture fictive à la suite de tests pour valider une règle avant son utilisation.

Les [icônes d’architecture Azure de Microsoft](https://learn.microsoft.com/fr-fr/azure/architecture/icons/) sont utilisées dans le cadre de leurs conditions. Voir [NOTICE.md](NOTICE.md).
