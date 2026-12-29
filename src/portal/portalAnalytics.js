/**
 * Phase 20: Builder Analytics & CRM Aggregation Engine
 * Strictly scopes all events, leads, notes, and exports to the authorized builder (or admin).
 */

const KEYS = {
  EVENTS: 'va_property_events_v1',
  LEADS: 'va_builder_leads_v1',
  NOTES: 'va_lead_notes_v1',
  FOLLOWUPS: 'va_lead_followups_v1',
  VISITS: 'va_site_visits_v1',
};

export const LEAD_STATUSES = [
  'new',
  'contacted',
  'interested',
  'site_visit_scheduled',
  'site_visit_completed',
  'converted',
  'not_interested',
];

function readJson(key, fallback = []) {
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
    // Ignore quota errors
  }
}

export function filterByDateRange(items, range = '30d', customStart = null, customEnd = null) {
  const now = Date.now();
  let startMs = 0;
  let endMs = now + 86400000;

  if (range === 'today') {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    startMs = d.getTime();
  } else if (range === '7d') {
    startMs = now - 7 * 86400000;
  } else if (range === '30d') {
    startMs = now - 30 * 86400000;
  } else if (range === '90d') {
    startMs = now - 90 * 86400000;
  } else if (range === 'custom') {
    startMs = customStart ? new Date(customStart).getTime() : 0;
    endMs = customEnd ? new Date(customEnd).getTime() + 86400000 : endMs;
  }

  return items.filter((it) => {
    const t = new Date(it.createdAt || it.created_at || 0).getTime();
    return t >= startMs && t <= endMs;
  });
}

export function toCsv(headers, rows) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
}

export function createPortalAnalytics(portalStore) {
  function requireSession() {
    const s = portalStore.getSession();
    return s || null;
  }

  function isOwnerOrAdmin(recordBuilderId, session) {
    if (!session) return false;
    if (session.role === 'admin') return true;
    return Boolean(recordBuilderId && recordBuilderId === session.userId);
  }

  function getScopedProperties() {
    const s = requireSession();
    if (!s) return [];
    const all = portalStore.listProperties();
    return s.role === 'admin' ? all : all.filter((p) => p.builderId === s.userId);
  }

  function getScopedEvents({ range = '30d', customStart = null, customEnd = null } = {}) {
    const s = requireSession();
    if (!s) return [];
    const propIds = new Set(getScopedProperties().map((p) => p.id));
    const raw = readJson(KEYS.EVENTS, []).filter(
      (e) => isOwnerOrAdmin(e.builderId, s) || propIds.has(e.propertyId)
    );
    return filterByDateRange(raw, range, customStart, customEnd);
  }

  function getDashboardMetrics(opts = {}) {
    const props = getScopedProperties();
    const events = getScopedEvents(opts);
    const leads = listLeads();
    const visits = listSiteVisits();

    const count = (type) => events.filter((e) => e.eventType === type).length;
    const impressions = count('property_impression');
    const detailViews = count('property_details_viewed');
    const navRequests = count('navigation_requested');
    const navStarted = count('navigation_started');
    const arrivals = count('navigation_arrived');
    const toursStarted = count('virtual_tour_started');
    const toursCompleted = count('virtual_tour_completed');
    const websiteClicks = count('builder_website_clicked');
    const enquiriesCount = count('enquiry_submitted') || leads.length;
    const visitsCount = count('site_visit_requested') || visits.length;

    const conversionRate = impressions > 0 ? Number(((enquiriesCount / impressions) * 100).toFixed(1)) : 0;

    const conversions = leads.filter((l) => l.status === 'converted').length;

    const funnel = [
      { stage: 'Property Impression', count: impressions },
      { stage: 'Details Opened', count: detailViews },
      { stage: 'Navigation Started', count: navStarted },
      { stage: 'Property Arrival', count: arrivals },
      { stage: 'Virtual Property Tour', count: toursStarted },
      { stage: 'Customer Enquiry', count: enquiriesCount },
      { stage: 'Site Visit Requested', count: visitsCount },
      { stage: 'Conversion', count: conversions },
    ].map((step, i, arr) => ({
      ...step,
      pctFromTop: impressions > 0 ? Number(((step.count / impressions) * 100).toFixed(1)) : 0,
      pctFromPrev: i === 0 ? 100 : arr[i - 1].count > 0 ? Number(((step.count / arr[i - 1].count) * 100).toFixed(1)) : 0,
    }));

    const propertyRanking = props.map((p) => {
      const pe = events.filter((e) => e.propertyId === p.id);
      const pc = (t) => pe.filter((e) => e.eventType === t).length;
      return {
        propertyId: p.id,
        projectName: p.projectName,
        locality: p.locality,
        status: p.status,
        impressions: pc('property_impression'),
        detailViews: pc('property_details_viewed'),
        navRequests: pc('navigation_requested'),
        navStarted: pc('navigation_started'),
        arrivals: pc('navigation_arrived'),
        showroomVisits: pc('virtual_tour_started'),
        websiteClicks: pc('builder_website_clicked'),
        enquiries: leads.filter((l) => l.propertyId === p.id).length,
        siteVisits: visits.filter((v) => v.propertyId === p.id).length,
      };
    }).sort((a, b) => (b.detailViews + b.enquiries * 3) - (a.detailViews + a.enquiries * 3));

    const localityMap = new Map();
    for (const e of events) {
      const loc = e.locality || 'Unspecified';
      if (!localityMap.has(loc)) {
        localityMap.set(loc, { locality: loc, views: 0, navigations: 0, enquiries: 0 });
      }
      const row = localityMap.get(loc);
      if (e.eventType === 'property_details_viewed' || e.eventType === 'property_impression') row.views++;
      if (e.eventType === 'navigation_started' || e.eventType === 'navigation_requested') row.navigations++;
      if (e.eventType === 'enquiry_submitted' || e.eventType === 'site_visit_requested') row.enquiries++;
    }

    return {
      publishedProperties: props.filter((p) => p.status === 'published').length,
      totalProperties: props.length,
      impressions,
      detailViews,
      navRequests,
      navStarted,
      arrivals,
      toursStarted,
      toursCompleted,
      websiteClicks,
      enquiriesCount,
      visitsCount,
      conversionRate,
      funnel,
      propertyRanking,
      localityDemand: Array.from(localityMap.values()).sort((a, b) => b.views - a.views),
      events,
    };
  }

  function getProjectAnalytics(propertyId, opts = {}) {
    const props = getScopedProperties();
    const proj = props.find((p) => p.id === propertyId);
    if (!proj) return null;
    const events = getScopedEvents(opts).filter((e) => e.propertyId === propertyId);
    const pc = (t) => events.filter((e) => e.eventType === t).length;
    const uniqueSessions = new Set(events.map((e) => e.sessionId).filter(Boolean)).size;
    const leads = listLeads({ propertyId });
    const visits = listSiteVisits().filter((v) => v.propertyId === propertyId);
    return {
      propertyId,
      projectName: proj.projectName,
      locality: proj.locality,
      uniqueSessions,
      totalViews: pc('property_details_viewed') + pc('property_impression'),
      galleryViews: pc('property_gallery_viewed'),
      navStarts: pc('navigation_started'),
      arrivals: pc('navigation_arrived'),
      virtualTours: pc('virtual_tour_started'),
      websiteClicks: pc('builder_website_clicked'),
      enquiries: leads.length,
      siteVisits: visits.length,
      conversions: leads.filter((l) => l.status === 'converted').length,
    };
  }

  function getLeadPipeline({ propertyId = 'all', range = 'all', customStart = null, customEnd = null } = {}) {
    let leads = listLeads({ propertyId });
    if (range !== 'all') leads = filterByDateRange(leads, range, customStart, customEnd);
    const s = requireSession();
    const leadIds = new Set(leads.map((l) => l.id));
    const followups = s ? readJson(KEYS.FOLLOWUPS, []).filter((f) => leadIds.has(f.leadId)) : [];
    const fuLeadSet = new Set(followups.map((f) => f.leadId));
    return {
      totalLeads: leads.length,
      newEnquiries: leads.filter((l) => l.status === 'new').length,
      followupsPending: leads.filter(
        (l) => fuLeadSet.has(l.id) || l.status === 'contacted' || l.status === 'interested'
      ).length,
      siteVisitsScheduled: leads.filter((l) => l.status === 'site_visit_scheduled').length,
      convertedLeads: leads.filter((l) => l.status === 'converted').length,
      upcomingFollowups: followups.slice(0, 6).map((f) => ({
        ...f,
        customerName: leads.find((l) => l.id === f.leadId)?.customerName || 'Customer',
      })),
    };
  }

  // Lead Management CRM (Strictly scoped to authorized builder)
  function listLeads({ search = '', status = 'all', propertyId = 'all', sort = 'newest' } = {}) {
    const s = requireSession();
    if (!s) return [];
    const propIds = new Set(getScopedProperties().map((p) => p.id));
    let leads = readJson(KEYS.LEADS, []).filter(
      (l) => isOwnerOrAdmin(l.builderId, s) || propIds.has(l.propertyId)
    );
    if (propertyId !== 'all') leads = leads.filter((l) => l.propertyId === propertyId);
    if (status !== 'all') leads = leads.filter((l) => l.status === status);
    const q = search.trim().toLowerCase();
    if (q) {
      leads = leads.filter((l) =>
        `${l.customerName} ${l.customerEmail || ''} ${l.customerPhone || ''} ${l.projectName}`.toLowerCase().includes(q)
      );
    }
    if (sort === 'oldest') {
      leads.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    } else if (sort === 'status') {
      leads.sort((a, b) => String(a.status).localeCompare(String(b.status)));
    } else {
      leads.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }
    return leads;
  }

  function updateLeadStatus(leadId, nextStatus) {
    const s = requireSession();
    if (!s) return { ok: false, message: 'Authentication required.' };
    if (!LEAD_STATUSES.includes(nextStatus)) return { ok: false, message: 'Invalid status.' };
    const all = readJson(KEYS.LEADS, []);
    const idx = all.findIndex((l) => l.id === leadId);
    if (idx === -1) return { ok: false, message: 'Lead not found.' };
    if (!isOwnerOrAdmin(all[idx].builderId, s)) {
      return { ok: false, message: 'Unauthorized: Lead belongs to another builder.' };
    }
    all[idx].status = nextStatus;
    all[idx].updatedAt = new Date().toISOString();
    writeJson(KEYS.LEADS, all);
    return { ok: true, lead: all[idx] };
  }

  function assignLeadRep(leadId, repName) {
    const s = requireSession();
    if (!s) return { ok: false, message: 'Authentication required.' };
    const all = readJson(KEYS.LEADS, []);
    const idx = all.findIndex((l) => l.id === leadId);
    if (idx === -1) return { ok: false, message: 'Lead not found.' };
    if (!isOwnerOrAdmin(all[idx].builderId, s)) {
      return { ok: false, message: 'Unauthorized: Lead belongs to another builder.' };
    }
    all[idx].assignedRepresentative = String(repName || '').trim();
    all[idx].updatedAt = new Date().toISOString();
    writeJson(KEYS.LEADS, all);
    return { ok: true, lead: all[idx] };
  }

  function addLeadNote(leadId, noteText) {
    const s = requireSession();
    if (!s) return { ok: false, message: 'Authentication required.' };
    const lead = readJson(KEYS.LEADS, []).find((l) => l.id === leadId);
    if (!lead || !isOwnerOrAdmin(lead.builderId, s)) {
      return { ok: false, message: 'Unauthorized: Lead access denied.' };
    }
    const notes = readJson(KEYS.NOTES, []);
    const entry = {
      id: `note-${Date.now()}`,
      leadId,
      authorId: s.userId,
      note: String(noteText || '').trim(),
      createdAt: new Date().toISOString(),
    };
    notes.unshift(entry);
    writeJson(KEYS.NOTES, notes);
    return { ok: true, entry };
  }

  function addLeadFollowup(leadId, followupDate, summary) {
    const s = requireSession();
    if (!s) return { ok: false, message: 'Authentication required.' };
    const lead = readJson(KEYS.LEADS, []).find((l) => l.id === leadId);
    if (!lead || !isOwnerOrAdmin(lead.builderId, s)) {
      return { ok: false, message: 'Unauthorized: Lead access denied.' };
    }
    const list = readJson(KEYS.FOLLOWUPS, []);
    const entry = {
      id: `fu-${Date.now()}`,
      leadId,
      authorId: s.userId,
      followupDate,
      summary: String(summary || '').trim(),
      createdAt: new Date().toISOString(),
    };
    list.unshift(entry);
    writeJson(KEYS.FOLLOWUPS, list);
    return { ok: true, entry };
  }

  function getLeadDetail(leadId) {
    const s = requireSession();
    if (!s) return null;
    const lead = readJson(KEYS.LEADS, []).find((l) => l.id === leadId);
    if (!lead || !isOwnerOrAdmin(lead.builderId, s)) return null;
    const notes = readJson(KEYS.NOTES, []).filter((n) => n.leadId === leadId);
    const followups = readJson(KEYS.FOLLOWUPS, []).filter((f) => f.leadId === leadId);
    const journeyEvents = readJson(KEYS.EVENTS, []).filter((e) => e.propertyId === lead.propertyId).slice(0, 15);
    return { lead, notes, followups, journeyEvents };
  }

  function listSiteVisits() {
    const s = requireSession();
    if (!s) return [];
    const propIds = new Set(getScopedProperties().map((p) => p.id));
    return readJson(KEYS.VISITS, []).filter(
      (v) => isOwnerOrAdmin(v.builderId, s) || propIds.has(v.propertyId)
    );
  }

  function updateSiteVisitStatus(visitId, nextStatus, builderNote = '') {
    const s = requireSession();
    if (!s) return { ok: false, message: 'Authentication required.' };
    const all = readJson(KEYS.VISITS, []);
    const idx = all.findIndex((v) => v.id === visitId);
    if (idx === -1) return { ok: false, message: 'Site visit not found.' };
    if (!isOwnerOrAdmin(all[idx].builderId, s)) {
      return { ok: false, message: 'Unauthorized: Site visit belongs to another builder.' };
    }
    all[idx].status = nextStatus;
    all[idx].builderNote = builderNote || `Updated to ${nextStatus} by builder`;
    writeJson(KEYS.VISITS, all);
    return { ok: true, visit: all[idx] };
  }

  function exportCsv(kind, opts = {}) {
    const s = requireSession();
    if (!s) return { ok: false, message: 'Authentication required.' };
    if (kind === 'leads') {
      const leads = listLeads();
      return {
        ok: true,
        filename: 'vrahm-leads.csv',
        csv: toCsv(
          ['Lead ID', 'Project', 'Customer', 'Phone', 'Email', 'Status', 'Source', 'Message', 'Created At'],
          leads.map((l) => [l.id, l.projectName, l.customerName, l.customerPhone, l.customerEmail, l.status, l.leadSource, l.enquiryMessage, l.createdAt])
        ),
      };
    }
    if (kind === 'performance') {
      const { propertyRanking } = getDashboardMetrics(opts);
      return {
        ok: true,
        filename: 'vrahm-property-performance.csv',
        csv: toCsv(
          ['Property', 'Locality', 'Status', 'Impressions', 'Detail Views', 'Nav Requests', 'Arrivals', 'Showroom Visits', 'Website Clicks', 'Enquiries', 'Site Visits'],
          propertyRanking.map((r) => [r.projectName, r.locality, r.status, r.impressions, r.detailViews, r.navRequests, r.arrivals, r.showroomVisits, r.websiteClicks, r.enquiries, r.siteVisits])
        ),
      };
    }
    if (kind === 'enquiries') {
      const enqs = portalStore.listEnquiries();
      return {
        ok: true,
        filename: 'vrahm-enquiries.csv',
        csv: toCsv(
          ['Enquiry ID', 'Project', 'Customer', 'Phone', 'Email', 'Type', 'Message', 'Created At'],
          enqs.map((e) => [e.id, e.projectName, e.customerName, e.customerPhone, e.customerEmail, e.enquiryType, e.message, e.createdAt])
        ),
      };
    }
    if (kind === 'visits') {
      const visits = listSiteVisits();
      return {
        ok: true,
        filename: 'vrahm-site-visits.csv',
        csv: toCsv(
          ['Visit ID', 'Project', 'Customer', 'Phone', 'Preferred Date', 'Preferred Time', 'Status', 'Builder Note'],
          visits.map((v) => [v.id, v.projectName, v.customerName, v.contactNumber, v.preferredDate, v.preferredTime, v.status, v.builderNote])
        ),
      };
    }
    return { ok: false, message: 'Unknown export type.' };
  }

  return {
    getDashboardMetrics,
    getProjectAnalytics,
    getLeadPipeline,
    listLeads,
    updateLeadStatus,
    assignLeadRep,
    addLeadNote,
    addLeadFollowup,
    getLeadDetail,
    listSiteVisits,
    updateSiteVisitStatus,
    exportCsv,
  };
}
