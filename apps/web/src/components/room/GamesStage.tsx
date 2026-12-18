import * as React from 'react';
import {
  ArrowLeft,
  Brush,
  CheckCircle2,
  Clock,
  Eraser,
  Gamepad2,
  Palette,
  Plus,
  Send,
  Sparkles,
  Trophy,
  Undo2,
} from 'lucide-react';
import type {
  DrawGuessGameState,
  DrawStroke,
  TriviaGameState,
  WyrGameState,
} from '@adda/shared';
import { useRoomStore } from '../../store/room-store';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { cn } from '../../lib/cn';

function useCountdownSec(endsAtMs: number): number {
  const [sec, setSec] = React.useState(() =>
    Math.max(0, Math.ceil((endsAtMs - Date.now()) / 1000)),
  );
  React.useEffect(() => {
    const t = window.setInterval(() => {
      setSec(Math.max(0, Math.ceil((endsAtMs - Date.now()) / 1000)));
    }, 300);
    return () => window.clearInterval(t);
  }, [endsAtMs]);
  return sec;
}

function TriviaView({ state }: { state: TriviaGameState }) {
  const sendGameAction = useRoomStore((s) => s.sendGameAction);
  const [selectedCategory, setSelectedCategory] = React.useState('Mixed');
  const [pickedOption, setPickedOption] = React.useState<number | null>(null);
  const secondsLeft = useCountdownSec(state.currentQuestion?.endsAtMs ?? 0);

  React.useEffect(() => {
    setPickedOption(null);
  }, [state.currentQuestion?.index, state.phase]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Badge tone="accent">Speed Trivia · {state.category}</Badge>
        {state.currentQuestion && (
          <Badge tone={secondsLeft <= 4 ? 'poor' : 'neutral'}>
            <Clock className="h-3 w-3" />
            {secondsLeft}s
          </Badge>
        )}
      </div>

      {state.phase === 'setup' && (
        <div className="space-y-4 rounded-2xl border border-border bg-elevated/60 p-5 text-center">
          <h3 className="font-display text-xl font-bold text-ink">Pick a Category</h3>
          <div className="flex flex-wrap justify-center gap-2">
            {['Mixed', 'Movies', 'Tech & Gaming', 'World & Fun'].map((cat) => (
              <Button
                key={cat}
                size="sm"
                variant={selectedCategory === cat ? 'primary' : 'outline'}
                onClick={() => setSelectedCategory(cat)}
              >
                {cat}
              </Button>
            ))}
          </div>
          <Button
            size="lg"
            onClick={() =>
              sendGameAction({
                gameId: 'trivia',
                type: 'start',
                category: selectedCategory,
              })
            }
          >
            Start 5-Question Match
          </Button>
        </div>
      )}

      {(state.phase === 'question' || state.phase === 'reveal') && state.currentQuestion && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-border bg-elevated/70 p-4 space-y-1">
            <p className="text-xs font-mono text-accent">
              Question {state.currentQuestion.index + 1} / {state.currentQuestion.total} ·{' '}
              {state.currentQuestion.category}
            </p>
            <h3 className="font-display text-lg font-bold text-ink">
              {state.currentQuestion.prompt}
            </h3>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            {state.currentQuestion.options.map((opt, idx) => {
              const isCorrect = state.currentQuestion?.correctIndex === idx;
              const isSelected = pickedOption === idx;
              return (
                <button
                  key={opt}
                  type="button"
                  disabled={state.phase === 'reveal' || pickedOption !== null}
                  onClick={() => {
                    setPickedOption(idx);
                    sendGameAction({ gameId: 'trivia', type: 'answer', optionIndex: idx });
                  }}
                  className={cn(
                    'rounded-2xl border p-3.5 text-left text-sm font-medium transition-all',
                    state.phase === 'reveal'
                      ? isCorrect
                        ? 'border-status-good bg-status-good/15 text-ink'
                        : isSelected
                          ? 'border-status-poor bg-status-poor/15 text-ink'
                          : 'border-border bg-elevated/40 text-ink-muted'
                      : isSelected
                        ? 'border-accent bg-accent-soft text-ink'
                        : 'border-border bg-elevated/70 hover:border-accent text-ink',
                  )}
                >
                  {opt}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between text-xs text-ink-muted">
            <span>{state.currentQuestion.answeredCount} answered so far</span>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => sendGameAction({ gameId: 'trivia', type: 'next' })}
            >
              {state.phase === 'question' ? 'Reveal Answer' : 'Next Question'}
            </Button>
          </div>
        </div>
      )}

      {state.phase === 'finished' && (
        <div className="rounded-2xl border border-border bg-elevated/60 p-5 text-center space-y-3">
          <Trophy className="mx-auto h-9 w-9 text-accent-warm" />
          <h3 className="font-display text-xl font-bold text-ink">Final Podium</h3>
          <Button
            onClick={() =>
              sendGameAction({
                gameId: 'trivia',
                type: 'start',
                category: state.category,
              })
            }
          >
            Play Again
          </Button>
        </div>
      )}

      {/* Live Scoreboard */}
      <div className="rounded-2xl border border-border bg-surface/60 p-3">
        <p className="text-xs font-bold uppercase tracking-wider text-ink-subtle mb-2">
          Live Scoreboard
        </p>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {state.scores.map((s, idx) => (
            <div
              key={s.participantId}
              className="flex items-center justify-between rounded-xl bg-elevated/60 px-3 py-1.5 text-xs"
            >
              <span className="font-medium text-ink">
                #{idx + 1} {s.displayName}
              </span>
              <span className="font-mono font-bold text-accent-warm">{s.score} pts</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const BRUSH_COLORS = ['#F7F3EC', '#EF7C4D', '#F4B259', '#49C5B6', '#7C8CE0', '#EF5D60'];

function DrawGuessView({ state }: { state: DrawGuessGameState }) {
  const selfId = useRoomStore((s) => s.selfId);
  const secretGameWord = useRoomStore((s) => s.secretGameWord);
  const sendGameAction = useRoomStore((s) => s.sendGameAction);

  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const [brushColor, setBrushColor] = React.useState(BRUSH_COLORS[0]!);
  const [brushWidth, setBrushWidth] = React.useState(4);
  const [guessText, setGuessText] = React.useState('');
  const activeStrokeRef = React.useRef<DrawStroke | null>(null);

  const isDrawer = selfId === state.drawerId;
  const alreadyGuessed = selfId ? state.guessedPlayerIds.includes(selfId) : false;
  const secondsLeft = useCountdownSec(state.endsAtMs);

  // Render synced strokes onto canvas
  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#121017';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (const stroke of state.strokes) {
      if (stroke.points.length < 1) continue;
      ctx.strokeStyle = stroke.color;
      ctx.lineWidth = stroke.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      const first = stroke.points[0]!;
      ctx.moveTo(first.x * canvas.width, first.y * canvas.height);
      for (let i = 1; i < stroke.points.length; i += 1) {
        const pt = stroke.points[i]!;
        ctx.lineTo(pt.x * canvas.width, pt.y * canvas.height);
      }
      ctx.stroke();
    }
  }, [state.strokes]);

  const toNormalizedPt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawer || state.phase !== 'drawing') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    activeStrokeRef.current = {
      id: `${Date.now()}`,
      color: brushColor,
      width: brushWidth,
      points: [toNormalizedPt(e)],
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeStrokeRef.current) return;
    const pt = toNormalizedPt(e);
    activeStrokeRef.current.points.push(pt);
    // Immediate local stroke preview
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      const pts = activeStrokeRef.current.points;
      const prev = pts[pts.length - 2];
      if (prev) {
        ctx.strokeStyle = activeStrokeRef.current.color;
        ctx.lineWidth = activeStrokeRef.current.width;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(prev.x * canvas.width, prev.y * canvas.height);
        ctx.lineTo(pt.x * canvas.width, pt.y * canvas.height);
        ctx.stroke();
      }
    }
  };

  const handlePointerUp = () => {
    if (!activeStrokeRef.current) return;
    sendGameAction({
      gameId: 'draw',
      type: 'stroke',
      stroke: activeStrokeRef.current,
    });
    activeStrokeRef.current = null;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Badge tone="teal">
            Round {state.round}/{state.totalRounds}
          </Badge>
          <span className="text-xs text-ink-muted">
            Drawing: <strong className="text-ink">{state.drawerName}</strong>
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-xl border border-border bg-elevated px-3 py-1 font-mono text-sm font-bold tracking-widest text-ink">
            {isDrawer && secretGameWord?.assignedWord
              ? secretGameWord.assignedWord.toUpperCase()
              : state.maskedWord}
          </span>
          <Badge tone={secondsLeft <= 8 ? 'poor' : 'neutral'}>
            <Clock className="h-3 w-3" /> {secondsLeft}s
          </Badge>
        </div>
      </div>

      {state.phase === 'choosing_word' && (
        <div className="rounded-2xl border border-border bg-elevated/70 p-5 text-center space-y-3">
          {isDrawer ? (
            <>
              <p className="font-display font-bold text-ink">Pick a secret word to draw:</p>
              <div className="flex flex-wrap justify-center gap-2">
                {(secretGameWord?.choices ?? ['popcorn', 'campfire', 'lighthouse']).map(
                  (word) => (
                    <Button
                      key={word}
                      onClick={() =>
                        sendGameAction({ gameId: 'draw', type: 'choose_word', word })
                      }
                    >
                      {word}
                    </Button>
                  ),
                )}
              </div>
            </>
          ) : (
            <p className="text-sm text-ink-muted">
              {state.drawerName} is picking a secret word...
            </p>
          )}
        </div>
      )}

      {/* Synced Canvas */}
      <div className="overflow-hidden rounded-2xl border border-border bg-[#121017]">
        <canvas
          ref={canvasRef}
          width={800}
          height={420}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          className={cn(
            'w-full aspect-[16/9] touch-none',
            isDrawer && state.phase === 'drawing' ? 'cursor-crosshair' : 'cursor-default',
          )}
        />
      </div>

      {/* Drawer Tools */}
      {isDrawer && state.phase === 'drawing' && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-elevated/60 p-2.5">
          <div className="flex items-center gap-1.5">
            <Palette className="h-4 w-4 text-ink-subtle mr-1" />
            {BRUSH_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setBrushColor(c)}
                className={cn(
                  'h-6 w-6 rounded-full border-2',
                  brushColor === c ? 'border-white scale-110' : 'border-transparent',
                )}
                style={{ backgroundColor: c }}
                aria-label={`Color ${c}`}
              />
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setBrushWidth((w) => (w === 4 ? 10 : 4))}
            >
              <Brush className="h-3.5 w-3.5" />
              {brushWidth === 4 ? 'Thin' : 'Thick'}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => sendGameAction({ gameId: 'draw', type: 'undo' })}
            >
              <Undo2 className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => sendGameAction({ gameId: 'draw', type: 'clear' })}
            >
              <Eraser className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}

      {/* Guesser Input */}
      {!isDrawer && state.phase === 'drawing' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!guessText.trim()) return;
            sendGameAction({ gameId: 'draw', type: 'guess', guess: guessText.trim() });
            setGuessText('');
          }}
          className="flex gap-2"
        >
          <Input
            placeholder={
              alreadyGuessed
                ? 'You guessed it! Waiting for others...'
                : `Guess the ${state.wordLength}-letter word...`
            }
            disabled={alreadyGuessed}
            value={guessText}
            onChange={(e) => setGuessText(e.target.value)}
            className="flex-1"
          />
          <Button type="submit" disabled={alreadyGuessed}>
            <Send className="h-4 w-4" />
            Guess
          </Button>
        </form>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2 text-xs">
          {state.scores.map((s) => (
            <Badge key={s.participantId}>
              {s.displayName}: {s.score}
            </Badge>
          ))}
        </div>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => sendGameAction({ gameId: 'draw', type: 'next_round' })}
        >
          {state.phase === 'drawing' ? 'Reveal & End Turn' : 'Next Round'}
        </Button>
      </div>
    </div>
  );
}

function WyrView({ state }: { state: WyrGameState }) {
  const selfId = useRoomStore((s) => s.selfId);
  const sendGameAction = useRoomStore((s) => s.sendGameAction);
  const [optA, setOptA] = React.useState('');
  const [optB, setOptB] = React.useState('');

  const totalVotes = state.votesA.length + state.votesB.length;
  const pctA = totalVotes > 0 ? Math.round((state.votesA.length / totalVotes) * 100) : 0;
  const pctB = totalVotes > 0 ? Math.round((state.votesB.length / totalVotes) * 100) : 0;
  const myChoice = selfId
    ? state.votesA.includes(selfId)
      ? 'A'
      : state.votesB.includes(selfId)
        ? 'B'
        : null
    : null;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Badge tone="accent">
          Would You Rather · Prompt {state.promptIndex + 1}/{state.totalPrompts}
        </Badge>
        {state.currentPrompt.isCustom && (
          <Badge tone="teal">Custom by {state.currentPrompt.addedBy}</Badge>
        )}
      </div>

      {state.phase === 'finished' ? (
        <div className="rounded-2xl border border-border bg-elevated/60 p-6 text-center space-y-2">
          <Sparkles className="mx-auto h-8 w-8 text-accent-warm" />
          <h3 className="font-display text-lg font-bold text-ink">
            All prompts completed!
          </h3>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              { key: 'A' as const, text: state.currentPrompt.optionA, pct: pctA, count: state.votesA.length },
              { key: 'B' as const, text: state.currentPrompt.optionB, pct: pctB, count: state.votesB.length },
            ]
          ).map((item) => {
            const picked = myChoice === item.key;
            return (
              <button
                key={item.key}
                type="button"
                disabled={state.phase === 'results'}
                onClick={() =>
                  sendGameAction({ gameId: 'wyr', type: 'vote', choice: item.key })
                }
                className={cn(
                  'relative overflow-hidden rounded-2xl border p-5 text-left transition-all',
                  picked
                    ? 'border-accent bg-accent-soft'
                    : 'border-border bg-elevated/70 hover:border-accent',
                )}
              >
                {state.phase === 'results' && (
                  <div
                    className="absolute inset-y-0 left-0 bg-accent/20 transition-all"
                    style={{ width: `${item.pct}%` }}
                  />
                )}
                <div className="relative space-y-2">
                  <span className="font-mono text-xs font-bold text-accent">
                    OPTION {item.key}
                  </span>
                  <p className="font-display text-base font-bold text-ink">{item.text}</p>
                  {state.phase === 'results' && (
                    <p className="text-xs font-mono text-ink-muted flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5 text-status-good" />
                      {item.pct}% ({item.count} vote{item.count === 1 ? '' : 's'})
                    </p>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-ink-muted">{totalVotes} votes cast</span>
        <div className="flex gap-2">
          {state.phase === 'voting' && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => sendGameAction({ gameId: 'wyr', type: 'reveal' })}
            >
              Reveal Results
            </Button>
          )}
          <Button
            size="sm"
            onClick={() => sendGameAction({ gameId: 'wyr', type: 'next' })}
          >
            Next Prompt
          </Button>
        </div>
      </div>

      {/* Add Custom Prompt */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!optA.trim() || !optB.trim()) return;
          sendGameAction({
            gameId: 'wyr',
            type: 'add_custom',
            optionA: optA.trim(),
            optionB: optB.trim(),
          });
          setOptA('');
          setOptB('');
        }}
        className="rounded-2xl border border-border bg-elevated/50 p-3 space-y-2"
      >
        <p className="text-xs font-semibold text-ink">Queue a custom prompt</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <Input
            placeholder="Option A..."
            value={optA}
            onChange={(e) => setOptA(e.target.value)}
          />
          <Input
            placeholder="Option B..."
            value={optB}
            onChange={(e) => setOptB(e.target.value)}
          />
        </div>
        <Button type="submit" size="sm" variant="outline">
          <Plus className="h-3.5 w-3.5" />
          Add Custom Dilemma
        </Button>
      </form>
    </div>
  );
}

export function GamesStage() {
  const gameState = useRoomStore((s) => s.snapshot?.gameState);
  const exitGame = useRoomStore((s) => s.exitGame);

  if (!gameState) return null;

  return (
    <div className="rounded-3xl glass-panel p-5 sm:p-6 space-y-4">
      <div className="flex items-center justify-between border-b border-border pb-3">
        <div className="flex items-center gap-2 font-display font-bold text-ink">
          <Gamepad2 className="h-5 w-5 text-accent-warm" />
          Party Game Arena
        </div>
        <Button size="sm" variant="outline" onClick={exitGame}>
          <ArrowLeft className="h-3.5 w-3.5" />
          Return to Hangout
        </Button>
      </div>

      {gameState.gameId === 'trivia' && <TriviaView state={gameState} />}
      {gameState.gameId === 'draw' && <DrawGuessView state={gameState} />}
      {gameState.gameId === 'wyr' && <WyrView state={gameState} />}
    </div>
  );
}
