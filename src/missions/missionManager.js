/**
 * Orchestrates active mission lifecycle:
 * - Start location & destination gate placement
 * - Checkpoints, parking bay, property-inspect objective, and countdown timer
 * - Mission completion & failure evaluation
 */
export function createMissionManager({
  player,
  routePlanner,
  checkpoints,
  gate,
  parking,
  scoring,
  traffic,
  audio,
  onFeedback,
  onComplete,
  onFail,
}) {
  let activeMission = null;
  let remainingTime = 0;
  let propertyInspected = false;
  let gateWarnedApproach = false;
  let gateWarnedLocked = false;

  function startMission(mission) {
    activeMission = mission;
    remainingTime = mission.timeLimit || 180;
    propertyInspected = !mission.requiresPropertyInspect;
    gateWarnedApproach = false;
    gateWarnedLocked = false;

    scoring.reset();
    if (mission.trafficDensity && traffic) {
      traffic.setDensity(mission.trafficDensity);
    }

    // Place player on nearest real OSM road at startLocation
    player.teleport(mission.startLocation.x, mission.startLocation.z);

    // Load checkpoints
    checkpoints.load(mission.checkpointSequence);

    // Activate parking bay if mission requires parking
    if (mission.requiresParking && mission.parkingTarget) {
      parking.activate(
        mission.parkingTarget.x,
        mission.parkingTarget.z,
        mission.parkingTarget.angle || 0
      );
    } else {
      parking.deactivate();
    }

    // Place destination gate oriented toward approach
    const dx = mission.destination.x - mission.startLocation.x;
    const dz = mission.destination.z - mission.startLocation.z;
    const gateRot = Math.atan2(dx, dz);
    gate.place(mission.destination.x, mission.destination.z, gateRot);

    // Draw OSM road-snapped route to destination
    routePlanner.setRoute(player.mesh.position, mission.destination);
  }

  function stopMission() {
    activeMission = null;
    checkpoints.clear();
    gate.hide();
    parking.deactivate();
    routePlanner.clearRoute();
  }

  function markPropertyInspected() {
    if (activeMission && activeMission.requiresPropertyInspect) {
      propertyInspected = true;
      onFeedback?.('Property inspected! Proceed to destination gate.', 'good');
    }
  }

  function update(dt, nowMs, playerState) {
    if (!activeMission) return null;

    remainingTime = Math.max(0, remainingTime - dt);
    if (remainingTime <= 0) {
      const m = activeMission;
      stopMission();
      audio?.playMissionFailed();
      onFail?.(m, 'Time limit expired!');
      return null;
    }

    const parkRes = parking.update(dt, playerState);
    if (parkRes.completed && scoring.getLiveScore()) {
      scoring.setParkingAccuracy(parkRes.accuracy);
    }

    const cpRes = checkpoints.update(dt, nowMs, playerState, {
      isParkingDone: () => parking.isCompleted(),
      isPropertyDone: () => propertyInspected,
      onConditionFail: (msg) => onFeedback?.(msg, 'warn'),
      onReached: (cp, done, total) => {
        scoring.addCheckpoint(45);
        audio?.playCheckpoint();
        onFeedback?.(`Checkpoint ${done}/${total}: ${cp.label}`, 'good');
      },
    });

    const canOpenGate = () =>
      checkpoints.isAllDone() &&
      (!activeMission.requiresParking || parking.isCompleted()) &&
      propertyInspected;

    const gateRes = gate.update(dt, playerState.position, canOpenGate, {
      onApproaching: () => {
        if (!gateWarnedApproach) {
          gateWarnedApproach = true;
          onFeedback?.('Destination Ahead — Gate', 'info');
        }
      },
      onLocked: () => {
        if (!gateWarnedLocked) {
          gateWarnedLocked = true;
          onFeedback?.('Complete all checkpoints/objectives to open gate!', 'warn');
        }
      },
      onAuthorized: () => {
        audio?.playGateOpen();
        onFeedback?.('ACCESS GRANTED — Cross the Finish Line!', 'good');
      },
      onCrossed: () => {
        const m = activeMission;
        const result = scoring.finalize(remainingTime, m.timeLimit);
        const timeUsed = Math.round((m.timeLimit || 180) - remainingTime);
        stopMission();
        if (m.minScore && result.total < m.minScore) {
          audio?.playMissionFailed();
          onFail?.(m, `Score ${result.total} below required ${m.minScore}`);
        } else {
          audio?.playMissionComplete();
          onComplete?.(m, result, timeUsed);
        }
      },
    });

    // If closed barrier blocks the player, damp forward speed gently
    if (gateRes.blocked) {
      player.bounceBack();
    }

    return {
      mission: activeMission,
      remainingTime: Math.ceil(remainingTime),
      cpRes,
      parkRes,
      gateState: gateRes.state,
      liveScore: scoring.getLiveScore(),
    };
  }

  return {
    startMission,
    stopMission,
    markPropertyInspected,
    update,
    getActiveMission: () => activeMission,
  };
}
