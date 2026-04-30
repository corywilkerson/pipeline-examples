import { map, pipe, useModel } from "../sdk";
import { extractText } from "./shared";
import type { Env } from "../types";

export type ImageCaptionRewriteInput = {
  imageUrl: string;
  style?: string;
};

const VISION_MODEL = "@cf/llava-hf/llava-1.5-7b-hf";
const TEXT_MODEL = "@cf/meta/llama-3.1-8b-instruct";

export const imageCaptionRewritePipeline = pipe<Env, ImageCaptionRewriteInput>("image-caption-rewrite", [
  useModel("caption", VISION_MODEL, (ctx) => ({
    image: ctx.input.imageUrl,
    prompt: "Describe this image in one detailed sentence.",
  }), {
    status: "captioning_image",
    as: extractText,
  }),

  map("rewritePrompt", (ctx) => {
    const style = ctx.input.style || "museum label";
    return `Rewrite this image caption as a ${style}: ${ctx.get<string>("caption")}`;
  }, {
    status: "preparing_rewrite",
  }),

  useModel("rewrite", TEXT_MODEL, (ctx) => ({
    prompt: ctx.get<string>("rewritePrompt"),
  }), {
    status: "rewriting_caption",
    as: extractText,
  }),

  map("final", (ctx) => ({
    caption: ctx.get<string>("caption"),
    rewrite: ctx.get<string>("rewrite"),
  })),
], {
  publicOutput: (job) => job.outputs.final,
});
