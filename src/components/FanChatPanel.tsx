import React, { useEffect, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { api } from '../api';
import type { ChatMessageRecord, SafeUser } from '../types';

interface FanChatPanelProps {
  matchId: string;
  messages: ChatMessageRecord[];
  user: SafeUser | null;
  onRequireAuth: () => void;
}

export const FanChatPanel: React.FC<FanChatPanelProps> = ({
  matchId,
  messages,
  user,
  onRequireAuth,
}) => {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) return;
    setSending(true);
    setError(null);
    try {
      await api.postChat(matchId, trimmed);
      setText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="flex flex-col rounded-xl border border-[#1E3252] bg-[#0D192E]">
      <div className="flex items-center justify-between border-b border-[#1E3252] px-5 py-3.5">
        <h2 className="font-display text-lg font-bold text-[#F4F7FB]">Fan Chat</h2>
        <span className="text-xs text-[#98ABC4]">Moderated · 5 msgs / 10s</span>
      </div>

      <div className="feed-scroll h-[280px] space-y-3 overflow-y-auto px-5 py-4">
        {messages.length === 0 ? (
          <div className="flex h-full items-center justify-center text-center text-sm text-[#98ABC4]">
            No messages yet. Start cheering for your team!
          </div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className="text-sm">
              <div className="flex items-baseline gap-2">
                <span className={`font-semibold ${m.userId === user?.id ? 'text-[#00E676]' : 'text-[#F4F7FB]'}`}>
                  {m.username}
                </span>
                <span className="font-mono text-[11px] text-[#5B708E] tabular-nums">
                  {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
              <p className="mt-0.5 leading-relaxed text-[#D8E2F0] break-words">{m.text}</p>
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>

      <form onSubmit={handleSend} className="border-t border-[#1E3252] p-4">
        {error && (
          <div className="mb-2.5 rounded-md border border-[#FF4D6A]/40 bg-[#FF4D6A]/10 px-3 py-2 text-xs text-[#FF8EA1]">
            {error}
          </div>
        )}
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={300}
            placeholder={user ? 'What a shot! Share your reaction...' : 'Sign in to join fan chat'}
            disabled={!user || sending}
            className="min-w-0 flex-1 rounded-md border border-[#1E3252] bg-[#07101F] px-3 py-2.5 text-sm text-[#F4F7FB] placeholder-[#5B708E] focus:border-[#00E676] focus:outline-none disabled:opacity-60"
          />
          {user ? (
            <button
              type="submit"
              disabled={sending || !text.trim()}
              aria-label="Send chat message"
              className="inline-flex h-[42px] items-center justify-center gap-1.5 rounded-md bg-[#00E676] px-4 text-sm font-semibold text-[#07101F] hover:bg-[#00C864] disabled:opacity-50 transition-colors cursor-pointer shrink-0"
            >
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">Send</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onRequireAuth}
              className="h-[42px] rounded-md bg-[#00E676] px-4 text-sm font-semibold text-[#07101F] hover:bg-[#00C864] transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            >
              Sign In
            </button>
          )}
        </div>
      </form>
    </section>
  );
};
