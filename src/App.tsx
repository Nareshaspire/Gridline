import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Check,
  Copy,
  Link2,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  cellToCoord,
  chooseAIMove,
  replayEvents,
  type AIDifficulty,
  type GameDocument,
  type GameEvent,
  type GameMode,
  type PlayerMark,
  type TurnSnapshot,
} from './engine/ticTacToe.ts';
import {
  deleteSavedMatch,
  loadLocalProfile,
  loadSavedMatches,
  loadSoundPreference,
  saveLocalProfile,
  saveSoundPreference,
  upsertSavedMatch,
  type LocalProfile,
  type StoredMatch,
} from './engine/storage.ts';
import {playMoveSound, playOutcomeSound, playRestoreSound} from './engine/sound.ts';
import {GameBoard} from './components/GameBoard.tsx';
import {TurnHistoryPanel} from './components/TurnHistoryPanel.tsx';
import {SavedMatchesView} from './components/SavedMatchesView.tsx';
import {ArchitectureView} from './components/ArchitectureView.tsx';

type NavView = 'play' | 'matches' | 'architecture';

function createEventId(): string {
  return `ev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function createLocalMatch(
  mode: 'ai' | 'local',
  profile: LocalProfile,
  aiDifficulty: AIDifficulty,
  humanMark: PlayerMark,
): StoredMatch {
  const now = new Date().toISOString();
  const id = `local_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const aiPlayer = {
    id: 'minimax_ai',
    name: `Minimax AI (${aiDifficulty[0].toUpperCase()}${aiDifficulty.slice(1)})`,
    isAI: true,
  };

  const playerX =
    mode === 'ai'
      ? humanMark === 'X'
        ? {id: profile.id, name: profile.name}
        : aiPlayer
      : {id: profile.id, name: `${profile.name} (X)`};

  const playerO =
    mode === 'ai'
      ? humanMark === 'O'
        ? {id: profile.id, name: profile.name}
        : aiPlayer
      : {id: `${profile.id}_p2`, name: 'Player 2 (O)'};

  const game: GameDocument = {
    id,
    code: id.slice(-6).toUpperCase(),
    mode,
    aiDifficulty,
    humanMark,
    playerX,
    playerO,
    status: 'active',
    createdAt: now,
    updatedAt: now,
  };

  const initialEvent: GameEvent = {
    id: createEventId(),
    seq: 0,
    type: 'GAME_CREATED',
    timestamp: now,
    actorId: profile.id,
    actorName: profile.name,
  };

  return {game, events: [initialEvent]};
}

export default function App() {
  const [profile, setProfile] = useState<LocalProfile>(() => loadLocalProfile());
  const [nameInput, setNameInput] = useState<string>(() => loadLocalProfile().name);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => loadSoundPreference());
  const [activeView, setActiveView] = useState<NavView>('play');

  const [selectedMode, setSelectedMode] = useState<GameMode>('ai');
  const [aiDifficulty, setAiDifficulty] = useState<AIDifficulty>('unbeatable');
  const [humanMark, setHumanMark] = useState<PlayerMark>('X');

  const [currentMatch, setCurrentMatch] = useState<StoredMatch>(() =>
    createLocalMatch('ai', loadLocalProfile(), 'unbeatable', 'X'),
  );
  const [savedMatches, setSavedMatches] = useState<StoredMatch[]>(() => loadSavedMatches());
  const [previewTurnIndex, setPreviewTurnIndex] = useState<number | null>(null);

  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [isNetworkBusy, setIsNetworkBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<'code' | 'link' | null>(null);

  const previousWinnerRef = useRef<string | null>(null);

  const reconstructed = useMemo(
    () => replayEvents(currentMatch.events),
    [currentMatch.events],
  );

  const displayedSnapshot: TurnSnapshot = useMemo(() => {
    if (
      previewTurnIndex !== null &&
      previewTurnIndex >= 0 &&
      previewTurnIndex < reconstructed.timeline.length
    ) {
      return reconstructed.timeline[previewTurnIndex];
    }
    return reconstructed.timeline[reconstructed.timeline.length - 1];
  }, [previewTurnIndex, reconstructed.timeline]);

  const isPreviewMode =
    previewTurnIndex !== null && previewTurnIndex < reconstructed.timeline.length - 1;

  // Determine the local user's mark in the current match
  const localParticipantMark = useMemo<PlayerMark | null>(() => {
    const {game} = currentMatch;
    if (game.mode === 'local') return reconstructed.nextTurn;
    if (game.mode === 'ai') return game.humanMark;
    if (game.playerX?.id === profile.id) return 'X';
    if (game.playerO?.id === profile.id) return 'O';
    return null;
  }, [currentMatch, profile.id, reconstructed.nextTurn]);

  const isOnlineWaiting =
    currentMatch.game.mode === 'multiplayer' && currentMatch.game.playerO === null;

  const canMakeMove = useMemo(() => {
    if (isPreviewMode || reconstructed.isFinished || isOnlineWaiting || isNetworkBusy) {
      return false;
    }
    if (currentMatch.game.mode === 'local') return true;
    if (currentMatch.game.mode === 'ai') {
      return reconstructed.nextTurn === currentMatch.game.humanMark;
    }
    return localParticipantMark === reconstructed.nextTurn;
  }, [
    currentMatch.game.humanMark,
    currentMatch.game.mode,
    isNetworkBusy,
    isOnlineWaiting,
    isPreviewMode,
    localParticipantMark,
    reconstructed.isFinished,
    reconstructed.nextTurn,
  ]);

  const canRestoreTurns = useMemo(() => {
    if (isNetworkBusy) return false;
    if (currentMatch.game.mode !== 'multiplayer') return true;
    return localParticipantMark === 'X' || localParticipantMark === 'O';
  }, [currentMatch.game.mode, isNetworkBusy, localParticipantMark]);

  // Persist local/AI matches in localStorage whenever events update
  useEffect(() => {
    if (currentMatch.game.mode !== 'multiplayer' && currentMatch.events.length > 1) {
      const updatedList = upsertSavedMatch(currentMatch);
      setSavedMatches(updatedList);
    }
  }, [currentMatch]);

  // Sound feedback when a game concludes
  useEffect(() => {
    const winner = reconstructed.winner;
    if (winner && previousWinnerRef.current !== winner) {
      playOutcomeSound(winner === 'DRAW' ? 'draw' : 'win', soundEnabled);
    }
    previousWinnerRef.current = winner;
  }, [reconstructed.winner, soundEnabled]);

  // Trigger Minimax AI move automatically when it's AI's turn
  useEffect(() => {
    if (currentMatch.game.mode !== 'ai') return;
    if (isPreviewMode || reconstructed.isFinished) return;

    const aiMark: PlayerMark = currentMatch.game.humanMark === 'X' ? 'O' : 'X';
    if (reconstructed.nextTurn !== aiMark) return;

    const timer = window.setTimeout(() => {
      const chosenCell = chooseAIMove(
        reconstructed.board,
        aiMark,
        currentMatch.game.aiDifficulty,
      );
      if (chosenCell === null) return;

      setCurrentMatch((prev) => {
        const latestState = replayEvents(prev.events);
        if (latestState.isFinished || latestState.nextTurn !== aiMark) return prev;
        if (latestState.board[chosenCell] !== null) return prev;

        const nextSeq =
          prev.events.length > 0 ? prev.events[prev.events.length - 1].seq + 1 : 0;
        const now = new Date().toISOString();
        const aiActor =
          aiMark === 'X'
            ? prev.game.playerX ?? {id: 'minimax_ai', name: 'Minimax AI'}
            : prev.game.playerO ?? {id: 'minimax_ai', name: 'Minimax AI'};

        const moveEvent: GameEvent = {
          id: createEventId(),
          seq: nextSeq,
          type: 'MOVE_PLACED',
          timestamp: now,
          actorId: aiActor.id,
          actorName: aiActor.name,
          mark: aiMark,
          cell: chosenCell,
          coord: cellToCoord(chosenCell),
        };

        const nextEvents = [...prev.events, moveEvent];
        const nextReplayed = replayEvents(nextEvents);
        playMoveSound(aiMark, soundEnabled);

        return {
          game: {
            ...prev.game,
            status: nextReplayed.isFinished ? 'finished' : 'active',
            updatedAt: now,
          },
          events: nextEvents,
        };
      });
    }, 420);

    return () => window.clearTimeout(timer);
  }, [
    currentMatch.game.aiDifficulty,
    currentMatch.game.humanMark,
    currentMatch.game.mode,
    isPreviewMode,
    reconstructed.board,
    reconstructed.isFinished,
    reconstructed.nextTurn,
    soundEnabled,
  ]);

  // Subscribe to Server-Sent Events for live multiplayer sync
  useEffect(() => {
    if (currentMatch.game.mode !== 'multiplayer') return;
    const code = currentMatch.game.code;
    const source = new EventSource(`/api/games/${encodeURIComponent(code)}/stream`);

    source.onmessage = (msg) => {
      try {
        const parsed = JSON.parse(msg.data) as {game: GameDocument; events: GameEvent[]};
        setCurrentMatch((prev) => {
          if (prev.game.code !== parsed.game.code) return prev;
          if (parsed.events.length > prev.events.length) {
            const latest = parsed.events[parsed.events.length - 1];
            if (latest.type === 'MOVE_PLACED' && latest.mark) {
              playMoveSound(latest.mark, soundEnabled);
            } else if (latest.type === 'STATE_RESTORED') {
              playRestoreSound(soundEnabled);
            }
          }
          return {game: parsed.game, events: parsed.events};
        });
      } catch {
        // Ignore malformed SSE packets
      }
    };

    return () => {
      source.close();
    };
  }, [currentMatch.game.code, currentMatch.game.mode, soundEnabled]);

  const joinOnlineMatch = useCallback(
    async (rawCode: string, activeProfile: LocalProfile) => {
      const code = rawCode.trim().toUpperCase();
      if (!code) {
        setErrorMessage('Enter a 6-character match code to join.');
        return;
      }
      setIsNetworkBusy(true);
      setErrorMessage(null);
      try {
        const res = await fetch(`/api/games/${encodeURIComponent(code)}/join`, {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            playerId: activeProfile.id,
            playerName: activeProfile.name,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Could not join match.');
        }
        setSelectedMode('multiplayer');
        setCurrentMatch({game: data.game, events: data.events});
        setPreviewTurnIndex(null);
        setActiveView('play');
        setJoinCodeInput('');

        const url = new URL(window.location.href);
        url.searchParams.set('code', data.game.code);
        window.history.replaceState({}, '', url.toString());
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Unable to join match.');
      } finally {
        setIsNetworkBusy(false);
      }
    },
    [],
  );

  // Auto-join if ?code=XXXXXX is present in URL
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    if (code && code.trim().length >= 4) {
      joinOnlineMatch(code, profile);
    }
    // Run once on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const createOnlineMatch = useCallback(
    async (activeProfile: LocalProfile) => {
      setIsNetworkBusy(true);
      setErrorMessage(null);
      try {
        const res = await fetch('/api/games', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            playerId: activeProfile.id,
            playerName: activeProfile.name,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Failed to create online match.');
        }
        setSelectedMode('multiplayer');
        setCurrentMatch({game: data.game, events: data.events});
        setPreviewTurnIndex(null);
        setActiveView('play');

        const url = new URL(window.location.href);
        url.searchParams.set('code', data.game.code);
        window.history.replaceState({}, '', url.toString());
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Unable to create online match.');
      } finally {
        setIsNetworkBusy(false);
      }
    },
    [],
  );

  const startFreshMatch = useCallback(
    (
      modeOverride?: GameMode,
      diffOverride?: AIDifficulty,
      markOverride?: PlayerMark,
    ) => {
      const targetMode = modeOverride ?? selectedMode;
      const targetDiff = diffOverride ?? aiDifficulty;
      const targetMark = markOverride ?? humanMark;
      setErrorMessage(null);
      setPreviewTurnIndex(null);
      previousWinnerRef.current = null;

      if (targetMode === 'multiplayer') {
        createOnlineMatch(profile);
        return;
      }

      const url = new URL(window.location.href);
      if (url.searchParams.has('code')) {
        url.searchParams.delete('code');
        window.history.replaceState({}, '', url.toString());
      }

      const fresh = createLocalMatch(targetMode, profile, targetDiff, targetMark);
      setCurrentMatch(fresh);
      setActiveView('play');
    },
    [aiDifficulty, createOnlineMatch, humanMark, profile, selectedMode],
  );

  const handleModeChange = (nextMode: GameMode) => {
    setSelectedMode(nextMode);
    if (nextMode === 'multiplayer') {
      if (currentMatch.game.mode !== 'multiplayer') {
        createOnlineMatch(profile);
      }
    } else {
      startFreshMatch(nextMode, aiDifficulty, humanMark);
    }
  };

  const handleDifficultyChange = (nextDiff: AIDifficulty) => {
    setAiDifficulty(nextDiff);
    if (selectedMode === 'ai') {
      startFreshMatch('ai', nextDiff, humanMark);
    }
  };

  const handleHumanMarkChange = (nextMark: PlayerMark) => {
    setHumanMark(nextMark);
    if (selectedMode === 'ai') {
      startFreshMatch('ai', aiDifficulty, nextMark);
    }
  };

  const handleCellClick = async (cell: number) => {
    if (!canMakeMove) return;
    const mark = reconstructed.nextTurn;
    setErrorMessage(null);

    if (currentMatch.game.mode === 'multiplayer') {
      setIsNetworkBusy(true);
      try {
        const res = await fetch(
          `/api/games/${encodeURIComponent(currentMatch.game.code)}/events`,
          {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({
              playerId: profile.id,
              type: 'MOVE_PLACED',
              cell,
            }),
          },
        );
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Move rejected.');
        }
        setCurrentMatch({game: data.game, events: data.events});
        playMoveSound(mark, soundEnabled);
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Unable to submit move.');
      } finally {
        setIsNetworkBusy(false);
      }
      return;
    }

    const nextSeq =
      currentMatch.events.length > 0
        ? currentMatch.events[currentMatch.events.length - 1].seq + 1
        : 0;
    const now = new Date().toISOString();
    const actor =
      mark === 'X'
        ? currentMatch.game.playerX ?? {id: profile.id, name: profile.name}
        : currentMatch.game.playerO ?? {id: profile.id, name: 'Player 2'};

    const moveEvent: GameEvent = {
      id: createEventId(),
      seq: nextSeq,
      type: 'MOVE_PLACED',
      timestamp: now,
      actorId: actor.id,
      actorName: actor.name,
      mark,
      cell,
      coord: cellToCoord(cell),
    };

    const nextEvents = [...currentMatch.events, moveEvent];
    const nextReplayed = replayEvents(nextEvents);
    playMoveSound(mark, soundEnabled);

    setCurrentMatch({
      game: {
        ...currentMatch.game,
        status: nextReplayed.isFinished ? 'finished' : 'active',
        updatedAt: now,
      },
      events: nextEvents,
    });
  };

  const handleRestoreTurn = async (snap: TurnSnapshot) => {
    if (!canRestoreTurns) return;
    setErrorMessage(null);
    setPreviewTurnIndex(null);

    if (currentMatch.game.mode === 'multiplayer') {
      setIsNetworkBusy(true);
      try {
        const res = await fetch(
          `/api/games/${encodeURIComponent(currentMatch.game.code)}/events`,
          {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({
              playerId: profile.id,
              type: 'STATE_RESTORED',
              targetSeq: snap.eventSeq,
            }),
          },
        );
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Could not restore turn.');
        }
        setCurrentMatch({game: data.game, events: data.events});
        playRestoreSound(soundEnabled);
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Unable to restore turn.');
      } finally {
        setIsNetworkBusy(false);
      }
      return;
    }

    const nextSeq =
      currentMatch.events.length > 0
        ? currentMatch.events[currentMatch.events.length - 1].seq + 1
        : 0;
    const now = new Date().toISOString();

    const restoreEvent: GameEvent = {
      id: createEventId(),
      seq: nextSeq,
      type: 'STATE_RESTORED',
      timestamp: now,
      actorId: profile.id,
      actorName: profile.name,
      targetSeq: snap.eventSeq,
      targetTurnIndex: snap.turnIndex,
    };

    const nextEvents = [...currentMatch.events, restoreEvent];
    const nextReplayed = replayEvents(nextEvents);
    previousWinnerRef.current = nextReplayed.winner;
    playRestoreSound(soundEnabled);

    setCurrentMatch({
      game: {
        ...currentMatch.game,
        status: nextReplayed.isFinished ? 'finished' : 'active',
        updatedAt: now,
      },
      events: nextEvents,
    });
  };

  const handleSaveName = () => {
    const cleaned = nameInput.trim().slice(0, 32) || 'Player 1';
    setNameInput(cleaned);
    const updated = {...profile, name: cleaned};
    setProfile(updated);
    saveLocalProfile(updated);
  };

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    saveSoundPreference(next);
  };

  const copyToClipboard = async (text: string, field: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      setErrorMessage('Clipboard access was blocked by your browser.');
    }
  };

  const shareUrl = `${window.location.origin}/?code=${currentMatch.game.code}`;

  const statusHeadline = useMemo(() => {
    if (isPreviewMode) {
      return `Previewing Turn ${displayedSnapshot.turnIndex} of ${reconstructed.timeline.length - 1}`;
    }
    if (isOnlineWaiting) {
      return 'Waiting for Player O to join via code or share link';
    }
    if (reconstructed.winner === 'DRAW') {
      return 'Match Drawn · All 9 squares filled';
    }
    if (reconstructed.winner === 'X' || reconstructed.winner === 'O') {
      const winnerName =
        reconstructed.winner === 'X'
          ? currentMatch.game.playerX?.name ?? 'Player X'
          : currentMatch.game.playerO?.name ?? 'Player O';
      return `${reconstructed.winner} Wins · ${winnerName}`;
    }
    const turnOwner =
      reconstructed.nextTurn === 'X'
        ? currentMatch.game.playerX?.name ?? 'Player X'
        : currentMatch.game.playerO?.name ?? 'Player O';
    return `${reconstructed.nextTurn} to move · ${turnOwner}`;
  }, [
    currentMatch.game.playerO?.name,
    currentMatch.game.playerX?.name,
    displayedSnapshot.turnIndex,
    isOnlineWaiting,
    isPreviewMode,
    reconstructed.nextTurn,
    reconstructed.timeline.length,
    reconstructed.winner,
  ]);

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      {/* Three-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-[1200px] mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              setActiveView('play');
            }}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Gridline
          </a>

          <nav className="flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => setActiveView('play')}
              className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer pb-0.5 ${
                activeView === 'play'
                  ? 'text-slate-900 border-b-2 border-slate-900'
                  : 'hover:text-slate-900'
              }`}
            >
              Play
            </button>
            <button
              type="button"
              onClick={() => setActiveView('matches')}
              className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer pb-0.5 ${
                activeView === 'matches'
                  ? 'text-slate-900 border-b-2 border-slate-900'
                  : 'hover:text-slate-900'
              }`}
            >
              Saved Matches
            </button>
            <button
              type="button"
              onClick={() => setActiveView('architecture')}
              className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer pb-0.5 ${
                activeView === 'architecture'
                  ? 'text-slate-900 border-b-2 border-slate-900'
                  : 'hover:text-slate-900'
              }`}
            >
              How It Works
            </button>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => startFreshMatch()}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              New Match
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {activeView === 'play' && (
          <div className="max-w-[1200px] mx-auto px-6 py-8 space-y-6">
            {/* Workspace Configuration Toolbar */}
            <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => handleModeChange('ai')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedMode === 'ai'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    vs Minimax AI
                  </button>
                  <button
                    type="button"
                    onClick={() => handleModeChange('multiplayer')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedMode === 'multiplayer'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Online Match
                  </button>
                  <button
                    type="button"
                    onClick={() => handleModeChange('local')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedMode === 'local'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Pass &amp; Play
                  </button>
                </div>

                {selectedMode === 'ai' && (
                  <>
                    <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                      {(['unbeatable', 'tactical', 'casual'] as const).map((diff) => (
                        <button
                          key={diff}
                          type="button"
                          onClick={() => handleDifficultyChange(diff)}
                          className={`px-2.5 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            aiDifficulty === diff
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {diff}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                      {(['X', 'O'] as const).map((mark) => (
                        <button
                          key={mark}
                          type="button"
                          onClick={() => handleHumanMarkChange(mark)}
                          className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            humanMark === mark
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Play {mark}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>

              {/* Player Identity & Sound Controls */}
              <div className="flex flex-wrap items-center gap-3">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSaveName();
                  }}
                  className="flex items-center gap-2"
                >
                  <label htmlFor="player-name-input" className="text-xs text-slate-500 whitespace-nowrap">
                    Player:
                  </label>
                  <input
                    id="player-name-input"
                    type="text"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    onBlur={handleSaveName}
                    maxLength={32}
                    className="w-32 px-2.5 py-1.5 text-xs font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-slate-400"
                  />
                </form>

                <button
                  type="button"
                  onClick={toggleSound}
                  aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-md hover:text-slate-900 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                  <span>{soundEnabled ? 'Sound On' : 'Muted'}</span>
                </button>
              </div>
            </section>

            {/* Multiplayer Room Invite & Join Strip */}
            {selectedMode === 'multiplayer' && currentMatch.game.mode === 'multiplayer' && (
              <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="text-xs text-slate-500">Match Code</div>
                  <div className="font-mono text-base font-semibold tracking-widest text-slate-900 tabular-nums px-3 py-1 bg-slate-100 rounded-md">
                    {currentMatch.game.code}
                  </div>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(currentMatch.game.code, 'code')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedField === 'code' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedField === 'code' ? 'Copied Code' : 'Copy Code'}
                  </button>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(shareUrl, 'link')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedField === 'link' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Link2 className="w-3.5 h-3.5" />}
                    {copiedField === 'link' ? 'Copied Share Link' : 'Copy Share Link'}
                  </button>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    joinOnlineMatch(joinCodeInput, profile);
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    placeholder="Enter 6-char code"
                    value={joinCodeInput}
                    onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                    maxLength={8}
                    className="w-36 px-3 py-1.5 text-xs font-mono uppercase tracking-wider text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-slate-400"
                  />
                  <button
                    type="submit"
                    disabled={isNetworkBusy}
                    className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Join Match
                  </button>
                </form>
              </section>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-lg text-sm flex items-center justify-between gap-4"
              >
                <span>{errorMessage}</span>
                <button
                  type="button"
                  onClick={() => setErrorMessage(null)}
                  className="text-xs font-medium underline cursor-pointer shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Main 2-Column Arena */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left Column: Focal Game Board */}
              <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 sm:p-7">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 border-b border-slate-200">
                  <div>
                    <h1 className="text-xl sm:text-2xl font-bold text-slate-900 text-balance">
                      {statusHeadline}
                    </h1>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
                      <span>
                        X: <strong className="font-medium text-slate-800">{currentMatch.game.playerX?.name ?? 'Open'}</strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        O: <strong className="font-medium text-slate-800">{currentMatch.game.playerO?.name ?? 'Waiting...'}</strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        Turn {displayedSnapshot.turnIndex} / 9
                      </span>
                    </div>
                  </div>

                  {reconstructed.isFinished && !isPreviewMode && (
                    <button
                      type="button"
                      onClick={() => startFreshMatch()}
                      className="px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Play Again
                    </button>
                  )}
                </div>

                {isPreviewMode && (
                  <div className="mt-4 px-4 py-2.5 bg-slate-100 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs font-medium text-slate-800">
                      Viewing snapshot from Turn {displayedSnapshot.turnIndex}. Live play is paused while inspecting.
                    </span>
                    <div className="flex items-center gap-2">
                      {canRestoreTurns && (
                        <button
                          type="button"
                          onClick={() => handleRestoreTurn(displayedSnapshot)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Restore Turn {displayedSnapshot.turnIndex}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setPreviewTurnIndex(null)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Back to Live
                      </button>
                    </div>
                  </div>
                )}

                <div className="mt-5 max-w-[440px] mx-auto">
                  <GameBoard
                    board={displayedSnapshot.board}
                    nextTurn={displayedSnapshot.nextTurn}
                    winningLine={displayedSnapshot.winningLine}
                    lastMoveCell={displayedSnapshot.lastMoveCell}
                    canInteract={canMakeMove}
                    isPreviewMode={isPreviewMode}
                    onCellClick={handleCellClick}
                  />
                </div>

                <div className="mt-5 pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span>
                    {currentMatch.game.mode === 'ai'
                      ? `Algorithm: Minimax (${currentMatch.game.aiDifficulty})`
                      : currentMatch.game.mode === 'multiplayer'
                      ? localParticipantMark
                        ? `Your Mark: ${localParticipantMark}`
                        : 'Viewing as Spectator'
                      : 'Local Pass & Play'}
                  </span>
                  <span>Click any prior turn on the right to preview or restore state</span>
                </div>
              </section>

              {/* Right Column: Event-Sourced Turn Timeline & Replay */}
              <div className="lg:col-span-5">
                <TurnHistoryPanel
                  timeline={reconstructed.timeline}
                  events={currentMatch.events}
                  previewTurnIndex={previewTurnIndex}
                  canRestore={canRestoreTurns}
                  onSelectPreview={setPreviewTurnIndex}
                  onRestoreTurn={handleRestoreTurn}
                />
              </div>
            </div>
          </div>
        )}

        {activeView === 'matches' && (
          <SavedMatchesView
            matches={savedMatches}
            onResumeMatch={(match) => {
              setSelectedMode(match.game.mode);
              setAiDifficulty(match.game.aiDifficulty);
              setHumanMark(match.game.humanMark);
              setCurrentMatch(match);
              setPreviewTurnIndex(null);
              previousWinnerRef.current = replayEvents(match.events).winner;
              setActiveView('play');
            }}
            onDeleteMatch={(gameId) => {
              const next = deleteSavedMatch(gameId);
              setSavedMatches(next);
            }}
          />
        )}

        {activeView === 'architecture' && <ArchitectureView />}
      </main>
    </div>
  );
}
