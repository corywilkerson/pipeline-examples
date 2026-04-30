# Pipeline Examples

Agent-friendly starter kit for building multi-step AI pipelines on Cloudflare Workers. Each prediction runs inside a Durable Object, giving you automatic state persistence, fault tolerance, and long-running execution for AI workflows.

## How It Works

### The Core Idea

A **pipeline** is an ordered list of transformation steps. A **prediction** is a single Durable Object that executes those steps sequentially, persisting outputs after each one.

```
POST /predictions
{ "pipeline": "prompt-image", "input": { "prompt": "..." } }
       │
       ▼
Worker creates Prediction Durable Object (by unique ID)
Returns immediately: { id, statusUrl }
       │
       ▼
PredictionObject Durable Object
- State persisted to SQLite-backed storage
- Steps execute sequentially via ctx.waitUntil()
- Status updates after each step completion
       │
       ▼
Poll GET /predictions/{id}
Returns: { status, output, error, ... }
```

### Durable Object Implementation

The `PredictionObject` class in `src/index.ts` is the heart of the system:

**State Persistence**
- Each prediction gets its own Durable Object instance (identified by UUID)
- State is stored in SQLite-backed Durable Object storage via `this.ctx.storage.put("job", job)`
- Job state includes: `id`, `pipelineId`, `input`, `outputs`, `status`, timestamps

**Execution Model**

```typescript
// When a prediction starts, ensureRunning() is called
private ensureRunning(job: StoredPrediction) {
  if (this.running || job.status === "complete" || job.status === "failed") return;
  // ctx.waitUntil allows the DO to continue processing after returning HTTP response
  this.ctx.waitUntil(this.run(job));
}

// The run loop executes each pipeline step sequentially
private async run(job: StoredPrediction) {
  this.running = true;
  try {
    const pipeline = getPipeline(job.pipelineId);
    // runPipeline executes steps, saving after each one
    await runPipeline(pipeline, job, this.env, (nextJob) => this.saveJob(nextJob));
  } catch (error) {
    job.status = "failed";
    job.error = error instanceof Error ? error.message : String(error);
    await this.saveJob(job);
  } finally {
    this.running = false;
  }
}
```

**Key characteristics:**
- **Durable**: State survives crashes, redeploys, and network issues
- **Resumable**: If a DO hibernates mid-pipeline, it resumes from the last saved step
- **Atomic**: Each step output is persisted before the next begins
- **Concurrent-safe**: The `running` flag prevents duplicate execution

### Managing Long-Running Predictions

AI model calls (especially image generation) can take 10-30 seconds. The architecture handles this via:

1. **Async execution via `ctx.waitUntil()`**: The HTTP response returns immediately (202 Accepted) while processing continues in the background

2. **Polling-based status checking**: Clients poll the status endpoint to check progress:
   ```bash
   curl http://localhost:8787/predictions/{id}
   # Returns: { "status": "generating_image", ... }
   ```

3. **Step-by-step persistence**: After each step completes, outputs are saved to Durable Object storage:
   ```typescript
   // From sdk.ts
   for (const step of pipeline.steps) {
     // Skip already completed steps (resumable)
     if (Object.prototype.hasOwnProperty.call(job.outputs, step.id)) continue;

     job.status = step.status || step.id;
     await save(job);  // Persist status update

     const value = await step.run(contextFor(env, job));
     job.outputs[step.id] = value;
     await save(job);  // Persist output before next step
   }
   ```

4. **Idempotency**: If a prediction is requested again with the same ID, the existing job is returned (no duplicate work)

## SDK

Three core functions for building pipelines:

### `pipe(name, steps, options)`

Defines a named pipeline with an ordered array of steps.

```typescript
export const myPipeline = pipe<Env, MyInput>("my-pipeline", [
  // ... steps
], {
  publicOutput: (job) => job.outputs.final,  // What clients see when polling
});
```

### `map(id, fn, options)`

Local transformation step. Runs synchronously in the Worker. Use for input prep, validation, or reshaping outputs.

```typescript
map("preparedInput", (ctx) => ({
  prompt: ctx.input.prompt.trim(),
}), {
  status: "preparing",  // Custom status shown to clients
})
```

### `useModel(id, model, inputFn, options)`

Calls a Cloudflare AI model. The model response is the step output.

```typescript
useModel("enhancedPrompt", "@cf/meta/llama-3.1-8b-instruct", (ctx) => ({
  prompt: ctx.get<string>("preparedInput"),
}), {
  status: "enhancing_prompt",
  as: extractText,  // Optional: transform model output
})
```

**Context methods available in all steps:**
- `ctx.input` - The original prediction input
- `ctx.get<T>(stepId)` - Get output from a prior step (type-safe)
- `ctx.artifact(key)` - Generate a URL for R2-stored artifacts

## Pipeline Examples

Five example pipelines in `src/pipelines/`:

| Pipeline | Description | Steps |
|----------|-------------|-------|
| `prompt-image` | Prompt enhancement → text-to-image | 4 steps: prepare → enhance → generate → package |
| `image-caption-rewrite` | Caption an image, then rewrite it | 3 steps: caption → rewrite → package |
| `prompt-image-variation` | Generate, then create a variation | 5 steps: enhance → generate1 → vary → generate2 → package |
| `text-structured-summary` | Extract JSON, validate, summarize | 4 steps: extract → validate → summarize → package |
| `slow-endpoint` | Placeholder for external slow work | 2 steps: start → wait |

Request examples in `examples/`:

```bash
curl -X POST http://localhost:8787/predictions \
  -H 'content-type: application/json' \
  -d @examples/prompt-image.json
```

## Quick Start

### Prerequisites

- Node.js 18+
- Cloudflare account (for deployment)
- Wrangler CLI authenticated: `npx wrangler login`

### Local Development

```bash
# Install dependencies
npm install

# Create R2 bucket for artifacts (one-time)
wrangler r2 bucket create pipeline-example-artifacts

# Start dev server
npm run dev
```

### Create a Prediction

```bash
# Start a prediction
curl -X POST http://localhost:8787/predictions \
  -H 'content-type: application/json' \
  -d @examples/prompt-image.json

# Response: { "id": "...", "statusUrl": "http://localhost:8787/predictions/..." }

# Poll until complete
curl http://localhost:8787/predictions/{id}
```

### Deploy

```bash
npm run deploy
```

## Project Structure

```
.
├── src/
│   ├── index.ts           # Worker entry + PredictionObject Durable Object
│   ├── sdk.ts             # Pipeline SDK (pipe, map, useModel)
│   ├── types.ts           # TypeScript types
│   └── pipelines/
│       ├── index.ts       # Pipeline registry
│       ├── shared.ts      # Helpers (extractText, saveImage)
│       ├── prompt-image.ts
│       ├── image-caption-rewrite.ts
│       ├── prompt-image-variation.ts
│       ├── text-structured-summary.ts
│       └── slow-endpoint.ts
├── examples/              # Example request JSON files
├── wrangler.jsonc         # Cloudflare Workers configuration
└── package.json
```

## For Agents

Read `AGENTS.md` for agent-specific guidance on extending this project.

Basic pattern for adding a pipeline:

1. Create `src/pipelines/<name>.ts`
2. Export a pipeline with `pipe<Env, Input>("<name>", [...])`
3. Use `map` for local transforms, `useModel` for AI calls
4. Save binary outputs to R2 with helpers from `src/pipelines/shared.ts`
5. Add the pipeline to `src/pipelines/index.ts`
6. Add an example request body in `examples/<name>.json`
7. Run `npm run typecheck` and `npm run dry-run`

## License

MIT
