import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getTtsLangTag,
  pickBestVoiceForLanguage,
  splitSpeechIntoChunks,
  stripMarkdownForSpeech,
} from '../../src/lib/speechText.ts';

test('stripMarkdownForSpeech removes markdown syntax, raw URLs, HTML, and code fences naturally', () => {
  const md = [
    '# Operating Systems',
    '',
    'An **operating system** manages *hardware* and `processes`.',
    '',
    '- Process management',
    '- Memory management',
    '',
    '| Feature | Purpose |',
    '| --- | --- |',
    '| Scheduling | Allocates CPU |',
    '',
    'Read [the docs](https://example.com/os) or visit https://campus.example.edu/info.',
    '',
    '```python',
    'def hello():',
    '    print("hi")',
    '```',
  ].join('\n');

  const spoken = stripMarkdownForSpeech(md);
  assert.equal(spoken.includes('#'), false);
  assert.equal(spoken.includes('**'), false);
  assert.equal(spoken.includes('```'), false);
  assert.equal(spoken.includes('https://'), false);
  assert.equal(spoken.includes('|'), false);
  assert.equal(spoken.includes('Operating Systems.'), true);
  assert.equal(spoken.includes('operating system manages hardware and processes'), true);
  assert.equal(spoken.includes('Process management.'), true);
  assert.equal(spoken.includes('the docs'), true);
  assert.equal(spoken.includes('Code block omitted.'), true);
});

test('splitSpeechIntoChunks splits long responses cleanly on sentence and word boundaries', () => {
  assert.deepEqual(splitSpeechIntoChunks('   '), []);
  assert.deepEqual(splitSpeechIntoChunks('Short answer.', 220), ['Short answer.']);

  const long =
    'Sentence one explains Python loops clearly. ' +
    'Sentence two explains while loops with termination conditions. ' +
    'Sentence three covers nested iteration examples in detail. ' +
    'Sentence four describes break and continue statements clearly.';
  const chunks = splitSpeechIntoChunks(long, 110);
  assert.ok(chunks.length >= 2);
  for (const c of chunks) {
    assert.ok(c.length <= 110, `Chunk exceeded max length: ${c.length}`);
  }
  assert.equal(chunks.join(' '), long);

  // Handles single very long sentence with no punctuation
  const noPunct = 'word '.repeat(60).trim();
  const wordChunks = splitSpeechIntoChunks(noPunct, 80);
  assert.ok(wordChunks.length >= 3);
  for (const c of wordChunks) assert.ok(c.length <= 80);
});

test('pickBestVoiceForLanguage prefers exact locale and local-service voices, handles missing gracefully', () => {
  const voices = [
    { name: 'Google US English', lang: 'en-US', localService: false },
    { name: 'Local Hindi', lang: 'hi-IN', localService: true },
    { name: 'Remote Hindi', lang: 'hi-IN', localService: false },
    { name: 'Kannada Generic', lang: 'kn', localService: true },
  ];

  const hi = pickBestVoiceForLanguage(voices, 'hi-IN');
  assert.equal(hi.matched, true);
  assert.equal(hi.voice?.name, 'Local Hindi');

  const kn = pickBestVoiceForLanguage(voices, 'kn-IN');
  assert.equal(kn.matched, true);
  assert.equal(kn.voice?.name, 'Kannada Generic');

  const ml = pickBestVoiceForLanguage(voices, 'ml-IN');
  assert.equal(ml.matched, false);
  assert.equal(ml.voice, null);

  assert.equal(getTtsLangTag('hi'), 'hi-IN');
  assert.equal(getTtsLangTag('kn'), 'kn-IN');
  assert.equal(getTtsLangTag('ur'), 'ur-PK');
  assert.equal(getTtsLangTag('en'), 'en-IN');
});
