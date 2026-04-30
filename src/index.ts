import { DurableObject } from "cloudflare:workers";

import { defaultPipelineId, getPipeline, listPipelines, publicOutput } from "./pipelines";
import { runPipeline } from "./sdk";
import type { Env, StartPredictionBody, StoredPrediction } from "./types";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      return await route(request, env);
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : String(error) }, 500);
    }
  },
};

export class PredictionObject extends DurableObject<Env> {
  private running = false;

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "POST" && url.pathname === "/start") {
      return this.start(await request.json() as StartPredictionBody);
    }

    if (request.method === "GET" && url.pathname === "/status") {
      const job = await this.getJob();
      if (!job) return json({ error: "prediction not found" }, 404);
      this.ensureRunning(job);
      return json(publicPrediction(job));
    }

    return json({ error: "not found" }, 404);
  }

  private async start(body: StartPredictionBody): Promise<Response> {
    const existing = await this.getJob();
    if (existing) return json(publicPrediction(existing), 200);

    const now = new Date().toISOString();
    const job: StoredPrediction = {
      id: body.id,
      pipelineId: body.pipelineId,
      baseUrl: body.baseUrl,
      input: body.input,
      status: "queued",
      createdAt: now,
      updatedAt: now,
      outputs: {},
    };

    await this.saveJob(job);
    this.ensureRunning(job);
    return json(publicPrediction(job), 202);
  }

  private ensureRunning(job: StoredPrediction) {
    if (this.running || job.status === "complete" || job.status === "failed") return;
    this.ctx.waitUntil(this.run(job));
  }

  private async run(job: StoredPrediction) {
    this.running = true;

    try {
      const pipeline = getPipeline(job.pipelineId);
      if (!pipeline) throw new Error(`unknown pipeline: ${job.pipelineId}`);
      await runPipeline(pipeline, job, this.env, (nextJob) => this.saveJob({ ...nextJob, pipelineId: job.pipelineId }));
    } catch (error) {
      job.status = "failed";
      job.error = error instanceof Error ? error.message : String(error);
      await this.saveJob(job);
    } finally {
      this.running = false;
    }
  }

  private async getJob(): Promise<StoredPrediction | undefined> {
    return this.ctx.storage.get<StoredPrediction>("job");
  }

  private async saveJob(job: StoredPrediction) {
    job.updatedAt = new Date().toISOString();
    await this.ctx.storage.put("job", job);
  }
}

async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);

  if (request.method === "GET" && url.pathname === "/") {
    return json({ ok: true, pipelines: listPipelines() });
  }

  if (request.method === "POST" && url.pathname === "/predictions") {
    const payload = await request.json() as Record<string, unknown>;
    const pipelineId = typeof payload.pipeline === "string" ? payload.pipeline : defaultPipelineId;
    if (!getPipeline(pipelineId)) return json({ error: `unknown pipeline: ${pipelineId}`, pipelines: listPipelines() }, 404);

    const id = crypto.randomUUID();
    const body: StartPredictionBody = {
      id,
      pipelineId,
      baseUrl: url.origin,
      input: payload.input && typeof payload.input === "object" ? payload.input : omitPipeline(payload),
    };

    await predictionStub(env, id).fetch("https://prediction/start", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

    return json({ id, pipelineId, statusUrl: `${url.origin}/predictions/${id}` }, 202);
  }

  const predictionId = url.pathname.match(/^\/predictions\/([^/]+)$/)?.[1];
  if (request.method === "GET" && predictionId) {
    return predictionStub(env, predictionId).fetch("https://prediction/status");
  }

  if ((request.method === "GET" || request.method === "HEAD") && url.pathname.startsWith("/artifacts/")) {
    return serveArtifact(request, env);
  }

  return json({ error: "not found" }, 404);
}

function predictionStub(env: Env, id: string): DurableObjectStub {
  return env.PREDICTIONS.get(env.PREDICTIONS.idFromName(id));
}

function publicPrediction(job: StoredPrediction) {
  const pipeline = getPipeline(job.pipelineId);
  return {
    id: job.id,
    pipelineId: job.pipelineId,
    status: job.status,
    error: job.error,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    output: pipeline ? publicOutput(pipeline, job) : undefined,
  };
}

async function serveArtifact(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const key = decodeURIComponent(url.pathname.slice("/artifacts/".length));
  const object = await env.ARTIFACTS.get(key);
  if (!object) return json({ error: "artifact not found" }, 404);

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("etag", object.httpEtag);
  return new Response(request.method === "HEAD" ? null : object.body, { headers });
}

function omitPipeline(payload: Record<string, unknown>): Record<string, unknown> {
  const input = { ...payload };
  delete input.pipeline;
  return input;
}

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value, null, 2), {
    status,
    headers: { "content-type": "application/json" },
  });
}
