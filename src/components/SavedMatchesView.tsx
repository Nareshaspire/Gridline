import {Trash2, Play} from 'lucide-react';
import {replayEvents} from '../engine/ticTacToe.ts';
import type {StoredMatch} from '../engine/storage.ts';

interface SavedMatchesViewProps {
  matches: StoredMatch[];
  onResumeMatch: (match: StoredMatch) => void;
  onDeleteMatch: (gameId: string) => void;
}

export function SavedMatchesView({
  matches,
  onResumeMatch,
  onDeleteMatch,
}: SavedMatchesViewProps) {
  return (
    <div className="max-w-[960px] mx-auto px-6 py-8">
      <div className="pb-6 border-b border-slate-200">
        <h1 className="text-2xl font-bold text-slate-900">Saved Matches</h1>
        <p className="text-sm text-slate-600 mt-1">
          Resume any local or AI match from its stored event log, inspect prior turns, or roll back to an earlier move.
        </p>
      </div>

      {matches.length === 0 ? (
        <div className="mt-8 bg-white border border-slate-200 rounded-xl p-10 text-center">
          <p className="text-base font-medium text-slate-900">No saved matches yet</p>
          <p className="text-sm text-slate-500 mt-1">
            Play a game against the Minimax AI or in Pass &amp; Play mode and your event history will appear here.
          </p>
        </div>
      ) : (
        <div className="mt-6 divide-y divide-slate-200 bg-white border border-slate-200 rounded-xl overflow-hidden">
          {matches.map((item) => {
            const state = replayEvents(item.events);
            const outcomeLabel =
              state.winner === 'DRAW'
                ? 'Draw'
                : state.winner
                ? `${state.winner} Won`
                : `${state.nextTurn} to Move`;

            return (
              <div
                key={item.game.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-5 py-4 hover:bg-slate-50/70 transition-colors"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div
                    className="grid grid-cols-3 gap-0.5 w-12 h-12 p-1 bg-slate-100 rounded-md border border-slate-200 shrink-0"
                    aria-hidden="true"
                  >
                    {state.board.map((cell, i) => (
                      <div
                        key={i}
                        className="bg-white rounded-[2px] flex items-center justify-center text-[9px] font-bold"
                      >
                        <span
                          className={
                            cell === 'X'
                              ? 'text-blue-600'
                              : cell === 'O'
                              ? 'text-amber-600'
                              : 'text-transparent'
                          }
                        >
                          {cell ?? '·'}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">
                      {item.game.playerX?.name ?? 'Player X'} vs{' '}
                      {item.game.playerO?.name ?? 'Player O'}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
                      <span>{outcomeLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{state.moveCount} moves</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{item.events.length} events</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {item.game.mode === 'ai'
                          ? `AI (${item.game.aiDifficulty})`
                          : item.game.mode === 'multiplayer'
                          ? `Online (${item.game.code})`
                          : 'Pass & Play'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onResumeMatch(item)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Open Match
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteMatch(item.game.id)}
                    aria-label="Delete saved match"
                    className="p-2 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
