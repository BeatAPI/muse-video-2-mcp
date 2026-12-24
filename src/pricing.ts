export const OFFICIAL_URLS = {
  museVideo2Docs: 'https://beatapi.io/docs/api-reference/video-api/muse-video-2',
  museImage2Docs: 'https://beatapi.io/docs/api-reference/image-api/muse-image-2',
  pricing: 'https://beatapi.io/pricing',
  docs: 'https://beatapi.io/docs',
  dashboard: 'https://beatapi.io/dashboard',
} as const;

export const PRICING_SNAPSHOT = {
  as_of: '2026-12-17',
  muse_video_2: {
    model: 'muse-video-2',
    endpoint: '/v1/videos/tasks',
    beatapi_usd_per_second: 0.01,
    meta_official_usd_per_second: 0.08,
    savings_percent: 87.5,
    cheaper_multiplier: 8,
    default_duration_seconds: 10,
    min_duration_seconds: 4,
    max_duration_seconds: 30,
    resolution: '720p',
    native_audio: true,
    default_poll_after_seconds: 8,
  },
  muse_image_2: {
    model: 'muse-image-2',
    endpoint: '/v1/images/tasks',
    beatapi_usd_per_image: 0.008,
    meta_official_usd_per_image: 0.01,
    savings_percent: 20,
    images_per_task: 1,
    default_poll_after_seconds: 5,
  },
} as const;

export const VIDEO_ASPECT_RATIOS = ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'] as const;
export const IMAGE_ASPECT_RATIOS = ['auto', '1:1', '16:9', '9:16', '4:3', '3:4'] as const;

export const VIDEO_FORBIDDEN_FIELDS = [
  'images',
  'reference_videos',
  'reference_audios',
  'generate_audio',
  'seed',
  'task_type',
] as const;

export const IMAGE_FORBIDDEN_FIELDS = [
  'resolution',
  'size',
  'output_format',
  'quality',
  'seed',
  'background',
  'enhance_prompt',
  'n',
  'reference_images',
] as const;

export const VIDEO_ALLOWED_FIELDS = new Set([
  'model',
  'prompt',
  'reference_images',
  'duration',
  'aspect_ratio',
  'resolution',
  'callback_url',
]);

export const IMAGE_ALLOWED_FIELDS = new Set([
  'model',
  'prompt',
  'images',
  'aspect_ratio',
  'callback_url',
]);

export interface CostEstimateInput {
  video_clips?: number;
  video_duration_seconds?: number;
  image_count?: number;
}

export interface CostEstimateResult {
  as_of: string;
  inputs: {
    video_clips: number;
    video_duration_seconds: number;
    total_video_seconds: number;
    image_count: number;
  };
  video_breakdown: {
    beatapi_usd: number;
    meta_official_usd: number;
    savings_usd: number;
    savings_percent: number;
    rate_beatapi_usd_per_sec: number;
    rate_meta_official_usd_per_sec: number;
  };
  image_breakdown: {
    beatapi_usd: number;
    meta_official_usd: number;
    savings_usd: number;
    savings_percent: number;
    rate_beatapi_usd_per_img: number;
    rate_meta_official_usd_per_img: number;
  };
  totals: {
    beatapi_usd: number;
    meta_official_usd: number;
    savings_usd: number;
    savings_percent: number;
  };
  billing_notes: string[];
  links: typeof OFFICIAL_URLS;
}

function roundUsd(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

export function estimateMuseCost(input: CostEstimateInput): CostEstimateResult {
  const videoClips = input.video_clips ?? 1;
  const videoDuration = input.video_duration_seconds ?? 10;
  const imageCount = input.image_count ?? 0;

  if (!Number.isInteger(videoClips) || videoClips < 0) {
    throw new Error('"video_clips" must be a non-negative integer.');
  }
  if (!Number.isInteger(imageCount) || imageCount < 0) {
    throw new Error('"image_count" must be a non-negative integer.');
  }
  if (videoClips > 0 && (!Number.isInteger(videoDuration) || videoDuration < 4 || videoDuration > 30)) {
    throw new Error('"video_duration_seconds" must be a whole integer between 4 and 30 for muse-video-2.');
  }

  const totalVideoSeconds = videoClips * videoDuration;
  const videoBeatApi = roundUsd(totalVideoSeconds * PRICING_SNAPSHOT.muse_video_2.beatapi_usd_per_second);
  const videoOfficial = roundUsd(totalVideoSeconds * PRICING_SNAPSHOT.muse_video_2.meta_official_usd_per_second);
  const videoSavings = roundUsd(videoOfficial - videoBeatApi);

  const imageBeatApi = roundUsd(imageCount * PRICING_SNAPSHOT.muse_image_2.beatapi_usd_per_image);
  const imageOfficial = roundUsd(imageCount * PRICING_SNAPSHOT.muse_image_2.meta_official_usd_per_image);
  const imageSavings = roundUsd(imageOfficial - imageBeatApi);

  const totalBeatApi = roundUsd(videoBeatApi + imageBeatApi);
  const totalOfficial = roundUsd(videoOfficial + imageOfficial);
  const totalSavings = roundUsd(totalOfficial - totalBeatApi);
  const totalSavingsPct = totalOfficial > 0 ? Math.round((totalSavings / totalOfficial) * 10_000) / 100 : 0;

  return {
    as_of: PRICING_SNAPSHOT.as_of,
    inputs: {
      video_clips: videoClips,
      video_duration_seconds: videoClips > 0 ? videoDuration : 0,
      total_video_seconds: totalVideoSeconds,
      image_count: imageCount,
    },
    video_breakdown: {
      beatapi_usd: videoBeatApi,
      meta_official_usd: videoOfficial,
      savings_usd: videoSavings,
      savings_percent: totalVideoSeconds > 0 ? 87.5 : 0,
      rate_beatapi_usd_per_sec: PRICING_SNAPSHOT.muse_video_2.beatapi_usd_per_second,
      rate_meta_official_usd_per_sec: PRICING_SNAPSHOT.muse_video_2.meta_official_usd_per_second,
    },
    image_breakdown: {
      beatapi_usd: imageBeatApi,
      meta_official_usd: imageOfficial,
      savings_usd: imageSavings,
      savings_percent: imageCount > 0 ? 20 : 0,
      rate_beatapi_usd_per_img: PRICING_SNAPSHOT.muse_image_2.beatapi_usd_per_image,
      rate_meta_official_usd_per_img: PRICING_SNAPSHOT.muse_image_2.meta_official_usd_per_image,
    },
    totals: {
      beatapi_usd: totalBeatApi,
      meta_official_usd: totalOfficial,
      savings_usd: totalSavings,
      savings_percent: totalSavingsPct,
    },
    billing_notes: [
      'muse-video-2 is billed at $0.01/sec on BeatAPI vs $0.08/sec Meta official list rate (87.5% off / 8x cheaper).',
      'muse-image-2 is billed at a flat $0.008/image across all supported aspect ratios (20% off ~$0.01/image official list rate).',
      'Reference images (up to 10) and native synchronized audio add $0.00 to the price.',
      'Failed tasks normally refund the reserved credits (subject to documented moderation-fee exceptions; reconcile via data.usage.credits_charged and credits_settled; queued tasks can be cancelled via POST /v1/tasks/{task_id}/cancel).',
    ],
    links: OFFICIAL_URLS,
  };
}

const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /\.local$/i,
  /^127\./,
  /^10\./,
  /^0\./,
  /^169\.254\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^\[?::1\]?$/,
  /^\[?fe80:/i,
  /^\[?fc/i,
  /^\[?fd/i,
];

export function assertPublicHttpsUrl(value: string, fieldLabel: string, maxLength?: number): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${fieldLabel} must be a non-empty public HTTPS URL.`);
  }
  const trimmed = value.trim();
  if (maxLength !== undefined && trimmed.length > maxLength) {
    throw new Error(`${fieldLabel} must be at most ${maxLength} characters.`);
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`${fieldLabel} must be a valid public HTTPS URL.`);
  }
  if (parsed.protocol !== 'https:' || !parsed.hostname) {
    throw new Error(`${fieldLabel} must be a public HTTPS URL (https://).`);
  }
  for (const pattern of PRIVATE_HOST_PATTERNS) {
    if (pattern.test(parsed.hostname)) {
      throw new Error(`${fieldLabel} must point to a public host, not a private or loopback address.`);
    }
  }
  return trimmed;
}

export function assertPrompt(prompt: string): string {
  if (typeof prompt !== 'string') {
    throw new Error('"prompt" must be a string.');
  }
  const charCount = [...prompt].length;
  if (charCount < 1 || charCount > 5000) {
    throw new Error('"prompt" must be between 1 and 5000 characters.');
  }
  return prompt;
}

function assertForbiddenAndUnknownFields(
  model: 'muse-video-2' | 'muse-image-2',
  extraFields: Record<string, unknown> | undefined,
  forbiddenList: readonly string[],
  allowedSet: Set<string>,
): void {
  if (!extraFields) return;
  for (const key of Object.keys(extraFields)) {
    if (forbiddenList.includes(key)) {
      const hint =
        model === 'muse-video-2' && key === 'images'
          ? ' Use "reference_images" (1-10 HTTPS URLs) instead.'
          : model === 'muse-image-2' && key === 'reference_images'
            ? ' Use "images" (1-10 HTTPS URLs) instead.'
            : model === 'muse-video-2' && key === 'generate_audio'
              ? ' Every muse-video-2 clip includes native synchronized audio automatically.'
              : model === 'muse-image-2' && key === 'n'
                ? ' muse-image-2 always generates 1 image per task; create multiple tasks for batches.'
                : ' Remove this field to prevent a 400 bad_request rejection.';
      throw new Error(`Forbidden field "${key}" is not supported by model ${model}.${hint}`);
    }
    if (!allowedSet.has(key)) {
      throw new Error(`Unknown field "${key}" is not accepted by model ${model}. Remove it to prevent a 400 bad_request.`);
    }
  }
}

export interface VideoRequestParams {
  prompt: string;
  reference_images?: string[];
  duration?: number;
  aspect_ratio?: (typeof VIDEO_ASPECT_RATIOS)[number];
  resolution?: '720p';
  callback_url?: string;
  extra_fields?: Record<string, unknown>;
}

export interface ImageRequestParams {
  prompt: string;
  images?: string[];
  aspect_ratio?: (typeof IMAGE_ASPECT_RATIOS)[number];
  callback_url?: string;
  extra_fields?: Record<string, unknown>;
}

export function buildVideoPayload(params: VideoRequestParams): Record<string, unknown> {
  assertForbiddenAndUnknownFields('muse-video-2', params.extra_fields, VIDEO_FORBIDDEN_FIELDS, VIDEO_ALLOWED_FIELDS);
  const prompt = assertPrompt(params.prompt);
  const body: Record<string, unknown> = {
    model: 'muse-video-2',
    prompt,
  };

  if (params.reference_images !== undefined) {
    if (!Array.isArray(params.reference_images) || params.reference_images.length < 1) {
      throw new Error('"reference_images" requires at least 1 public HTTPS URL (omit the field for text-to-video).');
    }
    if (params.reference_images.length > 10) {
      throw new Error('"reference_images" accepts at most 10 items (each <= 40 MB).');
    }
    body.reference_images = params.reference_images.map((url, idx) =>
      assertPublicHttpsUrl(url, `reference_images[${idx}]`),
    );
  }

  if (params.duration !== undefined) {
    if (!Number.isInteger(params.duration) || params.duration < 4 || params.duration > 30) {
      throw new Error('"duration" must be a whole integer between 4 and 30 seconds.');
    }
    body.duration = params.duration;
  }

  if (params.aspect_ratio !== undefined) {
    if (!(VIDEO_ASPECT_RATIOS as readonly string[]).includes(params.aspect_ratio)) {
      throw new Error(`"aspect_ratio" must be one of: [${VIDEO_ASPECT_RATIOS.join(' ')}].`);
    }
    body.aspect_ratio = params.aspect_ratio;
  }

  if (params.resolution !== undefined) {
    if (params.resolution !== '720p') {
      throw new Error('"resolution" must be "720p" (the only supported resolution for muse-video-2).');
    }
    body.resolution = '720p';
  }

  if (params.callback_url !== undefined) {
    body.callback_url = assertPublicHttpsUrl(params.callback_url, 'callback_url', 2048);
  }

  return body;
}

export function buildImagePayload(params: ImageRequestParams): Record<string, unknown> {
  assertForbiddenAndUnknownFields('muse-image-2', params.extra_fields, IMAGE_FORBIDDEN_FIELDS, IMAGE_ALLOWED_FIELDS);
  const prompt = assertPrompt(params.prompt);
  const body: Record<string, unknown> = {
    model: 'muse-image-2',
    prompt,
  };

  if (params.images !== undefined) {
    if (!Array.isArray(params.images) || params.images.length < 1) {
      throw new Error('"images" requires at least 1 public HTTPS URL (omit the field for text-to-image).');
    }
    if (params.images.length > 10) {
      throw new Error('"images" accepts at most 10 items (each <= 40 MB).');
    }
    body.images = params.images.map((url, idx) => assertPublicHttpsUrl(url, `images[${idx}]`));
  }

  if (params.aspect_ratio !== undefined) {
    if (!(IMAGE_ASPECT_RATIOS as readonly string[]).includes(params.aspect_ratio)) {
      throw new Error(`"aspect_ratio" must be one of: [${IMAGE_ASPECT_RATIOS.join(' ')}].`);
    }
    body.aspect_ratio = params.aspect_ratio;
  }

  if (params.callback_url !== undefined) {
    body.callback_url = assertPublicHttpsUrl(params.callback_url, 'callback_url', 2048);
  }

  return body;
}

export function buildCurlSnippet(baseUrl: string, endpoint: string, body: Record<string, unknown>): string {
  const safeBase = baseUrl.replace(/\/$/, '');
  const jsonPayload = JSON.stringify(body, null, 2).replace(/'/g, `'\\''`);
  return [
    `curl --request POST \\`,
    `  --url ${safeBase}${endpoint} \\`,
    `  --header "Authorization: Bearer $BEATAPI_API_KEY" \\`,
    `  --header "Content-Type: application/json" \\`,
    `  --header "Idempotency-Key: $(uuidgen)" \\`,
    `  --data '${jsonPayload}'`,
  ].join('\n');
}
