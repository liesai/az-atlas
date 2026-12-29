import { fixture } from './fixture.mjs';

export function web() {
  const { data, resource } = fixture(2, 'Portail web', ['socle', 'portail', 'acces', 'supervision'], 'francecentral');
  const ip = resource(2, 'Network/publicIPAddresses', 'adresse-frontale', { ipAddress:'192.0.2.81' }, { sku:{name:'Standard'} });
  const network = resource(0, 'Network/virtualNetworks', 'reseau-europe', {
    addressSpace: { addressPrefixes: ['172.18.0.0/16'] },
    subnets: [
      { name:'entree', properties: { addressPrefix: '172.18.0.0/24' } },
      { name:'integration', properties: { addressPrefix: '172.18.4.0/26',
        delegations: [{ properties:{serviceName:'Microsoft.Web/serverFarms'} }] } },
    ],
  });
  const logs = resource(3, 'OperationalInsights/workspaces', 'journaux-portail', {});
  const waf = resource(2, 'Network/ApplicationGatewayWebApplicationFirewallPolicies', 'protection-http', {});
  resource(2, 'Network/applicationGateways', 'passerelle-web', {
    gatewayIPConfigurations: [{ name:'interne', properties: { subnet: { id:network + '/subnets/entree' } } }],
    frontendIPConfigurations: [{ name:'publique', properties:{ publicIPAddress:{id:ip} } }],
    frontendPorts: [{ name:'https', properties:{port:443} }],
    backendAddressPools: [{ name:'web', properties:{ backendAddresses: [{fqdn:'portail.example.invalid'}] } }],
    firewallPolicy: { id:waf },
  }, { sku:{name:'WAF_v2'}, diagnostics:[{ workspaceId:logs }] });
  const plan = resource(1, 'Web/serverfarms', 'plan-public', {}, { sku:{ name:'P1v3' } });
  resource(1, 'Web/sites', 'site-public', {
    serverFarmId:plan, virtualNetworkSubnetId:network + '/subnets/integration',
    defaultHostName:'portail.example.invalid',
  }, { kind:'app,linux', diagnostics:[{workspaceId:logs}] });
  return data;
}

export function learning() {
  const { data, resource } = fixture(3, 'Science des données', ['analyse', 'services', 'observabilite']);
  const logs = resource(2, 'OperationalInsights/workspaces', 'journaux-ml', {});
  const insights = resource(2, 'Insights/components', 'mesures-ml', { WorkspaceResourceId:logs });
  const store = resource(1, 'Storage/storageAccounts', 'stexperiences', {});
  const vault = resource(1, 'KeyVault/vaults', 'coffre-ml', {});
  const registry = resource(1, 'ContainerRegistry/registries', 'imagesml', {});
  resource(0, 'MachineLearningServices/workspaces', 'experimentations', {
    storageAccount:store, keyVault:vault, containerRegistry:registry, applicationInsights:insights,
  }, { identity:{type:'SystemAssigned'} });
  return data;
}

export function events() {
  const { data, resource } = fixture(4, 'Traitement événementiel', ['acquisition', 'transport', 'traitement'], 'westeurope');
  const source = resource(0, 'Storage/storageAccounts', 'starrivees', {});
  resource(1, 'EventGrid/systemTopics', 'fichiers', { source, topicType:'Microsoft.Storage.StorageAccounts' });
  resource(1, 'ServiceBus/namespaces', 'bus-messages', {}, { sku:{name:'Standard'} });
  const queue = resource(1, 'ServiceBus/namespaces/queues', 'bus-messages/attente', {});
  resource(1, 'EventGrid/systemTopics/eventSubscriptions', 'fichiers/transfert', {
    destination:{ endpointType:'ServiceBusQueue', properties:{resourceId:queue} },
  });
  const env = resource(2, 'App/managedEnvironments', 'environnement', {});
  const identity = resource(2, 'ManagedIdentity/userAssignedIdentities', 'identite-traitement', {});
  resource(2, 'ContainerRegistry/registries', 'imagesapp', {loginServer:'imagesapp.example.invalid'});
  resource(2, 'App/containerApps', 'consommateur', {
    environmentId:env, configuration:{registries:[{ server:'imagesapp.example.invalid', identity }]},
  }, { identity:{type:'UserAssigned',userAssignedIdentities:{ [identity]:{} }} });
  // There is no ARM reference from the app to the queue. The two components must remain separate.
  return data;
}
