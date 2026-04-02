"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type ServiceRow = {
  id: string;
  name: string;
  durationMinutes: number;
  price: number;
};

type SlotOption = { slot: string; status: "available" | "booked" | "overlap" | "unavailable" };

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  appointment: {
    id: string;
    patientName: string;
    patientId: string;
    branchId: string;
    dentistId: string;
  } | null;
  onRequested?: () => void;
};

function formatPhpAmount(amount: number) {
  return `PHP ${amount.toFixed(2)}`;
}

function getTodayIso() {
  const today = new Date();
  return today.toISOString().split("T")[0];
}

function toDisplaySlot(slot: string) {
  const date = new Date(slot);
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: true });
}

function buildSeriesDates(startSlot: string, count: number, intervalDays: number) {
  const start = new Date(startSlot);
  if (Number.isNaN(start.getTime())) {
    return [] as string[];
  }

  const safeCount = Math.min(24, Math.max(1, count));
  const safeIntervalDays = Math.max(1, intervalDays);

  return Array.from({ length: safeCount }, (_, index) => {
    const next = new Date(start);
    next.setDate(next.getDate() + index * safeIntervalDays);
    const year = next.getFullYear();
    const month = String(next.getMonth() + 1).padStart(2, "0");
    const day = String(next.getDate()).padStart(2, "0");
    const hours = String(next.getHours()).padStart(2, "0");
    const minutes = String(next.getMinutes()).padStart(2, "0");
    return `${year}-${month}-${day}T${hours}:${minutes}`;
  });
}

function toDateTimeLocalInputValue(isoString: string) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return "";
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

function fromDateTimeLocalInputValue(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
    return "";
  }
  return value;
}

export default function ExtendAppointmentDialog({ open, onOpenChange, appointment, onRequested }: Props) {
  const [services, setServices] = useState<ServiceRow[]>([]);
  const [serviceId, setServiceId] = useState("");
  const [date, setDate] = useState(getTodayIso());
  const [slots, setSlots] = useState<SlotOption[]>([]);
  const [selectedSlot, setSelectedSlot] = useState("");
  const [note, setNote] = useState("");
  const [requestMode, setRequestMode] = useState<"single" | "multiple">("single");
  const [multipleCount, setMultipleCount] = useState(4);
  const [multipleIntervalDays, setMultipleIntervalDays] = useState(7);
  const [proposedDates, setProposedDates] = useState<string[]>([]);
  const [conflictDates, setConflictDates] = useState<string[]>([]);
  const [isLoadingServices, setIsLoadingServices] = useState(false);
  const [isLoadingSlots, setIsLoadingSlots] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !appointment) {
      return;
    }

    setServiceId("");
    setDate(getTodayIso());
    setSlots([]);
    setSelectedSlot("");
    setNote("");
    setRequestMode("single");
    setMultipleCount(4);
    setMultipleIntervalDays(7);
    setProposedDates([]);
    setConflictDates([]);
    setError(null);

    const loadServices = async () => {
      setIsLoadingServices(true);
      try {
        const response = await fetch(`/api/services?branchId=${encodeURIComponent(appointment.branchId)}`);
        const body = (await response.json().catch(() => [])) as ServiceRow[] | { error?: string };

        if (!response.ok || !Array.isArray(body)) {
          const message = !Array.isArray(body) ? body.error : undefined;
          throw new Error(message ?? "Failed to load services.");
        }

        setServices(
          body
            .map((service) => ({
              id: String(service.id ?? ""),
              name: String(service.name ?? ""),
              durationMinutes: Number(service.durationMinutes ?? 30),
              price: Number(service.price ?? 0),
            }))
            .filter((service) => service.id && service.name)
            .sort((a, b) => a.name.localeCompare(b.name)),
        );
      } catch (caughtError) {
        const message = caughtError instanceof Error ? caughtError.message : "Failed to load services.";
        setError(message);
        setServices([]);
      } finally {
        setIsLoadingServices(false);
      }
    };

    void loadServices();
  }, [open, appointment]);

  const canLoadSlots = useMemo(
    () => Boolean(appointment && appointment.branchId && appointment.dentistId && serviceId && date),
    [appointment, serviceId, date],
  );

  async function loadSlots() {
    if (!appointment || !canLoadSlots) {
      return;
    }

    setIsLoadingSlots(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/appointments/slots?dentistId=${encodeURIComponent(appointment.dentistId)}&branchId=${encodeURIComponent(appointment.branchId)}&serviceId=${encodeURIComponent(serviceId)}&date=${encodeURIComponent(date)}`,
      );
      const body = (await response.json().catch(() => [])) as Array<string | SlotOption> | { error?: string };
      if (!response.ok || !Array.isArray(body)) {
        const message = !Array.isArray(body) ? body.error : undefined;
        throw new Error(message ?? "Failed to load slots.");
      }

      const mapped = body
        .map((entry) => {
          if (typeof entry === "string") {
            return { slot: entry, status: "available" as const };
          }

          if (!entry || typeof entry.slot !== "string") {
            return null;
          }

          const status =
            entry.status === "available" ||
            entry.status === "booked" ||
            entry.status === "overlap" ||
            entry.status === "unavailable"
              ? entry.status
              : null;
          if (!status) {
            return null;
          }

          return { slot: entry.slot, status };
        })
        .filter((slot): slot is SlotOption => Boolean(slot));

      setSlots(mapped);
      setSelectedSlot("");
    } catch (caughtError) {
      const message = caughtError instanceof Error ? caughtError.message : "Failed to load slots.";
      setError(message);
      setSlots([]);
      setSelectedSlot("");
    } finally {
      setIsLoadingSlots(false);
    }
  }

  async function submitRequest() {
    if (!appointment) {
      return;
    }

    if (!serviceId || !selectedSlot) {
      setError("Service and time are required.");
      return;
    }

    if (requestMode === "multiple" && multipleCount < 2) {
      setError("Multiple must contain at least 2 appointments.");
      return;
    }

    if (requestMode === "multiple" && multipleIntervalDays < 1) {
      setError("Multiple interval must be at least 1 day.");
      return;
    }

    const dates =
      requestMode === "multiple"
        ? proposedDates.length > 0
          ? Array.from(new Set(proposedDates.map((value) => String(value ?? "").trim()).filter(Boolean))).sort()
          : buildSeriesDates(selectedSlot, multipleCount, multipleIntervalDays)
        : [selectedSlot];
    if (dates.length === 0) {
      setError("Unable to build appointment dates.");
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      const response = await fetch("/api/appointments/extension-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appointmentId: appointment.id,
          serviceId,
          dates,
          note: note.trim(),
        }),
      });
      const body = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string; conflicts?: string[] };
      if (!response.ok || !body.ok) {
        if (response.status === 409 && Array.isArray(body.conflicts)) {
          const normalizedConflicts = body.conflicts
            .map((value) => String(value ?? "").trim())
            .filter((value) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))
            .filter((value): value is string => Boolean(value));
          setConflictDates(normalizedConflicts);
        }
        throw new Error(body.error ?? "Failed to send request.");
      }

      setConflictDates([]);
      onOpenChange(false);
      onRequested?.();
    } catch (caughtError) {
      const message = caughtError instanceof Error ? caughtError.message : "Failed to send request.";
      setError(message);
    } finally {
      setIsSubmitting(false);
    }
  }

  useEffect(() => {
    if (requestMode !== "multiple" || !selectedSlot) {
      setProposedDates([]);
      setConflictDates([]);
      return;
    }

    const generated = buildSeriesDates(selectedSlot, multipleCount, multipleIntervalDays);
    setProposedDates(generated);
    setConflictDates([]);
  }, [requestMode, selectedSlot, multipleCount, multipleIntervalDays]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Extend Appointment</DialogTitle>
          <DialogDescription>
            Send a follow-up booking request for {appointment?.patientName ?? "this patient"}.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-2">
          <div className="grid gap-2">
            <label className="text-sm font-medium text-slate-700">Service</label>
            <select
              value={serviceId}
              onChange={(event) => {
                setServiceId(event.target.value);
                setSlots([]);
                setSelectedSlot("");
              }}
              className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
              disabled={isLoadingServices || isSubmitting}
            >
              <option value="">{isLoadingServices ? "Loading services..." : "Select service"}</option>
              {services.map((service) => (
                <option key={service.id} value={service.id}>
                  {service.name} - {formatPhpAmount(service.price)} ({service.durationMinutes}min)
                </option>
              ))}
            </select>
          </div>

          <div className="grid gap-2">
            <label className="text-sm font-medium text-slate-700">Booking Type</label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setRequestMode("single")}
                disabled={isSubmitting}
                className={[
                  "rounded-md border px-3 py-2 text-sm",
                  requestMode === "single"
                    ? "border-[#1a73e8] bg-[#e8f1ff] text-[#1a73e8]"
                    : "border-slate-200 text-slate-700 hover:bg-slate-50",
                ].join(" ")}
              >
                One Appointment
              </button>
              <button
                type="button"
                onClick={() => setRequestMode("multiple")}
                disabled={isSubmitting}
                className={[
                  "rounded-md border px-3 py-2 text-sm",
                  requestMode === "multiple"
                    ? "border-[#1a73e8] bg-[#e8f1ff] text-[#1a73e8]"
                    : "border-slate-200 text-slate-700 hover:bg-slate-50",
                ].join(" ")}
              >
                Multiple
              </button>
            </div>
          </div>

          {requestMode === "multiple" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-2">
                <label className="text-sm font-medium text-slate-700">Total Appointments</label>
                <input
                  type="number"
                  min={2}
                  max={24}
                  value={multipleCount}
                  onChange={(event) => setMultipleCount(Number(event.target.value) || 2)}
                  className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
                  disabled={isSubmitting}
                />
              </div>
              <div className="grid gap-2">
                <label className="text-sm font-medium text-slate-700">Every (days)</label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={multipleIntervalDays}
                  onChange={(event) => setMultipleIntervalDays(Number(event.target.value) || 1)}
                  className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
                  disabled={isSubmitting}
                />
              </div>
            </div>
          ) : null}

          <div className="grid gap-2">
            <label className="text-sm font-medium text-slate-700">Date</label>
            <input
              type="date"
              min={getTodayIso()}
              value={date}
              onChange={(event) => {
                setDate(event.target.value);
                setSlots([]);
                setSelectedSlot("");
              }}
              className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
              disabled={isSubmitting}
            />
          </div>

          <div className="grid gap-2">
            <label className="text-sm font-medium text-slate-700">Time</label>
            <Button
              type="button"
              variant="outline"
              onClick={() => void loadSlots()}
              disabled={!canLoadSlots || isLoadingSlots || isSubmitting}
            >
              {isLoadingSlots ? "Loading slots..." : "Load Available Times"}
            </Button>
            {slots.length > 0 ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {slots.map((slot) => {
                  const isSelected = selectedSlot === slot.slot;
                  const isDisabled = slot.status !== "available";
                  return (
                    <button
                      key={slot.slot}
                      type="button"
                      disabled={isDisabled || isSubmitting}
                      onClick={() => setSelectedSlot(slot.slot)}
                      className={[
                        "rounded-md border px-3 py-2 text-sm transition",
                        isSelected
                          ? "border-[#1a73e8] bg-[#1a73e8] text-white"
                          : isDisabled
                            ? "cursor-not-allowed border-slate-300 bg-slate-100 text-slate-400"
                            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
                      ].join(" ")}
                    >
                      {toDisplaySlot(slot.slot)}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          {requestMode === "multiple" && proposedDates.length > 0 ? (
            <div className="grid gap-2">
              <label className="text-sm font-medium text-slate-700">Adjust Each Appointment (if needed)</label>
              <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3">
                {proposedDates.map((value, index) => {
                  const hasConflict = conflictDates.includes(value);
                  return (
                    <div key={`${value}-${index}`} className="grid gap-1">
                      <label className="text-xs font-medium text-slate-600">Appointment {index + 1}</label>
                      <input
                        type="datetime-local"
                        value={toDateTimeLocalInputValue(value)}
                        onChange={(event) => {
                          const nextValue = fromDateTimeLocalInputValue(event.target.value);
                          setProposedDates((current) => current.map((entry, entryIndex) => (entryIndex === index ? nextValue : entry)));
                          setConflictDates((current) => current.filter((entry) => entry !== value));
                        }}
                        className={[
                          "h-10 rounded-md border bg-white px-3 text-sm",
                          hasConflict ? "border-rose-400 text-rose-700" : "border-slate-200",
                        ].join(" ")}
                        disabled={isSubmitting}
                      />
                      {hasConflict ? (
                        <p className="text-xs text-rose-700">This date/time is already booked by another patient. Adjust this day.</p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div className="grid gap-2">
            <label className="text-sm font-medium text-slate-700">Note</label>
            <textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Follow-up notes for the patient"
              className="min-h-24 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
              disabled={isSubmitting}
            />
          </div>

          {error ? <p className="text-sm text-rose-700">{error}</p> : null}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="button" onClick={() => void submitRequest()} disabled={isSubmitting}>
            {isSubmitting ? "Sending..." : requestMode === "multiple" ? "Send Multiple Request" : "Send Request"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
