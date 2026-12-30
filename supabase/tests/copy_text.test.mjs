import assert from 'node:assert/strict';
import test from 'node:test';
import { formatMarkdownForCopy } from '../../src/lib/copyText.ts';

test('formatMarkdownForCopy removes Markdown symbols while preserving headings, lists, and paragraphs', () => {
  const md = [
    '## Python Loops',
    '',
    'Python supports **two** main *loop* structures using `for` and `while`.',
    '',
    '- Used for sequence iteration',
    '- Supports `break` and `continue`',
    '',
    '1. First initialize counter',
    '2. Repeat until condition is false',
    '',
    '| Loop | Use Case |',
    '| --- | --- |',
    '| for | Known count |',
    '',
    '```python',
    'for i in range(3):',
    '    print(i)',
    '```',
  ].join('\n');

  const cleaned = formatMarkdownForCopy(md);
  assert.equal(cleaned.includes('##'), false);
  assert.equal(cleaned.includes('**'), false);
  assert.equal(cleaned.includes('```'), false);
  assert.equal(cleaned.includes('Python Loops'), true);
  assert.equal(cleaned.includes('Python supports two main loop structures using for and while.'), true);
  assert.equal(cleaned.includes('• Used for sequence iteration'), true);
  assert.equal(cleaned.includes('1. First initialize counter'), true);
  assert.equal(cleaned.includes('2. Repeat until condition is false'), true);
  assert.equal(cleaned.includes('for | Known count'), true);
  assert.equal(cleaned.includes('for i in range(3):'), true);
  assert.equal(cleaned.includes('---'), false);
});

test('formatMarkdownForCopy handles empty text and collapses duplicate blank lines', () => {
  assert.equal(formatMarkdownForCopy('   \n  '), '');
  assert.equal(formatMarkdownForCopy('Line 1\n\n\n\nLine 2'), 'Line 1\n\nLine 2');
});
