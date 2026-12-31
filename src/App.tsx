import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router-dom';
import {
  BookMarked,
  Briefcase,
  Bus,
  CalendarRange,
  ClipboardList,
  FileBadge2,
  Loader2,
  Megaphone,
  SearchCheck,
  Users,
  X,
} from 'lucide-react';
import { AppShell } from './components/layout/AppShell';
import { ChatView } from './components/chat/ChatView';
import { SettingsView } from './components/pages/SettingsView';
import { AuthProvider } from './components/auth/AuthProvider';
import { AuthModal } from './components/auth/AuthModal';
import { AuthCallback } from './components/auth/AuthCallback';
import { DocumentPreviewModal } from './components/library/DocumentPreviewModal';
import { UploadModal } from './components/library/UploadModal';
import { useAuth } from './hooks/authContext';
import { useConversations } from './hooks/useConversations';
import { useDocuments } from './hooks/useDocuments';
import { useImages } from './hooks/useImages';
import { useLocalTranslation } from './hooks/useLocalTranslation';
import { useTheme } from './hooks/useTheme';
import { getSupabaseClient } from './lib/supabaseClient';
import {
  detectImageGenerationIntent,
  enhanceEducationalImagePrompt,
  type ImageAspectRatio,
  type ImageIntentResult,
  type ImageStyle,
} from './lib/imageGenerationIntent';
import type { SelectedChatImage } from './components/chat/Composer';
import type {
  AnswerStatus,
  ChatMessage,
  ChatMode,
  Citation,
  RetrievalScope,
} from './types/chat';
import type { DocumentRecord } from './types/database';

const DocumentLibrary = lazy(() =>
  import('./components/library/DocumentLibrary').then((m) => ({
    default: m.DocumentLibrary,
  })),
);
const AdminDashboard = lazy(() =>
  import('./components/admin/AdminDashboard').then((m) => ({
    default: m.AdminDashboard,
  })),
);
const StudyPlannerView = lazy(() =>
  import('./components/planner/StudyPlannerView').then((m) => ({
    default: m.StudyPlannerView,
  })),
);
const SmartStudyView = lazy(() =>
  import('./components/study/SmartStudyView').then((m) => ({
    default: m.SmartStudyView,
  })),
);
const SmartPyqView = lazy(() =>
  import('./components/pyq/SmartPyqView').then((m) => ({
    default: m.SmartPyqView,
  })),
);
const CampusEventsView = lazy(() =>
  import('./components/events/CampusEventsView').then((m) => ({
    default: m.CampusEventsView,
  })),
);
const CollegeServicePage = lazy(() =>
  import('./components/services/CollegeServicePage').then((m) => ({
    default: m.CollegeServicePage,
  })),
);

function RouteLoadingFallback() {
  return (
    <div className="flex flex-1 items-center justify-center p-8 text-sm text-ink-muted">
      <Loader2 className="mr-2 h-4 w-4 animate-spin text-accent" aria-hidden="true" />
      Loading view...
    </div>
  );
}

function makeId() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
}

function ConversationRouteSync({ onLoad }: { onLoad: (id: string) => void }) {
  const { conversationId } = useParams<{ conversationId: string }>();
  useEffect(() => {
    if (conversationId) {
      onLoad(conversationId);
    }
  }, [conversationId, onLoad]);
  return null;
}

function AppContent() {
  const { theme, toggleTheme } = useTheme();
  const { sessionNotice, clearSessionNotice, user, openAuthModal } = useAuth();
  const docs = useDocuments();
  const images = useImages();
  const history = useConversations();
  const localTranslation = useLocalTranslation(Boolean(user));
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isTemporaryChat, setIsTemporaryChat] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [loadingLabel, setLoadingLabel] = useState('Searching authorized documents...');
  const [tempSessionToken, setTempSessionToken] = useState(() => makeId());
  const selectConvRequestRef = useRef(0);
  const lastSyncedRouteIdRef = useRef<string | null>(null);
  const [isChatUploadOpen, setIsChatUploadOpen] = useState(false);
  const [sourcePreview, setSourcePreview] = useState<{
    document: DocumentRecord;
    citation: Citation;
  } | null>(null);
  const [appToast, setAppToast] = useState<string | null>(null);
  const [language, setLanguage] = useState('auto');
  const [chatMode, setChatMode] = useState<ChatMode>('rag');
  const [scope, setScope] = useState<RetrievalScope>({
    mode: 'all_permitted',
    selectedDocumentIds: [],
  });

  // Clear in-memory chat, temp session token, & selection immediately on sign-out.
  useEffect(() => {
    if (!user) {
      setActiveConversationId(null);
      setMessages([]);
      setSourcePreview(null);
      setIsTemporaryChat(false);
      setTempSessionToken(makeId());
      setScope({ mode: 'all_permitted', selectedDocumentIds: [] });
    }
  }, [user]);

  const cleanupCurrentTempSession = useCallback(async () => {
    const token = tempSessionToken;
    const supabase = getSupabaseClient();
    const hasTempDocs = docs.tempDocs.some((d) => d.session_token === token);
    if (hasTempDocs && supabase && user) {
      const { error } = await supabase.functions.invoke('cleanup-temporary', {
        body: { sessionToken: token },
      });
      if (error) {
        await docs.cleanupTemporaryDocs(token);
      } else {
        await docs.refresh();
      }
    }
    await images.cleanupTempImages(token);
    setTempSessionToken(makeId());
  }, [tempSessionToken, docs, images, user]);

  // Warn before closing tab if temporary uploads are active
  useEffect(() => {
    const hasTemp =
      isTemporaryChat && docs.tempDocs.some((d) => d.session_token === tempSessionToken);
    if (!hasTemp) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isTemporaryChat, docs.tempDocs, tempSessionToken]);

  const availableDocuments = useMemo(
    () => [...docs.privateDocs, ...docs.sharedDocs, ...docs.tempDocs],
    [docs.privateDocs, docs.sharedDocs, docs.tempDocs],
  );

  const handleNewChat = () => {
    selectConvRequestRef.current += 1;
    lastSyncedRouteIdRef.current = null;
    if (isTemporaryChat) {
      void cleanupCurrentTempSession();
    }
    setActiveConversationId(null);
    setMessages([]);
  };

  const handleSelectConversation = useCallback(
    async (id: string) => {
      const requestId = ++selectConvRequestRef.current;
      if (isTemporaryChat) {
        await cleanupCurrentTempSession();
        if (selectConvRequestRef.current !== requestId) return;
        setIsTemporaryChat(false);
      }
      setActiveConversationId(id);
      const loaded = await history.loadMessages(id);
      // Discard stale fetch if the user switched to another conversation while loading.
      if (selectConvRequestRef.current !== requestId) return;
      // Resolve short-lived authorized signed URLs for both uploaded user images and AI-generated assistant images
      const hydrated = await Promise.all(
        loaded.map(async (m) => {
          if (m.imageId) {
            const signedUrl = await images.getSignedImageUrl(m.imageId);
            return { ...m, imagePreviewUrl: signedUrl };
          }
          return m;
        }),
      );
      if (selectConvRequestRef.current !== requestId) return;
      setMessages(hydrated);
    },
    [isTemporaryChat, cleanupCurrentTempSession, history, images],
  );

  const handleRouteSync = useCallback(
    (id: string) => {
      if (!user || lastSyncedRouteIdRef.current === id) return;
      lastSyncedRouteIdRef.current = id;
      void handleSelectConversation(id);
    },
    [user, handleSelectConversation],
  );

  const handleDeleteConversation = async (id: string) => {
    const confirmed = window.confirm('Delete this saved conversation?');
    if (!confirmed) return;
    const { error } = await history.deleteConversation(id);
    if (error) {
      setAppToast(error);
      return;
    }
    if (activeConversationId === id) {
      setActiveConversationId(null);
      setMessages([]);
    }
  };

  const handleToggleTemporaryChat = () => {
    if (isTemporaryChat) {
      void cleanupCurrentTempSession();
      setIsTemporaryChat(false);
      setMessages([]);
      setActiveConversationId(null);
      setAppToast('Temporary chat ended. Temporary uploads are cleaned up.');
    } else {
      setIsTemporaryChat(true);
      setActiveConversationId(null);
      setMessages([]);
    }
  };

  const sendImageQuery = async (content: string, image: SelectedChatImage) => {
    const supabase = getSupabaseClient();
    const convId = activeConversationId ?? 'local-draft';
    const userMsg: ChatMessage = {
      id: makeId(),
      conversationId: convId,
      role: 'user',
      content: content || `Analyze image: ${image.info.displayName}`,
      sourceType: 'image',
      imageName: image.info.displayName,
      imagePreviewUrl: image.previewUrl,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);

    if (!supabase || !user) {
      setMessages((prev) => [
        ...prev,
        {
          id: makeId(),
          conversationId: convId,
          role: 'assistant',
          status: 'system_notice',
          content: 'Please sign in to upload images and run private image analysis.',
          createdAt: new Date().toISOString(),
        },
      ]);
      return;
    }

    setIsSending(true);
    setLoadingLabel('Uploading and inspecting image...');
    try {
      const { image: uploaded, error: uploadErr } = await images.uploadChatImage({
        file: image.file,
        info: image.info,
        isTemporary: isTemporaryChat,
        tempSessionToken,
        conversationId: isTemporaryChat ? null : activeConversationId,
      });

      if (uploadErr || !uploaded) {
        setMessages((prev) => [
          ...prev,
          {
            id: makeId(),
            conversationId: convId,
            role: 'assistant',
            status: 'system_notice',
            content: uploadErr ?? 'Could not upload image. Ensure migration 0005 is applied.',
            createdAt: new Date().toISOString(),
          },
        ]);
        return;
      }

      // Replace local object URL with short-lived authorized signed URL for session durability
      if (uploaded.signedUrl) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === userMsg.id
              ? { ...m, imageId: uploaded.id, imagePreviewUrl: uploaded.signedUrl }
              : m,
          ),
        );
      }

      const { data, error } = await supabase.functions.invoke<{
        conversationId?: string | null;
        messageId?: string | null;
        answer?: string;
        status?: Exclude<AnswerStatus, 'system_notice'>;
        error?: string;
      }>('analyze-image', {
        body: {
          imageId: uploaded.id,
          conversationId: isTemporaryChat ? null : activeConversationId,
          message: content,
          temporaryChat: isTemporaryChat,
          detailLevel: 'concise',
        },
      });

      if (error || !data || data.error) {
        let errText = data?.error || error?.message || 'Image analysis failed.';
        const errObj = error as { name?: string; context?: Response } | null;
        if (errObj?.name === 'FunctionsHttpError' && errObj.context) {
          try {
            const parsed = (await errObj.context.clone().json()) as { error?: string };
            if (parsed?.error) errText = parsed.error;
          } catch {
            // Keep default message
          }
        }
        setMessages((prev) => [
          ...prev,
          {
            id: makeId(),
            conversationId: convId,
            role: 'assistant',
            status: 'system_notice',
            content: errText,
            createdAt: new Date().toISOString(),
          },
        ]);
        return;
      }

      if (!isTemporaryChat && data.conversationId) {
        setActiveConversationId(data.conversationId);
        void history.refreshConversations();
      }

      const assistantMsgId = data.messageId ?? makeId();
      const assistantAnswer = data.answer ?? '';

      setMessages((prev) => [
        ...prev,
        {
          id: assistantMsgId,
          conversationId: data.conversationId ?? convId,
          role: 'assistant',
          status: 'answered',
          sourceType: 'image',
          imageId: uploaded.id,
          content: assistantAnswer,
          citations: [],
          createdAt: new Date().toISOString(),
        },
      ]);

      // Auto-translate locally on-device if the student selected an Indian language
      if (localTranslation.selectedLanguage !== 'en' && assistantAnswer) {
        void localTranslation.translateMessage(
          assistantMsgId,
          assistantAnswer,
          localTranslation.selectedLanguage,
          'en',
        );
      }
    } finally {
      setIsSending(false);
    }
  };

  const sendGroundedQuery = async (
    content: string,
    detailLevel: 'concise' | 'detailed' = 'concise',
  ): Promise<string | null> => {
    const supabase = getSupabaseClient();
    const convId = activeConversationId ?? 'local-draft';

    const activeMode: ChatMode = chatMode;
    const userMsg: ChatMessage = {
      id: makeId(),
      conversationId: convId,
      role: 'user',
      mode: activeMode,
      content,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);

      if (!supabase || !user) {
        setMessages((prev) => [
          ...prev,
          {
            id: makeId(),
            conversationId: convId,
            role: 'assistant',
            status: 'system_notice',
            mode: activeMode,
            content: !supabase
              ? 'The backend connection is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.local and deploy the Edge Functions to enable answers.'
              : 'Please sign in to ask questions in College Knowledge or General AI Mode.',
            createdAt: new Date().toISOString(),
          },
        ]);
        return null;
      }

    setIsSending(true);
    setLoadingLabel(
      activeMode === 'closed-book'
        ? 'Generating response using General AI Mode...'
        : 'Searching authorized documents...',
    );
    try {
      const selectedDocumentIds =
        activeMode === 'rag' && scope.mode === 'selected'
          ? scope.selectedDocumentIds
          : [];

      const { data, error } = await supabase.functions.invoke<{
        conversationId?: string | null;
        messageId?: string | null;
        mode?: ChatMode;
        answer?: string;
        status?: Exclude<AnswerStatus, 'system_notice'>;
        citations?: Citation[];
        error?: string;
      }>('chat', {
        body: {
          conversationId: isTemporaryChat ? null : activeConversationId,
          message: content,
          mode: activeMode,
          selectedDocumentIds,
          privateOnly: activeMode === 'rag' && scope.mode === 'private_only',
          languagePreference: language,
          temporaryChat: isTemporaryChat,
          tempSessionToken,
          detailLevel,
        },
      });

      if (error || !data || data.error) {
        let errText = data?.error || error?.message || '';
        const errObj = error as { name?: string; context?: Response } | null;
        if (errObj?.name === 'FunctionsHttpError' && errObj.context) {
          try {
            const parsed = (await errObj.context.clone().json()) as { error?: string };
            if (parsed?.error) errText = parsed.error;
          } catch {
            // Keep default below
          }
        }
        setMessages((prev) => [
          ...prev,
          {
            id: makeId(),
            conversationId: convId,
            role: 'assistant',
            status: 'system_notice',
            mode: activeMode,
            content:
              errText ||
              'Unable to reach the chat service right now. Your selected mode was not changed — please retry.',
            createdAt: new Date().toISOString(),
          },
        ]);
        return null;
      }

      const resolvedConversationId = !isTemporaryChat && data.conversationId
        ? data.conversationId
        : activeConversationId;

      if (!isTemporaryChat && data.conversationId) {
        setActiveConversationId(data.conversationId);
        void history.refreshConversations();
      }

      const assistantMsgId = data.messageId ?? makeId();
      const assistantAnswer = data.answer ?? '';
      const resolvedMode: ChatMode =
        data.mode === 'closed-book' ? 'closed-book' : activeMode;

      setMessages((prev) => [
        ...prev,
        {
          id: assistantMsgId,
          conversationId: data.conversationId ?? convId,
          role: 'assistant',
          status: data.status ?? 'not_found',
          sourceType: 'rag',
          mode: resolvedMode,
          content: assistantAnswer,
          citations:
            resolvedMode === 'closed-book'
              ? []
              : Array.isArray(data.citations)
                ? data.citations
                : [],
          createdAt: new Date().toISOString(),
        },
      ]);

      // Auto-translate locally on-device if the student selected an Indian language (original English is preserved).
      if (
        localTranslation.selectedLanguage !== 'en' &&
        data.status === 'answered' &&
        assistantAnswer
      ) {
        void localTranslation.translateMessage(
          assistantMsgId,
          assistantAnswer,
          localTranslation.selectedLanguage,
          'en',
        );
      }
      return resolvedConversationId;
    } finally {
      setIsSending(false);
    }
  };

  const generateInlineImage = async (
    intent: ImageIntentResult,
    opts?: {
      conversationIdOverride?: string | null;
      skipUserBubble?: boolean;
      persistUserMessage?: boolean;
    },
  ) => {
    const supabase = getSupabaseClient();
    const convId = opts?.conversationIdOverride ?? activeConversationId ?? 'local-draft';
    const activeMode: ChatMode = chatMode;

    if (!opts?.skipUserBubble) {
      setMessages((prev) => [
        ...prev,
        {
          id: makeId(),
          conversationId: convId,
          role: 'user',
          mode: activeMode,
          content: intent.originalMessage,
          createdAt: new Date().toISOString(),
        },
      ]);
    }

    if (!supabase || !user) {
      setMessages((prev) => [
        ...prev,
        {
          id: makeId(),
          conversationId: convId,
          role: 'assistant',
          status: 'system_notice',
          mode: activeMode,
          content: 'Please sign in to generate AI educational illustrations inside chat.',
          createdAt: new Date().toISOString(),
        },
      ]);
      return;
    }

    setIsSending(true);
    setLoadingLabel('🎨 Creating your image...');
    try {
      const enhancedPrompt = enhanceEducationalImagePrompt(intent.prompt, intent.style);
      const { data, error } = await supabase.functions.invoke<{
        conversationId?: string | null;
        messageId?: string | null;
        imageId?: string | null;
        signedUrl?: string | null;
        caption?: string;
        prompt?: string;
        style?: ImageStyle;
        aspectRatio?: ImageAspectRatio;
        error?: string;
      }>('generate-image', {
        body: {
          prompt: intent.prompt,
          enhancedPrompt,
          style: intent.style,
          aspectRatio: intent.aspectRatio,
          conversationId: isTemporaryChat
            ? null
            : (opts?.conversationIdOverride ?? activeConversationId),
          mode: activeMode,
          temporaryChat: isTemporaryChat,
          tempSessionToken,
          persistUserMessage: opts?.persistUserMessage ?? true,
          originalMessage: intent.originalMessage,
        },
      });

      if (error || !data || data.error || !data.signedUrl) {
        let errText = data?.error || error?.message || '';
        const errObj = error as { name?: string; context?: Response } | null;
        if (errObj?.name === 'FunctionsHttpError' && errObj.context) {
          try {
            const parsed = (await errObj.context.clone().json()) as { error?: string };
            if (parsed?.error) errText = parsed.error;
          } catch {
            // Keep default below
          }
        }
        setMessages((prev) => [
          ...prev,
          {
            id: makeId(),
            conversationId: convId,
            role: 'assistant',
            status: 'system_notice',
            mode: activeMode,
            content:
              errText ||
              'Could not generate the image right now. Please confirm the generate-image Edge Function is deployed and GEMINI_IMAGE_MODEL is enabled.',
            createdAt: new Date().toISOString(),
          },
        ]);
        return;
      }

      if (!isTemporaryChat && data.conversationId) {
        setActiveConversationId(data.conversationId);
        void history.refreshConversations();
      }

      setMessages((prev) => [
        ...prev,
        {
          id: data.messageId ?? makeId(),
          conversationId: data.conversationId ?? convId,
          role: 'assistant',
          status: 'answered',
          sourceType: 'generated_image',
          mode: activeMode,
          imageId: data.imageId ?? null,
          imagePreviewUrl: data.signedUrl,
          content: data.caption ?? `Generated illustration for: "${intent.prompt}"`,
          generatedPrompt: data.prompt ?? intent.prompt,
          generatedStyle: data.style ?? intent.style,
          generatedAspectRatio: data.aspectRatio ?? intent.aspectRatio,
          citations: [],
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  const handleRegenerateImage = (targetMessage: ChatMessage) => {
    const promptText = targetMessage.generatedPrompt ?? targetMessage.content;
    const style = (targetMessage.generatedStyle as ImageStyle | null) ?? 'Educational Illustration';
    const aspectRatio = (targetMessage.generatedAspectRatio as ImageAspectRatio | null) ?? '1:1';
    void generateInlineImage(
      {
        isImageRequest: true,
        isCombinedTextAndImage: false,
        prompt: promptText,
        style,
        aspectRatio,
        originalMessage: `Regenerate: ${promptText}`,
      },
      { skipUserBubble: true, persistUserMessage: false },
    );
  };

  const handleSendMessage = (content: string, image?: SelectedChatImage | null) => {
    if (image) {
      void sendImageQuery(content, image);
      return;
    }

    const intent = detectImageGenerationIntent(content);
    if (!intent.isImageRequest) {
      void sendGroundedQuery(content, 'concise');
      return;
    }

    if (intent.isCombinedTextAndImage) {
      // Combined request (e.g., "Explain the OSI model and generate its diagram."):
      // run normal text answer first in active mode, then generate inline diagram right below it.
      void (async () => {
        const convId = await sendGroundedQuery(content, 'concise');
        await generateInlineImage(intent, {
          conversationIdOverride: convId,
          skipUserBubble: true,
          persistUserMessage: false,
        });
      })();
      return;
    }

    // Pure image request — active RAG / Closed-Book mode is preserved untouched
    void generateInlineImage(intent);
  };

  const handleExplainMore = (targetMessage: ChatMessage) => {
    // Find the preceding user message to ask for a detailed explanation grounded in the same sources.
    const idx = messages.findIndex((m) => m.id === targetMessage.id);
    const prevUser = [...messages.slice(0, idx)].reverse().find((m) => m.role === 'user');
    const prompt = prevUser
      ? `Explain in detail: ${prevUser.content}`
      : 'Explain the previous answer in detail using only the available documents.';
    void sendGroundedQuery(prompt, 'detailed');
  };

  const handleSelectCitation = async (citation: Citation) => {
    const cached = availableDocuments.find((d) => d.id === citation.documentId);
    if (cached) {
      setSourcePreview({ document: cached, citation });
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase || !user) {
      setAppToast('Sign in to open the source preview.');
      return;
    }

    // Re-fetch under RLS so deleted, revoked, or unauthorized docs are cleanly blocked.
    const { data, error } = await supabase
      .from('documents')
      .select('*')
      .eq('id', citation.documentId)
      .maybeSingle();

    if (error || !data) {
      setAppToast('This source document is no longer available or you do not have access to it.');
      return;
    }

    setSourcePreview({ document: data as DocumentRecord, citation });
  };

  const handleFeedback = async (
    targetMessage: ChatMessage,
    rating: 'up' | 'down',
    comment?: string,
  ) => {
    const supabase = getSupabaseClient();
    if (!supabase || !user || isTemporaryChat) {
      setAppToast('Feedback is saved for signed-in users on persistent conversations.');
      return;
    }
    const { error } = await supabase.functions.invoke('feedback', {
      body: { messageId: targetMessage.id, rating, comment },
    });
    setAppToast(error ? 'Could not save feedback right now.' : 'Thanks for your feedback!');
  };

  const handleTranslate = async (targetMessage: ChatMessage, targetLanguage: string) => {
    // 100% ON-DEVICE translation only — NEVER calls Gemini or any external cloud translation API.
    await localTranslation.translateMessage(
      targetMessage.id,
      targetMessage.content,
      targetLanguage,
      'en',
    );
  };

  const handleAttachClick = () => {
    if (!user) {
      openAuthModal('signin');
      return;
    }
    setIsChatUploadOpen(true);
  };

  const chatTitle = isTemporaryChat
    ? 'Temporary chat'
    : messages.length > 0
      ? messages[0].content.slice(0, 48)
      : 'New chat';

  return (
    <>
      {(sessionNotice || appToast) && (
        <div
          role="status"
          className="fixed right-4 top-4 z-[55] flex max-w-sm items-center gap-2 rounded-xl border border-border bg-surface-elevated px-3.5 py-2.5 text-xs text-ink shadow-lg"
        >
          <span className="flex-1">{appToast ?? sessionNotice}</span>
          <button
            type="button"
            onClick={() => {
              setAppToast(null);
              clearSessionNotice();
            }}
            className="rounded-md p-1 text-ink-muted hover:bg-sidebar-hover hover:text-ink"
            aria-label="Dismiss notice"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      <AuthModal />

      <DocumentPreviewModal
        document={sourcePreview?.document ?? null}
        initialPage={sourcePreview?.citation.pageNumber ?? null}
        initialSection={sourcePreview?.citation.sectionTitle ?? null}
        chunkId={sourcePreview?.citation.chunkId ?? null}
        onClose={() => setSourcePreview(null)}
        getSignedUrl={docs.getSignedUrl}
      />

      <UploadModal
        isOpen={isChatUploadOpen}
        onClose={() => setIsChatUploadOpen(false)}
        fromChat
        defaultTemporary={isTemporaryChat}
        tempSessionToken={tempSessionToken}
        folders={docs.folders}
        findDuplicateByHash={docs.findDuplicateByHash}
        uploadSingleDocument={docs.uploadSingleDocument}
        onUploadComplete={(uploaded, wasTemporary) => {
          const convId = activeConversationId ?? 'local-draft';
          const names = uploaded.map((d) => d.title).join(', ');
          setMessages((prev) => [
            ...prev,
            {
              id: makeId(),
              conversationId: convId,
              role: 'assistant',
              status: 'system_notice',
              content: `Uploaded ${names} (${wasTemporary ? 'temporary session upload' : 'saved to private library'}). Once processing reaches Ready, it becomes searchable in chat.`,
              createdAt: new Date().toISOString(),
            },
          ]);
        }}
      />

      <AppShell
        conversations={history.conversations}
        activeConversationId={activeConversationId}
        onNewChat={handleNewChat}
        onSelectConversation={(id) => void handleSelectConversation(id)}
        onDeleteConversation={(id) => void handleDeleteConversation(id)}
        theme={theme}
        onToggleTheme={toggleTheme}
      >
        {(shellControls) => (
          <Routes>
            <Route
              path="/"
              element={
                <ChatView
                  title={chatTitle}
                  messages={messages}
                  isTemporaryChat={isTemporaryChat}
                  onToggleTemporaryChat={handleToggleTemporaryChat}
                  chatMode={chatMode}
                  onChatModeChange={setChatMode}
                  scope={scope}
                  onScopeChange={setScope}
                  availableDocuments={availableDocuments}
                  onSendMessage={handleSendMessage}
                  isSending={isSending}
                  loadingLabel={loadingLabel}
                  onExplainMore={handleExplainMore}
                  onSelectCitation={(citation) => void handleSelectCitation(citation)}
                  onFeedback={(msg, rating, comment) => void handleFeedback(msg, rating, comment)}
                  selectedLanguage={localTranslation.selectedLanguage}
                  onSelectedLanguageChange={localTranslation.setSelectedLanguage}
                  translationAvailability={localTranslation.availability}
                  translations={localTranslation.translations}
                  translatingMessageId={localTranslation.activeMessageId}
                  translationProgress={localTranslation.progress}
                  translationNotice={localTranslation.notice}
                  onDismissTranslationNotice={localTranslation.clearNotice}
                  hasPendingModelDownload={Boolean(localTranslation.pendingDownload)}
                  onConfirmModelDownload={() => void localTranslation.confirmLargeModelDownload()}
                  onCancelModelDownload={localTranslation.cancelLargeModelDownload}
                  onTranslate={(msg, lang) => void handleTranslate(msg, lang)}
                  onToggleOriginal={localTranslation.toggleOriginal}
                  onRegenerateImage={handleRegenerateImage}
                  onAttachClick={handleAttachClick}
                  onOpenMobileMenu={shellControls.openMobileMenu}
                  isSidebarCollapsed={shellControls.isSidebarCollapsed}
                  onToggleSidebarCollapse={shellControls.toggleSidebarCollapse}
                />
              }
            />
            <Route
              path="/chat/:conversationId"
              element={
                <>
                  <ConversationRouteSync onLoad={handleRouteSync} />
                  <ChatView
                    title={chatTitle}
                    messages={messages}
                    isTemporaryChat={isTemporaryChat}
                    onToggleTemporaryChat={handleToggleTemporaryChat}
                    chatMode={chatMode}
                    onChatModeChange={setChatMode}
                    scope={scope}
                    onScopeChange={setScope}
                    availableDocuments={availableDocuments}
                    onSendMessage={handleSendMessage}
                    isSending={isSending}
                    loadingLabel={loadingLabel}
                    onExplainMore={handleExplainMore}
                    onSelectCitation={(citation) => void handleSelectCitation(citation)}
                    onFeedback={(msg, rating, comment) => void handleFeedback(msg, rating, comment)}
                    selectedLanguage={localTranslation.selectedLanguage}
                    onSelectedLanguageChange={localTranslation.setSelectedLanguage}
                    translationAvailability={localTranslation.availability}
                    translations={localTranslation.translations}
                    translatingMessageId={localTranslation.activeMessageId}
                    translationProgress={localTranslation.progress}
                    translationNotice={localTranslation.notice}
                    onDismissTranslationNotice={localTranslation.clearNotice}
                    hasPendingModelDownload={Boolean(localTranslation.pendingDownload)}
                    onConfirmModelDownload={() => void localTranslation.confirmLargeModelDownload()}
                    onCancelModelDownload={localTranslation.cancelLargeModelDownload}
                    onTranslate={(msg, lang) => void handleTranslate(msg, lang)}
                    onToggleOriginal={localTranslation.toggleOriginal}
                    onRegenerateImage={handleRegenerateImage}
                    onAttachClick={handleAttachClick}
                    onOpenMobileMenu={shellControls.openMobileMenu}
                    isSidebarCollapsed={shellControls.isSidebarCollapsed}
                    onToggleSidebarCollapse={shellControls.toggleSidebarCollapse}
                  />
                </>
              }
            />
            <Route path="/auth/callback" element={<AuthCallback />} />
            <Route
              path="/library"
              element={
                <Suspense fallback={<RouteLoadingFallback />}>
                  <DocumentLibrary
                    docs={docs}
                    onOpenMobileMenu={shellControls.openMobileMenu}
                    isSidebarCollapsed={shellControls.isSidebarCollapsed}
                    onToggleSidebarCollapse={shellControls.toggleSidebarCollapse}
                  />
                </Suspense>
              }
            />
            <Route
              path="/study"
              element={
                <Suspense fallback={<RouteLoadingFallback />}>
                  <SmartStudyView
                    onSelectCitation={(citation) => void handleSelectCitation(citation)}
                    onOpenMobileMenu={shellControls.openMobileMenu}
                    isSidebarCollapsed={shellControls.isSidebarCollapsed}
                    onToggleSidebarCollapse={shellControls.toggleSidebarCollapse}
                  />
                </Suspense>
              }
            />
            <Route
              path="/pyq"
              element={
                <Suspense fallback={<RouteLoadingFallback />}>
                  <SmartPyqView
                    onSelectCitation={(citation) => void handleSelectCitation(citation)}
                    onOpenMobileMenu={shellControls.openMobileMenu}
                    isSidebarCollapsed={shellControls.isSidebarCollapsed}
                    onToggleSidebarCollapse={shellControls.toggleSidebarCollapse}
                  />
                </Suspense>
              }
            />
            <Route
              path="/planner"
              element={
                <Suspense fallback={<RouteLoadingFallback />}>
                  <StudyPlannerView
                    onOpenMobileMenu={shellControls.openMobileMenu}
                    isSidebarCollapsed={shellControls.isSidebarCollapsed}
                    onToggleSidebarCollapse={shellControls.toggleSidebarCollapse}
                  />
                </Suspense>
              }
            />
            <Route
              path="/events"
              element={
                <Suspense fallback={<RouteLoadingFallback />}>
                  <CampusEventsView
                    onOpenMobileMenu={shellControls.openMobileMenu}
                    isSidebarCollapsed={shellControls.isSidebarCollapsed}
                    onToggleSidebarCollapse={shellControls.toggleSidebarCollapse}
                  />
                </Suspense>
              }
            />
            <Route
              path="/college-services/events"
              element={
                <Suspense fallback={<RouteLoadingFallback />}>
                  <CampusEventsView
                    onOpenMobileMenu={shellControls.openMobileMenu}
                    isSidebarCollapsed={shellControls.isSidebarCollapsed}
                    onToggleSidebarCollapse={shellControls.toggleSidebarCollapse}
                  />
                </Suspense>
              }
            />
            <Route
              path="/college-services/notices"
              element={
                <Suspense fallback={<RouteLoadingFallback />}>
                  <CollegeServicePage
                    title="Notice Board"
                    description="Official campus notices, examination announcements, and departmental circulars."
                    icon={Megaphone}
                    onOpenMobileMenu={shellControls.openMobileMenu}
                    isSidebarCollapsed={shellControls.isSidebarCollapsed}
                    onToggleSidebarCollapse={shellControls.toggleSidebarCollapse}
                  />
                </Suspense>
              }
            />
            <Route
              path="/college-services/academic-calendar"
              element={
                <Suspense fallback={<RouteLoadingFallback />}>
                  <CollegeServicePage
                    title="Academic Calendar"
                    description="Semester schedules, examination windows, holidays, and academic milestones."
                    icon={CalendarRange}
                    onOpenMobileMenu={shellControls.openMobileMenu}
                    isSidebarCollapsed={shellControls.isSidebarCollapsed}
                    onToggleSidebarCollapse={shellControls.toggleSidebarCollapse}
                  />
                </Suspense>
              }
            />
            <Route
              path="/college-services/certificate-requests"
              element={
                <Suspense fallback={<RouteLoadingFallback />}>
                  <CollegeServicePage
                    title="Certificate Requests"
                    description="Request and track bonafide certificates, study certificates, and official letters."
                    icon={FileBadge2}
                    onOpenMobileMenu={shellControls.openMobileMenu}
                    isSidebarCollapsed={shellControls.isSidebarCollapsed}
                    onToggleSidebarCollapse={shellControls.toggleSidebarCollapse}
                  />
                </Suspense>
              }
            />
            <Route
              path="/college-services/complaints"
              element={
                <Suspense fallback={<RouteLoadingFallback />}>
                  <CollegeServicePage
                    title="Complaint Management"
                    description="Submit campus or academic grievances and track their resolution status."
                    icon={ClipboardList}
                    onOpenMobileMenu={shellControls.openMobileMenu}
                    isSidebarCollapsed={shellControls.isSidebarCollapsed}
                    onToggleSidebarCollapse={shellControls.toggleSidebarCollapse}
                  />
                </Suspense>
              }
            />
            <Route
              path="/college-services/faculty"
              element={
                <Suspense fallback={<RouteLoadingFallback />}>
                  <CollegeServicePage
                    title="Faculty Directory"
                    description="Browse department faculty members, designations, and office contact information."
                    icon={Users}
                    onOpenMobileMenu={shellControls.openMobileMenu}
                    isSidebarCollapsed={shellControls.isSidebarCollapsed}
                    onToggleSidebarCollapse={shellControls.toggleSidebarCollapse}
                  />
                </Suspense>
              }
            />
            <Route
              path="/college-services/lost-found"
              element={
                <Suspense fallback={<RouteLoadingFallback />}>
                  <CollegeServicePage
                    title="Lost & Found"
                    description="Report misplaced belongings or browse items turned in on campus."
                    icon={SearchCheck}
                    onOpenMobileMenu={shellControls.openMobileMenu}
                    isSidebarCollapsed={shellControls.isSidebarCollapsed}
                    onToggleSidebarCollapse={shellControls.toggleSidebarCollapse}
                  />
                </Suspense>
              }
            />
            <Route
              path="/college-services/transport"
              element={
                <Suspense fallback={<RouteLoadingFallback />}>
                  <CollegeServicePage
                    title="Transport Information"
                    description="College bus routes, pickup points, and daily transit timings."
                    icon={Bus}
                    onOpenMobileMenu={shellControls.openMobileMenu}
                    isSidebarCollapsed={shellControls.isSidebarCollapsed}
                    onToggleSidebarCollapse={shellControls.toggleSidebarCollapse}
                  />
                </Suspense>
              }
            />
            <Route
              path="/college-services/library"
              element={
                <Suspense fallback={<RouteLoadingFallback />}>
                  <CollegeServicePage
                    title="Library Services"
                    description="Library timings, borrowing rules, catalog resources, and digital access."
                    icon={BookMarked}
                    onOpenMobileMenu={shellControls.openMobileMenu}
                    isSidebarCollapsed={shellControls.isSidebarCollapsed}
                    onToggleSidebarCollapse={shellControls.toggleSidebarCollapse}
                  />
                </Suspense>
              }
            />
            <Route
              path="/college-services/placements"
              element={
                <Suspense fallback={<RouteLoadingFallback />}>
                  <CollegeServicePage
                    title="Placement & Internship"
                    description="Campus placement drives, internship opportunities, and career guidance updates."
                    icon={Briefcase}
                    onOpenMobileMenu={shellControls.openMobileMenu}
                    isSidebarCollapsed={shellControls.isSidebarCollapsed}
                    onToggleSidebarCollapse={shellControls.toggleSidebarCollapse}
                  />
                </Suspense>
              }
            />
            <Route
              path="/settings"
              element={
                <SettingsView
                  theme={theme}
                  onToggleTheme={toggleTheme}
                  language={language}
                  onLanguageChange={setLanguage}
                  onOpenMobileMenu={shellControls.openMobileMenu}
                  isSidebarCollapsed={shellControls.isSidebarCollapsed}
                  onToggleSidebarCollapse={shellControls.toggleSidebarCollapse}
                />
              }
            />
            <Route
              path="/admin"
              element={
                <Suspense fallback={<RouteLoadingFallback />}>
                  <AdminDashboard
                    docs={docs}
                    onOpenMobileMenu={shellControls.openMobileMenu}
                    isSidebarCollapsed={shellControls.isSidebarCollapsed}
                    onToggleSidebarCollapse={shellControls.toggleSidebarCollapse}
                  />
                </Suspense>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        )}
      </AppShell>
    </>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
