import {useState} from 'react';
import {Eye, RotateCcw} from 'lucide-react';
import type {GameEvent, TurnSnapshot} from '../engine/ticTacToe.ts';

interface TurnHistoryPanelProps {
  timeline: TurnSnapshot[];
  events: GameEvent[];
  previewTurnIndex: number | null;
  canRestore: boolean;
  onSelectPreview: (turnIndex: number | null) => void;
  onRestoreTurn: (snap: TurnSnapshot) => void;
}

function formatTime(iso: string): string {
  try {
    const date = new Date(iso);
    return date.toLocaleTimeString([], {hour: '2-digit', minute: '2-digit', second: '2-digit'});
  } catch {
    return '';
  }
}

export function TurnHistoryPanel({
  timeline,
  events,
  previewTurnIndex,
  canRestore,
  onSelectPreview,
  onRestoreTurn,
}: TurnHistoryPanelProps) {
  const [activeTab, setActiveTab] = useState<'timeline' | 'ledger'>('timeline');
  const liveTurnIndex = timeline.length - 1;
  const activeDisplayTurn = previewTurnIndex ?? liveTurnIndex;

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
      <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Event-Sourced History</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {timeline.length - 1} {timeline.length - 1 === 1 ? 'move' : 'moves'} active · {events.length}{' '}
            {events.length === 1 ? 'event' : 'events'} stored
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('timeline')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'timeline'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Turn Timeline
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('ledger')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'ledger'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Event Ledger
          </button>
        </div>
      </div>

      {activeTab === 'timeline' ? (
        <div className="mt-4 space-y-1.5 max-h-[430px] overflow-y-auto pr-1">
          {timeline.map((snap) => {
            const isSelected = activeDisplayTurn === snap.turnIndex;
            const isLiveHead = snap.turnIndex === liveTurnIndex;

            return (
              <div
                key={`${snap.turnIndex}_${snap.eventSeq}`}
                className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg border transition-colors ${
                  isSelected
                    ? 'bg-slate-50 border-slate-300'
                    : 'bg-white border-transparent hover:bg-slate-50/70 hover:border-slate-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectPreview(isLiveHead ? null : snap.turnIndex)}
                  className="flex-1 text-left min-w-0 cursor-pointer"
                >
                  <div className="flex items-center gap-2 text-sm font-medium text-slate-900">
                    <span className="font-mono text-xs text-slate-500 tabular-nums w-12 shrink-0">
                      Turn {snap.turnIndex}
                    </span>
                    {snap.turnIndex === 0 ? (
                      <span className="truncate">Initial empty board</span>
                    ) : (
                      <span className="truncate">
                        <span
                          className={
                            snap.lastMoveMark === 'X'
                              ? 'text-blue-600 font-semibold'
                              : 'text-amber-600 font-semibold'
                          }
                        >
                          {snap.lastMoveMark}
                        </span>{' '}
                        placed at <span className="font-mono">{snap.lastCoord}</span>
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5 pl-14">
                    <span className="truncate">{snap.actorName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{formatTime(snap.timestamp)}</span>
                    {isLiveHead && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-700 font-medium">Current</span>
                      </>
                    )}
                    {isSelected && !isLiveHead && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-blue-600 font-medium">Previewing</span>
                      </>
                    )}
                  </div>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  {!isLiveHead && (
                    <button
                      type="button"
                      onClick={() => onSelectPreview(isSelected ? null : snap.turnIndex)}
                      title={isSelected ? 'Return to current turn' : `Preview Turn ${snap.turnIndex}`}
                      className="p-2 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
                      aria-label={`Preview Turn ${snap.turnIndex}`}
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                  )}

                  {!isLiveHead && canRestore && (
                    <button
                      type="button"
                      onClick={() => onRestoreTurn(snap)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Restore
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="mt-4 space-y-2 max-h-[430px] overflow-y-auto pr-1">
          {[...events].reverse().map((ev) => (
            <div
              key={ev.id}
              className="px-3 py-2.5 rounded-lg border border-slate-200 bg-slate-50/50 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-semibold text-slate-800 tabular-nums">
                  #{ev.seq} · {ev.type}
                </span>
                <span className="font-mono text-slate-500 tabular-nums">
                  {formatTime(ev.timestamp)}
                </span>
              </div>
              <div className="text-slate-600 mt-1">
                {ev.type === 'GAME_CREATED' && `Match initialized by ${ev.actorName}`}
                {ev.type === 'MOVE_PLACED' &&
                  `${ev.actorName} placed ${ev.mark} at ${ev.coord}`}
                {ev.type === 'STATE_RESTORED' &&
                  `${ev.actorName} restored board state to Turn ${ev.targetTurnIndex ?? ev.targetSeq}`}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
