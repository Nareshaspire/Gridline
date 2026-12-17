import {cellToCoord, type BoardState, type PlayerMark} from '../engine/ticTacToe.ts';

interface GameBoardProps {
  board: BoardState;
  nextTurn: PlayerMark;
  winningLine: [number, number, number] | null;
  lastMoveCell: number | null;
  canInteract: boolean;
  isPreviewMode: boolean;
  onCellClick: (cell: number) => void;
}

function MarkSvg({mark, ghost = false}: {mark: PlayerMark; ghost?: boolean}) {
  if (mark === 'X') {
    return (
      <svg
        viewBox="0 0 64 64"
        className={`w-12 h-12 sm:w-14 sm:h-14 ${ghost ? 'opacity-20' : 'animate-mark-pop'} text-blue-600`}
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M16 16L48 48M48 16L16 48"
          stroke="currentColor"
          strokeWidth="6.5"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 64 64"
      className={`w-12 h-12 sm:w-14 sm:h-14 ${ghost ? 'opacity-20' : 'animate-mark-pop'} text-amber-600`}
      fill="none"
      aria-hidden="true"
    >
      <circle cx="32" cy="32" r="18" stroke="currentColor" strokeWidth="6.5" />
    </svg>
  );
}

export function GameBoard({
  board,
  nextTurn,
  winningLine,
  lastMoveCell,
  canInteract,
  isPreviewMode,
  onCellClick,
}: GameBoardProps) {
  const winningSet = new Set(winningLine ?? []);

  return (
    <div
      className={`grid grid-cols-3 gap-2.5 sm:gap-3 p-3 sm:p-4 rounded-xl border transition-colors ${
        isPreviewMode
          ? 'bg-slate-100 border-slate-300'
          : 'bg-slate-100/80 border-slate-200'
      }`}
      role="grid"
      aria-label="Tic-Tac-Toe 3 by 3 board"
    >
      {board.map((cell, index) => {
        const isWinningCell = winningSet.has(index);
        const isLastMove = lastMoveCell === index && cell !== null;
        const isClickable = canInteract && cell === null && !isPreviewMode;
        const coord = cellToCoord(index);

        let cellSurface = 'bg-white border-slate-200';
        if (isWinningCell) {
          cellSurface =
            cell === 'X'
              ? 'bg-blue-50 border-blue-400'
              : 'bg-amber-50 border-amber-400';
        } else if (isLastMove) {
          cellSurface = 'bg-white border-slate-400';
        } else if (isClickable) {
          cellSurface = 'bg-white border-slate-200 hover:border-slate-400 hover:bg-slate-50/70';
        }

        return (
          <button
            key={index}
            type="button"
            disabled={!isClickable}
            onClick={() => onCellClick(index)}
            aria-label={`Square ${coord}${cell ? `, occupied by ${cell}` : ', empty'}`}
            className={`group relative aspect-square min-h-[84px] sm:min-h-[112px] rounded-lg border flex items-center justify-center transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${cellSurface} ${
              isClickable ? 'cursor-pointer active:scale-[0.98]' : 'cursor-default'
            }`}
          >
            <span className="absolute top-1.5 left-2 font-mono text-[11px] text-slate-400 tabular-nums select-none">
              {coord}
            </span>

            {isLastMove && !isWinningCell && (
              <span className="absolute bottom-1.5 right-2 font-mono text-[10px] font-medium text-slate-500 select-none">
                Last
              </span>
            )}

            {cell ? (
              <MarkSvg mark={cell} />
            ) : isClickable ? (
              <span className="opacity-0 group-hover:opacity-100 transition-opacity duration-150">
                <MarkSvg mark={nextTurn} ghost />
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
