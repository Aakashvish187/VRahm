export const GAME_STATES = {
  HOME: 'HOME',
  GARAGE: 'GARAGE',
  MISSION_SELECTION: 'MISSION_SELECTION',
  MISSION_LOADING: 'MISSION_LOADING',
  CINEMATIC: 'CINEMATIC',
  COUNTDOWN: 'COUNTDOWN',
  PLAYING: 'PLAYING',
  PAUSED: 'PAUSED',
  MISSION_COMPLETED: 'MISSION_COMPLETED',
  MISSION_FAILED: 'MISSION_FAILED',
  FREE_DRIVE: 'FREE_DRIVE',
  PROPERTY_EXPLORATION: 'PROPERTY_EXPLORATION',
  CITY_EXPLORATION: 'CITY_EXPLORATION',
  FLAT_TOUR: 'FLAT_TOUR',
};

export function createGameStateManager(initialState = GAME_STATES.HOME) {
  let state = initialState;
  const listeners = new Set();

  function setState(nextState, payload = {}) {
    const prevState = state;
    state = nextState;
    for (const fn of listeners) {
      fn(state, prevState, payload);
    }
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  return {
    getState: () => state,
    setState,
    subscribe,
    isDrivingActive: () =>
      state === GAME_STATES.PLAYING ||
      state === GAME_STATES.FREE_DRIVE ||
      state === GAME_STATES.PROPERTY_EXPLORATION,
  };
}
