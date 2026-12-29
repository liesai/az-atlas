import { fileURLToPath } from 'node:url';
import { makeModel } from '../azatlas/model.mjs';
import { examplesPage, produce, saveReport } from '../azatlas/report.mjs';
import { demo } from './demo.mjs';
import { web, learning, events } from './scenarios.mjs';

const samples = {};
for (const [name, sample] of Object.entries({ web, ia:learning, evenements:events, demo })) {
  const m = makeModel(sample());
  samples[name] = m;
  const dir = fileURLToPath(new URL('../rapports/' + name + '/', import.meta.url));
  await saveReport(dir, await produce(m));
  console.log(m.subscription.name, '·', m.nodes.length, 'éléments ·', m.links.length, 'relations →', dir + 'index.html');
}
const folder = fileURLToPath(new URL('../rapports/exemples/', import.meta.url));
await saveReport(folder, { 'index.html': await examplesPage(samples) });
console.log('Comparaison hors ligne →', folder + 'index.html');
