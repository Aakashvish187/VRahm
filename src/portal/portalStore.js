import { latLngToLocal } from '../geo/coords.js';

const DEV_USERS_KEY = 'va_portal_dev_users_v1';
const DEV_SESSION_KEY = 'va_portal_dev_session_v1';
const DEV_PROPS_KEY = 'va_portal_properties_v1';
const DEV_ENQ_KEY = 'va_portal_enquiries_v1';
const DEV_APPROVALS_KEY = 'va_portal_approvals_v1';

export const ALLOWED_MEDIA_EXTS = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_PDF_BYTES = 10 * 1024 * 1024;
export const MAX_MODEL_BYTES = 25 * 1024 * 1024;

export function validateUploadFile(file, kind) {
  if (!file) return { ok: false, reason: 'No file selected.' };
  const name = file.name.toLowerCase();
  if (kind === 'photo' || kind === 'floor_plan') {
    if (!ALLOWED_MEDIA_EXTS.includes(file.type) && !/\.(jpg|jpeg|png|webp)$/.test(name)) {
      return { ok: false, reason: 'Only JPG, PNG, or WEBP images are allowed.' };
    }
    if (file.size > MAX_IMAGE_BYTES) {
      return { ok: false, reason: 'Image exceeds 5 MB limit.' };
    }
  } else if (kind === 'brochure') {
    if (file.type !== 'application/pdf' && !name.endsWith('.pdf')) {
      return { ok: false, reason: 'Only PDF brochures are allowed.' };
    }
    if (file.size > MAX_PDF_BYTES) {
      return { ok: false, reason: 'PDF exceeds 10 MB limit.' };
    }
  } else if (kind === 'model_glb' || kind === 'interior_glb') {
    if (!name.endsWith('.glb') && !name.endsWith('.gltf')) {
      return { ok: false, reason: 'Only .glb or .gltf 3D models are allowed.' };
    }
    if (file.size > MAX_MODEL_BYTES) {
      return { ok: false, reason: '3D model exceeds 25 MB limit.' };
    }
  }
  return { ok: true };
}

/**
 * Magic-byte / header signature validation (does not trust file extensions alone).
 */
export async function validateFileMagicBytes(file, kind) {
  const basic = validateUploadFile(file, kind);
  if (!basic.ok) return basic;
  if (typeof file.slice !== 'function') return { ok: true };

  try {
    const buf = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    const name = file.name.toLowerCase();

    if (kind === 'brochure') {
      // %PDF-
      const isPdf = buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46 && buf[4] === 0x2d;
      return isPdf ? { ok: true } : { ok: false, reason: 'Invalid PDF file signature.' };
    }

    if (kind === 'photo' || kind === 'floor_plan') {
      const isJpg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
      const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
      const isWebp =
        buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
        buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50;
      return isJpg || isPng || isWebp
        ? { ok: true }
        : { ok: false, reason: 'Invalid image signature (must be real JPG, PNG, or WEBP).' };
    }

    if (kind === 'model_glb' || kind === 'interior_glb') {
      if (name.endsWith('.glb')) {
        // ASCII "glTF"
        const isGlb = buf[0] === 0x67 && buf[1] === 0x6c && buf[2] === 0x54 && buf[3] === 0x46;
        return isGlb ? { ok: true } : { ok: false, reason: 'Invalid GLB binary header (expected glTF).' };
      }
      if (name.endsWith('.gltf')) {
        const txt = await file.slice(0, 4096).text();
        return txt.includes('"asset"')
          ? { ok: true }
          : { ok: false, reason: 'Invalid GLTF JSON (missing "asset" block).' };
      }
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: 'Could not verify file header.' };
  }
}

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // Ignore storage quota errors
  }
}

export function createPortalStore() {
  const supabaseUrl = (import.meta.env?.VITE_SUPABASE_URL || '').trim();
  const supabaseKey = (import.meta.env?.VITE_SUPABASE_ANON_KEY || '').trim();
  const hasSupabase = Boolean(supabaseUrl && supabaseKey);

  let session = readJson(DEV_SESSION_KEY, null);

  async function registerBuilder({ companyName, rera, email, phone, website, password }) {
    if (hasSupabase) {
      const res = await fetch(`${supabaseUrl}/auth/v1/signup`, {
        method: 'POST',
        headers: { apikey: supabaseKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const json = await res.json();
      if (!res.ok) return { ok: false, message: json.error_description || json.msg || 'Signup failed' };
      return {
        ok: true,
        message: 'Supabase account created. Check email if confirmation is enabled, then log in.',
      };
    }

    // Development Mode (Local Browser Storage)
    const users = readJson(DEV_USERS_KEY, []);
    if (users.some((u) => u.email.toLowerCase() === email.toLowerCase())) {
      return { ok: false, message: 'Email already registered in local dev store.' };
    }
    const user = {
      id: 'bld-' + Date.now(),
      role: 'builder',
      companyName,
      rera,
      email,
      phone,
      website,
      password,
      verified: false,
      createdAt: new Date().toISOString(),
    };
    users.push(user);
    writeJson(DEV_USERS_KEY, users);
    session = { userId: user.id, role: 'builder', companyName, email, phone, website };
    writeJson(DEV_SESSION_KEY, session);
    return { ok: true, session, mode: 'dev' };
  }

  async function login({ email, password }) {
    if (hasSupabase) {
      const res = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: { apikey: supabaseKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const json = await res.json();
      if (!res.ok) return { ok: false, message: json.error_description || 'Login failed' };
      session = {
        userId: json.user?.id,
        email: json.user?.email,
        accessToken: json.access_token,
        role: 'builder',
        companyName: json.user?.email,
      };
      writeJson(DEV_SESSION_KEY, session);
      return { ok: true, session, mode: 'supabase' };
    }

    const users = readJson(DEV_USERS_KEY, []);
    const found = users.find(
      (u) => u.email.toLowerCase() === email.toLowerCase() && u.password === password
    );
    if (!found) return { ok: false, message: 'Invalid email or password (Dev Mode).' };
    session = {
      userId: found.id,
      role: found.role,
      companyName: found.companyName,
      email: found.email,
      phone: found.phone,
      website: found.website,
    };
    writeJson(DEV_SESSION_KEY, session);
    return { ok: true, session, mode: 'dev' };
  }

  function logout() {
    session = null;
    try {
      localStorage.removeItem(DEV_SESSION_KEY);
    } catch {
      // Ignore
    }
  }

  function devSwitchRole(role) {
    if (hasSupabase || !session) return;
    session = { ...session, role };
    writeJson(DEV_SESSION_KEY, session);
  }

  function listProperties() {
    return readJson(DEV_PROPS_KEY, []);
  }

  function saveProperty(payload) {
    if (!session) return { ok: false, message: 'Authentication required.' };
    const all = listProperties();
    const local = latLngToLocal(Number(payload.lat), Number(payload.lng));

    if (payload.id) {
      const idx = all.findIndex((p) => p.id === payload.id);
      if (idx === -1) return { ok: false, message: 'Property not found.' };
      if (all[idx].builderId !== session.userId && session.role !== 'admin') {
        return { ok: false, message: 'Unauthorized: you can only edit your own property.' };
      }
      // Builders cannot self-approve or self-publish
      const nextStatus =
        session.role === 'admin'
          ? payload.status || all[idx].status
          : payload.status === 'submitted'
            ? 'submitted'
            : 'draft';
      all[idx] = {
        ...all[idx],
        ...payload,
        localX: local.x,
        localZ: local.z,
        status: nextStatus,
        updatedAt: new Date().toISOString(),
      };
      writeJson(DEV_PROPS_KEY, all);
      return { ok: true, property: all[idx] };
    }

    const record = {
      id: 'prop-' + Date.now(),
      builderId: session.userId,
      ...payload,
      localX: local.x,
      localZ: local.z,
      status: payload.status === 'submitted' ? 'submitted' : 'draft',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    all.unshift(record);
    writeJson(DEV_PROPS_KEY, all);
    return { ok: true, property: record };
  }

  function adminTransition(propertyId, toStatus, notes = '') {
    if (!session || session.role !== 'admin') {
      return { ok: false, message: 'Unauthorized: Admin role required.' };
    }
    const all = listProperties();
    const idx = all.findIndex((p) => p.id === propertyId);
    if (idx === -1) return { ok: false, message: 'Property not found.' };

    const fromStatus = all[idx].status;
    all[idx].status = toStatus;
    all[idx].updatedAt = new Date().toISOString();
    writeJson(DEV_PROPS_KEY, all);

    const logs = readJson(DEV_APPROVALS_KEY, []);
    logs.unshift({
      id: 'apr-' + Date.now(),
      propertyId,
      projectName: all[idx].projectName,
      adminId: session.userId,
      fromStatus,
      toStatus,
      notes,
      createdAt: new Date().toISOString(),
    });
    writeJson(DEV_APPROVALS_KEY, logs);
    return { ok: true, property: all[idx] };
  }

  function listEnquiries() {
    if (!session) return [];
    const all = readJson(DEV_ENQ_KEY, []);
    if (session.role === 'admin') return all;
    return all.filter((e) => e.builderId === session.userId);
  }

  function listApprovals() {
    if (!session || session.role !== 'admin') return [];
    return readJson(DEV_APPROVALS_KEY, []);
  }

  function listBuilders() {
    if (!session || session.role !== 'admin') return [];
    return readJson(DEV_USERS_KEY, []).map(({ password, ...safe }) => safe);
  }

  return {
    hasSupabase,
    getSession: () => session,
    registerBuilder,
    login,
    logout,
    devSwitchRole,
    listProperties,
    saveProperty,
    adminTransition,
    listEnquiries,
    listApprovals,
    listBuilders,
  };
}
