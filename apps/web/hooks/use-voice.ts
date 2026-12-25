'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

// The browser's speech recognition is not in TypeScript's own types. This is the part used here.
interface Recognition {
  lang: string;
  onresult: ((event: { results: { transcript: string }[][] }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
}
type RecognitionClass = new () => Recognition;

function recognitionClass(): RecognitionClass | undefined {
  const scope = window as { SpeechRecognition?: RecognitionClass } & {
    webkitSpeechRecognition?: RecognitionClass;
  };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
}

const ERRORS: Record<string, string> = {
  'not-allowed': 'Allow the microphone for this site to ask by voice.',
  'no-speech': 'Nothing was heard. Try again.',
  network: 'Voice needs a connection. Type your question instead.',
};

export function speak(text: string): void {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const speech = new SpeechSynthesisUtterance(text);
  speech.lang = 'en-IN';
  window.speechSynthesis.speak(speech);
}

/** Listens for one spoken question. */
export function useVoice(onHeard: (text: string) => void) {
  const isSupported = useSyncExternalStore(
    () => () => undefined,
    () => recognitionClass() !== undefined,
    () => false,
  );
  const [isListening, setIsListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = useRef<Recognition | null>(null);

  useEffect(() => () => current.current?.abort(), []);

  function toggle(): void {
    if (current.current) return current.current.abort();
    const Recognition = recognitionClass();
    if (!Recognition) return;
    const recognition = new Recognition();
    recognition.lang = 'en-IN';
    recognition.onresult = ({ results }) => {
      const heard = results[0]?.[0]?.transcript.trim();
      if (heard) onHeard(heard);
    };
    recognition.onerror = ({ error: reason }) => {
      if (reason !== 'aborted') setError(ERRORS[reason] ?? 'Voice did not work. Try again.');
    };
    recognition.onend = () => {
      current.current = null;
      setIsListening(false);
    };
    current.current = recognition;
    setError(null);
    setIsListening(true);
    recognition.start();
  }

  return { isSupported, isListening, error, toggle };
}
