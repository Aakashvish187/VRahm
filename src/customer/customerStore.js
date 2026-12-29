/**
 * Phase 17: Customer Account, Saved Properties, Comparison,
 * Enquiry History, Site Visit Bookings & Notifications Store.
 * Uses Supabase Auth/REST when configured; otherwise runs in explicit
 * localStorage Development Preview (Demo Mode).
 */

import { trackEvent } from '../analytics/eventTracker.js';

const KEYS = {
  USERS: 'va_cust_users_v1',
  SESSION: 'va_cust_session_v1',
  SAVED: 'va_saved_properties_v1',
  COMPARE: 'va_cust_compare_v1',
  RECENT: 'va_cust_recent_v1',
  VISITS: 'va_site_visits_v1',
  ENQUIRIES: 'va_portal_enquiries_v1',
  NOTIFS: 'va_cust_notifications_v1',
};

function readJson(key, fallback) {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, val) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // Ignore storage quota errors
  }
}

export function createCustomerStore() {
  const supabaseUrl = (import.meta.env?.VITE_SUPABASE_URL || '').trim();
  const supabaseKey = (import.meta.env?.VITE_SUPABASE_ANON_KEY || '').trim();
  const hasSupabase = Boolean(supabaseUrl && supabaseKey);

  let session = readJson(KEYS.SESSION, null);

  function headers(token) {
    return {
      apikey: supabaseKey,
      Authorization: `Bearer ${token || supabaseKey}`,
      'Content-Type': 'application/json',
    };
  }

  async function register({ fullName, email, phone, password, preferredLocalities = [] }) {
    if (!email || !password || !fullName) {
      return { ok: false, message: 'Full name, email and password are required.' };
    }
    if (hasSupabase) {
      try {
        const res = await fetch(`${supabaseUrl}/auth/v1/signup`, {
          method: 'POST',
          headers: headers(),
          body: JSON.stringify({
            email,
            password,
            data: { role: 'customer', full_name: fullName, phone },
          }),
        });
        const json = await res.json();
        if (!res.ok) return { ok: false, message: json.msg || json.error_description || 'Signup failed' };
        session = {
          userId: json.user?.id || 'pending-verify',
          email,
          fullName,
          phone: phone || '',
          avatarUrl: '',
          preferredLocalities,
          notificationConsent: false,
          role: 'customer',
          accessToken: json.access_token || '',
          mode: 'supabase',
        };
        writeJson(KEYS.SESSION, session);
        return { ok: true, session, message: 'Customer account created (check email if confirmation is enabled).' };
      } catch (err) {
        return { ok: false, message: err.message };
      }
    }

    const users = readJson(KEYS.USERS, []);
    if (users.some((u) => u.email.toLowerCase() === email.toLowerCase())) {
      return { ok: false, message: 'An account with this email already exists.' };
    }
    const user = {
      id: `cust-${Date.now()}`,
      fullName,
      email,
      phone: phone || '',
      avatarUrl: '',
      preferredLocalities,
      notificationConsent: false,
      password,
      role: 'customer',
    };
    users.push(user);
    writeJson(KEYS.USERS, users);
    session = {
      userId: user.id,
      email: user.email,
      fullName: user.fullName,
      phone: user.phone,
      avatarUrl: user.avatarUrl,
      preferredLocalities: user.preferredLocalities,
      notificationConsent: false,
      role: 'customer',
      mode: 'dev_demo',
    };
    writeJson(KEYS.SESSION, session);
    return { ok: true, session, message: 'Registered in Development Preview (Demo Mode).' };
  }

  async function login({ email, password }) {
    if (!email || !password) return { ok: false, message: 'Email and password are required.' };
    if (hasSupabase) {
      try {
        const res = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
          method: 'POST',
          headers: headers(),
          body: JSON.stringify({ email, password }),
        });
        const json = await res.json();
        if (!res.ok) return { ok: false, message: json.error_description || 'Invalid login' };
        session = {
          userId: json.user?.id,
          email: json.user?.email,
          fullName: json.user?.user_metadata?.full_name || json.user?.email,
          phone: json.user?.user_metadata?.phone || '',
          avatarUrl: '',
          preferredLocalities: [],
          notificationConsent: false,
          role: 'customer',
          accessToken: json.access_token,
          mode: 'supabase',
        };
        writeJson(KEYS.SESSION, session);
        return { ok: true, session };
      } catch (err) {
        return { ok: false, message: err.message };
      }
    }

    const users = readJson(KEYS.USERS, []);
    const found = users.find((u) => u.email.toLowerCase() === email.toLowerCase() && u.password === password);
    if (!found) return { ok: false, message: 'Invalid email or password (Dev Mode).' };
    session = {
      userId: found.id,
      email: found.email,
      fullName: found.fullName,
      phone: found.phone,
      avatarUrl: found.avatarUrl || '',
      preferredLocalities: found.preferredLocalities || [],
      notificationConsent: Boolean(found.notificationConsent),
      role: 'customer',
      mode: 'dev_demo',
    };
    writeJson(KEYS.SESSION, session);
    return { ok: true, session };
  }

  async function requestPasswordReset(email) {
    if (!email) return { ok: false, message: 'Enter your email address.' };
    if (hasSupabase) {
      try {
        const res = await fetch(`${supabaseUrl}/auth/v1/recover`, {
          method: 'POST',
          headers: headers(),
          body: JSON.stringify({ email }),
        });
        if (!res.ok) return { ok: false, message: `HTTP ${res.status}` };
        return { ok: true, message: 'Password reset link sent via Supabase Auth.' };
      } catch (err) {
        return { ok: false, message: err.message };
      }
    }
    return {
      ok: true,
      message: 'Development Preview (Demo Mode): real password reset emails require Supabase Auth configuration.',
    };
  }

  function logout() {
    session = null;
    try {
      if (typeof localStorage !== 'undefined') localStorage.removeItem(KEYS.SESSION);
    } catch {
      // Ignore
    }
  }

  function updateProfile({
    fullName,
    phone,
    avatarUrl,
    preferredLocalities,
    preferredPropertyType,
    budgetPreference,
  }) {
    if (!session) return { ok: false, message: 'Please log in first.' };
    session = {
      ...session,
      fullName: fullName ?? session.fullName,
      phone: phone ?? session.phone,
      avatarUrl: avatarUrl ?? session.avatarUrl,
      preferredPropertyType: preferredPropertyType ?? session.preferredPropertyType ?? '',
      budgetPreference: budgetPreference ?? session.budgetPreference ?? '',
      preferredLocalities: Array.isArray(preferredLocalities)
        ? preferredLocalities
        : session.preferredLocalities || [],
    };
    writeJson(KEYS.SESSION, session);
    if (!hasSupabase) {
      const users = readJson(KEYS.USERS, []);
      const idx = users.findIndex((u) => u.id === session.userId);
      if (idx !== -1) {
        users[idx] = { ...users[idx], ...session };
        writeJson(KEYS.USERS, users);
      }
    }
    return { ok: true, session };
  }

  // Saved Properties (Supabase for logged-in Supabase users, localStorage for guests/dev)
  function getSavedIds() {
    return readJson(KEYS.SAVED, []);
  }

  function isSaved(propertyId) {
    return getSavedIds().includes(propertyId);
  }

  async function toggleSave(propertyId) {
    const ids = getSavedIds();
    const idx = ids.indexOf(propertyId);
    let savedNow = false;
    if (idx === -1) {
      ids.unshift(propertyId);
      savedNow = true;
    } else {
      ids.splice(idx, 1);
      savedNow = false;
    }
    writeJson(KEYS.SAVED, ids);

    if (hasSupabase && session?.accessToken) {
      try {
        if (savedNow) {
          await fetch(`${supabaseUrl}/rest/v1/saved_properties`, {
            method: 'POST',
            headers: headers(session.accessToken),
            body: JSON.stringify({ customer_id: session.userId, property_id: propertyId }),
          });
        } else {
          await fetch(
            `${supabaseUrl}/rest/v1/saved_properties?customer_id=eq.${session.userId}&property_id=eq.${propertyId}`,
            { method: 'DELETE', headers: headers(session.accessToken) }
          );
        }
      } catch {
        // Keep local cache
      }
    }
    return { saved: savedNow, ids };
  }

  // Property Comparison (up to 4)
  function getCompareIds() {
    return readJson(KEYS.COMPARE, []);
  }

  function toggleCompare(propertyId) {
    const ids = getCompareIds();
    const idx = ids.indexOf(propertyId);
    if (idx !== -1) {
      ids.splice(idx, 1);
      writeJson(KEYS.COMPARE, ids);
      return { ok: true, added: false, ids };
    }
    if (ids.length >= 4) {
      return { ok: false, message: 'You can compare up to 4 properties at a time.', ids };
    }
    ids.push(propertyId);
    writeJson(KEYS.COMPARE, ids);
    return { ok: true, added: true, ids };
  }

  function clearCompare() {
    writeJson(KEYS.COMPARE, []);
  }

  // Recently Viewed (stores { id, viewedAt } while keeping getRecentIds() backward-compatible)
  function recordView(propertyId) {
    if (!propertyId) return;
    const raw = readJson(KEYS.RECENT, []);
    const normalized = raw
      .map((item) => (typeof item === 'string' ? { id: item, viewedAt: null } : item))
      .filter((item) => item && item.id && item.id !== propertyId);
    normalized.unshift({ id: propertyId, viewedAt: new Date().toISOString() });
    writeJson(KEYS.RECENT, normalized.slice(0, 12));
  }

  function getRecentEntries() {
    return readJson(KEYS.RECENT, []).map((item) =>
      typeof item === 'string' ? { id: item, viewedAt: null } : item
    );
  }

  function getRecentIds() {
    return getRecentEntries().map((item) => item.id);
  }

  function clearRecent() {
    writeJson(KEYS.RECENT, []);
  }

  // Site Visit Bookings
  function listMySiteVisits() {
    const all = readJson(KEYS.VISITS, []);
    if (!session) return [];
    return all.filter((v) => v.customerId === session.userId);
  }

  async function submitSiteVisit({
    propertyId = null,
    builderId = null,
    projectName,
    preferredDate,
    preferredTime,
    customerName,
    contactNumber,
    message = '',
  }) {
    if (!projectName || !preferredDate || !preferredTime || !customerName || !contactNumber) {
      return { ok: false, message: 'Please fill all required site visit fields.' };
    }
    const record = {
      id: `visit-${Date.now()}`,
      customerId: session?.userId || 'guest',
      propertyId,
      builderId,
      projectName,
      preferredDate,
      preferredTime,
      customerName,
      contactNumber,
      message,
      status: 'pending', // Never confirmed until builder accepts
      builderNote: 'Pending builder confirmation',
      createdAt: new Date().toISOString(),
    };
    const all = readJson(KEYS.VISITS, []);
    all.unshift(record);
    writeJson(KEYS.VISITS, all);
    trackEvent({
      eventType: 'site_visit_requested',
      propertyId: propertyId || projectName,
      builderId,
      dedupeWindowMs: 0,
    });

    if (hasSupabase && session?.accessToken) {
      try {
        await fetch(`${supabaseUrl}/rest/v1/site_visit_requests`, {
          method: 'POST',
          headers: headers(session.accessToken),
          body: JSON.stringify({
            customer_id: session.userId,
            property_id: propertyId,
            builder_id: builderId,
            project_name: projectName,
            preferred_date: preferredDate,
            preferred_time: preferredTime,
            customer_name: customerName,
            contact_number: contactNumber,
            message,
            status: 'pending',
          }),
        });
      } catch {
        // Local record preserved
      }
    }

    return { ok: true, visit: record };
  }

  function updateSiteVisitStatus(visitId, nextStatus, builderNote = '') {
    const allowed = ['pending', 'accepted', 'rescheduled', 'rejected', 'completed'];
    if (!allowed.includes(nextStatus)) return { ok: false, message: 'Invalid booking status.' };
    const all = readJson(KEYS.VISITS, []);
    const idx = all.findIndex((v) => v.id === visitId);
    if (idx === -1) return { ok: false, message: 'Visit booking not found.' };
    all[idx].status = nextStatus;
    all[idx].builderNote = builderNote || `Status updated to ${nextStatus}`;
    writeJson(KEYS.VISITS, all);

    pushNotification({
      customerId: all[idx].customerId,
      title: `Site Visit ${nextStatus.toUpperCase()}`,
      body: `${all[idx].projectName}: ${all[idx].builderNote}`,
      kind: 'visit',
    });
    return { ok: true, visit: all[idx] };
  }

  function cancelSiteVisit(visitId) {
    if (!session) return { ok: false, message: 'Log in to manage your site visits.' };
    const all = readJson(KEYS.VISITS, []);
    const idx = all.findIndex((v) => v.id === visitId && v.customerId === session.userId);
    if (idx === -1) return { ok: false, message: 'Site visit request not found.' };
    if (!['pending', 'rescheduled'].includes(all[idx].status)) {
      return { ok: false, message: 'Only pending or rescheduled visits can be cancelled.' };
    }
    all[idx].status = 'cancelled';
    all[idx].builderNote = 'Cancelled by customer';
    writeJson(KEYS.VISITS, all);
    return { ok: true, visit: all[idx] };
  }

  function listMyEnquiries() {
    const all = readJson(KEYS.ENQUIRIES, []);
    if (!session) return [];
    return all.filter(
      (e) =>
        e.customerId === session.userId ||
        (session.email && e.customerEmail && e.customerEmail.toLowerCase() === session.email.toLowerCase()) ||
        (session.phone && e.customerPhone && e.customerPhone === session.phone)
    );
  }

  // Notifications (requires explicit user consent)
  function setNotificationConsent(enabled) {
    if (!session) return { ok: false, message: 'Log in to manage notification preferences.' };
    session = { ...session, notificationConsent: Boolean(enabled) };
    writeJson(KEYS.SESSION, session);
    return { ok: true, consent: session.notificationConsent };
  }

  function pushNotification({ customerId, title, body, kind = 'info' }) {
    if (!session || session.userId !== customerId || !session.notificationConsent) return null;
    const list = readJson(KEYS.NOTIFS, []);
    const item = {
      id: `notif-${Date.now()}`,
      customerId,
      title,
      body,
      kind,
      isRead: false,
      createdAt: new Date().toISOString(),
    };
    list.unshift(item);
    writeJson(KEYS.NOTIFS, list.slice(0, 30));
    return item;
  }

  function listNotifications() {
    if (!session) return [];
    return readJson(KEYS.NOTIFS, []).filter((n) => n.customerId === session.userId);
  }

  function markAllNotificationsRead() {
    if (!session) return;
    const list = readJson(KEYS.NOTIFS, []).map((n) =>
      n.customerId === session.userId ? { ...n, isRead: true } : n
    );
    writeJson(KEYS.NOTIFS, list);
  }

  return {
    hasSupabase,
    getSession: () => session,
    register,
    login,
    requestPasswordReset,
    logout,
    updateProfile,
    getSavedIds,
    isSaved,
    toggleSave,
    getCompareIds,
    toggleCompare,
    clearCompare,
    recordView,
    getRecentIds,
    getRecentEntries,
    clearRecent,
    listMySiteVisits,
    submitSiteVisit,
    updateSiteVisitStatus,
    cancelSiteVisit,
    listMyEnquiries,
    setNotificationConsent,
    pushNotification,
    listNotifications,
    markAllNotificationsRead,
  };
}
