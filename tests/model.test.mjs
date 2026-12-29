import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, anonymize } from '../azatlas/model.mjs';
import { demo } from '../examples/demo.mjs';

function fixture() {
  const input = demo();
  const group = input.groups[0];
  input.resources = [];
  function add(type, name, properties = {}, extra = {}) {
    const id = group.id + '/providers/Microsoft.' + type + '/' + name;
    input.resources.push({ id, location: group.location, name, type: 'Microsoft.' + type, properties, ...extra });
    return id;
  }
  return { input, add };
}

test('Démo, hiérarchies, dépendances multigroupes et identités', () => {
  const m = makeModel(demo());
  assert.equal(m.nodes.length, 16);
  assert.equal(m.nodes.filter(n => n.embedded).length, 3);
  assert.equal(m.links.length,19);
  assert.equal(m.unresolved.length,0);
  assert.equal(m.links.filter(e => e.kind === 'contain').length, 4);
  assert.equal(m.links.filter(e => e.kind === 'identity').length, 2);
  assert.equal(m.links.filter(e => e.kind === 'monitor').length, 4);
  assert.equal(m.links.filter(e => e.label === 'Lien privé').length, 1);
  const app = m.nodes.find(n => n.name === 'traitement');
  assert.equal(app.service, 'Function App');
  const child = m.nodes.find(n => n.name === 'commandes'), sql = m.nodes.find(n => n.name === 'sql-commerce');
  const link = m.links.find(e => e.to === child.key);
  assert.equal(link.from, sql.key);
  assert.equal(link.evidence[0].node, child.key);
  assert.ok(m.links.every(e => e.from !== e.to && e.evidence.length));
});

test('Une référence ARM ne se déduit jamais du nom, de la région ni de données sensibles', () => {
  const { input, add } = fixture();
  const secret = 'no-print-me-9';
  const target = add('Storage/storageAccounts','meme-nom');
  add('Web/sites', 'meme-nom', {
    configuration: {password:secret}, settings: { key: target }, description: target,
    connectionString: secret, administratorLogin: secret, template: {value:target}, osProfile: {customData:secret},
    appSettings: {a:target}, dns: 'https://example.invalid/' + secret, references: [target+'?sig='+secret],
  }, { tags:{ password:secret, related:target } });
  const m = makeModel(input);
  assert.equal(m.links.length,0);
  assert.equal(m.unresolved.length,0);
  assert.ok(!JSON.stringify(m).includes(secret));
  assert.equal(m.groups.length,4);
});

test('VM, disque, interface et IP, normalisation insensible à la casse et dédoublonnage des liens inverses', () => {
  const { input, add } = fixture();
  const nic = add('Network/networkInterfaces', 'nic');
  const disk = add('Compute/disks', 'disk');
  const vm = add('Compute/virtualMachines', 'vm', {
    networkProfile:{networkInterfaces:[{id:nic.toUpperCase() + '/'}]},
    storageProfile:{osDisk:{managedDisk:{id:disk}}}, hardwareProfile:{vmSize:'Standard_B2s'},
  });
  const ip = add('Network/publicIPAddresses', 'ip', {ipConfiguration:{id:nic + '/ipConfigurations/default'}});
  input.resources[0].properties = {virtualMachine:{id:vm},ipConfigurations:[{properties:{publicIPAddress:{id:ip},privateIPAddress:'10.0.1.7'}}]};
  input.resources[1].managedBy = vm;
  const m = makeModel(input);
  assert.equal(m.links.length,3);
  assert.ok(m.links.every(e => e.evidence.length === 2));
  assert.equal(m.unresolved.length,0);
  assert.equal(m.nodes.find(n => n.id === nic).info['IP privée'], '10.0.1.7');
  assert.equal(m.nodes.find(n => n.id === vm).info['Taille de VM'], 'Standard_B2s');
  assert.ok(m.links.find(e => e.evidence.some(v => v.via === 'ipConfigurations/default')));
});

test('Sous-réseau ARM déjà visible et propriétés imbriquées, sans faux lien au VNet', () => {
  const {input,add} = fixture();
  const nsg = add('Network/networkSecurityGroups','nsg');
  const vnet = add('Network/virtualNetworks','vnet');
  const subnet = vnet + '/subnets/sub-a';
  input.resources[0].properties.subnets = [{id:subnet}];
  input.resources[1].properties.subnets = [{id:subnet, name:'sub-a', properties:{networkSecurityGroup:{id:nsg},addressPrefixes:['10.0.0.0/24']}}];
  input.resources.push({id:subnet.toUpperCase(),name:'sub-a',type:'microsoft.network/virtualnetworks/subnets',properties:{}});
  const m = makeModel(input);
  assert.equal(m.nodes.length,3);
  assert.ok(!m.nodes.some(n => n.embedded));
  assert.equal(m.links.length,2);
  const sub = m.nodes.find(n => n.name === 'sub-a');
  assert.equal(sub.info['Préfixe'],'10.0.0.0/24');
  const rule = m.links.find(e => e.kind === 'network');
  assert.equal(rule.from,sub.key);
  assert.equal(rule.evidence.length,2);
});

test('Références externes conservées à part, groupes implicites et ressources inconnues', () => {
  const {input,add} = fixture();
  const other = '/subscriptions/11111111-1111-1111-1111-111111111111/resourceGroups/other/providers/Microsoft.KeyVault/vaults/ext';
  add('Example/widgets','widget',{ keyVaultId:other, other:other.toUpperCase(),
    maintenanceConfigurationId:'/subscriptions/'+input.subscription.id+'/providers/Microsoft.Maintenance/maintenanceConfigurations/Default'});
  input.groups.length = 0;
  const m = makeModel(input);
  assert.equal(m.groups[0].implicit,true);
  assert.equal(m.nodes[0].service,'widgets');
  assert.equal(m.unresolved.length,2);
  assert.equal(m.unresolved[0].reason,'Autre abonnement');
  assert.equal(m.unresolved[0].evidence.length,2);
  assert.equal(m.unresolved[1].reason,'Portée abonnement');
  assert.equal(m.links.length,0);
});

test('Masquage local sans modifier la capture source', () => {
  const raw = demo();
  const model = makeModel(raw);
  const safe = anonymize(model), serialized = JSON.stringify(safe);
  for (const forbidden of [raw.subscription.name,raw.subscription.id,raw.groups[2].name,'api-commandes','10.14.','workspaceId','/subscriptions/']) {
    assert.equal(serialized.includes(forbidden),false,forbidden);
  }
  assert.equal(model.subscription.name,raw.subscription.name);
  assert.equal(safe.links.length,model.links.length);
  assert.equal(safe.nodes.length,model.nodes.length);
  assert.ok(safe.nodes.every(n => !n.id && Object.keys(n.info).length === 0));
});
