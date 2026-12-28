/**
 * Compact In-Game YouTube Music Player & Voice Navigation UI.
 * Displays real YouTube Player API status (PLAYING / PAUSED / LOADING / MUTED / UNAVAILABLE / ERROR)
 * and a direct "Open on YouTube" link if playback is blocked or restricted.
 */
export function createAudioPanel({ radioManager, musicManager, voiceNav }) {
  const trackEl = document.getElementById('music-track-name');
  const statusBadgeEl = document.getElementById('music-status-badge');
  const ytWatchLink = document.getElementById('music-yt-watch');
  const posEl = document.getElementById('music-track-pos');
  const vehEl = document.getElementById('music-vehicle-badge');
  const playBtn = document.getElementById('btn-music-play');
  const prevBtn = document.getElementById('btn-music-prev');
  const nextBtn = document.getElementById('btn-music-next');
  const muteBtn = document.getElementById('btn-music-mute');
  const volSlider = document.getElementById('music-volume');
  const modeSel = document.getElementById('music-playlist-select');
  const voiceBtn = document.getElementById('btn-voice-toggle');
  const ytToggleBtn = document.getElementById('btn-music-yt-toggle');
  const ytDock = document.getElementById('yt-player-dock');

  if (modeSel) {
    modeSel.innerHTML = `
      <option value="VEHICLE_THEME">VEHICLE THEME (Swift)</option>
      <option value="GUJARATI_PLAYLIST">GUJARATI PLAYLIST</option>
    `;
    modeSel.onchange = () => {
      radioManager?.setMode(modeSel.value);
      sync();
    };
  }

  function sync() {
    if (radioManager) {
      const st = radioManager.getState();
      if (modeSel && modeSel.value !== st.mode) modeSel.value = st.mode;
      if (vehEl) vehEl.textContent = st.vehicleLabel;
      if (posEl) posEl.textContent = st.timeStr;
      if (statusBadgeEl) {
        statusBadgeEl.textContent = st.audioStatus;
        statusBadgeEl.dataset.status = st.audioStatus;
      }
      if (ytWatchLink) {
        ytWatchLink.href = st.watchUrl;
        ytWatchLink.hidden = !st.errorMessage && st.audioStatus !== 'UNAVAILABLE' && st.audioStatus !== 'ERROR';
      }
      if (trackEl) {
        trackEl.textContent = st.errorMessage ? `⚠ ${st.errorMessage}` : st.track.title;
        trackEl.title = st.statusText;
      }
      if (playBtn) playBtn.textContent = st.playing ? '❚❚' : '▶';
      if (muteBtn) muteBtn.textContent = st.muted ? '🔇' : '🔊';
      if (volSlider && Number(volSlider.value) !== st.volume) {
        volSlider.value = String(st.volume);
      }
    } else if (musicManager) {
      const info = musicManager.getCurrentTrack();
      if (trackEl) trackEl.textContent = info.title;
      if (playBtn) playBtn.textContent = info.playing ? '❚❚' : '▶';
    }

    if (voiceBtn && voiceNav) {
      voiceBtn.textContent = voiceNav.isEnabled() ? 'Voice: ON' : 'Voice: OFF';
    }
  }

  if (playBtn) {
    playBtn.onclick = () => {
      if (ytDock && ytDock.classList.contains('yt-collapsed')) {
        ytDock.classList.remove('yt-collapsed');
        if (ytToggleBtn) ytToggleBtn.textContent = 'Hide';
      }
      radioManager ? radioManager.togglePlay() : musicManager?.toggle();
      sync();
    };
  }
  if (prevBtn) {
    prevBtn.onclick = () => {
      radioManager ? radioManager.prev() : musicManager?.prev();
      sync();
    };
  }
  if (nextBtn) {
    nextBtn.onclick = () => {
      radioManager ? radioManager.next() : musicManager?.next();
      sync();
    };
  }
  if (muteBtn) {
    muteBtn.onclick = () => {
      radioManager?.toggleMute();
      sync();
    };
  }
  if (volSlider) {
    volSlider.oninput = () => {
      radioManager?.setVolume(volSlider.value);
      sync();
    };
  }
  if (ytToggleBtn && ytDock) {
    ytToggleBtn.onclick = () => {
      const collapsed = ytDock.classList.toggle('yt-collapsed');
      ytToggleBtn.textContent = collapsed ? 'Video' : 'Hide';
    };
  }
  if (voiceBtn && voiceNav) {
    voiceBtn.onclick = () => {
      voiceNav.setEnabled(!voiceNav.isEnabled());
      sync();
    };
  }

  sync();
  return { sync };
}
