export type EnvWithAi = {
  AI: {
    run(model: string, input: Record<string, unknown>): Promise<unknown>;
  };
};

export type PipelineJob<Input = unknown> = {
  id: string;
  baseUrl: string;
  input: Input;
  status: string;
  createdAt: string;
  updatedAt: string;
  outputs: Record<string, unknown>;
  error?: string;
};

export type PipelineContext<Env, Input> = {
  env: Env;
  job: PipelineJob<Input>;
  input: Input;
  get<T = unknown>(stepId: string): T;
  artifact(key: string): string;
};

export type PipelineStep<Env, Input> = {
  id: string;
  status?: string;
  run(ctx: PipelineContext<Env, Input>): Promise<unknown>;
};

export type Pipeline<Env, Input> = {
  id: string;
  steps: PipelineStep<Env, Input>[];
  publicOutput?(job: PipelineJob<Input>): unknown;
};

export function pipe<Env, Input>(
  id: string,
  steps: PipelineStep<Env, Input>[],
  options: { publicOutput?(job: PipelineJob<Input>): unknown } = {}
): Pipeline<Env, Input> {
  return { id, steps, publicOutput: options.publicOutput };
}

export function map<Env, Input>(
  id: string,
  fn: (ctx: PipelineContext<Env, Input>) => Promise<unknown> | unknown,
  options: { status?: string } = {}
): PipelineStep<Env, Input> {
  return {
    id,
    status: options.status,
    run: (ctx) => Promise.resolve(fn(ctx)),
  };
}

export function useModel<Env extends EnvWithAi, Input>(
  id: string,
  model: string,
  input: (ctx: PipelineContext<Env, Input>) => Record<string, unknown>,
  options: {
    status?: string;
    as?(result: unknown, ctx: PipelineContext<Env, Input>): Promise<unknown> | unknown;
  } = {}
): PipelineStep<Env, Input> {
  return {
    id,
    status: options.status,
    async run(ctx) {
      const result = await ctx.env.AI.run(model, input(ctx));
      return options.as ? options.as(result, ctx) : result;
    },
  };
}

export async function runPipeline<Env, Input>(
  pipeline: Pipeline<Env, Input>,
  job: PipelineJob<Input>,
  env: Env,
  save: (job: PipelineJob<Input>) => Promise<void>
): Promise<PipelineJob<Input>> {
  for (const step of pipeline.steps) {
    if (Object.prototype.hasOwnProperty.call(job.outputs, step.id)) continue;

    job.status = step.status || step.id;
    await save(job);

    const value = await step.run(contextFor(env, job));
    job.outputs[step.id] = value;
    await save(job);
  }

  job.status = "complete";
  await save(job);
  return job;
}

function contextFor<Env, Input>(env: Env, job: PipelineJob<Input>): PipelineContext<Env, Input> {
  return {
    env,
    job,
    input: job.input,
    get<T = unknown>(stepId: string): T {
      if (!Object.prototype.hasOwnProperty.call(job.outputs, stepId)) {
        throw new Error(`missing output: ${stepId}`);
      }
      return job.outputs[stepId] as T;
    },
    artifact(key: string): string {
      return `${job.baseUrl}/artifacts/${key.split("/").map(encodeURIComponent).join("/")}`;
    },
  };
}
