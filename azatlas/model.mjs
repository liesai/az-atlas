import { describeModel } from './semantics.mjs';
import { classifyType } from './catalog.mjs';

const clean = v => typeof v === 'string' ? v.trim() : '';
const norm = v => clean(v).replace(/\/+$/, '').toLowerCase();
const list = v => Array.isArray(v) ? v : [];
const object = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
const byId = (a, b) => norm(a.id).localeCompare(norm(b.id), 'en');
const SUBNET = 'microsoft.network/virtualnetworks/subnets';
const VNET = 'microsoft.network/virtualnetworks';
const armPattern = /^\/subscriptions\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/(?:resourcegroups\/[^/?#\x00-\x1f]+(?:\/providers\/[^/?#\x00-\x1f]+(?:\/[^/?#\x00-\x1f]+\/[^/?#\x00-\x1f]+)+)?|providers\/[^/?#\x00-\x1f]+(?:\/[^/?#\x00-\x1f]+\/[^/?#\x00-\x1f]+)+)\/?$/i;

function arm(value) {
  if (typeof value !== 'string' || value.length > 4096 || !armPattern.test(value)) return '';
  return value.replace(/\/+$/, '');
}

function parentId(value) {
  // Remove the type/name pair, then provider/namespace for an extension resource.
  const parts = value.split('/');
  parts.splice(-2);
  if (norm(parts.at(-2)) === 'providers') parts.splice(-2);
  return parts.length > 5 ? parts.join('/') : '';
}

function groupId(id) {
  const parts = id.split('/');
  return norm(parts[3]) === 'resourcegroups' ? parts.slice(0, 5).join('/') : '';
}

// Properties can contain credentials, deployment templates, environment variables, etc.
// Retain a small set of typed architecture attributes, never a copy of properties.
function attributes(r) {
  const p = object(r.properties), info = {};
  function add(key, v) {
    const s = typeof v === 'number' ? String(v) : clean(v);
    if (s && s.length <= 130 && !/[\x00-\x1f<>?#=;&]|:\/\//.test(s)) info[key] = s;
  }
  function addresses(key, values) {
    const items = [...new Set(values.filter(v => typeof v === 'string' && /^[0-9a-f:.]+(?:\/\d{1,3})?$/i.test(v)))];
    if (items.length) info[key] = items.join(', ');
  }
  add('SKU', r.sku?.name);
  add('Niveau', r.sku?.tier);
  add('Variante', r.kind);
  add('État', p.clusterStatus || p.status || p.state || p.provisioningState);
  add('Accès réseau public', p.publicNetworkAccess);
  add('Identité', r.identity?.type);
  add('TLS minimal', p.minimumTlsVersion || p.minimalTlsVersion);
  add('Version du serveur', p.serverVersion);
  add('Version Kubernetes', p.currentKubernetesVersion || p.kubernetesVersion);
  add('Taille de VM', p.hardwareProfile?.vmSize);
  add('Système', p.storageProfile?.osDisk?.osType);
  add('Capacité (Gio)', p.diskSizeGB);
  add('Zones', list(r.zones).join(', '));
  addresses('Espace d’adressage', list(p.addressSpace?.addressPrefixes));
  addresses('Préfixe', [p.addressPrefix, ...list(p.addressPrefixes)]);
  const network = object(p.networkProfile);
  addresses('Plages des pods', [network.podCidr, ...list(network.podCidrs)]);
  addresses('Plages des services', [network.serviceCidr, ...list(network.serviceCidrs)]);
  addresses('DNS du cluster', [network.dnsServiceIP]);
  add('Plugin réseau', network.networkPlugin);
  add('Mode réseau', network.networkPluginMode);
  add('Politique réseau', network.networkPolicy);
  add('Sortie réseau', network.outboundType);
  add('Délégations', list(p.delegations).map(d => clean(d?.properties?.serviceName)).filter(Boolean).join(', '));
  add('Points de terminaison de service', list(p.serviceEndpoints).map(d => clean(d?.service)).filter(Boolean).join(', '));
  add('Filtrage par défaut', p.networkAcls?.defaultAction || p.networkRuleSet?.defaultAction);
  add('Type de passerelle', p.gatewayType);
  add('Type de VPN', p.vpnType);
  if (Array.isArray(p.frontendPorts)) add('Ports frontaux', [...new Set(p.frontendPorts.map(c => c?.properties?.port).filter(Number.isInteger))].join(', '));
  add('Cibles Private Link', [...list(p.privateLinkServiceConnections), ...list(p.manualPrivateLinkServiceConnections)]
    .flatMap(c => list(c?.properties?.groupIds)).map(clean).filter(Boolean).join(', '));
  addresses('IP publique', [p.ipAddress]);
  addresses('IP privée', list(p.ipConfigurations).map(x => x?.properties?.privateIPAddress));
  if (list(p.agentPoolProfiles).length) {
    add('Pools de nœuds', p.agentPoolProfiles.length);
    const counts = p.agentPoolProfiles.map(pool => pool?.count);
    if (counts.every(Number.isInteger)) add('Nœuds déclarés', counts.reduce((a, b) => a + b, 0));
  }
  if (typeof p.enableRbac === 'boolean') add('RBAC', p.enableRbac ? 'Activé' : 'Désactivé');
  if (typeof p.apiServerAccessProfile?.enablePrivateCluster === 'boolean') add('Cluster privé', p.apiServerAccessProfile.enablePrivateCluster ? 'Oui' : 'Non');
  if (Array.isArray(p.securityRules)) add('Règles personnalisées', p.securityRules.length);
  if (Array.isArray(p.routes)) add('Routes', p.routes.length);
  return info;
}

const ignoreField = /^(tags|parameters|outputs|template|templateLink|userData|customData|script|commandToExecute|command|args|env|environmentVariables|value|keys|secrets|password|adminPassword|credentials|protectedSettings|settings|appSettings|connectionStrings?|description|metadata|annotations|policies|definition|accessPolicies|principalId|tenantId|clientId|authentication|tokens?|certificates|keyData|ssh|osProfile|publicKeys)$/i;
function references(row, visit) {
  function walk(value, path, depth) {
    if (depth > 30 || value == null) return;
    if (typeof value === 'string') {
      const id = arm(value);
      if (id) visit(id, path);
      return;
    }
    if (Array.isArray(value)) {
      for (const entry of value) walk(entry, path + '[]', depth + 1);
    } else if (typeof value === 'object') {
      for (const [key, entry] of Object.entries(value)) {
        if (ignoreField.test(key)) continue;
        // VNet subnet properties are visited on the subnet itself, not its parent.
        if (depth === 0 && norm(row.type) === VNET && norm(key) === 'subnets') continue;
        // Map keys can be aliases or resource IDs. Never expose arbitrary map keys in paths.
        if (arm(key)) {
          visit(key, path + '[]');
          continue;
        }
        walk(entry, path + (/^[A-Za-z][A-Za-z0-9_]{0,64}$/.test(key) ? '.' + key : '[]'), depth + 1);
      }
    }
  }
  walk(row.properties, 'properties', 0);
  walk(row.managedBy, 'managedBy', 0);
  for (const key of Object.keys(object(row.identity?.userAssignedIdentities))) {
    if (arm(key)) visit(key, 'identity.userAssignedIdentities[]');
  }
  for (const settings of list(row.diagnostics)) {
    for (const key of ['workspaceId', 'storageAccountId', 'eventHubAuthorizationRuleId', 'marketplacePartnerId']) {
      walk(settings?.[key], 'diagnosticSettings[].' + key, 0);
    }
  }
}

function describe(source, target, path) {
  const s = norm(source.type), t = norm(target?.type);
  const p = path.toLowerCase();
  // Direction is the documented association, never an assertion of packet flow.
  if (p.startsWith('diagnosticsettings')) return ['monitor', 'Destination de diagnostic'];
  if (/privatelinkserviceid|privateendpointconnections.*privateendpoint\.id/.test(p)) {
    return ['network', 'Lien privé', p.includes('privateendpointconnections')];
  }
  if (/remot[e]virtualnetwork|virtualnetworkpeerings.*remote/.test(p)) return ['network', 'Peering VNet'];
  if (/privatednszone|privatednsrecord/.test(p)) return ['network', 'Zone DNS privée'];
  if (/virtualnetworkrules|networkacls.*virtualnetwork/.test(p)) return ['network', 'Règle de réseau virtuel'];
  if (p.includes('networksecuritygroup')) return ['network', 'Groupe de sécurité'];
  if (p.includes('routetable')) return ['network', 'Table de routage'];
  if (p.includes('natgateway')) return ['network', 'Passerelle NAT'];
  if (t === SUBNET || p.includes('subnet')) {
    if (/networksecuritygroups$|routetables$|natgateways$/.test(s)) {
      return ['network', s.endsWith('networksecuritygroups') ? 'Groupe de sécurité' : (s.endsWith('routetables') ? 'Table de routage' : 'Passerelle NAT'), true];
    }
    return ['network', 'Rattachement au sous-réseau'];
  }
  if (s === SUBNET && /ipconfigurations|privateendpoints|resourceNavigationLinks|serviceAssociationLinks/i.test(p)) {
    return ['network', 'Rattachement au sous-réseau', true];
  }
  if (p.includes('publicipaddress')) return ['network', 'Adresse IP publique'];
  if (p.includes('privateendpoint.id') && s.endsWith('/networkinterfaces')) return ['network', 'Interface réseau', true];
  if (p.includes('networkinterfaces') && s.endsWith('/networksecuritygroups')) return ['network', 'Groupe de sécurité', true];
  if (p.includes('networkinterfaces')) return ['network', 'Interface réseau'];
  if (p.includes('virtualmachine.id') && s.endsWith('/networkinterfaces')) return ['network', 'Interface réseau', true];
  if (p.includes('ipconfiguration') && s.endsWith('/publicipaddresses')) return ['network', 'Adresse IP publique', true];
  if (p.includes('backendaddresspool') || p.includes('backendipconfiguration')) return ['network', 'Pool de serveurs', s.endsWith('/loadbalancers')];
  if (p.includes('virtualnetwork') || t === VNET) return ['network', 'Réseau virtuel'];
  if ((p === 'properties.source' || p.includes('targetresourceid')) && s.startsWith('microsoft.eventgrid/')) {
    return ['service', 'Source d’événements', true];
  }
  if (p.includes('destination') && s.includes('eventgrid')) return ['service', 'Destination d’événements'];
  if (p.includes('eventhub') && t.includes('eventhub')) return ['service', 'Event Hubs'];
  if (p.includes('servicebus') && t.includes('servicebus')) return ['service', 'Service Bus'];
  if (p.includes('appconfiguration')) return ['service', 'Configuration applicative'];
  if (p.includes('origingroup')) return ['service', 'Groupe d’origines'];
  if (p.includes('backendpool')) return ['network', 'Pool de serveurs'];
  if (/workspace(resource)?id|loganalytics|applicationinsights|actiongroup|scopes\[\]/.test(p) && (target?.family === 'ops' || source.family === 'ops' || p.includes('loganalytics'))) {
    return ['monitor', p.includes('applicationinsights') ? 'Télémétrie' : p.includes('scopes') ? 'Surveillance' : 'Supervision'];
  }
  if (/userassignedidentit|identityprofile|identity\.resourceid|identityid|keyvaultreferenceidentity/.test(p) || t.endsWith('/userassignedidentities')) return ['identity', 'Identité managée'];
  if (/keyvault|sourcevault|vaultid|diskencryptionset/.test(p) || t.startsWith('microsoft.keyvault/')) return ['identity', 'Coffre ou chiffrement'];
  if (/osdisk|datadisks/.test(p) || (p === 'managedby' && s.endsWith('/disks'))) return ['service', 'Disque attaché', p === 'managedby'];
  if (p.includes('serverfarmid')) return ['service', 'Plan d’hébergement'];
  if (p.includes('managedenvironmentid') || p.includes('environmentid')) return ['service', 'Environnement'];
  if (p.includes('storageaccount')) return ['service', 'Stockage'];
  if (p.includes('userownedstorage') && t.endsWith('/storageaccounts')) return ['service', 'Stockage'];
  if (p.includes('containerregistry') || p.includes('registries')) return ['service', 'Registre de conteneurs'];
  if (p === 'managedby') return ['service', 'Gestionnaire'];
  if (p.includes('elasticpoolid')) return ['service', 'Pool élastique'];
  if (p.includes('firewallpolicy')) return ['network', 'Stratégie de pare-feu'];
  if (source.family === 'network' && target?.family === 'network') return ['network', 'Référence réseau'];
  return ['service', 'Référence ARM'];
}

export function makeModel(input) {
  const { subscription, resources, groups, coverage } = input;
  const model = {
    format: 'az-atlas/1', created: new Date().toISOString(), subscription: { ...subscription },
    coverage: { ...coverage }, groups: [], nodes: [], links: [], unresolved: [],
  };
  const groupMap = new Map(), sources = new Map(), index = new Map(), rgById = new Map();
  const prefix = '/subscriptions/' + subscription.id + '/resourceGroups/';
  function group(name, id, location, implicit) {
    const k = norm(name);
    if (groupMap.has(k)) return groupMap.get(k);
    const result = { key: 'g' + (groupMap.size + 1), name: name || 'Hors groupe de ressources', id, location: clean(location), implicit };
    model.groups.push(result);
    if (id) rgById.set(norm(id), result);
    groupMap.set(k, result);
    return result;
  }
  for (const g of [...groups].sort(byId)) group(g.name, g.id || prefix + g.name, g.location, false);
  const rows = [...resources].sort(byId);
  for (const row of rows) {
    if (!arm(row.id) || !norm(row.id).startsWith('/subscriptions/' + norm(subscription.id) + '/')) throw new Error('Identifiant de ressource incorrect ou hors périmètre.');
    if (sources.has(norm(row.id))) throw new Error('Ressource en double.');
    sources.set(norm(row.id), row);
  }
  const inline = new Set();
  for (const row of rows) {
    if (norm(row.type) !== VNET) continue;
    for (const subnet of list(row.properties?.subnets)) {
      const id = arm(subnet?.id) || (clean(subnet?.name) ? row.id + '/subnets/' + subnet.name : '');
      if (!arm(id) || norm(parentId(id)) !== norm(row.id)) continue;
      const k = norm(id);
      if (sources.has(k)) {
        const original = sources.get(k);
        sources.set(k, { ...original, properties: { ...subnet.properties, ...original.properties } });
      } else {
        sources.set(k, { id, name: subnet.name || id.split('/').at(-1), resourceGroup: row.resourceGroup,
          type: SUBNET, location: row.location, properties: subnet.properties });
        inline.add(k);
      }
    }
  }
  for (const row of [...sources.values()].sort(byId)) {
    const id = row.id.replace(/\/+$/, ''), gid = groupId(id);
    const g = group(clean(row.resourceGroup) || gid.split('/')[4] || '', gid, '', true);
    const node = {
      key: 'r' + (model.nodes.length + 1), group: g.key, id, name: clean(row.name) || id.split('/').at(-1),
      type: clean(row.type) || 'Autre', ...classifyType(clean(row.type) || 'Autre', clean(row.kind)),
      location: clean(row.location), embedded: inline.has(norm(id)), info: attributes(row),
    };
    model.nodes.push(node);
    index.set(norm(id), node);
  }
  const relationMap = new Map(), unresolved = new Map();
  function link(source, target, kind, label, path, reverse = false, via = '') {
    const [from, to] = reverse ? [target.key, source.key] : [source.key, target.key];
    if (from === to) return;
    const k = [from, to, kind, label].join('|');
    let relation = relationMap.get(k);
    if (!relation) {
      relation = { key: 'e' + (relationMap.size + 1), from, to, kind, label, evidence: [] };
      model.links.push(relation);
      relationMap.set(k, relation);
    }
    const item = { node: source.key, path, ...(via ? { via } : {}) };
    if (!relation.evidence.some(e => e.node === item.node && e.path === path && e.via === item.via)) relation.evidence.push(item);
  }
  function absent(node, id, path) {
    const key = node.key + '|' + norm(id);
    if (!unresolved.has(key)) {
      const reason = norm(id.split('/')[2]) !== norm(subscription.id) ? 'Autre abonnement'
        : !groupId(id) ? 'Portée abonnement' : coverage.scoped && !rgById.has(norm(groupId(id))) ? 'Hors sélection' : 'Cible non inventoriée';
      const entry = { from: node.key, id, reason, evidence: [] };
      unresolved.set(key, entry);
      model.unresolved.push(entry);
    }
    const entry = unresolved.get(key);
    if (!entry.evidence.includes(path)) entry.evidence.push(path);
  }
  for (const [id, node] of index) {
    const row = sources.get(id), parent = parentId(node.id);
    if (parent && index.has(norm(parent))) {
      if (node.embedded) link(index.get(norm(parent)), node, 'contain', 'Contient', 'properties.subnets[]');
      else link(node, index.get(norm(parent)), 'contain', 'Contient', 'id (hiérarchie ARM)', true);
    } else if (parent) {
      absent(node, parent, 'id (parent ARM)');
    }
    references(row, (value, path) => {
      const key = norm(value);
      if (key === id || key === norm(parent)) return;
      if (rgById.has(key)) {
        const groupKey = rgById.get(key).key;
        if (/\.(managedResourceGroupId|nodeResourceGroupId)$/i.test(path)) node.managedGroup = groupKey;
        else if (groupKey !== node.group) {
          node.relatedGroups ??= [];
          if (!node.relatedGroups.includes(groupKey)) node.relatedGroups.push(groupKey);
        }
        return;
      }
      let target = index.get(key);
      if (target && norm(parentId(target.id)) === id) return;
      // Some ARM references address an embedded NIC ipConfiguration or LB pool.
      // Only resolve known subcomponents, never guess from similar names.
      if (!target && /\/(ipconfigurations|backendaddresspools|frontendipconfigurations|inboundnatrules|authorizationrules|gatewayipconfigurations|loadbalancingrules|networksecurityrules|virtualnetworkpeerings|privatelinkresources|privateendpointconnections|serviceassociationlinks|resourcenavigationlinks)\/[^/]+$/i.test(value)) {
        target = index.get(norm(parentId(value)));
      }
      if (!target) {
        if (!key.startsWith(id + '/')) absent(node, value, path);
        return;
      }
      if (target.key === node.key) return;
      const [kind, label, reverse] = describe(node, target, path);
      const via = norm(target.id) === key ? '' : value.slice(target.id.length + 1);
      link(node, target, kind, label, path, reverse, via);
    });
    const nodeGroup = groupMap.get(norm(row.properties?.nodeResourceGroup));
    if (nodeGroup && row.properties?.nodeResourceGroup) node.managedGroup = nodeGroup.key;
  }
  correlateHosts(index, sources, link);
  return describeModel(model);
}

// Deterministic aliases within this snapshot. Types, counts, regions and topology remain visible.
export function anonymize(model) {
  const result = structuredClone(model);
  result.anonymized = true;
  result.subscription = { name: 'Abonnement masqué' };
  result.groups.forEach((g, i) => { g.name = 'groupe-' + String(i + 1).padStart(2, '0'); delete g.id; });
  const seen = new Map();
  for (const n of result.nodes) {
    const i = 1 + (seen.get(n.family) || 0);
    seen.set(n.family, i);
    n.name = n.family + '-' + String(i).padStart(3, '0');
    delete n.id;
    n.info = {};
  }
  for (const link of result.links) {
    // Keep only fixed semantic tags. A masked export must place the same components.
    link.evidence = link.evidence.map(e => {
      const keys = ['podsubnetid','vnetsubnetid','apiserveraccessprofile','delegatedsubnet'];
      const hint = keys.find(name => String(e.path).toLowerCase().includes(name) || e.hint === name);
      return { node:e.node, path:link.kind === 'contain' ? 'Hiérarchie' : 'Référence masquée', ...(hint ? {hint} : {}) };
    });
  }
  for (const missing of result.unresolved) {
    delete missing.id;
    missing.evidence = ['Référence masquée'];
  }
  return result;
}

// Exact DNS correspondences are kept separate from ARM references. Never look up
// a domain on the network, infer domains from resource names or store URL values.
function correlateHosts(index, sources, link) {
  function host(text) {
    let name = clean(text).toLowerCase();
    if (!name || /[\s?#@\\*]/.test(name)) return '';
    try {
      if (/^https?:\/\//.test(name)) name = new URL(name).hostname;
    } catch { return ''; }
    name = name.replace(/\.$/, '');
    return name.length <= 253 && !/^[0-9.]+$/.test(name) && name.includes('.') &&
      name.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) ? name : '';
  }
  const hosts = new Map();
  for (const [key,n] of index) {
    const p = object(sources.get(key).properties);
    const bind = (value, path) => {
      const fqdn = host(value);
      if (!fqdn) return;
      if (!hosts.has(fqdn)) hosts.set(fqdn, { n, path: 'properties.' + path });
      else if (hosts.get(fqdn)?.n.key !== n.key) hosts.set(fqdn, null);
    };
    for (const prop of ['defaultHostName', 'fullyQualifiedDomainName', 'documentEndpoint', 'vaultUri', 'loginServer',
      'primaryWebEndpoint', 'gatewayUrl', 'serviceBusEndpoint', 'fqdn']) bind(p[prop], prop);
    for (const name of list(p.hostNames)) bind(name, 'hostNames[]');
    for (const [prop,value] of Object.entries(object(p.primaryEndpoints))) {
      if (/^(blob|file|queue|table|web|dfs)$/i.test(prop)) bind(value, 'primaryEndpoints.' + prop);
    }
    bind(p.configuration?.ingress?.fqdn, 'configuration.ingress.fqdn');
    bind(p.dnsSettings?.fqdn, 'dnsSettings.fqdn');
  }
  for (const [key,n] of index) {
    const p = object(sources.get(key).properties);
    function match(value, path) {
      const entry = hosts.get(host(value));
      if (!entry || entry.n.key === n.key) return;
      link(n, entry.n, 'dns', 'Correspondance DNS exacte', 'properties.' + path);
      link(entry.n, n, 'dns', 'Correspondance DNS exacte', entry.path, true);
    }
    switch (norm(n.type)) {
      case 'microsoft.network/applicationgateways':
        for (const pool of list(p.backendAddressPools)) {
          for (const item of list(pool?.properties?.backendAddresses)) match(item?.fqdn, 'backendAddressPools[].properties.backendAddresses[].fqdn');
        }
        break;
      case 'microsoft.network/frontdoors':
        for (const pool of list(p.backendPools)) {
          for (const item of list(pool?.properties?.backends)) match(item?.address, 'backendPools[].properties.backends[].address');
        }
        break;
      case 'microsoft.cdn/profiles/origingroups/origins':
      case 'microsoft.cdn/profiles/endpoints/origins':
        match(p.hostName, 'hostName');
        break;
      case 'microsoft.apimanagement/service/backends':
        match(p.url, 'url');
        break;
      case 'microsoft.apimanagement/service/apis':
        match(p.serviceUrl, 'serviceUrl');
        break;
      case 'microsoft.app/containerapps':
      case 'microsoft.app/jobs':
        for (const reg of list(p.configuration?.registries)) match(reg?.server, 'configuration.registries[].server');
        break;
    }
  }
}
