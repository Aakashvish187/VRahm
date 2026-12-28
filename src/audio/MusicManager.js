/**
 * In-game MusicManager using original procedural Web Audio chord progressions
 * (zero copyrighted audio). Supports playlists, play/pause, next/prev, smooth ducking.
 */
export const PLAYLISTS = {
  'Chill Drive': [
    { title: 'Sabarmati Breeze (Original Synth)', tempoMs: 650, notes: [261.63, 329.63, 392.0, 493.88] },
    { title: 'Evening Chai (Original Synth)', tempoMs: 720, notes: [220.0, 261.63, 329.63, 392.0] },
  ],
  'City Drive': [
    { title: 'Bodakdev Groove (Original Synth)', tempoMs: 480, notes: [293.66, 349.23, 440.0, 523.25] },
    { title: 'SG Highway Pulse (Original Synth)', tempoMs: 450, notes: [246.94, 293.66, 369.99, 440.0] },
  ],
  'Highway Drive': [
    { title: 'NH-147 Cruise (Original Synth)', tempoMs: 420, notes: [329.63, 392.0, 493.88, 587.33] },
  ],
  'Night Drive': [
    { title: 'Sindhu Bhavan Neon (Original Synth)', tempoMs: 560, notes: [196.0, 246.94, 293.66, 369.99] },
  ],
  'Focus Mode': [
    { title: 'Minimal Horizon (Original Synth)', tempoMs: 880, notes: [174.61, 220.0, 261.63, 349.23] },
  ],
};

export function createMusicManager(audioManager) {
  let playlistName = 'Chill Drive';
  let trackIdx = 0;
  let playing = false;
  let stepIdx = 0;
  let timer = null;
  let duckGain = null;

  function ensureDuckNode() {
    const ctx = audioManager.getContext();
    const bus = audioManager.getMusicBus();
    if (!ctx || !bus) return null;
    if (!duckGain) {
      duckGain = ctx.createGain();
      duckGain.gain.value = 1.0;
      duckGain.connect(bus);
    }
    return { ctx, out: duckGain };
  }

  function playNote(freq, durSec) {
    const nodes = ensureDuckNode();
    if (!nodes) return;
    const { ctx, out } = nodes;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.11, t + 0.06);
    g.gain.exponentialRampToValueAtTime(0.001, t + durSec);
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + durSec + 0.04);
  }

  function startLoop() {
    clearInterval(timer);
    if (!playing) return;
    const tracks = PLAYLISTS[playlistName] || PLAYLISTS['Chill Drive'];
    const track = tracks[trackIdx % tracks.length];
    timer = setInterval(() => {
      if (!playing) return;
      const note = track.notes[stepIdx % track.notes.length];
      playNote(note, (track.tempoMs / 1000) * 1.15);
      stepIdx++;
    }, track.tempoMs);
  }

  function play() {
    audioManager.unlock();
    playing = true;
    startLoop();
  }

  function pause() {
    playing = false;
    clearInterval(timer);
  }

  function toggle() {
    if (playing) pause();
    else play();
    return playing;
  }

  function next() {
    const tracks = PLAYLISTS[playlistName];
    trackIdx = (trackIdx + 1) % tracks.length;
    stepIdx = 0;
    if (playing) startLoop();
  }

  function prev() {
    const tracks = PLAYLISTS[playlistName];
    trackIdx = (trackIdx - 1 + tracks.length) % tracks.length;
    stepIdx = 0;
    if (playing) startLoop();
  }

  function setPlaylist(name) {
    if (!PLAYLISTS[name]) return;
    playlistName = name;
    trackIdx = 0;
    stepIdx = 0;
    if (playing) startLoop();
  }

  function setDucking(ducked) {
    const nodes = ensureDuckNode();
    if (!nodes) return;
    nodes.out.gain.setTargetAtTime(ducked ? 0.3 : 1.0, nodes.ctx.currentTime, 0.08);
  }

  function getCurrentTrack() {
    const tracks = PLAYLISTS[playlistName] || PLAYLISTS['Chill Drive'];
    return {
      playlist: playlistName,
      title: tracks[trackIdx % tracks.length].title,
      playing,
    };
  }

  return {
    play,
    pause,
    toggle,
    next,
    prev,
    setPlaylist,
    setDucking,
    getCurrentTrack,
    getPlaylists: () => Object.keys(PLAYLISTS),
  };
}
