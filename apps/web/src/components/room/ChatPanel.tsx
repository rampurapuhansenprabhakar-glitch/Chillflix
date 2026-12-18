import * as React from 'react';
import {
  BarChart3,
  ExternalLink,
  ImagePlus,
  ListVideo,
  Lock,
  MessageSquare,
  Plus,
  Reply,
  Send,
  Smile,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { ChatMessage } from '@adda/shared';
import { api } from '../../lib/api';
import { useRoomStore } from '../../store/room-store';
import { useUiStore } from '../../store/ui-store';
import { MoodMatchWidget } from '../MoodMatchWidget';
import { Avatar } from '../ui/Avatar';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { cn } from '../../lib/cn';

const QUICK_EMOJIS = ['😂', '❤️', '🔥', '👏', '🍿', '👍'];

function formatLocalTime(ts: number): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(ts));
}

async function compressPasteImage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const maxDim = 720;
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.8);
}

export function ChatPanel() {
  const snapshot = useRoomStore((s) => s.snapshot);
  const selfId = useRoomStore((s) => s.selfId);
  const dmMessages = useRoomStore((s) => s.dmMessages);
  const typingParticipants = useRoomStore((s) => s.typingParticipants);
  const sendChat = useRoomStore((s) => s.sendChat);
  const reactToMessage = useRoomStore((s) => s.reactToMessage);
  const setTyping = useRoomStore((s) => s.setTyping);
  const createPoll = useRoomStore((s) => s.createPoll);
  const votePoll = useRoomStore((s) => s.votePoll);
  const closePoll = useRoomStore((s) => s.closePoll);
  const addQueueItem = useRoomStore((s) => s.addQueueItem);
  const removeQueueItem = useRoomStore((s) => s.removeQueueItem);
  const setWatchSource = useRoomStore((s) => s.setWatchSource);
  const pushToast = useUiStore((s) => s.pushToast);

  const [tab, setTab] = React.useState<'chat' | 'polls' | 'queue'>('chat');
  const [text, setText] = React.useState('');
  const [recipientId, setRecipientId] = React.useState('');
  const [replyTo, setReplyTo] = React.useState<ChatMessage | null>(null);
  const [pendingImage, setPendingImage] = React.useState<string | null>(null);
  const [showEmojiTray, setShowEmojiTray] = React.useState(false);
  const [showGifPicker, setShowGifPicker] = React.useState(false);
  const [gifQuery, setGifQuery] = React.useState('');
  const [gifs, setGifs] = React.useState<Array<{ id: string; title: string; url: string }>>([]);

  // Poll form
  const [pollQuestion, setPollQuestion] = React.useState('');
  const [pollOptionsRaw, setPollOptionsRaw] = React.useState('Inception, Interstellar, RRR');

  // Queue form
  const [queueTitle, setQueueTitle] = React.useState('');
  const [queueUrl, setQueueUrl] = React.useState('');

  const listEndRef = React.useRef<HTMLDivElement>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const typingTimeoutRef = React.useRef<number | null>(null);

  const allMessages = React.useMemo(() => {
    if (!snapshot) return [];
    return [...snapshot.chatHistory, ...dmMessages].sort(
      (a, b) => a.createdAt - b.createdAt,
    );
  }, [snapshot, dmMessages]);

  React.useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [allMessages.length]);

  React.useEffect(() => {
    if (!showGifPicker) return;
    let active = true;
    void api.searchGifs(gifQuery).then((res) => {
      if (active) setGifs(res.items);
    });
    return () => {
      active = false;
    };
  }, [showGifPicker, gifQuery]);

  if (!snapshot || !selfId) return null;

  const self = snapshot.participants.find((p) => p.id === selfId);
  const canModerate = self?.role === 'host' || self?.role === 'co-host';

  const handleInputChange = (val: string) => {
    setText(val);
    setTyping(true);
    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => setTyping(false), 1600);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() && !pendingImage) return;
    try {
      await sendChat({
        text: text.trim(),
        replyToId: replyTo?.id,
        recipientId: recipientId || undefined,
        imageDataUrl: pendingImage || undefined,
      });
      setText('');
      setReplyTo(null);
      setPendingImage(null);
      setTyping(false);
    } catch {
      // Toast handled in store
    }
  };

  const handlePaste = async (e: React.ClipboardEvent) => {
    const file = Array.from(e.clipboardData.files).find((f) =>
      f.type.startsWith('image/'),
    );
    if (!file) return;
    e.preventDefault();
    try {
      const dataUrl = await compressPasteImage(file);
      setPendingImage(dataUrl);
    } catch {
      pushToast({ title: 'Could not attach pasted image', variant: 'error' });
    }
  };

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    const opts = pollOptionsRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!pollQuestion.trim() || opts.length < 2) {
      pushToast({
        title: 'Enter a question and at least 2 comma-separated options',
        variant: 'warning',
      });
      return;
    }
    await createPoll(pollQuestion.trim(), opts.slice(0, 6));
    setPollQuestion('');
  };

  const handleAddQueue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!queueTitle.trim()) return;
    const url = queueUrl.trim() || undefined;
    const isYt = url && (url.includes('youtube.com') || url.includes('youtu.be'));
    await addQueueItem({
      title: queueTitle.trim(),
      kind: url ? (isYt ? 'youtube' : 'url') : 'local_note',
      url,
    });
    setQueueTitle('');
    setQueueUrl('');
  };

  const typingNames = Object.entries(typingParticipants)
    .filter(([id]) => id !== selfId)
    .map(([, name]) => name);

  return (
    <div className="flex h-full flex-col rounded-3xl glass-panel overflow-hidden">
      {/* Drawer Sub-tabs */}
      <div className="flex items-center border-b border-border px-2 pt-2 gap-1">
        {(
          [
            { id: 'chat', label: 'Chat', Icon: MessageSquare },
            { id: 'polls', label: `Polls (${snapshot.polls.length})`, Icon: BarChart3 },
            { id: 'queue', label: `Queue (${snapshot.movieQueue.length})`, Icon: ListVideo },
          ] as const
        ).map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={cn(
              'flex flex-1 items-center justify-center gap-1.5 rounded-t-xl py-2.5 text-xs font-semibold transition-colors',
              tab === id
                ? 'bg-elevated text-ink border-b-2 border-accent'
                : 'text-ink-muted hover:text-ink',
            )}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      {tab === 'chat' && (
        <>
          {/* Message Feed */}
          <div className="flex-1 overflow-y-auto p-3 space-y-3 min-h-[260px] max-h-[58vh]">
            {allMessages.map((msg) => {
              if (msg.isSystem) {
                return (
                  <p
                    key={msg.id}
                    className="text-center text-[11px] text-ink-subtle py-0.5"
                  >
                    {msg.text} · {formatLocalTime(msg.createdAt)}
                  </p>
                );
              }

              const isDm = Boolean(msg.recipientId);
              const isMine = msg.senderId === selfId;

              return (
                <div
                  key={msg.id}
                  className={cn(
                    'group rounded-2xl p-2.5 text-sm transition-colors',
                    isDm
                      ? 'border border-accent/35 bg-accent-soft/60'
                      : 'bg-elevated/55 hover:bg-elevated/80',
                  )}
                >
                  <div className="flex items-start gap-2">
                    <Avatar name={msg.senderName} avatar={msg.senderAvatar} size="sm" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-semibold text-xs text-ink truncate">
                            {msg.senderName}
                            {isMine ? ' (you)' : ''}
                          </span>
                          {isDm && (
                            <Badge tone="accent" className="text-[10px] py-0 px-1.5">
                              <Lock className="h-2.5 w-2.5" />
                              Private → {msg.recipientName}
                            </Badge>
                          )}
                        </div>
                        <span className="text-[10px] text-ink-subtle shrink-0">
                          {formatLocalTime(msg.createdAt)}
                        </span>
                      </div>

                      {msg.replyTo && (
                        <div className="mt-1 rounded-lg border-l-2 border-accent bg-surface/60 px-2 py-1 text-[11px] text-ink-muted truncate">
                          Replying to <strong>{msg.replyTo.senderName}</strong>:{' '}
                          {msg.replyTo.excerpt}
                        </div>
                      )}

                      {msg.text && (
                        <p className="mt-1 text-xs sm:text-sm text-ink break-words whitespace-pre-wrap">
                          {msg.text}
                        </p>
                      )}

                      {msg.imageDataUrl && (
                        <img
                          src={msg.imageDataUrl}
                          alt="Shared attachment"
                          className="mt-2 max-h-44 rounded-xl border border-border object-contain"
                        />
                      )}

                      {msg.gifUrl && (
                        <img
                          src={msg.gifUrl}
                          alt="GIF reaction"
                          className="mt-2 max-h-40 rounded-xl border border-border object-contain"
                        />
                      )}

                      {msg.linkPreview && (
                        <a
                          href={msg.linkPreview.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1.5 inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface/80 px-2.5 py-1 text-[11px] text-teal hover:underline"
                        >
                          <ExternalLink className="h-3 w-3" />
                          {msg.linkPreview.hostname}
                        </a>
                      )}

                      {/* Reactions + quick actions */}
                      <div className="mt-1.5 flex flex-wrap items-center gap-1">
                        {msg.reactions.map((r) => (
                          <button
                            key={r.emoji}
                            type="button"
                            onClick={() => reactToMessage(msg.id, r.emoji)}
                            className={cn(
                              'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px]',
                              r.userIds.includes(selfId)
                                ? 'border-accent bg-accent-soft text-ink'
                                : 'border-border bg-surface text-ink-muted',
                            )}
                          >
                            <span>{r.emoji}</span>
                            <span>{r.userIds.length}</span>
                          </button>
                        ))}

                        {!isDm && (
                          <div className="opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-0.5 ml-auto">
                            {QUICK_EMOJIS.slice(0, 3).map((em) => (
                              <button
                                key={em}
                                type="button"
                                onClick={() => reactToMessage(msg.id, em)}
                                className="rounded px-1 text-xs hover:bg-surface"
                                aria-label={`React ${em}`}
                              >
                                {em}
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={() => setReplyTo(msg)}
                              className="rounded p-1 text-ink-subtle hover:text-ink"
                              aria-label="Reply"
                            >
                              <Reply className="h-3 w-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
            <div ref={listEndRef} />
          </div>

          {/* Typing Indicator */}
          {typingNames.length > 0 && (
            <p className="px-3 py-1 text-[11px] text-ink-subtle italic">
              {typingNames.join(', ')} {typingNames.length === 1 ? 'is' : 'are'} typing...
            </p>
          )}

          {/* GIF Picker Popover */}
          {showGifPicker && (
            <div className="border-t border-border bg-surface p-2.5 space-y-2">
              <div className="flex items-center gap-2">
                <input
                  value={gifQuery}
                  onChange={(e) => setGifQuery(e.target.value)}
                  placeholder="Search reaction GIFs..."
                  className="h-8 flex-1 rounded-lg border border-border bg-elevated px-2.5 text-xs text-ink"
                />
                <Button size="sm" variant="ghost" onClick={() => setShowGifPicker(false)}>
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
              <div className="grid grid-cols-3 gap-1.5 max-h-36 overflow-y-auto">
                {gifs.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      void sendChat({
                        text: '',
                        gifUrl: g.url,
                        recipientId: recipientId || undefined,
                      });
                      setShowGifPicker(false);
                    }}
                    className="overflow-hidden rounded-lg border border-border hover:border-accent bg-elevated"
                    title={g.title}
                  >
                    <img src={g.url} alt={g.title} className="h-16 w-full object-cover" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Composer */}
          <form onSubmit={handleSend} className="border-t border-border p-3 space-y-2 bg-surface/60">
            {replyTo && (
              <div className="flex items-center justify-between rounded-xl bg-elevated px-2.5 py-1.5 text-xs text-ink-muted">
                <span className="truncate">
                  Replying to <strong>{replyTo.senderName}</strong>
                </span>
                <button type="button" onClick={() => setReplyTo(null)}>
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {pendingImage && (
              <div className="relative inline-block">
                <img
                  src={pendingImage}
                  alt="Attachment preview"
                  className="h-16 rounded-xl border border-border object-cover"
                />
                <button
                  type="button"
                  onClick={() => setPendingImage(null)}
                  className="absolute -top-1.5 -right-1.5 rounded-full bg-canvas p-0.5 border border-border"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}

            {/* DM Target Selector */}
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <label className="flex items-center gap-1.5 text-ink-muted">
                <span>To:</span>
                <select
                  value={recipientId}
                  onChange={(e) => setRecipientId(e.target.value)}
                  className="rounded-lg border border-border bg-elevated px-2 py-1 text-xs text-ink"
                >
                  <option value="">Everyone in room</option>
                  {snapshot.participants
                    .filter((p) => p.id !== selfId)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        Private: {p.displayName}
                      </option>
                    ))}
                </select>
              </label>

              <div className="flex items-center gap-1">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) setPendingImage(await compressPasteImage(f));
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="rounded-lg p-1.5 text-ink-muted hover:bg-elevated hover:text-ink"
                  title="Attach image"
                >
                  <ImagePlus className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowGifPicker((v) => !v)}
                  className="rounded-lg px-1.5 py-1 text-[11px] font-bold text-ink-muted hover:bg-elevated hover:text-ink"
                  title="GIF picker"
                >
                  GIF
                </button>
                <button
                  type="button"
                  onClick={() => setShowEmojiTray((v) => !v)}
                  className="rounded-lg p-1.5 text-ink-muted hover:bg-elevated hover:text-ink"
                  title="Insert emoji"
                >
                  <Smile className="h-4 w-4" />
                </button>
              </div>
            </div>

            {showEmojiTray && (
              <div className="flex flex-wrap gap-1 rounded-xl border border-border bg-elevated p-1.5">
                {['😂', '❤️', '🔥', '👏', '🍿', '🎉', '🥳', '😭', '🤯', '🙏'].map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setText((prev) => prev + em)}
                    className="rounded-lg px-1.5 py-0.5 text-base hover:bg-surface"
                  >
                    {em}
                  </button>
                ))}
              </div>
            )}

            <div className="flex gap-2">
              <input
                value={text}
                onChange={(e) => handleInputChange(e.target.value)}
                onPaste={handlePaste}
                placeholder={recipientId ? 'Send private whisper...' : 'Message the adda (paste image or URL)...'}
                className="h-10 flex-1 rounded-xl border border-border-strong bg-elevated px-3 text-xs sm:text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
              />
              <Button type="submit" size="md" aria-label="Send message">
                <Send className="h-4 w-4" />
              </Button>
            </div>
          </form>
        </>
      )}

      {tab === 'polls' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-4">
          <form onSubmit={handleCreatePoll} className="space-y-2 rounded-2xl border border-border bg-elevated/50 p-3">
            <p className="text-xs font-semibold text-ink flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-accent" />
              New Poll (e.g. What to watch next?)
            </p>
            <Input
              placeholder="Question..."
              value={pollQuestion}
              onChange={(e) => setPollQuestion(e.target.value)}
            />
            <Input
              placeholder="Comma-separated options"
              value={pollOptionsRaw}
              onChange={(e) => setPollOptionsRaw(e.target.value)}
            />
            <Button type="submit" size="sm" className="w-full">
              <Plus className="h-3.5 w-3.5" /> Create Poll
            </Button>
          </form>

          {snapshot.polls.map((poll) => {
            const totalVotes = poll.options.reduce((sum, o) => sum + o.voterIds.length, 0);
            return (
              <div key={poll.id} className="rounded-2xl border border-border bg-elevated/60 p-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-ink">{poll.question}</p>
                    <p className="text-[11px] text-ink-subtle">
                      by {poll.createdByName} · {totalVotes} vote{totalVotes === 1 ? '' : 's'}
                    </p>
                  </div>
                  {(canModerate || poll.createdById === selfId) && !poll.closed && (
                    <Button size="sm" variant="ghost" onClick={() => closePoll(poll.id)}>
                      Close
                    </Button>
                  )}
                </div>

                <div className="space-y-1.5">
                  {poll.options.map((opt) => {
                    const pct = totalVotes > 0 ? Math.round((opt.voterIds.length / totalVotes) * 100) : 0;
                    const voted = opt.voterIds.includes(selfId);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={poll.closed}
                        onClick={() => votePoll(poll.id, opt.id)}
                        className={cn(
                          'relative w-full overflow-hidden rounded-xl border px-3 py-2 text-left text-xs transition-colors',
                          voted ? 'border-accent bg-accent-soft' : 'border-border bg-surface/70 hover:bg-surface',
                        )}
                      >
                        <div
                          className="absolute inset-y-0 left-0 bg-accent/15 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                        <div className="relative flex items-center justify-between">
                          <span className="font-medium text-ink">{opt.label}</span>
                          <span className="font-mono text-ink-muted">{pct}%</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'queue' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-4">
          <form onSubmit={handleAddQueue} className="space-y-2 rounded-2xl border border-border bg-elevated/50 p-3">
            <p className="text-xs font-semibold text-ink">Add to Next-Movie Queue</p>
            <Input
              placeholder="Movie or video title"
              value={queueTitle}
              onChange={(e) => setQueueTitle(e.target.value)}
            />
            <Input
              placeholder="YouTube or direct video URL (optional)"
              value={queueUrl}
              onChange={(e) => setQueueUrl(e.target.value)}
            />
            <Button type="submit" size="sm" className="w-full">
              <Plus className="h-3.5 w-3.5" /> Add to Queue
            </Button>
          </form>

          {snapshot.movieQueue.length === 0 ? (
            <p className="text-xs text-ink-subtle text-center py-4">
              Nothing queued yet. Add movies your gang wants to watch next!
            </p>
          ) : (
            <ul className="space-y-2">
              {snapshot.movieQueue.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-border bg-elevated/60 p-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ink truncate">{item.title}</p>
                    <p className="text-[11px] text-ink-subtle">Added by {item.addedByName}</p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {item.url && (canModerate || snapshot.permissions.allowGuestPlaybackControl) && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          if (item.kind === 'youtube' && item.url) {
                            const match = item.url.match(/(?:v=|youtu\.be\/)([A-Za-z0-9_-]{6,20})/);
                            if (match?.[1]) {
                              void setWatchSource({
                                kind: 'youtube',
                                title: item.title,
                                youtubeVideoId: match[1],
                              });
                            }
                          } else if (item.url) {
                            void setWatchSource({
                              kind: 'direct_url',
                              title: item.title,
                              url: item.url,
                            });
                          }
                        }}
                      >
                        Play
                      </Button>
                    )}
                    {(canModerate || item.addedById === selfId) && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => removeQueueItem(item.id)}
                        aria-label={`Remove ${item.title}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}

          <MoodMatchWidget
            variant="room"
            compact
            onAddToQueue={async (movie) => {
              await addQueueItem({
                title: `${movie.title} (${movie.runtimeMin}m)`,
                kind: 'local_note',
              });
              pushToast({
                title: `Queued "${movie.title}"`,
                description: 'Load your own file, URL, or screen share when ready.',
                variant: 'success',
              });
            }}
            onCreatePollFromPicks={async (picks) => {
              await createPoll(
                'What should we watch next?',
                picks.map((p) => `${p.title} (${p.runtimeMin}m)`),
              );
              setTab('polls');
              pushToast({
                title: 'Watch poll created!',
                description: 'Switched to Polls so everyone can vote.',
                variant: 'success',
              });
            }}
          />
        </div>
      )}
    </div>
  );
}
