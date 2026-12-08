# AI tracing

Every model call in Curio goes through one seam:
`packages/core/src/platform/observability.ts`. It re-exports the Vercel AI SDK
functions wrapped by Neatlogs, so a call site imports `generateText` from there
instead of from `"ai"`. A caller does not change shape; the call also records a
span tree.

```mermaid
flowchart LR
    A["agent · ingest · plan · topics · suggestions · lists"] --> B["platform/observability.ts"]
    B --> C["wrapAISDK(ai)"]
    C --> D["Neatlogs · project Sourav's project"]
    E["API bootstrap"] --> B
    F["CLI / MCP bootstrap"] --> B
```

## Lifecycle

| Process | Starts | Ends |
| :--- | :--- | :--- |
| API (`apps/api`) | `apps/api/src/bootstrap.ts`, before the app graph loads (`await initTraces("curio-api")`) | `closeWithGrace` in `server.ts`, after the server closes |
| CLI / stdio MCP (`packages/core/src/surfaces`) | `surfaces/bootstrap.ts` (`await initTraces("curio-cli")`) | `main().finally(...)` for a command; SIGINT/SIGTERM for `--watch` and `mcp` |
| Web (`apps/web`) | none: it proxies `/api/v1` to the API and makes no model calls | n/a |

`NEATLOGS_API_KEY` unset is a no-op: the API and CLI run without an account.
Tracing failures are caught and never change an answer.

`flushTraces()` starts after an agent response and is deliberately not awaited:
a slow exporter must never delay the stream's finish event after the last token.
The SDK also batches on its own timer, and the process drains on shutdown. The
API flushes and shuts down on termination; a short CLI command does both in its
`finally`, so its last span is exported before the process exits.

`NEATLOGS_LOG_LEVEL` defaults to `warn` inside `initTraces`. The SDK's info line
on shutdown would otherwise land in a CLI's stdout, where a script may be
reading JSON.

Cloud Run reads the key from Secret Manager. `deploy/cloudrun/deploy-only.sh`
binds it with `--set-secrets`; it is not in `env.yaml`.

## Session and end user

`withIdentity()` binds Neatlogs context for one AI call. The ask route sets the
thread id as the session, the reader as the end user, and the feature and route
(`ask`, `POST /api/v1/ask`). Every turn in a conversation therefore shares one
session, and the dashboard can attribute runs to the reader. A plan, suggestion
or list-copy run is standalone: it gets the reader but no session id, which
would wrongly fold unrelated runs together.

## Environment

| Variable | Read by | Purpose |
| :--- | :--- | :--- |
| `NEATLOGS_API_KEY` | the app | Ingest. Unset means tracing is off. |
| `NEATLOGS_ENDPOINT` | the app | Optional EU ingest host. Omit for the managed default. |
| `NEATLOGS_TOKEN` | the readback CLI only | Service-account token for trace reads. Never read by the app. |
| `NEATLOGS_PROJECT_ID` | the readback CLI only | Project UUID. Never read by the app. |

Secrets live in `.env.local`, which is gitignored. Do not put the token in a
command argument, a log, a trace payload, or the repository.

## Per-call labels

Each capability passes `createAITelemetry({ functionId })` so the AI SDK
attaches the operation's identity to the call. The Neatlogs public projection
names the root after the AI SDK operation (`ai.generateText`,
`ai.streamText`, `ai.generateObject`, `embeddings …`); the workflow name
(`curio-api`, `curio-cli`) is the process label. Use the workflow plus the
operation to find a run.

| Capability | Trigger | `functionId` |
| :--- | :--- | :--- |
| Agent, streamed, with tools | `POST /api/v1/ask` | `curio.agent.ask` |
| Agent, one answer | `curio ask`, `curio inbox` | `curio.agent.once` |
| Describe a document | import / `curio build` | `curio.ingest.understand` |
| Embeddings | import / `curio build`, retrieval | `curio.ingest.embed` |
| Reading plan | `POST /api/v1/plan`, `curio plan`, MCP `plan` | `curio.plan.write` |
| Question chips | `GET /api/v1/suggestions` | `curio.suggestions.questions`, `curio.suggestions.check` |
| Topic grouping | `curio build`, when 30+ topics recur | `curio.topics.group` |
| List title and description | `POST /api/v1/lists/suggest` | `curio.lists.copy` |

## Readback

The CLI reads traces through the Public API. It needs `NEATLOGS_TOKEN` and the
project UUID, and must not see the app's ingest key in the child process.

```bash
set -a; . ./.env.local; set +a
export NEATLOGS_CLI="neatlogs --host https://app.neatlogs.com --credential-source token --project $NEATLOGS_PROJECT_ID"
env -u NEATLOGS_API_KEY $NEATLOGS_CLI whoami --json
env -u NEATLOGS_API_KEY $NEATLOGS_CLI traces list --limit 20 --json
env -u NEATLOGS_API_KEY $NEATLOGS_CLI traces spans list <trace-id> --limit 50 --json
env -u NEATLOGS_API_KEY $NEATLOGS_CLI traces payload <trace-id> <span-id> --fields input,output,error --json
```

For a service-account token the same rules apply: `--credential-source token`,
`env -u NEATLOGS_API_KEY`, and an explicit `--project`.

## Verified runs

Captured on 2026-12-08 against project `f8bf43ae-7f6c-43b7-9f02-42ac10eb8566`
(`Sourav's project`, host `https://app.neatlogs.com`).

| Case | Trace | Evidence |
| :--- | :--- | :--- |
| API ask, stream + tool | `1b9846c5e4300a2b2a52995b611e4407` | 10 spans: WORKFLOW → CHAIN agent → steps → LLM + TOOL `search_library` → `ai.embedMany` → EMBEDDING. Root, LLM input/output and tool input/output payloads present, untruncated |
| API ask, production (revision `curio-api-00040-ctv`) | `c957e566e4070f79cec0178aa99bd215` | 7 spans, 2 LLM, 1 tool, 8572 tokens, `sessionId: thread_26`; answered `POST https://api.heycurio.app/api/v1/ask` |
| API ask, production co-reader (revision `curio-api-00044-h8r`) | `f364b61094f4d14796c23d7aacc97f6a` | 11 spans, 2 tools, `sessionId: thread_31`; answered through `https://heycurio.app/api/v1/ask` with `documentId: 135`, and the answer named the open article |
| CLI ask, one answer | `2fed958051f1c1c2e23788d0ad6996c8` | 7 spans, one tool call, 2 LLM calls |
| Describe a document | `2cbaeb96e3ac20f79e1aed1341a6223d` | WORKFLOW → CHAIN → LLM, structured output |
| Embeddings | `277feed90f0c49375b4e09b9fafa4792` | CHAIN → EMBEDDING, token usage |
| Plan, API | `4b9d9558f2725dcbdb511fc8d29f4490` | WORKFLOW → CHAIN → LLM, structured plan in the root output |
| Plan, CLI | `c704f7e52103b4df66b4cbc3b734e721` | same path, CLI process |
| Suggestions | `f8f9e08ec949ebda2696737f9ed18ce3` | questions, then `5f530b7e…` embedding and `4bb5801a…` checks |
| List copy | `668a2eeb593461676b0c3dd26f2c1275` | `generateText`, source `model` |
| Topic grouping | `0d0ad8ec78f1b7d106147d19a4531a15` | fixture with 30+ recurring topics; the current library does not reach the threshold |
| Error: `generateText` | `73aeda2a7d120aedf5be695e015de031` | `ERROR`, finalized |
| Error: `generateObject` | `73154cfc8f4414429bec419523a30176` | `ERROR`, finalized |
| Error: `streamText` | `611c250b695f6ad284e6b365c54147c3` | `ERROR`, finalized |
| Error: `embedMany` | `5aa25eae051f1f46536f719ea7e84db6` | `ERROR`, finalized; fixture with an invalid model |

The stream error was produced through the API bootstrap with an invalid model;
it is not an HTTP-route run. The topic and embedding-error cases are fixtures.
All other successes above are real application entry points.

Supporting evidence, not a substitute for the table above: the authenticated SDK
probe (`neatlogs doctor --probe`) passed locally against this project and read
back its own trace `4e3fd90f2659296d5e65866cbb8fd387`, confirming ingest,
finalization and the Public API read path.

## Adding a model call

1. Import the function from `@curio/core/platform/observability`, never `"ai"`.
2. Pass `telemetry: createAITelemetry({ functionId: "curio.<domain>.<verb>" })`.
3. Do not wrap the call in `span()`. The wrapper already owns the root span.
4. If the call is a new independent entry point, add a row to the table above.