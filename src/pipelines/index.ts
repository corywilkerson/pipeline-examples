import { imageCaptionRewritePipeline } from "./image-caption-rewrite";
import { promptImageVariationPipeline } from "./prompt-image-variation";
import { promptImagePipeline } from "./prompt-image";
import { slowEndpointPipeline } from "./slow-endpoint";
import { textStructuredSummaryPipeline } from "./text-structured-summary";
import type { Pipeline, PipelineJob } from "../sdk";
import type { Env } from "../types";

export const defaultPipelineId = promptImagePipeline.id;

const pipelines = [
  promptImagePipeline,
  imageCaptionRewritePipeline,
  promptImageVariationPipeline,
  textStructuredSummaryPipeline,
  slowEndpointPipeline,
] as Array<Pipeline<Env, unknown>>;

const registry = Object.fromEntries(pipelines.map((pipeline) => [pipeline.id, pipeline]));

export function getPipeline(id: string): Pipeline<Env, unknown> | undefined {
  return registry[id];
}

export function listPipelines(): string[] {
  return pipelines.map((pipeline) => pipeline.id).sort();
}

export function publicOutput(pipeline: Pipeline<Env, unknown>, job: PipelineJob<unknown>): unknown {
  if (pipeline.publicOutput) return pipeline.publicOutput(job);
  const finalStep = pipeline.steps.at(-1);
  return finalStep ? job.outputs[finalStep.id] : undefined;
}
