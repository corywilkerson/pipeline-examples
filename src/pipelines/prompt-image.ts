import { map, pipe, useModel } from "../sdk";
import { extractText, saveImage } from "./shared";
import type { Env } from "../types";

export type PromptImageInput = {
  prompt: string;
  style?: string;
};

const PROMPT_MODEL = "@cf/meta/llama-3.1-8b-instruct";
const IMAGE_MODEL = "@cf/black-forest-labs/flux-1-schnell";

export const promptImagePipeline = pipe<Env, PromptImageInput>("prompt-image", [
  map("promptRequest", (ctx) => {
    const style = ctx.input.style || "editorial illustration";
    return `Rewrite this as a concise text-to-image prompt in a ${style} style: ${ctx.input.prompt}`;
  }, {
    status: "preparing_prompt",
  }),

  useModel("enhancedPrompt", PROMPT_MODEL, (ctx) => ({
    prompt: ctx.get<string>("promptRequest"),
  }), {
    status: "enhancing_prompt",
    as: extractText,
  }),

  useModel("image", IMAGE_MODEL, (ctx) => ({
    prompt: ctx.get<string>("enhancedPrompt"),
  }), {
    status: "generating_image",
    as: saveImage("image"),
  }),

  map("final", (ctx) => ({
    prompt: ctx.input.prompt,
    enhancedPrompt: ctx.get<string>("enhancedPrompt"),
    imageUrl: ctx.get<string>("image"),
  }), {
    status: "packaging_output",
  }),
], {
  publicOutput: (job) => job.outputs.final,
});
