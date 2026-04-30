# Agent Guide

This repo is meant to be easy for coding agents to extend.

## Add A Pipeline

1. Create `src/pipelines/<name>.ts`.
2. Export a pipeline with `pipe<Env, Input>("<name>", [...])`.
3. Use `map` for local transforms.
4. Use `useModel` for AI model calls.
5. Save binary outputs to R2 with helpers from `src/pipelines/shared.ts` or a small local helper.
6. Add the pipeline to `src/pipelines/index.ts`.
7. Add an example request body in `examples/<name>.json`.
8. Run `npm run typecheck` and `npm run dry-run`.

## Pattern

```ts
export const myPipeline = pipe<Env, MyInput>("my-pipeline", [
  map("preparedInput", (ctx) => ({ prompt: ctx.input.prompt.trim() })),
  useModel("modelOutput", "@cf/some/model", (ctx) => ctx.get("preparedInput")),
  map("final", (ctx) => ({ output: ctx.get("modelOutput") })),
], {
  publicOutput: (job) => job.outputs.final,
});
```

## Rules

- Keep pipeline files focused on data flow.
- Do not edit Durable Object runtime code unless the framework itself needs to change.
- Prefer adding small helpers to `src/pipelines/shared.ts` over duplicating parsing/storage code.
- Public API output should come from `publicOutput`, not raw intermediate provider responses.
