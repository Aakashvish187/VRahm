/**
 * Phase 20: Reliable Event Tracking System
 * Records real customer journey events with deduplication & zero unnecessary PII.
 */

const EVENTS_KEY = 'va_property_events_v1';
const SESSION_KEY = 'va_anon_session_id_v1';

export const TRACKED_EVENT_TYPES = [
  'property_impression',
  'property_details_viewed',
  'property_gallery_viewed',
  'property_saved',
  'property_compared',
  'navigation_requested',
  'navigation_started',
  'navigation_arrived',
  'virtual_tour_started',
  'virtual_tour_completed',
  'builder_website_clicked',
  'enquiry_submitted',
  'site_visit_requested',
];

function getSessionId() {
  try {
    if (typeof localStorage === 'undefined') return 'node-session';
    let sid = localStorage.getItem(SESSION_KEY);
    if (!sid) {
      sid = `sess-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      localStorage.setItem(SESSION_KEY, sid);
    }
    return sid;
  } catch {
    return 'anon-session';
  }
}

function readEvents() {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(EVENTS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function writeEvents(list) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(EVENTS_KEY, JSON.stringify(list.slice(0, 2000)));
  } catch {
    // Ignore storage quota errors
  }
}

const recentDedupe = new Map();

export function trackEvent({
  eventType,
  propertyId,
  builderId = null,
  userId = null,
  locality = null,
  metadata = {},
  dedupeWindowMs = 4000,
} = {}) {
  if (!TRACKED_EVENT_TYPES.includes(eventType) || !propertyId) {
    return { ok: false, reason: 'Invalid eventType or missing propertyId' };
  }

  const dedupeKey = `${eventType}:${propertyId}`;
  const now = Date.now();
  const prevTs = recentDedupe.get(dedupeKey) || 0;
  if (dedupeWindowMs > 0 && now - prevTs < dedupeWindowMs) {
    return { ok: false, deduped: true };
  }
  recentDedupe.set(dedupeKey, now);

  const event = {
    id: `evt-${now}-${Math.random().toString(36).slice(2, 7)}`,
    eventType,
    propertyId: String(propertyId),
    builderId: builderId || null,
    userId: userId || null,
    sessionId: getSessionId(),
    locality: locality || null,
    metadata,
    createdAt: new Date(now).toISOString(),
  };

  const list = readEvents();
  list.unshift(event);
  writeEvents(list);

  const supabaseUrl = (import.meta.env?.VITE_SUPABASE_URL || '').trim();
  const supabaseKey = (import.meta.env?.VITE_SUPABASE_ANON_KEY || '').trim();
  if (supabaseUrl && supabaseKey && typeof fetch === 'function') {
    fetch(`${supabaseUrl}/rest/v1/property_events`, {
      method: 'POST',
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        event_type: event.eventType,
        property_id: event.propertyId,
        builder_id: event.builderId,
        user_id: event.userId,
        session_id: event.sessionId,
        locality: event.locality,
        metadata: event.metadata,
      }),
    }).catch(() => {});
  }

  return { ok: true, event };
}

export function resetEventDedupe() {
  recentDedupe.clear();
}
