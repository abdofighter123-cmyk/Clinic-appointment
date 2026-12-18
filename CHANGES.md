# Al Noor Clinic — update against SRS CS304 v1.3

Files to upload over the existing ones in `Clinic-appointment` (all three replaced):

- `index.html`
- `style.css`
- `app.js`

Keep the same paths. `style.css` is the file `index.html` already links to. The repo also
contains an unused `styles.css` from an earlier version; nothing references it, so it can be
deleted (or left alone, it does no harm).

Still a static site: no backend, no login, no build step, no network calls. Data lives in
`localStorage` under the key `alnoor-clinic:v2`.

## Requirement by requirement

| ID | What the site does now |
| --- | --- |
| FR-01 | Patient / Receptionist toggle in the header, as before. |
| FR-02 | Exactly the four doctors and specialties from §2.3: Dr. Mona – Dentistry, Dr. Omar – Pediatrics, Dr. Hala – Dermatology, Dr. Reyes – Family Medicine. The old list (Dr. Ahmed Samy / Dr. Mona Abdullah / Dr. Khaled Fathy) is gone. |
| FR-03 | Name, phone and a doctor card are required before a booking can go through. |
| FR-04 | A "Next opening" card shows the earliest free slot for the selected doctor, scanned up to 30 days ahead, and refreshes after every booking. |
| FR-05 | "Take this appointment" books the next opening. "Choose a different time" opens a date field plus the 16 half-hour slots (09:00–16:30). |
| FR-06 | Every booking gets an appointment number (`ANC-0001`, `ANC-0002`, …) shown with the doctor, date and time in the confirmation, in phone lookup and in the receptionist table. |
| FR-07 | "My appointments" looks up by phone number and shows only that number's appointments. `+20…` and `0…` forms of the same number match. |
| FR-08 | Receptionist view lists every saved appointment and shows the total in a "Total appointments" card. The table defaults to All days and the count pill reads "Showing X of Y appointments". |
| FR-09 | Missing name, missing phone and invalid phone are rejected with a message next to the field plus a summary at the top of the form. Phone must be 8–15 digits. |
| FR-10 | A doctor's booked slot is struck through and cannot be selected; clicking it explains that the doctor already has a patient then. The same check runs again at submit, so a double submit cannot create two bookings. |
| FR-11 | Bookings are written to `localStorage`, re-read and verified on every save, and survive refresh in both lookup and receptionist view. |
| FR-12 | Separate empty states: no appointments for that phone, no appointments recorded at all, and no appointments matching the current filter. |
| FR-13 | A booking only counts if the write is read back successfully. If storage throws or is blocked, the form shows "The appointment was not saved", no appointment number is issued and nothing is written. If storage is blocked at page load, a warning appears and the confirm button is disabled. |
| BR-01 | Phone number is the only lookup key. No login. |
| BR-02 | One doctor cannot hold two confirmed appointments at the same date and time. |
| BR-03 | Past slots render disabled and struck through; the date field cannot go before today; a past date typed by hand is pulled back to today; a past slot is re-checked at submit. |
| BR-04 | Appointment numbers are allocated from a stored counter, skipping any number already in use. |
| BR-05 | The free-text "Reason for the visit" box is gone, and so are the seeded demo patients' allergy/condition notes. The page now carries a standing notice: educational demo, do not enter real patient or medical information. |
| NFR-01 | One screen, three numbered steps, plain messages. |
| NFR-02 | Checked at 1440×900 and 390×844: no horizontal overflow, doctor cards go two-up, the receptionist table turns into stacked cards, buttons go full width. |
| NFR-03 | "Educational demo. Do not enter real patient or medical information." banner at the top of every view, repeated in the footer. |
| NFR-04 | Lookup and receptionist read the same array from the same key, so they always agree. |
| NFR-05 | See FR-13. A failed save never produces a success message. |
| NFR-06 | The banner states that appointments are saved in this browser on this device only, do not appear on another device or browser, and are lost if site data is cleared. |

## Cancellation (added beyond the SRS at the user's request)

The SRS (v1.3, §9) leaves cancellation out of scope, but the UML diagrams already contain a
Cancel Appointment use case and `cancel()` on `Appointment`, so the site implements it and the
SRS and diagrams are to be brought in line afterwards.

- A patient looks up their appointments by phone, presses **Cancel** on one, and confirms in a
  dialog. The appointment keeps its number and its record but its status becomes **Cancelled**,
  shown struck through with a Cancelled badge.
- The slot is freed immediately: that doctor's date and time become selectable again and can be
  booked by another patient, who gets a new appointment number.
- The receptionist view shows the cancelled row with a Cancelled badge, counts it in
  Total appointments, and keeps a separate **Cancelled** counter. The receptionist can cancel
  from the table too.
- Cancelling is a write like any other: if storage refuses it, the page says so and nothing
  changes.

## Other changes worth knowing

- **Starts empty.** The old version seeded five demo patients and eight appointments. The new
  one starts with no records so the receptionist empty state (FR-12) is the honest first view;
  a booking takes about 20 seconds. Old data under `alnoor-clinic:v1` is not migrated, because
  it used the old doctor list and carried health notes (BR-05). It stays in the browser unused.
- **"Clear all appointments"** replaces "Reset demo data" in the receptionist view, so the empty
  state can be shown on purpose. It asks for confirmation first.
- Doctor tiles, cards, colours and the Al Noor Clinic name are unchanged.

## How this was checked

Run in headless Chrome (159) at 1440×900 and 390×844, driving the real page: 36 checks, all
passing, covering the four doctors, booking with a number, duplicate rejection, name/phone
validation, past-slot locking, the storage-failure path, lookup with and without results,
cancelling from the patient side and the receptionist side, the freed slot being re-bookable, the
reload persistence, the receptionist total and both empty states, and no horizontal overflow at
390px. Screenshots of each state at both widths are in `shots/`.
