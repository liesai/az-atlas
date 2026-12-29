import { fixture } from './fixture.mjs';

export function demo() {
  const { data: input, resource } = fixture(1, 'Commerce • Canada', ['rg-reseau', 'rg-applications', 'rg-donnees', 'rg-exploitation']);
  const { resources } = input;
  const nsg = resource(0, 'Network/networkSecurityGroups', 'nsg-app', { securityRules: [] });
  const vnet = resource(0, 'Network/virtualNetworks', 'vnet-commerce', { addressSpace: { addressPrefixes: ['10.14.0.0/16'] } });
  const app = vnet + '/subnets/app', data = vnet + '/subnets/prive', nodes = vnet + '/subnets/noeuds';
  resources.at(-1).properties.subnets = [
    { id: app, name: 'app', properties: { addressPrefix: '10.14.1.0/24', networkSecurityGroup: { id: nsg },
      delegations: [{ properties: { serviceName: 'Microsoft.Web/serverFarms' } }], serviceEndpoints: [{ service: 'Microsoft.Storage' }] } },
    { id: nodes, name: 'noeuds', properties: { addressPrefix: '10.14.3.0/24' } },
    { id: data, name: 'prive', properties: { addressPrefix: '10.14.2.0/24' } },
  ];
  const logs = resource(3, 'OperationalInsights/workspaces', 'logs-production', {}, { sku: { name: 'PerGB2018' } });
  resource(3, 'Insights/components', 'insights-api', { WorkspaceResourceId: logs });
  const identity = resource(3, 'ManagedIdentity/userAssignedIdentities', 'identite-api', {});
  const sql = resource(2, 'Sql/servers', 'sql-commerce', { publicNetworkAccess: 'Disabled', minimalTlsVersion: '1.2' });
  resource(2, 'Sql/servers/databases', 'sql-commerce/commandes', { status: 'Online' }, { sku: { name: 'GP_S_Gen5' } });
  const storage = resource(2, 'Storage/storageAccounts', 'stcommandes', { publicNetworkAccess: 'Enabled',
    networkAcls: { defaultAction: 'Deny', virtualNetworkRules: [{ id: app, action: 'Allow' }] } });
  resource(0, 'Network/privateEndpoints', 'pe-sql', {
    subnet: { id: data }, privateLinkServiceConnections: [{ properties: { privateLinkServiceId: sql } }],
  });
  const plan = resource(1, 'Web/serverfarms', 'plan-commerce', {}, { sku: { name: 'P1v3' } });
  resource(1, 'Web/sites', 'api-commandes', { serverFarmId: plan, virtualNetworkSubnetId: app, publicNetworkAccess: 'Enabled' },
    { kind: 'app,linux', identity: { type: 'UserAssigned', userAssignedIdentities: { [identity]: {} } },
      diagnostics: [{ workspaceId: logs }] });
  resource(1, 'Web/sites', 'traitement', { serverFarmId: plan, virtualNetworkSubnetId: app },
    { kind: 'functionapp,linux', diagnostics: [{ storageAccountId: storage }] });
  resource(1, 'ContainerService/managedClusters', 'aks-commerce', {
    kubernetesVersion: '1.33', agentPoolProfiles: [{ count: 3, vnetSubnetID: nodes }],
    networkProfile: { networkPlugin: 'azure', networkPluginMode: 'overlay',
      podCidr: '10.244.0.0/16', serviceCidr: '10.96.0.0/16', dnsServiceIP: '10.96.0.10' },
    addonProfiles: { omsagent: { config: { logAnalyticsWorkspaceResourceID: logs } } },
    apiServerAccessProfile: { enablePrivateCluster: true },
  }, { identity: { type: 'UserAssigned', userAssignedIdentities: { [identity]: {} } } });
  return input;
}
