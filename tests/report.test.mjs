import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, stat, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { Script } from 'node:vm';
import { execFileSync } from 'node:child_process';
import { demo } from '../examples/demo.mjs';
import { makeModel } from '../azatlas/model.mjs';
import { makeView, diagram, summarize } from '../azatlas/layout.mjs';
import { validateModel, produce, saveReport } from '../azatlas/report.mjs';
import { services } from '../azatlas/catalog.mjs';

const example = () => makeModel(demo());

test('Agrégation sans perte des éléments et preuves individuelles', () => {
  const model = example(), view = makeView(model);
  const groups = summarize(view,'groups',model.subscription.name);
  assert.equal(groups.clusters.size,4);
  assert.equal(groups.edges.length,6);
  assert.equal(groups.groups[0].nodes.flatMap(n => n.members).length, model.nodes.length);
  const byKey = new Map(model.nodes.map(n => [n.key,n.group]));
  const external = model.links.filter(e => byKey.get(e.from) !== byKey.get(e.to));
  assert.deepEqual(groups.edges.flatMap(e => e.items).map(e => e.key).sort(),external.map(e => e.key).sort());
  const services = summarize(view,'services',model.subscription.name);
  assert.equal(services.clusters.size,1);
  assert.equal(services.groups.flatMap(g => g.nodes).length,14);
  assert.ok(services.edges.every(e => e.from !== e.to));
  assert.equal(diagram(groups).paths.length, groups.edges.length);
  assert.equal(diagram(services).points.length, 14);
});

test('Mise en page sans chevauchement ni flèche à travers une ressource ou un titre', () => {
  let seed = 73;
  const rnd = n => (seed = (1664525 * seed + 1013904223) >>> 0) % n;
  const fixtures = [makeView(example())];
  for (let t = 0; t < 100; t++) {
    const n = 4 + rnd(65), g = 1 + rnd(9);
    const nodes = Array.from({length:n}, (_, i) => ({key:'r'+i,group:'g'+rnd(g)}));
    const groups = Array.from({length:g}, (_, i) => ({key:'g'+i,name:'g'+i}));
    const links = Array.from({length:n}, (_,i) => ({from:'r'+i,to:'r'+((i+1+rnd(n-1))%n),kind:'network'}));
    fixtures.push({ ...makeView({nodes,groups,links}), ratio: 0.75 + rnd(18)/10 });
  }
  for (const view of fixtures) {
    const d = diagram(view, view.ratio);
    assert.equal(d.paths.length,view.edges.length);
    const bounds = new Map(d.points.map(p => [p.n.key,p]));
    for (const box of d.boxes) {
      for (const p of box.points) {
        assert.ok(p.x >= box.x && p.x + p.w <= box.x + box.w && p.y > box.y + 37 && p.y + p.h <= box.y + box.h);
        for (const q of d.points) if (p !== q) {
          assert.ok(p.x+p.w <= q.x || q.x+q.w <= p.x || p.y+p.h <= q.y || q.y+q.h <= p.y);
        }
      }
    }
    const obstacles = [...d.points, ...d.boxes.map(b => ({x:b.x+4,y:b.y+3,w:b.w-8,h:b.points.length ? 34:68}))];
    for (const {edge,points} of d.paths) {
      for (const [k, [x,y]] of [[edge.from,points[0]],[edge.to,points.at(-1)]]) {
        const p = bounds.get(k);
        assert.ok([p.x,p.x+p.w].includes(x) || [p.y,p.y+p.h].includes(y));
      }
      for (const [i,a] of points.slice(1).entries()) {
        const b = points[i];
        assert.ok(a[0] === b[0] || a[1] === b[1]);
        const cross = r => Math.max(a[0],b[0])>r.x && Math.min(a[0],b[0])<r.x+r.w && Math.max(a[1],b[1])>r.y && Math.min(a[1],b[1])<r.y+r.h;
        assert.ok(!obstacles.some(cross));
      }
    }
  }
});

test('Inventaire vide et grand jeu synthétique', async () => {
  const input = demo();
  input.resources = []; input.groups = [];
  const blank = await produce(makeModel(input));
  assert.match(blank['index.html'], /Aucun résultat/);
  assert.match(blank['architecture.svg'], /0 ressource/);
  const nodes = Array.from({length:1500}, (_,i) => ({key:'r'+i,group:'g'+Math.floor(i/15)}));
  const groups = Array.from({length:100}, (_,i) => ({key:'g'+i,name:'g'+i}));
  const links = Array.from({length:1499}, (_,i) => ({from:'r'+i,to:'r'+(i%5 ? i+1 : (i+11)%1500),kind:'network'}));
  const d = diagram(makeView({nodes,groups,links}));
  assert.equal(d.points.length,1500);
  assert.equal(d.paths.length,1499);
});

test('HTML autonome, CSP, échappement XML et formules CSV', async () => {
  const m = example();
  const payload = '</script><script>evil()</script>&"';
  m.nodes[0].name = '=A5' + payload;
  m.subscription.name = payload;
  const files = await produce(m);
  const html = files['index.html'];
  assert.ok(!html.includes(payload));
  assert.ok(!files['architecture.svg'].includes(payload));
  assert.ok(!files['architecture.drawio'].includes(payload));
  assert.ok(!files['architecture.mmd'].includes(payload));
  assert.ok(files['inventaire.csv'].includes('"\'=A5'));
  assert.match(html,/connect-src 'none'/);
  assert.doesNotMatch(html, /<script[^>]*\ssrc=|<link[^>]*\shref=/);
  const js = html.match(/<script>([\s\S]*)<\/script>/)[1];
  assert.ok(html.includes("script-src 'sha256-" + createHash('sha256').update(js).digest('base64') + "'"));
  assert.doesNotThrow(() => new Script(js));
  const data = JSON.parse(html.match(/id="atlas-data">([\s\S]*?)<\/script>/)[1]);
  assert.deepEqual(data.model, m);
  assert.ok(Object.values(data.icons).every(s => Buffer.from(s,'base64').toString().includes('<svg')));
});

test('Contrôle des identifiants, icônes, liens et captures réimportées', () => {
  for (const mutate of [
    m => {m.nodes[0].icon = '../../outside';}, m => {m.links[0].from = 'r9999';},
    m => {m.nodes[0].key = 'r2';}, m => {m.nodes[0].key = 'x"><script>';},
    m => {m.groups[0].key = 'g0';}, m => {m.links[0].kind = 'constructor';},
    m => {m.format = 'other';},
  ]) {
    const m = example(); mutate(m); assert.throws(() => validateModel(m));
  }
});

test('Toutes les icônes référencées par le catalogue sont incluses', async () => {
  const files = await readdir(new URL('../azatlas/static/azure/',import.meta.url));
  const ids = ['10007','10001','10029','03438', ...Object.values(services).flatMap(f => Object.values(f).map(([,icon]) => icon))];
  assert.ok(ids.every(code => files.includes(code+'.svg')));
});

test('Publication locale privée, réexécution et protection des fichiers existants', async t => {
  const dir = await mkdtemp(join(tmpdir(),'atlas-test-'));
  t.after(() => rm(dir,{ recursive:true, force:true }));
  const folder = join(dir,'rapport');
  await saveReport(folder, await produce(example()));
  const index = join(folder,'index.html');
  if (process.platform !== 'win32') {
    assert.equal((await stat(folder)).mode & 0o777,0o700);
    assert.equal((await stat(index)).mode & 0o777,0o600);
  }
  const before = await readFile(index,'utf8');
  await saveReport(folder,await produce(example()));
  assert.ok((await readFile(index,'utf8')).length > 5000);
  await writeFile(join(dir,'index.html'),before);
  await assert.rejects(saveReport(dir,{'index.html':'unexpected'}),/déjà/);
  assert.equal(await readFile(join(dir,'index.html'),'utf8'),before);
  const safe = join(dir,'safe');
  execFileSync(process.execPath,['atlas.mjs','--from',join(folder,'architecture.json'),'--anonymize','--out',safe]);
  for (const file of await readdir(safe)) {
    const content = await readFile(join(safe,file),'utf8');
    assert.ok(!content.includes(example().subscription.id) && !content.includes('aks-commerce'));
  }
});
