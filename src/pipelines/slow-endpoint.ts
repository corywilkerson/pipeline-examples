import { map, pipe } from "../sdk";
import type { Env } from "../types";

export type SlowEndpointInput = {
  message: string;
};

export const slowEndpointPipeline = pipe<Env, SlowEndpointInput>("slow-endpoint", [
  map("start", (ctx) => ({
    externalJobId: crypto.randomUUID(),
    message: ctx.input.message,
  }), {
    status: "starting_external_work",
  }),

  map("result", (ctx) => ({
    externalJobId: ctx.get<{ externalJobId: string }>("start").externalJobId,
    result: `Pretend this came back from a slow endpoint: ${ctx.input.message}`,
  }), {
    status: "finishing_external_work",
  }),
], {
  publicOutput: (job) => job.outputs.result,
});
