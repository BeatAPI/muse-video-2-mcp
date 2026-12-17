#!/usr/bin/env node
import { randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  IMAGE_ASPECT_RATIOS,
  IMAGE_FORBIDDEN_FIELDS,
  OFFICIAL_URLS,
  PRICING_SNAPSHOT,
  VIDEO_ASPECT_RATIOS,
  VIDEO_FORBIDDEN_FIELDS,
  buildCurlSnippet,
  buildImagePayload,
  buildVideoPayload,
  estimateMuseCost,
} from './pricing.js';

const BASE_URL = (process.env.BEATAPI_BASE_URL || 'https://api.beatapi.io').replace(/\/$/, '');

const server = new McpServer({ name: 'muse-video-2-mcp', version: '0.1.0' });

function ok(data: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] };
}

function requireApiKey(): string {
  const key = (process.env.BEATAPI_API_KEY || '').trim();
  if (!key) {
    throw new Error(
      `BEATAPI_API_KEY is not set. Create an API key at ${OFFICIAL_URLS.dashboard} and pass it via env BEATAPI_API_KEY.`,
    );
  }
  return key;
}

function sanitizeIdempotencyKey(value?: string): string {
  const key = (value || randomUUID()).trim();
  if (key.length === 0 || key.length > 255) {
    throw new Error('"idempotency_key" must be between 1 and 255 characters.');
  }
  return key;
}

function assertTaskId(taskId: string): string {
  const trimmed = taskId.trim();
  if (!/^task_[A-Za-z0-9]{16,64}$/.test(trimmed)) {
    throw new Error('"task_id" must be a valid BeatAPI task ID (e.g. task_7Qm2Xc9LpR4vT8sKa1Nf6YbH3eWdJ0uZ).');
  }
  return trimmed;
}

async function sleep(seconds: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, Math.max(1, seconds) * 1000));
}

async function parseJsonOrThrow(res: Response): Promise<Record<string, unknown>> {
  let payload: Record<string, unknown>;
  try {
    payload = (await res.json()) as Record<string, unknown>;
  } catch {
    throw new Error(`BeatAPI returned non-JSON HTTP ${res.status}`);
  }
  if (!res.ok) {
    const err = payload.error as { code?: string; message?: string; request_id?: string } | undefined;
    const code = err?.code || 'http_error';
    const message = err?.message || `HTTP ${res.status}`;
    const reqId = err?.request_id ? ` (request_id=${err.request_id})` : '';
    throw new Error(`BeatAPI HTTP ${res.status} ${code}: ${message}${reqId}`);
  }
  return payload;
}

async function createTask(
  endpoint: '/v1/videos/tasks' | '/v1/images/tasks',
  body: Record<string, unknown>,
  idempotencyKey?: string,
): Promise<{ task: Record<string, unknown>; idempotency_key: string; replayed: boolean }> {
  const key = requireApiKey();
  const idemKey = sanitizeIdempotencyKey(idempotencyKey);
  const rawBody = JSON.stringify(body);

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const res = await fetch(`${BASE_URL}${endpoint}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': idemKey,
      },
      body: rawBody,
      signal: AbortSignal.timeout(60_000),
      redirect: 'error',
    });
    if ((res.status === 429 || res.status === 503) && attempt < 2) {
      const retryAfter = Number(res.headers.get('retry-after') || '10');
      await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 10);
      continue;
    }
    const payload = await parseJsonOrThrow(res);
    return {
      task: (payload.data || payload) as Record<string, unknown>,
      idempotency_key: idemKey,
      replayed: res.headers.get('idempotent-replayed') === 'true',
    };
  }
  throw new Error('Exhausted retries while creating BeatAPI task.');
}

async function getTask(taskId: string): Promise<Record<string, unknown>> {
  const key = requireApiKey();
  const cleanId = assertTaskId(taskId);
  const res = await fetch(`${BASE_URL}/v1/tasks/${encodeURIComponent(cleanId)}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${key}`,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(30_000),
    redirect: 'error',
  });
  const payload = await parseJsonOrThrow(res);
  return (payload.data || payload) as Record<string, unknown>;
}

async function pollTaskUntilDone(
  taskId: string,
  defaultPollSeconds: number,
  timeoutSeconds: number,
): Promise<Record<string, unknown>> {
  const deadline = Date.now() + timeoutSeconds * 1000;
  let pollSeconds = defaultPollSeconds;

  while (Date.now() < deadline) {
    const task = await getTask(taskId);
    const status = String(task.status || '');
    if (status === 'succeeded' || status === 'failed') {
      return task;
    }
    const hinted = Number(task.poll_after_seconds);
    pollSeconds = Number.isFinite(hinted) && hinted > 0 ? hinted : defaultPollSeconds;
    await sleep(pollSeconds);
  }
  throw new Error(`Timed out waiting for task ${taskId} after ${timeoutSeconds}s; continue polling with muse_task_get.`);
}

server.registerTool(
  'muse_estimate_cost',
  {
    description:
      'Offline zero-key cost calculator for Muse Video 2 ($0.01/s vs $0.08/s Meta official, 87.5% off / 8x cheaper) and Muse Image 2 ($0.008/img flat). Supports single or combined batch budgets.',
    inputSchema: z
      .object({
        video_clips: z.number().int().min(0).default(1),
        video_duration_seconds: z.number().int().min(4).max(30).default(10),
        image_count: z.number().int().min(0).default(0),
      })
      .strict(),
  },
  async ({ video_clips, video_duration_seconds, image_count }) =>
    ok(
      estimateMuseCost({
        video_clips,
        video_duration_seconds,
        image_count,
      }),
    ),
);

server.registerTool(
  'muse_build_request',
  {
    description:
      'Offline zero-key request builder and strict 400 validator for muse-video-2 (POST /v1/videos/tasks) and muse-image-2 (POST /v1/images/tasks). Strictly rejects unknown/unsupported top-level and extra_fields before any call is made and outputs ready-to-run JSON + cURL.',
    inputSchema: z
      .object({
        model: z.enum(['muse-video-2', 'muse-image-2']),
        prompt: z.string(),
        reference_images: z.array(z.string()).optional(),
        images: z.array(z.string()).optional(),
        duration: z.number().int().optional(),
        aspect_ratio: z.string().optional(),
        resolution: z.string().optional(),
        callback_url: z.string().optional(),
        extra_fields: z.record(z.unknown()).optional(),
      })
      .strict(),
  },
  async (args) => {
    const extra: Record<string, unknown> = { ...(args.extra_fields || {}) };
    if (args.model === 'muse-video-2') {
      if (args.images !== undefined) extra.images = args.images;
      const body = buildVideoPayload({
        prompt: args.prompt,
        reference_images: args.reference_images,
        duration: args.duration,
        aspect_ratio: args.aspect_ratio as (typeof VIDEO_ASPECT_RATIOS)[number] | undefined,
        resolution: args.resolution as '720p' | undefined,
        callback_url: args.callback_url,
        extra_fields: Object.keys(extra).length > 0 ? extra : undefined,
      });
      const duration = typeof body.duration === 'number' ? body.duration : 10;
      const endpoint = '/v1/videos/tasks';
      return ok({
        valid: true,
        model: 'muse-video-2',
        method: 'POST',
        endpoint: `${BASE_URL}${endpoint}`,
        headers: {
          Authorization: 'Bearer $BEATAPI_API_KEY',
          'Content-Type': 'application/json',
          'Idempotency-Key': '<unique-uuid-per-logical-request>',
        },
        body,
        curl: buildCurlSnippet(BASE_URL, endpoint, body),
        estimated_cost: estimateMuseCost({ video_clips: 1, video_duration_seconds: duration, image_count: 0 }),
        forbidden_fields_blocked: VIDEO_FORBIDDEN_FIELDS,
        notes: [
          'Every muse-video-2 clip is 720p and includes native synchronized audio (no mute switch).',
          'Pass reference images via "reference_images" (1-10 public HTTPS URLs, <=40 MB each), never "images".',
          'For local files, upload first via POST /v1/files and pass the returned data.url.',
        ],
      });
    }

    if (args.reference_images !== undefined) extra.reference_images = args.reference_images;
    if (args.resolution !== undefined) extra.resolution = args.resolution;
    if (args.duration !== undefined) extra.duration = args.duration;

    const body = buildImagePayload({
      prompt: args.prompt,
      images: args.images,
      aspect_ratio: args.aspect_ratio as (typeof IMAGE_ASPECT_RATIOS)[number] | undefined,
      callback_url: args.callback_url,
      extra_fields: Object.keys(extra).length > 0 ? extra : undefined,
    });
    const endpoint = '/v1/images/tasks';
    return ok({
      valid: true,
      model: 'muse-image-2',
      method: 'POST',
      endpoint: `${BASE_URL}${endpoint}`,
      headers: {
        Authorization: 'Bearer $BEATAPI_API_KEY',
        'Content-Type': 'application/json',
        'Idempotency-Key': '<unique-uuid-per-logical-request>',
      },
      body,
      curl: buildCurlSnippet(BASE_URL, endpoint, body),
      estimated_cost: estimateMuseCost({ video_clips: 0, video_duration_seconds: 10, image_count: 1 }),
      forbidden_fields_blocked: IMAGE_FORBIDDEN_FIELDS,
      notes: [
        'muse-image-2 always produces 1 image per task at its native resolution for the chosen aspect_ratio.',
        'Pass edit/combine reference pictures via "images" (1-10 public HTTPS URLs, <=40 MB each), never "reference_images".',
        'For local files, upload first via POST /v1/files and pass the returned data.url.',
      ],
    });
  },
);

server.registerTool(
  'muse_video_2_generate',
  {
    description:
      'Create a Muse Video 2 async task (POST /v1/videos/tasks, $0.01/s, 4-30s, 720p with native audio) with Idempotency-Key and optional polling via GET /v1/tasks/{task_id}.',
    inputSchema: z
      .object({
        prompt: z.string().min(1).max(5000),
        reference_images: z.array(z.string()).min(1).max(10).optional(),
        duration: z.number().int().min(4).max(30).default(10),
        aspect_ratio: z.enum(VIDEO_ASPECT_RATIOS).default('16:9'),
        resolution: z.literal('720p').optional(),
        callback_url: z.string().max(2048).optional(),
        idempotency_key: z.string().max(255).optional(),
        wait: z.boolean().default(false),
        timeout_seconds: z.number().int().min(15).max(1800).default(600),
      })
      .strict(),
  },
  async ({
    prompt,
    reference_images,
    duration,
    aspect_ratio,
    resolution,
    callback_url,
    idempotency_key,
    wait,
    timeout_seconds,
  }) => {
    const body = buildVideoPayload({
      prompt,
      reference_images,
      duration,
      aspect_ratio,
      resolution,
      callback_url,
    });
    const created = await createTask('/v1/videos/tasks', body, idempotency_key);
    const taskId = String(created.task.id || '');
    if (!wait || !taskId) {
      return ok({
        endpoint: `${BASE_URL}/v1/videos/tasks`,
        idempotency_key: created.idempotency_key,
        idempotent_replayed: created.replayed,
        estimated_cost_usd: estimateMuseCost({ video_clips: 1, video_duration_seconds: duration, image_count: 0 }).totals
          .beatapi_usd,
        task: created.task,
      });
    }
    const finalTask = await pollTaskUntilDone(
      taskId,
      PRICING_SNAPSHOT.muse_video_2.default_poll_after_seconds,
      timeout_seconds,
    );
    return ok({
      endpoint: `${BASE_URL}/v1/videos/tasks`,
      idempotency_key: created.idempotency_key,
      idempotent_replayed: created.replayed,
      task: finalTask,
    });
  },
);

server.registerTool(
  'muse_image_2_generate',
  {
    description:
      'Create a Muse Image 2 async task (POST /v1/images/tasks, $0.008/img flat, 1 image per task) with Idempotency-Key and optional polling via GET /v1/tasks/{task_id}.',
    inputSchema: z
      .object({
        prompt: z.string().min(1).max(5000),
        images: z.array(z.string()).min(1).max(10).optional(),
        aspect_ratio: z.enum(IMAGE_ASPECT_RATIOS).default('auto'),
        callback_url: z.string().max(2048).optional(),
        idempotency_key: z.string().max(255).optional(),
        wait: z.boolean().default(false),
        timeout_seconds: z.number().int().min(10).max(900).default(300),
      })
      .strict(),
  },
  async ({ prompt, images, aspect_ratio, callback_url, idempotency_key, wait, timeout_seconds }) => {
    const body = buildImagePayload({
      prompt,
      images,
      aspect_ratio,
      callback_url,
    });
    const created = await createTask('/v1/images/tasks', body, idempotency_key);
    const taskId = String(created.task.id || '');
    if (!wait || !taskId) {
      return ok({
        endpoint: `${BASE_URL}/v1/images/tasks`,
        idempotency_key: created.idempotency_key,
        idempotent_replayed: created.replayed,
        estimated_cost_usd: PRICING_SNAPSHOT.muse_image_2.beatapi_usd_per_image,
        task: created.task,
      });
    }
    const finalTask = await pollTaskUntilDone(
      taskId,
      PRICING_SNAPSHOT.muse_image_2.default_poll_after_seconds,
      timeout_seconds,
    );
    return ok({
      endpoint: `${BASE_URL}/v1/images/tasks`,
      idempotency_key: created.idempotency_key,
      idempotent_replayed: created.replayed,
      task: finalTask,
    });
  },
);

server.registerTool(
  'muse_chain_image_to_video',
  {
    description:
      'Two-step production chain: generate a hero keyframe with muse-image-2 ($0.008), wait for output.url, then feed it into muse-video-2 reference_images ($0.01/s) with optional video polling.',
    inputSchema: z
      .object({
        image_prompt: z.string().min(1).max(5000),
        image_references: z.array(z.string()).min(1).max(10).optional(),
        image_aspect_ratio: z.enum(IMAGE_ASPECT_RATIOS).default('16:9'),
        video_prompt: z.string().min(1).max(5000),
        extra_video_reference_images: z.array(z.string()).max(9).optional(),
        video_duration: z.number().int().min(4).max(30).default(10),
        video_aspect_ratio: z.enum(VIDEO_ASPECT_RATIOS).default('16:9'),
        video_callback_url: z.string().max(2048).optional(),
        wait_for_video: z.boolean().default(true),
        timeout_seconds: z.number().int().min(30).max(1800).default(600),
      })
      .strict(),
  },
  async ({
    image_prompt,
    image_references,
    image_aspect_ratio,
    video_prompt,
    extra_video_reference_images,
    video_duration,
    video_aspect_ratio,
    video_callback_url,
    wait_for_video,
    timeout_seconds,
  }) => {
    const imgBody = buildImagePayload({
      prompt: image_prompt,
      images: image_references,
      aspect_ratio: image_aspect_ratio,
    });
    // Pre-validate video arguments before spending credits on Step 1 image.
    buildVideoPayload({
      prompt: video_prompt,
      reference_images: ['https://cdn.beatapi.io/samples/smart-bottle.png', ...(extra_video_reference_images || [])],
      duration: video_duration,
      aspect_ratio: video_aspect_ratio,
      callback_url: video_callback_url,
    });
    const imgCreated = await createTask('/v1/images/tasks', imgBody);
    const imgTaskId = String(imgCreated.task.id || '');
    const imgFinal = await pollTaskUntilDone(
      imgTaskId,
      PRICING_SNAPSHOT.muse_image_2.default_poll_after_seconds,
      Math.min(300, timeout_seconds),
    );
    if (imgFinal.status !== 'succeeded') {
      const usage = (imgFinal.usage || {}) as { credits_charged?: unknown; credits_settled?: unknown };
      const billingHint =
        usage.credits_charged !== undefined || usage.credits_settled !== undefined
          ? `credits_charged=${String(usage.credits_charged ?? 'unknown')}, credits_settled=${String(usage.credits_settled ?? 'unknown')}`
          : 'check data.usage.credits_charged and credits_settled';
      throw new Error(
        `Step 1 muse-image-2 failed (${String(imgFinal.error_code || 'failed')}): ${String(imgFinal.error_message || 'task failed')} (${billingHint})`,
      );
    }
    const outputObj = imgFinal.output as { url?: string; media?: Array<{ url?: string }> } | null;
    const generatedImageUrl = outputObj?.url || outputObj?.media?.[0]?.url;
    if (!generatedImageUrl) {
      throw new Error('Step 1 muse-image-2 succeeded without an output.url.');
    }

    const combinedRefs = [generatedImageUrl, ...(extra_video_reference_images || [])];
    const vidBody = buildVideoPayload({
      prompt: video_prompt,
      reference_images: combinedRefs,
      duration: video_duration,
      aspect_ratio: video_aspect_ratio,
      callback_url: video_callback_url,
    });
    const vidCreated = await createTask('/v1/videos/tasks', vidBody);
    const vidTaskId = String(vidCreated.task.id || '');
    const vidResult =
      wait_for_video && vidTaskId
        ? await pollTaskUntilDone(
            vidTaskId,
            PRICING_SNAPSHOT.muse_video_2.default_poll_after_seconds,
            timeout_seconds,
          )
        : vidCreated.task;

    return ok({
      chain_estimated_cost: estimateMuseCost({
        video_clips: 1,
        video_duration_seconds: video_duration,
        image_count: 1,
      }).totals,
      step_1_image: {
        task_id: imgTaskId,
        output_url: generatedImageUrl,
        usage: imgFinal.usage,
      },
      step_2_video: {
        task_id: vidTaskId,
        reference_images_sent: combinedRefs,
        task: vidResult,
      },
    });
  },
);

server.registerTool(
  'muse_task_get',
  {
    description:
      'Poll a BeatAPI async video or image task via GET /v1/tasks/{task_id}. Returns status (queued/processing/succeeded/failed), poll_after_seconds, output.url, and usage.',
    inputSchema: z
      .object({
        task_id: z.string().min(1),
      })
      .strict(),
  },
  async ({ task_id }) => ok({ task: await getTask(task_id) }),
);

server.registerTool(
  'muse_task_cancel',
  {
    description:
      'Cancel a queued BeatAPI task via POST /v1/tasks/{task_id}/cancel. Cancelled queued tasks refund reserved credits.',
    inputSchema: z
      .object({
        task_id: z.string().min(1),
      })
      .strict(),
  },
  async ({ task_id }) => {
    const key = requireApiKey();
    const cleanId = assertTaskId(task_id);
    const res = await fetch(`${BASE_URL}/v1/tasks/${encodeURIComponent(cleanId)}/cancel`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(30_000),
      redirect: 'error',
    });
    const payload = await parseJsonOrThrow(res);
    return ok({ task: payload.data || payload });
  },
);

await server.connect(new StdioServerTransport());
