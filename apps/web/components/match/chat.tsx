'use client';

import { CHAT_MAX_LENGTH, type ChatMessageView } from '@krikbuzz/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SendHorizontal } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { SignInPrompt } from '@/components/auth/sign-in-prompt';
import { Button } from '@/components/ui/button';
import { Message } from '@/components/ui/message';
import { useApi } from '@/hooks/use-api';
import { addChatMessage, matchKeys } from '@/hooks/use-live-match';
import { useSession } from '@/hooks/use-session';

const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

function ChatList({ messages, myId }: { messages: ChatMessageView[]; myId: string | undefined }) {
  const list = useRef<HTMLDivElement>(null);
  const followsNewest = useRef(true);

  // Keeps the newest message in view, unless the reader has scrolled up to read older ones.
  useEffect(() => {
    if (followsNewest.current) list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages]);

  return (
    <div
      ref={list}
      role="log"
      aria-label="Chat messages"
      tabIndex={0}
      onScroll={({ currentTarget: { scrollHeight, scrollTop, clientHeight } }) => {
        followsNewest.current = scrollHeight - scrollTop - clientHeight < 40;
      }}
      className="focus-ring h-[45dvh] min-h-60 overflow-y-auto py-4"
    >
      {messages.length === 0 && (
        <p className="text-dim">No messages yet. Say something about the match.</p>
      )}
      <ol className="space-y-4">
        {messages.map(({ id, user, text, createdAt }) => (
          <li key={id}>
            <p className="text-sm">
              <span className="font-semibold">{user.id === myId ? 'You' : user.name}</span>{' '}
              <time dateTime={createdAt} className="text-dim">
                {timeOf(createdAt)}
              </time>
            </p>
            <p className="mt-0.5 break-words whitespace-pre-line">{text}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function Chat({ matchId }: { matchId: string }) {
  const api = useApi();
  const client = useQueryClient();
  const { isKnown, token, user } = useSession();
  const [text, setText] = useState('');
  const { data, error, isPending, refetch } = useQuery({
    queryKey: matchKeys.chat(matchId),
    queryFn: ({ signal }) => api.chat(matchId, signal),
  });
  const send = useMutation({
    mutationFn: (message: string) => api.sendChat(matchId, token!, message),
    onSuccess: (message) => {
      addChatMessage(client, matchId, message);
      setText('');
    },
  });

  if (isPending) return <Message title="Loading the chat" />;
  if (error) {
    return (
      <Message
        isError
        title="The chat could not be loaded"
        action={<Button onClick={() => void refetch()}>Try again</Button>}
      >
        {error.message}
      </Message>
    );
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (text.trim() && !send.isPending) send.mutate(text);
  }

  return (
    <div>
      <ChatList messages={data} myId={user?.id} />
      <div className="border-t border-rail pt-4">
        {isKnown && !token && <SignInPrompt>Log in to join the chat.</SignInPrompt>}
        {token && (
          <form onSubmit={onSubmit}>
            <label htmlFor="chat-text" className="sr-only">
              Your message
            </label>
            <div className="flex gap-2">
              <input
                id="chat-text"
                value={text}
                onChange={(event) => setText(event.target.value)}
                maxLength={CHAT_MAX_LENGTH}
                autoComplete="off"
                placeholder="Write a message"
                aria-describedby="chat-error"
                className="focus-ring h-12 min-w-0 flex-1 rounded-md border border-rail bg-stand px-3.5 text-base placeholder:text-dim"
              />
              <Button type="submit" aria-label="Send" disabled={!text.trim() || send.isPending}>
                <SendHorizontal aria-hidden className="size-5" />
              </Button>
            </div>
            <p id="chat-error" role="status" className="mt-2 min-h-6 text-sm text-out">
              {send.error?.message}
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
