import {
  checkRateLimit,
  HttpError,
  logUsage,
  readBoundedJson,
  requireAuth,
} from '../_shared/auth.ts';
import { errorResponse, handleCorsPreflight, jsonResponse } from '../_shared/cors.ts';
import { generateImage } from '../_shared/gemini.ts';
import { sanitizeModelAnswer, validateChatMode, type ChatMode } from '../_shared/rag.ts';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ALLOWED_STYLES = new Set([
  'Realistic',
  '3D Illustration',
  'Cartoon',
  'Digital Art',
  'Educational Illustration',
  'Technical Diagram',
]);

const ALLOWED_ASPECT_RATIOS = new Set(['1:1', '16:9', '9:16', '4:3', '3:4']);

// Basic server-side blocklist complementing Gemini's built-in safety filters
const UNSAFE_PROMPT_RE =
  /\b(nsfw|nude|naked|porn|explicit\s+sex|gore|self[- ]harm|suicide|bomb[- ]making|weapon\s+blueprint)\b/i;

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

Deno.serve(async (req) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  const origin = req.headers.get('Origin');

  try {
    if (req.method !== 'POST') {
      throw new HttpError(405, 'Method not allowed.');
    }

    const auth = await requireAuth(req);

    // Strict independent rate limit: max 10 generated images per 10 minutes per user
    await checkRateLimit(auth.adminClient, auth.user.id, 'image_gen', 10, 10);

    const body = await readBoundedJson<{
      prompt?: unknown;
      enhancedPrompt?: unknown;
      style?: unknown;
      aspectRatio?: unknown;
      conversationId?: string | null;
      mode?: unknown;
      temporaryChat?: boolean;
      tempSessionToken?: string | null;
      persistUserMessage?: boolean;
      originalMessage?: unknown;
    }>(req, 32768);

    const rawPrompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (rawPrompt.length < 4) {
      throw new HttpError(400, 'Please provide a clear description for the image (at least 4 characters).');
    }
    if (rawPrompt.length > 1000) {
      throw new HttpError(400, 'Image description exceeds the maximum length (1000 characters).');
    }
    if (UNSAFE_PROMPT_RE.test(rawPrompt)) {
      throw new HttpError(400, 'This image request violates CampusGenie safety guidelines.');
    }

    const style =
      typeof body.style === 'string' && ALLOWED_STYLES.has(body.style.trim())
        ? body.style.trim()
        : 'Educational Illustration';
    const aspectRatio =
      typeof body.aspectRatio === 'string' && ALLOWED_ASPECT_RATIOS.has(body.aspectRatio.trim())
        ? (body.aspectRatio.trim() as '1:1' | '16:9' | '9:16' | '4:3' | '3:4')
        : '1:1';

    let mode: ChatMode = 'rag';
    try {
      mode = validateChatMode(body.mode);
    } catch (e) {
      throw new HttpError(400, e instanceof Error ? e.message : 'Invalid mode.');
    }

    const enhancedPrompt =
      typeof body.enhancedPrompt === 'string' && body.enhancedPrompt.trim().length > 0
        ? body.enhancedPrompt.trim().slice(0, 1500)
        : `${rawPrompt}. Style: ${style}. Educational, clear, safe, student-friendly visual. No watermarks.`;

    if (UNSAFE_PROMPT_RE.test(enhancedPrompt)) {
      throw new HttpError(400, 'This image request violates CampusGenie safety guidelines.');
    }

    const temporaryChat = Boolean(body.temporaryChat);
    const tempSessionToken =
      typeof body.tempSessionToken === 'string' &&
      /^[a-zA-Z0-9-]{8,64}$/.test(body.tempSessionToken.trim())
        ? body.tempSessionToken.trim()
        : null;

    // Conversation ownership verification (reject unauthorized IDs!)
    let activeConversationId: string | null = null;
    if (!temporaryChat) {
      if (body.conversationId) {
        const convId = String(body.conversationId).trim();
        if (!UUID_REGEX.test(convId)) {
          throw new HttpError(400, 'Invalid conversationId.');
        }
        const { data: existingConv } = await auth.userClient
          .from('conversations')
          .select('id')
          .eq('id', convId)
          .eq('user_id', auth.user.id)
          .maybeSingle();
        if (!existingConv?.id) {
          throw new HttpError(404, 'Conversation not found or access denied.');
        }
        activeConversationId = existingConv.id;
      } else {
        const autoTitle = rawPrompt.replace(/\s+/g, ' ').slice(0, 64) || 'Generated image';
        const { data: newConv } = await auth.userClient
          .from('conversations')
          .insert({
            user_id: auth.user.id,
            title: autoTitle,
            is_temporary: false,
          })
          .select('id')
          .single();
        activeConversationId = newConv?.id ?? null;
      }

      if (activeConversationId && body.persistUserMessage !== false) {
        const userText =
          typeof body.originalMessage === 'string' && body.originalMessage.trim()
            ? body.originalMessage.trim().slice(0, 2000)
            : rawPrompt;
        await auth.userClient.from('chat_messages').insert({
          conversation_id: activeConversationId,
          user_id: auth.user.id,
          role: 'user',
          content: userText,
          mode,
        });
      }
    }

    // Call real server-side Gemini image generation API
    const generated = await generateImage({
      prompt: enhancedPrompt,
      aspectRatio,
    });

    const imageBytes = base64ToUint8Array(generated.base64Data);
    const maxBytes = 10 * 1024 * 1024;
    if (imageBytes.byteLength === 0 || imageBytes.byteLength > maxBytes) {
      throw new HttpError(502, 'Generated image size is invalid or exceeds the storage limit.');
    }

    const imageId = crypto.randomUUID();
    const ext =
      generated.mimeType === 'image/jpeg'
        ? 'jpg'
        : generated.mimeType === 'image/webp'
          ? 'webp'
          : 'png';
    const filePath = `${auth.user.id}/generated/${imageId}.${ext}`;
    const originalName = `generated_${imageId.slice(0, 8)}.${ext}`;

    // Store generated image inside existing private `campus-images` bucket
    const { error: uploadErr } = await auth.adminClient.storage
      .from('campus-images')
      .upload(filePath, imageBytes, {
        contentType: generated.mimeType,
        upsert: false,
      });

    if (uploadErr) {
      throw new HttpError(
        500,
        'Could not store generated image. Confirm migration 0005_chat_images.sql is applied.',
      );
    }

    const expiresAt = temporaryChat
      ? new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString()
      : null;

    // Persist metadata in existing `public.chat_images` table (zero duplicate tables!)
    const { error: metaErr } = await auth.adminClient.from('chat_images').insert({
      id: imageId,
      user_id: auth.user.id,
      conversation_id: activeConversationId,
      file_path: filePath,
      original_name: originalName,
      mime_type: generated.mimeType,
      file_size: imageBytes.byteLength,
      is_temporary: temporaryChat,
      session_token: temporaryChat ? tempSessionToken : null,
      expires_at: expiresAt,
    });

    if (metaErr) {
      // Clean up orphaned Storage object
      await auth.adminClient.storage.from('campus-images').remove([filePath]);
      throw new HttpError(500, 'Could not record generated image metadata.');
    }

    // Create short-lived signed URL scoped strictly to this response
    const { data: signedData } = await auth.adminClient.storage
      .from('campus-images')
      .createSignedUrl(filePath, 3600);

    const caption = sanitizeModelAnswer(generated.captionText) ||
      `Generated ${style.toLowerCase()} for: "${rawPrompt}"`;

    let messageId: string | null = null;
    if (!temporaryChat && activeConversationId) {
      const { data: msgRow } = await auth.userClient
        .from('chat_messages')
        .insert({
          conversation_id: activeConversationId,
          user_id: auth.user.id,
          role: 'assistant',
          content: caption,
          status: 'answered',
          mode,
          citations: [],
          image_id: imageId,
        })
        .select('id')
        .single();
      messageId = msgRow?.id ?? null;

      await auth.userClient
        .from('conversations')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', activeConversationId);
    }

    await logUsage(auth.adminClient, {
      userId: auth.user.id,
      requestType: 'image_gen',
      inputTokens: generated.usage.inputTokens,
      outputTokens: generated.usage.outputTokens,
    });

    return jsonResponse(
      {
        conversationId: activeConversationId,
        messageId,
        imageId,
        signedUrl: signedData?.signedUrl ?? null,
        mimeType: generated.mimeType,
        caption,
        prompt: rawPrompt,
        style,
        aspectRatio,
        mode,
      },
      200,
      origin,
    );
  } catch (err) {
    if (err instanceof HttpError) {
      return errorResponse(err.message, err.status, origin);
    }
    console.error('generate-image function error:', err instanceof Error ? err.message : 'unknown');
    return errorResponse('An error occurred while generating your image.', 500, origin);
  }
});
