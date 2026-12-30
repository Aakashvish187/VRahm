import { localToLatLng, latLngToLocal } from '../geo/coords.js';
import { trackEvent } from '../analytics/eventTracker.js';

const PORTAL_PROPS_KEY = 'va_portal_properties_v1';
const PORTAL_ENQ_KEY = 'va_portal_enquiries_v1';
const BUILDER_LEADS_KEY = 'va_builder_leads_v1';

function safeGetStorage(key, fallback = []) {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function safeSetStorage(key, value) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function makeDemoSvg(title, accent) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="240" viewBox="0 0 480 240">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1c1f22"/><stop offset="100%" stop-color="${accent}"/>
    </linearGradient></defs>
    <rect width="480" height="240" fill="url(#g)"/>
    <rect x="40" y="55" width="75" height="145" fill="#f5f1e8" opacity="0.22"/>
    <rect x="130" y="35" width="95" height="165" fill="#f5f1e8" opacity="0.32"/>
    <rect x="240" y="70" width="80" height="130" fill="#f5f1e8" opacity="0.18"/>
    <text x="24" y="218" fill="#c9a24d" font-family="system-ui,sans-serif" font-size="14" font-weight="700">DEMO RENDERING — ${title}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * Separated Data Model:
 * 1. demoProjects (fictional sample projects, clearly marked DEMO DATA)
 * 2. verifiedProjects (loaded from Supabase approved records when configured)
 * 3. enquiries & siteVisits (persisted to Supabase or local session log)
 */
const DEMO_SEED = [
  {
    id: 'satellite-greens-demo',
    name: 'Satellite Greens — Virtual Demo Experience',
    builderName: 'Demo / Unverified Concept',
    category: 'Residential Apartments',
    status: 'DEMO / UNVERIFIED',
    locality: 'Bodakdev (Virtual Demo Plot)',
    address: 'Virtual Demo Plot — Fictional 3D Residential Compound',
    configurations: '3 BHK Sample Flat',
    startingPrice: null,
    priceLabel: 'DEMO / UNVERIFIED (Not a real project)',
    amenities: ['6-Slot Compound Parking', '3D Exterior LOD0/LOD1', 'Interactive 3BHK Walkthrough'],
    description:
      'Fictional virtual demo property experience with 3D exterior, compound parking bays, and 6-room 3BHK interior walkthrough. Not a real Ahmedabad project.',
    website: '',
    isDemo: true,
    verified: false,
    fixedPlot: true,
    x: -360,
    z: 320,
    parkingX: -368.5,
    parkingZ: 334,
    lat: null,
    lng: null,
    modelUrl: '/models/properties/satellite-greens/satellite_greens_lod0.glb',
    interiorModelUrl: '/models/properties/satellite-greens/sample_flat_3bhk.glb',
    walkthroughMetaUrl: '/models/properties/satellite-greens/satellite_greens.json',
    images: ['/models/properties/satellite-greens/satellite_greens_preview.png'],
    towerColor: 0xeae4d6,
    accentColor: '#285242',
  },
  {
    id: 'demo-highway',
    name: 'Highway Heights',
    builderName: 'Demo Commercial Corp',
    category: 'Commercial Offices',
    status: 'Ready to Move',
    locality: 'SG Highway',
    address: 'Demo Plot, SG Highway Service Road, Bodakdev, Ahmedabad',
    configurations: 'Office Suites & Showrooms',
    startingPrice: null,
    priceLabel: 'Sample / Unverified (DEMO DATA)',
    amenities: ['High-Speed Elevators', 'Visitor Parking', 'Power Backup', 'Cafeteria'],
    description:
      'Fictional demo commercial tower along the SG Highway corridor.',
    website: '',
    isDemo: true,
    towerColor: 0xdfe7ec,
    accentColor: '#2b4454',
  },
  {
    id: 'demo-garden',
    name: 'Garden Court',
    builderName: 'Demo Estates LLP',
    category: 'Villas',
    status: 'Under Construction',
    locality: 'Thaltej',
    address: 'Demo Plot, Thaltej–Bodakdev Link Road, Ahmedabad',
    configurations: '4 BHK Sky Villas',
    startingPrice: null,
    priceLabel: 'Sample / Unverified (DEMO DATA)',
    amenities: ['Private Terrace', 'Swimming Pool', 'EV Charging', 'Concierge'],
    description:
      'Fictional demo luxury villa/penthouse tower for Virtual Ahmedabad.',
    website: '',
    isDemo: true,
    towerColor: 0xf4ece0,
    accentColor: '#5c4328',
  },
];

export function createPropertyStore() {
  const supabaseUrl = (import.meta.env?.VITE_SUPABASE_URL || '').trim();
  const supabaseKey = (import.meta.env?.VITE_SUPABASE_ANON_KEY || '').trim();
  const hasSupabase = Boolean(supabaseUrl && supabaseKey);

  let projects = DEMO_SEED.map((p) => ({
    ...p,
    x: p.fixedPlot ? p.x : 0,
    z: p.fixedPlot ? p.z : 0,
    lat: p.fixedPlot ? p.lat : 23.0387,
    lng: p.fixedPlot ? p.lng : 72.5116,
    images: p.images?.length ? p.images : [makeDemoSvg(p.name, p.accentColor)],
  }));

  function assignDemoCoordinates(pool, solid, isOnRoad = null) {
    // True when (x,z) lies within a road plus a margin
    const onRoad = (x, z, margin) =>
      (isOnRoad && isOnRoad(x, z, margin)) ||
      pool.some(({ w, q }) =>
        q.some((b, i) => {
          if (!i) return false;
          const a = q[i - 1], dx = b.x - a.x, dz = b.y - a.y;
          const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.y) * dz) / (dx * dx + dz * dz || 1)));
          return Math.hypot(x - a.x - dx * t, z - a.y - dz * t) < w / 2 + margin;
        })
      );
    const clear = (cx, cz) =>
      !onRoad(cx, cz, 32) &&
      [-28, -14, 0, 14, 28].every((a) =>
        [-28, -14, 0, 14, 28].every((b) => !solid(cx + a, cz + b))
      );
    const far = pool.flatMap((p) => p.q).sort((a, b) => a.y - b.y);
    DEMO_SEED.forEach((seed, n) => {
      if (seed.fixedPlot) return;
      const v = far[Math.floor(((n + 0.5) * far.length) / DEMO_SEED.length)];
      let x = v.x + 35;
      let z = v.y;
      search: for (let r = 0; r <= 400; r += 20) {
        for (let k = 0; k < 16; k++) {
          const cx = v.x + Math.cos((k * Math.PI) / 8) * r;
          const cz = v.y + Math.sin((k * Math.PI) / 8) * r;
          if (clear(cx, cz)) {
            x = cx;
            z = cz;
            break search;
          }
        }
      }
      const ll = localToLatLng(x, z);
      projects[n].x = x;
      projects[n].z = z;
      projects[n].lat = ll.lat;
      projects[n].lng = ll.lng;
    });
  }

  function loadPortalDevPublished() {
    const raw = safeGetStorage(PORTAL_PROPS_KEY, []);
    return raw
      .filter((r) => r && r.status === 'published')
      .map((r) => {
        const hasCoords = Number.isFinite(Number(r.lat)) && Number.isFinite(Number(r.lng));
        const local = hasCoords ? latLngToLocal(Number(r.lat), Number(r.lng)) : { x: r.localX ?? 0, z: r.localZ ?? 0 };
        const photos = Array.isArray(r.photos) && r.photos.length
          ? r.photos.map((p) => (typeof p === 'string' ? p : p?.dataUrl)).filter(Boolean)
          : [];
        return {
          id: r.id,
          builderId: r.builderId || null,
          name: r.projectName,
          builderName: r.builderName || 'Builder',
          category: r.category || r.propertyType || 'Residential',
          status: r.projectStatus || 'Published',
          locality: r.locality || 'Bodakdev',
          address: r.address || '',
          configurations: r.configurations || '',
          startingPrice: null,
          priceLabel: 'Contact Builder',
          amenities: Array.isArray(r.amenities) ? r.amenities : [],
          description: r.description || '',
          website: r.officialWebsite || '',
          contactNumber: r.contactNumber || '',
          contactEmail: r.contactEmail || '',
          images: photos.length ? photos : [makeDemoSvg(r.projectName || 'Project', '#1f4d3a')],
          floorPlans: Array.isArray(r.floorPlans) ? r.floorPlans : [],
          brochureUrl: r.brochureUrl || '',
          modelUrl: r.modelUrl || '',
          interiorModelUrl: r.interiorModelUrl || '',
          isDemo: false,
          isPortalDev: true,
          x: Number.isFinite(Number(r.localX)) ? Number(r.localX) : local.x,
          z: Number.isFinite(Number(r.localZ)) ? Number(r.localZ) : local.z,
          lat: hasCoords ? Number(r.lat) : 23.0387,
          lng: hasCoords ? Number(r.lng) : 72.5116,
          parkingLat: Number.isFinite(Number(r.parkingLat)) ? Number(r.parkingLat) : null,
          parkingLng: Number.isFinite(Number(r.parkingLng)) ? Number(r.parkingLng) : null,
          ...(Number.isFinite(Number(r.parkingLat)) && Number.isFinite(Number(r.parkingLng))
            ? (() => {
                const pl = latLngToLocal(Number(r.parkingLat), Number(r.parkingLng));
                return { parkingX: pl.x, parkingZ: pl.z };
              })()
            : {}),
        };
      });
  }

  async function loadVerifiedProjects() {
    const devPublished = loadPortalDevPublished();
    let supabaseVerified = [];
    if (hasSupabase) {
      try {
        const res = await fetch(
          `${supabaseUrl}/rest/v1/projects?status=eq.approved&select=*`,
          {
            headers: {
              apikey: supabaseKey,
              Authorization: `Bearer ${supabaseKey}`,
            },
          }
        );
        if (res.ok) {
          const rows = await res.json();
          supabaseVerified = rows.map((r) => ({
            id: r.id,
            name: r.project_name,
            builderName: r.builder_name || 'Verified Builder',
            category: r.category || 'Residential Apartments',
            status: r.project_status || 'Under Construction',
            locality: r.locality || 'Bodakdev',
            address: r.address || '',
            configurations: r.configurations || '',
            startingPrice: r.starting_price ?? null,
            priceLabel: r.starting_price ? `₹ ${r.starting_price}` : 'Price on Request',
            amenities: Array.isArray(r.amenities) ? r.amenities : [],
            description: r.description || '',
            website: r.website_url || '',
            images: Array.isArray(r.images) && r.images.length ? r.images : [makeDemoSvg(r.project_name, '#1f4d3a')],
            isDemo: false,
            isPortalDev: false,
            x: r.local_x ?? 0,
            z: r.local_z ?? 0,
            lat: r.lat,
            lng: r.lng,
          }));
        }
      } catch {
        // Ignore network failure and keep local/demo records
      }
    }
    const mergedVerified = [...supabaseVerified, ...devPublished];
    projects = [...mergedVerified, ...projects.filter((p) => p.isDemo)];
    return mergedVerified;
  }

  function query({ search = '', locality = 'all', category = 'all', bhk = 'all', budget = 'all', page = 1, pageSize = 4 } = {}) {
    const q = search.trim().toLowerCase();
    const filtered = projects.filter((p) => {
      if (locality !== 'all' && p.locality.toLowerCase() !== locality.toLowerCase()) return false;
      if (category === 'verified_only') {
        if (p.isDemo) return false;
      } else if (
        category !== 'all' &&
        p.category.toLowerCase() !== category.toLowerCase() &&
        p.status.toLowerCase() !== category.toLowerCase()
      ) {
        return false;
      }
      if (bhk !== 'all') {
        const cfg = String(p.configurations || '').toLowerCase();
        if (bhk === '4 bhk') {
          if (!/4\s*bhk|5\s*bhk|villa/i.test(cfg)) return false;
        } else {
          const num = bhk.charAt(0);
          if (!cfg.includes(num)) return false;
        }
      }
      if (budget !== 'all') {
        // Only match verified/supplied numeric prices; never invent prices
        if (p.startingPrice == null || p.startingPrice === '' || !Number.isFinite(Number(p.startingPrice))) {
          return false;
        }
        const price = Number(p.startingPrice);
        if (budget === 'under_1cr' && price >= 10000000) return false;
        if (budget === '1cr_3cr' && (price < 10000000 || price > 30000000)) return false;
        if (budget === 'above_3cr' && price <= 30000000) return false;
      }
      if (q) {
        const hay = `${p.name} ${p.builderName} ${p.locality} ${p.configurations} ${p.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    const safePage = Math.max(1, Math.min(totalPages, page));
    const items = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
    return { items, total: filtered.length, page: safePage, totalPages };
  }

  function getAll() {
    return projects;
  }

  async function submitEnquiry(payload) {
    const portalEntry = {
      id: `enq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      propertyId: payload.propertyId || payload.project_id || null,
      builderId: payload.builderId || null,
      projectName: payload.project_name || payload.projectName || '',
      customerName: payload.customer_name || payload.customerName || '',
      customerPhone: payload.customer_phone || payload.customerPhone || '',
      customerEmail: payload.customer_email || payload.customerEmail || '',
      enquiryType: payload.enquiry_type || payload.enquiryType || 'enquiry',
      message: payload.message || (payload.visit_date ? `Preferred visit: ${payload.visit_date}` : ''),
      status: 'new',
      createdAt: new Date().toISOString(),
    };
    const existing = safeGetStorage(PORTAL_ENQ_KEY, []);
    existing.unshift(portalEntry);
    safeSetStorage(PORTAL_ENQ_KEY, existing);

    // Create actual CRM lead record for the builder
    const leads = safeGetStorage(BUILDER_LEADS_KEY, []);
    leads.unshift({
      id: `lead-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      propertyId: portalEntry.propertyId,
      builderId: portalEntry.builderId,
      projectName: portalEntry.projectName,
      customerName: portalEntry.customerName,
      customerPhone: portalEntry.customerPhone,
      customerEmail: portalEntry.customerEmail,
      enquiryMessage: portalEntry.message,
      preferredContact: portalEntry.customerPhone ? 'phone' : 'email',
      siteVisitPreference: payload.visit_date || null,
      leadSource: portalEntry.enquiryType || 'showroom',
      status: 'new',
      createdAt: portalEntry.createdAt,
      updatedAt: portalEntry.createdAt,
    });
    safeSetStorage(BUILDER_LEADS_KEY, leads);

    trackEvent({
      eventType: 'enquiry_submitted',
      propertyId: portalEntry.propertyId || portalEntry.projectName,
      builderId: portalEntry.builderId,
      locality: payload.locality || null,
      dedupeWindowMs: 0,
    });

    if (hasSupabase) {
      try {
        await fetch(`${supabaseUrl}/rest/v1/enquiries`, {
          method: 'POST',
          headers: {
            apikey: supabaseKey,
            Authorization: `Bearer ${supabaseKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        });
      } catch {
        // Fallback to local log above
      }
    }
    return { ok: true, mode: hasSupabase ? 'supabase' : 'demo_local', entry: portalEntry };
  }

  async function submitBuilderProject(payload) {
    if (!hasSupabase) {
      return {
        ok: false,
        needsConfig: true,
        message:
          'Supabase is not configured (.env VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY). Run supabase/schema.sql to enable live builder submissions & admin approval.',
      };
    }
    try {
      const res = await fetch(`${supabaseUrl}/rest/v1/projects`, {
        method: 'POST',
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
          'Content-Type': 'application/json',
          Prefer: 'return=representation',
        },
        body: JSON.stringify({
          ...payload,
          status: 'pending', // Always requires admin approval
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return {
        ok: true,
        message: 'Project submitted with status "pending" for admin approval.',
      };
    } catch (err) {
      return { ok: false, message: `Submission failed: ${err.message}` };
    }
  }

  return {
    hasSupabase,
    assignDemoCoordinates,
    loadVerifiedProjects,
    query,
    getAll,
    submitEnquiry,
    submitBuilderProject,
  };
}
