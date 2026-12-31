import { useCallback, useEffect, useState } from 'react';
import { getSupabaseClient } from '../lib/supabaseClient';
import { useAuth } from './authContext';
import type {
  AnswerStatus,
  ChatMessage,
  ChatMode,
  Citation,
  ConversationSummary,
} from '../types/chat';

export function useConversations() {
  const supabase = getSupabaseClient();
  const { user } = useAuth();

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const refreshConversations = useCallback(async () => {
    if (!supabase || !user) {
      setConversations([]);
      return;
    }

    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from('conversations')
        .select('id, title, is_temporary, updated_at')
        .eq('user_id', user.id)
        .eq('is_temporary', false)
        .order('updated_at', { ascending: false })
        .limit(50);

      if (error || !data) {
        return;
      }

      setConversations(
        data.map((row) => ({
          id: row.id as string,
          title: row.title as string,
          isTemporary: Boolean(row.is_temporary),
          updatedAt: row.updated_at as string,
        })),
      );
    } finally {
      setIsLoading(false);
    }
  }, [supabase, user]);

  useEffect(() => {
    void refreshConversations();
  }, [refreshConversations]);

  const loadMessages = useCallback(
    async (conversationId: string): Promise<ChatMessage[]> => {
      if (!supabase || !user) return [];

      let rows: Array<Record<string, unknown>> | null = null;
      const primary = await supabase
        .from('chat_messages')
        .select('id, conversation_id, role, content, status, mode, citations, image_id, created_at')
        .eq('conversation_id', conversationId)
        .eq('user_id', user.id)
        .order('created_at', { ascending: true });

      if (primary.error && primary.error.code === '42703') {
        // Backwards compatibility if migration 0010 hasn't been run live yet
        const fallback = await supabase
          .from('chat_messages')
          .select('id, conversation_id, role, content, status, citations, image_id, created_at')
          .eq('conversation_id', conversationId)
          .eq('user_id', user.id)
          .order('created_at', { ascending: true });
        if (fallback.error || !fallback.data) return [];
        rows = fallback.data as Array<Record<string, unknown>>;
      } else {
        if (primary.error || !primary.data) return [];
        rows = primary.data as Array<Record<string, unknown>>;
      }

      return rows.map((row) => {
        const imageId = (row.image_id as string | null) ?? null;
        const role = row.role === 'user' ? 'user' : 'assistant';
        const mode: ChatMode = row.mode === 'closed-book' ? 'closed-book' : 'rag';
        return {
          id: row.id as string,
          conversationId: row.conversation_id as string,
          role,
          content: row.content as string,
          status: (row.status as AnswerStatus | null) ?? undefined,
          sourceType: imageId
            ? role === 'assistant'
              ? 'generated_image'
              : 'image'
            : 'rag',
          mode,
          citations: Array.isArray(row.citations) ? (row.citations as Citation[]) : [],
          imageId,
          createdAt: row.created_at as string,
        };
      });
    },
    [supabase, user],
  );

  const deleteConversation = useCallback(
    async (conversationId: string): Promise<{ error: string | null }> => {
      if (!supabase || !user) return { error: 'Not signed in.' };
      const { error } = await supabase
        .from('conversations')
        .delete()
        .eq('id', conversationId)
        .eq('user_id', user.id);

      if (error) return { error: error.message };
      setConversations((prev) => prev.filter((c) => c.id !== conversationId));
      return { error: null };
    },
    [supabase, user],
  );

  return {
    conversations,
    isLoading,
    refreshConversations,
    loadMessages,
    deleteConversation,
  };
}
