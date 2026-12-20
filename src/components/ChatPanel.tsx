import { FormEvent, useState } from 'react';
import { Lock, MessageSquare, Send } from 'lucide-react';
import type { PrivateChatMessage, PublicChatMessage, PublicPlayer } from '../shared/types';

interface ChatPanelProps {
  viewerId: string;
  players: PublicPlayer[];
  publicMessages: PublicChatMessage[];
  privateMessages: PrivateChatMessage[];
  busy: boolean;
  onSendMessage: (text: string, recipientPlayerId: string | null) => Promise<void>;
}

export function ChatPanel({
  viewerId,
  players,
  publicMessages,
  privateMessages,
  busy,
  onSendMessage,
}: ChatPanelProps) {
  const otherPlayers = players.filter((p) => p.id !== viewerId);
  const [channel, setChannel] = useState<'public' | 'private'>('public');
  const [recipientId, setRecipientId] = useState(otherPlayers[0]?.id ?? '');
  const [text, setText] = useState('');

  const effectiveRecipientId = otherPlayers.some((p) => p.id === recipientId)
    ? recipientId
    : otherPlayers[0]?.id ?? '';

  const filteredPrivate = privateMessages.filter(
    (m) =>
      (m.senderId === viewerId && m.recipientId === effectiveRecipientId) ||
      (m.senderId === effectiveRecipientId && m.recipientId === viewerId)
  );

  const displayedMessages = channel === 'public' ? publicMessages : filteredPrivate;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    await onSendMessage(trimmed, channel === 'private' ? effectiveRecipientId : null);
    setText('');
  };

  return (
    <section className="dossier-card rounded-2xl border border-slate-700/60 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-amber-400" />
          <h2 className="font-display text-lg font-semibold tracking-wider text-stone-100">
            Parlor Communications
          </h2>
        </div>

        <div className="flex rounded-xl border border-slate-800 bg-[#090b10] p-1 text-xs">
          <button
            type="button"
            onClick={() => setChannel('public')}
            className={`rounded-lg px-3 py-1.5 font-semibold transition ${
              channel === 'public'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Public Chat ({publicMessages.length})
          </button>
          <button
            type="button"
            onClick={() => setChannel('private')}
            className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 font-semibold transition ${
              channel === 'private'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Lock className="h-3 w-3" />
            Private Whispers ({privateMessages.length})
          </button>
        </div>
      </div>

      {channel === 'private' && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-500/20 bg-amber-950/15 px-3.5 py-2.5 text-xs">
          <span className="font-semibold text-amber-300">Private Thread With:</span>
          <select
            value={effectiveRecipientId}
            onChange={(e) => setRecipientId(e.target.value)}
            className="rounded-lg border border-slate-700 bg-[#090b10] px-2.5 py-1.5 text-stone-100"
          >
            {otherPlayers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.displayName}
              </option>
            ))}
          </select>
          <span className="text-slate-400">Never exposed in public room-state responses.</span>
        </div>
      )}

      <div className="mt-4 h-72 space-y-2.5 overflow-y-auto rounded-xl border border-slate-800/80 bg-[#090b10] p-4">
        {displayedMessages.length === 0 ? (
          <p className="text-center text-xs text-slate-500">
            {channel === 'public'
              ? 'No public statements yet. Share findings or question suspects.'
              : 'No private whispers in this thread yet.'}
          </p>
        ) : (
          displayedMessages.map((msg) => {
            const isSelf = msg.senderId === viewerId;
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-xl border px-3.5 py-2 text-xs ${
                    isSelf
                      ? 'border-amber-500/35 bg-amber-950/35 text-amber-50'
                      : 'border-slate-700/70 bg-[#121622] text-stone-200'
                  }`}
                >
                  <div className="mb-1 flex items-center gap-2 text-[10px] text-slate-400">
                    <span className="font-semibold text-amber-300">{msg.senderName}</span>
                    <span>•</span>
                    <span>{new Date(msg.sentAt).toLocaleTimeString()}</span>
                  </div>
                  <p className="leading-relaxed">{msg.text}</p>
                </div>
              </div>
            );
          })
        )}
      </div>

      <form onSubmit={handleSubmit} className="mt-4 flex gap-2">
        <input
          type="text"
          maxLength={300}
          placeholder={
            channel === 'public'
              ? 'Address the parlor...'
              : 'Send a private encrypted whisper...'
          }
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={busy}
          className="flex-1 rounded-xl border border-slate-700/80 bg-[#090b10] px-4 py-2.5 text-sm text-stone-100 placeholder-slate-500 outline-none focus:border-amber-400/70"
        />
        <button
          type="submit"
          disabled={busy || text.trim().length === 0}
          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
          <span>Send</span>
        </button>
      </form>
    </section>
  );
}
