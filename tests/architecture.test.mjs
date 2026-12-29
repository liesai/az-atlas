import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from '../examples/fixture.mjs';
import { demo } from '../examples/demo.mjs';
import { web, learning, events } from '../examples/scenarios.mjs';
import { makeModel, anonymize } from '../azatlas/model.mjs';
import { makeView } from '../azatlas/layout.mjs';
import { analyze, architectureView, describeModel, associations } from '../azatlas/semantics.mjs';
import { architectureDiagram } from '../azatlas/scenes.mjs';
import { produce, examplesPage } from '../azatlas/report.mjs';

const build = sample => makeModel(sample());
const lookup = (m,name) => m.nodes.find(n => n.name === name);
const byKey = (m,key) => m.nodes.find(n => n.key === key);
const parent = (m,name) => byKey(m,lookup(m,name).architecture.container)?.name;
const viewOf = (m, compact = true) => architectureView(makeView(m), compact);

test('Le comparateur est autonome et réservé aux données de démonstration', async () => {
  const m = build(web), page = await examplesPage({web:m, ia:build(learning)});
  const result = JSON.parse(page.match(/id="atlas-data">([\s\S]*?)<\/script>/)[1]);
  assert.deepEqual(Object.keys(result.gallery),['web','ia']);
  assert.ok(Object.values(result.gallery).every(s=>s.nodes.every(n=>result.icons[n.icon])));
  assert.match(page,/connect-src 'none'/);
  delete m.coverage.demo;
  await assert.rejects(examplesPage({ autre:m }),/fictifs/);
});

test('Chaînes entre ressources, sens des références, options et ensembles disjoints', () => {
  const model = build(web), graph = viewOf(model).semantic;
  const a = lookup(model,'adresse-frontale').key, b = lookup(model,'site-public').key;
  const ordinary = associations(graph,a,b);
  assert.ok(ordinary.edges.every(e=>!['dns','monitor','identity'].includes(e.kind)));
  assert.equal(ordinary.edges.length,5);
  assert.equal(associations(graph,a,b,{support:true}).edges.length,3);
  const shortcut = associations(graph,a,b,{dns:true});
  assert.equal(shortcut.edges.length,2);
  assert.deepEqual(shortcut.keys,[a,lookup(model,'passerelle-web').key,b]);
  assert.equal(shortcut.edges[0].to,a);
  assert.equal(shortcut.edges[1].to,b);
  assert.equal(shortcut.edges[1].kind,'dns');
  assert.deepEqual(associations(graph,b,a,{dns:true}).keys,shortcut.keys.slice().reverse());
  const ev = build(events);
  assert.equal(associations(viewOf(ev).semantic,lookup(ev,'attente').key,lookup(ev,'consommateur').key,
    {dns:true,support:true}),null);
});

test('Le même modèle détecte le rôle et la portée sur quatre architectures distinctes', () => {
  const m = build(demo);
  assert.equal(parent(m,'commandes'),'sql-commerce');
  assert.equal(parent(m,'api-commandes'),'plan-commerce');
  assert.equal(parent(m,'traitement'),'plan-commerce');
  assert.equal(parent(m,'app'),'vnet-commerce');
  assert.equal(parent(m,'pe-sql'),'prive');
  for (const n of ['sql-commerce','stcommandes','aks-commerce','nsg-app']) assert.equal(parent(m,n),undefined);
  const aks = lookup(m,'aks-commerce');
  assert.equal(aks.info['Plages des pods'],'10.244.0.0/16');
  assert.equal(aks.info['Plages des services'],'10.96.0.0/16');
  assert.equal(aks.info['DNS du cluster'],'10.96.0.10');
  assert.equal(lookup(m,'app').info['Préfixe'], '10.14.1.0/24');
  assert.equal(lookup(m,'app').info['Délégations'], 'Microsoft.Web/serverFarms');
  assert.equal(m.links.filter(e => e.architecture.representation === 'containment').length,7);
  for (const title of ['Private Link','Intégration sortante','Règle d’accès VNet','Sous-réseau des nœuds']) {
    assert.ok(m.links.some(e => e.architecture.title === title && e.architecture.representation === 'connector'));
  }

  const w = build(web);
  assert.equal(parent(w,'passerelle-web'),'entree');
  assert.equal(parent(w,'site-public'),'plan-public');
  assert.equal(parent(w,'protection-http'),undefined);
  assert.equal(lookup(w,'passerelle-web').info['Ports frontaux'],'443');
  const ml = build(learning);
  assert.equal(viewOf(ml).semantic.inside.size,0);
  assert.equal(lookup(ml,'experimentations').architecture.role,'ai');
  assert.deepEqual(new Set(ml.links.map(e => e.architecture.title)),
    new Set(['Télémétrie','Supervision','Registre','Stockage','Clés et secrets']));

  const ev = build(events), g = viewOf(ev).semantic;
  assert.equal(g.components.length, 2);
  assert.equal(parent(ev,'attente'),'bus-messages');
  assert.equal(parent(ev,'consommateur'),'environnement');
  assert.equal(parent(ev,'transfert'),'fichiers');
  assert.ok(!g.component.get(lookup(ev,'attente').key).includes(lookup(ev,'consommateur').key));
  const key = lookup(ev,'starrivees').key;
  assert.ok(ev.links.some(e => e.from === key && e.architecture.title === 'Source d’événements'));
  for (const model of [m,w,ml,ev]) {
    assert.equal(model.unresolved.length,0);
    assert.equal(viewOf(model).edges.length + viewOf(model).semantic.inside.size,model.links.length);
  }
});

test('Types, références et hiérarchies restent déterminants après renommage et déplacement de groupes', () => {
  function model(group, name, kind) {
    const { data, resource } = fixture(10,'Exemple',[group,'autre']);
    const plan = resource(0,'Web/serverfarms',name+'-x',{});
    resource(kind,'Web/sites',name+'-y',{serverFarmId:plan});
    resource(1,'Example/widgets',name+'-z',{parentRef:plan});
    return makeModel(data);
  }
  for (const m of [model('prod','sql',0),model('inconnu','aks-vnet',1)]) {
    const app = m.nodes.find(n => n.service === 'App Service');
    assert.equal(app.architecture.role,'runtime');
    assert.equal(byKey(m,app.architecture.container).service,'Plan App Service');
    const other = m.nodes.find(n => n.service === 'widgets');
    assert.equal(other.architecture.role,'unknown');
    assert.equal(other.type,'Microsoft.Example/widgets');
    assert.ok(m.links.some(e => e.from === other.key && e.architecture.title === 'Référence ARM'));
  }
});

test('Rapprochements DNS uniques et exacts à partir de champs structurés, sans stocker les URL', async () => {
  const run = (url, hostnames, extra) => {
    const { data, resource } = fixture(12,'Test DNS',['api']);
    resource(0,'ApiManagement/service','console',{});
    resource(0,'ApiManagement/service/backends','console/origin',{url,...extra});
    hostnames.forEach((h,i) => resource(0,'Web/sites','app-'+i,{ defaultHostName:h,hostNames:[h] }));
    return makeModel(data);
  };
  const url = 'https://SERVICE.example.invalid:443/private-path';
  const fqdn = 'service.example.invalid.';
  const m = run(url,[fqdn]), dns = m.links.filter(e => e.kind === 'dns');
  assert.equal(dns.length,1);
  assert.equal(dns[0].architecture.source,'dns-match');
  assert.equal(new Set(dns[0].evidence.map(v => v.node)).size,2);
  for (const file of Object.values(await produce(m))) {
    assert.ok(!file.includes('private-path') && !file.toLowerCase().includes('service.example.invalid'));
  }
  for (const ambiguous of [run(url,[fqdn,fqdn]), run(url,['other.'+fqdn]), run(url,['*.example.invalid']),
    run(url+'?sig=xxx',[fqdn]), run('https://user:password@'+fqdn,[fqdn]),
    run('10.0.1.1',['10.0.1.1']),run(undefined,[fqdn],{description:url,settings:{url}})]) {
    assert.ok(!ambiguous.links.some(e => e.kind === 'dns'));
  }
});

test('Ni les rattachements ambigus ni les cycles ne forcent une imbrication, même après filtrage', () => {
  const { data, resource } = fixture(14,'Réseau',['socle']);
  const id = resource(0,'Network/virtualNetworks','r',{subnets:[{ name:'un' },{ name:'deux' }]});
  const first = id + '/subnets/un', second = id + '/subnets/deux';
  resource(0,'Network/networkInterfaces','ambigue',{ipConfigurations:[first,second].map(id=>({properties:{subnet:{id}}}))});
  resource(0,'Network/networkInterfaces','simple',{ipConfigurations:[{properties:{subnet:{id:first}}}]});
  resource(0,'DBforPostgreSQL/flexibleServers','bdd',{network:{delegatedSubnetResourceId:second}});
  resource(0,'DBforMySQL/flexibleServers','sans-delegation',{linkedSubnet:first});
  const m = makeModel(data);
  assert.equal(parent(m,'simple'),'un');
  assert.equal(parent(m,'ambigue'),undefined);
  assert.equal(parent(m,'bdd'),'deux');
  assert.equal(parent(m,'sans-delegation'),undefined);
  const partial = architectureView(makeView(m,{nodes:m.nodes.filter(n => n.name !== 'deux')}));
  assert.equal(partial.semantic.parent.has(lookup(m,'ambigue').key),false);
  const nodes = m.nodes.slice(0,3);
  const cycle = nodes.map((n,i)=>({key:'e'+i,from:n.key,to:nodes[(i+1)%3].key,kind:'contain',evidence:[]}));
  const g = analyze(nodes,cycle);
  assert.equal(g.roots.length,3);
  assert.equal(g.inside.size,0);
  for (const model of [m,build(demo),build(web)]) {
    const safe = describeModel(anonymize(model));
    assert.deepEqual(safe.nodes.map(n=>n.architecture),model.nodes.map(n=>n.architecture));
    assert.deepEqual(safe.links.map(e=>e.architecture),model.links.map(e=>e.architecture));
  }
});

test('Une synthèse réunit uniquement les feuilles qui ont les mêmes relations visibles', () => {
  const {data,resource} = fixture(15,'Exemple de charge',['web','logs']);
  const plan = resource(0,'Web/serverfarms','plan',{}), logs = resource(1,'OperationalInsights/workspaces','central',{});
  const ids = resource(1,'ManagedIdentity/userAssignedIdentities','unique',{});
  for (let i=0;i<350;i++) resource(0,'Web/sites','site-'+i,{serverFarmId:plan},{diagnostics:[{workspaceId:logs}]});
  const m = makeModel(data), v = viewOf(m);
  assert.equal(v.nodes.length,4);
  assert.equal(v.clusters.size,1);
  const [c] = v.clusters.values();
  assert.equal(c.members.length,350);
  assert.equal(v.semantic.parent.get(c.key).parent,lookup(m,'plan').key);
  assert.equal(v.edges.length,1);
  assert.equal(v.edges[0].items.length,350);
  assert.equal(v.all.flatMap(e => e.items || [e]).length,m.links.length);
  assert.equal(viewOf(m,false).nodes.length,353);
  data.resources.at(-1).identity = {type:'UserAssigned',userAssignedIdentities:{[ids]:{}}};
  const distinct = viewOf(makeModel(data));
  assert.equal([...distinct.clusters.values()][0].members.length,349);
  assert.ok(distinct.nodes.some(n => n.name === 'site-349'));
  assert.equal(distinct.all.flatMap(e=>e.items || [e]).length,701);
  assert.equal(architectureDiagram(distinct).points.length,5);
});

test('Les schémas gardent les cadres, les flèches et les preuves cohérents', async () => {
  for (const sample of [demo,web,learning,events]) {
    const m = build(sample), files = await produce(m);
    const d = architectureDiagram(viewOf(m,false));
    const svg = files['architecture.svg'], mx = files['architecture.drawio'], md = files['architecture.mmd'];
    assert.equal((svg.match(/data-node="/g)||[]).length,m.nodes.length);
    assert.equal((svg.match(/class="boundary"/g)||[]).length,d.frames.length);
    assert.equal((svg.match(/data-edge="/g)||[]).length,d.paths.length);
    assert.equal((mx.match(/edge="1"/g)||[]).length,d.paths.length);
    assert.equal((md.match(/subgraph /g)||[]).length,d.frames.length);
    assert.equal((md.match(/-->\||-\.->\|/g)||[]).length,d.paths.length);
    assert.equal((files['groupes.svg'].match(/data-edge="/g)||[]).length,m.links.length);
    for (const p of d.points) {
      const {key,architecture:a} = p.n;
      assert.ok(mx.includes(`id="${key}" parent="${a.container || '1'}"`));
      assert.equal(p.parent,a.container ?? null);
      if (!p.parent) continue;
      assert.ok(m.links.some(e=>e.key === a.evidence && e.architecture.representation==='containment'));
      const owner=d.frames.find(r=>r.n.key===p.parent);
      assert.ok(owner.x<p.x && owner.y+owner.header<p.y && owner.x+owner.w>p.x+p.w && owner.y+owner.h>p.y+p.h);
    }
  }
});

test('Routage orthogonal et espace réservé aux textes sur diverses tailles de carte', () => {
  const models = [demo,web,learning,events].map(build);
  for (let i=0;i<8;i++) {
    const {data,resource} = fixture(20+i,'Calcul',['a','b']);
    const logs = resource(0,'OperationalInsights/workspaces','central',{});
    const subnets = Array.from({length:i+1},(_,k)=>({name:'s'+k}));
    const network = resource(1,'Network/virtualNetworks','vnet',{subnets});
    for (let k=0;k<12;k++) {
      const subnet = {id: network + '/subnets/s' + (k%subnets.length)};
      const nic = resource(1,'Network/networkInterfaces','n'+k,{ipConfigurations:[{properties:{subnet}}]});
      resource(0,'Compute/virtualMachines','vm'+k,{networkProfile:{networkInterfaces:[{id:nic}]}},
        k%3 ? {} : {diagnostics:[{workspaceId:logs}]});
    }
    models.push(makeModel(data));
  }
  function overlaps(a,b) {
    return a.x < b.x+b.w && a.x+a.w > b.x && a.y < b.y+b.h && a.y+a.h > b.y;
  }
  for (const m of models) for (const ratio of [.7,1.65,2.2]) {
    const d = architectureDiagram(viewOf(m,false),ratio);
    assert.equal(d.points.length,m.nodes.length);
    const labels = d.paths.filter(w=>w.label).map(w=>w.label);
    for (const label of labels) assert.ok(!labels.some(q=>q!==label && overlaps(label,q)));
    for (const p of d.points) assert.ok(!d.points.some(q=>q!==p && overlaps(p,q)));
    for (const {edge,points} of d.paths) {
      for (let i=1;i<points.length;i++) {
        const [x,y] = points[i-1], [X,Y] = points[i];
        assert.ok(x===X || y===Y);
        const segment={x:Math.min(x,X),y:Math.min(y,Y),w:Math.abs(x-X),h:Math.abs(y-Y)};
        for (const p of d.points) if (p.n.key !== edge.from && p.n.key !== edge.to) {
          assert.ok(!overlaps(p,segment), JSON.stringify({case:m.subscription.name, ratio, edge:edge.key, segment, blocked:p.n.key}));
        }
      }
    }
  }
});
