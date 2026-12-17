import type {GameDocument, GameEvent} from './ticTacToe.ts';

export interface StoredMatch {
  game: GameDocument;
  events: GameEvent[];
}

export interface LocalProfile {
  id: string;
  name: string;
}

const PROFILE_KEY = 'gridline_player_profile_v1';
const MATCHES_KEY = 'gridline_saved_matches_v1';
const SOUND_KEY = 'gridline_sound_enabled_v1';

function randomId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function loadLocalProfile(): LocalProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalProfile>;
      if (typeof parsed.id === 'string' && typeof parsed.name === 'string' && parsed.name.trim()) {
        return {id: parsed.id, name: parsed.name.trim().slice(0, 32)};
      }
    }
  } catch {
    // Ignore storage read errors
  }
  const created: LocalProfile = {
    id: randomId('player'),
    name: 'Player 1',
  };
  saveLocalProfile(created);
  return created;
}

export function saveLocalProfile(profile: LocalProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage write errors
  }
}

export function loadSavedMatches(): StoredMatch[] {
  try {
    const raw = localStorage.getItem(MATCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, 25);
  } catch {
    return [];
  }
}

export function upsertSavedMatch(match: StoredMatch): StoredMatch[] {
  const existing = loadSavedMatches().filter((item) => item.game.id !== match.game.id);
  const updated = [match, ...existing].slice(0, 25);
  try {
    localStorage.setItem(MATCHES_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage write errors
  }
  return updated;
}

export function deleteSavedMatch(gameId: string): StoredMatch[] {
  const updated = loadSavedMatches().filter((item) => item.game.id !== gameId);
  try {
    localStorage.setItem(MATCHES_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage write errors
  }
  return updated;
}

export function loadSoundPreference(): boolean {
  try {
    const raw = localStorage.getItem(SOUND_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

export function saveSoundPreference(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_KEY, String(enabled));
  } catch {
    // Ignore storage write errors
  }
}
