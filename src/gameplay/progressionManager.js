const STORAGE_KEY = 'va_player_progression_v1';

const DEFAULT_PROGRESS = {
  xp: 0,
  level: 1,
  credits: 500,
  distanceMeters: 0,
  drivingSeconds: 0,
  completedMissions: [],
  bestScore: 0,
  unlockedVehicles: ['hatchback'],
  selectedVehicle: 'hatchback',
  selectedColor: 0xc92a35,
  achievements: [],
};

export const ACHIEVEMENT_DEFS = [
  { id: 'first_drive', title: 'First Drive', desc: 'Complete your first Bodakdev mission.' },
  { id: 'clean_driver', title: 'Clean Driver', desc: 'Finish a mission with 0 collisions.' },
  { id: 'parking_pro', title: 'Parking Pro', desc: 'Complete a parking challenge with 85%+ accuracy.' },
  { id: 'property_scout', title: 'Property Scout', desc: 'Complete the Property Explorer mission.' },
  { id: 'pro_driver', title: 'Ahmedabad Pro', desc: 'Achieve an S or A rating on any mission.' },
];

export function createProgressionManager() {
  let data = structuredClone(DEFAULT_PROGRESS);
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) data = { ...DEFAULT_PROGRESS, ...JSON.parse(raw) };
  } catch {
    // Ignore storage errors
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Ignore storage errors
    }
  }

  function xpForNextLevel(lvl) {
    return lvl * 250;
  }

  function addReward(xpGain, creditsGain) {
    data.xp += xpGain;
    data.credits += creditsGain;
    let leveledUp = false;
    while (data.xp >= xpForNextLevel(data.level)) {
      data.xp -= xpForNextLevel(data.level);
      data.level += 1;
      leveledUp = true;
    }
    save();
    return { leveledUp, level: data.level };
  }

  function unlockAchievement(id) {
    if (data.achievements.includes(id)) return null;
    const def = ACHIEVEMENT_DEFS.find((a) => a.id === id);
    if (!def) return null;
    data.achievements.push(id);
    save();
    return def;
  }

  function recordMissionResult({ missionId, score, rating, collisions, parkingAccuracy }) {
    if (!data.completedMissions.includes(missionId)) {
      data.completedMissions.push(missionId);
    }
    if (score > data.bestScore) data.bestScore = score;

    const newAchievements = [];
    const a1 = unlockAchievement('first_drive');
    if (a1) newAchievements.push(a1);
    if (collisions === 0) {
      const a2 = unlockAchievement('clean_driver');
      if (a2) newAchievements.push(a2);
    }
    if (parkingAccuracy >= 85) {
      const a3 = unlockAchievement('parking_pro');
      if (a3) newAchievements.push(a3);
    }
    if (missionId === 'm8_property_explorer') {
      const a4 = unlockAchievement('property_scout');
      if (a4) newAchievements.push(a4);
    }
    if (rating === 'S' || rating === 'A') {
      const a5 = unlockAchievement('pro_driver');
      if (a5) newAchievements.push(a5);
    }
    save();
    return newAchievements;
  }

  function addDrivingStats(meters, seconds) {
    data.distanceMeters += meters;
    data.drivingSeconds += seconds;
  }

  function unlockVehicle(id, costCredits) {
    if (data.unlockedVehicles.includes(id)) return true;
    if (data.credits < costCredits) return false;
    data.credits -= costCredits;
    data.unlockedVehicles.push(id);
    save();
    return true;
  }

  function selectVehicle(id, colorHex) {
    if (data.unlockedVehicles.includes(id)) {
      data.selectedVehicle = id;
    }
    if (typeof colorHex === 'number') {
      data.selectedColor = colorHex;
    }
    save();
  }

  return {
    get: () => data,
    xpForNextLevel,
    addReward,
    recordMissionResult,
    addDrivingStats,
    unlockVehicle,
    selectVehicle,
    save,
  };
}
