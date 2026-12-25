'use client';

import { QUESTION_MAX_LENGTH } from '@krikbuzz/shared';
import { useMutation } from '@tanstack/react-query';
import { Mic, SendHorizontal, Square } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { useApi } from '@/hooks/use-api';
import { speak, useVoice } from '@/hooks/use-voice';

const SUGGESTIONS = [
  'Who is the top scorer?',
  'What is the run rate?',
  'Who has the most wickets?',
  'How many runs in the last over?',
];

interface Exchange {
  id: number;
  question: string;
  answer: string;
}

export function Ask({ matchId }: { matchId: string }) {
  const api = useApi();
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState<Exchange[]>([]);
  const ask = useMutation({
    mutationFn: ({ question: asked }: { question: string; aloud: boolean }) =>
      api.ask(matchId, asked),
    onSuccess: (answer, { question: asked, aloud }) => {
      setHistory((all) => [{ id: all.length, question: asked, answer }, ...all]);
      setQuestion('');
      if (aloud) speak(answer);
    },
  });
  const voice = useVoice((heard) => {
    setQuestion(heard);
    ask.mutate({ question: heard, aloud: true });
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (question.trim() && !ask.isPending) ask.mutate({ question, aloud: false });
  }

  return (
    <div className="py-6">
      <h2 className="text-xl font-bold">Ask the Match</h2>
      <p className="mt-1 max-w-prose text-pretty text-dim">
        Ask about the score, batters or bowlers. Every number comes from the balls bowled in this
        match.
      </p>
      <form onSubmit={onSubmit} className="mt-5">
        <label htmlFor="question" className="sr-only">
          Your question
        </label>
        <div className="flex gap-2">
          <input
            id="question"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            maxLength={QUESTION_MAX_LENGTH}
            autoComplete="off"
            placeholder={voice.isListening ? 'Listening' : 'Who is the top scorer?'}
            className="focus-ring h-12 min-w-0 flex-1 rounded-md border border-rail bg-stand px-3.5 text-base placeholder:text-dim"
          />
          {voice.isSupported && (
            <Button
              variant="outline"
              aria-label={voice.isListening ? 'Stop listening' : 'Ask by voice'}
              aria-pressed={voice.isListening}
              disabled={ask.isPending}
              onClick={voice.toggle}
              className="h-12 !px-3.5"
            >
              {voice.isListening ? (
                <Square aria-hidden className="size-5 fill-out text-out" />
              ) : (
                <Mic aria-hidden className="size-5" />
              )}
            </Button>
          )}
          <Button
            type="submit"
            aria-label="Ask"
            disabled={!question.trim() || ask.isPending}
            className="h-12 !px-3.5"
          >
            <SendHorizontal aria-hidden className="size-5" />
          </Button>
        </div>
        <p role="status" className="mt-2 min-h-6 text-sm text-out">
          {ask.error?.message ?? voice.error}
        </p>
      </form>

      {history.length === 0 && (
        <ul className="mt-2 flex flex-wrap gap-2">
          {SUGGESTIONS.map((suggestion) => (
            <li key={suggestion}>
              <Button
                variant="outline"
                disabled={ask.isPending}
                onClick={() => ask.mutate({ question: suggestion, aloud: false })}
                className="!px-4 !font-medium"
              >
                {suggestion}
              </Button>
            </li>
          ))}
        </ul>
      )}

      <div aria-live="polite" className="mt-2 divide-y divide-rail/60">
        {ask.isPending && <p className="py-4 text-dim">Checking the scorecard</p>}
        {history.map(({ id, question: asked, answer }) => (
          <div key={id} className="py-4">
            <p className="text-dim">{asked}</p>
            <p className="mt-1 text-lg font-semibold text-pretty">{answer}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
