export type PlayerMark = 'X' | 'O';
export type CellValue = PlayerMark | null;
export type BoardState = [
  CellValue,
  CellValue,
  CellValue,
  CellValue,
  CellValue,
  CellValue,
  CellValue,
  CellValue,
  CellValue,
];

export type GameMode = 'ai' | 'multiplayer' | 'local';
export type AIDifficulty = 'unbeatable' | 'tactical' | 'casual';
export type GameStatus = 'waiting' | 'active' | 'finished';

export interface PlayerInfo {
  id: string;
  name: string;
  isAI?: boolean;
}

export interface GameEvent {
  id: string;
  seq: number;
  type: 'GAME_CREATED' | 'MOVE_PLACED' | 'STATE_RESTORED';
  timestamp: string;
  actorId: string;
  actorName: string;
  mark?: PlayerMark;
  cell?: number;
  coord?: string;
  targetSeq?: number;
  targetTurnIndex?: number;
}

export interface GameDocument {
  id: string;
  code: string;
  mode: GameMode;
  aiDifficulty: AIDifficulty;
  humanMark: PlayerMark;
  playerX: PlayerInfo | null;
  playerO: PlayerInfo | null;
  status: GameStatus;
  createdAt: string;
  updatedAt: string;
}

export interface TurnSnapshot {
  turnIndex: number;
  eventSeq: number;
  board: BoardState;
  nextTurn: PlayerMark;
  winner: PlayerMark | 'DRAW' | null;
  winningLine: [number, number, number] | null;
  lastMoveCell: number | null;
  lastMoveMark: PlayerMark | null;
  lastCoord: string | null;
  actorName: string;
  timestamp: string;
}

export interface ReconstructedGameState {
  board: BoardState;
  nextTurn: PlayerMark;
  winner: PlayerMark | 'DRAW' | null;
  winningLine: [number, number, number] | null;
  moveCount: number;
  timeline: TurnSnapshot[];
  lastMoveCell: number | null;
  isFinished: boolean;
}

export const WINNING_LINES: ReadonlyArray<[number, number, number]> = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

const COORD_LABELS = ['A1', 'B1', 'C1', 'A2', 'B2', 'C2', 'A3', 'B3', 'C3'] as const;

export function cellToCoord(cell: number): string {
  return COORD_LABELS[cell] ?? `?${cell}`;
}

export function createEmptyBoard(): BoardState {
  return [null, null, null, null, null, null, null, null, null];
}

export function evaluateBoard(board: BoardState): {
  winner: PlayerMark | 'DRAW' | null;
  winningLine: [number, number, number] | null;
} {
  for (const line of WINNING_LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return {winner: board[a], winningLine: line};
    }
  }
  const isFull = board.every((cell) => cell !== null);
  return {
    winner: isFull ? 'DRAW' : null,
    winningLine: null,
  };
}

/**
 * Pure event-sourcing state reducer.
 * Reconstructs the current board state and active turn timeline by replaying
 * every event document in sequence order.
 */
export function replayEvents(events: ReadonlyArray<GameEvent>): ReconstructedGameState {
  const sorted = [...events].sort((a, b) => a.seq - b.seq);

  const initialTimestamp = sorted[0]?.timestamp ?? new Date().toISOString();
  const initialActor = sorted[0]?.actorName ?? 'System';

  let timeline: TurnSnapshot[] = [
    {
      turnIndex: 0,
      eventSeq: sorted[0]?.seq ?? 0,
      board: createEmptyBoard(),
      nextTurn: 'X',
      winner: null,
      winningLine: null,
      lastMoveCell: null,
      lastMoveMark: null,
      lastCoord: null,
      actorName: initialActor,
      timestamp: initialTimestamp,
    },
  ];

  for (const event of sorted) {
    if (event.type === 'GAME_CREATED') {
      timeline[0] = {
        ...timeline[0],
        eventSeq: event.seq,
        actorName: event.actorName,
        timestamp: event.timestamp,
      };
      continue;
    }

    if (event.type === 'MOVE_PLACED') {
      const current = timeline[timeline.length - 1];
      if (current.winner !== null) {
        continue;
      }
      if (
        typeof event.cell !== 'number' ||
        event.cell < 0 ||
        event.cell > 8 ||
        current.board[event.cell] !== null ||
        event.mark !== current.nextTurn
      ) {
        continue;
      }

      const nextBoard = [...current.board] as BoardState;
      nextBoard[event.cell] = event.mark;
      const evaluation = evaluateBoard(nextBoard);
      const nextTurn: PlayerMark = event.mark === 'X' ? 'O' : 'X';

      timeline.push({
        turnIndex: current.turnIndex + 1,
        eventSeq: event.seq,
        board: nextBoard,
        nextTurn,
        winner: evaluation.winner,
        winningLine: evaluation.winningLine,
        lastMoveCell: event.cell,
        lastMoveMark: event.mark,
        lastCoord: event.coord ?? cellToCoord(event.cell),
        actorName: event.actorName,
        timestamp: event.timestamp,
      });
      continue;
    }

    if (event.type === 'STATE_RESTORED') {
      if (typeof event.targetSeq === 'number') {
        const idx = timeline.findIndex((snap) => snap.eventSeq === event.targetSeq);
        if (idx >= 0) {
          timeline = timeline.slice(0, idx + 1);
          continue;
        }
      }
      if (
        typeof event.targetTurnIndex === 'number' &&
        event.targetTurnIndex >= 0 &&
        event.targetTurnIndex < timeline.length
      ) {
        timeline = timeline.slice(0, event.targetTurnIndex + 1);
      }
    }
  }

  const head = timeline[timeline.length - 1];
  return {
    board: head.board,
    nextTurn: head.nextTurn,
    winner: head.winner,
    winningLine: head.winningLine,
    moveCount: head.turnIndex,
    timeline,
    lastMoveCell: head.lastMoveCell,
    isFinished: head.winner !== null,
  };
}

function getAvailableCells(board: BoardState): number[] {
  const cells: number[] = [];
  for (let i = 0; i < 9; i++) {
    if (board[i] === null) {
      cells.push(i);
    }
  }
  return cells;
}

function findImmediateWinningMove(board: BoardState, mark: PlayerMark): number | null {
  for (const cell of getAvailableCells(board)) {
    const next = [...board] as BoardState;
    next[cell] = mark;
    if (evaluateBoard(next).winner === mark) {
      return cell;
    }
  }
  return null;
}

function minimax(
  board: BoardState,
  depth: number,
  isMaximizing: boolean,
  aiMark: PlayerMark,
  humanMark: PlayerMark,
  alpha: number,
  beta: number,
): number {
  const {winner} = evaluateBoard(board);
  if (winner === aiMark) return 10 - depth;
  if (winner === humanMark) return depth - 10;
  if (winner === 'DRAW') return 0;

  const available = getAvailableCells(board);

  if (isMaximizing) {
    let best = -Infinity;
    for (const cell of available) {
      board[cell] = aiMark;
      const score = minimax(board, depth + 1, false, aiMark, humanMark, alpha, beta);
      board[cell] = null;
      if (score > best) best = score;
      if (best > alpha) alpha = best;
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const cell of available) {
      board[cell] = humanMark;
      const score = minimax(board, depth + 1, true, aiMark, humanMark, alpha, beta);
      board[cell] = null;
      if (score < best) best = score;
      if (best < beta) beta = best;
      if (beta <= alpha) break;
    }
    return best;
  }
}

function chooseBestMinimaxMove(board: BoardState, aiMark: PlayerMark): number | null {
  const available = getAvailableCells(board);
  if (available.length === 0) return null;
  if (available.length === 9) {
    const openings = [4, 0, 2, 6, 8];
    return openings[Math.floor(Math.random() * openings.length)];
  }

  const humanMark: PlayerMark = aiMark === 'X' ? 'O' : 'X';
  const scratch = [...board] as BoardState;
  let bestScore = -Infinity;
  let bestMoves: number[] = [];

  for (const cell of available) {
    scratch[cell] = aiMark;
    const score = minimax(scratch, 0, false, aiMark, humanMark, -Infinity, Infinity);
    scratch[cell] = null;

    if (score > bestScore) {
      bestScore = score;
      bestMoves = [cell];
    } else if (score === bestScore) {
      bestMoves.push(cell);
    }
  }

  return bestMoves[Math.floor(Math.random() * bestMoves.length)] ?? available[0];
}

/**
 * Deterministic Minimax-based AI move selector.
 * Never makes calls to any LLM or external AI API.
 */
export function chooseAIMove(
  board: BoardState,
  aiMark: PlayerMark,
  difficulty: AIDifficulty,
): number | null {
  if (evaluateBoard(board).winner !== null) return null;
  const available = getAvailableCells(board);
  if (available.length === 0) return null;

  if (difficulty === 'unbeatable') {
    return chooseBestMinimaxMove(board, aiMark);
  }

  const humanMark: PlayerMark = aiMark === 'X' ? 'O' : 'X';

  if (difficulty === 'tactical') {
    const winMove = findImmediateWinningMove(board, aiMark);
    if (winMove !== null) return winMove;

    const blockMove = findImmediateWinningMove(board, humanMark);
    if (blockMove !== null && Math.random() < 0.85) return blockMove;

    if (Math.random() < 0.55) {
      return chooseBestMinimaxMove(board, aiMark);
    }
    return available[Math.floor(Math.random() * available.length)];
  }

  // Casual difficulty
  const winMove = findImmediateWinningMove(board, aiMark);
  if (winMove !== null && Math.random() < 0.6) return winMove;

  const blockMove = findImmediateWinningMove(board, humanMark);
  if (blockMove !== null && Math.random() < 0.35) return blockMove;

  return available[Math.floor(Math.random() * available.length)];
}
