(() => {
  'use strict';

  const config = window.MEDITATION_CONFIG;
  if (!config?.SUPABASE_URL || !config?.SUPABASE_ANON_KEY || !window.supabase?.createClient) {
    document.addEventListener('DOMContentLoaded', () => {
      const m = document.getElementById('loginMessage');
      if (m) { m.textContent = 'CRM configuration could not be loaded. Check config.js and the Supabase JS library.'; m.classList.add('error'); }
    });
    return;
  }

  const sb = window.supabase.createClient(config.SUPABASE_URL, config.SUPABASE_ANON_KEY);
  const $ = id => document.getElementById(id);
  const state = {
  user: null,
  profile: null,
  leads: [],
  totalLeads: 0,
  allocations: [],
    allocationLeads: [],
  users: [],
  reviews: [],
  students: [],
    classSchedules: [],
editingClassScheduleId: null,
  activeLeadSegment: 'lead_stage'
};

const pagination = {
  leads: {
    page: 1,
    pageSize: 10
  },
  allocations: {
    page: 1,
    pageSize: 10
  }
};

function getPaginationSlice(rows, key) {
  const config = pagination[key];
  const totalPages = Math.max(1, Math.ceil(rows.length / config.pageSize));

  config.page = Math.min(Math.max(1, config.page), totalPages);

  const start = (config.page - 1) * config.pageSize;

  return {
    rows: rows.slice(start, start + config.pageSize),
    total: rows.length,
    totalPages,
    start: rows.length ? start + 1 : 0,
    end: Math.min(start + config.pageSize, rows.length)
  };
}

function renderPaginationInfo(key, result) {
  const prefix = key === 'leads' ? 'lead' : 'allocation';

  const info = $(`${prefix}PageInfo`);
  const previous = $(`${prefix}PrevPage`);
  const next = $(`${prefix}NextPage`);

  if (info) {
    info.textContent =
      `${result.start}–${result.end} / ${result.total} பதிவுகள் | பக்கம் ${pagination[key].page} / ${result.totalPages}`;
  }

  if (previous) previous.disabled = pagination[key].page <= 1;
  if (next) next.disabled = pagination[key].page >= result.totalPages;
}
  
  const ADMIN = 'admin';
  const SOURCES = {
    instagram_ad:'Instagram Ad', facebook_ad:'Facebook Ad', meta_ad:'Meta Ad',
    referral:'Referral', youtube:'YouTube', google_ads:'Google Ads', others:'Others'
  };
  const STAGES = {
    new_lead:'New lead', contacted:'Contacted', free_class_pending:'Free class pending',
    free_class_attended:'Free class attended', eight_week_interested:'8-week interested',
    follow_up:'Follow-up', lower_payment_class:'Lower-payment class',
    free_group_nurture:'Free group nurture', final_sale_closed:'Final sale closed',
    lost:'Lost', accidental_lead:'Accidental lead'
  };
  const CALL_STATUSES = {
    assigned:'Not called yet', call_completed:'Call completed',
    follow_up_required:'Follow-up required', transferred:'Transferred', not_called:'Not called'
  };
  const REVIEW_STATUSES = {
    excused:'Excused', rescheduled:'Rescheduled', valid_followup:'Valid follow-up',
    unexplained_pending:'Unexplained pending', other:'Other'
  };

  function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, c => ({
      '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
    }[c]));
  }
  function setMessage(id, text, kind='') {
    const el = $(id);
    if (!el) return;
    el.textContent = text || '';
    el.className = `message ${kind}`.trim();
  }
  function showNotice(text) {
    $('notice').textContent = text;
    $('notice').classList.remove('hidden');
  }
  function clearNotice() { $('notice').classList.add('hidden'); $('notice').textContent = ''; }
  function isAdmin() { return state.profile?.role === ADMIN; }
  function isoToday() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  }
  function formatDate(value) {
    if (!value) return '—';
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? esc(value) : d.toLocaleString();
  }
  function localDateTimeToIso(value) {
    if (!value) return null;
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  function whatsappNumber(value) {
    let digits = String(value || '').replace(/\D/g, '');
    if (digits.length === 10) digits = `91${digits}`;
    else if (digits.length === 11 && digits.startsWith('0')) digits = `91${digits.slice(1)}`;
    return digits;
  }


function phoneCallHref(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length === 12
    ? `tel:+${digits}`
    : `tel:${digits}`;
}

  
  function roleUi() {
    document.querySelectorAll('.admin-only').forEach(el => el.classList.toggle('hidden', !isAdmin()));
    $('userBadge').textContent = `${state.profile.display_name} · ${state.profile.role}`;
    $('userBadge').classList.remove('hidden');
    $('logoutBtn').classList.remove('hidden');
    $('welcomeTitle').textContent = isAdmin() ? 'Admin Dashboard' : 'Sales Dashboard';
  }

  async function checkSession() {
    const { data, error } = await sb.auth.getSession();
    if (error) throw error;
    if (!data.session) return showLogin();
    await authorizeUser(data.session.user);
  }

  function showLogin(message='') {
    $('loginPanel').classList.remove('hidden');
    $('appPanel').classList.add('hidden');
    $('userBadge').classList.add('hidden');
    $('logoutBtn').classList.add('hidden');
    if (message) setMessage('loginMessage', message, 'error');
  }

  async function authorizeUser(user) {
    const { data: profile, error } = await sb.from('crm_users')
      .select('id,display_name,role,is_active')
      .eq('id', user.id)
      .maybeSingle();
    if (error) throw error;
    if (!profile || !profile.is_active || !['admin','salesperson'].includes(profile.role)) {
      await sb.auth.signOut();
      showLogin('This account does not have active CRM access. Ask the CRM admin to provision your account.');
      return;
    }
    state.user = user;
    state.profile = profile;
    $('loginPanel').classList.add('hidden');
    $('appPanel').classList.remove('hidden');
    $('workDate').value = isoToday();
    $('allocationDate').value = isoToday();
    roleUi();
    bindTabs();
    await refreshAll();
  }

  async function login(event) {
    event.preventDefault();
    const btn = $('loginForm').querySelector('button[type="submit"]');
    btn.disabled = true;
    btn.textContent = 'Signing in…';
    setMessage('loginMessage','');
    try {
      const { data, error } = await sb.auth.signInWithPassword({
        email: $('loginEmail').value.trim(),
        password: $('loginPassword').value
      });
      if (error) throw error;
      await authorizeUser(data.user);
    } catch (err) {
      setMessage('loginMessage', err.message || 'Sign in failed.', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Sign in';
    }
  }

  async function logout() {
    await sb.auth.signOut();
    state.user = null; state.profile = null;
    showLogin('You have signed out.');
  }


function toggleDashboardSummary(show) {
  const welcome = document.querySelector('#appPanel > .welcome-row');
  const stats = document.querySelector('#appPanel > .stats-grid');
  const pipeline = $('pipelineStageSummary');
  const salespersonPipeline = $('salespersonPipelineSummary');

  welcome?.classList.toggle('hidden', !show);
  stats?.classList.toggle('hidden', !show);
  pipeline?.classList.toggle('hidden', !show || !isAdmin());
  salespersonPipeline?.classList.toggle('hidden', !show || !isAdmin());
}

  
  function bindTabs() {
    // Lead Stage and 8 Week share the same approved lead records and follow-up tools.
    document.querySelectorAll('#leadsModule .tab').forEach(btn => {
      btn.onclick = () => {
        document.querySelectorAll('#leadsModule .tab').forEach(b => b.classList.toggle('active', b === btn));
        document.querySelectorAll('#leadsModule .view').forEach(v => v.classList.toggle('hidden', v.id !== btn.dataset.tab));
        if (btn.dataset.tab === 'callsView') loadAllocations();
        if (btn.dataset.tab === 'reviewView') loadReviews();
      };
    });

   

    function openModuleHome() {
      $('moduleHome').classList.remove('hidden');
      $('leadsModule').classList.add('hidden');
      $('studentsModule').classList.add('hidden');
      $('whatsappReportModule').classList.add('hidden');
      $('classSchedulesModule').classList.add('hidden');
      toggleDashboardSummary(false);
    }

    function openLeadsModule() {
      $('moduleHome').classList.add('hidden');
      $('leadsModule').classList.remove('hidden');
      $('studentsModule').classList.add('hidden');
      $('whatsappReportModule').classList.add('hidden');
      toggleDashboardSummary(true);
      setLeadSegment('lead_stage');
      const leadsTab = document.querySelector('#leadsModule [data-tab="leadsView"]');
      if (leadsTab) leadsTab.click();
    }

    async function openStudentsModule() {
      $('moduleHome').classList.add('hidden');
      $('leadsModule').classList.add('hidden');
      $('studentsModule').classList.remove('hidden');
      $('whatsappReportModule').classList.add('hidden');
      toggleDashboardSummary(false);
      $('studentsView').classList.remove('hidden');
      await loadStudents();
    }

    async function openWhatsappReportModule() {
  if (!isAdmin()) return;

  $('moduleHome').classList.add('hidden');
  $('leadsModule').classList.add('hidden');
  $('studentsModule').classList.add('hidden');
  $('whatsappReportModule').classList.remove('hidden');
  toggleDashboardSummary(false);

  await loadWhatsappBulkReport();
}


    document.querySelectorAll('[data-module]').forEach(btn => {
      btn.onclick = () => {
        if (btn.dataset.module === 'leads') openLeadsModule();
        if (btn.dataset.module === 'students' && isAdmin()) openStudentsModule();
        if (btn.dataset.module === 'whatsapp-report' && isAdmin()) openWhatsappReportModule();
        if (btn.dataset.module === 'class-schedules' && isAdmin()) openClassSchedulesModule();
      };
    });
    document.querySelectorAll('[data-back-dashboard]').forEach(btn => btn.onclick = openModuleHome);

    document.querySelectorAll('[data-lead-segment]').forEach(btn => {
      btn.onclick = () => {
        const segment = btn.dataset.leadSegment;
        if (segment === 'eight_week_joined' && !isAdmin()) return;
        setLeadSegment(segment);
        if (segment === 'eight_week_joined') renderJoinedStudents();
        else document.querySelector('#leadsModule [data-tab="leadsView"]')?.click();
      };
    });

    if (isAdmin()) openModuleHome();
    else openLeadsModule();
  }


async function openClassSchedulesModule() {
  if (!isAdmin()) return;

  $('moduleHome').classList.add('hidden');
  $('leadsModule').classList.add('hidden');
  $('studentsModule').classList.add('hidden');
  $('whatsappReportModule').classList.add('hidden');
  $('classSchedulesModule').classList.remove('hidden');

  toggleDashboardSummary(false);

  await loadClassSchedules();
}
  
  function setLeadSegment(segment) {
    state.activeLeadSegment = segment;
    document.querySelectorAll('[data-lead-segment]').forEach(btn => btn.classList.toggle('active', btn.dataset.leadSegment === segment));
    const joined = segment === 'eight_week_joined';
    const subnav = document.querySelector('.lead-subnav-wrap');
    const leadViews = document.querySelectorAll('#leadsModule > .view');
    subnav?.classList.toggle('hidden', joined);
    leadViews.forEach(view => view.classList.toggle('hidden', joined ? view.id !== 'joinedStudentsView' : view.id === 'joinedStudentsView'));
    const heading = document.querySelector('#leadsView .section-heading h2');
    const description = document.querySelector('#leadsView .section-heading .muted');
    const addButton = $('toggleLeadForm');
    if (heading) heading.textContent = segment === 'eight_week' ? '8 Week Prospects' : 'Lead management';
    if (description) description.textContent = segment === 'eight_week'
      ? 'People who attended the free class and have not joined the 8-week course.'
      : 'Leads who have not attended the free class.';
    if (addButton) addButton.classList.toggle('hidden', segment !== 'lead_stage');
    if (segment !== 'lead_stage') $('leadForm').classList.add('hidden');
    refreshSegmentStageFilters();
    renderLeads();
    fillLeadSelect();
    renderAllocations();
    renderReviews();
  }

  async function refreshAll() {
  clearNotice();

  try {
    await Promise.all([
      loadLeads(),
      loadAllocations(),
      loadUsers()
    ]);

    await loadLeadClassScheduleOptions();

    if (isAdmin()) await loadAdminSalespersonStageSummary();
    await loadReviews();
    if (isAdmin()) await loadStudents();

    renderStats();
  } catch (err) {
    showNotice(`Unable to load CRM data: ${err.message || err}`);
  }
}

  async function loadLeads() {
    
let query = sb.from('crm_leads')
  .select('id,lead_code,full_name,mobile,location,source,source_detail,interested_program,pipeline_stage,tags,group_preference,common_group_status,class_preference,free_class_date,class_schedule_id,free_class_status,course_interest,objection_reason,next_followup_at,assigned_to,created_by,initial_owner_id,created_at,updated_at', { count: 'exact' })
  .order('created_at', { ascending: false }).limit(5000);

       const { data, error, count } = await query;
    if (error) throw error;
    state.leads = data || [];
state.totalLeads = count ?? state.leads.length;

renderLeads();
fillLeadSelect();
renderAllocations();
}

async function loadLeadClassScheduleOptions() {
  const select = $('leadClassSchedule');

  if (!select) return;

  select.innerHTML =
    '<option value="">Select Class Schedule</option>';

  const { data, error } = await sb
    .from('crm_class_schedules')
    .select(`
      id,
      program_name,
      class_date,
      venue_name,
      start_time,
      end_time,
      class_type,
      status
    `)
    .eq('status', 'active')
    .order('class_date', { ascending: true })
    .order('start_time', { ascending: true });

  if (error) {
    select.innerHTML =
      '<option value="">Unable to load schedules</option>';

    throw error;
  }

  (data || []).forEach(item => {
    const date = new Date(`${item.class_date}T00:00:00`)
      .toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: '2-digit'
      });

    const time =
      `${String(item.start_time).slice(0, 5)} - ${String(item.end_time).slice(0, 5)}`;

    const type =
      item.class_type === 'direct' ? 'Direct' : 'Online';

    const option = document.createElement('option');

    option.value = item.id;

    option.textContent =
      `${item.program_name} | ${date} | ${item.venue_name} | ${time} | ${type}`;

    select.appendChild(option);
  });
}
  
  async function loadUsers() {
    if (!isAdmin()) {
      state.users = [state.profile];
      return;
    }
    const { data, error } = await sb.from('crm_users')
      .select('id,display_name,role,is_active')
      .order('display_name');
    if (error) throw error;
    state.users = data || [];
    fillSalespersonSelect();
    fillAssignedSalespersonFilter();
  }

async function loadAdminSalespersonStageSummary() {
  const host = $('salespersonPipelineCounts');
  if (!host || !isAdmin()) return;

  host.innerHTML = '<tr><td colspan="7" class="empty">Loading salesperson summary…</td></tr>';

  try {
    const date = $('workDate').value || isoToday();
    const dateDisplay = $('salespersonSummaryDate');

if (dateDisplay) {
  const [year, month, day] = date.split('-').map(Number);
  const selectedDate = new Date(year, month - 1, day);

  dateDisplay.textContent = ` | Work Date: ${selectedDate.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  })}`;
}
    const pageSize = 1000;
    let from = 0;
    const allocationRows = [];

    // Fetch all non-transferred allocations for selected date.
    while (true) {
      const { data, error } = await sb.from('crm_daily_allocations')
        .select('id,lead_id,salesperson_id,call_status,created_at')
        .eq('work_date', date)
        .neq('call_status', 'transferred')
        .order('created_at', { ascending: true })
        .range(from, from + pageSize - 1);

      if (error) throw error;

      const page = data || [];
      allocationRows.push(...page);

      if (page.length < pageSize) break;
      from += pageSize;
    }

    // Deduplicate active allocations by lead.
    const uniqueAllocations = new Map();

    allocationRows.forEach(allocation => {
      if (allocation.lead_id && !uniqueAllocations.has(allocation.lead_id)) {
        uniqueAllocations.set(allocation.lead_id, allocation);
      }
    });

    const allocations = [...uniqueAllocations.values()];

    if (!allocations.length) {
      host.innerHTML = '<tr><td colspan="7" class="empty">No allocations found for this work date.</td></tr>';
      return;
    }

    // Fetch current pipeline stages in batches.
    const leadIds = [...new Set(allocations.map(a => a.lead_id))];
    const stageByLead = new Map();

    for (let i = 0; i < leadIds.length; i += 500) {
      const batch = leadIds.slice(i, i + 500);

      const { data, error } = await sb.from('crm_leads')
        .select('id,pipeline_stage')
        .in('id', batch);

      if (error) throw error;

      (data || []).forEach(lead => {
        stageByLead.set(lead.id, lead.pipeline_stage);
      });
    }

    // Fetch review records for these allocations only.
    const reviewedAllocationIds = new Set();
    const allocationIds = allocations.map(a => a.id);

    for (let i = 0; i < allocationIds.length; i += 500) {
      const batch = allocationIds.slice(i, i + 500);

      const { data, error } = await sb.from('crm_allocation_reviews')
        .select('allocation_id')
        .in('allocation_id', batch);

      if (error) throw error;

      (data || []).forEach(review => {
        reviewedAllocationIds.add(review.allocation_id);
      });
    }

    const mainStages = [
      'new_lead',
      'free_class_pending',
      'free_class_attended',
      'eight_week_interested'
    ];

    const createCounts = () => ({
      new_lead: 0,
      free_class_pending: 0,
      free_class_attended: 0,
      eight_week_interested: 0,
      others: 0
    });

    const grouped = new Map();

    allocations.forEach(allocation => {
      const salespersonId = allocation.salesperson_id || 'unassigned';

      if (!grouped.has(salespersonId)) {
        grouped.set(salespersonId, {
          allocated: createCounts(),
          completed: createCounts(),
          pending: createCounts()
        });
      }

      const stage = stageByLead.get(allocation.lead_id);
      const stageKey = mainStages.includes(stage) ? stage : 'others';
      const counts = grouped.get(salespersonId);

      // Calls Allocated Today: all active allocations.
      counts.allocated[stageKey]++;

      // Calls Completed: only call_completed.
      if (allocation.call_status === 'call_completed') {
        counts.completed[stageKey]++;
      }

      // Reason Pending: preserve existing Admin calculation.
      if (
        ['assigned', 'not_called'].includes(allocation.call_status) &&
        !reviewedAllocationIds.has(allocation.id)
      ) {
        counts.pending[stageKey]++;
      }
    });

    const userById = new Map(
      state.users.map(user => [user.id, user])
    );

    const rows = [...grouped.entries()].sort((a, b) => {
      const nameA = userById.get(a[0])?.display_name || 'Unknown salesperson';
      const nameB = userById.get(b[0])?.display_name || 'Unknown salesperson';
      return nameA.localeCompare(nameB);
    });

    const descriptions = [
      ['allocated', 'Calls Allocated Today'],
      ['completed', 'Calls Completed'],
      ['pending', 'Reason Pending']
    ];

    host.innerHTML = rows.map(([salespersonId, counts]) => {
      const salesperson = userById.get(salespersonId);
      const name = salesperson?.display_name ||
        (salespersonId === 'unassigned' ? 'Unassigned' : 'Unknown salesperson');

      return descriptions.map(([key, description], index) => {
        const row = counts[key];

        return `
          <tr>
            ${index === 0
              ? `<td rowspan="3">${esc(name)}</td>`
              : ''}
            <td>${description}</td>
            <td>${row.new_lead}</td>
            <td>${row.free_class_pending}</td>
            <td>${row.free_class_attended}</td>
            <td>${row.eight_week_interested}</td>
            <td>${row.others}</td>
          </tr>
        `;
      }).join('');
    }).join('');

  } catch (err) {
    console.error('Salesperson pipeline summary error:', err);
    host.innerHTML = '<tr><td colspan="7" class="empty">Unable to load salesperson summary.</td></tr>';
    showNotice(`Unable to load salesperson pipeline summary: ${err.message || err}`);
  }
}

 
async function loadAllocations() {
  const date = $('workDate').value || isoToday();

  try {
    const { data, error } = await sb.rpc(
      'crm_get_daily_allocation_details',
      { p_work_date: date }
    );

    if (error) throw error;

    const rows = data || [];

    state.allocations = rows.map(row => ({
      id: row.allocation_id,
      work_date: row.work_date,
      lead_id: row.lead_id,
      salesperson_id: row.salesperson_id,
      allocated_by: row.allocated_by,
      call_status: row.call_status,
      call_outcome: row.call_outcome,
      salesperson_note: row.salesperson_note,
      completed_at: row.completed_at,
      created_at: row.created_at
    }));

    state.allocationLeads = rows.map(row => ({
      id: row.lead_id,
      full_name: row.lead_full_name,
      mobile: row.lead_mobile,
      location: row.lead_location,
      class_schedule_id: row.lead_class_schedule_id,
      pipeline_stage: row.lead_pipeline_stage,
      assigned_to: row.lead_assigned_to
    }));

    renderAllocations();
    renderStats();

  } catch (err) {
    console.error('Load allocations error:', err);
    state.allocations = [];
    state.allocationLeads = [];
    renderAllocations();
    renderStats();
    showNotice(`Unable to load daily calls: ${err.message || err}`);
  }
}
 
  async function loadReviews() {
    if (!isAdmin()) return;
    // Reviews are admin-readable only. Allocation list is used to determine rows needing review.
    const { data, error } = await sb.from('crm_allocation_reviews')
      .select('id,allocation_id,review_status,reason,reviewed_by,reviewed_at');
    if (error) throw error;
    state.reviews = data || [];
    renderReviews();
    renderStats();
  }

  function renderStats() {
    $('statLeads').textContent = state.totalLeads;
    renderPipelineStageCounts();
    $('statAllocated').textContent = state.allocations.length;
    $('statCompleted').textContent = state.allocations.filter(a => a.call_status === 'call_completed').length;
  
const reviewedIds = new Set(state.reviews.map(r => r.allocation_id));

$('statReasonPending').textContent = state.allocations.filter(a =>
  ['assigned', 'not_called'].includes(a.call_status) &&
  (!isAdmin() || !reviewedIds.has(a.id))
).length;
  
  }

  function renderPipelineStageCounts() {
    const host = $('pipelineStageCounts');
    if (!host || !isAdmin()) return;
    const counts = new Map();
    Object.keys(STAGES).forEach(stage => counts.set(stage, 0));
    state.leads.forEach(lead => counts.set(lead.pipeline_stage, (counts.get(lead.pipeline_stage) || 0) + 1));
    host.innerHTML = [...counts.entries()].map(([stage, count]) =>
      `<div class="stage-count-card"><span>${esc(STAGES[stage] || stage)}</span><strong>${count}</strong></div>`
    ).join('');
  }

  function formatLeadCode(lead) {
    // The database trigger assigns and permanently stores the monthly sequence.
    // Do not derive this value in the browser: all users must see the same ID.
    return String(lead?.lead_code || 'ID-PENDING').toUpperCase();
  }

  function normalizedMobile(value) {
    let digits = String(value || '').replace(/\D/g, '');
    if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
    return digits;
  }

  function isFreeClassAttended(lead) {
    // An 8-week-interested pipeline stage necessarily belongs to the post-free-class funnel,
    // even when older records do not have free_class_status updated to 'attended'.
    return lead?.free_class_status === 'attended' ||
      lead?.pipeline_stage === 'free_class_attended' ||
      lead?.pipeline_stage === 'eight_week_interested';
  }

  function isJoinedLead(lead) {
    // Preserve the existing Admin-only permission on crm_students.
    // Sales users can only use the existing final-sale pipeline stage.
    if (!isAdmin()) return lead?.pipeline_stage === 'final_sale_closed';
    const mobile = normalizedMobile(lead?.mobile);
    return !!mobile && state.students.some(student => normalizedMobile(student.mobile) === mobile);
  }

 function getSegmentLeads() {
  const eightWeekStages = [
    'free_class_attended',
    'eight_week_interested'
  ];

  if (state.activeLeadSegment === 'eight_week') {
    return state.leads.filter(lead =>
      eightWeekStages.includes(lead.pipeline_stage) &&
      !isJoinedLead(lead)
    );
  }

  return state.leads.filter(lead =>
    !eightWeekStages.includes(lead.pipeline_stage) &&
    !isJoinedLead(lead)
  );
}

function refreshSegmentStageFilters() {
  const available = new Set(
    getSegmentLeads().map(lead => lead.pipeline_stage).filter(Boolean)
  );

  // Salesperson-ku Admin screen-la expected stage list-ai kaattavum.
  const salespersonStages = state.activeLeadSegment === 'eight_week'
    ? ['free_class_attended', 'eight_week_interested']
    : ['new_lead', 'contacted', 'free_class_pending', 'lost', 'accidental_lead'];

  [['stageFilter', 'All stages'], ['dailyCallStageFilter', 'All stages']]
    .forEach(([id, label]) => {
      const select = $(id);
      if (!select) return;

      const previous = select.value;

      // Admin existing dynamic filtering unchanged.
      // Salesperson gets the expected complete stage list.
      const stages = isAdmin()
        ? Object.keys(STAGES).filter(stage => available.has(stage))
        : salespersonStages;

      select.innerHTML =
        `<option value="">${label}</option>` +
        stages.map(stage =>
          `<option value="${esc(stage)}">${esc(STAGES[stage])}</option>`
        ).join('');

      select.value = stages.includes(previous) ? previous : '';
    });
}

  
  function getFilteredLeads() {
    const search = $('leadSearch').value.trim().toLowerCase();
    const stage = $('stageFilter').value;
    return getSegmentLeads().filter(l => {
      const matchSearch = !search || `${formatLeadCode(l)} ${l.full_name} ${l.mobile} ${l.location || ''} ${l.source_detail || ''} ${l.interested_program || ''}`.toLowerCase().includes(search);
      if (!matchSearch || (stage && l.pipeline_stage !== stage)) return false;
      if (!isAdmin()) return true;
      const equals = (id, value) => !$(id)?.value || String(value ?? '') === $(id).value;
      const dateOnly = value => value ? String(value).slice(0, 10) : '';
      const allocationStatus = $('filterAllocationStatus')?.value || '';
      const assignedFilter = $('filterAssignedSalesperson')?.value || '';
      if (allocationStatus === 'allocated' && !l.assigned_to) return false;
      if (allocationStatus === 'not_allocated' && l.assigned_to) return false;
      if (assignedFilter && String(l.assigned_to || '') !== assignedFilter) return false;
      return equals('filterFreeClassDate', dateOnly(l.free_class_date)) &&
        equals('filterLeadSource', l.source) &&
        equals('filterPipelineStage', l.pipeline_stage) &&
        equals('filterClassPreference', l.class_preference) &&
        equals('filterGroupPreference', l.group_preference) &&
        equals('filterCommonGroupStatus', l.common_group_status) &&
        equals('filterFreeClassStatus', l.free_class_status) &&
        equals('filterCourseInterest', l.course_interest) &&
        equals('filterNextFollowupDate', dateOnly(l.next_followup_at));
    });
  }

function renderLeads() {
  const allRows = getFilteredLeads();

  const pageResult = getPaginationSlice(allRows, 'leads');
  const rows = pageResult.rows;

  const countEl = $('leadFilterCount');

  if (countEl) {
    countEl.textContent =
      `Showing ${allRows.length} of ${getSegmentLeads().length} leads in this section`;
  }

  $('leadsBody').innerHTML = rows.length
    ? rows.map(l => {
        const owner = state.users.find(u => u.id === l.assigned_to);

        const allocationText = l.assigned_to
          ? `Allocated to ${esc(owner?.display_name || 'Salesperson')}`
          : 'Not allocated';

        return `<tr>
          <td>
            <div class="lead-title">${esc(l.full_name)}</div>
            <div class="cell-sub">${esc(l.mobile)}</div>
            <div class="lead-code-line">
              <span class="cell-sub">Lead ID: <strong>${esc(formatLeadCode(l))}</strong></span>
              <button class="copy-lead-id" type="button"
                data-copy-lead-id="${esc(l.id)}" title="Copy Lead ID">Copy</button>
            </div>
            <div class="cell-sub">${esc(l.interested_program || '')}</div>
          </td>

          <td>${esc(l.location || '—')}</td>

          <td>
            ${esc(SOURCES[l.source] || l.source)}
            <div class="cell-sub">${esc(l.source_detail || '')}</div>
          </td>

          <td>
            <span class="stage">${esc(STAGES[l.pipeline_stage] || l.pipeline_stage)}</span>
          </td>

          <td>${esc(formatDate(l.next_followup_at))}</td>

          <td>
            ${(l.tags || []).map(t => `<span class="tag">${esc(t)}</span>`).join('') || '—'}
          </td>

          <td><span class="stage">${allocationText}</span></td>

          <td>
            <div class="inline-actions">
              <a class="button button-quiet" href="${esc(phoneCallHref(l.mobile))}">Call</a>

              <button class="button button-quiet" type="button"
                data-lead-whatsapp="${esc(l.id)}">WhatsApp</button>

              <button class="button button-quiet" type="button"
                data-edit-lead="${esc(l.id)}">Edit</button>

              ${isAdmin() && !l.assigned_to
                ? `<button class="button button-quiet" type="button"
                    data-allocate-lead="${esc(l.id)}">Allocate</button>`
                : ''}
            </div>
          </td>
        </tr>`;
      }).join('')
    : '<tr><td colspan="8" class="empty">No leads found for this filter.</td></tr>';

  renderPaginationInfo('leads', pageResult);

  document.querySelectorAll('[data-edit-lead]').forEach(b => {
    b.onclick = () => editLead(b.dataset.editLead);
  });

  document.querySelectorAll('[data-copy-lead-id]').forEach(b => {
    b.onclick = async () => {
      const lead = state.leads.find(item => item.id === b.dataset.copyLeadId);
      if (!lead) return;

      const code = formatLeadCode(lead);

      try {
        await navigator.clipboard.writeText(code);
        showNotice(`Lead ID ${code} copied.`);
      } catch (err) {
        showNotice(`Lead ID: ${code} (clipboard access unavailable; copy it manually).`);
      }
    };
  });

  document.querySelectorAll('[data-lead-whatsapp]').forEach(b => {
    b.onclick = () => openLeadWhatsApp(b.dataset.leadWhatsapp);
  });

  document.querySelectorAll('[data-allocate-lead]').forEach(b => {
    b.onclick = () => {
      $('allocationLead').value = b.dataset.allocateLead;
      document.querySelector('[data-tab="callsView"]').click();
      $('allocationSalesperson').focus();
    };
  });
}

function buildLeadWhatsAppMessage(lead) {
  const template = $('leadMessageTemplate').value;
  const info = $('leadMessageInfo').value.trim();
  const link = $('leadMessageLink').value.trim();
  const name = lead.full_name || 'வணக்கம்';
  const program = lead.interested_program || '8 Week Course';
  const classDate = lead.free_class_date
    ? new Date(lead.free_class_date + 'T00:00:00').toLocaleDateString('en-IN')
    : '';

  const messages = {
    free_invitation:
`Vanakkam ${name}!

Arithuyil Arivom - TrueSelf Mind Gym சார்பாக உங்களை எங்களுடைய Free Introductory Class-க்கு அன்புடன் அழைக்கிறோம்.

இந்த வகுப்பில் உங்கள் ஆழ்மன சக்தியைப் பயன்படுத்தி வாழ்க்கையில் நல்ல மாற்றங்களை உருவாக்குவது பற்றி அறிந்து கொள்ளலாம்.

${info}

உங்கள் வருகையை உறுதி செய்யுங்கள்.
Arithuyil Arivom`,

    free_reminder:
`Vanakkam ${name}!

Arithuyil Arivom Free Class Reminder.

${classDate ? `Class Date: ${classDate}` : ''}
${info}

தயவுசெய்து குறித்த நேரத்திற்கு வகுப்பில் கலந்து கொள்ளுங்கள்.

நன்றி,
Arithuyil Arivom`,

    location:
`Vanakkam ${name}!

Arithuyil Arivom Class Centre Location:

${link || info}

உங்களை வகுப்பில் சந்திப்பதில் மகிழ்ச்சி.
Arithuyil Arivom`,

    class_info:
`Vanakkam ${name}!

Arithuyil Arivom Class Information:

${info}

${link}

மேலும் விவரங்களுக்கு எங்களைத் தொடர்பு கொள்ளலாம்.
Arithuyil Arivom`,

    registration:
`Vanakkam ${name}!

Arithuyil Arivom ${program} Registration Link:

${link}

உங்கள் பதிவை நிறைவு செய்யுங்கள்.
நன்றி!`,

    course:
`Vanakkam ${name}!

Arithuyil Arivom - ${program}

இந்தப் பயிற்சியில் உங்கள் ஆழ்மன சக்தி, தன்னம்பிக்கை மற்றும் வாழ்க்கை முன்னேற்றத்திற்கான பயிற்சிகளை கற்றுக்கொள்ளலாம்.

${info}

மேலும் விவரங்கள்:
${link}

Arithuyil Arivom`,

    followup:
`Vanakkam ${name}!

Arithuyil Arivom-ல் இருந்து தொடர்பு கொள்கிறோம்.

நமது முந்தைய உரையாடல் தொடர்பாக உங்களுடைய கருத்தைத் தெரிந்துகொள்ள விரும்புகிறோம்.

${info}

நன்றி!`,

    offer:
`Vanakkam ${name}!

Arithuyil Arivom Special Offer:

${info}

Avail this offer : 
${link}

இந்த வாய்ப்பைப் பயன்படுத்திக் கொள்ளுங்கள்.
Arithuyil Arivom`,

    custom:
`Vanakkam ${name}!

${info}

${link}

Arithuyil Arivom`
  };

  return messages[template] || messages.followup;
}

function openLeadWhatsApp(id) {
  const lead = state.leads.find(l => l.id === id);
  if (!lead) return;

  const phone = whatsappNumber(lead.mobile);

  if (!phone) {
    showNotice('Invalid lead mobile number.');
    return;
  }

  const message = buildLeadWhatsAppMessage(lead);
  const url = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;

  window.open(url, '_blank', 'noopener,noreferrer');
}



  function fillAssignedSalespersonFilter() {
    const select = $('filterAssignedSalesperson');
    if (!select) return;
    const old = select.value;
    const salespeople = state.users.filter(u => u.role === 'salesperson');
    select.innerHTML = '<option value="">All salespersons</option>' + salespeople
      .map(u => `<option value="${esc(u.id)}">${esc(u.display_name)}</option>`).join('');
    if (salespeople.some(u => u.id === old)) select.value = old;
  }

  function fillLeadSelect() {
    const select = $('allocationLead');
    if (!select) return;
    const old = select.value;
    select.innerHTML = '<option value="">Choose a lead</option>' + getSegmentLeads().map(l =>
      `<option value="${esc(l.id)}">${esc(l.full_name)} · ${esc(l.mobile)}</option>`).join('');
    if (getSegmentLeads().some(l => l.id === old)) select.value = old;
  }
  function fillSalespersonSelect() {
    const select = $('allocationSalesperson');
    if (!select) return;
    select.innerHTML = '<option value="">Choose salesperson</option>' + state.users
      .filter(u => u.role === 'salesperson' && u.is_active)
      .map(u => `<option value="${esc(u.id)}">${esc(u.display_name)}</option>`).join('');
  }

function renderAllocations() {
  const selectedStage = $('dailyCallStageFilter')?.value || '';

  const segmentLeadIds = new Set(
    getSegmentLeads().map(lead => lead.id)
  );

  const allVisibleAllocations = state.allocations.filter(a => {
    const lead = state.allocationLeads.find(l => l.id === a.lead_id);

    if (!lead || !segmentLeadIds.has(lead.id)) return false;

    return !selectedStage || lead.pipeline_stage === selectedStage;
  });
  
  const pageResult = getPaginationSlice(allVisibleAllocations, 'allocations');
  const visibleAllocations = pageResult.rows;

  $('allocationsBody').innerHTML = visibleAllocations.length
    ? visibleAllocations.map(a => {
        const lead = state.allocationLeads.find(l => l.id === a.lead_id);
        const person = state.users.find(u => u.id === a.salesperson_id);

        const canEditLead = lead &&
          state.leads.some(l => l.id === lead.id);

        const statusOptions = Object.entries(CALL_STATUSES)
          .map(([k, v]) =>
            `<option value="${k}" ${a.call_status === k ? 'selected' : ''}>${esc(v)}</option>`
          ).join('');


const scheduleOptions = $('leadClassSchedule')
  ? Array.from($('leadClassSchedule').options)
      .filter(option => option.value)
      .map(option => `
        <option value="${esc(option.value)}"
          ${lead?.class_schedule_id === option.value ? 'selected' : ''}>
          ${esc(option.textContent)}
        </option>
      `).join('')
  : '';

      
        return `<tr>
          <td>
            <div class="lead-title">${esc(lead?.full_name || 'Lead unavailable')}</div>
            <div class="cell-sub">${esc(lead?.mobile || '')}</div>

            <div class="inline-actions allocation-lead-actions">
              ${lead ? `
                <a class="button button-quiet"
                  href="${esc(phoneCallHref(lead.mobile))}">Call</a>

                <a class="button button-quiet"
                  href="https://wa.me/${esc(whatsappNumber(lead.mobile))}"
                  target="_blank" rel="noopener noreferrer">WhatsApp</a>

                ${canEditLead ? `
                  <button class="button button-quiet" type="button"
                    data-edit-allocation-lead="${esc(lead.id)}">Edit lead</button>
                ` : ''}

                ${isAdmin() ? `
                  <button class="button button-quiet" type="button"
                    data-allocate-from-call="${esc(lead.id)}">Allocate</button>
                ` : ''}
              ` : ''}
            </div>
          </td>

          <td>
            <span class="stage">
              ${esc(STAGES[lead?.pipeline_stage] || lead?.pipeline_stage || 'Unknown')}
            </span>
          </td>

          <td>
            ${esc(person?.display_name ||
              (a.salesperson_id === state.user.id
                ? state.profile.display_name
                : 'Salesperson'))}
          </td>

          <td>
            ${isAdmin()
              ? `<span class="stage">${esc(CALL_STATUSES[a.call_status] || a.call_status)}</span>`
              : `<select class="small-select"
                  data-call-status="${esc(a.id)}">${statusOptions}</select>`
            }
          </td>

          <td>
            ${isAdmin()
              ? `${esc(a.call_outcome || '')}
                 <div class="cell-sub">${esc(a.salesperson_note || '')}</div>`
              : `
                <input class="small-input"
                  data-call-outcome="${esc(a.id)}"
                  value="${esc(a.call_outcome || '')}"
                  placeholder="Outcome">

                <input class="small-input"
                  data-call-note="${esc(a.id)}"
                  value="${esc(a.salesperson_note || '')}"
                  placeholder="Note">

                <input class="small-input"
                  data-lead-name="${esc(a.id)}"
                  value="${esc(lead?.full_name || '')}"
                  placeholder="Lead Name">

                <input class="small-input"
                  data-lead-location="${esc(a.id)}"
                  value="${esc(lead?.location || '')}"
                  placeholder="Location">

                <select class="small-select"
                  data-lead-schedule="${esc(a.id)}">
                  <option value="">Select Class Schedule</option>
                  ${scheduleOptions}
                </select>
              `
            }
          </td>
         
          <td>
            ${isAdmin()
              ? (['assigned', 'not_called'].includes(a.call_status)
                  ? `<button class="button button-quiet" type="button"
                      data-review-allocation="${esc(a.id)}">Review</button>`
                  : '—')
              : `<button class="button button-primary" type="button"
                  data-save-allocation="${esc(a.id)}">Save status</button>`
            }
          </td>
        </tr>`;
      }).join('')
    : '<tr><td colspan="6" class="empty">No calls allocated for this date and stage.</td></tr>';

  renderPaginationInfo('allocations', pageResult);

  document.querySelectorAll('[data-edit-allocation-lead]').forEach(b => {
    b.onclick = () => {
      document.querySelector('[data-tab="leadsView"]').click();
      editLead(b.dataset.editAllocationLead);
    };
  });

  document.querySelectorAll('[data-allocate-from-call]').forEach(b => {
    b.onclick = () => {
      $('allocationLead').value = b.dataset.allocateFromCall;
  
      $('allocationDate').value = $('workDate').value || isoToday();
      $('allocationForm').classList.remove('hidden');
      $('allocationSalesperson').focus();
      $('allocationForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
    };
  });

  document.querySelectorAll('[data-save-allocation]').forEach(b => {
    b.onclick = () => saveAllocation(b.dataset.saveAllocation);
  });

  document.querySelectorAll('[data-review-allocation]').forEach(b => {
    b.onclick = () => {
      document.querySelector('[data-tab="reviewView"]').click();

      const select = document.querySelector(
        `[data-review-status="${CSS.escape(b.dataset.reviewAllocation)}"]`
      );

      if (select) select.focus();
    };
  });
}
  
  function renderReviews() {
    if (!isAdmin()) return;
    const reviewByAllocation = new Map(state.reviews.map(r => [r.allocation_id, r]));
    const needsReview = state.allocations.filter(a => ['assigned','not_called'].includes(a.call_status) && getSegmentLeads().some(lead => lead.id === a.lead_id));
    $('reviewsBody').innerHTML = needsReview.length ? needsReview.map(a => {
      const lead = state.allocationLeads.find(l => l.id === a.lead_id);
      const person = state.users.find(u => u.id === a.salesperson_id);
      const review = reviewByAllocation.get(a.id);
      return `<tr>
        <td>${esc(person?.display_name || 'Salesperson')}</td>
        <td><div class="lead-title">${esc(lead?.full_name || 'Lead unavailable')}</div><div class="cell-sub">${esc(lead?.mobile || '')}</div></td>
        <td><span class="stage">${esc(CALL_STATUSES[a.call_status] || a.call_status)}</span></td>
        <td><select class="small-select" data-review-status="${esc(a.id)}">${Object.entries(REVIEW_STATUSES).map(([k,v]) => `<option value="${k}" ${review?.review_status===k?'selected':''}>${esc(v)}</option>`).join('')}</select></td>
        <td><input class="small-input" data-review-reason="${esc(a.id)}" value="${esc(review?.reason || '')}" placeholder="Required reason"></td>
        <td><button class="button button-primary" type="button" data-save-review="${esc(a.id)}">Save review</button></td>
      </tr>`;
    }).join('') : '<tr><td colspan="6" class="empty">No uncompleted calls currently need review for this date.</td></tr>';
    document.querySelectorAll('[data-save-review]').forEach(b => b.onclick = () => saveReview(b.dataset.saveReview));
  }

  function resetLeadForm() {
    $('leadForm').reset();
    $('leadId').value = '';
    $('leadStage').value = 'new_lead';
    $('leadForm').classList.add('hidden');
    setMessage('leadFormMessage','');
  }
  function editLead(id) {
    const l = state.leads.find(x => x.id === id);
    if (!l) return;
    $('leadForm').classList.remove('hidden');
    $('leadId').value = l.id;
    $('leadName').value = l.full_name || '';
    $('leadLocation').value = l.location || '';
    $('leadMobile').value = l.mobile || '';
    $('leadSource').value = l.source || 'others';
    $('leadSourceDetail').value = l.source_detail || '';
    $('leadProgram').value = l.interested_program || '';
    $('leadStage').value = l.pipeline_stage || 'new_lead';
    $('leadClassPreference').value = l.class_preference || 'undecided';
    $('leadGroupPreference').value = l.group_preference || 'undecided';
    $('leadGroupStatus').value = l.common_group_status || 'not_discussed';
    $('leadFreeClassDate').value = l.free_class_date || '';
    const scheduleSelect = $('leadClassSchedule');

if (scheduleSelect) {
  scheduleSelect.value = l.class_schedule_id || '';

  // Previously selected schedule inactive ஆக இருந்தால்
  // அதன் விவரத்தையும் Edit Form-ல் காட்டவும்.
  if (l.class_schedule_id && !scheduleSelect.value) {
    const oldOption = document.createElement('option');

    oldOption.value = l.class_schedule_id;
    oldOption.textContent =
      'Previously selected schedule (inactive)';

    scheduleSelect.appendChild(oldOption);
    scheduleSelect.value = l.class_schedule_id;
  }
}
    $('leadFreeClassStatus').value = l.free_class_status || 'not_scheduled';
    $('leadInterest').value = l.course_interest || 'undecided';
    $('leadNextFollowup').value = l.next_followup_at ? new Date(l.next_followup_at).toISOString().slice(0,16) : '';
    $('leadTags').value = (l.tags || []).join(', ');
    $('leadReason').value = l.objection_reason || '';
    $('leadForm').scrollIntoView({behavior:'smooth',block:'start'});
  }


async function saveLead(event) {
  event.preventDefault();

  const btn = $('leadForm').querySelector('button[type="submit"]');
  btn.disabled = true;
  setMessage('leadFormMessage', 'Saving…');

  try {
    const leadId = $('leadId').value;

    const payload = {
      full_name: $('leadName').value.trim(),
      location: $('leadLocation').value.trim() || null,
      mobile: $('leadMobile').value.trim(),
      source: $('leadSource').value,
      source_detail: $('leadSourceDetail').value.trim() || null,
      interested_program: $('leadProgram').value.trim() || null,
      pipeline_stage: $('leadStage').value,
      tags: $('leadTags').value.split(',').map(x => x.trim()).filter(Boolean),
      group_preference: $('leadGroupPreference').value,
      common_group_status: $('leadGroupStatus').value,
      class_preference: $('leadClassPreference').value,
      free_class_date: $('leadFreeClassDate').value || null,
      class_schedule_id: $('leadClassSchedule')?.value || null,
      free_class_status: $('leadFreeClassStatus').value,
      course_interest: $('leadInterest').value,
      objection_reason: $('leadReason').value.trim() || null,
      next_followup_at: localDateTimeToIso($('leadNextFollowup').value)
    };

    // Validate selected schedule BEFORE saving the lead.
    if (payload.class_schedule_id) {
      const { data: schedule, error: scheduleError } = await sb
        .from('crm_class_schedules')
        .select('id, class_date, class_type, status')
        .eq('id', payload.class_schedule_id)
        .maybeSingle();

      if (scheduleError) throw scheduleError;

      if (!schedule || schedule.status !== 'active') {
        throw new Error(
          'Selected class schedule is inactive. Please select an active schedule or clear it.'
        );
      }

      payload.free_class_date = schedule.class_date;
      payload.class_preference = schedule.class_type;
    }

    if (leadId) {
      const { error } = await sb.rpc('crm_update_lead_with_class_schedule', {
        p_lead_id: leadId,
        p_full_name: payload.full_name,
        p_location: payload.location,
        p_mobile: payload.mobile,
        p_source: payload.source,
        p_source_detail: payload.source_detail,
        p_interested_program: payload.interested_program,
        p_pipeline_stage: payload.pipeline_stage,
        p_tags: payload.tags,
        p_group_preference: payload.group_preference,
        p_common_group_status: payload.common_group_status,
        p_class_preference: payload.class_preference,
        p_free_class_date: payload.free_class_date,
        p_free_class_status: payload.free_class_status,
        p_course_interest: payload.course_interest,
        p_objection_reason: payload.objection_reason,
        p_next_followup_at: payload.next_followup_at,
        p_class_schedule_id: payload.class_schedule_id
      });

      if (error) throw error;

    } else {
      const insertPayload = {
        ...payload,
        created_by: state.user.id,
        assigned_to: isAdmin() ? null : state.user.id,
        initial_owner_id: isAdmin() ? null : state.user.id
      };

      const { error } = await sb
        .from('crm_leads')
        .insert(insertPayload);

      if (error) throw error;
    }

    resetLeadForm();
    await loadLeads();
    await loadAllocations();
    renderStats();

    setMessage('leadFormMessage', 'Lead saved.', 'success');

  } catch (err) {
    console.error('Lead save error:', err);

    if (err.code === '23505') {
      setMessage(
        'leadFormMessage',
        'This mobile number is already registered. Please search for the existing lead.',
        'error'
      );
    } else {
      setMessage(
        'leadFormMessage',
        err.message || 'Unable to save lead.',
        'error'
      );
    }

  } finally {
    btn.disabled = false;
  }
}

  
  function exportLeadsCsv() {
    const rows = getFilteredLeads();
    if (!rows.length) { showNotice('No leads to export for the current filter.'); return; }
    const headers = ['Lead ID','Name','Mobile','Location','Lead Source','Source Details','Interested Program','Pipeline Stage','Assigned Salesperson','Allocation Status','Group Preference','Common Group Status','Class Preference','Free Class Date','Free Class Status','Course Interest','Next Follow-up','Tags','Notes','Created At'];
    const cell = value => `"${String(value ?? '').replace(/"/g, '""')}"`;
    const csv = [headers, ...rows.map(l => {
      const owner = state.users.find(u => u.id === l.assigned_to);
      return [formatLeadCode(l),l.full_name,l.mobile,l.location,SOURCES[l.source] || l.source,l.source_detail,l.interested_program,STAGES[l.pipeline_stage] || l.pipeline_stage,owner?.display_name || '',l.assigned_to ? 'Allocated' : 'Not allocated',l.group_preference,l.common_group_status,l.class_preference,l.free_class_date,l.free_class_status,l.course_interest,l.next_followup_at,(l.tags || []).join('; '),l.objection_reason,l.created_at];
    })].map(row => row.map(cell).join(',')).join('\r\n');
    const blob = new Blob(['\uFEFF', csv], {type:'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `arithuyil-crm-leads-${isoToday()}.csv`;
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    showNotice(`Exported ${rows.length} lead(s).`);
  }

  
async function saveAllocation(id) {
  const btn = document.querySelector(
    `[data-save-allocation="${CSS.escape(id)}"]`
  );

  if (btn) btn.disabled = true;

  try {
    const status = document.querySelector(
      `[data-call-status="${CSS.escape(id)}"]`
    )?.value;

    const outcome = document.querySelector(
      `[data-call-outcome="${CSS.escape(id)}"]`
    )?.value || null;

    const note = document.querySelector(
      `[data-call-note="${CSS.escape(id)}"]`
    )?.value || null;

    const leadName = document.querySelector(
      `[data-lead-name="${CSS.escape(id)}"]`
    )?.value?.trim() || null;

    const leadLocation = document.querySelector(
      `[data-lead-location="${CSS.escape(id)}"]`
    )?.value?.trim() || null;

    const classScheduleId = document.querySelector(
      `[data-lead-schedule="${CSS.escape(id)}"]`
    )?.value || null;

    if (!leadName) {
      throw new Error('Lead name cannot be empty.');
    }

    const { error } = await sb.rpc(
      'crm_update_daily_allocation',
      {
        p_allocation_id: id,
        p_call_status: status,
        p_call_outcome: outcome,
        p_salesperson_note: note,
        p_lead_name: leadName,
        p_lead_location: leadLocation,
        p_class_schedule_id: classScheduleId
      }
    );

    if (error) throw error;

    await loadLeads();
    await loadAllocations();

    renderStats();

    showNotice('Call details and lead profile saved.');

  } catch (err) {
    showNotice(
      `Could not save call details: ${err.message || err}`
    );
  } finally {
    if (btn) btn.disabled = false;
  }
}

  
  async function createAllocation(event) {
    event.preventDefault();
    const btn = $('allocationForm').querySelector('button[type="submit"]');
    btn.disabled = true;
    setMessage('allocationMessage','Allocating…');
    try {
      const { error } = await sb.rpc('crm_create_daily_allocation', {
        p_work_date: $('allocationDate').value,
        p_lead_id: $('allocationLead').value,
        p_salesperson_id: $('allocationSalesperson').value
      });
      if (error) throw error;
      setMessage('allocationMessage','Call allocated.','success');
      await loadAllocations();
      renderStats();
    } catch (err) {
      setMessage('allocationMessage',err.message || 'Allocation failed.','error');
    } finally { btn.disabled = false; }
  }

  async function saveReview(id) {
    const btn = document.querySelector(`[data-save-review="${CSS.escape(id)}"]`);
    if (btn) btn.disabled = true;
    try {
      const reviewStatus = document.querySelector(`[data-review-status="${CSS.escape(id)}"]`).value;
      const reason = document.querySelector(`[data-review-reason="${CSS.escape(id)}"]`).value.trim();
      const { error } = await sb.rpc('crm_review_daily_allocation', {
        p_allocation_id: id,
        p_review_status: reviewStatus,
        p_reason: reason
      });
      if (error) throw error;
      await loadReviews();
      renderStats();
      showNotice('Admin review saved.');
    } catch (err) {
      showNotice(`Could not save review: ${err.message || err}`);
    } finally { if (btn) btn.disabled = false; }
  }


  function renderJoinedStudents() {
    const body = $('joinedStudentsBody');
    if (!body) return;
    if (!isAdmin()) {
      body.innerHTML = '<tr><td colspan="6" class="empty">Student records are available to Admin only.</td></tr>';
      return;
    }
    const search = ($('joinedStudentSearch')?.value || '').trim().toLowerCase();
    const rows = state.students.filter(student =>
      !search || `${student.student_name || ''} ${student.mobile || ''} ${student.reference || ''} ${student.batch_no || ''}`.toLowerCase().includes(search)
    );
    body.innerHTML = rows.length ? rows.map(student => `<tr>
      <td><div class="lead-title">${esc(student.student_name)}</div></td>
      <td>${esc(student.mobile)}</td>
      <td>${esc(student.batch_no || '—')}</td>
      <td>${esc(student.reference || '—')}</td>
      <td><span class="stage">${esc(studentCourseLabel(student.eight_week_course))}</span></td>
      <td>${esc(studentDate(student.created_at) || '—')}</td>
    </tr>`).join('') : '<tr><td colspan="6" class="empty">No joined students found.</td></tr>';
  }

  // ==============================
  // STUDENT MANAGEMENT
  // Admin-only module
  // ==============================

  const STUDENT_COURSES = {
    eight_week_course: '8 Week Course',
    advance_l1: 'Advance L1',
    advance_l2: 'Advance L2',
    money_class: 'Money Class',
    raajayoga_dheekshai: 'Raajayoga Dheekshai'
  };

  function studentDate(value) {
    return value ? String(value).slice(0, 10) : '';
  }

  function studentCourseLabel(value) {
    return value === 'completed' ? 'Completed' : 'Not Completed';
  }


function studentDobMatch(dob, mode) {
  if (!mode) return true;

  // DOB illatha students DOB filters-la vara koodathu
  if (!dob) return false;

  const parts = String(dob).slice(0, 10).split('-').map(Number);
  const month = parts[1];
  const day = parts[2];

  if (!month || !day) return false;

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  if (mode === 'month') {
    return month === (now.getMonth() + 1);
  }

  if (mode === 'upcoming') {
    const end = new Date(today);
    end.setDate(end.getDate() + 30);

    for (let year = today.getFullYear(); year <= end.getFullYear(); year++) {
      const birthday = new Date(year, month - 1, day);

      if (birthday >= today && birthday <= end) {
        return true;
      }
    }

    return false;
  }

  return true;
}

  
  async function loadStudents() {
    if (!isAdmin()) return;

    const { data, error } = await sb.from('crm_students')
      .select(`
        id,student_name,mobile,reference,batch_no,dob,
        marriage_anniversary,advance_l1,advance_l2,
        money_class,raajayoga_dheekshai,eight_week_course,
        assigned_to,created_at,updated_at
      `)
      .order('student_name', { ascending: true })
      .limit(5000);

    if (error) {
      showNotice(`Unable to load students: ${error.message}`);
      return;
    }

    state.students = data || [];
    fillStudentFilters();
    renderStudents();
    renderStudentStats();
    renderLeads();
    renderJoinedStudents();
  }

  function fillStudentFilters() {
    const batchSelect = $('studentBatchFilter');
    const salespersonSelect = $('studentSalespersonFilter');
    const editAssigned = $('studentEditAssigned');

    if (batchSelect) {
      const old = batchSelect.value;
      const batches = [...new Set(state.students.map(s => s.batch_no).filter(Boolean))]
        .sort((a, b) => String(a).localeCompare(String(b), undefined, {numeric:true}));

      batchSelect.innerHTML =
        '<option value="">All batches</option>' +
        batches.map(b => `<option value="${esc(b)}">${esc(b)}</option>`).join('');

      batchSelect.value = batches.includes(old) ? old : '';
    }

    const salespeople = state.users.filter(u =>
      u.role === 'salesperson' && u.is_active
    );

    if (salespersonSelect) {
      const old = salespersonSelect.value;
      salespersonSelect.innerHTML =
        '<option value="">All salespersons</option>' +
        salespeople.map(u =>
          `<option value="${esc(u.id)}">${esc(u.display_name)}</option>`
        ).join('');
      salespersonSelect.value = salespeople.some(u => u.id === old) ? old : '';
    }

    if (editAssigned) {
      const old = editAssigned.value;
      editAssigned.innerHTML =
        '<option value="">Not Allocated</option>' +
        salespeople.map(u =>
          `<option value="${esc(u.id)}">${esc(u.display_name)}</option>`
        ).join('');
      editAssigned.value = old;
    }
  }

  function getFilteredStudents() {
    const search = $('studentSearch')?.value.trim().toLowerCase() || '';
    const batch = $('studentBatchFilter')?.value || '';
    const dobMode = $('studentDobFilter')?.value || '';
    const course = $('studentCourseFilter')?.value || '';
    const courseStatus = $('studentCourseStatus')?.value || '';
    const salesperson = $('studentSalespersonFilter')?.value || '';

        const filtered = state.students.filter(s => {
      const searchMatch = !search ||
        `${s.student_name} ${s.mobile} ${s.reference || ''}`.toLowerCase().includes(search);

      if (!searchMatch) return false;
      if (batch && s.batch_no !== batch) return false;
      if (dobMode && !studentDobMatch(s.dob, dobMode)) return false;
      if (salesperson && s.assigned_to !== salesperson) return false;

      if (course && courseStatus && s[course] !== courseStatus) return false;

      return true;
        });

    // DOB filter selected-na birthday date order-la sort
    if (dobMode === 'month' || dobMode === 'upcoming') {
      filtered.sort((a, b) => {
        const getDay = s => {
          if (!s.dob) return 9999;

          const parts = String(s.dob).slice(0, 10).split('-').map(Number);
          return parts[1] * 100 + parts[2];
        };

        return getDay(a) - getDay(b);
      });
    }

    return filtered;
  }
  function renderStudentStats() {
    const students = state.students;
    $('studentTotal').textContent = students.length;
    $('studentEightWeek').textContent =
      students.filter(s => s.eight_week_course === 'completed').length;
    $('studentUpcomingDob').textContent =
      students.filter(s => studentDobMatch(s.dob, 'upcoming')).length;
    $('studentNotAllocated').textContent =
      students.filter(s => !s.assigned_to).length;
  }

  function renderStudents() {
    if (!isAdmin()) return;

    const rows = getFilteredStudents();

const countEl = $('studentFilterCount');
if (countEl) {
  countEl.textContent =
    `Showing ${rows.length} of ${state.students.length} total students`;
}
    
    $('studentsBody').innerHTML = rows.length ? rows.map(s => {
      const owner = state.users.find(u => u.id === s.assigned_to);

      const status = field =>
        `<span class="student-status ${s[field] === 'completed' ? 'is-completed' : 'is-pending'}">${studentCourseLabel(s[field])}</span>`;

      return `<tr>
        <td>
          <div class="lead-title">${esc(s.student_name)}</div>
          <div class="cell-sub">${esc(s.mobile)}</div>
          <div class="cell-sub">${esc(s.reference || '')}</div>
        </td>
        <td>${esc(s.batch_no)}</td>
        <td>${esc(s.dob || '—')}</td>
        <td>${status('eight_week_course')}</td>
        <td>${status('advance_l1')}</td>
        <td>${status('advance_l2')}</td>
        <td>${status('money_class')}</td>
        <td>${status('raajayoga_dheekshai')}</td>
        <td>${esc(owner?.display_name || 'Not allocated')}</td>
        <td>
          <div class="inline-actions">
            <a class="button button-quiet"
               href="${esc(phoneCallHref(s.mobile))}">Call</a>
            <button class="button button-quiet" type="button"
              data-student-whatsapp="${esc(s.id)}">WhatsApp</button>
            <button class="button button-quiet" type="button"
              data-edit-student="${esc(s.id)}">Edit</button>
          </div>
        </td>
      </tr>`;
    }).join('') :
      '<tr><td colspan="10" class="empty">No students found for these filters.</td></tr>';

    document.querySelectorAll('[data-edit-student]').forEach(btn => {
      btn.onclick = () => editStudent(btn.dataset.editStudent);
    });

    document.querySelectorAll('[data-student-whatsapp]').forEach(btn => {
      btn.onclick = () => openStudentWhatsApp(btn.dataset.studentWhatsapp);
    });
  }

  function editStudent(id) {
    const s = state.students.find(x => x.id === id);
    if (!s) return;

    $('studentEditId').value = s.id;
    $('studentEditName').value = s.student_name || '';
    $('studentEditMobile').value = s.mobile || '';
    $('studentEditBatch').value = s.batch_no || '';
    $('studentEditReference').value = s.reference || '';
    $('studentEditDob').value = studentDate(s.dob);
    $('studentEditAnniversary').value = studentDate(s.marriage_anniversary);

    $('studentEditEightWeek').value = s.eight_week_course || 'not_completed';
    $('studentEditAdvanceL1').value = s.advance_l1 || 'not_completed';
    $('studentEditAdvanceL2').value = s.advance_l2 || 'not_completed';
    $('studentEditMoney').value = s.money_class || 'not_completed';
    $('studentEditRaajayoga').value = s.raajayoga_dheekshai || 'not_completed';

    fillStudentFilters();
    $('studentEditAssigned').value = s.assigned_to || '';

$('studentEditPanel').querySelector('.section-heading h2').textContent = 'Edit Student';
    
    $('studentEditPanel').classList.remove('hidden');
    setMessage('studentEditMessage', '');
    $('studentEditPanel').scrollIntoView({behavior:'smooth', block:'start'});
  }

  
async function saveStudent(event) {
  event.preventDefault();

  if (!isAdmin()) {
    showNotice('Only Admin can add or edit student records.');
    return;
  }

  const btn = $('studentEditForm').querySelector('button[type="submit"]');
  btn.disabled = true;
  setMessage('studentEditMessage', 'Saving student...');

  try {
    const id = $('studentEditId').value.trim();

    const payload = {
      student_name: $('studentEditName').value.trim(),
      mobile: $('studentEditMobile').value.trim(),
      batch_no: $('studentEditBatch').value.trim(),
      reference: $('studentEditReference').value.trim() || null,
      dob: $('studentEditDob').value || null,
      marriage_anniversary: $('studentEditAnniversary').value || null,
      eight_week_course: $('studentEditEightWeek').value,
      advance_l1: $('studentEditAdvanceL1').value,
      advance_l2: $('studentEditAdvanceL2').value,
      money_class: $('studentEditMoney').value,
      raajayoga_dheekshai: $('studentEditRaajayoga').value,
      assigned_to: $('studentEditAssigned').value || null,
      updated_at: new Date().toISOString()
    };

    let error;

    if (id) {
      // Existing student: UPDATE
      ({ error } = await sb.from('crm_students')
        .update(payload)
        .eq('id', id));
    } else {
      // New student: INSERT
      ({ error } = await sb.from('crm_students')
        .insert(payload));
    }

    if (error) throw error;

    const message = id
      ? 'Student updated successfully.'
      : 'New student added successfully.';

    setMessage('studentEditMessage', message, 'success');

    $('studentEditForm').reset();
    $('studentEditId').value = '';
    $('studentEditPanel').classList.add('hidden');

    await loadStudents();
    showNotice(message);

  } catch (err) {
    setMessage(
      'studentEditMessage',
      err.message || 'Unable to save student.',
      'error'
    );
  } finally {
    btn.disabled = false;
  }
}

  
  function buildStudentMessage(student) {
    const info = $('studentMessageInfo').value.trim();
    const link = $('studentMessageLink').value.trim();
    const template = $('studentMessageTemplate').value;
    const name = student.student_name || 'Student';

    const messages = {
      location:
        `Vanakkam ${name},\n\nArithuyil Arivom centre location:\n${link || info}\n\nThank you.`,
      class:
        `Vanakkam ${name},\n\nClass information:\n${info}\n\nThank you.\nArithuyil Arivom`,
      link:
        `Vanakkam ${name},\n\nPlease find the link below:\n${link}\n\nThank you.`,
      birthday:
        ` இனிய பிறந்தநாள் வாழ்த்துக்கள் ${name}! உங்கள் வாழ்க்கை மகிழ்ச்சியும் நலமும் நிறைந்ததாக அமைய வாழ்த்துகள்.\n\nArithuyil Arivom`,
      reminder:
        `Vanakkam ${name},\n\nFriendly reminder about your upcoming class:\n${info}\n\nPlease be on time.\nArithuyil Arivom`,
      completion:
        `Vanakkam ${name},\n\nCongratulations on completing your course! Wishing you continued growth and success.\n\nArithuyil Arivom`
    };

    return messages[template] || messages.class;
  }

  function openStudentWhatsApp(id) {
    const student = state.students.find(s => s.id === id);
    if (!student) return;

    const phone = whatsappNumber(student.mobile);
    if (!phone) {
      showNotice('Invalid student mobile number.');
      return;
    }

    const message = buildStudentMessage(student);
    const url = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  async function loadWhatsappBulkReport() {
  const body = $('whatsappReportBody');

  if (!isAdmin()) return;

  body.innerHTML = '<tr><td colspan="10">Loading report...</td></tr>';

  const { data, error } = await sb.rpc('crm_whatsapp_bulk_report');

  if (error) {
    body.innerHTML = `<tr><td colspan="10">Error: ${esc(error.message)}</td></tr>`;
    return;
  }

  if (!data || data.length === 0) {
    body.innerHTML = '<tr><td colspan="10">No campaign records found.</td></tr>';
    return;
  }

  body.innerHTML = data.map(row => `
    <tr>
      <td>${esc(row.campaign_name)}</td>
      <td>${esc(row.campaign_status)}</td>
      <td>${Number(row.total || 0)}</td>
      <td>${Number(row.pending || 0)}</td>
      <td>${Number(row.sending || 0)}</td>
      <td>${Number(row.sent || 0)}</td>
      <td>${Number(row.delivered || 0)}</td>
      <td>${Number(row.read || 0)}</td>
      <td>${Number(row.failed || 0)}</td>
      <td>${Number(row.skipped || 0)}</td>
    </tr>
  `).join('');
}

// ======================================
// CLASS SCHEDULE MANAGEMENT
// ======================================


async function loadClassSchedules() {
  const body = $('classScheduleTableBody');
  if (!body || !isAdmin()) return;

  body.innerHTML = `
    <tr><td colspan="7" class="empty">Loading schedules...</td></tr>
  `;

  try {
    const queryPromise = sb
      .from('crm_class_schedules')
      .select('*')
      .order('class_date', { ascending: true })
      .order('start_time', { ascending: true });

    const timeoutPromise = new Promise((_, reject) => {
      setTimeout(() => reject(
        new Error('Schedule loading timed out. Please refresh and try again.')
      ), 15000);
    });

    const { data, error } = await Promise.race([
      queryPromise,
      timeoutPromise
    ]);

    if (error) throw error;

    state.classSchedules = data || [];
    renderClassSchedules();

  } catch (error) {
    console.error('Class schedule loading error:', error);

    body.innerHTML = `
      <tr>
        <td colspan="7" class="empty">
          Unable to load schedules: ${esc(error.message || error)}
        </td>
      </tr>
    `;
  }
}

  
function renderClassSchedules() {
  const body = $('classScheduleTableBody');
  if (!body) return;

  if (!state.classSchedules.length) {
    body.innerHTML = `
      <tr><td colspan="7" class="empty">No class schedules found.</td></tr>
    `;
    return;
  }

  body.innerHTML = state.classSchedules.map(item => {
    const date = item.class_date
      ? new Date(`${item.class_date}T00:00:00`).toLocaleDateString('en-IN')
      : '—';

    const time = `${String(item.start_time || '').slice(0, 5)} - ${String(item.end_time || '').slice(0, 5)}`;

    return `
      <tr>
        <td>
          <strong>${esc(item.program_name)}</strong>
        </td>
        <td>${esc(date)}</td>
        <td>
          ${esc(item.venue_name)}
          <div class="cell-sub">${esc(item.venue_location || '')}</div>
        </td>
        <td>${esc(time)}</td>
        <td>${esc(item.class_type)}</td>
        <td>${esc(item.status)}</td>
        <td>
          <div class="inline-actions">
            <button type="button"
              class="button button-quiet"
              data-edit-schedule="${esc(item.id)}">
              Edit
            </button>

            <button type="button"
              class="button button-quiet"
              data-toggle-schedule="${esc(item.id)}">
              ${item.status === 'active' ? 'Deactivate' : 'Activate'}
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

async function saveClassSchedule(event) {
  event.preventDefault();

  if (!isAdmin()) {
    showNotice('Only Admin can manage class schedules.');
    return;
  }

  const form = $('classScheduleForm');
  const button = form.querySelector('button[type="submit"]');

  const programName = $('scheduleProgramName').value.trim();
  const classDate = $('scheduleDate').value;
  const venueName = $('scheduleVenue').value.trim();
  const venueLocation = $('scheduleLocation').value.trim();
  const startTime = $('scheduleStartTime').value;
  const endTime = $('scheduleEndTime').value;
  const classType = $('scheduleClassType').value;

  if (!programName || !classDate || !venueName || !startTime || !endTime) {
    setMessage('classScheduleMessage', 'Please fill all required fields.', 'error');
    return;
  }

  if (endTime <= startTime) {
    setMessage('classScheduleMessage', 'End time must be after start time.', 'error');
    return;
  }

  const payload = {
    program_name: programName,
    class_date: classDate,
    venue_name: venueName,
    venue_location: venueLocation || null,
    start_time: startTime,
    end_time: endTime,
    class_type: classType,
    updated_at: new Date().toISOString()
  };

  button.disabled = true;

  try {
    let result;

    if (state.editingClassScheduleId) {
      result = await sb
        .from('crm_class_schedules')
        .update(payload)
        .eq('id', state.editingClassScheduleId);
    } else {
      payload.created_by = state.user.id;

      result = await sb
        .from('crm_class_schedules')
        .insert(payload);
    }

    if (result.error) throw result.error;

    setMessage(
      'classScheduleMessage',
      state.editingClassScheduleId
        ? 'Class schedule updated successfully.'
        : 'Class schedule saved successfully.',
      'success'
    );

    form.reset();
    state.editingClassScheduleId = null;
    button.textContent = 'Save Class';

    await loadClassSchedules();

  } catch (error) {
    setMessage(
      'classScheduleMessage',
      error.message || 'Unable to save class schedule.',
      'error'
    );
  } finally {
    button.disabled = false;
  }
}

function editClassSchedule(id) {
  const item = state.classSchedules.find(row => row.id === id);
  if (!item || !isAdmin()) return;

  state.editingClassScheduleId = id;

  $('scheduleProgramName').value = item.program_name || '';
  $('scheduleDate').value = item.class_date || '';
  $('scheduleVenue').value = item.venue_name || '';
  $('scheduleLocation').value = item.venue_location || '';
  $('scheduleStartTime').value = String(item.start_time || '').slice(0, 5);
  $('scheduleEndTime').value = String(item.end_time || '').slice(0, 5);
  $('scheduleClassType').value = item.class_type || 'direct';

  $('classScheduleForm').querySelector('button[type="submit"]').textContent =
    'Update Class';

  $('classScheduleForm').scrollIntoView({
    behavior: 'smooth',
    block: 'start'
  });
}

async function toggleClassSchedule(id) {
  if (!isAdmin()) return;

  const item = state.classSchedules.find(row => row.id === id);
  if (!item) return;

  const newStatus = item.status === 'active' ? 'inactive' : 'active';

  if (!confirm(`Change this class status to ${newStatus}?`)) return;

  const { error } = await sb
    .from('crm_class_schedules')
    .update({
      status: newStatus,
      updated_at: new Date().toISOString()
    })
    .eq('id', id);

  if (error) {
    showNotice(error.message);
    return;
  }

  await loadClassSchedules();
}
  
  function bindEvents() {
    $('loginForm').addEventListener('submit', login);
    $('logoutBtn').addEventListener('click', logout);
    $('refreshWhatsappReport')?.addEventListener('click', loadWhatsappBulkReport);
    $('leadForm').addEventListener('submit', saveLead);
// Lead pagination
$('leadPageSize')?.addEventListener('change', () => {
  pagination.leads.pageSize = Number($('leadPageSize').value);
  pagination.leads.page = 1;
  renderLeads();
});

$('leadPrevPage')?.addEventListener('click', () => {
  pagination.leads.page--;
  renderLeads();
});

$('leadNextPage')?.addEventListener('click', () => {
  pagination.leads.page++;
  renderLeads();
});

// Daily Calls pagination
$('allocationPageSize')?.addEventListener('change', () => {
  pagination.allocations.pageSize = Number($('allocationPageSize').value);
  pagination.allocations.page = 1;
  renderAllocations();
});

$('allocationPrevPage')?.addEventListener('click', () => {
  pagination.allocations.page--;
  renderAllocations();
});

$('allocationNextPage')?.addEventListener('click', () => {
  pagination.allocations.page++;
  renderAllocations();
});
    $('classScheduleForm')?.addEventListener('submit', saveClassSchedule);

$('classScheduleTableBody')?.addEventListener('click', event => {
  const editButton = event.target.closest('[data-edit-schedule]');
  const toggleButton = event.target.closest('[data-toggle-schedule]');

  if (editButton) {
    editClassSchedule(editButton.dataset.editSchedule);
  }

  if (toggleButton) {
    toggleClassSchedule(toggleButton.dataset.toggleSchedule);
  }
});

$('classScheduleForm')?.addEventListener('reset', () => {
  state.editingClassScheduleId = null;

  const button = $('classScheduleForm').querySelector('button[type="submit"]');
  if (button) button.textContent = 'Save Class';
});
    
    $('leadStageMainTab')?.addEventListener('click', () => {
      $('leadStageMainTab').classList.add('active');
      $('leadForm').classList.add('hidden');
    });
    $('toggleLeadForm').addEventListener('click', () => {
      $('leadForm').classList.toggle('hidden');
      if (!$('leadForm').classList.contains('hidden')) $('leadName').focus();
    });
    $('toggleLeadFilters')?.addEventListener('click', () => {
      const filters = $('adminLeadFilters');
      if (!filters) return;
      const willOpen = filters.classList.contains('filter-collapsed');
      filters.classList.toggle('filter-collapsed', !willOpen);
      $('toggleLeadFilters').setAttribute('aria-expanded', String(willOpen));
      if (willOpen) filters.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    $('cancelLeadForm').addEventListener('click', resetLeadForm);
    $('leadSearch').addEventListener('input', () => {
  pagination.leads.page = 1;
  renderLeads();
});
    $('stageFilter').addEventListener('change', () => {
      if ($('filterPipelineStage')) $('filterPipelineStage').value = $('stageFilter').value;
     pagination.leads.page = 1;
      renderLeads();
    });
    ['filterFreeClassDate','filterLeadSource','filterPipelineStage','filterClassPreference','filterGroupPreference','filterCommonGroupStatus','filterFreeClassStatus','filterCourseInterest','filterNextFollowupDate','filterAllocationStatus','filterAssignedSalesperson'].forEach(id => {
      $(id)?.addEventListener('change', () => {
        if (id === 'filterPipelineStage') $('stageFilter').value = $('filterPipelineStage').value;
       pagination.leads.page = 1;
        renderLeads();
      });
    });
    $('clearLeadFilters')?.addEventListener('click', () => {
      ['filterFreeClassDate','filterLeadSource','filterPipelineStage','filterClassPreference','filterGroupPreference','filterCommonGroupStatus','filterFreeClassStatus','filterCourseInterest','filterNextFollowupDate','filterAllocationStatus','filterAssignedSalesperson'].forEach(id => { if ($(id)) $(id).value = ''; });
      $('stageFilter').value = '';
    pagination.leads.page = 1;
      renderLeads();
    });
    $('refreshLeads').addEventListener('click', async () => { try { await loadLeads(); renderStats(); } catch(e) { showNotice(e.message); } });
    $('exportLeads').addEventListener('click', exportLeadsCsv);
    $('joinedStudentSearch')?.addEventListener('input', renderJoinedStudents);
    $('refreshJoinedStudents')?.addEventListener('click', loadStudents);
    $('dailyCallStageFilter')?.addEventListener('change', () => {
  pagination.allocations.page = 1;
  renderAllocations();
});
    $('workDate').addEventListener('change', async () => {
      $('allocationDate').value = $('workDate').value;
      try {
  await loadAllocations();
  if (isAdmin()) {
    await loadAdminSalespersonStageSummary();
    await loadReviews();
  }
  renderStats();
} catch(e) {
  showNotice(e.message);
}
    });
    $('allocationDate').addEventListener('change', () => $('workDate').value = $('allocationDate').value);
    $('allocationForm').addEventListener('submit', createAllocation);
    $('refreshReviews').addEventListener('click', async () => { try { await loadAllocations(); await loadReviews(); } catch(e) { showNotice(e.message); } });

    
    // Students module event listeners

    
$('toggleStudentForm')?.addEventListener('click', () => {
  if (!isAdmin()) {
    showNotice('Only Admin can add student records.');
    return;
  }

  $('studentEditForm').reset();
  $('studentEditId').value = '';
  $('studentEditPanel').querySelector('.section-heading h2').textContent = 'Add New Student';

  setMessage('studentEditMessage', '');
  $('studentEditPanel').classList.remove('hidden');
  $('studentEditPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  $('studentEditName').focus();
});

    
    $('studentEditForm')?.addEventListener('submit', saveStudent);

    $('cancelStudentEdit')?.addEventListener('click', () => {
      $('studentEditPanel').classList.add('hidden');
      $('studentEditForm').reset();
    });

    $('refreshStudents')?.addEventListener('click', loadStudents);

    [
      'studentSearch',
      'studentBatchFilter',
      'studentDobFilter',
      'studentCourseFilter',
      'studentCourseStatus',
      'studentSalespersonFilter'
    ].forEach(id => {
      $(id)?.addEventListener('input', renderStudents);
      $(id)?.addEventListener('change', renderStudents);
    });

    $('clearStudentFilters')?.addEventListener('click', () => {
      [
        'studentSearch',
        'studentBatchFilter',
        'studentDobFilter',
        'studentCourseFilter',
        'studentCourseStatus',
        'studentSalespersonFilter'
      ].forEach(id => {
        if ($(id)) $(id).value = '';
      });
      renderStudents();
    });

  
  }

  document.addEventListener('DOMContentLoaded', async () => {
    bindEvents();
    try { await checkSession(); }
    catch (err) { showLogin(err.message || 'Unable to check CRM session.'); }
  });

  sb.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') showLogin();
  });
})();
