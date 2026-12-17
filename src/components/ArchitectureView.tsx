export function ArchitectureView() {
  return (
    <div className="max-w-[900px] mx-auto px-6 py-8 space-y-8">
      <div className="pb-6 border-b border-slate-200">
        <h1 className="text-2xl font-bold text-slate-900">How Event Sourcing &amp; Minimax Work</h1>
        <p className="text-sm text-slate-600 mt-1.5 max-w-2xl">
          Every board position in Gridline is deterministically computed by replaying an ordered stream of immutable turn events rather than mutating a board snapshot in place.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">1. Append-Only Event Stream</h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Each match starts with a <span className="font-mono text-xs text-slate-800">GAME_CREATED</span> event at sequence 0. Every move appends a <span className="font-mono text-xs text-slate-800">MOVE_PLACED</span> event containing the player mark, coordinate (<span className="font-mono text-xs">A1–C3</span>), actor, and timestamp.
          </p>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">2. Deterministic Replay &amp; Rollback</h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            The current board is rebuilt from scratch by running <span className="font-mono text-xs text-slate-800">replayEvents()</span> across the stream. Selecting Restore emits a <span className="font-mono text-xs text-slate-800">STATE_RESTORED</span> event targeting that earlier turn while keeping the full audit ledger intact.
          </p>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">3. Algorithmic Minimax Opponent</h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            The AI opponent evaluates legal moves locally in the browser using Minimax search with alpha-beta pruning and depth-weighted scoring (<span className="font-mono text-xs tabular-nums">+10 − depth</span> for faster wins). No LLM or external AI API is ever called.
          </p>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">4. Storage &amp; Multiplayer Mode</h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Because Firebase setup was declined, Google Sign-In and Firestore cloud persistence are not active. Local and AI matches persist in browser storage, and Online Multiplayer syncs live via the application server using 6-character share codes.
          </p>
        </section>
      </div>
    </div>
  );
}
