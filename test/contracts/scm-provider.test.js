const fs = require('node:fs');
const path = require('node:path');
const nunjucks = require('nunjucks');
const YAML = require('yaml');
const {repositoryRoot} = require('../helpers/paths');

const engine = new nunjucks.Environment(null, {
  autoescape: false,
  tags: {variableStart: '${{', variableEnd: '}}'},
});
const read = file => fs.readFileSync(path.join(repositoryRoot, file), 'utf8');

test.each([undefined, 'github', 'gitea'])('SCM selection for %s', provider => {
  const domain = YAML.parse(read('templates/domain/template.yaml')).spec.steps;
  const host = provider === 'gitea' ? 'gitea.example' : 'github.com';
  const platform = provider ? {tenantScm: {provider, host}} : {};
  const steps = {
    fetchTarget: {output: {entity: {spec: {platform}}}},
    fetchDomain: {output: {entity: {metadata: {annotations: {
      'contract-first-idp.github.io/scm-provider': provider,
    }}}}},
  };
  const render = text => engine.renderString(text, {steps});
  expect(render(domain.find(s => s.id === 'publish').input.repoUrl).split('?')[0]).toBe(host);
  expect(render(domain.find(s => s.id === 'applicationSetWebhook').if)).toBe(String(provider !== 'gitea'));

  for (const kind of ['api', 'component']) {
    const template = YAML.parse(read('templates/' + kind + '/template.yaml'));
    const hook = template.spec.steps.find(s => s.id === 'webhook');
    expect(render(hook.input.events).split(',')).toEqual(provider === 'gitea' ? ['push', 'create'] : ['push']);
    const system = template.spec.steps.find(s => s.input?.targetPath?.startsWith('system-pr/'));
    const scmProvider = render(system.input.values.scmProvider);
    expect(scmProvider).toBe(provider || 'github');
    const file = kind === 'api' ? 'api/system-repo/values.yaml' : 'component/system-repo/base/values.yaml';
    const values = YAML.parse(engine.renderString(read('skeletons/' + file), {values: {scmProvider}}));
    const build = kind === 'api' ? values : values.build;
    expect(build.webhook?.releaseEvent).toBe(provider === 'gitea' ? 'create' : undefined);
  }
});
