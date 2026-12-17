/* ==========================================================================
   Al Noor Clinic — appointment demo
   Plain JavaScript. No framework, no build step, no network calls.
   Everything is stored in this browser's localStorage under one key.
   ========================================================================== */

(function () {
  'use strict';

  /* ----------------------------- constants ------------------------------ */
  var STORE_KEY = 'alnoor-clinic:v1';
  var OPEN_HOUR = 9;    // first slot 09:00
  var CLOSE_HOUR = 17;  // last slot 16:30
  var SLOT_MINUTES = 30;
  var SLOT_COUNT = 16;

  var STATUS_LABEL = {
    booked: 'Booked',
    completed: 'Completed',
    cancelled: 'Cancelled'
  };

  var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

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
    var days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    var months = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
      'August', 'September', 'October', 'November', 'December'];
    return days[d.getDay()] + ', ' + d.getDate() + ' ' + months[d.getMonth()];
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

  function isValidPhone(value) {
    var p = normPhone(value);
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
  var db = null;
  var storageWorks = true;

  function seedData() {
    var t = todayISO();
    var stamp = new Date().toISOString();

    var doctors = [
      { id: 1, name: 'Dr. Ahmed Samy', specialty: 'Internal medicine', phone: '01000000001' },
      { id: 2, name: 'Dr. Mona Abdullah', specialty: 'Pediatrics', phone: '01000000002' },
      { id: 3, name: 'Dr. Khaled Fathy', specialty: 'Dentistry', phone: '01000000003' }
    ];

    var patients = [
      { id: 1, name: 'Mohamed Ali', phone: '01111111111', gender: 'Male', age: 34, notes: '' },
      { id: 2, name: 'Sara Hassan', phone: '01111111112', gender: 'Female', age: 27, notes: 'Penicillin allergy' },
      { id: 3, name: 'Youssef Ibrahim', phone: '01111111113', gender: 'Male', age: 8, notes: '' },
      { id: 4, name: 'Nour Mahmoud', phone: '01111111114', gender: 'Female', age: 45, notes: '' },
      { id: 5, name: 'Hala Samir', phone: '01111111115', gender: 'Female', age: 52, notes: 'High blood pressure' }
    ];

    var rows = [
      [1, 1, 0, '09:00', 'booked', 'Annual check-up'],
      [2, 2, 0, '10:00', 'booked', 'Cough and fever'],
      [1, 3, 0, '11:30', 'completed', ''],
      [3, 5, 0, '15:00', 'booked', 'Teeth cleaning'],
      [1, 4, 1, '09:30', 'booked', ''],
      [3, 1, 1, '12:00', 'booked', ''],
      [2, 4, 2, '10:30', 'booked', ''],
      [2, 1, -1, '10:00', 'cancelled', '']
    ];

    var appointments = rows.map(function (r, i) {
      return {
        id: i + 1,
        doctorId: r[0],
        patientId: r[1],
        date: shiftISO(t, r[2]),
        time: r[3],
        status: r[4],
        notes: r[5],
        createdAt: stamp
      };
    });

    return {
      version: 1,
      doctors: doctors,
      patients: patients,
      appointments: appointments,
      counters: { doctor: 4, patient: 6, appointment: appointments.length + 1 }
    };
  }

  function readStore() {
    try {
      var raw = window.localStorage.getItem(STORE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.doctors) || !Array.isArray(parsed.patients) ||
          !Array.isArray(parsed.appointments)) {
        return null;
      }
      if (!parsed.counters) parsed.counters = { doctor: 1, patient: 1, appointment: 1 };
      return parsed;
    } catch (err) {
      storageWorks = false;
      return null;
    }
  }

  function save() {
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify(db));
      return true;
    } catch (err) {
      storageWorks = false;
      toast('This browser blocked storage, so the booking is only kept on this page.');
      return false;
    }
  }

  function nextId(kind) {
    var id = db.counters[kind] || 1;
    db.counters[kind] = id + 1;
    return id;
  }

  /* ------------------------------ lookups ------------------------------- */
  function findDoctor(id) {
    var found = null;
    db.doctors.forEach(function (d) { if (d.id === Number(id)) found = d; });
    return found;
  }

  function findPatient(id) {
    var found = null;
    db.patients.forEach(function (p) { if (p.id === Number(id)) found = p; });
    return found;
  }

  function findPatientByPhone(phone) {
    var target = normPhone(phone);
    var found = null;
    db.patients.forEach(function (p) {
      if (!found && normPhone(p.phone) === target && target) found = p;
    });
    return found;
  }

  function findAppointment(id) {
    var found = null;
    db.appointments.forEach(function (a) { if (a.id === Number(id)) found = a; });
    return found;
  }

  function isTaken(doctorId, date, slot) {
    return db.appointments.some(function (a) {
      return a.doctorId === Number(doctorId) && a.date === date &&
        a.time === slot && a.status === 'booked';
    });
  }

  function isPastSlot(date, slot) {
    if (date < todayISO()) return true;
    if (date > todayISO()) return false;
    return slotMinutes(slot) <= nowMinutes();
  }

  function nextFreeSlot(doctorId, date) {
    for (var i = 0; i < SLOTS.length; i++) {
      var slot = SLOTS[i];
      if (isPastSlot(date, slot)) continue;
      if (isTaken(doctorId, date, slot)) continue;
      return slot;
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
    slot: null,
    lookup: { phone: '', searched: false },
    reception: { day: 'today', date: todayISO(), doctorId: 'all' }
  };

  var el = {};

  function cacheElements() {
    var ids = ['doctor-options', 'slot-grid', 'slot-hint', 'p-name', 'p-phone', 'p-date',
      'p-notes', 'book-btn', 'booking-form', 'booking-alert', 'lookup-form',
      'lookup-phone', 'mine-results', 'glance-list', 'glance-date', 'stat-grid',
      'day-filter', 'filter-date', 'filter-doctor', 'count-pill', 'table-wrap',
      'reset-demo', 'confirm-dialog', 'confirm-title', 'confirm-text', 'confirm-ok',
      'toast', 'quick-days', 'stat-doctors', 'stat-slots'];
    ids.forEach(function (id) {
      el[id.replace(/-([a-z])/g, function (m, c) { return c.toUpperCase(); })] =
        document.getElementById(id);
    });
  }

  /* ------------------------------- render -------------------------------- */
  function renderGlance() {
    var t = todayISO();
    el.glanceDate.textContent = fmtLongDate(t);

    el.glanceList.innerHTML = db.doctors.map(function (doc) {
      var next = nextFreeSlot(doc.id, t);
      var badge;
      if (next) {
        badge = '<span class="glance-next glance-next--free"><em>Next free</em><strong>' +
          fmtTime(next) + '</strong></span>';
      } else {
        var later = nextFreeSlot(doc.id, shiftISO(t, 1));
        badge = later
          ? '<span class="glance-next glance-next--free"><em>Next free</em><strong>Tomorrow ' +
            fmtTime(later) + '</strong></span>'
          : '<span class="glance-next glance-next--full"><em>Today</em><strong>Fully booked</strong></span>';
      }
      return '<li class="glance-row">' +
        '<span class="avatar">' + esc(initials(doc.name)) + '</span>' +
        '<div><p class="glance-name">' + esc(doc.name) + '</p>' +
        '<p class="glance-spec">' + esc(doc.specialty) + '</p></div>' +
        badge + '</li>';
    }).join('');

    el.statDoctors.textContent = db.doctors.length;
    el.statSlots.textContent = SLOTS.length;
  }

  function renderDoctors() {
    el.doctorOptions.innerHTML = db.doctors.map(function (doc) {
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

  function renderSlots() {
    var doctor = findDoctor(state.doctorId);
    var date = state.date;
    var free = 0;

    el.slotGrid.innerHTML = SLOTS.map(function (slot) {
      var past = isPastSlot(date, slot);
      var taken = doctor ? isTaken(doctor.id, date, slot) : false;
      var selected = state.slot === slot && !past && !taken;
      var label = fmtTime(slot);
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
        ' title="' + esc(label + ' — ' + hint) + '">' +
        esc(label) + '</button>';
    }).join('');

    if (!doctor) {
      el.slotHint.textContent = 'Choose a doctor to see which times are free';
    } else if (free === 0) {
      el.slotHint.textContent = 'Every time is gone for this day';
    } else {
      el.slotHint.textContent = plural(free, 'time', 'times') + ' free with ' +
        doctor.name.replace(/^Dr\.?\s+/, 'Dr ');
    }
  }

  function syncQuickDays() {
    Array.prototype.forEach.call(el.quickDays.children, function (btn) {
      var offset = Number(btn.getAttribute('data-offset'));
      btn.classList.toggle('is-active', state.date === shiftISO(todayISO(), offset));
      btn.setAttribute('aria-pressed', state.date === shiftISO(todayISO(), offset) ? 'true' : 'false');
    });
  }

  function emptyState(title, text) {
    return '<div class="empty-state"><strong>' + esc(title) + '</strong><span>' + esc(text) + '</span></div>';
  }

  function apptCard(appt) {
    var doctor = findDoctor(appt.doctorId);
    var d = parseISO(appt.date);
    var cancel = appt.status === 'booked'
      ? '<button type="button" class="link-btn" data-cancel="' + appt.id + '">Cancel</button>'
      : '<span></span>';
    return '<article class="appt">' +
      '<div class="appt-date">' +
        '<span class="dow">' + DOW[d.getDay()] + '</span>' +
        '<strong>' + d.getDate() + '</strong>' +
        '<span class="mon">' + MON[d.getMonth()] + '</span>' +
      '</div>' +
      '<div class="appt-body">' +
        '<p class="appt-doctor">' + esc(doctor ? doctor.name : 'Doctor removed') + '</p>' +
        '<p class="appt-meta">' + esc(doctor ? doctor.specialty : '') + ' · ' +
          fmtTime(appt.time) + ' · ' + esc(relativeDay(appt.date)) + '</p>' +
        (appt.notes ? '<p class="appt-note">' + esc(appt.notes) + '</p>' : '') +
      '</div>' +
      '<div class="appt-side">' +
        '<span class="badge badge--' + appt.status + '">' + STATUS_LABEL[appt.status] + '</span>' +
        cancel +
      '</div>' +
    '</article>';
  }

  function renderMine() {
    var lookup = state.lookup;

    if (!lookup.searched) {
      el.mineResults.innerHTML = emptyState('No lookup yet',
        'Enter the phone number you booked with and your appointments show up here.');
      return;
    }

    var patient = findPatientByPhone(lookup.phone);
    if (!patient) {
      el.mineResults.innerHTML = emptyState('Nothing under that number',
        'No appointment has been booked with ' + lookup.phone + '. Check the number, or book one above.');
      return;
    }

    var list = db.appointments.filter(function (a) {
      return a.patientId === patient.id;
    }).sort(byDateThenTime);

    if (!list.length) {
      el.mineResults.innerHTML = emptyState('No appointments yet',
        'Nothing booked for ' + patient.name + ' so far.');
      return;
    }

    el.mineResults.innerHTML =
      '<p class="mine-summary">' + esc(patient.name) + ' · ' +
        plural(list.length, 'appointment', 'appointments') +
      '</p>' +
      list.map(apptCard).join('');
  }

  function renderStats() {
    var t = todayISO();
    var bookedToday = db.appointments.filter(function (a) {
      return a.date === t && a.status === 'booked';
    }).length;
    var upcoming = db.appointments.filter(function (a) {
      return a.status === 'booked' && a.date >= t;
    }).length;
    var capacity = db.doctors.length * SLOTS.length;

    el.statGrid.innerHTML =
      '<div class="stat stat--accent">' +
        '<span class="stat-label">Booked today</span>' +
        '<strong class="stat-value">' + bookedToday + '</strong>' +
        '<span class="stat-foot">out of ' + capacity + ' slots</span>' +
      '</div>' +
      '<div class="stat">' +
        '<span class="stat-label">Upcoming</span>' +
        '<strong class="stat-value">' + upcoming + '</strong>' +
        '<span class="stat-foot">from today onward</span>' +
      '</div>' +
      '<div class="stat">' +
        '<span class="stat-label">Doctors</span>' +
        '<strong class="stat-value">' + db.doctors.length + '</strong>' +
        '<span class="stat-foot">' + plural(db.doctors.length, 'specialty', 'specialties') + ' covered</span>' +
      '</div>' +
      '<div class="stat">' +
        '<span class="stat-label">Patients</span>' +
        '<strong class="stat-value">' + db.patients.length + '</strong>' +
        '<span class="stat-foot">in the demo registry</span>' +
      '</div>';
  }

  function renderReceptionTable() {
    var filter = state.reception;
    var showDate = filter.day === 'all';
    var rows = db.appointments.filter(function (a) {
      if (showDate) return true;
      return a.date === filter.date;
    }).filter(function (a) {
      return filter.doctorId === 'all' || a.doctorId === Number(filter.doctorId);
    }).sort(byDateThenTime);

    el.countPill.textContent = plural(rows.length, 'appointment', 'appointments');

    if (!rows.length) {
      el.tableWrap.innerHTML = emptyState('No appointments here',
        'Try another day, another doctor, or pick "All days".');
      return;
    }

    var head = '<tr>' +
      (showDate ? '<th>Date</th>' : '') +
      '<th>Time</th><th>Patient</th><th>Doctor</th><th>Status</th><th>Notes</th><th></th>' +
      '</tr>';

    var body = rows.map(function (a) {
      var doctor = findDoctor(a.doctorId);
      var patient = findPatient(a.patientId);
      var isToday = a.date === todayISO();
      var action = a.status === 'booked'
        ? '<button type="button" class="link-btn" data-cancel="' + a.id + '">Cancel</button>'
        : '<span class="cell-muted">—</span>';
      return '<tr class="' + (a.status === 'cancelled' ? 'is-cancelled' : '') + '">' +
        (showDate
          ? '<td data-label="Date"><span class="cell-name">' + esc(fmtDate(a.date)) + '</span>' +
            (isToday ? '<span class="today-tag">Today</span>' : '') + '</td>'
          : '') +
        '<td data-label="Time"><span class="cell-time">' + fmtTime(a.time) + '</span></td>' +
        '<td data-label="Patient"><span class="cell-name">' + esc(patient ? patient.name : 'Unknown') + '</span>' +
          '<span class="cell-sub">' + esc(patient ? patient.phone : '') + '</span></td>' +
        '<td data-label="Doctor" class="cell-doctor"><span class="cell-name">' +
          esc(doctor ? doctor.name : 'Unknown') + '</span>' +
          '<span class="cell-sub">' + esc(doctor ? doctor.specialty : '') + '</span></td>' +
        '<td data-label="Status"><span class="badge badge--' + a.status + '">' +
          STATUS_LABEL[a.status] + '</span></td>' +
        '<td data-label="Notes" class="cell-notes">' + (a.notes ? esc(a.notes) : '—') + '</td>' +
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
      db.doctors.map(function (d) {
        return '<option value="' + d.id + '">' + esc(d.name) + '</option>';
      }).join('');
  }

  function renderAll() {
    renderGlance();
    renderDoctors();
    renderSlots();
    syncQuickDays();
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
    if (el.bookingAlert.scrollIntoView) {
      el.bookingAlert.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  function clearBookingAlert() {
    el.bookingAlert.innerHTML = '';
  }

  function conflictMessage(slot) {
    var doctor = findDoctor(state.doctorId);
    return (doctor ? doctor.name : 'That doctor') + ' already has a patient at ' +
      fmtTime(slot) + ' on ' + fmtDate(state.date) +
      '. A doctor can only see one patient per slot, so pick another time.';
  }

  function showConflict(slot) {
    showBookingAlert('error', 'That time is taken', conflictMessage(slot));
  }

  var toastTimer = null;
  function toast(message) {
    el.toast.textContent = message;
    el.toast.classList.add('is-visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      el.toast.classList.remove('is-visible');
    }, 3200);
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
  function handleBooking(event) {
    event.preventDefault();
    clearBookingAlert();

    var name = el.pName.value.trim().replace(/\s+/g, ' ');
    var phone = normPhone(el.pPhone.value);
    var doctor = findDoctor(state.doctorId);
    var date = state.date;
    var slot = state.slot;
    var notes = el.pNotes.value.trim();

    var problems = [];
    if (name.length < 2) problems.push('Enter the patient\'s full name.');
    if (!isValidPhone(phone)) problems.push('Enter a phone number with at least 8 digits.');
    if (!doctor) problems.push('Choose a doctor.');
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) problems.push('Choose a date.');
    else if (date < todayISO()) problems.push('That date has already passed.');
    if (!slot) problems.push('Pick a time.');

    if (problems.length) {
      showBookingAlert('error', 'Check the form', problems.join(' '));
      return;
    }

    if (isPastSlot(date, slot)) {
      showBookingAlert('error', 'That time has gone',
        fmtTime(slot) + ' on ' + fmtDate(date) + ' is already in the past. Pick a later time.');
      renderSlots();
      return;
    }

    if (isTaken(doctor.id, date, slot)) {
      showBookingAlert('error', 'That time is taken',
        doctor.name + ' already has a patient at ' + fmtTime(slot) + ' on ' + fmtDate(date) +
        '. A doctor can only see one patient per slot, so pick another time.');
      state.slot = null;
      renderSlots();
      return;
    }

    var patient = findPatientByPhone(phone);
    if (patient) {
      patient.name = name || patient.name;
    } else {
      patient = { id: nextId('patient'), name: name, phone: phone, gender: '', age: null, notes: '' };
      db.patients.push(patient);
    }

    var appt = {
      id: nextId('appointment'),
      doctorId: doctor.id,
      patientId: patient.id,
      date: date,
      time: slot,
      status: 'booked',
      notes: notes,
      createdAt: new Date().toISOString()
    };
    db.appointments.push(appt);
    save();

    showBookingAlert('success', 'Appointment booked',
      patient.name + ' is booked with ' + doctor.name + ' at ' + fmtTime(slot) +
      ' on ' + fmtDate(date) + '. Keep the phone number to look it up later.');

    state.slot = null;
    el.pNotes.value = '';
    state.lookup = { phone: phone, searched: true };
    el.lookupPhone.value = phone;

    renderGlance();
    renderSlots();
    renderMine();
    renderReception();
    toast('Booked: ' + doctor.name + ', ' + fmtTime(slot) + ' on ' + fmtDate(date));
  }

  function handleLookup(event) {
    event.preventDefault();
    var phone = normPhone(el.lookupPhone.value);
    if (!isValidPhone(phone)) {
      el.mineResults.innerHTML = '<div class="alert alert--error">' +
        '<svg class="ico"><use href="#i-alert"/></svg><div><strong>Check the number</strong>' +
        '<p>A phone number needs at least 8 digits.</p></div></div>';
      return;
    }
    state.lookup = { phone: phone, searched: true };
    renderMine();
  }

  function cancelAppointment(id) {
    var appt = findAppointment(id);
    if (!appt || appt.status !== 'booked') return;
    appt.status = 'cancelled';
    appt.cancelledAt = new Date().toISOString();
    save();

    renderGlance();
    renderSlots();
    renderMine();
    renderReception();
    toast('Appointment cancelled. The slot is free again.');
  }

  function promptCancel(id) {
    var appt = findAppointment(id);
    if (!appt) return;
    var doctor = findDoctor(appt.doctorId);
    var patient = findPatient(appt.patientId);
    askConfirm({
      title: 'Cancel this appointment?',
      text: (patient ? patient.name : 'This patient') + ' with ' +
        (doctor ? doctor.name : 'the doctor') + ' at ' + fmtTime(appt.time) +
        ' on ' + fmtDate(appt.date) + '. The slot goes back to the pool.',
      confirmLabel: 'Yes, cancel it'
    }).then(function (confirmed) {
      if (confirmed) cancelAppointment(id);
    });
  }

  function resetDemo() {
    askConfirm({
      title: 'Reset the demo data?',
      text: 'Every appointment booked in this browser is replaced by the original demo set.',
      confirmLabel: 'Yes, reset it'
    }).then(function (confirmed) {
      if (!confirmed) return;
      db = seedData();
      save();
      state.doctorId = null;
      state.slot = null;
      state.date = todayISO();
      state.lookup = { phone: '', searched: false };
      el.lookupPhone.value = '';
      el.pName.value = '';
      el.pPhone.value = '';
      el.pNotes.value = '';
      clearBookingAlert();
      state.reception = { day: 'today', date: todayISO(), doctorId: 'all' };
      renderDoctorFilter();
      renderAll();
      toast('Demo data restored.');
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
      var id = Number(tile.getAttribute('data-doctor-id'));
      state.doctorId = id;
      state.slot = null;
      renderDoctors();
      renderSlots();
      clearBookingAlert();
    });

    el.slotGrid.addEventListener('click', function (event) {
      var btn = event.target.closest('[data-slot]');
      if (!btn) return;
      var slot = btn.getAttribute('data-slot');

      if (btn.classList.contains('is-taken')) {
        state.slot = null;
        renderSlots();
        showConflict(slot);
        return;
      }
      if (btn.disabled) return;

      state.slot = slot;
      clearBookingAlert();
      renderSlots();
    });

    el.pDate.addEventListener('change', function () {
      var value = el.pDate.value;
      if (!value) return;
      state.date = value < todayISO() ? todayISO() : value;
      el.pDate.value = state.date;
      state.slot = null;
      renderSlots();
      syncQuickDays();
    });

    el.quickDays.addEventListener('click', function (event) {
      var btn = event.target.closest('[data-offset]');
      if (!btn) return;
      state.date = shiftISO(todayISO(), Number(btn.getAttribute('data-offset')));
      el.pDate.value = state.date;
      state.slot = null;
      renderSlots();
      syncQuickDays();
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

    el.resetDemo.addEventListener('click', resetDemo);

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && el.confirmDialog.open) {
        el.confirmDialog.close('keep');
      }
    });
  }

  /* --------------------------------- init -------------------------------- */
  function init() {
    cacheElements();
    wireModal();

    db = readStore();
    if (!db) {
      db = seedData();
      save();
    }

    var late = nowMinutes() >= CLOSE_HOUR * 60;
    state.date = late ? shiftISO(todayISO(), 1) : todayISO();
    state.reception.date = todayISO();

    el.pDate.min = todayISO();
    el.pDate.value = state.date;
    el.filterDate.max = shiftISO(todayISO(), 120);

    renderDoctorFilter();
    renderAll();
    wireEvents();

    if (!storageWorks) {
      toast('Storage is blocked here, so bookings will not survive a reload.');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
