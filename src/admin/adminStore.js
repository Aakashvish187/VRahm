import { AHMEDABAD_ZONES, AHMEDABAD_LANDMARKS } from '../data/ahmedabadZones.js';
import { latLngToLocal, isWithinPlayableBounds } from '../geo/coords.js';

const KEYS = {
  ADMIN_SESSION: 'va_admin_session_v1',
  CUST_USERS: 'va_cust_users_v1',
  PORTAL_USERS: 'va_portal_dev_users_v1',
  PROPS: 'va_portal_properties_v1',
  ENQUIRIES: 'va_portal_enquiries_v1',
  VISITS: 'va_site_visits_v1',
  APPROVALS: 'va_portal_approvals_v1',
  ANALYTICS: 'va_analytics_events_v1',
  REPORTS: 'va_admin_reports_v1',
  AUDIT: 'va_admin_audit_logs_v1',
  ZONES: 'va_admin_zone_status_v1',
};

export const ADMIN_ROLES = [
  'super_admin',
  'platform_admin',
  'verification_admin',
  'content_moderator',
  'city_data_manager',
  'support_admin',
  'admin',
];

const ROLE_PERMISSIONS = {
  super_admin: [
    'view_overview',
    'verify_builders',
    'moderate_properties',
    'manage_city',
    'moderate_reports',
    'manage_roles',
    'view_audit',
    'view_analytics',
    'view_support',
  ],
  admin: [
    'view_overview',
    'verify_builders',
    'moderate_properties',
    'manage_city',
    'moderate_reports',
    'manage_roles',
    'view_audit',
    'view_analytics',
    'view_support',
  ],
  platform_admin: [
    'view_overview',
    'verify_builders',
    'moderate_properties',
    'manage_city',
    'moderate_reports',
    'view_audit',
    'view_analytics',
    'view_support',
  ],
  verification_admin: ['view_overview', 'verify_builders', 'view_audit'],
  content_moderator: ['view_overview', 'moderate_properties', 'moderate_reports', 'view_audit'],
  city_data_manager: ['view_overview', 'manage_city', 'view_audit'],
  support_admin: ['view_overview', 'view_support'],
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

export function createAdminStore() {
  const supabaseUrl = (import.meta.env?.VITE_SUPABASE_URL || '').trim();
  const supabaseKey = (import.meta.env?.VITE_SUPABASE_ANON_KEY || '').trim();
  const hasSupabase = Boolean(supabaseUrl && supabaseKey);

  let session = readJson(KEYS.ADMIN_SESSION, null);

  function headers(token) {
    return {
      apikey: supabaseKey,
      Authorization: `Bearer ${token || supabaseKey}`,
      'Content-Type': 'application/json',
    };
  }

  function can(permission) {
    if (!session || !ADMIN_ROLES.includes(session.role)) return false;
    return (ROLE_PERMISSIONS[session.role] || []).includes(permission);
  }

  function appendAuditLog({ action, targetType, targetId, previousState = '', newState = '', result = 'success', notes = '' }) {
    if (!session) return null;
    const logs = readJson(KEYS.AUDIT, []);
    const entry = {
      id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      adminId: session.userId,
      adminRole: session.role,
      action,
      targetType,
      targetId,
      previousState,
      newState,
      result,
      notes,
      createdAt: new Date().toISOString(),
    };
    logs.unshift(entry);
    writeJson(KEYS.AUDIT, logs.slice(0, 500));

    if (hasSupabase && session.accessToken) {
      fetch(`${supabaseUrl}/rest/v1/admin_audit_logs`, {
        method: 'POST',
        headers: headers(session.accessToken),
        body: JSON.stringify({
          admin_user_id: session.userId,
          action,
          target_type: targetType,
          target_id: String(targetId),
          previous_state: String(previousState || ''),
          new_state: String(newState || ''),
          result,
          notes,
        }),
      }).catch(() => {});
    }
    return entry;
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
        if (!res.ok) return { ok: false, message: json.error_description || 'Invalid credentials.' };

        // Server-side role lookup from public.profiles (never trust client-side claims)
        const pRes = await fetch(
          `${supabaseUrl}/rest/v1/profiles?id=eq.${json.user?.id}&select=id,role,full_name`,
          { headers: headers(json.access_token) }
        );
        const profiles = pRes.ok ? await pRes.json() : [];
        const profile = profiles?.[0];
        if (!profile || !ADMIN_ROLES.includes(profile.role)) {
          return { ok: false, message: 'Access denied: authorized admin role required.' };
        }
        session = {
          userId: json.user.id,
          email: json.user.email,
          fullName: profile.full_name || json.user.email,
          role: profile.role,
          accessToken: json.access_token,
          mode: 'supabase',
        };
        writeJson(KEYS.ADMIN_SESSION, session);
        return { ok: true, session };
      } catch (err) {
        return { ok: false, message: err.message };
      }
    }

    // Development Preview: reject customer & builder accounts; require explicit admin role
    const portalUsers = readJson(KEYS.PORTAL_USERS, []);
    const custUsers = readJson(KEYS.CUST_USERS, []);
    const matchedCust = custUsers.find((u) => u.email?.toLowerCase() === email.toLowerCase());
    if (matchedCust && matchedCust.role === 'customer') {
      return { ok: false, message: 'Access denied: customer accounts cannot enter the Admin Control Center.' };
    }
    const matchedPortal = portalUsers.find((u) => u.email?.toLowerCase() === email.toLowerCase() && u.password === password);
    if (matchedPortal) {
      if (!ADMIN_ROLES.includes(matchedPortal.role)) {
        return { ok: false, message: 'Access denied: builder accounts cannot enter the Admin Control Center.' };
      }
      session = {
        userId: matchedPortal.id,
        email: matchedPortal.email,
        fullName: matchedPortal.companyName || matchedPortal.email,
        role: matchedPortal.role,
        mode: 'dev_demo',
      };
      writeJson(KEYS.ADMIN_SESSION, session);
      return { ok: true, session };
    }

    return { ok: false, message: 'Invalid admin credentials or unauthorized account.' };
  }

  function devPreviewSignIn(role = 'super_admin') {
    if (hasSupabase) return { ok: false, message: 'Disabled when Supabase Auth is active.' };
    if (!ADMIN_ROLES.includes(role)) return { ok: false, message: 'Invalid admin role.' };
    session = {
      userId: `dev-${role}`,
      email: `${role}@vrahm.local`,
      fullName: `Dev Preview (${role})`,
      role,
      mode: 'dev_demo',
    };
    writeJson(KEYS.ADMIN_SESSION, session);
    return { ok: true, session };
  }

  function logout() {
    session = null;
    try {
      if (typeof localStorage !== 'undefined') localStorage.removeItem(KEYS.ADMIN_SESSION);
    } catch {
      // Ignore
    }
  }

  function getOverviewStats() {
    const customers = readJson(KEYS.CUST_USERS, []);
    const builders = readJson(KEYS.PORTAL_USERS, []).filter((u) => u.role === 'builder' || !ADMIN_ROLES.includes(u.role));
    const props = readJson(KEYS.PROPS, []);
    const enquiries = readJson(KEYS.ENQUIRIES, []);
    const visits = readJson(KEYS.VISITS, []);
    const reports = readJson(KEYS.REPORTS, []);
    const audit = readJson(KEYS.AUDIT, []);

    return {
      totalCustomers: customers.length,
      totalBuilders: builders.length,
      verifiedBuilders: builders.filter((b) => b.verificationStatus === 'verified' || b.verified).length,
      pendingBuilders: builders.filter((b) => !b.verificationStatus || ['pending', 'under_review'].includes(b.verificationStatus)).length,
      approvedProperties: props.filter((p) => ['approved', 'published'].includes(p.status)).length,
      pendingProperties: props.filter((p) => ['submitted', 'pending_review', 'under_review', 'changes_requested'].includes(p.status)).length,
      rejectedProperties: props.filter((p) => p.status === 'rejected').length,
      totalEnquiries: enquiries.length,
      totalVisits: visits.length,
      openReports: reports.filter((r) => ['new', 'under_review', 'action_required'].includes(r.status)).length,
      recentAudit: audit.slice(0, 8),
    };
  }

  // Builder Verification Management
  function listBuilders({ search = '', status = 'all' } = {}) {
    const builders = readJson(KEYS.PORTAL_USERS, [])
      .filter((u) => !ADMIN_ROLES.includes(u.role))
      .map((u) => ({
        ...u,
        verificationStatus: u.verificationStatus || (u.verified ? 'verified' : 'pending'),
      }));
    const q = search.trim().toLowerCase();
    return builders.filter((b) => {
      if (status !== 'all' && b.verificationStatus !== status) return false;
      if (q && !`${b.companyName} ${b.email} ${b.rera || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }

  function transitionBuilder(builderId, nextStatus, reason = '') {
    if (!can('verify_builders')) return { ok: false, message: 'Permission denied: Verification Admin required.' };
    const allowed = ['pending', 'under_review', 'verified', 'rejected', 'suspended'];
    if (!allowed.includes(nextStatus)) return { ok: false, message: 'Invalid builder verification status.' };
    if (nextStatus === 'rejected' && !reason.trim()) {
      return { ok: false, message: 'A rejection reason is required.' };
    }

    const users = readJson(KEYS.PORTAL_USERS, []);
    const idx = users.findIndex((u) => u.id === builderId);
    if (idx === -1) return { ok: false, message: 'Builder not found.' };
    const prevStatus = users[idx].verificationStatus || (users[idx].verified ? 'verified' : 'pending');

    users[idx].verificationStatus = nextStatus;
    users[idx].verified = nextStatus === 'verified';
    if (nextStatus === 'rejected') users[idx].rejectionReason = reason.trim();
    if (reason.trim()) users[idx].documentsNote = reason.trim();
    users[idx].reviewedAt = new Date().toISOString();
    users[idx].reviewedBy = session.userId;
    writeJson(KEYS.PORTAL_USERS, users);

    // If suspended or rejected, automatically unpublish any published listings by this builder
    if (nextStatus === 'suspended' || nextStatus === 'rejected') {
      const props = readJson(KEYS.PROPS, []);
      let changed = false;
      for (const p of props) {
        if (p.builderId === builderId && p.status === 'published') {
          p.status = 'unpublished';
          changed = true;
        }
      }
      if (changed) writeJson(KEYS.PROPS, props);
    }

    appendAuditLog({
      action: `builder_${nextStatus}`,
      targetType: 'builder',
      targetId: builderId,
      previousState: prevStatus,
      newState: nextStatus,
      notes: reason.trim(),
    });
    return { ok: true, builder: users[idx] };
  }

  // Property Listing Moderation
  function listProperties({ search = '', status = 'all' } = {}) {
    const props = readJson(KEYS.PROPS, []);
    const q = search.trim().toLowerCase();
    return props.filter((p) => {
      if (status !== 'all' && p.status !== status) return false;
      if (q && !`${p.projectName} ${p.builderName} ${p.locality}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }

  function transitionProperty(propertyId, nextStatus, notes = '') {
    if (!can('moderate_properties')) return { ok: false, message: 'Permission denied: Content Moderator required.' };
    const allowed = ['draft', 'submitted', 'pending_review', 'changes_requested', 'approved', 'rejected', 'published', 'unpublished'];
    if (!allowed.includes(nextStatus)) return { ok: false, message: 'Invalid property status.' };

    const props = readJson(KEYS.PROPS, []);
    const idx = props.findIndex((p) => p.id === propertyId);
    if (idx === -1) return { ok: false, message: 'Property not found.' };

    // Rule: unverified or suspended builders cannot have published listings
    if (nextStatus === 'published' || nextStatus === 'approved') {
      const builders = listBuilders();
      const owner = builders.find((b) => b.id === props[idx].builderId);
      if (owner && owner.verificationStatus !== 'verified') {
        return {
          ok: false,
          message: `Cannot ${nextStatus} listing: builder "${owner.companyName}" is "${owner.verificationStatus}" (must be verified first).`,
        };
      }
    }

    const prevStatus = props[idx].status;
    props[idx].status = nextStatus;
    props[idx].moderationNotes = notes.trim();
    props[idx].updatedAt = new Date().toISOString();
    writeJson(KEYS.PROPS, props);

    const approvals = readJson(KEYS.APPROVALS, []);
    approvals.unshift({
      id: `apr-${Date.now()}`,
      propertyId,
      adminId: session.userId,
      fromStatus: prevStatus,
      toStatus: nextStatus,
      notes: notes.trim(),
      createdAt: new Date().toISOString(),
    });
    writeJson(KEYS.APPROVALS, approvals.slice(0, 200));

    appendAuditLog({
      action: `property_${nextStatus}`,
      targetType: 'property',
      targetId: propertyId,
      previousState: prevStatus,
      newState: nextStatus,
      notes: notes.trim(),
    });
    return { ok: true, property: props[idx] };
  }

  function removeProperty(propertyId, reason = '') {
    if (!can('moderate_properties')) return { ok: false, message: 'Permission denied.' };
    const props = readJson(KEYS.PROPS, []);
    const idx = props.findIndex((p) => p.id === propertyId);
    if (idx === -1) return { ok: false, message: 'Property not found.' };
    const removed = props.splice(idx, 1)[0];
    writeJson(KEYS.PROPS, props);
    appendAuditLog({
      action: 'property_removed',
      targetType: 'property',
      targetId: propertyId,
      previousState: removed.status,
      newState: 'removed',
      notes: reason,
    });
    return { ok: true };
  }

  // City Data Management (Zones 1-5 + Landmarks + Coordinate Validator)
  function listCityZones() {
    const saved = readJson(KEYS.ZONES, {});
    const verifiedProps = readJson(KEYS.PROPS, []).filter((p) => p.status === 'published');
    return AHMEDABAD_ZONES.map((z, idx) => {
      const ov = saved[z.id] || {};
      const landmarksInZone = AHMEDABAD_LANDMARKS.filter((lm) =>
        z.localities.some((loc) => lm.locality?.toLowerCase().includes(loc.toLowerCase()))
      );
      const isZone1 = idx === 0;
      return {
        zoneId: z.id,
        name: z.name,
        localities: z.localities,
        mapDataAvailable: ov.mapDataAvailable ?? isZone1,
        env3dAvailable: ov.env3dAvailable ?? isZone1,
        navAvailable: ov.navAvailable ?? isZone1,
        landmarksAvailable: ov.landmarksAvailable ?? landmarksInZone.length > 0,
        verifiedListingsAvailable: ov.verifiedListingsAvailable ?? verifiedProps.some((p) =>
          z.localities.some((loc) => (p.locality || '').toLowerCase().includes(loc.toLowerCase()))
        ),
        landmarkCount: landmarksInZone.length,
        notes: ov.notes || (isZone1 ? 'Primary OSM Zone 1 (Bodakdev–SG Highway–Thaltej–Vastrapur)' : 'Planned expansion zone'),
        updatedAt: ov.updatedAt || null,
      };
    });
  }

  function updateCityZone(zoneId, patch) {
    if (!can('manage_city')) return { ok: false, message: 'Permission denied: City Data Manager required.' };
    const saved = readJson(KEYS.ZONES, {});
    const prev = saved[zoneId] || {};
    saved[zoneId] = {
      ...prev,
      ...patch,
      updatedBy: session.userId,
      updatedAt: new Date().toISOString(),
    };
    writeJson(KEYS.ZONES, saved);
    appendAuditLog({
      action: 'city_zone_updated',
      targetType: 'city_zone',
      targetId: zoneId,
      previousState: JSON.stringify(prev),
      newState: JSON.stringify(saved[zoneId]),
    });
    return { ok: true, zone: saved[zoneId] };
  }

  function validateLandmarkCoordinates() {
    return AHMEDABAD_LANDMARKS.map((lm) => {
      const local = latLngToLocal(lm.lat, lm.lng);
      const inBounds = isWithinPlayableBounds(local.x, local.z);
      return {
        id: lm.id,
        name: lm.name,
        locality: lm.locality,
        lat: lm.lat,
        lng: lm.lng,
        inPlayableBounds: inBounds,
        playable3D: Boolean(lm.playable3D),
      };
    });
  }

  function exportCityBackup() {
    return {
      exportedAt: new Date().toISOString(),
      attribution: '© OpenStreetMap contributors (ODbL)',
      zones: listCityZones(),
      landmarks: AHMEDABAD_LANDMARKS,
    };
  }

  // Content Moderation & Reports
  function listReports(status = 'all') {
    const list = readJson(KEYS.REPORTS, []);
    return status === 'all' ? list : list.filter((r) => r.status === status);
  }

  function createReport({ reportType, targetType, targetId, targetName, reason }) {
    if (!reportType || !targetId || !reason) return { ok: false, message: 'Report type, target, and reason are required.' };
    const list = readJson(KEYS.REPORTS, []);
    const rec = {
      id: `rep-${Date.now()}`,
      reportType,
      targetType: targetType || 'property',
      targetId,
      targetName: targetName || targetId,
      reason,
      status: 'new',
      internalNotes: '',
      actionTaken: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    list.unshift(rec);
    writeJson(KEYS.REPORTS, list);
    return { ok: true, report: rec };
  }

  function transitionReport(reportId, nextStatus, { internalNotes = '', actionTaken = '' } = {}) {
    if (!can('moderate_reports')) return { ok: false, message: 'Permission denied: Content Moderator required.' };
    const allowed = ['new', 'under_review', 'action_required', 'resolved', 'dismissed'];
    if (!allowed.includes(nextStatus)) return { ok: false, message: 'Invalid report status.' };
    const list = readJson(KEYS.REPORTS, []);
    const idx = list.findIndex((r) => r.id === reportId);
    if (idx === -1) return { ok: false, message: 'Report not found.' };
    const prev = list[idx].status;
    list[idx].status = nextStatus;
    if (internalNotes) list[idx].internalNotes = internalNotes;
    if (actionTaken) list[idx].actionTaken = actionTaken;
    list[idx].handledBy = session.userId;
    list[idx].updatedAt = new Date().toISOString();
    writeJson(KEYS.REPORTS, list);

    appendAuditLog({
      action: `report_${nextStatus}`,
      targetType: 'report',
      targetId: reportId,
      previousState: prev,
      newState: nextStatus,
      notes: actionTaken,
    });
    return { ok: true, report: list[idx] };
  }

  // User & Role Management (Super Admin only for role changes)
  function listUsers() {
    const cust = readJson(KEYS.CUST_USERS, []).map((u) => ({
      id: u.id,
      name: u.fullName || u.email,
      email: u.email,
      role: u.role || 'customer',
      source: 'customer',
    }));
    const portal = readJson(KEYS.PORTAL_USERS, []).map((u) => ({
      id: u.id,
      name: u.companyName || u.email,
      email: u.email,
      role: u.role || 'builder',
      source: 'portal',
    }));
    return [...portal, ...cust];
  }

  function changeUserRole(userId, nextRole) {
    if (!can('manage_roles')) return { ok: false, message: 'Permission denied: Super Admin required.' };
    const allowed = ['customer', 'builder', ...ADMIN_ROLES];
    if (!allowed.includes(nextRole)) return { ok: false, message: 'Invalid role.' };
    const portal = readJson(KEYS.PORTAL_USERS, []);
    const idx = portal.findIndex((u) => u.id === userId);
    if (idx !== -1) {
      const prev = portal[idx].role;
      portal[idx].role = nextRole;
      writeJson(KEYS.PORTAL_USERS, portal);
      appendAuditLog({
        action: 'admin_role_changed',
        targetType: 'user',
        targetId: userId,
        previousState: prev,
        newState: nextRole,
      });
      return { ok: true };
    }
    return { ok: false, message: 'User not found in portal user store.' };
  }

  function listAuditLogs() {
    if (!can('view_audit')) return [];
    return readJson(KEYS.AUDIT, []);
  }

  function getPlatformAnalytics() {
    const events = readJson(KEYS.ANALYTICS, []);
    const props = readJson(KEYS.PROPS, []);
    const enquiries = readJson(KEYS.ENQUIRIES, []);
    const visits = readJson(KEYS.VISITS, []);
    const byPropViews = new Map();
    for (const ev of events) {
      if (ev.eventType === 'property_details_viewed' || ev.eventType === 'virtual_tour_completed') {
        byPropViews.set(ev.propertyId, (byPropViews.get(ev.propertyId) || 0) + 1);
      }
    }
    return {
      recordedEventsCount: events.length,
      totalSubmissions: props.length,
      approvedCount: props.filter((p) => ['approved', 'published'].includes(p.status)).length,
      rejectedCount: props.filter((p) => p.status === 'rejected').length,
      enquiryCount: enquiries.length,
      siteVisitCount: visits.length,
      topViewedProperties: [...byPropViews.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5),
      trackingMode: hasSupabase ? 'Supabase + Local Event Buffer' : 'Local Session Event Buffer (No remote warehouse)',
    };
  }

  function getSystemHealth() {
    const props = readJson(KEYS.PROPS, []);
    const missingImages = props.filter((p) => !Array.isArray(p.photos) || p.photos.length === 0).length;
    return {
      supabaseConfigured: hasSupabase,
      connectionStatus: hasSupabase ? 'Configured (Client REST Ready)' : 'Unconfigured (Development Preview Mode)',
      missingImageSubmissions: missingImages,
      totalStoredProperties: props.length,
      totalAuditEntries: readJson(KEYS.AUDIT, []).length,
      checkedAt: new Date().toISOString(),
    };
  }

  return {
    hasSupabase,
    getSession: () => session,
    can,
    login,
    devPreviewSignIn,
    logout,
    getOverviewStats,
    listBuilders,
    transitionBuilder,
    listProperties,
    transitionProperty,
    removeProperty,
    listCityZones,
    updateCityZone,
    validateLandmarkCoordinates,
    exportCityBackup,
    listReports,
    createReport,
    transitionReport,
    listUsers,
    changeUserRole,
    listAuditLogs,
    getPlatformAnalytics,
    getSystemHealth,
  };
}
