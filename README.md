<a href="https://beatapi.io/muse-video-2-api?utm_source=github&utm_medium=referral&utm_campaign=muse-video-2-mcp"><img src="./assets/readme-hero.webp" width="100%" alt="Muse Video 2 & Muse Image 2 MCP Server"></a>

[**Try Muse Video 2**](https://beatapi.io/muse-video-2-api?utm_source=github&utm_medium=referral&utm_campaign=muse-video-2-mcp) · [Prompt gallery](https://beatapi.io/muse-video-2-prompts?utm_source=github&utm_medium=referral&utm_campaign=muse-video-2-mcp) · [API docs](https://beatapi.io/docs/api-reference/video-api/muse-video-2)

[YouTube · REST](https://www.youtube.com/watch?v=hC2K2Mi1SKA) · [日本語](https://www.youtube.com/watch?v=NMXSH49ry20) · [한국어](https://www.youtube.com/watch?v=XeqUflSUJVY) · [Русский](https://www.youtube.com/watch?v=ZuYoNF8W6_s)\
[vs Seedance 2.6](https://www.youtube.com/watch?v=3VsSGC-UBGY) · [日本語](https://www.youtube.com/watch?v=j4DKXfq4Mqg) · [한국어](https://www.youtube.com/watch?v=I5EDhvlm8tw) · [Русский](https://www.youtube.com/watch?v=hZEbmk3MnJY)\
[Spotify · EP09](https://open.spotify.com/episode/0BfkxP916YtdZ44YA953vz)

**Watch Walkthrough (YouTube):** [Muse Video 2 API + Muse Image 2 API: Pricing & Live Test](https://www.youtube.com/watch?v=2aDvG3wCizQ) · [Muse Image 2 API: $0.008 Pricing, Text & 10-Image Edit Live Test](https://www.youtube.com/watch?v=APan4yUcGqQ) (`00:00` Live Test · `00:35` Image 2 Prompts · `01:12` `reference_images` JSON · `03:00` Pricing & Retries)

**Watch Budget & Pricing Test (YouTube):** [Muse Video 2 API Pricing: 125 Clips for $10? Real Costs at $0.01/s](https://www.youtube.com/watch?v=l9SFnLskI_A) · [Muse Video 2 API — 125 роликов за 833,20 ₽? (RU)](https://www.youtube.com/watch?v=Ugxzk2jEmuI)

# @beatapi/muse-video-2-mcp

[![BeatAPI/muse-video-2-mcp MCP server](https://glama.ai/mcp/servers/BeatAPI/muse-video-2-mcp/badges/score.svg)](https://glama.ai/mcp/servers/BeatAPI/muse-video-2-mcp)
[![Try on RapidAPI](https://img.shields.io/badge/Try%20on-RapidAPI-0055DA?style=flat-square)](https://rapidapi.com/kh844257437/api/muse-video-2-muse-image-2-api-by-beatapi)

Official stdio **Model Context Protocol (MCP)** server for Meta's **Muse Video 2** (`$0.01/sec`, **87.5% off / 8x cheaper** than Meta's `$0.08/sec` list rate) and **Muse Image 2** (`$0.008/image` flat) via [BeatAPI](https://beatapi.io/muse-video-2-api?utm_source=github&utm_medium=referral&utm_campaign=muse-video-2-mcp).

- **Muse Video 2 API**: [beatapi.io/muse-video-2-api](https://beatapi.io/muse-video-2-api?utm_source=github&utm_medium=referral&utm_campaign=muse-video-2-mcp)
- **Muse Image 2 API**: [beatapi.io/muse-image-2-api](https://beatapi.io/muse-image-2-api?utm_source=github&utm_medium=referral&utm_campaign=muse-video-2-mcp)
- **Video API Docs**: [beatapi.io/docs/api-reference/video-api/muse-video-2](https://beatapi.io/docs/api-reference/video-api/muse-video-2)
- **Image API Docs**: [beatapi.io/docs/api-reference/image-api/muse-image-2](https://beatapi.io/docs/api-reference/image-api/muse-image-2)
- **Live Pricing**: [beatapi.io/pricing](https://beatapi.io/pricing)
- **Create API Key**: [beatapi.io/dashboard](https://beatapi.io/dashboard)

## Pricing at a Glance

| Model | BeatAPI Rate | Meta Official API List Rate | Savings | Billing Safeguards |
| --- | --- | --- | --- | --- |
| `muse-video-2` | **`$0.01 / sec`** | `$0.08 / sec` | **87.5% off (8x cheaper)** | Reference images & native audio add `$0`; failed tasks normally refund reserved credits (subject to documented moderation-fee exceptions; reconcile via `data.usage.credits_charged` / `credits_settled`) |
| `muse-image-2` | **`$0.008 / image`** | `~$0.01 / image` | **20% off** | Flat price across all aspect ratios; failed tasks normally refund reserved credits (subject to documented moderation-fee exceptions; reconcile via `data.usage.credits_charged` / `credits_settled`) |

## Quick Install

### Claude Code
```bash
claude mcp add muse-video-2 \
  -e BEATAPI_API_KEY=sk-your-beatapi-key \
  -- npx -y @beatapi/muse-video-2-mcp
```

### Cursor / Windsurf / Claude Desktop
```json
{
  "mcpServers": {
    "muse-video-2": {
      "command": "npx",
      "args": ["-y", "@beatapi/muse-video-2-mcp"],
      "env": {
        "BEATAPI_API_KEY": "sk-your-beatapi-key"
      }
    }
  }
}
```

## 7 MCP Tools Included

| Tool | Requires API Key | What It Does |
| --- | --- | --- |
| `muse_estimate_cost` | No (offline) | Calculates BeatAPI vs Meta official cost for video clips (4–30s) and/or image batches. |
| `muse_build_request` | No (offline) | Validates parameters, blocks 400-triggering fields, and outputs compliant JSON + cURL. |
| `muse_video_2_generate` | Yes | Calls `POST /v1/videos/tasks` with `Idempotency-Key` and optional polling (default 8s). |
| `muse_image_2_generate` | Yes | Calls `POST /v1/images/tasks` with `Idempotency-Key` and optional polling (default 5s). |
| `muse_chain_image_to_video` | Yes | Generates a `muse-image-2` keyframe and feeds `output.url` into `muse-video-2` `reference_images`. |
| `muse_task_get` | Yes | Polls `GET /v1/tasks/{task_id}` for `queued`, `processing`, `succeeded`, or `failed` status. |
| `muse_task_cancel` | Yes | Cancels a queued task via `POST /v1/tasks/{task_id}/cancel` to refund reserved credits. |

## Strict Zero-400 Parameter Boundaries

BeatAPI validates every field before charging and returns `400 bad_request` (zero charge) if an unsupported field is sent. This server enforces the exact gateway contract locally:

| Field | `muse-video-2` (`/v1/videos/tasks`) | `muse-image-2` (`/v1/images/tasks`) |
| --- | --- | --- |
| `prompt` | Required, 1–5000 chars | Required, 1–5000 chars |
| Reference images | `reference_images` (1–10 public HTTPS URLs, ≤40 MB each) | `images` (1–10 public HTTPS URLs, ≤40 MB each) |
| `duration` | 4–30 whole seconds (default `10`) | Not supported |
| `aspect_ratio` | `21:9`, `16:9` (default), `4:3`, `1:1`, `3:4`, `9:16` | `auto` (default), `1:1`, `16:9`, `9:16`, `4:3`, `3:4` |
| `resolution` | `720p` only (default, optional) | Not supported (renders native size) |
| `callback_url` | Optional public HTTPS URL (≤2048 chars) | Optional public HTTPS URL (≤2048 chars) |
| **Blocked (400)** | `images`, `reference_videos`, `reference_audios`, `generate_audio`, `seed`, `task_type` | `resolution`, `size`, `output_format`, `quality`, `seed`, `background`, `enhance_prompt`, `n`, `reference_images` |

For local input files, upload first via `POST https://api.beatapi.io/v1/files` and pass the returned `data.url`. Result files are retained for at least 72 hours after task completion.

## Local Development & Verification

```bash
npm install
npm run build
npm test
```

## Docker

```bash
docker build -t beatapi-muse-video-2-mcp .
docker run -i --rm -e BEATAPI_API_KEY="$BEATAPI_API_KEY" beatapi-muse-video-2-mcp
```

## Also Available On

[![Try on RapidAPI](https://img.shields.io/badge/Try%20on-RapidAPI-0055DA?style=flat-square)](https://rapidapi.com/kh844257437/api/muse-video-2-muse-image-2-api-by-beatapi)

- **RapidAPI Hub:** [Muse Video 2 & Muse Image 2 API on RapidAPI](https://rapidapi.com/kh844257437/api/muse-video-2-muse-image-2-api-by-beatapi) — official BeatAPI access channel on RapidAPI Hub

## License

MIT — see [LICENSE](./LICENSE).
