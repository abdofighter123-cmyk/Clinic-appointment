/* ==========================================================================
   Al Noor Clinic — appointment demo
   Plain JavaScript. No framework, no build step, no network calls.
   Everything is stored in this browser's localStorage under one key.

   Requirements trace (SRS CS304 v1.3):
     FR-01 patient / receptionist modes      FR-08 all appointments + total count
     FR-02 four doctors and specialties      FR-09 name and phone validation
     FR-03 name, phone, doctor               FR-10 no duplicate doctor/date/time
     FR-04 next available time               FR-11 saved records survive refresh
     FR-05 take next opening or other time   FR-12 empty states
     FR-06 unique appointment number         FR-13 no false success on save failure
     FR-07 phone lookup                      BR-03 past slots never selectable
   ========================================================================== */

(function () {
  'use strict';

  /* ----------------------------- constants ------------------------------ */
  var STORE_KEY = 'alnoor-clinic:v2';
  var OPEN_HOUR = 9;         // first slot 09:00
  var CLOSE_HOUR = 17;       // last slot 16:30
  var SLOT_MINUTES = 30;
  var SCAN_DAYS = 30;        // how far ahead "Next opening" looks
  var AHEAD_DAYS = 60;       // how far ahead the date picker allows

  /* FR-02: the four doctors and specialties, exactly as the SRS lists them. */
  var DOCTORS = [
    { id: 'mona',  name: 'Dr. Mona',  specialty: 'Dentistry' },
    { id: 'omar',  name: 'Dr. Omar',  specialty: 'Pediatrics' },
    { id: 'hala',  name: 'Dr. Hala',  specialty: 'Dermatology' },
    { id: 'reyes', name: 'Dr. Reyes', specialty: 'Family Medicine' }
  ];

  var STATUS_LABEL = { booked: 'Booked', cancelled: 'Cancelled' };

  var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DAYS_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var MONTHS_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December'];

  var SLOTS = buildSlots();

  /* --------------------------- small helpers ---------------------------- */
  function buildSlots() {
    var out = [];
    for (var h = OPEN_HOUR; h < CLOSE_HOUR; h++) {
      out.push(pad(h) + ':00');
      out.push(pad(h) + ':30');
    }
    return out;
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function isoOf(d) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function parseISO(iso) {
    var p = String(iso || '').split('-');
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  }

  function todayISO() { return isoOf(new Date()); }

  function shiftISO(iso, days) {
    var d = parseISO(iso);
    d.setDate(d.getDate() + days);
    return isoOf(d);
  }

  function dayDiff(iso) {
    return Math.round((parseISO(iso) - parseISO(todayISO())) / 86400000);
  }

  function fmtDate(iso) {
    if (!iso) return '';
    var d = parseISO(iso);
    return DOW[d.getDay()] + ', ' + d.getDate() + ' ' + MON[d.getMonth()];
  }

  function fmtLongDate(iso) {
    var d = parseISO(iso);
    return DAYS_FULL[d.getDay()] + ', ' + d.getDate() + ' ' + MONTHS_FULL[d.getMonth()];
  }

  function relativeDay(iso) {
    var diff = dayDiff(iso);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Tomorrow';
    if (diff === -1) return 'Yesterday';
    return fmtDate(iso);
  }

  function fmtTime(slot) {
    var h = Number(slot.slice(0, 2));
    var m = slot.slice(3, 5);
    var suffix = h >= 12 ? 'PM' : 'AM';
    var h12 = h % 12 === 0 ? 12 : h % 12;
    return h12 + ':' + m + ' ' + suffix;
  }

  function slotMinutes(slot) {
    return Number(slot.slice(0, 2)) * 60 + Number(slot.slice(3, 5));
  }

  function nowMinutes() {
    var d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  }

  function normPhone(value) {
    return String(value || '').replace(/[^\d]/g, '');
  }

  /* Keep one canonical form so "+20 101 234 5678" and "01012345678" match. */
  function canonPhone(value) {
    var p = normPhone(value);
    if (p.length === 12 && p.slice(0, 2) === '20') p = '0' + p.slice(2);
    return p;
  }

  function isValidPhone(value) {
    var p = canonPhone(value);
    return p.length >= 8 && p.length <= 15;
  }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function initials(name) {
    var parts = String(name || '').replace(/^Dr\.?\s+/i, '').trim().split(/\s+/);
    return ((parts[0] || '?')[0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
  }

  function plural(n, one, many) {
    return n + ' ' + (n === 1 ? one : many);
  }

  /* ------------------------------ storage ------------------------------- */
  /* store = { appointments: [...], nextSeq: Number }                      */
  var store = { appointments: [], nextSeq: 1 };
  var storageOK = true;

  function probeStorage() {
    try {
      var k = '__alnoor_probe__';
      window.localStorage.setItem(k, '1');
      var ok = window.localStorage.getItem(k) === '1';
      window.localStorage.removeItem(k);
      return ok;
    } catch (err) {
      return false;
    }
  }

  function readStore() {
    var empty = { appointments: [], nextSeq: 1 };
    try {
      var raw = window.localStorage.getItem(STORE_KEY);
      if (!raw) return empty;
      var parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.appointments)) return empty;
      var list = parsed.appointments.filter(function (a) {
        return a && typeof a.no === 'string' && typeof a.date === 'string' &&
          typeof a.time === 'string' && typeof a.doctorId === 'string' &&
          (a.status === 'booked' || a.status === 'cancelled');
      });
      var next = Number(parsed.nextSeq);
      return { appointments: list, nextSeq: next > 0 ? next : list.length + 1 };
    } catch (err) {
      return empty;
    }
  }

  /* FR-13 / NFR-05: only report success when the write really landed. */
  function persist(next) {
    try {
      var raw = JSON.stringify(next);
      window.localStorage.setItem(STORE_KEY, raw);
      var back = window.localStorage.getItem(STORE_KEY);
      if (!back) return false;
      var parsed = JSON.parse(back);
      if (!parsed || !Array.isArray(parsed.appointments)) return false;
      if (parsed.appointments.length !== next.appointments.length) return false;
      return true;
    } catch (err) {
      return false;
    }
  }

  function allocateNumber(list, seq) {
    var n = seq > 0 ? seq : 1;
    for (var guard = 0; guard < 100000; guard++) {
      var no = 'ANC-' + String(n).padStart(4, '0');
      var taken = list.some(function (a) { return a.no === no; });
      n++;
      if (!taken) return { no: no, nextSeq: n };
    }
    return { no: 'ANC-' + Date.now(), nextSeq: n };
  }

  /* ------------------------------ lookups ------------------------------- */
  function findDoctor(id) {
    var found = null;
    DOCTORS.forEach(function (d) { if (d.id === id) found = d; });
    return found;
  }

  function doctorName(id) {
    var d = findDoctor(id);
    return d ? d.name : 'Unknown doctor';
  }

  function isTaken(doctorId, date, slot) {
    return store.appointments.some(function (a) {
      return a.doctorId === doctorId && a.date === date &&
        a.time === slot && a.status === 'booked';
    });
  }

  /* BR-03: anything already in the past is never selectable. */
  function isPastSlot(date, slot) {
    var today = todayISO();
    if (date < today) return true;
    if (date > today) return false;
    return slotMinutes(slot) <= nowMinutes();
  }

  function isFree(doctorId, date, slot) {
    return !isPastSlot(date, slot) && !isTaken(doctorId, date, slot);
  }

  /* FR-04: the earliest free slot for a doctor, scanning forward. */
  function nextOpening(doctorId) {
    if (!doctorId) return null;
    for (var d = 0; d < SCAN_DAYS; d++) {
      var date = shiftISO(todayISO(), d);
      for (var i = 0; i < SLOTS.length; i++) {
        if (isFree(doctorId, date, SLOTS[i])) return { date: date, time: SLOTS[i] };
      }
    }
    return null;
  }

  function byDateThenTime(a, b) {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    return a.time < b.time ? -1 : a.time > b.time ? 1 : 0;
  }

  /* -------------------------------- state -------------------------------- */
  var state = {
    mode: 'patient',
    doctorId: null,
    date: todayISO(),
    chosen: null,               // { date, time }
    otherOpen: false,
    lookup: { phone: '', searched: false },
    reception: { day: 'all', date: todayISO(), doctorId: 'all' }
  };

  var el = {};

  function cacheElements() {
    var ids = ['demo-banner', 'storage-warning', 'storage-warning-text',
      'doctor-options', 'slot-grid', 'slot-hint', 'p-name', 'p-phone', 'p-date',
      'err-name', 'err-phone', 'book-btn', 'booking-form', 'booking-alert',
      'lookup-form', 'lookup-phone', 'mine-results', 'glance-list', 'glance-date',
      'stat-grid', 'day-filter', 'filter-date', 'filter-doctor', 'count-pill',
      'table-wrap', 'clear-all', 'confirm-dialog', 'confirm-title', 'confirm-text',
      'confirm-ok', 'toast', 'quick-days', 'stat-doctors', 'stat-slots',
      'next-opening', 'next-time', 'next-meta', 'take-next', 'toggle-other',
      'other-panel', 'chosen-summary', 'chosen-text', 'chosen-clear', 'slot-conflict'];
    ids.forEach(function (id) {
      el[id.replace(/-([a-z])/g, function (m, c) { return c.toUpperCase(); })] =
        document.getElementById(id);
    });
  }

  /* ------------------------------- render -------------------------------- */
  function renderGlance() {
    var t = todayISO();
    el.glanceDate.textContent = fmtLongDate(t);

    el.glanceList.innerHTML = DOCTORS.map(function (doc) {
      var open = nextOpening(doc.id);
      var badge;
      if (!open) {
        badge = '<span class="glance-next glance-next--full"><em>Next</em><strong>Fully booked</strong></span>';
      } else if (open.date === t) {
        badge = '<span class="glance-next glance-next--free"><em>Next free</em><strong>' +
          fmtTime(open.time) + '</strong></span>';
      } else {
        badge = '<span class="glance-next glance-next--free"><em>Next free</em><strong>' +
          relativeDay(open.date) + ' ' + fmtTime(open.time) + '</strong></span>';
      }
      return '<li class="glance-row">' +
        '<span class="avatar">' + esc(initials(doc.name)) + '</span>' +
        '<div><p class="glance-name">' + esc(doc.name) + '</p>' +
        '<p class="glance-spec">' + esc(doc.specialty) + '</p></div>' +
        badge + '</li>';
    }).join('');

    el.statDoctors.textContent = DOCTORS.length;
    el.statSlots.textContent = SLOTS.length;
  }

  function renderDoctors() {
    el.doctorOptions.innerHTML = DOCTORS.map(function (doc) {
      var selected = state.doctorId === doc.id;
      return '<button type="button" role="radio" aria-checked="' + selected + '"' +
        ' class="doctor-tile' + (selected ? ' is-selected' : '') + '"' +
        ' data-doctor-id="' + doc.id + '">' +
        '<span class="avatar">' + esc(initials(doc.name)) + '</span>' +
        '<span class="dt-body">' +
          '<span class="dt-name">' + esc(doc.name) + '</span>' +
          '<span class="dt-spec">' + esc(doc.specialty) + '</span>' +
        '</span>' +
        '<span class="dt-check" aria-hidden="true"><svg><use href="#i-check"/></svg></span>' +
        '</button>';
    }).join('');
  }

  function renderNextOpening() {
    var doctor = findDoctor(state.doctorId);
    if (!doctor) {
      el.nextTime.textContent = 'Choose a doctor first';
      el.nextMeta.textContent = 'The earliest free time shows here once you pick a doctor.';
      el.takeNext.disabled = true;
      return;
    }
    var open = nextOpening(doctor.id);
    if (!open) {
      el.nextTime.textContent = 'No free time in the next ' + SCAN_DAYS + ' days';
      el.nextMeta.textContent = doctor.name + ' · ' + doctor.specialty +
        '. Try another doctor, or pick a later date under Other times.';
      el.takeNext.disabled = true;
      return;
    }
    el.nextTime.textContent = relativeDay(open.date) + ' · ' + fmtTime(open.time);
    el.nextMeta.textContent = doctor.name + ' · ' + doctor.specialty + ' · ' + fmtDate(open.date);
    el.takeNext.disabled = false;
  }

  function renderSlots() {
    if (el.slotConflict) el.slotConflict.textContent = '';
    var doctor = findDoctor(state.doctorId);
    var date = state.date;
    var free = 0;

    el.slotGrid.innerHTML = SLOTS.map(function (slot) {
      var past = isPastSlot(date, slot);
      var taken = doctor ? isTaken(doctor.id, date, slot) : false;
      var selected = !!state.chosen && state.chosen.date === date &&
        state.chosen.time === slot && !past && !taken;
      var hint = !doctor ? 'choose a doctor first'
        : taken ? 'already booked'
        : past ? 'already passed'
        : 'free';
      var cls = 'slot';
      if (selected) cls += ' is-selected';
      if (taken) cls += ' is-taken';
      if (past) cls += ' is-past';
      if (!past && !taken && doctor) free++;
      return '<button type="button" class="' + cls + '"' +
        ' data-slot="' + slot + '"' +
        ' data-state="' + hint.replace(/\s+/g, '-') + '"' +
        ' aria-pressed="' + selected + '"' +
        ' aria-disabled="' + (past || !doctor) + '"' +
        (past || !doctor ? ' disabled' : '') +
        ' title="' + esc(fmtTime(slot) + ' — ' + hint) + '">' +
        esc(fmtTime(slot)) + '</button>';
    }).join('');

    if (!doctor) {
      el.slotHint.textContent = 'Choose a doctor to see which times are free';
    } else if (free === 0) {
      el.slotHint.textContent = 'Every time is gone for this day';
    } else {
      el.slotHint.textContent = plural(free, 'time', 'times') + ' free on ' + fmtDate(date);
    }
  }

  function syncQuickDays() {
    Array.prototype.forEach.call(el.quickDays.children, function (btn) {
      var offset = Number(btn.getAttribute('data-offset'));
      var active = state.date === shiftISO(todayISO(), offset);
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function renderChosen() {
    if (!state.chosen) {
      el.chosenSummary.hidden = true;
      el.chosenText.textContent = '';
      return;
    }
    var doctor = findDoctor(state.doctorId);
    el.chosenSummary.hidden = false;
    el.chosenText.innerHTML = 'Selected: <strong>' + esc(relativeDay(state.chosen.date)) + ' at ' +
      esc(fmtTime(state.chosen.time)) + '</strong>' +
      (doctor ? ' with ' + esc(doctor.name) + ' (' + esc(doctor.specialty) + ')' : '');
  }

  function emptyState(title, text) {
    return '<div class="empty-state"><strong>' + esc(title) + '</strong><span>' + esc(text) + '</span></div>';
  }

  function apptCard(appt) {
    var doctor = findDoctor(appt.doctorId);
    var d = parseISO(appt.date);
    var cancel = appt.status === 'booked'
      ? '<button type="button" class="link-btn" data-cancel="' + esc(appt.no) + '">Cancel</button>'
      : '<span></span>';
    return '<article class="appt' + (appt.status === 'cancelled' ? ' is-cancelled' : '') + '">' +
      '<div class="appt-date">' +
        '<span class="dow">' + DOW[d.getDay()] + '</span>' +
        '<strong>' + d.getDate() + '</strong>' +
        '<span class="mon">' + MON[d.getMonth()] + '</span>' +
      '</div>' +
      '<div class="appt-body">' +
        '<p class="appt-doctor">' + esc(doctor ? doctor.name : 'Unknown doctor') + '</p>' +
        '<p class="appt-meta">' + esc(doctor ? doctor.specialty : '') + ' · ' +
          esc(fmtTime(appt.time)) + ' · ' + esc(relativeDay(appt.date)) + '</p>' +
        '<p class="appt-no">Appointment no. <strong>' + esc(appt.no) + '</strong></p>' +
      '</div>' +
      '<div class="appt-side">' +
        '<span class="badge badge--' + appt.status + '">' + STATUS_LABEL[appt.status] + '</span>' +
        cancel +
      '</div>' +
    '</article>';
  }

  /* FR-07 + FR-12: phone lookup, and a clear no-results state. */
  function renderMine() {
    var lookup = state.lookup;

    if (!lookup.searched) {
      el.mineResults.innerHTML = emptyState('No lookup yet',
        'Enter the phone number you booked with and your appointments show up here.');
      return;
    }

    var phone = lookup.phone;
    var list = store.appointments.filter(function (a) {
      return a.phone === phone;
    }).sort(byDateThenTime);

    if (!list.length) {
      el.mineResults.innerHTML = emptyState('No appointments for that number',
        'Nothing is booked with ' + phone + ' in this browser. Check the number, or book an appointment.');
      return;
    }

    var name = list[list.length - 1].name;
    el.mineResults.innerHTML =
      '<p class="mine-summary">' + esc(name) + ' · ' + esc(phone) + ' · ' +
        plural(list.length, 'appointment', 'appointments') +
      '</p>' +
      list.map(apptCard).join('');
  }

  function renderStats() {
    var t = todayISO();
    var total = store.appointments.length;
    var booked = store.appointments.filter(function (a) { return a.status === 'booked'; });
    var upcoming = booked.filter(function (a) {
      return a.date > t || (a.date === t && !isPastSlot(a.date, a.time));
    }).length;
    var cancelled = total - booked.length;

    el.statGrid.innerHTML =
      '<div class="stat stat--accent">' +
        '<span class="stat-label">Total appointments</span>' +
        '<strong class="stat-value" id="total-count">' + total + '</strong>' +
        '<span class="stat-foot">saved in this browser</span>' +
      '</div>' +
      '<div class="stat">' +
        '<span class="stat-label">Upcoming</span>' +
        '<strong class="stat-value">' + upcoming + '</strong>' +
        '<span class="stat-foot">booked, from now on</span>' +
      '</div>' +
      '<div class="stat">' +
        '<span class="stat-label">Cancelled</span>' +
        '<strong class="stat-value">' + cancelled + '</strong>' +
        '<span class="stat-foot">slots freed again</span>' +
      '</div>' +
      '<div class="stat">' +
        '<span class="stat-label">Doctors</span>' +
        '<strong class="stat-value">' + DOCTORS.length + '</strong>' +
        '<span class="stat-foot">' + plural(DOCTORS.length, 'specialty', 'specialties') + ' covered</span>' +
      '</div>';
  }

  /* FR-08 + FR-12: every saved appointment, the total count, empty states. */
  function renderReceptionTable() {
    var filter = state.reception;
    var total = store.appointments.length;
    var showDate = filter.day === 'all';

    var rows = store.appointments.filter(function (a) {
      if (showDate) return true;
      return a.date === filter.date;
    }).filter(function (a) {
      return filter.doctorId === 'all' || a.doctorId === filter.doctorId;
    }).sort(byDateThenTime);

    el.countPill.textContent = total === 0
      ? '0 appointments'
      : 'Showing ' + rows.length + ' of ' + plural(total, 'appointment', 'appointments');

    if (total === 0) {
      el.tableWrap.innerHTML = emptyState('No appointments yet',
        'Nothing has been booked in this browser. Book one from the Patient view and it appears here.');
      return;
    }

    if (!rows.length) {
      el.tableWrap.innerHTML = emptyState('No appointments match this filter',
        'Try another day, another doctor, or switch back to All days.');
      return;
    }

    var head = '<tr>' +
      (showDate ? '<th>Date</th>' : '') +
      '<th>No.</th><th>Time</th><th>Patient</th><th>Doctor</th><th>Status</th><th></th>' +
      '</tr>';

    var body = rows.map(function (a) {
      var doctor = findDoctor(a.doctorId);
      var isToday = a.date === todayISO();
      var action = a.status === 'booked'
        ? '<button type="button" class="link-btn" data-cancel="' + esc(a.no) + '">Cancel</button>'
        : '<span class="cell-muted">—</span>';
      return '<tr class="' + (a.status === 'cancelled' ? 'is-cancelled' : '') + '">' +
        (showDate
          ? '<td data-label="Date"><span class="cell-name">' + esc(fmtDate(a.date)) + '</span>' +
            (isToday ? '<span class="today-tag">Today</span>' : '') + '</td>'
          : '') +
        '<td data-label="No."><span class="num-badge">' + esc(a.no) + '</span></td>' +
        '<td data-label="Time"><span class="cell-time">' + esc(fmtTime(a.time)) + '</span></td>' +
        '<td data-label="Patient"><span class="cell-name">' + esc(a.name) + '</span>' +
          '<span class="cell-sub">' + esc(a.phone) + '</span></td>' +
        '<td data-label="Doctor" class="cell-doctor"><span class="cell-name">' +
          esc(doctor ? doctor.name : 'Unknown') + '</span>' +
          '<span class="cell-sub">' + esc(doctor ? doctor.specialty : '') + '</span></td>' +
        '<td data-label="Status"><span class="badge badge--' + a.status + '">' +
          STATUS_LABEL[a.status] + '</span></td>' +
        '<td data-label="Action" class="cell-action">' + action + '</td>' +
      '</tr>';
    }).join('');

    el.tableWrap.innerHTML = '<table class="table"><thead>' + head + '</thead><tbody>' + body + '</tbody></table>';
  }

  function renderReception() {
    renderStats();
    renderReceptionTable();
    Array.prototype.forEach.call(el.dayFilter.children, function (btn) {
      btn.classList.toggle('is-active', btn.getAttribute('data-day') === state.reception.day);
    });
    el.filterDate.value = state.reception.day === 'all' ? '' : state.reception.date;
    el.filterDoctor.value = String(state.reception.doctorId);
  }

  function renderDoctorFilter() {
    el.filterDoctor.innerHTML = '<option value="all">All doctors</option>' +
      DOCTORS.map(function (d) {
        return '<option value="' + d.id + '">' + esc(d.name) + '</option>';
      }).join('');
  }

  function renderAll() {
    renderGlance();
    renderDoctors();
    renderNextOpening();
    renderSlots();
    syncQuickDays();
    renderChosen();
    renderMine();
    renderReception();
  }

  /* -------------------------------- alerts ------------------------------- */
  function showBookingAlert(kind, title, message) {
    var icon = kind === 'success' ? 'i-check' : 'i-alert';
    el.bookingAlert.innerHTML = '<div class="alert alert--' + kind + '">' +
      '<svg class="ico"><use href="#' + icon + '"/></svg>' +
      '<div><strong>' + esc(title) + '</strong><p>' + esc(message) + '</p></div>' +
      '</div>';
  }

  function clearBookingAlert() {
    el.bookingAlert.innerHTML = '';
  }

  function setFieldError(field, message) {
    var box = field === 'name' ? el.errName : el.errPhone;
    var input = field === 'name' ? el.pName : el.pPhone;
    box.textContent = message || '';
    input.classList.toggle('has-error', !!message);
    if (message) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }

  function clearFieldErrors() {
    setFieldError('name', '');
    setFieldError('phone', '');
  }

  var toastTimer = null;
  function toast(message) {
    el.toast.textContent = message;
    el.toast.classList.add('is-visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      el.toast.classList.remove('is-visible');
    }, 3400);
  }

  /* -------------------------------- modal -------------------------------- */
  var confirmResolve = null;

  function askConfirm(opts) {
    return new Promise(function (resolve) {
      confirmResolve = resolve;
      el.confirmTitle.textContent = opts.title;
      el.confirmText.textContent = opts.text;
      el.confirmOk.textContent = opts.confirmLabel || 'Yes, cancel it';
      el.confirmDialog.returnValue = '';
      el.confirmDialog.showModal();
    });
  }

  function wireModal() {
    el.confirmDialog.addEventListener('close', function () {
      var resolve = confirmResolve;
      confirmResolve = null;
      if (!resolve) return;
      resolve(el.confirmDialog.returnValue === 'cancel');
    });
  }

  /* ------------------------------- actions ------------------------------- */
  function pickChosen(date, time) {
    state.chosen = { date: date, time: time };
    state.date = date;
    el.pDate.value = date;
    renderChosen();
    renderSlots();
    syncQuickDays();
  }

  /* FR-09: required name and a valid phone, each with its own message. */
  function validateDetails(name, phone) {
    var problems = [];
    if (!name) {
      problems.push('Enter the patient\'s full name.');
      setFieldError('name', 'Enter the full name.');
    } else if (name.length < 2) {
      problems.push('The name needs at least 2 characters.');
      setFieldError('name', 'At least 2 characters.');
    } else if (!/[A-Za-z\u0600-\u06FF]/.test(name)) {
      problems.push('The name needs at least one letter.');
      setFieldError('name', 'A name needs at least one letter.');
    } else {
      setFieldError('name', '');
    }

    if (!phone) {
      problems.push('Enter a phone number.');
      setFieldError('phone', 'Enter a phone number.');
    } else if (!isValidPhone(phone)) {
      problems.push('A phone number needs 8 to 15 digits, numbers only.');
      setFieldError('phone', '8 to 15 digits, numbers only.');
    } else {
      setFieldError('phone', '');
    }
    return problems;
  }

  /* FR-06 + FR-10 + FR-11 + FR-13 */
  function handleBooking(event) {
    event.preventDefault();
    clearBookingAlert();
    clearFieldErrors();

    if (!storageOK) {
      showBookingAlert('error', 'Nothing can be saved in this browser',
        'This browser is blocking storage, so the appointment was not booked. Allow site data for this page and try again.');
      return;
    }

    var name = el.pName.value.trim().replace(/\s+/g, ' ');
    var phone = canonPhone(el.pPhone.value);
    var doctor = findDoctor(state.doctorId);

    var problems = validateDetails(name, phone);
    if (!doctor) problems.push('Choose a doctor.');
    if (!state.chosen) problems.push('Pick the next opening or choose another time.');

    if (problems.length) {
      showBookingAlert('error', 'Check the form', problems.join(' '));
      return;
    }

    var date = state.chosen.date;
    var time = state.chosen.time;

    if (isPastSlot(date, time)) {
      showBookingAlert('error', 'That time has already passed',
        fmtTime(time) + ' on ' + fmtDate(date) + ' is in the past. Pick a later time.');
      state.chosen = null;
      renderNextOpening();
      renderSlots();
      renderChosen();
      return;
    }

    if (isTaken(doctor.id, date, time)) {
      showBookingAlert('error', 'That time is taken',
        doctor.name + ' already has a patient at ' + fmtTime(time) + ' on ' + fmtDate(date) +
        '. A doctor can only see one patient per slot, so pick another time.');
      state.chosen = null;
      renderNextOpening();
      renderSlots();
      renderChosen();
      return;
    }

    var alloc = allocateNumber(store.appointments, store.nextSeq);
    var appt = {
      no: alloc.no,
      name: name,
      phone: phone,
      doctorId: doctor.id,
      date: date,
      time: time,
      status: 'booked',
      createdAt: new Date().toISOString()
    };
    var next = {
      appointments: store.appointments.concat([appt]),
      nextSeq: alloc.nextSeq
    };

    if (!persist(next)) {
      showBookingAlert('error', 'The appointment was not saved',
        'This browser refused to store the booking, so no appointment was made. Nothing was confirmed. Allow site data for this page and try again.');
      return;
    }

    store = next;
    state.chosen = null;

    showBookingAlert('success', 'Appointment booked · ' + appt.no,
      appt.no + ' — ' + name + ' with ' + doctor.name + ' (' + doctor.specialty + ') at ' +
      fmtTime(time) + ' on ' + fmtLongDate(date) + '. Look it up any time with ' + phone + '.');

    el.pName.value = '';
    el.pPhone.value = '';
    state.lookup = { phone: phone, searched: true };
    el.lookupPhone.value = phone;

    renderAll();
    toast('Booked ' + appt.no + ' · ' + doctor.name + ' · ' + fmtTime(time) + ' ' + fmtDate(date));
  }

  function handleLookup(event) {
    event.preventDefault();
    var raw = el.lookupPhone.value.trim();
    if (!raw) {
      el.mineResults.innerHTML = '<div class="alert alert--error">' +
        '<svg class="ico"><use href="#i-alert"/></svg><div><strong>Enter a phone number</strong>' +
        '<p>Type the number you booked with to see its appointments.</p></div></div>';
      return;
    }
    if (!isValidPhone(raw)) {
      el.mineResults.innerHTML = '<div class="alert alert--error">' +
        '<svg class="ico"><use href="#i-alert"/></svg><div><strong>Check the number</strong>' +
        '<p>A phone number needs 8 to 15 digits, numbers only.</p></div></div>';
      return;
    }
    state.lookup = { phone: canonPhone(raw), searched: true };
    renderMine();
  }

  function cancelAppointment(no) {
    var target = null;
    store.appointments.forEach(function (a) { if (a.no === no) target = a; });
    if (!target || target.status !== 'booked') return;

    var next = {
      appointments: store.appointments.map(function (a) {
        if (a.no !== no) return a;
        var copy = {};
        Object.keys(a).forEach(function (k) { copy[k] = a[k]; });
        copy.status = 'cancelled';
        copy.cancelledAt = new Date().toISOString();
        return copy;
      }),
      nextSeq: store.nextSeq
    };

    if (!persist(next)) {
      toast('Could not save the cancellation. Nothing changed.');
      return;
    }
    store = next;
    renderAll();
    toast('Cancelled. The slot is free again.');
  }

  function promptCancel(no) {
    var target = null;
    store.appointments.forEach(function (a) { if (a.no === no) target = a; });
    if (!target) return;
    askConfirm({
      title: 'Cancel this appointment?',
      text: target.name + ' with ' + doctorName(target.doctorId) + ' at ' +
        fmtTime(target.time) + ' on ' + fmtDate(target.date) + '. The slot goes back to the pool.',
      confirmLabel: 'Yes, cancel it'
    }).then(function (confirmed) {
      if (confirmed) cancelAppointment(no);
    });
  }

  function clearAll() {
    if (!store.appointments.length) {
      toast('There is nothing to clear.');
      return;
    }
    askConfirm({
      title: 'Clear every appointment?',
      text: 'All ' + plural(store.appointments.length, 'appointment', 'appointments') +
        ' saved in this browser are deleted. This cannot be undone.',
      confirmLabel: 'Yes, clear them'
    }).then(function (confirmed) {
      if (!confirmed) return;
      var next = { appointments: [], nextSeq: 1 };
      if (!persist(next)) {
        toast('Could not save the change. Nothing was deleted.');
        return;
      }
      store = next;
      state.chosen = null;
      state.lookup = { phone: '', searched: false };
      el.lookupPhone.value = '';
      clearBookingAlert();
      renderAll();
      toast('All appointments cleared.');
    });
  }

  function setMode(mode) {
    state.mode = mode;
    document.body.setAttribute('data-mode', mode);

    Array.prototype.forEach.call(document.querySelectorAll('.mode-btn'), function (btn) {
      var active = btn.getAttribute('data-mode') === mode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-panel]'), function (panel) {
      panel.hidden = panel.getAttribute('data-panel') !== mode;
    });

    if (mode === 'reception') {
      renderReception();
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }

  /* -------------------------------- events ------------------------------- */
  function wireEvents() {
    Array.prototype.forEach.call(document.querySelectorAll('.mode-btn'), function (btn) {
      btn.addEventListener('click', function () {
        setMode(btn.getAttribute('data-mode'));
      });
    });

    el.doctorOptions.addEventListener('click', function (event) {
      var tile = event.target.closest('[data-doctor-id]');
      if (!tile) return;
      state.doctorId = tile.getAttribute('data-doctor-id');
      state.chosen = null;
      renderDoctors();
      renderNextOpening();
      renderSlots();
      renderChosen();
      clearBookingAlert();
    });

    el.takeNext.addEventListener('click', function () {
      var doctor = findDoctor(state.doctorId);
      if (!doctor) {
        showBookingAlert('error', 'Choose a doctor first',
          'Pick one of the four doctors above, then take the next opening.');
        return;
      }
      var open = nextOpening(doctor.id);
      if (!open) {
        showBookingAlert('error', 'No opening to take',
          doctor.name + ' has no free time in the next ' + SCAN_DAYS +
          ' days. Try another doctor, or pick a later date under Other times.');
        return;
      }
      clearBookingAlert();
      pickChosen(open.date, open.time);
      toast('Next opening selected: ' + fmtTime(open.time) + ' on ' + fmtDate(open.date));
    });

    el.toggleOther.addEventListener('click', function () {
      var open = !state.otherOpen;
      setOtherPanel(open);
    });

    el.slotGrid.addEventListener('click', function (event) {
      var btn = event.target.closest('[data-slot]');
      if (!btn) return;
      var slot = btn.getAttribute('data-slot');

      if (btn.classList.contains('is-taken')) {
        var doctor = findDoctor(state.doctorId);
        clearBookingAlert();
        el.slotConflict.textContent = 'That time is taken. ' +
          (doctor ? doctor.name : 'That doctor') + ' already has a patient at ' + fmtTime(slot) +
          ' on ' + fmtDate(state.date) + '. Pick another time.';
        return;
      }
      if (btn.disabled) {
        showBookingAlert('error', 'That time has already passed',
          fmtTime(slot) + ' on ' + fmtDate(state.date) + ' is in the past, so it cannot be booked.');
        return;
      }

      clearBookingAlert();
      pickChosen(state.date, slot);
    });

    el.pDate.addEventListener('change', function () {
      var value = el.pDate.value;
      if (!value) return;
      var min = todayISO();
      if (value < min) {
        el.pDate.value = min;
        value = min;
        toast('Past dates cannot be booked.');
      }
      state.date = value;
      if (state.chosen && state.chosen.date !== value) state.chosen = null;
      renderSlots();
      renderChosen();
      syncQuickDays();
    });

    el.quickDays.addEventListener('click', function (event) {
      var btn = event.target.closest('[data-offset]');
      if (!btn) return;
      state.date = shiftISO(todayISO(), Number(btn.getAttribute('data-offset')));
      el.pDate.value = state.date;
      if (state.chosen && state.chosen.date !== state.date) state.chosen = null;
      renderSlots();
      renderChosen();
      syncQuickDays();
    });

    el.chosenClear.addEventListener('click', function () {
      state.chosen = null;
      setOtherPanel(true);
      renderChosen();
      renderSlots();
    });

    el.bookingForm.addEventListener('submit', handleBooking);
    el.lookupForm.addEventListener('submit', handleLookup);

    el.mineResults.addEventListener('click', function (event) {
      var btn = event.target.closest('[data-cancel]');
      if (!btn) return;
      promptCancel(btn.getAttribute('data-cancel'));
    });

    el.tableWrap.addEventListener('click', function (event) {
      var btn = event.target.closest('[data-cancel]');
      if (!btn) return;
      promptCancel(btn.getAttribute('data-cancel'));
    });

    el.dayFilter.addEventListener('click', function (event) {
      var btn = event.target.closest('[data-day]');
      if (!btn) return;
      var day = btn.getAttribute('data-day');
      state.reception.day = day;
      if (day === 'today') state.reception.date = todayISO();
      if (day === 'tomorrow') state.reception.date = shiftISO(todayISO(), 1);
      if (day === 'all') state.reception.date = todayISO();
      renderReception();
    });

    el.filterDate.addEventListener('change', function () {
      var value = el.filterDate.value;
      if (!value) {
        state.reception.day = 'all';
      } else {
        state.reception.day = 'date';
        state.reception.date = value;
      }
      renderReception();
    });

    el.filterDoctor.addEventListener('change', function () {
      state.reception.doctorId = el.filterDoctor.value;
      renderReceptionTable();
    });

    el.clearAll.addEventListener('click', clearAll);

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && el.confirmDialog.open) {
        el.confirmDialog.close('keep');
      }
    });
  }

  function setOtherPanel(open) {
    state.otherOpen = open;
    el.otherPanel.hidden = !open;
    el.toggleOther.setAttribute('aria-expanded', open ? 'true' : 'false');
    el.toggleOther.textContent = open ? 'Hide other times' : 'Choose a different time';
    if (open) renderSlots();
  }

  /* --------------------------------- init -------------------------------- */
  function init() {
    cacheElements();
    wireModal();

    storageOK = probeStorage();
    store = readStore();

    var late = nowMinutes() >= CLOSE_HOUR * 60;
    state.date = late ? shiftISO(todayISO(), 1) : todayISO();
    state.reception = { day: 'all', date: todayISO(), doctorId: 'all' };

    el.pDate.min = todayISO();
    el.pDate.max = shiftISO(todayISO(), AHEAD_DAYS);
    el.pDate.value = state.date;
    el.filterDate.max = shiftISO(todayISO(), AHEAD_DAYS);

    renderDoctorFilter();
    renderAll();
    wireEvents();

    if (!storageOK) {
      el.storageWarning.hidden = false;
      el.bookBtn.disabled = true;
      el.bookBtn.title = 'This browser is blocking storage.';
      el.demoBanner.classList.add('demo-banner--warn');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
