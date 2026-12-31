import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  detectImageAspectRatio,
  detectImageGenerationIntent,
  detectImageStyle,
  enhanceEducationalImagePrompt,
} from '../../src/lib/imageGenerationIntent.ts';

test('normal informational questions do NOT trigger automatic image generation', () => {
  assert.equal(detectImageGenerationIntent('Explain the water cycle.').isImageRequest, false);
  assert.equal(detectImageGenerationIntent('What is an image generator?').isImageRequest, false);
  assert.equal(detectImageGenerationIntent('How does a JPEG image file store pixels?').isImageRequest, false);
  assert.equal(detectImageGenerationIntent('Draw a conclusion from the data.').isImageRequest, false);
  assert.equal(detectImageGenerationIntent('What is DBMS architecture?').isImageRequest, false);
});

test('explicit image-generation requests activate automatically with right style and aspect ratio', () => {
  const water = detectImageGenerationIntent('Generate an image of the water cycle.');
  assert.equal(water.isImageRequest, true);
  assert.equal(water.isCombinedTextAndImage, false);
  assert.equal(water.style, 'Educational Illustration');

  const net3d = detectImageGenerationIntent('Create a 3D illustration of a computer network.');
  assert.equal(net3d.isImageRequest, true);
  assert.equal(net3d.style, '3D Illustration');

  const dbms = detectImageGenerationIntent('Create a diagram of DBMS architecture.');
  assert.equal(dbms.isImageRequest, true);
  assert.equal(dbms.style, 'Technical Diagram');

  const poster = detectImageGenerationIntent('Generate an educational realistic poster about cybersecurity.');
  assert.equal(poster.isImageRequest, true);
  assert.equal(poster.style, 'Realistic');
  assert.equal(poster.aspectRatio, '9:16');

  const viz = detectImageGenerationIntent('Visualize the OSI model in widescreen.');
  assert.equal(viz.isImageRequest, true);
  assert.equal(viz.style, 'Technical Diagram');
  assert.equal(viz.aspectRatio, '16:9');
});

test('combined text + diagram requests trigger BOTH text explanation and inline image generation', () => {
  const osi = detectImageGenerationIntent('Explain the OSI model and generate its diagram.');
  assert.equal(osi.isImageRequest, true);
  assert.equal(osi.isCombinedTextAndImage, true);
  assert.equal(osi.style, 'Technical Diagram');

  const enhanced = enhanceEducationalImagePrompt('OSI model', 'Technical Diagram');
  assert.match(enhanced, /OSI model/);
  assert.match(enhanced, /Technical Diagram/);
  assert.match(enhanced, /student-appropriate/i);
});

test('style and aspect ratio detection cover all required options cleanly', () => {
  assert.equal(detectImageStyle('cartoon illustration of atoms'), 'Cartoon');
  assert.equal(detectImageStyle('digital art of neural networks'), 'Digital Art');
  assert.equal(detectImageAspectRatio('16:9 banner'), '16:9');
  assert.equal(detectImageAspectRatio('4:3 slide'), '4:3');
  assert.equal(detectImageAspectRatio('3:4 card'), '3:4');
  assert.equal(detectImageAspectRatio('simple diagram'), '1:1');
});

test('generate-image Edge Function enforces auth, rate limit, safety checks, and private Storage', () => {
  const code = fs.readFileSync(
    path.resolve('supabase/functions/generate-image/index.ts'),
    'utf8',
  );
  assert.match(code, /requireAuth\s*\(/);
  assert.match(code, /checkRateLimit\(auth\.adminClient,\s*auth\.user\.id,\s*'image_gen',\s*10,\s*10\)/);
  assert.match(code, /UNSAFE_PROMPT_RE/);
  assert.match(code, /from\('campus-images'\)/);
  assert.match(code, /from\('chat_images'\)/);
  assert.match(code, /Conversation not found or access denied/);
  assert.equal(fs.existsSync(path.resolve('supabase/rollbacks/0011_down.sql')), true);
});
