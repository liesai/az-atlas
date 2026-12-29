#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collect } from './azatlas/azure.mjs';
import { makeModel, anonymize } from './azatlas/model.mjs';
import { analyze } from './azatlas/semantics.mjs';
import { produce, saveReport, validateModel } from './azatlas/report.mjs';
import { demo } from './examples/demo.mjs';
import { plural } from './azatlas/text.mjs';

const help = `Atlas Azure • Carte locale d’un abonnement en lecture seule

  ./atlas.mjs [options]                       Abonnement Azure CLI actif
  ./atlas.mjs -s "Mon abonnement" --open      Sélection explicite, sans az account set
  ./atlas.mjs --demo                          Exemple hors ligne
  npm run examples                            Comparer quatre architectures fictives
  ./atlas.mjs --from architecture.json        Régénérer une capture sans utiliser az

  -s, --subscription NOM_OU_ID  Abonnement à interroger
  -g, --group NOM              Limiter à un groupe, répétable
      --check                  Comparer les ID avec az resource list et az group list
      --diagnostics            Lire les destinations Azure Monitor par ressource
      --page-size N            Taille d’une page Resource Graph (1 à 1000, défaut 300)
      --anonymize              Masquer noms, identifiants et propriétés détaillées
  -o, --out DOSSIER            Dossier des rapports (défaut rapports/<abonnement>)
      --open                   Ouvrir la carte dans le navigateur local
  -h, --help                   Afficher cette aide

Les rapports sont locaux. Les noms et adresses peuvent être sensibles.
Un nouvel export actualise les fichiers générés dans le même dossier.`;

const root = dirname(fileURLToPath(import.meta.url));

async function main() {
  const { values: args } = parseArgs({ options: {
    subscription: { type: 'string', short: 's' }, group: { type: 'string', short: 'g', multiple: true },
    out: { type: 'string', short: 'o' }, help: { type: 'boolean', short: 'h' },
    demo: { type: 'boolean' }, from: { type: 'string' }, anonymize: { type: 'boolean' },
    open: { type: 'boolean' }, check: { type: 'boolean' }, diagnostics: { type: 'boolean' },
    'page-size': { type: 'string' },
  }});
  if (args.help) return console.log(help);
  const groups = args.group || [];
  const pageSize = Number(args['page-size'] ?? 300);
  if (args.demo && args.from) throw new Error('Choisir --demo ou --from.');
  if ((args.demo || args.from) && (args.subscription || groups.length || args.diagnostics || args.check || args['page-size'])) {
    throw new Error('Les options de collecte Azure ne s’appliquent pas à un fichier ou à la démo.');
  }
  if (args.subscription !== undefined && (!args.subscription.trim() || args.subscription.startsWith('-'))) throw new Error('Abonnement invalide.');
  if ([...groups, args.out, args.from].some(s => s !== undefined && !s.trim())) throw new Error('Nom vide.');
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 1000) throw new Error('--page-size doit être un entier de 1 à 1000.');
  const model = args.from ? validateModel(JSON.parse(await readFile(args.from, 'utf8')))
    : makeModel(args.demo ? demo() : await collect({ ...args, groups, pageSize }, undefined, console.log));
  const report = args.anonymize ? anonymize(model) : model;
  const slug = name => name.toLowerCase().normalize('NFD').replace(/[^a-z0-9_-]+/g, '-').slice(0, 55).replace(/^-+|-+$/g, '');
  const sub = report.subscription;
  const stem = args.demo ? 'demo' : args.from ? 'capture' : report.anonymized ? 'anonyme' : (slug(sub.name) || 'abonnement') + '-' + sub.id.slice(0, 8);
  const suffix = groups.length ? (report.anonymized ? '-selection' : '-' + groups.map(slug).join('-').slice(0, 90)) : '';
  const folder = args.out ? resolve(args.out) : join(root, 'rapports', stem + suffix + (args.anonymize && (args.demo || args.from) ? '-anonyme' : ''));
  const files = await produce(report);
  await saveReport(folder, files);
  const embedded = report.nodes.filter(n => n.embedded).length;
  console.log(`${sub.name} — ${plural(report.groups.length, 'groupe')}, ${plural(report.nodes.length - embedded, 'ressource')}, ${plural(embedded, 'sous-réseau intégré', 'sous-réseaux intégrés')}, ${plural(report.links.length, 'lien')}.`);
  const graph = analyze(report.nodes,report.links);
  const unknown = [...graph.role.values()].filter(role => role === 'unknown').length;
  const nested = graph.inside.size, dns = report.links.filter(e=>e.kind === 'dns').length;
  console.log(`Architecture — ${plural(nested,'relation imbriquée','relations imbriquées')}, ${plural(report.links.length-nested,'flèche')}, ${plural(dns,'correspondance DNS','correspondances DNS')}.`);
  if (unknown) console.log(plural(unknown,'ressource à qualifier','ressources à qualifier') + ' dans Analyse.');
  if (report.unresolved.length) console.log(`${plural(report.unresolved.length, 'référence hors inventaire', 'références hors inventaire')} dans l’onglet Relations.`);
  if (report.coverage.check) {
    const delta = Object.values(report.coverage.check).reduce((n, item) => n + item.onlyArm + item.onlyGraph, 0);
    console.log(`Contrôle ARM — ${plural(delta, 'écart')} d’identifiants.`);
  }
  const diag = report.coverage.diagnostics;
  if (diag) console.log(`Diagnostics — ${diag.read} lus, ${diag.unsupported} non pris en charge, ${diag.failed} en échec, ${diag.settings} paramétrages.`);
  const html = join(folder, 'index.html');
  console.log('Carte interactive → ' + html);
  if (args.open) {
    const viewer = process.platform === 'darwin' ? 'open' : 'xdg-open';
    execFile(viewer, [html], (error) => {
      if (error) { console.error('Ouverture automatique impossible. Ouvrir le fichier index.html ci-dessus.'); process.exitCode = 1; }
    });
  }
}

main().catch(error => {
  console.error('Atlas — ' + (error instanceof SyntaxError ? 'Fichier JSON illisible.' : error.message));
  process.exitCode = 1;
});
