import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import {
  IMAGE_FORBIDDEN_FIELDS,
  VIDEO_FORBIDDEN_FIELDS,
  buildImagePayload,
  buildVideoPayload,
  estimateMuseCost,
} from '../dist/pricing.js';

const ALLOWED_DOC_HOSTS = new Set([
  'beatapi.io',
  'www.youtube.com',
  'docs.beatapi.io',
  'cdn.beatapi.io',
  'api.beatapi.io',
  'github.com',
  'www.npmjs.com',
  'registry.npmjs.org',
  'static.modelcontextprotocol.io',
  'glama.ai',
  'img.shields.io',
  'rapidapi.com',
  'nodejs.org',
]);

function assertOnlyAllowedHttpsUrls(text, label) {
  const matches = text.match(/https:\/\/[^\s)"'<>`]+/g) || [];
  assert.ok(matches.length > 0, `${label} should contain at least one official HTTPS URL`);
  for (const raw of matches) {
    const cleaned = raw.replace(/[.,;:]+$/, '');
    const parsed = new URL(cleaned);
    assert.ok(
      ALLOWED_DOC_HOSTS.has(parsed.hostname),
      `${label} contains non-allowlisted host "${parsed.hostname}" in URL ${cleaned}`,
    );
    if (parsed.hostname === 'github.com') {
      assert.ok(
        parsed.pathname.startsWith('/BeatAPI/'),
        `${label} github.com URL must stay under /BeatAPI/: ${cleaned}`,
      );
    }
  }
}

test('MCP stdio server lists all 7 tools and executes offline cost & request builder tools', async () => {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['dist/index.js'],
  });
  const client = new Client({ name: 'muse-test-client', version: '0.1.0' });
  await client.connect(transport);
  try {
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name).sort();
    assert.deepEqual(names, [
      'muse_build_request',
      'muse_chain_image_to_video',
      'muse_estimate_cost',
      'muse_image_2_generate',
      'muse_task_cancel',
      'muse_task_get',
      'muse_video_2_generate',
    ]);

    const costRes = await client.callTool({
      name: 'muse_estimate_cost',
      arguments: { video_clips: 500, video_duration_seconds: 10, image_count: 100 },
    });
    const cost = JSON.parse(costRes.content[0].text);
    assert.equal(cost.video_breakdown.beatapi_usd, 50);
    assert.equal(cost.video_breakdown.meta_official_usd, 400);
    assert.equal(cost.video_breakdown.savings_percent, 87.5);
    assert.equal(cost.image_breakdown.beatapi_usd, 0.8);
    assert.equal(cost.totals.beatapi_usd, 50.8);

    const vidBuildRes = await client.callTool({
      name: 'muse_build_request',
      arguments: {
        model: 'muse-video-2',
        prompt: 'A red vintage tram climbs a hillside street at sunrise',
        reference_images: ['https://cdn.beatapi.io/samples/smart-bottle.png'],
        duration: 8,
        aspect_ratio: '9:16',
        resolution: '720p',
      },
    });
    const vidBuild = JSON.parse(vidBuildRes.content[0].text);
    assert.equal(vidBuild.valid, true);
    assert.equal(vidBuild.endpoint, 'https://api.beatapi.io/v1/videos/tasks');
    assert.equal(vidBuild.body.model, 'muse-video-2');
    assert.deepEqual(vidBuild.body.reference_images, ['https://cdn.beatapi.io/samples/smart-bottle.png']);
    assert.ok(vidBuild.curl.includes('/v1/videos/tasks'));

    const imgBuildRes = await client.callTool({
      name: 'muse_build_request',
      arguments: {
        model: 'muse-image-2',
        prompt: 'Keep the bottle as-is on a sunlit counter',
        images: ['https://cdn.beatapi.io/samples/smart-bottle.png'],
        aspect_ratio: '4:3',
      },
    });
    const imgBuild = JSON.parse(imgBuildRes.content[0].text);
    assert.equal(imgBuild.valid, true);
    assert.equal(imgBuild.endpoint, 'https://api.beatapi.io/v1/images/tasks');
    assert.equal(imgBuild.body.model, 'muse-image-2');
    assert.deepEqual(imgBuild.body.images, ['https://cdn.beatapi.io/samples/smart-bottle.png']);

    const badVideoRes = await client.callTool({
      name: 'muse_build_request',
      arguments: {
        model: 'muse-video-2',
        prompt: 'Invalid images field test',
        images: ['https://cdn.beatapi.io/samples/smart-bottle.png'],
      },
    });
    assert.equal(badVideoRes.isError, true);
    assert.match(badVideoRes.content[0].text, /Forbidden field "images"/);

    const badImageRes = await client.callTool({
      name: 'muse_build_request',
      arguments: {
        model: 'muse-image-2',
        prompt: 'Invalid reference_images field test',
        reference_images: ['https://cdn.beatapi.io/samples/smart-bottle.png'],
      },
    });
    assert.equal(badImageRes.isError, true);
    assert.match(badImageRes.content[0].text, /Forbidden field "reference_images"/);
  } finally {
    await client.close();
  }
});

test('pricing unit math matches BeatAPI $0.01/s (87.5% off) and $0.008/img truth', () => {
  const tenSec = estimateMuseCost({ video_clips: 1, video_duration_seconds: 10, image_count: 0 });
  assert.equal(tenSec.totals.beatapi_usd, 0.1);
  assert.equal(tenSec.totals.meta_official_usd, 0.8);
  assert.equal(tenSec.totals.savings_usd, 0.7);
  assert.equal(tenSec.totals.savings_percent, 87.5);

  const thirtySec = estimateMuseCost({ video_clips: 1, video_duration_seconds: 30, image_count: 0 });
  assert.equal(thirtySec.totals.beatapi_usd, 0.3);
  assert.equal(thirtySec.totals.meta_official_usd, 2.4);

  const chain = estimateMuseCost({ video_clips: 1, video_duration_seconds: 10, image_count: 3 });
  assert.equal(chain.totals.beatapi_usd, 0.124);
});

test('all forbidden fields are strictly blocked for both models', () => {
  for (const field of VIDEO_FORBIDDEN_FIELDS) {
    assert.throws(
      () => buildVideoPayload({ prompt: 'test', extra_fields: { [field]: 'x' } }),
      new RegExp(`Forbidden field "${field}"`),
    );
  }
  for (const field of IMAGE_FORBIDDEN_FIELDS) {
    assert.throws(
      () => buildImagePayload({ prompt: 'test', extra_fields: { [field]: 'x' } }),
      new RegExp(`Forbidden field "${field}"`),
    );
  }
  assert.throws(() => buildVideoPayload({ prompt: 'test', duration: 3 }), /between 4 and 30/);
  assert.throws(() => buildVideoPayload({ prompt: 'test', duration: 31 }), /between 4 and 30/);
  assert.throws(() => buildVideoPayload({ prompt: 'test', resolution: '1080p' }), /720p/);
  assert.throws(
    () => buildVideoPayload({ prompt: 'test', reference_images: ['http://cdn.beatapi.io/a.png'] }),
    /public HTTPS URL/,
  );
  assert.throws(() => buildImagePayload({ prompt: 'test', aspect_ratio: '21:9' }), /aspect_ratio/);
});

test('stdio MCP client strictly rejects every forbidden field (top-level & extra_fields) with 0 network calls', async () => {
  let networkCalls = 0;
  const mockServer = http.createServer((_req, res) => {
    networkCalls += 1;
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { code: 'unexpected_call', message: 'should never be called' } }));
  });
  await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
  const { port } = mockServer.address();

  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['dist/index.js'],
    env: {
      ...process.env,
      BEATAPI_BASE_URL: `http://127.0.0.1:${port}`,
      BEATAPI_API_KEY: 'sk-test-zero-network',
    },
  });
  const client = new Client({ name: 'muse-strict-test-client', version: '0.1.0' });
  await client.connect(transport);
  try {
    // 1. muse_build_request: every video forbidden field via top-level and extra_fields
    for (const field of VIDEO_FORBIDDEN_FIELDS) {
      const sampleVal = field === 'images' ? ['https://cdn.beatapi.io/samples/smart-bottle.png'] : field === 'seed' ? 42 : 'x';
      const topRes = await client.callTool({
        name: 'muse_build_request',
        arguments: { model: 'muse-video-2', prompt: 'test', [field]: sampleVal },
      });
      assert.equal(topRes.isError, true, `muse_build_request(video) must reject top-level "${field}"`);

      const extraRes = await client.callTool({
        name: 'muse_build_request',
        arguments: { model: 'muse-video-2', prompt: 'test', extra_fields: { [field]: sampleVal } },
      });
      assert.equal(extraRes.isError, true, `muse_build_request(video) must reject extra_fields."${field}"`);
    }

    // 2. muse_build_request: every image forbidden field via top-level and extra_fields
    for (const field of IMAGE_FORBIDDEN_FIELDS) {
      const sampleVal =
        field === 'reference_images' ? ['https://cdn.beatapi.io/samples/smart-bottle.png'] : field === 'seed' || field === 'n' ? 42 : 'x';
      const topRes = await client.callTool({
        name: 'muse_build_request',
        arguments: { model: 'muse-image-2', prompt: 'test', [field]: sampleVal },
      });
      assert.equal(topRes.isError, true, `muse_build_request(image) must reject top-level "${field}"`);

      const extraRes = await client.callTool({
        name: 'muse_build_request',
        arguments: { model: 'muse-image-2', prompt: 'test', extra_fields: { [field]: sampleVal } },
      });
      assert.equal(extraRes.isError, true, `muse_build_request(image) must reject extra_fields."${field}"`);
    }

    // 3. muse_video_2_generate: every video forbidden field via top-level and extra_fields -> 0 network calls
    for (const field of VIDEO_FORBIDDEN_FIELDS) {
      const sampleVal = field === 'images' ? ['https://cdn.beatapi.io/samples/smart-bottle.png'] : field === 'seed' ? 42 : 'x';
      const topRes = await client.callTool({
        name: 'muse_video_2_generate',
        arguments: { prompt: 'test', [field]: sampleVal },
      });
      assert.equal(topRes.isError, true, `muse_video_2_generate must reject top-level "${field}"`);

      const extraRes = await client.callTool({
        name: 'muse_video_2_generate',
        arguments: { prompt: 'test', extra_fields: { [field]: sampleVal } },
      });
      assert.equal(extraRes.isError, true, `muse_video_2_generate must reject extra_fields."${field}"`);
    }

    // 4. muse_image_2_generate: every image forbidden field via top-level and extra_fields -> 0 network calls
    for (const field of IMAGE_FORBIDDEN_FIELDS) {
      const sampleVal =
        field === 'reference_images' ? ['https://cdn.beatapi.io/samples/smart-bottle.png'] : field === 'seed' || field === 'n' ? 42 : 'x';
      const topRes = await client.callTool({
        name: 'muse_image_2_generate',
        arguments: { prompt: 'test', [field]: sampleVal },
      });
      assert.equal(topRes.isError, true, `muse_image_2_generate must reject top-level "${field}"`);

      const extraRes = await client.callTool({
        name: 'muse_image_2_generate',
        arguments: { prompt: 'test', extra_fields: { [field]: sampleVal } },
      });
      assert.equal(extraRes.isError, true, `muse_image_2_generate must reject extra_fields."${field}"`);
    }

    // 5. muse_chain_image_to_video: unknown/forbidden top-level seed -> 0 network calls
    const chainBad = await client.callTool({
      name: 'muse_chain_image_to_video',
      arguments: { image_prompt: 'test img', video_prompt: 'test vid', seed: 42 },
    });
    assert.equal(chainBad.isError, true, 'muse_chain_image_to_video must reject top-level "seed"');

    assert.equal(networkCalls, 0, `Expected 0 network calls for rejected requests, got ${networkCalls}`);
  } finally {
    await client.close();
    await new Promise((resolve) => mockServer.close(resolve));
  }
});

test('server.json description <= 95 chars and metadata/README pass strict HTTPS URL allowlist checks', async () => {
  const serverJson = JSON.parse(await readFile(new URL('../server.json', import.meta.url), 'utf8'));
  assert.equal(serverJson.name, 'io.github.BeatAPI/muse-video-2-mcp');
  assert.ok(serverJson.description.length <= 95, `description length ${serverJson.description.length} exceeds 95`);
  assert.ok(serverJson.description.length <= 100);
  assert.equal(serverJson.packages[0].identifier, '@beatapi/muse-video-2-mcp');

  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
  const skill = await readFile(new URL('../SKILL.md', import.meta.url), 'utf8');
  const serverRaw = await readFile(new URL('../server.json', import.meta.url), 'utf8');
  assert.ok(readme.includes('./assets/readme-hero.webp'));
  assert.ok(readme.includes('https://docs.beatapi.io/api-reference/video-api/muse-video-2'));
  assert.ok(readme.includes('https://docs.beatapi.io/api-reference/image-api/muse-image-2'));
  assertReadmeLinks(readme);
  assertOnlyAllowedHttpsUrls(skill, 'SKILL.md');
  assertOnlyAllowedHttpsUrls(serverRaw, 'server.json');
});

function assertReadmeLinks(readme) {
  // Check the source before URL extraction can truncate a quoted suffix.
  const link = '[Spotify · EP09](https://open.spotify.com/episode/0BfkxP916YtdZ44YA953vz)';
  const parts = readme.split(link);
  assert.equal(parts.length, 2, 'Expected exactly one EP09 link in README.md (Spotify is otherwise a non-allowlisted host)');
  assert.ok(/\\\r?\n$/.test(parts[0]) && !/^# /m.test(parts[0]), 'EP09 must follow a media row line break before the title');
  const remaining = parts.join(' ');
  assert.doesNotMatch(remaining, /\/\/(?:[\w-]+\.)*spotify\.com\b/i, 'Additional Spotify link: non-allowlisted host');
  assertOnlyAllowedHttpsUrls(remaining, 'README.md');
}

test('only the exact Spotify EP09 Markdown link is allowed once in the README', () => {
  const episode = 'https://open.spotify.com/episode/0BfkxP916YtdZ44YA953vz';
  const link = '[Spotify · EP09](' + episode + ')';
  const check = (line) => assertReadmeLinks('[Video](https://www.youtube.com)\\\n' + line);
  assert.doesNotThrow(() => check(link));
  for (const suffix of ["'", "'x", '"x', '`x', '?source=test', '/extra', '#t']) {
    assert.throws(() => check(link.replace(')', suffix + ')')), /exactly one/);
  }
  for (const mark of ['.', ':', ',', ';', '.:,;', ';,.:']) {
    assert.doesNotThrow(() => check(link + mark));
    assert.throws(() => check(link.replace(')', mark + ')')), /exactly one/);
  }
  for (const invalid of [
    '', episode, link.replace('EP09', 'EP11'), link + '\n' + link,
    link.replace('spotify.com', 'spotify.com.example.org'),
    link.replace('0BfkxP916YtdZ44YA953vz', '2V1xLy5Jz8kV6KP7djeA9J'),
  ]) {
    assert.throws(() => check(invalid), /exactly one/);
  }
  for (const prefix of ['!', '# Title\n', '~~~\n', '<!--\n']) {
    assert.throws(() => check(prefix + link), /media row/);
  }
  assert.throws(() => check(link + '\n[extra](' + episode + '?t=1)'), /non-allowlisted host/i);
  assert.throws(() => check(link + '\nhttps://youtu.be/hC2K2Mi1SKA'), /non-allowlisted host/i);
  assert.throws(() => check(link + '\nhttps://github.com/not-owner/a'), /BeatAPI/);
  for (const label of ['server.json', 'SKILL.md']) {
    assert.throws(() => assertOnlyAllowedHttpsUrls(link, label), /non-allowlisted host/i);
  }
});
