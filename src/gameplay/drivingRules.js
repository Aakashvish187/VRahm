/**
 * Evaluates live driving discipline across 3 Rule Modes:
 * - FREE_DRIVE: No automatic challans or forced speed penalties
 * - CITY_DRIVE: Warnings + challans when police/enforcement is active
 * - CAREER: Full mission score penalties
 */
export function createDrivingRules({ scoring, signals, audio, onFeedback }) {
  let lastCollisionAt = -10;
  let lastSpeedWarnAt = -10;
  let ruleMode = 'FREE_DRIVE'; // 'FREE_DRIVE' | 'CITY_DRIVE' | 'CAREER'

  function setRuleMode(mode) {
    ruleMode = mode;
  }

  function evaluate(nowMs, playerState, opts = {}) {
    const challanEnabled = opts.challanEnabled !== false;
    const speedWarnEnabled = opts.speedWarnEnabled !== false;

    if (playerState.collided && nowMs - lastCollisionAt > 1400) {
      lastCollisionAt = nowMs;
      audio?.playCollision();
      if (ruleMode !== 'FREE_DRIVE') {
        scoring.addCollision(playerState.collidedType === 'traffic' ? 50 : 30);
        onFeedback?.(
          playerState.collidedType === 'traffic'
            ? 'Traffic Collision (-50)'
            : 'Building Scrape (-30)',
          'danger'
        );
      }
    }

    if (ruleMode !== 'FREE_DRIVE' && challanEnabled && signals) {
      if (
        signals.checkPlayerViolation(
          playerState.position,
          playerState.angle,
          playerState.speedKmh
        )
      ) {
        scoring.addSignalViolation(100);
        audio?.playViolation();
        onFeedback?.('Red Light Violation (-100)', 'danger');
      }
    }

    if (ruleMode !== 'FREE_DRIVE' && speedWarnEnabled && playerState.speedKmh > 65 && nowMs - lastSpeedWarnAt > 4000) {
      lastSpeedWarnAt = nowMs;
      scoring.addSpeeding(25);
      audio?.playViolation();
      onFeedback?.('Slow Down! Speeding (-25)', 'warn');
    }
  }

  return {
    setRuleMode,
    getRuleMode: () => ruleMode,
    evaluate,
  };
}
