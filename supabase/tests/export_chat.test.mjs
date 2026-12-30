import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildExportFileName,
  cleanMarkdownForPlainText,
  formatConversationAsMarkdown,
  formatConversationAsTxt,
  getExportableMessages,
} from '../../src/lib/exportFormatters.ts';

test('buildExportFileName produces clean safe filenames matching CampusGenie_<Title>.<ext>', () => {
  assert.equal(
    buildExportFileName('Python Unit 2 Notes', 'pdf'),
    'CampusGenie_Python_Unit_2_Notes.pdf',
  );
  assert.equal(
    buildExportFileName('OS / CPU Scheduling: 2024?', 'txt'),
    'CampusGenie_OS_CPU_Scheduling_2024.txt',
  );
  assert.equal(buildExportFileName('   ', 'md'), 'CampusGenie_Conversation.md');
});

test('getExportableMessages filters system notices, sorts chronologically, and uses displayed text', () => {
  const messages = [
    {
      id: 'm3',
      conversationId: 'c1',
      role: 'assistant',
      status: 'answered',
      content: 'Second answer',
      citations: [{ documentId: 'd1', title: 'Python Handbook', pageNumber: 4, chunkId: 'k1' }],
      createdAt: '2026-12-30T10:02:00Z',
    },
    {
      id: 'm2',
      conversationId: 'c1',
      role: 'assistant',
      status: 'system_notice',
      content: 'Uploaded file notice',
      createdAt: '2026-12-30T10:01:00Z',
    },
    {
      id: 'm1',
      conversationId: 'c1',
      role: 'user',
      content: 'Explain Python loops',
      createdAt: '2026-12-30T10:00:00Z',
    },
  ];

  const exportable = getExportableMessages(messages, (m) =>
    m.id === 'm3' ? 'Translated answer' : m.content,
  );
  assert.equal(exportable.length, 2);
  assert.equal(exportable[0].role, 'user');
  assert.equal(exportable[0].content, 'Explain Python loops');
  assert.equal(exportable[1].role, 'assistant');
  assert.equal(exportable[1].content, 'Translated answer');
});

test('TXT and Markdown exports preserve complete messages, sources, lists, and code blocks', () => {
  const exportedAt = new Date('2026-12-30T09:00:00.000Z');
  const exportable = [
    {
      role: 'user',
      content: 'Write a for loop example in Python.',
      citations: [],
      createdAt: '2026-12-30T08:55:00Z',
    },
    {
      role: 'assistant',
      content: [
        '## For Loop',
        'A **for loop** iterates over a sequence:',
        '- Lists',
        '- Strings',
        '```python',
        'for i in range(5):',
        '    print(i)',
        '```',
      ].join('\n'),
      citations: [{ documentId: 'd1', title: 'Python Notes', pageNumber: 12, chunkId: 'ch1' }],
      createdAt: '2026-12-30T08:56:00Z',
    },
  ];

  const txt = formatConversationAsTxt({
    title: 'Python Unit 2 Notes',
    messages: exportable,
    exportedAt,
  });
  assert.equal(txt.includes('CampusGenie Assistance'), true);
  assert.equal(txt.includes('Title: Python Unit 2 Notes'), true);
  assert.equal(txt.includes('##'), false);
  assert.equal(txt.includes('**'), false);
  assert.equal(txt.includes('```'), false);
  assert.equal(txt.includes('• Lists'), true);
  assert.equal(txt.includes('for i in range(5):'), true);
  assert.equal(txt.includes('Python Notes (p. 12)'), true);

  const md = formatConversationAsMarkdown({
    title: 'Python Unit 2 Notes',
    messages: exportable,
    exportedAt,
  });
  assert.equal(md.includes('# Python Unit 2 Notes'), true);
  assert.equal(md.includes('## You'), true);
  assert.equal(md.includes('## CampusGenie AI'), true);
  assert.equal(md.includes('```python'), true);
  assert.equal(md.includes('**for loop**'), true);
  assert.equal(md.includes('- Python Notes (p. 12)'), true);

  assert.equal(cleanMarkdownForPlainText(''), '');
});

