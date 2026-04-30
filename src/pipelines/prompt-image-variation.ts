import { map, pipe, useModel } from "../sdk";
import { extractText, saveImage } from "./shared";
import type { Env } from "../types";

export type PromptImageVariationInput = {
  prompt: string;
  variation: string;
};

const TEXT_MODEL = "@cf/meta/llama-3.1-8b-instruct";
const IMAGE_MODEL = "@cf/black-forest-labs/flux-1-schnell";

export const promptImageVariationPipeline = pipe<Env, PromptImageVariationInput>("prompt-image-variation", [
  useModel("basePrompt", TEXT_MODEL, (ctx) => ({
    prompt: `Turn this idea into a clean image prompt: ${ctx.input.prompt}`,
  }), {
    status: "writing_base_prompt",
    as: extractText,
  }),

  useModel("baseImage", IMAGE_MODEL, (ctx) => ({
    prompt: ctx.get<string>("basePrompt"),
  }), {
    status: "generating_base_image",
    as: saveImage("base-image"),
  }),

  map("variationPrompt", (ctx) => `${ctx.get<string>("basePrompt")} Variation: ${ctx.input.variation}.`),

  useModel("variationImage", IMAGE_MODEL, (ctx) => ({
    prompt: ctx.get<string>("variationPrompt"),
  }), {
    status: "generating_variation",
    as: saveImage("variation-image"),
  }),

  map("final", (ctx) => ({
    basePrompt: ctx.get<string>("basePrompt"),
    baseImageUrl: ctx.get<string>("baseImage"),
    variationPrompt: ctx.get<string>("variationPrompt"),
    variationImageUrl: ctx.get<string>("variationImage"),
  })),
], {
  publicOutput: (job) => job.outputs.final,
});
