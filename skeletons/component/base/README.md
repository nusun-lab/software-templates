# ${{ values.componentName }}

${{ values.description }}

| Attribute | Value |
| --- | --- |
| System | `${{ values.systemRef }}` |
| Implementation profile | `${{ values.implementationProfile }}` |
| Approved build profile | `${{ values.buildProfile }}` |
| Build service | Tekton/OpenShift Pipelines |
| Schema Registry API | `${{ values.schemaRegistryApiUrl }}` |

This repository owns implementation source and developer tooling. Runtime and build desired state
live under this Component in the parent System repository. Tekton clones this public repository
without a Git write credential.

## After Creation

1. Review and merge the Component pull request in the parent System repository.
2. Wait for the Component environment, runtime, and initial build to become healthy.
3. Confirm that the `git-<full-commit-sha>` image exists before creating a human release.

{%- if values.implementationProfile == 'quarkus-camel-openapi' and values.provided_api %}

## Implement the provided API

Keep the OpenAPI binding in `ApiRoute`. In `pom.xml`, the Apicurio execution
`download-openapi-contracts` downloads the pinned version during `initialize`.
Maven copies the result onto the classpath through `build/resources`. Keep this
generated file out of Git. After `mvn process-resources`, compare
`target/classes/${{ values.provided_api.contract_file }}` with
`target/generated-resources/openapi/${{ values.provided_api.contract_file }}` for the exact
`operationId` of each operation. For example, implement `getItem` with a route that starts
at `from("direct:getItem")`. Missing operations still return mock responses. Verify writes
by reading back state and testing a rejected request.

Adding a second mapping with `rest().get(...)` can make contract paths return 404.
For an extra browser page, a separate `from("platform-http:/?httpMethodRestrict=GET")`
route can serve HTML. Give extra HTTP routes distinct early startup orders such as
`.startupOrder(1)` and check both the page and the API after a cold start.
In a Quarkus test, inject `@TestHTTPResource URI base` and use `base.resolve("/")`.
Appending a slash to the test URL can send `//` instead. In browser tests, wait for
the specific response and the corresponding rendered state after each action.
For a list filtered by status, a successful update may remove the item from view.
Select the new status and find the item again by ID after the page renders.
{%- if values.consumed_apis | length > 0 %}

Check each [consumed API](#consumed-apis) host against the actual provider Service and port.
An API and its provider can have different names. Verify DNS and network access from the
running client. The build pod has no sibling service on localhost. Start a test fixture
on a free port in the test suite and run `mvn -B clean verify` before testing live calls.

### Isolate the consumed service in tests

For a local HTTP example, add `PeerFixture.java` in your test package. Register it on
the relevant `@QuarkusTest` with
`@io.quarkus.test.common.QuarkusTestResource(value = PeerFixture.class, restrictToAnnotatedClass = true)`.
The resource starts before application configuration is read. It overrides only the
first consumed host. Replace the probe with responses from the pinned contract.

```java
import com.sun.net.httpserver.HttpServer;
import io.quarkus.test.common.QuarkusTestResourceLifecycleManager;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.InetSocketAddress;
import java.util.Map;

public class PeerFixture implements QuarkusTestResourceLifecycleManager {
    private HttpServer server;

    public Map<String, String> start() {
        try {
            server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        server.createContext("/probe", request -> {
            try (request) {
                request.sendResponseHeaders(204, -1);
            }
        });
        server.start();
        return Map.of("openapi.client.${{ values.consumed_apis[0].alias }}.host",
                "http://127.0.0.1:" + server.getAddress().getPort());
    }

    public void stop() {
        if (server != null) server.stop(0);
    }
}
```

Use unique data per test or reset fixture state before each case. A successful probe
only checks fixture wiring. Exercise your own endpoint and assert the downstream
request and its effect, including the response to a rejected write.
{%- endif %}
{%- endif %}

## Release and Promotion

```text
push to main
    -> build git-<full-sha>

push vX.Y.Z tag
    -> attach the human release tag to the existing image digest

Promote Component in Developer Hub
    -> update the desired release in the next environment
```

Create a release by tagging a commit that has already built successfully:

```bash
git tag -a v1.7.3 <commit> -m "Release v1.7.3"
git push origin v1.7.3
```

Creating the Git tag does not rebuild the Component. Release materialization resolves the
commit's existing `git-<full-sha>` image and adds the human tag to that digest. It is asynchronous;
wait for the tag to appear in Quay.

Creating a release does not promote an environment. After materialization succeeds, run
**Promote Component** in Developer Hub. That workflow opens a pull request to update
`components/${{ values.componentName }}/releases/<environment>.yaml` in the parent System
repository. Merging it selects the release for the next environment and starts target-local image
promotion. To roll back, select an older release through the same workflow.

The shared release guard permits an absent human tag or one already resolving to the same digest;
it rejects attempts to move an existing tag to a different artifact.

## Local Development

Use the checked-in implementation tooling so local and pipeline builds share project configuration.
Java profiles provide the Maven wrapper (`./mvnw test`); the Node.js profile uses reproducible npm
commands (`npm ci && npm test`). The `.devfile.yaml` provides the matching editor and workspace
entrypoint.

{%- if values.implementationProfile == 'nodejs-openapi' %}
The Node.js service uses Express and `openapi-backend` for HTTP routing and contract validation,
`openapi-client-axios` for generated typed consumers, `openapicmd` for TypeScript type generation,
and the built-in `node:test` runner. `npm test` generates contracts and types, compiles the project,
and runs the compiled tests.
{%- endif %}

## Runtime Configuration

Runtime configuration is owned in the parent System repository:

| Path | Purpose |
| --- | --- |
| `components/${{ values.componentName }}/values.yaml` | Build and shared Component intent |
| `components/${{ values.componentName }}/environments/<environment>.yaml` | Replicas, Route, health checks, resources, environment variables, and Secrets |
| `components/${{ values.componentName }}/releases/<environment>.yaml` | Selected image tag only |

Keep runtime configuration out of release files so promotion and rollback change only the
artifact selection.

## API Dependencies

The generated build configuration records each selected contract and downloads it from the Schema
Registry. Match each selected version to its own group and artifact.

| Selection | Build behavior |
| --- | --- |
| `latest` | Follows the latest available Registry publication |
| Human release tag | Downloads the matching immutable Registry version |
| Exact Git SHA | Downloads the matching immutable commit publication |

`latest` can change a generated model without a Component source change. Prefer a release or SHA
for repeatable builds. Missing Registry artifacts fail the build without falling back to Git or
catalog content.

{%- if values.implementationProfile == 'nodejs-openapi' %}
Node.js builds download contracts into `contracts/`. `openapicmd` generates the provided API's
server types and each consumed API's client types under `src/generated/`; generated typed client
factories live in `src/generated/clients.ts`.
{%- else %}
Java builds download contracts during Maven `initialize` and write them under
`target/generated-resources/openapi`. In the Maven download configuration a floating
`latest` selection omits the artifact’s `<version>` element.
{%- endif %}

{%- if values.provided_api %}
## Provided API

| Attribute | Value |
| --- | --- |
| Catalog reference | `${{ values.provided_api.ref }}` |
| Registry group | `${{ values.provided_api.registry_group_id }}` |
| Registry artifact | `${{ values.provided_api.registry_artifact_id }}` |
| Selected version | `${{ values.provided_api.version }}` |
{%- if values.implementationProfile == 'nodejs-openapi' %}
| Local contract | `contracts/provided-api.yaml` |
| Generated types | `src/generated/provided-api.d.ts` |
{%- else %}
| Local contract | `target/generated-resources/openapi/${{ values.provided_api.contract_file }}` |
{%- endif %}
{%- endif %}

## Consumed APIs

{%- if values.consumed_apis | length > 0 %}
{%- for api in values.consumed_apis %}
### `${{ api.ref }}`

| Attribute | Value |
| --- | --- |
| Registry group | `${{ api.registry_group_id }}` |
| Registry artifact | `${{ api.registry_artifact_id }}` |
| Selected version | `${{ api.version }}` |
{%- if values.implementationProfile == 'nodejs-openapi' %}
| Local contract | `contracts/${{ api.alias }}.yaml` |
| Generated client types | `src/generated/clients/${{ api.alias }}.d.ts` |
| Runtime URL override | `OPENAPI_CLIENT_${{ api.alias | upper | replace('-', '_') }}_URL` |
| Generated default URL | `http://${{ api.name }}:8080` |
{%- else %}
| Local contract | `target/generated-resources/openapi/${{ api.contract_file }}` |
| Default host property | `openapi.client.${{ api.alias }}.host=http://${{ api.name }}:8080` |
{%- endif %}

{%- if values.implementationProfile != 'nodejs-openapi' %}
{%- if api.operations | length > 0 %}
Generated operation entry points:

{%- for operation in api.operations %}
- `${{ operation.method | upper }} ${{ operation.path }}` routes to
  `direct:${{ api.alias }}.${{ operation.operation_id }}`
{%- endfor %}
{%- else %}
No operation-specific routes were generated. Use the contract's operation IDs when adding routes.
{%- endif %}
{%- endif %}

{%- endfor %}
{%- else %}
This Component does not currently consume an API.
{%- endif %}

Cross-System contract consumption is supported in v1. Runtime endpoint resolution is owned by
environment configuration and may override the generated default shown above. CF-IDP does not
automatically discover runtime endpoints from catalog or contract metadata.
