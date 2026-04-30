import type { PipelineJob } from "./sdk";

export type Env = {
  AI: {
    run(model: string, input: Record<string, unknown>): Promise<unknown>;
  };
  ARTIFACTS: R2Bucket;
  PREDICTIONS: DurableObjectNamespace;
};

export type StartPredictionBody = {
  id: string;
  baseUrl: string;
  pipelineId: string;
  input: unknown;
};

export type StoredPrediction = PipelineJob<unknown> & {
  pipelineId: string;
};
