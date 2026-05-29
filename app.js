(function () {
  'use strict';

  const STORAGE_KEY = 'hememelig.bookings.v1';

  const SLOTS_BY_SERVICE = {
    tasting: ['12:00', '14:30', '19:00'],
    class:   ['11:00', '15:00'],
    pickup:  ['16:00', '16:15', '16:30', '16:45', '17:00', '17:15']
  };

  const SERVICE_LABEL = {
    tasting: 'Tasting at the counter',
    class:   'Pasta class',
    pickup:  'Fresh pasta pickup'
  };

  const CLOSED_WEEKDAYS = {
    tasting: [0, 1, 2],      // open Wed-Sat
    class:   [0, 1, 2, 5],   // Wed & Thu only (just an example)
    pickup:  [0, 1, 2, 3]    // Thu-Sat
  };

  const form = document.getElementById('booking-form');
  const slotRow = document.getElementById('slot-row');
  const dateInput = form.querySelector('input[name="date"]');
  const partyInput = form.querySelector('input[name="party"]');
  const formError = document.getElementById('form-error');
  const myBookings = document.getElementById('my-bookings');
  const dialog = document.getElementById('confirm-dialog');
  const confirmSummary = document.getElementById('confirm-summary');
  const confirmClose = document.getElementById('confirm-close');

  // Set min date to today
  const today = new Date();
  dateInput.min = isoDate(today);

  // ---------- helpers ----------
  function isoDate(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function loadBookings() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
    } catch (e) {
      return [];
    }
  }

  function saveBookings(list) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  }

  function getSelectedService() {
    const checked = form.querySelector('input[name="service"]:checked');
    return checked ? checked.value : null;
  }

  function getSelectedSlot() {
    const checked = slotRow.querySelector('input[name="slot"]:checked');
    return checked ? checked.value : null;
  }

  function prettyDate(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString('en-US', {
      weekday: 'short', month: 'short', day: 'numeric'
    });
  }

  function prettyTime(t) {
    const [h, m] = t.split(':').map(Number);
    const period = h >= 12 ? 'pm' : 'am';
    const hh = ((h + 11) % 12) + 1;
    return `${hh}:${String(m).padStart(2, '0')}${period}`;
  }

  // ---------- slots ----------
  function renderSlots() {
    const service = getSelectedService();
    const dateVal = dateInput.value;

    if (!service || !dateVal) {
      slotRow.innerHTML = '<p class="slot-hint">Pick a service and date first.</p>';
      return;
    }

    const [y, m, d] = dateVal.split('-').map(Number);
    const weekday = new Date(y, m - 1, d).getDay();
    const closed = CLOSED_WEEKDAYS[service] || [];
    if (closed.includes(weekday)) {
      slotRow.innerHTML = `<p class="slot-hint">We're closed for ${SERVICE_LABEL[service].toLowerCase()} that day. Try another date.</p>`;
      return;
    }

    const taken = loadBookings()
      .filter(b => b.service === service && b.date === dateVal)
      .map(b => b.slot);

    const all = SLOTS_BY_SERVICE[service] || [];
    slotRow.innerHTML = all.map(slot => {
      const isTaken = taken.includes(slot);
      return `
        <label class="chip">
          <input type="radio" name="slot" value="${slot}" ${isTaken ? 'disabled' : ''} required />
          <span>${prettyTime(slot)}</span>
        </label>
      `;
    }).join('');
  }

  // ---------- bookings list ----------
  function renderMyBookings() {
    const list = loadBookings()
      .slice()
      .sort((a, b) => (a.date + a.slot).localeCompare(b.date + b.slot));

    if (list.length === 0) {
      myBookings.innerHTML = '<li class="bookings-empty">No bookings yet — your visits will show up here.</li>';
      return;
    }

    myBookings.innerHTML = list.map(b => `
      <li>
        <div>
          <div class="booking-when">${prettyDate(b.date)} · ${prettyTime(b.slot)}</div>
          <div class="booking-meta">${SERVICE_LABEL[b.service]} · party of ${b.party}</div>
        </div>
        <button type="button" data-cancel="${b.id}">Cancel</button>
      </li>
    `).join('');
  }

  // ---------- events ----------
  form.addEventListener('change', (e) => {
    if (e.target.name === 'service' || e.target.name === 'date') {
      renderSlots();
    }
  });

  // Service buttons in cards jump to form and preselect
  document.querySelectorAll('[data-book]').forEach(btn => {
    btn.addEventListener('click', () => {
      const service = btn.getAttribute('data-book');
      const input = form.querySelector(`input[name="service"][value="${service}"]`);
      if (input) {
        input.checked = true;
        renderSlots();
      }
      document.getElementById('book').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    formError.textContent = '';

    const service = getSelectedService();
    const slot = getSelectedSlot();
    const date = dateInput.value;
    const party = parseInt(partyInput.value, 10);
    const name = form.name.value.trim();
    const email = form.email.value.trim();
    const phone = form.phone.value.trim();
    const notes = form.notes.value.trim();

    if (!service) return fail('Pick a service to get started.');
    if (!date)    return fail('Choose a date.');
    if (!slot)    return fail('Choose a time slot.');
    if (!party || party < 1) return fail('Party size should be at least 1.');
    if (service === 'tasting' && party > 4) return fail('Counter tastings cap at 4 — drop us an email for larger parties.');
    if (service === 'class' && party > 6)   return fail('Class size caps at 6.');
    if (!name)  return fail('We need a name for the booking.');
    if (!email) return fail('Add an email so we can confirm.');
    if (!phone) return fail('A phone number, please — just in case.');

    // double-check the slot is still open
    const existing = loadBookings();
    const conflict = existing.find(b => b.service === service && b.date === date && b.slot === slot);
    if (conflict) return fail('Oh no — someone just grabbed that slot. Pick another?');

    const booking = {
      id: `bk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      service, date, slot, party, name, email, phone, notes,
      createdAt: new Date().toISOString()
    };

    existing.push(booking);
    saveBookings(existing);

    confirmSummary.textContent = `${SERVICE_LABEL[service]} for ${party} on ${prettyDate(date)} at ${prettyTime(slot)}.`;
    if (typeof dialog.showModal === 'function') {
      dialog.showModal();
    } else {
      alert(`Booked! ${confirmSummary.textContent}`);
    }

    form.reset();
    partyInput.value = 2;
    renderSlots();
    renderMyBookings();
  });

  function fail(msg) {
    formError.textContent = msg;
    formError.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  confirmClose.addEventListener('click', () => dialog.close());

  myBookings.addEventListener('click', (e) => {
    const id = e.target && e.target.getAttribute && e.target.getAttribute('data-cancel');
    if (!id) return;
    const next = loadBookings().filter(b => b.id !== id);
    saveBookings(next);
    renderMyBookings();
    renderSlots();
  });

  // ---------- init ----------
  renderSlots();
  renderMyBookings();
})();
