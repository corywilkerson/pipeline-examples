import { map, pipe, useModel } from "../sdk";
import { extractText } from "./shared";
import type { Env } from "../types";

export type TextStructuredSummaryInput = {
  text: string;
};

const TEXT_MODEL = "@cf/meta/llama-3.1-8b-instruct";

export const textStructuredSummaryPipeline = pipe<Env, TextStructuredSummaryInput>("text-structured-summary", [
  useModel("structuredText", TEXT_MODEL, (ctx) => ({
    prompt: `Extract JSON with keys title, subjects, mood, and key_points from this text. Return only JSON. Text: ${ctx.input.text}`,
  }), {
    status: "extracting_structure",
    as: extractText,
  }),

  map("structured", (ctx) => parseJsonObject(ctx.get<string>("structuredText")), {
    status: "validating_structure",
  }),

  useModel("summary", TEXT_MODEL, (ctx) => ({
    prompt: `Summarize this structured data in three bullets: ${JSON.stringify(ctx.get("structured"))}`,
  }), {
    status: "summarizing",
    as: extractText,
  }),

  map("final", (ctx) => ({
    structured: ctx.get("structured"),
    summary: ctx.get<string>("summary"),
  })),
], {
  publicOutput: (job) => job.outputs.final,
});

function parseJsonObject(text: string): Record<string, unknown> {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("model did not return a JSON object");
  return JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
}
