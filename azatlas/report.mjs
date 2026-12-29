import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, readdir, rename, unlink, lstat } from 'node:fs/promises';
import { join } from 'node:path';
import { architectureView, describeModel } from './semantics.mjs';
import { architectureDiagram } from './scenes.mjs';
import { makeView, diagram, kinds, families } from './layout.mjs';
import { esc } from './text.mjs';
import { svgFile, drawioFile, mermaidFile, inventoryCSV, linksCSV } from './render.mjs';

const asset = (path, encoding = 'utf8') => readFile(new URL(path, import.meta.url), encoding);
const marker = '.az-atlas';
const generated = 'az-atlas/1\n';

export function validateModel(model) {
  const invalid = () => { throw new Error('Capture Atlas invalide ou incompatible. Utiliser architecture.json produit par Atlas.'); };
  if (model?.format !== 'az-atlas/1' || typeof model.subscription?.name !== 'string' || !Number.isFinite(Date.parse(model.created))
    || typeof model.coverage?.source !== 'string' || !Array.isArray(model.groups) || !Array.isArray(model.nodes)
    || !Array.isArray(model.links) || !Array.isArray(model.unresolved)) invalid();
  const keys = (items, pattern) => {
    const seen = new Set();
    for (const item of items) {
      if (!pattern.test(item?.key) || seen.has(item.key)) invalid();
      seen.add(item.key);
    }
    return seen;
  };
  const groups = keys(model.groups, /^g\d+$/), nodes = keys(model.nodes, /^r\d+$/);
  keys(model.links, /^e\d+$/);
  for (const g of model.groups) if (typeof g.name !== 'string') invalid();
  for (const n of model.nodes) {
    if (!groups.has(n.group) || !Object.hasOwn(families, n.family) || !/^\d{5,10}$/.test(n.icon) || typeof n.icon !== 'string'
      || [n.service, n.name, n.location, n.type].some(v => typeof v !== 'string') || !n.info || typeof n.info !== 'object') invalid();
  }
  for (const e of model.links) {
    if (!nodes.has(e.from) || !nodes.has(e.to) || e.from === e.to || !Object.hasOwn(kinds, e.kind)
      || typeof e.label !== 'string' || !Array.isArray(e.evidence) || e.evidence.some(v => !nodes.has(v.node))) invalid();
  }
  for (const r of model.unresolved) if (!nodes.has(r.from) || !Array.isArray(r.evidence)) invalid();
  return model;
}

// JSON remains data even for a resource whose name contains an HTML end tag.
export function inlineData(obj) {
  return JSON.stringify(obj).replace(/[<>&\u2028\u2029]/g, ch => '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0'));
}

async function htmlFile(model, icons, gallery) {
  const [template, style, ...modules] = await Promise.all([
    'static/index.html', 'static/style.css', 'text.mjs', 'layout.mjs', 'semantics.mjs', 'scenes.mjs', 'architecture-art.mjs', 'render.mjs', 'static/ui.js',
  ].map(p => asset(p)));
  // Inline the same ES modules without imports, so file:// needs no HTTP server or CDN.
  const js = ["'use strict';", ...modules].join('\n')
    .replace(/^import .*?;$/gm, '').replace(/^export /gm, '').replace(/\r\n/g, '\n');
  const values = { HASH: createHash('sha256').update(js).digest('base64'), STYLE: style, TITLE: esc(model.subscription.name),
    MODEL: inlineData(gallery ? { gallery, icons } : { model, icons }), SCRIPT: js };
  return template.replace(/__(HASH|STYLE|TITLE|MODEL|SCRIPT)__/g, (_, key) => values[key]);
}

async function readIcons(nodes) {
  return Object.fromEntries(await Promise.all([...new Set(['10007', ...nodes.map(n => n.icon)])].map(async code =>
    [code, await asset('static/azure/' + code + '.svg', 'base64')])));
}

export async function examplesPage(samples) {
  const gallery = {};
  for (const [key,m] of Object.entries(samples)) {
    if (!/^[a-z]+$/.test(key) || validateModel(m).coverage.demo !== true) throw new Error('Seuls les exemples fictifs sont acceptés.');
    gallery[key] = describeModel(m);
  }
  const models = Object.values(gallery);
  if (!models.length) throw new Error('Aucun exemple.');
  return htmlFile(models[0], await readIcons(models.flatMap(m => m.nodes)), gallery);
}

export async function produce(model) {
  model = describeModel(validateModel(model));
  const icons = await readIcons(model.nodes);
  const inventory = makeView(model);
  const view = architectureView(inventory, false), d = architectureDiagram(view);
  const grouped = diagram(inventory);
  return {
    'architecture.json': JSON.stringify(model, null, 2) + '\n',
    'architecture.svg': svgFile(model, d, icons, 'architecture'),
    'groupes.svg': svgFile(model, grouped, icons),
    'architecture.drawio': drawioFile(model, d, icons),
    'groupes.drawio': drawioFile(model, grouped, icons),
    'architecture.mmd': mermaidFile(view),
    'inventaire.csv': inventoryCSV(model),
    'relations.csv': linksCSV(model),
    'index.html': await htmlFile(model, icons),
  };
}

export async function saveReport(folder, files) {
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const listing = await readdir(folder);
  const managed = listing.includes(marker) && await readFile(join(folder, marker), 'utf8') === generated;
  if (!managed && Object.keys(files).some(name => listing.includes(name))) {
    throw new Error('Des fichiers portent déjà ces noms dans ce dossier. Choisir un autre chemin avec --out.');
  }
  const tmp = [];
  try {
    for (const [name, content] of Object.entries({ ...files, [marker]: generated })) {
      const path = join(folder, name), staging = join(folder, '.' + randomUUID() + '.tmp');
      if (listing.includes(name) && !(await lstat(path)).isFile()) throw new Error('Destination non régulière. Choisir un autre dossier.');
      await writeFile(staging, content, { mode: 0o600, flag: 'wx' });
      tmp.push({ path, staging });
    }
    for (const f of tmp) await rename(f.staging, f.path);
  } finally {
    await Promise.all(tmp.map(f => unlink(f.staging).catch(() => {})));
  }
}
