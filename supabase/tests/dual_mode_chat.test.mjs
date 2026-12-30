import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildClosedBookSystemPrompt,
  validateChatMode,
} from '../functions/_shared/rag.ts';

test('validateChatMode accepts rag and closed-book, defaults omitted to rag, rejects invalid modes', () => {
  assert.equal(validateChatMode(undefined), 'rag');
  assert.equal(validateChatMode(null), 'rag');
  assert.equal(validateChatMode('rag'), 'rag');
  assert.equal(validateChatMode('RAG'), 'rag');
  assert.equal(validateChatMode('closed-book'), 'closed-book');
  assert.equal(validateChatMode(' CLOSED-BOOK '), 'closed-book');

  assert.throws(() => validateChatMode('hybrid'), /Invalid chat mode/);
  assert.throws(() => validateChatMode('admin'), /Invalid chat mode/);
  assert.throws(() => validateChatMode(''), /Invalid chat mode/);
  assert.throws(() => validateChatMode(123), /Invalid chat mode/);
});

test('buildClosedBookSystemPrompt enforces no college-document verification or fake citations', () => {
  const prompt = buildClosedBookSystemPrompt({
    detailLevel: 'detailed',
    languagePreference: 'en',
  });
  assert.match(prompt, /General AI Mode \(Closed-Book\)/i);
  assert.match(prompt, /do NOT have access to the college's internal documents/i);
  assert.match(prompt, /NEVER invent fake citations/i);
  assert.match(prompt, /College Knowledge Mode \(RAG\)/i);
});

test('chat Edge Function separates handleRAGChat and handleClosedBookChat with zero RAG calls in closed-book', () => {
  const code = fs.readFileSync(path.resolve('supabase/functions/chat/index.ts'), 'utf8');
  assert.match(code, /async function handleRAGChat\(/);
  assert.match(code, /async function handleClosedBookChat\(/);
  assert.match(code, /validateChatMode\(/);
  assert.match(code, /if \(mode === 'closed-book'\)/);
  assert.match(code, /Conversation not found or access denied/);

  // Extract handleClosedBookChat body and prove it NEVER invokes embedTexts or match_document_chunks
  const start = code.indexOf('async function handleClosedBookChat');
  const end = code.indexOf('Deno.serve(');
  const closedBookBody = code.slice(start, end);
  assert.equal(/embedTexts\s*\(/.test(closedBookBody), false, 'Closed-Book must skip embeddings!');
  assert.equal(
    /match_document_chunks/.test(closedBookBody),
    false,
    'Closed-Book must skip pgvector search!',
  );
  assert.match(closedBookBody, /requestType:\s*'closed_book_chat'/);
});

test('migration 0010 adds chat_messages.mode cleanly with lock_timeout and paired rollback', () => {
  const sql = fs.readFileSync(
    path.resolve('supabase/migrations/0010_dual_mode_chat.sql'),
    'utf8',
  );
  assert.match(sql, /set\s+local\s+lock_timeout\s*=\s*'3s'/i);
  assert.match(sql, /add\s+column\s+if\s+not\s+exists\s+mode\s+text/i);
  assert.match(sql, /'closed-book'/);
  assert.match(sql, /'closed_book_chat'/);
  assert.match(sql, /not\s+valid/i);
  assert.match(sql, /validate\s+constraint/i);
  assert.equal(
    fs.existsSync(path.resolve('supabase/rollbacks/0010_down.sql')),
    true,
    'Missing rollback script 0010_down.sql',
  );
});
