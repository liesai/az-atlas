// Architecture rules describe resource semantics, never a customer's naming scheme.
// They run on the same sanitized data in Node and in the browser.
export const roles = {
  public:    { name: 'Adresse ou publication', order: 0, color: '#1568b1' },
  ingress:   { name: 'Accès et distribution', order: 1, color: '#115fa4' },
  runtime:   { name: 'Exécution applicative', order: 2, color: '#2257a6' },
  host:      { name: 'Hébergement', order: 2, color: '#2564b1' },
  compute:   { name: 'Calcul', order: 2, color: '#2564b1' },
  transport: { name: 'Messagerie et événements', order: 3, color: '#8a4b9e' },
  process:   { name: 'Traitement des données', order: 3, color: '#8250a6' },
  ai:        { name: 'Services IA', order: 3, color: '#7149b8' },
  fabric:    { name: 'Réseau virtuel', order: 3, color: '#087e81' },
  subnet:    { name: 'Sous-réseau', order: 3, color: '#087b74' },
  interface: { name: 'Raccordement réseau', order: 3, color: '#057a85' },
  private:   { name: 'Accès privé', order: 3, color: '#097d86' },
  network:   { name: 'Connectivité', order: 3, color: '#087987' },
  database:  { name: 'Base de données', order: 5, color: '#4d58b6' },
  storage:   { name: 'Stockage', order: 5, color: '#5363ae' },
  cache:     { name: 'Cache', order: 5, color: '#6751a1' },
  config:    { name: 'Configuration', order: 6, color: '#886024', support: true },
  security:  { name: 'Protection', order: 6, color: '#995432', support: true },
  identity:  { name: 'Identité et secrets', order: 7, color: '#8b52bc', support: true },
  monitor:   { name: 'Supervision', order: 8, color: '#097968', support: true },
  ops:       { name: 'Exploitation', order: 8, color: '#47668a', support: true },
  unknown:   { name: 'Rôle à préciser', order: 4, color: '#50637e' },
};

const azureType = n => n.type.toLowerCase().replace(/^microsoft\./, '');
const typeRoles = [
  ['fabric', /^network\/virtualnetworks$/],
  ['subnet', /^network\/virtualnetworks\/subnets$/],
  ['interface', /^network\/networkinterfaces$/],
  ['private', /^network\/(privateendpoints|privatelinkservices)$/],
  ['public', /^network\/(publicipaddresses|publicipprefixes|dnszones)$/],
  ['ingress', /^(apimanagement\/service(\/.*)?|cdn\/profiles(\/.*)?|network\/(applicationgateways|loadbalancers|frontdoors|trafficmanagerprofiles|virtualnetworkgateways|bastionhosts|azurefirewalls))$/],
  ['security', /^network\/(networksecuritygroups|applicationsecuritygroups|.*firewallpolicies|firewallpolicies|ddosprotectionplans|networksecurityperimeters)$/],
  ['monitor', /^(network\/networkwatchers|insights\/.+|operationalinsights\/workspaces|dashboard\/grafana|monitor\/.+)$/],
  ['config', /^(containerregistry\/registries|appconfiguration\/configurationstores|compute\/sshpublickeys|network\/routetables)$/],
  ['host', /^(web\/serverfarms|web\/hostingenvironments|app\/managedenvironments|servicefabric\/clusters)$/],
  ['transport', /^(eventhub|eventgrid|servicebus|signalrservice|relay|devices|notificationhubs)\//],
  ['process', /^(synapse|databricks|datafactory|streamanalytics|kusto|datalakeanalytics|logic|hdinsight|purview)\//],
  ['runtime', /^(web\/(sites|staticsites)|app\/(containerapps|jobs)|containerservice\/managedclusters|redhatopenshift\/openshiftclusters|containerinstance\/containergroups|appplatform\/spring)(\/|$)/],
  ['storage', /^(storage\/|compute\/(disks|snapshots)$|netapp\/|datalakestore\/)/],
  ['database', /^(sql|sqlvirtualmachine|documentdb|dbforpostgresql|dbformysql|dbformariadb|dbforpostgresqlflexibleserver)\//],
  ['cache', /^cache\//],
  ['identity', /^(authorization|managedidentity|keyvault|azureactivedirectory|entra)\//],
  ['ai', /^(cognitiveservices|machinelearningservices|search|botservice)\//],
];
const byFamily = { network: 'network', compute: 'compute', identity: 'identity', ops: 'ops', ai: 'ai' };

export function roleOf(n, incident = []) {
  const t = azureType(n);
  const typed = typeRoles.find(([, pattern]) => pattern.test(t));
  if (typed) return typed[0];
  if (Object.hasOwn(byFamily, n.family)) return byFamily[n.family];
  if (n.icon !== '10001' && n.family === 'apps') return 'runtime';
  if (n.icon !== '10001' && n.family === 'data') return 'storage';
  // Use only the constrained role implied by a reference for an unfamiliar provider.
  if (incident.some(e => e.to === n.key && e.kind === 'monitor' && e.label === 'Destination de diagnostic')) return 'monitor';
  if (incident.some(e => e.to === n.key && e.kind === 'identity' && e.label === 'Identité managée')) return 'identity';
  return 'unknown';
}

export function relationshipTitle(e, source, target) {
  const a = azureType(source), b = azureType(target);
  const paths = e.evidence?.map(i => String(i.hint || i.path).toLowerCase()).join(' ') || '';
  if (e.kind === 'contain') return b.endsWith('/subnets') ? 'Sous-réseau du VNet' : 'Ressource enfant';
  if (e.kind === 'dns') return 'Cible DNS';
  if (e.kind === 'network' && b === 'network/virtualnetworks/subnets') {
    if (e.label === 'Règle de réseau virtuel') return 'Règle d’accès VNet';
    if (a.startsWith('web/sites')) return 'Intégration sortante';
    if (a.startsWith('containerservice/managedclusters')) {
      if (paths.includes('podsubnetid') && paths.includes('vnetsubnetid')) return 'Nœuds et pods';
      if (paths.includes('podsubnetid')) return 'Sous-réseau des pods';
      if (paths.includes('apiserveraccessprofile')) return 'API Kubernetes';
      if (paths.includes('vnetsubnetid')) return 'Sous-réseau des nœuds';
    }
    if (paths.includes('delegatedsubnet')) return 'Sous-réseau délégué';
    return 'Raccordement';
  }
  const names = {
    'Lien privé': 'Private Link', 'Interface réseau': 'Interface', 'Adresse IP publique': 'IP publique',
    'Groupe de sécurité': 'NSG', 'Destination de diagnostic': 'Diagnostics',
    'Identité managée': 'Identité', 'Coffre ou chiffrement': 'Clés et secrets',
    'Pool de serveurs': 'Pool cible', 'Plan d’hébergement': 'Hébergement',
    'Référence ARM': 'Référence ARM', 'Registre de conteneurs': 'Registre',
    'Rattachement au sous-réseau': 'Sous-réseau', 'Règle de réseau virtuel': 'Règle VNet',
    'Disque attaché': 'Disque', 'Peering VNet': 'Peering', 'Stratégie de pare-feu': 'Stratégie',
  };
  return Object.hasOwn(names, e.label) ? names[e.label] : e.label;
}

// A resource may refer to a subnet without being deployed in it. Only known
// placements are nested. A control plane, an ACL or a PaaS integration stays outside.
function placement(edge, a, b) {
  const s = azureType(a), t = azureType(b);
  if (edge.kind === 'contain') return { parent: a.key, child: b.key, reason: 'Hiérarchie ARM', priority: 3 };
  if (edge.kind === 'service' && (
      (/^web\/sites(\/slots)?$/.test(s) && t === 'web/serverfarms' && edge.label === 'Plan d’hébergement')
      || (/^app\/(containerapps|jobs)$/.test(s) && t === 'app/managedenvironments' && edge.label === 'Environnement'))) {
    return { parent: b.key, child: a.key, reason: 'Hébergement déclaré', priority: 2 };
  }
  if (edge.kind !== 'network' || t !== 'network/virtualnetworks/subnets' || edge.label !== 'Rattachement au sous-réseau') return null;
  const bound = /^network\/(privateendpoints|networkinterfaces|bastionhosts|applicationgateways|azurefirewalls|virtualnetworkgateways)$/.test(s)
    || s === 'containerinstance/containergroups'
    || (/^dbfor(postgresql|mysql)\/flexibleservers$/.test(s) && edge.evidence.some(v => /delegatedsubnet/i.test(v.hint || v.path)));
  return bound ? { parent: b.key, child: a.key, reason: 'Implantation dans le sous-réseau', priority: 1 } : null;
}

// A cycle, two network attachments or conflicting owners must remain inspectable edges.
function resolveParents(candidates) {
  const placed = new Map();
  for (const [child, proposals] of candidates) {
    const best = Math.max(...proposals.map(p => p.priority));
    const choices = proposals.filter(p => p.priority === best);
    if (new Set(choices.map(p => p.parent)).size === 1) placed.set(child, choices[0]);
  }
  for (const key of placed.keys()) {
    const path = new Set();
    let k = key;
    while (placed.has(k)) {
      if (path.has(k)) {
        const loop = [...path].slice([...path].indexOf(k));
        for (const member of loop) placed.delete(member);
        break;
      }
      if (path.size === 12) { placed.delete(k); break; }
      path.add(k);
      k = placed.get(k).parent;
    }
  }
  return placed;
}

export function analyze(nodes, links, filtered = false) {
  const index = new Map(nodes.map(n => [n.key, n]));
  const incident = new Map(nodes.map(n => [n.key, []]));
  const candidates = new Map(), titles = new Map();
  for (const e of links) {
    const a = index.get(e.from), b = index.get(e.to);
    if (!a || !b) continue;
    incident.get(a.key).push(e);
    incident.get(b.key).push(e);
    titles.set(e.key, relationshipTitle(e, a, b));
    const rule = placement(e, a, b);
    if (!rule) continue;
    const original = index.get(rule.child).architecture;
    // A filter can hide competing parents. It must never turn an ambiguous
    // attachment into an authoritative location in the remaining subnet.
    if (filtered && original && original.container !== rule.parent) continue;
    if (!candidates.has(rule.child)) candidates.set(rule.child, []);
    candidates.get(rule.child).push({ ...rule, edge: e });
  }
  const parent = resolveParents(candidates);
  const children = new Map(nodes.map(n => [n.key, []]));
  const inside = new Set();
  for (const item of parent.values()) {
    children.get(item.parent).push(index.get(item.child));
    inside.add(item.edge.key);
  }
  const role = new Map(nodes.map(n => [n.key, filtered && Object.hasOwn(roles, n.architecture?.role)
    ? n.architecture.role : roleOf(n, incident.get(n.key))]));
  const roots = nodes.filter(n => !parent.has(n.key));
  const rootOf = new Map();
  const visit = (n, root) => {
    rootOf.set(n.key, root);
    for (const child of children.get(n.key)) visit(child, root);
  };
  for (const n of roots) visit(n, n.key);
  const components = [], component = new Map();
  for (const n of nodes) {
    if (component.has(n.key)) continue;
    const part = [n.key];
    component.set(n.key, part);
    for (let i = 0; i < part.length; i++) {
      const k = part[i];
      for (const e of incident.get(k)) {
        const other = e.from === k ? e.to : e.from;
        if (component.has(other)) continue;
        component.set(other, part); part.push(other);
      }
    }
    components.push(part);
  }
  return { index, incident, titles, parent, children, inside, roots, rootOf, role, component, components };
}

export function architectureView(view, compact = true) {
  const nodes = view.nodes || view.groups.flatMap(b => b.nodes);
  const original = analyze(nodes, view.edges, true);
  const sets = new Map(), clusters = new Map();
  if (compact) for (const n of nodes) {
    // Only combine equivalent leaves of the same type and group. Two machines
    // using different interfaces or a different identity do not have this signature.
    if (n.embedded || n.managedGroup || n.relatedGroups?.length || original.children.get(n.key).length
      || (n.family === 'network' && original.role.get(n.key) !== 'monitor')) continue;
    const links = original.incident.get(n.key).map(e => JSON.stringify([
      e.from === n.key ? 'from' : 'to', e.from === n.key ? e.to : e.from, e.kind, e.label, original.titles.get(e.key),
    ])).sort();
    const k = JSON.stringify([n.group, n.type.toLowerCase(), n.service, n.architecture?.container, links]);
    if (!sets.has(k)) sets.set(k, []);
    sets.get(k).push(n);
  }
  const folded = new Map();
  for (const members of sets.values()) {
    if (members.length < 3) continue;
    const first = members[0], key = 'c' + (clusters.size + 1);
    const locations = new Set(members.map(n => n.location));
    clusters.set(key, { key, members, name:first.service, type:first.type, icon:first.icon, group:first.group,
      family:first.family, architecture:first.architecture, service:members.length + ' instances', location:'',
      summary:locations.size + (locations.size > 1 ? ' régions' : ' région'), info:{} });
    for (const n of members) folded.set(n.key, key);
  }
  const shown = [...nodes.filter(n => !folded.has(n.key)), ...clusters.values()];
  const combined = new Map(), all = [], byRelation = new Map();
  for (const e of view.edges) {
    if (!folded.has(e.from) && !folded.has(e.to)) { all.push(e); continue; }
    const from = folded.get(e.from) || e.from, to = folded.get(e.to) || e.to;
    const bucket = JSON.stringify([from, to, e.kind, e.label, original.titles.get(e.key)]);
    if (!byRelation.has(bucket)) {
      const entry = { ...e, key:'a' + (combined.size + 1), from, to, items:[] };
      byRelation.set(bucket, entry);
      all.push(entry);
      combined.set(entry.key, entry);
    }
    byRelation.get(bucket).items.push(e);
  }
  const semantic = folded.size ? analyze(shown, all, true) : original;
  const edges = all.filter(e => !semantic.inside.has(e.key));
  return { ...view, nodes: shown, edges, all, mode: 'architecture', semantic,
    clusters: clusters.size ? clusters : null, combined, folded };
}

// Separate the normalized Azure facts from their architectural interpretation.
// This representation is serializable and makes the same decisions available to other tools.
export function describeModel(model) {
  const graph = analyze(model.nodes, model.links);
  const nodes = model.nodes.map(n => {
    const role = graph.role.get(n.key), parent = graph.parent.get(n.key);
    return { ...n, architecture: {
      role, label: roles[role].name,
      ...(parent ? { container: parent.parent, reason: parent.reason, evidence: parent.edge.key } : {}),
    } };
  });
  const links = model.links.map(e => ({ ...e, architecture: {
    title: graph.titles.get(e.key),
    representation: graph.inside.has(e.key) ? 'containment' : 'connector',
    source: e.kind === 'dns' ? 'dns-match' : e.kind === 'contain' ? 'hierarchy' : 'arm-reference',
  } }));
  return { ...model, nodes, links };
}

// A shortest chain of documented associations, traversed in either direction.
// Keep each original edge and its direction to avoid synthesizing a network flow.
export function associations(graph, start, end, options = {}) {
  if (start === end || !graph.index.has(start) || !graph.index.has(end)) return null;
  const queue = [start], previous = new Map([[start,null]]);
  for (let i=0; i<queue.length; i++) {
    const key = queue[i];
    for (const e of graph.incident.get(key)) {
      if (!options.dns && e.kind === 'dns') continue;
      if (!options.support && (e.kind === 'identity' || e.kind === 'monitor')) continue;
      const next = e.from === key ? e.to : e.from;
      if (previous.has(next)) continue;
      previous.set(next,{ key, e });
      if (next === end) {
        let cur = next;
        const keys = [cur], edges = [];
        while (cur !== start) {
          const step = previous.get(cur);
          edges.push(step.e); keys.push(step.key);
          cur = step.key;
        }
        return { keys:keys.reverse(), edges:edges.reverse() };
      }
      queue.push(next);
    }
  }
  return null;
}
