"use client";

import { useEffect, useState } from "react";

type Branch = { id: string; name: string };
type Dentist = { id: string; name: string };
type Service = { id: string; name: string; price: number; durationMinutes: number };
type SlotOption = { slot: string; status: "available" | "booked" | "overlap" | "unavailable" };

type Props = {
  initialBranchId: string | null;
  accountHolderName: string;
};

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// Add YYYY-MM-DD entries here any time you need to block specific dates.
const MANUALLY_DISABLED_DATES = new Set<string>([]);

function formatDateISO(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function maxBookableDate() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() + 2, now.getDate());
}

function monthLabel(date: Date) {
  return `${MONTH_NAMES[date.getMonth()]} ${date.getFullYear()}`;
}

function buildCalendarGrid(monthCursor: Date) {
  const firstDay = new Date(monthCursor.getFullYear(), monthCursor.getMonth(), 1);
  const gridStart = new Date(firstDay);
  gridStart.setDate(firstDay.getDate() - firstDay.getDay());

  const today = startOfDay(new Date());
  const maxDate = startOfDay(maxBookableDate());
  const cells: Array<{
    date: Date;
    iso: string;
    inCurrentMonth: boolean;
    disabled: boolean;
  }> = [];

  for (let index = 0; index < 42; index += 1) {
    const next = new Date(gridStart);
    next.setDate(gridStart.getDate() + index);
    const iso = formatDateISO(next);
    const normalized = startOfDay(next);
    const isPast = normalized.getTime() < today.getTime();
    const isBeyondWindow = normalized.getTime() > maxDate.getTime();
    const isSunday = normalized.getDay() === 0;
    const manuallyDisabled = MANUALLY_DISABLED_DATES.has(iso);
    cells.push({
      date: next,
      iso,
      inCurrentMonth: next.getMonth() === monthCursor.getMonth(),
      disabled: isPast || isBeyondWindow || isSunday || manuallyDisabled,
    });
  }

  return cells;
}

function toDisplaySlot(slot: string) {
  const date = new Date(slot);
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function toDisplayBookedDateTime(slot: string) {
  const date = new Date(slot);
  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function addMinutesToSlot(slot: string, minutes: number): string {
  const date = new Date(slot);
  date.setMinutes(date.getMinutes() + minutes);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day}T${hour}:${minute}`;
}

function getOccupiedSlots(startSlot: string, durationMinutes: number): Set<string> {
  const occupied = new Set<string>();
  const safeDuration = Math.max(30, durationMinutes);
  const blocks = Math.ceil(safeDuration / 30);
  for (let i = 0; i < blocks; i += 1) {
    occupied.add(addMinutesToSlot(startSlot, i * 30));
  }
  return occupied;
}

export function PatientBookingManager({ initialBranchId, accountHolderName }: Props) {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [dentists, setDentists] = useState<Dentist[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [slots, setSlots] = useState<SlotOption[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);

  const [branchId, setBranchId] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [dentistId, setDentistId] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedSlot, setSelectedSlot] = useState("");
  const [monthCursor, setMonthCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const [bookingForName, setBookingForName] = useState(accountHolderName);
  const [bookingForRelationship, setBookingForRelationship] = useState("self");
  const [bookingForNotes, setBookingForNotes] = useState("");

  const [message, setMessage] = useState("");

  useEffect(() => {
    fetch("/api/branches")
      .then((r) => r.json())
      .then((data) => {
        const nextBranches = Array.isArray(data) ? data : [];
        setBranches(nextBranches);
        if (!Array.isArray(data)) {
          return;
        }

        const preferredBranchId =
          initialBranchId && nextBranches.some((branch) => branch.id === initialBranchId)
            ? initialBranchId
            : nextBranches[0]?.id ?? "";

        setBranchId((current) => current || preferredBranchId);
      });
  }, [initialBranchId]);

  useEffect(() => {
    if (!branchId) {
      setDentists([]);
      setServices([]);
      setDentistId("");
      setServiceId("");
      return;
    }

    fetch(`/api/dentists?branch=${encodeURIComponent(branchId)}`)
      .then((r) => r.json())
      .then((data) => setDentists(Array.isArray(data) ? data : []));

    fetch(`/api/services?branchId=${encodeURIComponent(branchId)}`)
      .then((r) => r.json())
      .then((data) => setServices(Array.isArray(data) ? data : []));
  }, [branchId]);

  useEffect(() => {
    if (!branchId || !dentistId || !serviceId || !selectedDate) {
      setSlots([]);
      setSelectedSlot("");
      return;
    }

    setSlotsLoading(true);
    fetch(
      `/api/appointments/slots?dentistId=${encodeURIComponent(dentistId)}&branchId=${encodeURIComponent(branchId)}&serviceId=${encodeURIComponent(serviceId)}&date=${encodeURIComponent(selectedDate)}`,
    )
      .then((response) => response.json())
      .then((data) => {
        const nextSlots = Array.isArray(data)
          ? data
              .map((entry) => {
                if (typeof entry === "string") {
                  return { slot: entry, status: "available" as const };
                }

                const rawSlot = typeof entry?.slot === "string" ? entry.slot : "";
                const rawStatus =
                  entry?.status === "available" ||
                  entry?.status === "booked" ||
                  entry?.status === "overlap" ||
                  entry?.status === "unavailable"
                    ? entry.status
                    : null;

                if (!rawSlot || !rawStatus) {
                  return null;
                }

                return { slot: rawSlot, status: rawStatus };
              })
              .filter((slot): slot is SlotOption => Boolean(slot))
          : [];
        setSlots(nextSlots);
        setSelectedSlot("");
      })
      .finally(() => setSlotsLoading(false));
  }, [branchId, dentistId, serviceId, selectedDate]);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");

    if (!selectedSlot) {
      setMessage("Please select an available time slot.");
      return;
    }

    if (!bookingForName.trim()) {
      setMessage("Please provide patient details for this booking.");
      return;
    }

    const bookedSlot = selectedSlot;

    const res = await fetch("/api/appointments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        branchId,
        serviceId,
        dentistId,
        date: selectedSlot,
        patientDetails: {
          name: bookingForName.trim(),
          relationship: bookingForRelationship,
          notes: bookingForNotes.trim(),
        },
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      setMessage(data.error ?? "Booking failed.");
      return;
    }

    setMessage(`Appointment booked successfully for ${toDisplayBookedDateTime(bookedSlot)}.`);
    setSelectedDate("");
    setSelectedSlot("");
    setSlots([]);
  }

  const selectedService = services.find((service) => service.id === serviceId) ?? null;
  const serviceDisabled = !branchId;
  const dentistDisabled = !branchId || !serviceId;
  const dateDisabled = !dentistId;
  const hasAvailableSlot = slots.some((slot) => slot.status === "available");
  const slotDisabled = !selectedDate || slotsLoading || !hasAvailableSlot;
  const calendarCells = buildCalendarGrid(monthCursor);

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[#dbe8f8] bg-white p-5 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.15em] text-[#5077a1]">Patient Booking</p>
        <h1 className="mt-2 text-2xl font-semibold text-[#123e70]">Book Appointment</h1>
        <p className="mt-1 text-sm text-[#607794]">Choose branch, service, dentist, and an available timeslot.</p>
      </section>

      <form onSubmit={onSubmit} className="space-y-4 rounded-2xl border border-[#dbe8f8] bg-white p-5 shadow-sm">
        <select
          value={branchId}
          onChange={(e) => {
            setBranchId(e.target.value);
            setServiceId("");
            setDentistId("");
            setSelectedDate("");
            setSelectedSlot("");
          }}
          className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
          required
        >
          <option value="">Select Branch</option>
          {branches.map((branch) => (
            <option key={branch.id} value={branch.id}>
              {branch.name}
            </option>
          ))}
        </select>

        <select
          value={serviceId}
          onChange={(e) => {
            setServiceId(e.target.value);
            setSelectedSlot("");
          }}
          className={`h-11 w-full rounded-md border px-3 text-sm transition ${
            serviceDisabled
              ? "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400"
              : "border-slate-200 bg-white text-slate-700"
          }`}
          required
          disabled={serviceDisabled}
        >
          <option value="">Select Service/Treatment</option>
          {services.map((service) => (
            <option key={service.id} value={service.id}>
              {service.name} - PHP {Number(service.price).toFixed(2)} ({service.durationMinutes} min)
            </option>
          ))}
        </select>

        <select
          value={dentistId}
          onChange={(e) => {
            setDentistId(e.target.value);
            setSelectedSlot("");
          }}
          className={`h-11 w-full rounded-md border px-3 text-sm transition ${
            dentistDisabled
              ? "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400"
              : "border-slate-200 bg-white text-slate-700"
          }`}
          required
          disabled={dentistDisabled}
        >
          <option value="">Select Dentist</option>
          {dentists.map((dentist) => (
            <option key={dentist.id} value={dentist.id}>
              {dentist.name}
            </option>
          ))}
        </select>

        <div
          className={`rounded-xl border p-3 transition ${
            dateDisabled
              ? "cursor-not-allowed border-slate-200 bg-slate-100"
              : "border-slate-200 bg-white"
          }`}
          aria-disabled={dateDisabled}
        >
          <div className="mb-3 flex items-center justify-between">
            <button
              type="button"
              onClick={() =>
                setMonthCursor(
                  (current) => new Date(current.getFullYear(), current.getMonth() - 1, 1),
                )
              }
              className={`rounded-md px-2 py-1 text-sm transition ${
                dateDisabled ? "pointer-events-none text-slate-300" : "text-slate-600 hover:bg-slate-100"
              }`}
              disabled={dateDisabled}
            >
              Prev
            </button>
            <p className={`text-sm font-medium ${dateDisabled ? "text-slate-400" : "text-slate-700"}`}>
              {monthLabel(monthCursor)}
            </p>
            <button
              type="button"
              onClick={() =>
                setMonthCursor(
                  (current) => new Date(current.getFullYear(), current.getMonth() + 1, 1),
                )
              }
              className={`rounded-md px-2 py-1 text-sm transition ${
                dateDisabled ? "pointer-events-none text-slate-300" : "text-slate-600 hover:bg-slate-100"
              }`}
              disabled={dateDisabled}
            >
              Next
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1">
            {WEEKDAY_SHORT.map((day) => (
              <p key={day} className="px-1 py-1 text-center text-[11px] font-medium uppercase tracking-wide text-slate-500">
                {day}
              </p>
            ))}
            {calendarCells.map((cell) => {
              const isSelected = selectedDate === cell.iso;
              const disabledCell = dateDisabled || cell.disabled;
              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => {
                    setSelectedDate(cell.iso);
                    setSelectedSlot("");
                  }}
                  disabled={disabledCell}
                  className={`rounded-md px-1 py-2 text-sm transition ${
                    isSelected
                      ? "bg-[#1a73e8] text-white"
                      : disabledCell
                        ? "cursor-not-allowed bg-slate-100 text-slate-300"
                        : cell.inCurrentMonth
                          ? "text-slate-700 hover:bg-slate-100"
                          : "text-slate-400 hover:bg-slate-100"
                  }`}
                >
                  {cell.date.getDate()}
                </button>
              );
            })}
          </div>

          <p className={`mt-3 text-xs ${dateDisabled ? "text-slate-400" : "text-slate-500"}`}>
            {selectedDate
              ? `Selected date: ${selectedDate}`
              : "Choose a date from the calendar. Sundays are closed and booking is limited to 2 months ahead."}
          </p>
        </div>

        <div className="rounded-xl border border-[#dbe8f8] bg-[#fbfdff] p-4 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-[#123e70]">Time Selection (30-minute intervals)</p>
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-1 font-medium text-emerald-700">Open</span>
              <span className="rounded-full border border-red-200 bg-red-50 px-2 py-1 font-medium text-red-700">Booked</span>
              <span className="rounded-full border border-slate-300 bg-slate-200 px-2 py-1 font-medium text-slate-600">Blocked</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {slots.length === 0 ? (
              <p className="col-span-full rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-500">
                {slotsLoading
                  ? "Loading available slots..."
                  : selectedDate
                    ? "No time slots found for this date."
                    : "Pick a date to load time options."}
              </p>
            ) : (
              slots.map((slot) => {
                const isSelected = selectedSlot === slot.slot;
                const isDisabled = slot.status !== "available";
                const occupiedBySelected = selectedService ? getOccupiedSlots(selectedSlot, selectedService.durationMinutes).has(slot.slot) : false;
                const isPartOfSelection = occupiedBySelected && isSelected !== true;

                const buttonClass = isSelected
                  ? "border-[#1a73e8] bg-[#1a73e8] text-white shadow-[0_0_0_2px_rgba(26,115,232,0.18)]"
                  : isPartOfSelection
                    ? "border-[#9fc0e8] bg-[#e8f1ff] text-[#1a5fbf]"
                    : slot.status === "booked"
                      ? "cursor-not-allowed border-red-200 bg-red-100 text-red-700"
                      : slot.status === "available"
                        ? "border-[#cfe0f5] bg-white text-[#1f3d63] hover:-translate-y-[1px] hover:border-[#9fc0e8] hover:bg-[#f4f9ff]"
                        : "cursor-not-allowed border-slate-300 bg-slate-300/60 text-slate-600 opacity-70";

                return (
                  <button
                    key={slot.slot}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => setSelectedSlot(slot.slot)}
                    className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${buttonClass}`}
                  >
                    {slot.status === "booked" ? `${toDisplaySlot(slot.slot)} (Booked)` : toDisplaySlot(slot.slot)}
                  </button>
                );
              })
            )}
          </div>

          {slotDisabled ? (
            <p className="mt-3 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
              Select a different date, service, or dentist to find open slots.
            </p>
          ) : null}
        </div>

        <div className="rounded-xl border border-[#dbe8f8] bg-[#f8fbff] p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#5a7ba2]">Patient Details</p>
          <p className="mt-1 text-xs text-[#6f84a0]">Use this when booking for family members under one account.</p>

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <input
              type="text"
              value={bookingForName}
              onChange={(e) => setBookingForName(e.target.value)}
              placeholder="Patient full name"
              className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
              required
            />
            <select
              value={bookingForRelationship}
              onChange={(e) => setBookingForRelationship(e.target.value)}
              className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
            >
              <option value="self">Self</option>
              <option value="other">Other</option>
            </select>
          </div>

          <textarea
            value={bookingForNotes}
            onChange={(e) => setBookingForNotes(e.target.value)}
            placeholder="Optional notes (age, concerns, preferred schedule, etc.)"
            className="mt-3 min-h-20 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
          />
        </div>

        {selectedService ? (
          <div className="rounded-xl border border-[#e6eef8] bg-[#f8fbff] p-3 text-sm text-[#4d6686]">
            Selected service: <span className="font-medium text-[#123e70]">{selectedService.name}</span>
            {" "}({selectedService.durationMinutes} minutes)
          </div>
        ) : null}

        <button className="rounded-lg bg-[#1a73e8] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#1666cd]">
          Book Appointment
        </button>
      </form>

      {message ? (
        <p className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700 shadow-sm">{message}</p>
      ) : null}
    </div>
  );
}

export default PatientBookingManager;
