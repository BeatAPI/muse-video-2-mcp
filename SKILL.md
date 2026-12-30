---
name: muse-video-2-mcp
description: Muse Video 2 and Muse Image 2 MCP server for cost estimates and image-to-video workflows.
---

# Muse Video 2 and Muse Image 2 MCP server skill

Muse Video 2 is Meta's video generation model for 4–30 second 720p clips with synchronized audio and up to 10 reference images.

[Muse Video 2 API](https://beatapi.io/muse-video-2-api) · [Muse Video 2 video examples and prompts](https://beatapi.io/muse-video-2-prompts) · [API pricing](https://beatapi.io/pricing)

The stdio MCP server estimates costs offline and can pass a Muse Image 2 keyframe directly to Muse Video 2.

## Pricing and API contract
- **Muse Video 2 (`POST https://api.beatapi.io/v1/videos/tasks`)**: `$0.01/sec` vs Meta official `$0.08/sec` (**87.5% off**). Supports 4–30 whole seconds, 720p, six aspect ratios (`21:9`, `16:9`, `4:3`, `1:1`, `3:4`, `9:16`), native synchronized audio on every clip, and 1–10 public HTTPS `reference_images` (<=40 MB each).
- **Muse Image 2 (`POST https://api.beatapi.io/v1/images/tasks`)**: `$0.008/image` flat across all aspect ratios (`auto`, `1:1`, `16:9`, `9:16`, `4:3`, `3:4`), 1 image per task, 1–10 public HTTPS `images` (<=40 MB each).
- **Refunds & cancellation**: Failed tasks normally refund the reserved credits (subject to documented moderation-fee exceptions; reconcile via `data.usage.credits_charged` and `credits_settled`; queued tasks can be cancelled via `POST /v1/tasks/{task_id}/cancel`).
- **Official MCP Registry ID**: `io.github.BeatAPI/muse-video-2-mcp`
- **Docs & Keys**:
  - Video API Reference: https://beatapi.io/docs/api-reference/video-api/muse-video-2
  - Image API Reference: https://beatapi.io/docs/api-reference/image-api/muse-image-2
  - Pricing: https://beatapi.io/pricing
  - Dashboard: https://beatapi.io/dashboard

## Quick MCP Setup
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

## Available Tools (7)
1. `muse_estimate_cost`: Offline zero-key calculator for single clips or combined video + image batch budgets.
2. `muse_build_request`: Offline zero-key JSON & cURL builder that blocks 400-triggering fields before sending.
3. `muse_video_2_generate`: Submits `POST /v1/videos/tasks` with `Idempotency-Key` and optional polling (default 8s).
4. `muse_image_2_generate`: Submits `POST /v1/images/tasks` with `Idempotency-Key` and optional polling (default 5s).
5. `muse_chain_image_to_video`: Generates a `muse-image-2` keyframe and feeds `output.url` into `muse-video-2` `reference_images`.
6. `muse_task_get`: Polls `GET /v1/tasks/{task_id}`.
7. `muse_task_cancel`: Cancels a queued task via `POST /v1/tasks/{task_id}/cancel`.

## Common 400 Pitfalls Prevented
- On `muse-video-2`, pass reference photos in `reference_images` · **never** `images`, `reference_videos`, `reference_audios`, `generate_audio`, `seed`, or `task_type`.
- On `muse-image-2`, pass reference photos in `images` · **never** `reference_images`, `resolution`, `size`, `output_format`, `quality`, `seed`, `background`, `enhance_prompt`, or `n`.
