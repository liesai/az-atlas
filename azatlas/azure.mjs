import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { setTimeout as wait } from 'node:timers/promises';

const run = promisify(execFile);
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const lower = s => String(s ?? '').toLowerCase();

export class AzureError extends Error {
  constructor(message, code = 'unknown') {
    super(message);
    this.code = code;
  }
}

// Do not relay CLI stderr verbatim. It may include the signed-in account or a response body.
function classify(error) {
  const msg = lower(error.stderr);
  if (error.code === 'ENOENT') return new AzureError('Azure CLI introuvable dans PATH. Installer az ou utiliser --demo.', 'missing');
  if (error.killed || error.code === 'ETIMEDOUT') return new AzureError('Délai de réponse Azure dépassé.', 'retry');
  if (error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') return new AzureError('Page trop volumineuse. Réessayer avec --page-size 50.');
  if (/resource-graph.*(install|extension)|'graph' is misspelled|extension.*resource-graph|unrecognized arguments: --skip-token/.test(msg)) {
    return new AzureError('Extension requise. Exécuter « az extension add --name resource-graph --upgrade ».', 'extension');
  }
  if (/az login|aadsts|authenticationfailed|token.*expired|interactivelogin|credentialunavailable/.test(msg)) {
    return new AzureError('Session Azure absente ou expirée. Relancer « az login » et vérifier « az account show ».', 'login');
  }
  if (/forbidden|authorizationfailed|not authorized|does not have authorization|insufficient privileges/.test(msg)) {
    return new AzureError('Accès en lecture refusé sur le périmètre demandé.', 'rights');
  }
  if (/toomanyrequests|throttl|too many requests|timed out|serviceunavailable|connection reset|\b(429|502|503|504)\b/.test(msg)) {
    return new AzureError('Azure est temporairement indisponible ou limite les requêtes.', 'retry');
  }
  if (/network is unreachable|network error|could not resolve|name resolution|connection error|unreachable|certificate verify/.test(msg)) {
    return new AzureError('Connexion à Azure impossible. Vérifier le réseau et la configuration de la CLI.', 'network');
  }
  if (/subscription.*(does not exist|not found|not recognized|invalid)/.test(msg)) {
    return new AzureError('Abonnement introuvable. Vérifier « az account list -o table ».', 'subscription');
  }
  if (/invalidquery|query is invalid|parserfailure/.test(msg)) return new AzureError('La requête Resource Graph a été refusée.', 'query');
  if (/notsupported|does not support|not supported/.test(msg)) return new AzureError('Fonction non prise en charge sur cette ressource.', 'unsupported');
  return new AzureError('Échec de la commande Azure CLI. Vérifier la session et les droits de lecture.');
}

export async function az(args) {
  for (let attempt = 0; ; attempt++) {
    try {
      const { stdout } = await run('az', [...args, '--only-show-errors', '--output', 'json'], {
        maxBuffer: 96 * 1024 * 1024, timeout: 120000, encoding: 'utf8', windowsHide: true,
        env: { ...process.env, AZURE_CORE_COLLECT_TELEMETRY: 'false', AZURE_EXTENSION_USE_DYNAMIC_INSTALL: 'no', AZURE_CORE_NO_COLOR: 'true' },
      });
      return JSON.parse(stdout.replace(/^\uFEFF/, ''));
    } catch (e) {
      if (e instanceof SyntaxError) throw new AzureError('Réponse JSON illisible de la CLI Azure.');
      const issue = classify(e);
      if (issue.code === 'retry' && attempt < 2) {
        await wait(1500 * (attempt + 1) ** 2);
        continue;
      }
      throw new AzureError(`az ${args.slice(0, 2).join(' ')} — ${issue.message}`, issue.code);
    }
  }
}

// Azure CLI uses snake_case, the REST response uses camelCase. Always pin both
// the credential's subscription and the Resource Graph scope, also on page 2+.
export async function graphPages(query, id, pageSize, call = az) {
  const rows = [], ids = new Set(), tokens = new Set();
  let token = null, total = null, pages = 0;
  for (;;) {
    const args = ['graph', 'query', '-q', query, '--subscription', id, '--subscriptions', id, '--first', String(pageSize)];
    if (token) args.push('--skip-token', token);
    else if (rows.length) args.push('--skip', String(rows.length));
    const response = await call(args);
    const part = response?.data;
    if (!Array.isArray(part)) throw new AzureError('Format de réponse Resource Graph inattendu.');
    pages++;
    const size = response.total_records ?? response.totalRecords;
    if (size != null) {
      if (!Number.isSafeInteger(+size) || +size < 0 || (total != null && total !== +size)) {
        throw new AzureError('Le nombre de ressources a changé pendant la collecte. Relancer la commande.');
      }
      total = +size;
    }
    for (const row of part) {
      const key = lower(row?.id).replace(/\/+$/, '');
      if (!key.startsWith('/subscriptions/' + lower(id) + '/')) throw new AzureError('Réponse hors abonnement ou identifiant manquant. Collecte interrompue.');
      if (ids.has(key)) throw new AzureError('Doublon pendant la pagination. Relancer la collecte sur un inventaire stable.');
      ids.add(key);
      rows.push(row);
    }
    token = response.skip_token ?? response.skipToken ?? response.$skipToken ?? null;
    const truncated = lower(response.resultTruncated ?? response.result_truncated) === 'true';
    if (token && tokens.has(token)) throw new AzureError('Jeton de pagination répété. Collecte interrompue.');
    if (token) tokens.add(token);
    if (total != null && rows.length > total) throw new AzureError('Total incohérent pendant la pagination.');
    if (!token && !truncated && (total != null ? rows.length === total : part.length < pageSize)) break;
    if (!part.length || (truncated && total != null && rows.length === total)) throw new AzureError('Résultats Resource Graph tronqués.');
  }
  return { rows, pages };
}

function diffIds(rows, arm) {
  if (!Array.isArray(arm) || arm.some(id => typeof id !== 'string')) throw new AzureError('Liste ARM invalide.');
  const a = new Set(rows.map(x => lower(x.id))), b = new Set(arm.map(lower));
  return { arm: b.size, onlyArm: [...b].filter(x => !a.has(x)).length, onlyGraph: [...a].filter(x => !b.has(x)).length };
}

async function diagnostics(resources, id, call, progress) {
  const report = { requested: resources.length, read: 0, settings: 0, unsupported: 0, failed: 0 };
  let index = 0;
  progress(`Paramètres de diagnostic de ${resources.length} ressource(s)…`);
  async function worker() {
    while (index < resources.length) {
      const row = resources[index++];
      try {
        const answer = await call(['monitor', 'diagnostic-settings', 'list', '--subscription', id, '--resource', row.id]);
        const items = Array.isArray(answer) ? answer : answer?.value;
        if (!Array.isArray(items)) throw new AzureError('Réponse inattendue.');
        row.diagnostics = items.map(s => s.properties || s);
        report.read++;
        report.settings += items.length;
      } catch (e) {
        if (e.code === 'unsupported') report.unsupported++;
        else if (e.code === 'login') throw e;
        else report.failed++;
      }
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  return report;
}

export async function collect(options = {}, call = az, progress = () => {}) {
  const { subscription, groups = [], pageSize = 300, check = false } = options;
  const account = await call(['account', 'show', ...(subscription ? ['--subscription', subscription] : []),
    '--query', '{id:id,name:name,cloud:environmentName,state:state,tenantId:tenantId}']);
  if (!UUID.test(account?.id) || lower(account?.id) === lower(account?.tenantId) || /^n\/a\(tenant level account\)/i.test(account.name)) {
    throw new AzureError('Aucun abonnement utilisable. Indiquer --subscription avec un nom ou un identifiant d’abonnement.');
  }
  if (account.state && lower(account.state) !== 'enabled') throw new AzureError('Abonnement inactif.');
  const { id, name, cloud } = account;
  progress(`Lecture de l’abonnement ${options.anonymize ? 'sélectionné' : name} via Azure Resource Graph…`);
  const containerQuery = "ResourceContainers | where type =~ 'microsoft.resources/subscriptions/resourcegroups' | project id, name, location | order by id asc";
  const containers = await graphPages(containerQuery, id, pageSize, call);
  const scope = new Set(groups.map(lower));
  const selected = containers.rows.filter(g => !scope.size || scope.has(lower(g.name)));
  if (scope.size && selected.length !== scope.size) throw new AzureError('Au moins un groupe demandé est introuvable ou inaccessible. Vérifier « az group list ».');
  // Only use names confirmed by Azure; JSON-quoted strings are valid KQL string literals.
  const restriction = scope.size ? ` | where resourceGroup in~ (${selected.map(g => JSON.stringify(g.name)).join(', ')})` : '';
  const resourceQuery = 'Resources' + restriction + ' | project id, name, type, resourceGroup, location, kind, sku, zones, identity, managedBy, properties | order by id asc';
  const result = await graphPages(resourceQuery, id, pageSize, call);
  const resources = result.rows;
  if (scope.size && resources.some(r => !scope.has(lower(r.resourceGroup)))) throw new AzureError('Réponse hors groupes demandés.');
  const coverage = { source: 'Azure Resource Graph', scoped: !!scope.size, pages: { groups: containers.pages, resources: result.pages } };
  if (check) {
    progress('Recoupement des identifiants avec les listes Azure Resource Manager…');
    const [armGroups, armResources] = await Promise.all(['group', 'resource'].map(noun =>
      call([noun, 'list', '--subscription', id, '--query', '[].id'])));
    const select = arr => scope.size ? arr.filter(r => scope.has(lower(r.split('/')[4]))) : arr;
    coverage.check = { groups: diffIds(selected, select(armGroups)), resources: diffIds(resources, select(armResources)) };
  }
  if (options.diagnostics) coverage.diagnostics = await diagnostics(resources, id, call, progress);
  return { subscription: { id, name, cloud }, groups: selected, resources, coverage };
}
