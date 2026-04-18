"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatDownpaymentSummary } from "@/lib/downpayment";

type Branch = {
  id: string;
  name: string;
  closedWeekdays?: number[];
  closedDates?: string[];
  openDates?: string[];
  openingTime?: string;
  closingTime?: string;
};
type Dentist = { id: string; name: string };
type PackageItem = { serviceId: string; intervalDays: number };
type Service = {
  id: string;
  name: string;
  price: number;
  durationMinutes: number;
  downpaymentType?: "percent" | "flat";
  downpaymentValue?: number;
  isPackage?: boolean;
  packageBasePrice?: number;
  priceOverridden?: boolean;
  packageItems?: PackageItem[];
};
type SlotOption = { slot: string; status: "available" | "booked" | "overlap" | "unavailable" };

type Props = {
  initialBranchId: string | null;
  accountHolderName: string;
};

type BookingSummary = {
  appointmentId: string;
  dateTime: string;
  branchName: string;
  serviceName: string;
  dentistName: string;
  bookingForName: string;
  relationship: string;
  notes: string;
};

type DentistDayOverride = {
  date?: string;
  status?: "open" | "closed";
  openingTime?: string | null;
  closingTime?: string | null;
};

type DentistAvailabilityDay = {
  isOpen: boolean;
  openingTime: string;
  closingTime: string;
  reason:
    | "open_date"
    | "closed_date"
    | "closed_weekday"
    | "override_open"
    | "override_closed"
    | "override_closed_window"
    | "default_open";
  blockedWindow?: {
    openingTime: string;
    closingTime: string;
  } | null;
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

const DEFAULT_CLOSED_WEEKDAYS = [0];
const WEEKDAY_LABELS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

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

function buildCalendarGrid(
  monthCursor: Date,
  closedWeekdays: number[],
  closedDates: Set<string>,
  openDates: Set<string>,
  dentist: {
    closedWeekdays?: number[];
    closedDates?: string[];
    openDates?: string[];
    specificOverrides?: DentistDayOverride[];
    openingTime?: string;
    closingTime?: string;
  } | null,
) {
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
    const isClosedWeekday = closedWeekdays.includes(normalized.getDay());
    const manuallyDisabled = MANUALLY_DISABLED_DATES.has(iso);
    const isSpecificClosedDate = closedDates.has(iso);
    const isSpecificOpenDate = openDates.has(iso);
    const dentistAvailability = dentist ? resolveDentistDayAvailability(iso, dentist) : null;
    const dentistForcesOpen = dentistAvailability?.isOpen === true;
    const blockedBySchedule = !isSpecificOpenDate && (isClosedWeekday || isSpecificClosedDate);
    cells.push({
      date: next,
      iso,
      inCurrentMonth: next.getMonth() === monthCursor.getMonth(),
      disabled: isPast || isBeyondWindow || manuallyDisabled || ((blockedBySchedule || dentistAvailability?.isOpen === false) && !dentistForcesOpen),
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

function daysUntilNextSession(items: PackageItem[], index: number): number | null {
  const currentOffset = Number(items[index]?.intervalDays ?? 0);
  const nextOffset = Number(items[index + 1]?.intervalDays);
  if (!Number.isFinite(nextOffset)) {
    return null;
  }
  return Math.max(0, nextOffset - currentOffset);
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

function resolveDentistDayAvailability(
  dateIso: string,
  dentist: {
    closedWeekdays?: number[];
    closedDates?: string[];
    openDates?: string[];
    specificOverrides?: DentistDayOverride[];
    openingTime?: string;
    closingTime?: string;
  } | null,
): DentistAvailabilityDay {
  const openingTime = String(dentist?.openingTime ?? "09:00");
  const closingTime = String(dentist?.closingTime ?? "17:00");

  const normalizeBlockedWindow = (startTime: unknown, endTime: unknown) => {
    const blockedOpeningTime = typeof startTime === "string" ? startTime.trim() : "";
    const blockedClosingTime = typeof endTime === "string" ? endTime.trim() : "";
    if (!/^\d{2}:\d{2}$/.test(blockedOpeningTime) || !/^\d{2}:\d{2}$/.test(blockedClosingTime)) {
      return null;
    }

    return {
      openingTime: blockedOpeningTime,
      closingTime: blockedClosingTime,
    };
  };

  if (!dentist) {
    return { isOpen: true, openingTime, closingTime, reason: "default_open", blockedWindow: null };
  }

  const override = (dentist.specificOverrides ?? []).find((item) => String(item?.date ?? "").trim() === dateIso);
  if (override?.status === "closed") {
    const blockedWindow = normalizeBlockedWindow(override.openingTime, override.closingTime);
    if (blockedWindow) {
      return {
        isOpen: true,
        openingTime,
        closingTime,
        reason: "override_closed_window",
        blockedWindow,
      };
    }

    return { isOpen: false, openingTime, closingTime, reason: "override_closed", blockedWindow: null };
  }
  if (override?.status === "open") {
    return {
      isOpen: true,
      openingTime: String(override.openingTime ?? openingTime),
      closingTime: String(override.closingTime ?? closingTime),
      reason: "override_open",
      blockedWindow: null,
    };
  }

  if ((dentist.openDates ?? []).includes(dateIso)) {
    return { isOpen: true, openingTime, closingTime, reason: "open_date", blockedWindow: null };
  }

  const parsed = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(dateIso);
  if (parsed) {
    const date = new Date(Number(parsed[1]), Number(parsed[2]) - 1, Number(parsed[3]));
    if ((dentist.closedWeekdays ?? []).includes(date.getDay())) {
      return { isOpen: false, openingTime, closingTime, reason: "closed_weekday", blockedWindow: null };
    }
  }

  if ((dentist.closedDates ?? []).includes(dateIso)) {
    return { isOpen: false, openingTime, closingTime, reason: "closed_date", blockedWindow: null };
  }

  return { isOpen: true, openingTime, closingTime, reason: "default_open", blockedWindow: null };
}

export function PatientBookingManager({ initialBranchId, accountHolderName }: Props) {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [dentists, setDentists] = useState<Array<Dentist & {
    closedWeekdays?: number[];
    closedDates?: string[];
    openDates?: string[];
    specificOverrides?: DentistDayOverride[];
    openingTime?: string;
    closingTime?: string;
  }>>([]);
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

  const [errorMessage, setErrorMessage] = useState("");
  const [lastBooking, setLastBooking] = useState<BookingSummary | null>(null);
  const [openDentistScheduleModal, setOpenDentistScheduleModal] = useState(false);
  const [openViewBookingModal, setOpenViewBookingModal] = useState(false);

  useEffect(() => {
    fetch("/api/branches")
      .then((r) => r.json())
      .then((data) => {
        const nextBranches = Array.isArray(data)
          ? data.map((branch) => ({
              id: String(branch?.id ?? "").trim(),
              name: String(branch?.name ?? "").trim(),
              closedWeekdays: Array.isArray(branch?.closedWeekdays)
                ? branch.closedWeekdays
                    .map((value: unknown) => Number(value))
                    .filter((value: number) => Number.isInteger(value) && value >= 0 && value <= 6)
                : DEFAULT_CLOSED_WEEKDAYS,
              closedDates: Array.isArray(branch?.closedDates)
                ? branch.closedDates
                    .map((value: unknown) => String(value ?? "").trim())
                    .filter((value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value))
                : [],
              openDates: Array.isArray(branch?.openDates)
                ? branch.openDates
                    .map((value: unknown) => String(value ?? "").trim())
                    .filter((value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value))
                : [],
              openingTime: String(branch?.openingTime ?? "09:00"),
              closingTime: String(branch?.closingTime ?? "17:00"),
            }))
          : [];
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
      .then((data) =>
        setServices(
          Array.isArray(data)
            ? data.map((service) => ({
                id: String(service.id ?? ""),
                name: String(service.name ?? ""),
                price: Number(service.price ?? 0),
                durationMinutes: Number(service.durationMinutes ?? 30),
                downpaymentType: service.downpaymentType === "flat" ? "flat" : "percent",
                downpaymentValue: Number(service.downpaymentValue ?? 50),
                isPackage: service.isPackage === true,
                packageBasePrice: Number(service.packageBasePrice ?? 0),
                priceOverridden: service.priceOverridden === true,
                packageItems: Array.isArray(service.packageItems)
                  ? (service.packageItems as Array<{ serviceId?: unknown; intervalDays?: unknown }>)
                      .map((item) => ({
                        serviceId: String(item?.serviceId ?? "").trim(),
                        intervalDays: Number(item?.intervalDays ?? 0),
                      }))
                      .filter((item) => item.serviceId)
                  : [],
              }))
            : [],
        ),
      );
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
    setErrorMessage("");

    if (!selectedSlot) {
      setErrorMessage("Please select an available time slot.");
      return;
    }

    if (!bookingForName.trim()) {
      setErrorMessage("Please provide patient details for this booking.");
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
      setErrorMessage(data.error ?? "Booking failed.");
      return;
    }

    const selectedBranchName = branches.find((branch) => branch.id === branchId)?.name ?? "Unknown branch";
    const selectedServiceName = services.find((service) => service.id === serviceId)?.name ?? "Unknown service";
    const selectedDentistName = dentists.find((dentist) => dentist.id === dentistId)?.name ?? "Unassigned dentist";

    const createdAppointmentId = String(data?.id ?? "").trim();

    setLastBooking({
      appointmentId: createdAppointmentId,
      dateTime: toDisplayBookedDateTime(bookedSlot),
      branchName: selectedBranchName,
      serviceName: selectedServiceName,
      dentistName: selectedDentistName,
      bookingForName: bookingForName.trim(),
      relationship: bookingForRelationship,
      notes: bookingForNotes.trim(),
    });
    setOpenViewBookingModal(true);
    setSelectedDate("");
    setSelectedSlot("");
    setSlots([]);
  }

  const selectedService = services.find((service) => service.id === serviceId) ?? null;
  const selectedDentist = dentists.find((dentist) => dentist.id === dentistId) ?? null;
  const selectedBranch = useMemo(
    () => branches.find((branch) => branch.id === branchId) ?? null,
    [branches, branchId],
  );
  const closedWeekdays = Array.isArray(selectedBranch?.closedWeekdays) && selectedBranch.closedWeekdays.length > 0
    ? selectedBranch.closedWeekdays
    : DEFAULT_CLOSED_WEEKDAYS;
  const closedDatesSet = useMemo(
    () => new Set(Array.isArray(selectedBranch?.closedDates) ? selectedBranch.closedDates : []),
    [selectedBranch?.closedDates],
  );
  const openDatesSet = useMemo(
    () => new Set(Array.isArray(selectedBranch?.openDates) ? selectedBranch.openDates : []),
    [selectedBranch?.openDates],
  );
  const serviceDisabled = !branchId;
  const dentistDisabled = !branchId || !serviceId;
  const dateDisabled = !dentistId;
  const hasAvailableSlot = slots.some((slot) => slot.status === "available");
  const slotDisabled = !selectedDate || slotsLoading || !hasAvailableSlot;
  const calendarCells = buildCalendarGrid(monthCursor, closedWeekdays, closedDatesSet, openDatesSet, selectedDentist);
  const dentistClosedWeekdayLabels = Array.isArray(selectedDentist?.closedWeekdays)
    ? selectedDentist.closedWeekdays
        .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)
        .sort((a, b) => a - b)
        .map((day) => WEEKDAY_LABELS[day])
    : [];
  const selectedDentistDayAvailability = selectedDate
    ? resolveDentistDayAvailability(selectedDate, selectedDentist)
    : null;
  const dentistSpecificOverrides = useMemo(
    () =>
      (selectedDentist?.specificOverrides ?? [])
        .map((row) => {
          const date = String(row?.date ?? "").trim();
          const status = row?.status === "closed" ? "closed" : "open";
          if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
            return null;
          }

          const openingTime = row?.openingTime ? String(row.openingTime).trim() : null;
          const closingTime = row?.closingTime ? String(row.closingTime).trim() : null;
          return {
            date,
            status,
            openingTime,
            closingTime,
          };
        })
        .filter(
          (
            row,
          ): row is { date: string; status: "open" | "closed"; openingTime: string | null; closingTime: string | null } =>
            row !== null,
        )
        .sort((a, b) => a.date.localeCompare(b.date)),
    [selectedDentist?.specificOverrides],
  );

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[#dbe8f8] bg-white p-5 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.15em] text-[#5077a1]">Patient Booking</p>
        <h1 className="mt-2 text-2xl font-semibold text-[#123e70]">Book Appointment</h1>
        <p className="mt-1 text-sm text-[#607794]">Choose branch, service, dentist, and an available timeslot.</p>
        <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Downpayment policy: complete payment within 15 minutes after booking, or the slot is automatically forfeited.
        </p>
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
              {service.name} - PHP {Number(service.price).toFixed(2)} ({service.durationMinutes} min, downpayment {formatDownpaymentSummary({ type: service.downpaymentType ?? "percent", value: service.downpaymentValue ?? 50 })})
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

        {selectedDentist ? (
          <div className="rounded-xl border border-[#dbe8f8] bg-[#f8fbff] p-4 text-sm text-[#4d6686]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#5a7ba2]">Dentist Availability</p>
              <button
                type="button"
                onClick={() => setOpenDentistScheduleModal(true)}
                className="rounded-md border border-[#1a73e8] bg-white px-3 py-1.5 text-xs font-semibold text-[#1a73e8] transition hover:bg-blue-50"
              >
                View Full Schedule
              </button>
            </div>
            <p className="mt-2">
              {selectedDentist.name}: <span className="font-medium text-[#123e70]">{selectedDentist.openingTime ?? "09:00"} - {selectedDentist.closingTime ?? "17:00"}</span>
            </p>
            <p className="mt-1">
              Closed weekdays: <span className="font-medium text-[#123e70]">{dentistClosedWeekdayLabels.length > 0 ? dentistClosedWeekdayLabels.join(", ") : "None"}</span>
            </p>
            {selectedDentistDayAvailability ? (
              <p className={`mt-2 rounded-md border px-3 py-2 text-xs ${selectedDentistDayAvailability.isOpen ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-rose-200 bg-rose-50 text-rose-800"}`}>
                {selectedDentistDayAvailability.isOpen
                  ? selectedDentistDayAvailability.blockedWindow
                    ? `Dentist is available on ${selectedDate} except for ${selectedDentistDayAvailability.blockedWindow.openingTime} to ${selectedDentistDayAvailability.blockedWindow.closingTime}.`
                    : `Dentist is available on ${selectedDate} from ${selectedDentistDayAvailability.openingTime} to ${selectedDentistDayAvailability.closingTime}.`
                  : `Dentist is not available on ${selectedDate}. Please choose another date.`}
              </p>
            ) : (
              <p className="mt-2 text-xs text-slate-600">Select a date to preview this dentist's availability for that day.</p>
            )}
          </div>
        ) : null}

        <div
          className={`rounded-xl border p-3 transition ${
            dateDisabled
              ? "cursor-not-allowed border-slate-200 bg-slate-100"
              : "Choose a date from the calendar. Closed days and booking limits are applied automatically."}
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
                const blockedReason = (() => {
                  if (!isDisabled) {
                    return "";
                  }

                  if (slot.status === "booked") {
                    return "This slot is already booked.";
                  }

                  const duration = selectedService?.durationMinutes;
                  if (duration) {
                    return `Not enough continuous time for the selected ${duration}-minute service.`;
                  }

                  return "Not enough continuous time for the selected service.";
                })();

                const buttonClass = isSelected
                  ? "border-[#1a73e8] bg-[#1a73e8] text-white shadow-[0_0_0_2px_rgba(26,115,232,0.18)]"
                  : isPartOfSelection
                    ? "border-[#9fc0e8] bg-[#e8f1ff] text-[#1a5fbf]"
                    : slot.status === "booked"
                      ? "cursor-not-allowed border-red-200 bg-red-100 text-red-700"
                      : slot.status === "available"
                        ? "border-[#cfe0f5] bg-white text-[#1f3d63] hover:-translate-y-px hover:border-[#9fc0e8] hover:bg-[#f4f9ff]"
                        : "cursor-not-allowed border-slate-300 bg-slate-300/60 text-slate-600 opacity-70";

                return (
                  <div key={slot.slot} title={blockedReason || undefined} className={isDisabled ? "cursor-not-allowed" : undefined}>
                    <button
                      type="button"
                      disabled={isDisabled}
                      onClick={() => setSelectedSlot(slot.slot)}
                      className={`w-full rounded-lg border px-3 py-2 text-sm font-medium transition ${buttonClass}`}
                    >
                      {slot.status === "booked" ? `${toDisplaySlot(slot.slot)} (Booked)` : toDisplaySlot(slot.slot)}
                    </button>
                  </div>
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

        {selectedService?.isPackage ? (
          <div className="rounded-xl border border-[#dbe8f8] bg-[#f8fbff] p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#5a7ba2]">Package Breakdown</p>
            <p className="mt-1 text-sm text-[#6f84a0]">This package includes multiple sessions in order. Gaps show days until the next session.</p>
            <div className="mt-3 space-y-2">
              {(selectedService.packageItems ?? []).length === 0 ? (
                <p className="text-sm text-slate-500">No package items listed.</p>
              ) : (
                (selectedService.packageItems ?? []).map((item, index) => {
                  const linkedService = services.find((service) => service.id === item.serviceId);
                  const gapToNext = daysUntilNextSession(selectedService.packageItems ?? [], index);
                  return (
                    <div key={`${item.serviceId}-${index}`} className="flex items-center justify-between rounded-md border border-slate-200 bg-white px-3 py-2 text-sm">
                      <span className="font-medium text-slate-800">{linkedService?.name ?? "Service"}</span>
                      <span className="text-slate-600">
                        {gapToNext === null
                          ? "Last session"
                          : `Next session in ${gapToNext} day${gapToNext === 1 ? "" : "s"}`}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
            <div className="mt-3 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm">
              <p className="text-slate-700">Auto total: <span className="font-semibold">PHP {Number(selectedService.packageBasePrice ?? 0).toFixed(2)}</span></p>
              {selectedService.priceOverridden ? (
                <p className="text-slate-700">Package price: <span className="font-semibold">PHP {Number(selectedService.price ?? 0).toFixed(2)}</span></p>
              ) : null}
            </div>
          </div>
        ) : null}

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
            {selectedService.isPackage ? "" : ` (${selectedService.durationMinutes} minutes)`}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <button className="rounded-lg bg-[#1a73e8] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#1666cd]">
            Book Appointment
          </button>
          {lastBooking ? (
            <button
              type="button"
              onClick={() => setOpenViewBookingModal(true)}
              className="rounded-lg border border-[#1a73e8] bg-white px-4 py-2.5 text-sm font-medium text-[#1a73e8] transition hover:bg-blue-50"
            >
              View Appointment
            </button>
          ) : null}
        </div>

        {errorMessage ? (
          <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 shadow-sm">{errorMessage}</p>
        ) : null}
      </form>

      <Dialog open={openViewBookingModal} onOpenChange={setOpenViewBookingModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Appointment Booked</DialogTitle>
            <DialogDescription>
              Your appointment has been booked successfully. Please complete downpayment within 15 minutes to keep your slot.
            </DialogDescription>
          </DialogHeader>

          {lastBooking ? (
            <div className="space-y-2 text-sm text-slate-700">
              <p><span className="font-medium text-slate-900">Schedule:</span> {lastBooking.dateTime}</p>
              <p><span className="font-medium text-slate-900">Branch:</span> {lastBooking.branchName}</p>
              <p><span className="font-medium text-slate-900">Service:</span> {lastBooking.serviceName}</p>
              <p><span className="font-medium text-slate-900">Dentist:</span> {lastBooking.dentistName}</p>
              <p><span className="font-medium text-slate-900">Booked For:</span> {lastBooking.bookingForName}</p>
              <p><span className="font-medium text-slate-900">Relationship:</span> {lastBooking.relationship === "self" ? "Self" : "Other"}</p>
              {lastBooking.notes ? (
                <div>
                  <p className="font-medium text-slate-900">Notes</p>
                  <p className="mt-1 whitespace-pre-wrap rounded-md border border-slate-200 bg-slate-50 px-3 py-2">{lastBooking.notes}</p>
                </div>
              ) : null}
            </div>
          ) : null}

          <DialogFooter>
            <Link
              href={lastBooking?.appointmentId
                ? `/dashboard/patient/billing?appointmentId=${encodeURIComponent(lastBooking.appointmentId)}`
                : "/dashboard/patient/billing"}
              className="inline-flex items-center justify-center rounded-lg border border-[#1a73e8] bg-white px-4 py-2 text-sm font-medium text-[#1a73e8] transition hover:bg-blue-50"
            >
              Payment
            </Link>
            <button
              type="button"
              onClick={() => setOpenViewBookingModal(false)}
              className="rounded-lg bg-[#1a73e8] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#1666cd]"
            >
              Book Another
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={openDentistScheduleModal} onOpenChange={setOpenDentistScheduleModal}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{selectedDentist?.name ?? "Dentist"} - Full Schedule Availability</DialogTitle>
            <DialogDescription>
              Review weekly hours and specific date overrides before selecting your booking slot.
            </DialogDescription>
          </DialogHeader>

          {selectedDentist ? (
            <div className="space-y-4 text-sm text-slate-700">
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <p>
                  <span className="font-semibold text-slate-900">Default Hours:</span>{" "}
                  {selectedDentist.openingTime ?? "09:00"} - {selectedDentist.closingTime ?? "17:00"}
                </p>
              </div>

              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Weekly Availability</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {WEEKDAY_LABELS.map((day, index) => {
                    const isClosed = Array.isArray(selectedDentist.closedWeekdays) && selectedDentist.closedWeekdays.includes(index);
                    return (
                      <div key={day} className="flex items-center justify-between rounded-md border border-slate-200 bg-white px-3 py-2">
                        <span>{day}</span>
                        <span className={`text-xs font-semibold ${isClosed ? "text-rose-600" : "text-emerald-600"}`}>
                          {isClosed ? "Closed" : "Open"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Specific Date Overrides</p>
                {dentistSpecificOverrides.length === 0 ? (
                  <p className="rounded-md border border-slate-200 bg-white px-3 py-2 text-slate-600">No specific date overrides configured.</p>
                ) : (
                  <div className="max-h-56 space-y-2 overflow-y-auto rounded-md border border-slate-200 bg-white p-2">
                    {dentistSpecificOverrides.map((row) => (
                      <div key={`${row.date}-${row.status}`} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-100 px-3 py-2">
                        <div>
                          <p className="font-medium text-slate-900">{row.date}</p>
                          <p className="text-xs text-slate-600">
                            {row.openingTime && row.closingTime
                              ? `${row.openingTime} - ${row.closingTime}`
                              : "Uses default hours"}
                          </p>
                        </div>
                        <span className={`rounded-full px-2 py-1 text-xs font-semibold ${row.status === "open" ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"}`}>
                          {row.status === "open" ? "Open" : "Closed"}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}

          <DialogFooter>
            <button
              type="button"
              onClick={() => setOpenDentistScheduleModal(false)}
              className="rounded-lg bg-[#1a73e8] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#1666cd]"
            >
              Close
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default PatientBookingManager;
