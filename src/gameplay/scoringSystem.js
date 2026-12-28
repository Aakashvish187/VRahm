export function createScoringSystem() {
  let state = null;
  reset();

  function reset() {
    state = {
      baseScore: 700,
      checkpointBonus: 0,
      timeBonus: 0,
      safeDrivingBonus: 0,
      parkingBonus: 0,
      collisionPenalties: 0,
      signalPenalties: 0,
      speedingPenalties: 0,
      collisions: 0,
      violations: 0,
      parkingAccuracy: null,
    };
    return state;
  }

  function addCheckpoint(pts = 40) {
    state.checkpointBonus += pts;
  }

  function addCollision(pts = 50) {
    state.collisions += 1;
    state.collisionPenalties += pts;
  }

  function addSignalViolation(pts = 100) {
    state.violations += 1;
    state.signalPenalties += pts;
  }

  function addSpeeding(pts = 25) {
    state.violations += 1;
    state.speedingPenalties += pts;
  }

  function setParkingAccuracy(acc) {
    state.parkingAccuracy = Math.round(acc);
    state.parkingBonus = Math.round((acc / 100) * 150);
  }

  function finalize(remainingSeconds = 0, timeLimit = 0) {
    if (timeLimit > 0 && remainingSeconds > 0) {
      state.timeBonus = Math.round((remainingSeconds / timeLimit) * 150);
    }
    if (state.collisions === 0 && state.violations === 0) {
      state.safeDrivingBonus = 150;
    }
    const raw =
      state.baseScore +
      state.checkpointBonus +
      state.timeBonus +
      state.safeDrivingBonus +
      state.parkingBonus -
      state.collisionPenalties -
      state.signalPenalties -
      state.speedingPenalties;
    const total = Math.max(0, Math.min(1000, raw));
    let rating = 'D';
    if (total >= 920) rating = 'S';
    else if (total >= 800) rating = 'A';
    else if (total >= 650) rating = 'B';
    else if (total >= 500) rating = 'C';

    return {
      ...state,
      total,
      rating,
    };
  }

  function getLiveScore() {
    return Math.max(
      0,
      Math.min(
        1000,
        state.baseScore +
          state.checkpointBonus +
          state.parkingBonus -
          state.collisionPenalties -
          state.signalPenalties -
          state.speedingPenalties
      )
    );
  }

  return {
    reset,
    addCheckpoint,
    addCollision,
    addSignalViolation,
    addSpeeding,
    setParkingAccuracy,
    finalize,
    getLiveScore,
  };
}
