import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getTtsLangTag,
  pickBestVoiceForLanguage,
  splitSpeechIntoChunks,
  stripMarkdownForSpeech,
} from '../lib/speechText';

export type SpeechStatus = 'idle' | 'playing' | 'paused';

export interface SpeechController {
  isSupported: boolean;
  activeMessageId: string | null;
  status: SpeechStatus;
  notice: string | null;
  clearNotice: () => void;
  play: (messageId: string, rawMarkdown: string, languageCode: string) => void;
  pause: () => void;
  resume: () => void;
  stop: () => void;
  replay: (messageId: string, rawMarkdown: string, languageCode: string) => void;
}

/**
 * Single-instance browser-local Text-to-Speech controller using Web Speech API.
 * Ensures zero overlapping speech, safe long-response chunking, and automatic
 * cleanup on unmount / navigation. Never sends text to third-party TTS APIs.
 */
export function useSpeechSynthesis(): SpeechController {
  const isSupported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance !== 'undefined';

  const [activeMessageId, setActiveMessageId] = useState<string | null>(null);
  const [status, setStatus] = useState<SpeechStatus>('idle');
  const [notice, setNotice] = useState<string | null>(null);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const sessionIdRef = useRef(0);
  const chunksRef = useRef<string[]>([]);
  const chunkIndexRef = useRef(0);
  const activeVoiceRef = useRef<SpeechSynthesisVoice | null>(null);
  const activeLangTagRef = useRef<string>('en-IN');

  // Load voices lazily (Chrome/Edge populate voices asynchronously via voiceschanged)
  useEffect(() => {
    if (!isSupported) return;
    const synth = window.speechSynthesis;
    const updateVoices = () => {
      voicesRef.current = synth.getVoices();
    };
    updateVoices();
    synth.addEventListener?.('voiceschanged', updateVoices);
    return () => {
      synth.removeEventListener?.('voiceschanged', updateVoices);
    };
  }, [isSupported]);

  const stop = useCallback(() => {
    sessionIdRef.current += 1;
    chunksRef.current = [];
    chunkIndexRef.current = 0;
    if (isSupported) {
      window.speechSynthesis.cancel();
    }
    setActiveMessageId(null);
    setStatus('idle');
  }, [isSupported]);

  // Stop speech when leaving the chat view or closing/refreshing the page
  useEffect(() => {
    const handleUnload = () => {
      if (isSupported) window.speechSynthesis.cancel();
    };
    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);
    return () => {
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
      sessionIdRef.current += 1;
      if (isSupported) window.speechSynthesis.cancel();
    };
  }, [isSupported]);

  const speakChunkAt = useCallback(
    (index: number, sessionId: number) => {
      if (!isSupported || sessionId !== sessionIdRef.current) return;
      const chunks = chunksRef.current;
      if (index >= chunks.length) {
        setActiveMessageId(null);
        setStatus('idle');
        chunkIndexRef.current = 0;
        return;
      }

      chunkIndexRef.current = index;
      const utterance = new window.SpeechSynthesisUtterance(chunks[index]);
      utterance.lang = activeLangTagRef.current;
      utterance.rate = 0.98;
      utterance.pitch = 1.0;
      if (activeVoiceRef.current) {
        utterance.voice = activeVoiceRef.current;
      }

      utterance.onend = () => {
        if (sessionId !== sessionIdRef.current) return;
        speakChunkAt(index + 1, sessionId);
      };

      utterance.onerror = (event) => {
        if (sessionId !== sessionIdRef.current) return;
        // 'canceled' and 'interrupted' are expected during Stop/Switch
        if (event.error === 'canceled' || event.error === 'interrupted') {
          return;
        }
        setNotice('Could not play audio in this browser. Try another voice or language.');
        setActiveMessageId(null);
        setStatus('idle');
      };

      window.speechSynthesis.speak(utterance);
    },
    [isSupported],
  );

  const play = useCallback(
    (messageId: string, rawMarkdown: string, languageCode: string) => {
      setNotice(null);
      if (!isSupported) {
        setNotice(
          'Text-to-speech is not supported by this browser. Try Chrome, Edge, or Safari.',
        );
        return;
      }

      const spoken = stripMarkdownForSpeech(rawMarkdown);
      const chunks = splitSpeechIntoChunks(spoken, 220);
      if (chunks.length === 0) {
        setNotice('There is no readable text in this response.');
        return;
      }

      // Immediately terminate any previous utterance to prevent overlapping speech
      const nextSessionId = ++sessionIdRef.current;
      window.speechSynthesis.cancel();

      const voices =
        voicesRef.current.length > 0
          ? voicesRef.current
          : window.speechSynthesis.getVoices();
      voicesRef.current = voices;

      const targetTag = getTtsLangTag(languageCode);
      const { voice, matched } = pickBestVoiceForLanguage(voices, targetTag);

      activeLangTagRef.current = targetTag;
      activeVoiceRef.current = voice;
      chunksRef.current = chunks;
      chunkIndexRef.current = 0;

      if (!matched && languageCode !== 'en') {
        setNotice(
          `No local voice installed for "${languageCode}" in this browser — using the browser's default voice.`,
        );
      }

      setActiveMessageId(messageId);
      setStatus('playing');
      speakChunkAt(0, nextSessionId);
    },
    [isSupported, speakChunkAt],
  );

  const pause = useCallback(() => {
    if (!isSupported || status !== 'playing') return;
    window.speechSynthesis.pause();
    setStatus('paused');
  }, [isSupported, status]);

  const resume = useCallback(() => {
    if (!isSupported || status !== 'paused') return;
    window.speechSynthesis.resume();
    setStatus('playing');
  }, [isSupported, status]);

  const replay = useCallback(
    (messageId: string, rawMarkdown: string, languageCode: string) => {
      play(messageId, rawMarkdown, languageCode);
    },
    [play],
  );

  return {
    isSupported,
    activeMessageId,
    status,
    notice,
    clearNotice: () => setNotice(null),
    play,
    pause,
    resume,
    stop,
    replay,
  };
}
