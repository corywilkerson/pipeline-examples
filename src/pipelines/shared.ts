import type { PipelineContext } from "../sdk";
import type { Env } from "../types";

export function extractText(result: unknown): string {
  if (typeof result === "string") return result.trim();
  if (!result || typeof result !== "object") return "";

  const object = result as Record<string, unknown>;
  if (typeof object.response === "string") return object.response.trim();
  if (typeof object.text === "string") return object.text.trim();
  return JSON.stringify(result);
}

export function saveImage(label: string) {
  return async (result: unknown, ctx: PipelineContext<Env, unknown>): Promise<string> => {
    const bytes = await imageBytes(result);
    const key = `predictions/${ctx.job.id}/${label}.png`;
    await ctx.env.ARTIFACTS.put(key, bytes, {
      httpMetadata: { contentType: "image/png" },
    });
    return ctx.artifact(key);
  };
}

async function imageBytes(result: unknown): Promise<ArrayBuffer | Uint8Array> {
  if (result instanceof Response) return result.arrayBuffer();
  if (result instanceof ArrayBuffer) return result;
  if (result instanceof Uint8Array) return result;

  const base64 = findBase64(result);
  if (!base64) throw new Error("image model did not return image bytes");
  return decodeBase64(base64);
}

function findBase64(value: unknown): string | undefined {
  if (!value || typeof value !== "object") return undefined;
  const object = value as Record<string, unknown>;

  for (const key of ["image", "base64", "b64_json"]) {
    if (typeof object[key] === "string") return object[key] as string;
  }

  for (const nested of Object.values(object)) {
    const result = findBase64(nested);
    if (result) return result;
  }

  return undefined;
}

function decodeBase64(value: string): Uint8Array {
  const clean = value.includes(",") ? value.slice(value.indexOf(",") + 1) : value;
  const binary = atob(clean.replace(/\s/g, ""));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}
