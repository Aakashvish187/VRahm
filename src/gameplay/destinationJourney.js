/**
 * Phase 38: Centralized Destination Journey State Machine
 * States: IDLE -> DESTINATION_SELECTED -> ROUTE_CALCULATING -> NAVIGATING
 *         -> ARRIVED -> EXPLORING -> COMPLETED | CANCELLED
 */
export const JOURNEY_STATES = {
  IDLE: 'IDLE',
  DESTINATION_SELECTED: 'DESTINATION_SELECTED',
  ROUTE_CALCULATING: 'ROUTE_CALCULATING',
  NAVIGATING: 'NAVIGATING',
  ARRIVED: 'ARRIVED',
  EXPLORING: 'EXPLORING',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
};

export function createDestinationJourney({
  routePlanner,
  destinationRegistry,
  onStateChange,
  onArrived,
  onRouteReady,
}) {
  let state = JOURNEY_STATES.IDLE;
  let activeDest = null;
  let completedThisVisit = false;
  let routeDistanceMeters = 0;
  let routeEtaMinutes = 0;

  function setState(next) {
    state = next;
    onStateChange?.(state, activeDest);
  }

  function clearActive() {
    routePlanner?.clearRoute?.();
    activeDest = null;
    completedThisVisit = false;
    routeDistanceMeters = 0;
    routeEtaMinutes = 0;
    setState(JOURNEY_STATES.IDLE);
  }

  function selectDestination(dest, startPos) {
    if (!dest) return { ok: false, reason: 'Invalid destination' };
    // Reset any prior destination/route state cleanly
    routePlanner?.clearRoute?.();
    completedThisVisit = false;
    activeDest = dest;
    setState(JOURNEY_STATES.DESTINATION_SELECTED);
    setState(JOURNEY_STATES.ROUTE_CALCULATING);

    const routeRes = routePlanner.setRoute(startPos, dest);
    if (!routeRes?.playable) {
      setState(JOURNEY_STATES.CANCELLED);
      onRouteReady?.(routeRes, dest);
      return { ok: false, playable: false, reason: routeRes?.reason || 'Outside playable 3D road network', route: routeRes };
    }

    routeDistanceMeters = routeRes.distanceMeters || 0;
    routeEtaMinutes = routeRes.etaMinutes || 1;
    setState(JOURNEY_STATES.NAVIGATING);
    onRouteReady?.(routeRes, dest);
    return { ok: true, playable: true, route: routeRes };
  }

  function update(playerPos, speedKmh = 0) {
    if (state !== JOURNEY_STATES.NAVIGATING || !activeDest || completedThisVisit) return null;

    const tx = Number.isFinite(activeDest.parkingX) ? activeDest.parkingX : activeDest.x;
    const tz = Number.isFinite(activeDest.parkingZ) ? activeDest.parkingZ : activeDest.z;
    const dist = Math.hypot(tx - playerPos.x, tz - playerPos.z);
    const radius = activeDest.arrivalRadius || 36;

    // Require entering arrival radius at reasonable speed (<= 35 km/h) so flyover pass-bys don't trigger falsely
    if (dist <= radius && speedKmh <= 35) {
      completedThisVisit = true;
      routePlanner?.clearRoute?.();
      destinationRegistry?.recordArrival?.(activeDest);
      setState(JOURNEY_STATES.ARRIVED);
      onArrived?.(activeDest);
      return { arrived: true, destination: activeDest, dist };
    }
    return { arrived: false, dist };
  }

  function markExploring() {
    if (!activeDest) return;
    setState(JOURNEY_STATES.EXPLORING);
  }

  function completeAndContinue() {
    if (activeDest) setState(JOURNEY_STATES.COMPLETED);
    clearActive();
  }

  function cancelNavigation() {
    routePlanner?.clearRoute?.();
    activeDest = null;
    completedThisVisit = false;
    setState(JOURNEY_STATES.CANCELLED);
    setState(JOURNEY_STATES.IDLE);
  }

  return {
    getState: () => state,
    getActiveDestination: () => activeDest,
    getRouteSummary: () => ({ distanceMeters: routeDistanceMeters, etaMinutes: routeEtaMinutes }),
    selectDestination,
    update,
    markExploring,
    completeAndContinue,
    cancelNavigation,
    clearActive,
  };
}
