# Bootstrap a tenant

[Back to the repository overview](../README.md)

The platform team first registers one or more Backstage `Resource` entities whose `spec.type` is
`contract-first-idp-target`. Each authoritative target publishes its runtime configuration under
`spec.platform`, including the mutable configuration repository and branch, tenant-admission path,
runtime endpoints, and immutable dependency versions. Templates consume the fetched entity directly.

For GitHub, verify that the target organization already exists, the
CF-IDP GitHub App is installed in it, and the fixed `domain-maintainers`, `domain-contributors`, and
`domain-viewers` teams exist. The templates grant those teams `maintain`, `push`, and `pull`
respectively. Create the teams before provisioning. Multiple Domains in one organization intentionally share
those role populations. Use separate organizations when independent populations are
required.

Then run **Create Tenant Domain** and provide identity, a platform target, an ordered lifecycle,
the first/build environment, and namespace suffixes.

The golden path:

1. creates and registers the portable `<domain>-domain` repository;
2. leaves its `systems/` structure empty and stores no cluster endpoint;
3. opens one append-only pull request to the selected platform repository containing only
   `tenants/<domain>/project.yaml` and `tenants/<domain>/application.yaml`.

Merge that platform pull request. The generic `tenant-admissions` Application creates the
per-Domain admission project and parent Application. That parent combines Domain policy with the
target-owned runtime values and renders the Domain chart once. One System discovery
ApplicationSet is created for every ordered environment.

The Domain repository receives push webhooks for both the Argo CD server and ApplicationSet
controller. Normal Git polling remains the recovery path.

Run **System Golden Path** next. Its activation pull request adds
`systems/<system>/environments/<build>.yaml`. Add later environment files through **Activate System
Environment**; no platform repository change is needed.
The System repository receives the same two GitOps push webhooks because its contents drive leaf
ApplicationSets.

The target reference reserves a future placement seam, but environment-level multi-cluster
placement remains unsupported.

## Verify the contract before implementing a service

For Git-based authoring, review and merge the authored `specification.yaml` in the API repository
before merging its System wiring PR. The wiring starts publication. Check the successful PipelineRun
and use the clone TaskRun's `COMMIT` to retrieve the exact version from Apicurio. Select that SHA
when scaffolding the provider. Check the generated Maven configuration against the same version.

For a Quarkus Camel provider, keep the generated OpenAPI binding in `ApiRoute`. Give each operation
a unique `operationId` before publication. For example, implement `operationId: createCart` with
`from("direct:createCart")` and a processor in the Component. The starter deliberately mocks missing
operations. If a request still returns an example, compare the case and spelling of the consumer
endpoint with the operation ID in the downloaded specification. A successful mock cannot prove a
write. Read the record back and exercise rejection paths. Check the actual status, media type and
body over HTTP, especially when the implementation handles raw JSON instead of using Camel's
default JSON binding.

## Check a partially completed scaffolding task

Use the task link or task ID in Developer Hub to inspect the failing step and its events.
A repository can exist even if the first push timed out. Before retrying, check the default
branch and generated files, catalog registration, webhook and parent pull request. A conflict
on repository creation can be a consequence of that first failure. Keep useful work and
ask the repository owner to reconcile partial resources before resubmitting. After recovery,
verify the intended System wiring and the first publication or build.

## Upgrade to 1.1.0

After release, select `v1.1.0` in the platform's template dependency and refresh
the catalog Location. Keep shared files and skeletons at that same revision.
Inspect all seven processed Templates. GitHub installations can retain existing
1.x charts and omit `tenantScm`. This release fixes branch resolution at
registration, quotes generated descriptions and documents contract publication,
API selection, generated Camel resources and tests. Existing repositories keep
their contents, webhooks and delivery settings.

For Gitea, adopt [developer-charts 1.1.0](https://github.com/contract-first-idp/developer-charts/pull/34)
first. Use an integration that can create repositories, grant existing teams,
protect branches, push content, open PRs and register hooks. Give maintainers
and contributors write access to code and pull requests, and viewers read
access. Ensure the integration can also write the platform admission PR.
Select the tenant host and provider together on the trusted target.

```yaml
spec:
  platform:
    tenantScm:
      provider: gitea
      host: git.example.org
```

For existing Gitea APIs and Components, review the System values and the
repository hooks together. Subscribe to push and create, and select the
chart's create event for tag releases. Check a main push and a disposable
release tag independently. Expect one release run per tag. Restore both
settings before rolling back to charts that only process push events.

## Select the source host

GitHub is the default. A platform using Gitea can configure `spec.platform.tenantScm.provider`
as `gitea` and set `spec.platform.tenantScm.host` on its trusted target. This requires compatible
Scaffolder actions for publication, registration, webhooks and pull requests. The provider setting
alone does not install those actions. The source templates use `publish:github`, `github:webhook`
and `publish:github:pull-request`. A Gitea installation can translate the annotated templates at
catalog ingestion and register the corresponding Gitea actions. Check the steps on the catalog
entity against the Scaffolder action list, including host mapping and action inputs. ApplicationSets poll
for changes. For release tags use charts supporting `webhook.releaseEvent` on APIs and
`build.webhook.releaseEvent` on Components. Development builds continue to use push events.

### Descriptor registration

Leave `catalogInfoPath` unset on the five publisher registrations. GitHub publishes a
`/blob/main` URL without a trailing slash. The default `/catalog-info.yaml` keeps the branch,
whereas a relative filename replaces it. The Gitea adapter must return a directory URL
ending in `/src/branch/main/` and supply `catalog-info.yaml` during catalog processing.
Check the saved location and the finalized entity on the intended branch. A task dry run
alone cannot establish which source supplies the entity.

Registration covers new repositories outside discovery. For recovery in an empty catalog,
configure discovery for each tenant organization, with the descriptor on the configured
default branch. Check the source repository and any referenced API definition before
retrying a failed registration. See the adapter's ownership rules before combining a
static location or explicit registration with discovery of the same URL.
