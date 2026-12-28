const STORAGE_KEY = 'va_onboarding_done_v1';

const STEPS = [
  {
    title: 'Welcome to Virtual Ahmedabad',
    body: 'Drive through real OpenStreetMap-derived roads of Bodakdev, Thaltej & SG Highway, and discover real-estate projects.',
  },
  {
    title: 'Driving & Transmission',
    body: 'Desktop: W/S or Arrows to drive, A/D to steer, Space for Handbrake, T to toggle AUTO/MANUAL, Shift/Ctrl for gears. Mobile: Use touch pedals, Virtual Wheel, or Gyroscope.',
  },
  {
    title: 'Camera & Lights',
    body: 'Press C (or CAM) to switch between Chase, Close, and First-Person Dashboard views. Use Q/E/B for turn & hazard indicators.',
  },
  {
    title: 'Navigation & Routes',
    body: 'Open Search & Route to find Bodakdev, Thaltej, SG Highway, or ISKCON Cross Roads and get turn-by-turn guidance.',
  },
  {
    title: 'Checkpoints & Destination Gate',
    body: 'In Career Missions, pass through glowing checkpoints in sequence to unlock the Destination Barrier Gate.',
  },
  {
    title: 'Buildings & Property Discovery',
    body: 'Click any 3D building to inspect its OpenStreetMap footprint & nearby landmarks, or open Explore Properties to view projects and tour sample flats.',
  },
  {
    title: 'Ready to Drive!',
    body: 'You can replay this guide anytime from Settings. Enjoy exploring Ahmedabad!',
  },
];

export function createOnboarding({ onFinish }) {
  const modal = document.getElementById('onboarding-modal');
  const titleEl = document.getElementById('onb-title');
  const bodyEl = document.getElementById('onb-body');
  const progEl = document.getElementById('onb-progress');
  const prevBtn = document.getElementById('onb-prev');
  const nextBtn = document.getElementById('onb-next');
  const skipBtn = document.getElementById('onb-skip');

  let step = 0;

  function isDone() {
    try {
      return localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  }

  function markDone() {
    try {
      localStorage.setItem(STORAGE_KEY, '1');
    } catch {
      // Ignore
    }
  }

  function render() {
    const s = STEPS[step];
    if (progEl) progEl.textContent = `STEP ${step + 1} OF ${STEPS.length}`;
    if (titleEl) titleEl.textContent = s.title;
    if (bodyEl) bodyEl.textContent = s.body;
    if (prevBtn) prevBtn.disabled = step === 0;
    if (nextBtn) nextBtn.textContent = step === STEPS.length - 1 ? 'Start Driving' : 'Next';
  }

  function open(force = false) {
    if (!force && isDone()) return false;
    step = 0;
    render();
    if (modal) modal.hidden = false;
    return true;
  }

  function close() {
    markDone();
    if (modal) modal.hidden = true;
    onFinish?.();
  }

  if (prevBtn) {
    prevBtn.onclick = () => {
      if (step > 0) {
        step--;
        render();
      }
    };
  }
  if (nextBtn) {
    nextBtn.onclick = () => {
      if (step < STEPS.length - 1) {
        step++;
        render();
      } else {
        close();
      }
    };
  }
  if (skipBtn) skipBtn.onclick = close;

  return {
    open,
    close,
    isDone,
  };
}
