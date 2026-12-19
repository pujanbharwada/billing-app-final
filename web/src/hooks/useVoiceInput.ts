import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { SpeechRecognition } from '@capacitor-community/speech-recognition';

export type VoiceLangCode = 'en-IN' | 'hi-IN' | 'gu-IN' | 'mr-IN' | 'te-IN';

export const VOICE_LANGUAGES: { code: VoiceLangCode; label: string }[] = [
  { code: 'en-IN', label: 'English (IN)' },
  { code: 'hi-IN', label: 'हिंदी (Hindi)' },
  { code: 'gu-IN', label: 'ગુજરાતી (Gujarati)' },
  { code: 'mr-IN', label: 'मराठी (Marathi)' },
  { code: 'te-IN', label: 'తెలుగు (Telugu)' },
];

interface WebSpeechRecognitionEvent extends Event {
  resultIndex: number;
  results: SpeechRecognitionResultList;
}

interface WebSpeechRecognitionErrorEvent extends Event {
  error: string;
}

interface WebSpeechRecognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: WebSpeechRecognitionEvent) => void) | null;
  onerror: ((e: WebSpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

function getWebSpeechCtor(): (new () => WebSpeechRecognition) | null {
  const w = window as unknown as {
    SpeechRecognition?: new () => WebSpeechRecognition;
    webkitSpeechRecognition?: new () => WebSpeechRecognition;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function useVoiceInput(onFinalText: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const webRecRef = useRef<WebSpeechRecognition | null>(null);
  const nativeHandlesRef = useRef<PluginListenerHandle[]>([]);
  const lastNativePartialRef = useRef('');
  const onFinalRef = useRef(onFinalText);
  onFinalRef.current = onFinalText;

  const isNative = Capacitor.isNativePlatform();
  const supported = isNative || getWebSpeechCtor() !== null;

  const clearNativeListeners = useCallback(async () => {
    const handles = nativeHandlesRef.current;
    nativeHandlesRef.current = [];
    await Promise.all(handles.map(h => h.remove().catch(() => {})));
  }, []);

  const stop = useCallback(async () => {
    if (isNative) {
      const pending = lastNativePartialRef.current.trim();
      lastNativePartialRef.current = '';
      setInterimText('');
      setListening(false);
      await SpeechRecognition.stop().catch(() => {});
      await clearNativeListeners();
      if (pending) onFinalRef.current(pending);
      return;
    }

    if (webRecRef.current) {
      try {
        webRecRef.current.stop();
      } catch {
      }
      webRecRef.current = null;
    }
    setInterimText('');
    setListening(false);
  }, [clearNativeListeners, isNative]);

  useEffect(() => {
    return () => {
      if (isNative) {
        SpeechRecognition.stop().catch(() => {});
        clearNativeListeners();
      } else if (webRecRef.current) {
        try {
          webRecRef.current.abort();
        } catch {
        }
      }
    };
  }, [clearNativeListeners, isNative]);

  const start = useCallback(
    async (language: VoiceLangCode) => {
      setError(null);
      setInterimText('');

      if (isNative) {
        try {
          const avail = await SpeechRecognition.available();
          if (!avail.available) {
            setError('Speech recognition is not available on this phone. Install or enable Google app voice services.');
            return;
          }
          let perms = await SpeechRecognition.checkPermissions();
          if (perms.speechRecognition !== 'granted') {
            perms = await SpeechRecognition.requestPermissions();
          }
          if (perms.speechRecognition !== 'granted') {
            setError('Microphone permission is required for voice billing.');
            return;
          }

          await clearNativeListeners();
          lastNativePartialRef.current = '';

          const partialHandle = await SpeechRecognition.addListener('partialResults', data => {
            const first = data.matches?.[0]?.trim() ?? '';
            if (first) {
              lastNativePartialRef.current = first;
              setInterimText(first);
            }
          });

          const stateHandle = await SpeechRecognition.addListener('listeningState', data => {
            if (data.status === 'stopped') {
              const finalText = lastNativePartialRef.current.trim();
              lastNativePartialRef.current = '';
              setInterimText('');
              setListening(false);
              clearNativeListeners();
              if (finalText) onFinalRef.current(finalText);
            }
          });

          nativeHandlesRef.current = [partialHandle, stateHandle];
          setListening(true);

          const res = await SpeechRecognition.start({
            language,
            maxResults: 1,
            partialResults: true,
            popup: false,
          });

          const directMatch = res?.matches?.[0]?.trim();
          if (directMatch) {
            lastNativePartialRef.current = '';
            setInterimText('');
            setListening(false);
            await clearNativeListeners();
            onFinalRef.current(directMatch);
          }
        } catch (err: unknown) {
          await clearNativeListeners();
          setListening(false);
          setInterimText('');
          const msg = err instanceof Error ? err.message : 'Could not start voice recognition.';
          setError(msg);
        }
        return;
      }

      const Ctor = getWebSpeechCtor();
      if (!Ctor) {
        setError('Voice input is not supported in this browser. Try Chrome or Edge, or type items below.');
        return;
      }

      try {
        const rec = new Ctor();
        rec.lang = language;
        rec.continuous = true;
        rec.interimResults = true;

        rec.onresult = (e: WebSpeechRecognitionEvent) => {
          let interim = '';
          let finalized = '';
          for (let i = e.resultIndex; i < e.results.length; i++) {
            const chunk = e.results[i][0]?.transcript ?? '';
            if (e.results[i].isFinal) {
              finalized += chunk + ' ';
            } else {
              interim += chunk;
            }
          }
          setInterimText(interim.trim());
          if (finalized.trim()) {
            onFinalRef.current(finalized.trim());
          }
        };

        rec.onerror = (e: WebSpeechRecognitionErrorEvent) => {
          if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
            setError('Microphone permission blocked. Allow mic access in your browser.');
          } else if (e.error === 'no-speech') {
            setError('No speech detected. Tap the mic and speak clearly.');
          } else if (e.error !== 'aborted') {
            setError(`Voice error: ${e.error}`);
          }
          setListening(false);
          setInterimText('');
        };

        rec.onend = () => {
          webRecRef.current = null;
          setListening(false);
          setInterimText('');
        };

        webRecRef.current = rec;
        setListening(true);
        rec.start();
      } catch (err: unknown) {
        setListening(false);
        setError(err instanceof Error ? err.message : 'Could not start microphone.');
      }
    },
    [clearNativeListeners, isNative],
  );

  return {
    listening,
    interimText,
    error,
    supported,
    start,
    stop,
    clearError: () => setError(null),
  };
}
