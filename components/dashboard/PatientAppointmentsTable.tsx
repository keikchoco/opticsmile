"use client";

import { useMemo, useState } from "react";
import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import AppointmentPaymentsModal from "@/components/dashboard/AppointmentPaymentsModal";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type AppointmentRow = {
  id: string;
  appointment_date: string;
  created_at: string;
  status: string;
  dentist_note?: string;
  forfeited_reason?: string;
  booking_hold_expires_at?: string;
  payment_status: "unpaid" | "partial" | "paid";
  outstanding_amount?: number;
  paid_amount?: number;
  dentist: string | null;
  branch: string | null;
  service_name: string | null;
  service_is_package?: boolean;
  service_package_base_price?: number;
  service_package_items?: Array<{ serviceId: string; intervalDays: number }>;
  dentist_id?: string | null;
  branch_id?: string | null;
  service_id?: string | null;
};

type SlotOption = {
  slot: string;
  status: "available" | "booked" | "overlap" | "unavailable";
};

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    maximumFractionDigits: 2,
  }).format(value);
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function toDisplaySlot(slot: string) {
  const date = new Date(slot);
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function getTodayIso() {
  return new Date().toISOString().slice(0, 10);
}

function toLocalDateKey(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatTimeOnly(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "-";
  }
  return date.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function statusClass(status: string) {
  if (status === "confirmed") return "bg-emerald-100 text-emerald-700";
  if (status === "completed") return "bg-blue-100 text-blue-700";
  if (status === "cancelled") return "bg-rose-100 text-rose-700";
  return "bg-amber-100 text-amber-700";
}

function paymentStatusClass(status: string) {
  if (status === "paid") return "bg-emerald-100 text-emerald-700";
  if (status === "partial") return "bg-amber-100 text-amber-700";
  return "bg-rose-100 text-rose-700";
}

function daysUntilNextSession(
  items: Array<{ serviceId: string; intervalDays: number }>,
  index: number,
): number | null {
  const currentOffset = Number(items[index]?.intervalDays ?? 0);
  const nextOffset = Number(items[index + 1]?.intervalDays);
  if (!Number.isFinite(nextOffset)) {
    return null;
  }
  return Math.max(0, nextOffset - currentOffset);
}

export default function PatientAppointmentsTable({
  appointments,
}: {
  appointments: AppointmentRow[];
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [cancelRow, setCancelRow] = useState<AppointmentRow | null>(null);
  const [moveRow, setMoveRow] = useState<AppointmentRow | null>(null);
  const [noteRow, setNoteRow] = useState<AppointmentRow | null>(null);
  const [moveDate, setMoveDate] = useState(getTodayIso());
  const [slots, setSlots] = useState<SlotOption[]>([]);
  const [selectedSlot, setSelectedSlot] = useState("");
  const [moveReason, setMoveReason] = useState("");
  const [isLoadingSlots, setIsLoadingSlots] = useState(false);
  const [pendingRescheduleEdit, setPendingRescheduleEdit] = useState<{
    requestId: string;
    appointmentId: string;
    appointmentLabel: string;
    existingSlot: string;
    existingReason: string;
  } | null>(null);
  const [isCheckingPendingRequest, setIsCheckingPendingRequest] =
    useState(false);
  const [isSubmittingMove, setIsSubmittingMove] = useState(false);
  const [requestsOpen, setRequestsOpen] = useState(false);
  const [requestsLoading, setRequestsLoading] = useState(false);
  const [requests, setRequests] = useState<any[]>([]);

  const unpaidAndOpenSet = useMemo(
    () =>
      new Set(
        appointments
          .filter(
            (row) =>
              (row.payment_status === "unpaid" ||
                row.payment_status === "partial") &&
              row.status !== "cancelled" &&
              row.status !== "completed",
          )
          .map((row) => row.id),
      ),
    [appointments],
  );
  const hasAvailableSlot = slots.some((slot) => slot.status === "available");
  const slotDisabled = !moveDate || isLoadingSlots || !hasAvailableSlot;
  const todayDateKey = toLocalDateKey(new Date().toISOString());
  const todayAppointments = useMemo(
    () =>
      appointments
        .filter(
          (appointment) =>
            toLocalDateKey(appointment.appointment_date) === todayDateKey,
        )
        .sort(
          (a, b) =>
            new Date(a.appointment_date).getTime() -
            new Date(b.appointment_date).getTime(),
        ),
    [appointments, todayDateKey],
  );

  async function cancelAppointment(appointmentId: string) {
    setBusyId(appointmentId);
    try {
      const response = await fetch(`/api/appointments/${appointmentId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ patientAction: "cancel" }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(body.error ?? "Failed to cancel appointment.");
      }
      toast.success("Appointment cancelled.");
      setCancelRow(null);
      router.refresh();
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Failed to cancel appointment.";
      toast.error(message);
    } finally {
      setBusyId(null);
    }
  }

  async function loadSlots() {
    if (
      !moveRow?.dentist_id ||
      !moveRow?.branch_id ||
      !moveRow?.service_id ||
      !moveDate
    ) {
      setSlots([]);
      return;
    }

    setIsLoadingSlots(true);
    try {
      const response = await fetch(
        `/api/appointments/slots?dentistId=${encodeURIComponent(moveRow.dentist_id)}&branchId=${encodeURIComponent(moveRow.branch_id)}&serviceId=${encodeURIComponent(moveRow.service_id)}&date=${encodeURIComponent(moveDate)}`,
      );
      const body = (await response.json().catch(() => [])) as
        | Array<string | SlotOption>
        | { error?: string };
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
          if (
            entry.status !== "available" &&
            entry.status !== "booked" &&
            entry.status !== "overlap" &&
            entry.status !== "unavailable"
          ) {
            return null;
          }
          return { slot: entry.slot, status: entry.status };
        })
        .filter((slot): slot is SlotOption => Boolean(slot));

      setSlots(mapped);
      setSelectedSlot("");
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to load slots.";
      toast.error(message);
      setSlots([]);
      setSelectedSlot("");
    } finally {
      setIsLoadingSlots(false);
    }
  }

  async function submitMoveAppointment(existingRequestId?: string | null) {
    if (!moveRow || !selectedSlot) {
      toast.error("Select a new time slot.");
      return;
    }

    setBusyId(moveRow.id);
    setIsSubmittingMove(true);
    try {
      // Create a reschedule request instead of immediately changing
      const response = await fetch(`/api/appointments/requests`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appointmentId: moveRow.id,
          type: "reschedule",
          requestedSlot: selectedSlot,
          reason: moveReason,
          existingRequestId: existingRequestId ?? null,
        }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(body.error ?? "Failed to submit reschedule request.");
      }
      toast.success(
        existingRequestId
          ? "Reschedule request updated. You will be notified when approved."
          : "Reschedule request submitted. You will be notified when approved.",
      );
      setMoveRow(null);
      setSlots([]);
      setSelectedSlot("");
      setMoveReason("");
      setPendingRescheduleEdit(null);
      router.refresh();
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Failed to submit reschedule request.";
      toast.error(message);
    } finally {
      setBusyId(null);
      setIsSubmittingMove(false);
    }
  }

  async function moveAppointment() {
    if (!moveRow || !selectedSlot) {
      toast.error("Select a new time slot.");
      return;
    }

    setIsCheckingPendingRequest(true);
    try {
      const response = await fetch(`/api/appointments/requests`);
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(body.error ?? "Failed to load requests.");
      }

      const existingRequest = Array.isArray(body)
        ? body.find((request) => {
            const requestAppointmentId = String(
              request?.appointment_id ?? request?.appointment_doc?._id ?? "",
            );
            const requestedByRole = String(request?.requested_by_role ?? "");
            const requestedByLegacy = String(request?.requested_by ?? "");
            return (
              requestAppointmentId === moveRow.id &&
              String(request?.type ?? "") === "reschedule" &&
              (requestedByRole === "patient" || requestedByLegacy === "patient")
            );
          })
        : null;

      if (existingRequest?._id) {
        setPendingRescheduleEdit({
          requestId: String(existingRequest._id),
          appointmentId: moveRow.id,
          appointmentLabel: `${formatDate(moveRow.appointment_date)} - ${moveRow.service_name ?? "Appointment"}`,
          existingSlot: String(existingRequest.requested_slot ?? ""),
          existingReason: String(existingRequest.reason ?? ""),
        });
        return;
      }

      await submitMoveAppointment();
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Failed to submit reschedule request.";
      toast.error(message);
    } finally {
      setIsCheckingPendingRequest(false);
    }
  }

  async function fetchRequests() {
    setRequestsLoading(true);
    try {
      const res = await fetch(`/api/appointments/requests`);
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "Failed to load requests.");
      if (Array.isArray(body)) setRequests(body);
      else setRequests([]);
    } catch (err) {
      setRequests([]);
      const message =
        err instanceof Error ? err.message : "Failed to load requests.";
      toast.error(message);
    } finally {
      setRequestsLoading(false);
    }
  }

  async function handleReviewRequest(
    requestId: string,
    action: "approve" | "deny",
  ) {
    try {
      setBusyId(requestId);
      const res = await fetch(
        `/api/appointments/requests/${encodeURIComponent(requestId)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
        },
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "Failed to review request.");
      toast.success(`Request ${action}ed.`);
      void fetchRequests();
      router.refresh();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to review request.";
      toast.error(message);
    } finally {
      setBusyId(null);
    }
  }

  useEffect(() => {
    if (requestsOpen) void fetchRequests();
  }, [requestsOpen]);

  return (
    <>
      <div className="mb-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="text-base font-semibold text-slate-800">
            Today&apos;s Appointments
          </h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setRequestsOpen(true)}
              className="rounded-md border border-slate-200 px-3 py-1 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Requests
            </button>
          </div>
          <p className="text-sm text-slate-500">
            {todayAppointments.length} scheduled today
          </p>
        </div>

        {todayAppointments.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 bg-white px-4 py-5 text-sm text-slate-500">
            You have no appointments scheduled for today.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <Table>
              <TableHeader>
                <TableRow className="bg-slate-50">
                  <TableHead>Time</TableHead>
                  <TableHead>Branch</TableHead>
                  <TableHead>Dentist</TableHead>
                  <TableHead>Service</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Payment</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {todayAppointments.map((appointment) => (
                  <TableRow key={`today-${appointment.id}`}>
                    <TableCell className="font-medium text-slate-900">
                      {formatTimeOnly(appointment.appointment_date)}
                    </TableCell>
                    <TableCell>
                      {appointment.branch ?? "Unknown Branch"}
                    </TableCell>
                    <TableCell>
                      {appointment.dentist ?? "Unassigned Dentist"}
                    </TableCell>
                    <TableCell>
                      {appointment.service_name ?? "Unknown Service"}
                    </TableCell>
                    <TableCell>
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-medium capitalize ${statusClass(appointment.status)}`}
                      >
                        {appointment.status}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-medium capitalize ${paymentStatusClass(appointment.payment_status)}`}
                      >
                        {appointment.payment_status}
                      </span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      <Table>
        <TableHeader>
          <TableRow className="bg-slate-50">
            <TableHead>Date</TableHead>
            <TableHead>Created At</TableHead>
            <TableHead>Branch</TableHead>
            <TableHead>Dentist</TableHead>
            <TableHead>Service</TableHead>
            <TableHead>Appointment Status</TableHead>
            <TableHead>Payment Status</TableHead>
            <TableHead className="text-right">Paid</TableHead>
            <TableHead className="text-right">Balance</TableHead>
            <TableHead className="text-center">Payment</TableHead>
            <TableHead className="text-center">Receipts</TableHead>
            <TableHead className="text-center">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {appointments.map((appointment) => {
            const canManage = unpaidAndOpenSet.has(appointment.id);
            const isForfeitedByTimeout =
              appointment.status === "cancelled" &&
              appointment.forfeited_reason === "downpayment_timeout";
            const hasDentistNote =
              String(appointment.dentist_note ?? "").trim().length > 0;
            const hasAnyAction = hasDentistNote || canManage;

            return (
              <TableRow key={appointment.id}>
                <TableCell className="font-medium text-slate-900">
                  {formatDate(appointment.appointment_date)}
                </TableCell>
                <TableCell className="text-slate-600">
                  {formatDate(appointment.created_at)}
                </TableCell>
                <TableCell>{appointment.branch ?? "Unknown Branch"}</TableCell>
                <TableCell>
                  {appointment.dentist ?? "Unassigned Dentist"}
                </TableCell>
                <TableCell>
                  <div className="space-y-1">
                    <p>{appointment.service_name ?? "Unknown Service"}</p>
                    {appointment.service_is_package ? (
                      <p className="text-xs font-medium text-indigo-700">
                        Package
                      </p>
                    ) : null}
                    {appointment.service_is_package &&
                    Array.isArray(appointment.service_package_items) &&
                    appointment.service_package_items.length > 0 ? (
                      <div className="space-y-0.5 text-xs text-slate-500">
                        {appointment.service_package_items.map(
                          (item, index) => (
                            <p
                              key={`${appointment.id}-pkg-${item.serviceId}-${index}`}
                            >
                              Session {index + 1}:{" "}
                              {(() => {
                                const gapToNext = daysUntilNextSession(
                                  appointment.service_package_items ?? [],
                                  index,
                                );
                                if (gapToNext === null) {
                                  return "Last session";
                                }
                                return `next session in ${gapToNext} day${gapToNext === 1 ? "" : "s"}`;
                              })()}
                            </p>
                          ),
                        )}
                        <p>
                          Auto total:{" "}
                          {formatCurrency(
                            Number(appointment.service_package_base_price ?? 0),
                          )}
                        </p>
                      </div>
                    ) : null}
                  </div>
                </TableCell>
                <TableCell>
                  <div className="space-y-1">
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-medium capitalize ${statusClass(appointment.status)}`}
                    >
                      {appointment.status}
                    </span>
                    {isForfeitedByTimeout ? (
                      <p className="text-xs text-rose-700">
                        Slot forfeited: unpaid after 15 minutes.
                      </p>
                    ) : null}
                  </div>
                </TableCell>
                <TableCell>
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-medium capitalize ${paymentStatusClass(appointment.payment_status)}`}
                  >
                    {appointment.payment_status}
                  </span>
                </TableCell>
                <TableCell className="text-right">
                  {formatCurrency(Number(appointment.paid_amount ?? 0))}
                </TableCell>
                <TableCell className="text-right font-medium text-slate-900">
                  {formatCurrency(Number(appointment.outstanding_amount ?? 0))}
                </TableCell>
                <TableCell className="text-center">
                  {appointment.status === "cancelled" ? (
                    <span className="text-xs font-medium text-slate-400">
                      Cancelled
                    </span>
                  ) : appointment.payment_status === "unpaid" ? (
                    <Link
                      href={`/dashboard/patient/billing?appointmentId=${encodeURIComponent(appointment.id)}`}
                      className="inline-flex rounded-md border border-[#1a73e8] px-3 py-1.5 text-xs font-medium text-[#1a73e8] transition hover:bg-blue-50"
                    >
                      Pay
                    </Link>
                  ) : appointment.payment_status === "partial" ? (
                    <span className="text-xs font-medium text-amber-700">
                      Partially Paid
                    </span>
                  ) : (
                    <span className="text-xs font-medium text-slate-400">
                      Paid
                    </span>
                  )}
                </TableCell>
                <TableCell className="text-center">
                  {appointment.payment_status === "unpaid" ? (
                    <span className="text-xs text-slate-400">-</span>
                  ) : (
                    <AppointmentPaymentsModal
                      appointmentId={appointment.id}
                      label="View"
                      className="inline-flex rounded-md border border-[#1a73e8] px-2.5 py-1 text-xs font-medium text-[#1a73e8] transition hover:bg-blue-50"
                    />
                  )}
                </TableCell>
                <TableCell className="text-center">
                  <div className="flex items-center justify-center gap-2">
                    {hasDentistNote ? (
                      <button
                        type="button"
                        onClick={() => setNoteRow(appointment)}
                        className="rounded-md border border-[#1a73e8]/30 px-2.5 py-1 text-xs font-medium text-[#1a73e8] hover:bg-blue-50"
                      >
                        Note
                      </button>
                    ) : null}
                    {canManage ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setMoveRow(appointment);
                            setMoveDate(getTodayIso());
                            setSlots([]);
                            setSelectedSlot("");
                          }}
                          className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          disabled={
                            busyId === appointment.id ||
                            !appointment.dentist_id ||
                            !appointment.branch_id ||
                            !appointment.service_id
                          }
                        >
                          Reschedule
                        </button>
                        <button
                          type="button"
                          onClick={() => setCancelRow(appointment)}
                          className="rounded-md border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                          disabled={busyId === appointment.id}
                        >
                          Cancel
                        </button>
                      </>
                    ) : null}
                    {!hasAnyAction ? (
                      <span className="text-xs text-slate-400">No actions</span>
                    ) : null}
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      <Dialog
        open={Boolean(noteRow)}
        onOpenChange={(open) => !open && setNoteRow(null)}
      >
        <DialogContent className="flex max-h-[90vh] max-w-lg flex-col gap-2">
          <DialogHeader>
            <DialogTitle>Dentist Note</DialogTitle>
            <DialogDescription>
              {noteRow
                ? `Appointment on ${formatDate(noteRow.appointment_date)}`
                : ""}
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="rounded-md border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
              <p className="whitespace-pre-wrap wrap-break-word">
                {noteRow
                  ? String(noteRow.dentist_note ?? "").trim() ||
                    "No note from dentist yet."
                  : ""}
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setNoteRow(null)}
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(moveRow)}
        onOpenChange={(open) => !open && setMoveRow(null)}
      >
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Move Appointment</DialogTitle>
            <DialogDescription>
              Select a new date and time for your appointment.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="grid gap-2">
              <label className="text-sm font-medium text-slate-700">Date</label>
              <input
                type="date"
                min={getTodayIso()}
                value={moveDate}
                onChange={(event) => {
                  setMoveDate(event.target.value);
                  setSlots([]);
                  setSelectedSlot("");
                }}
                className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
              />
            </div>

            <Button
              type="button"
              variant="outline"
              onClick={() => void loadSlots()}
              disabled={!moveDate || isLoadingSlots}
            >
              {isLoadingSlots ? "Loading slots..." : "Load Available Times"}
            </Button>

            <div className="rounded-xl border border-[#dbe8f8] bg-[#fbfdff] p-4 shadow-sm">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-[#123e70]">
                  Time Selection (30-minute intervals)
                </p>
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-1 font-medium text-emerald-700">
                    Open
                  </span>
                  <span className="rounded-full border border-red-200 bg-red-50 px-2 py-1 font-medium text-red-700">
                    Booked
                  </span>
                  <span className="rounded-full border border-slate-300 bg-slate-200 px-2 py-1 font-medium text-slate-600">
                    Blocked
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                {slots.length === 0 ? (
                  <p className="col-span-full rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-500">
                    {isLoadingSlots
                      ? "Loading available slots..."
                      : moveDate
                        ? "No time slots found for this date."
                        : "Pick a date to load time options."}
                  </p>
                ) : (
                  slots.map((slot) => {
                    const isSelected = selectedSlot === slot.slot;
                    const isDisabled = slot.status !== "available";
                    const blockedReason = (() => {
                      if (!isDisabled) {
                        return "";
                      }

                      if (slot.status === "booked") {
                        return "This slot is already booked.";
                      }

                      return "Not enough continuous time for this appointment service.";
                    })();

                    const buttonClass = isSelected
                      ? "border-[#1a73e8] bg-[#1a73e8] text-white shadow-[0_0_0_2px_rgba(26,115,232,0.18)]"
                      : slot.status === "booked"
                        ? "cursor-not-allowed border-red-200 bg-red-100 text-red-700"
                        : slot.status === "available"
                          ? "border-[#cfe0f5] bg-white text-[#1f3d63] hover:-translate-y-[1px] hover:border-[#9fc0e8] hover:bg-[#f4f9ff]"
                          : "cursor-not-allowed border-slate-300 bg-slate-300/60 text-slate-600 opacity-70";

                    return (
                      <div
                        key={slot.slot}
                        title={blockedReason || undefined}
                        className={
                          isDisabled ? "cursor-not-allowed" : undefined
                        }
                      >
                        <button
                          type="button"
                          disabled={isDisabled}
                          onClick={() => setSelectedSlot(slot.slot)}
                          className={`w-full rounded-lg border px-3 py-2 text-sm font-medium transition ${buttonClass}`}
                        >
                          {toDisplaySlot(slot.slot)}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>

              {slotDisabled ? (
                <p className="mt-3 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
                  Select a different date to find open slots.
                </p>
              ) : null}
            </div>

            <div>
              <label className="text-sm font-medium text-slate-700">
                Reason (optional)
              </label>
              <textarea
                value={moveReason}
                onChange={(e) => setMoveReason(e.target.value)}
                placeholder="Enter a brief reason for requesting reschedule"
                className="mt-2 h-24 w-full rounded-md border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setMoveRow(null)}
            >
              Close
            </Button>
            <Button
              type="button"
              onClick={() => void moveAppointment()}
              disabled={
                !selectedSlot ||
                (moveRow ? busyId === moveRow.id : false) ||
                isCheckingPendingRequest ||
                isSubmittingMove
              }
            >
              {isCheckingPendingRequest
                ? "Checking..."
                : isSubmittingMove
                  ? "Submitting..."
                  : "Move Appointment"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(pendingRescheduleEdit)}
        onOpenChange={(open) => !open && setPendingRescheduleEdit(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Update Existing Reschedule Request?</DialogTitle>
            <DialogDescription>
              You already have a pending reschedule request for this
              appointment. If you continue, the existing request will be updated
              with the new time and reason.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <p className="font-medium">Appointment</p>
            <p>
              {pendingRescheduleEdit
                ? pendingRescheduleEdit.appointmentLabel
                : ""}
            </p>
            <p className="text-xs text-amber-800">
              This keeps the same pending request instead of creating a new one.
            </p>
          </div>

          <div className="space-y-3 rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="rounded-md border border-slate-200 bg-white p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Current request
                </p>
                <p className="mt-1 text-sm text-slate-900">
                  {pendingRescheduleEdit?.existingSlot
                    ? formatDate(pendingRescheduleEdit.existingSlot)
                    : "No slot saved yet"}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {pendingRescheduleEdit?.existingReason?.trim()
                    ? pendingRescheduleEdit.existingReason
                    : "No reason provided"}
                </p>
              </div>

              <div className="rounded-md border border-slate-200 bg-white p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  New selection
                </p>
                <p className="mt-1 text-sm text-slate-900">
                  {selectedSlot
                    ? formatDate(selectedSlot)
                    : "No new slot selected"}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {moveReason.trim() ? moveReason : "No new reason provided"}
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-500">
              Confirming will overwrite the pending request with the new
              selection and keep it in pending status.
            </p>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setPendingRescheduleEdit(null)}
              disabled={isSubmittingMove}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() =>
                void submitMoveAppointment(
                  pendingRescheduleEdit?.requestId ?? null,
                )
              }
              disabled={isSubmittingMove || !pendingRescheduleEdit}
              className="bg-[#1a73e8] hover:bg-[#1666cd]"
            >
              {isSubmittingMove ? "Updating..." : "Edit Existing Request"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={requestsOpen}
        onOpenChange={(open) => !open && setRequestsOpen(false)}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Appointment Requests</DialogTitle>
            <DialogDescription>
              Requests related to your appointments (approval, reschedule,
              cancellation).
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            {requestsLoading ? (
              <p className="text-sm text-slate-500">Loading requests...</p>
            ) : requests.length === 0 ? (
              <p className="text-sm text-slate-500">No requests found.</p>
            ) : (
              <div className="space-y-2">
                {requests.map((r) => {
                  const id = String(r._id ?? r.id ?? "");
                  const appt = r.appointment_doc ?? {};
                  const requestedBy = String(
                    r.requested_by ?? r.requested_by_name ?? "",
                  );
                  const requestedByRole = String(r.requested_by_role ?? "");
                  const status = String(r.status ?? "");
                  return (
                    <div
                      key={id}
                      className="rounded-md border border-slate-200 bg-white p-3"
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <p className="text-sm font-medium">
                            {r.type} request
                          </p>
                          <p className="text-xs text-slate-500">
                            For appointment: {String(appt._id ?? "")}
                          </p>
                          {r.requested_slot ? (
                            <p className="text-xs text-slate-500">
                              Requested slot: {String(r.requested_slot)}
                            </p>
                          ) : null}
                          {r.reason ? (
                            <p className="mt-1 text-sm text-slate-700">
                              Reason: {String(r.reason)}
                            </p>
                          ) : null}
                        </div>
                        <div className="flex flex-col items-end gap-2">
                          <p className="text-xs text-slate-500">
                            By: {requestedBy}
                          </p>
                          <p className="text-xs font-medium">{status}</p>
                        </div>
                      </div>

                      {requestedByRole !== "patient" && status === "pending" ? (
                        <div className="mt-3 flex gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              void handleReviewRequest(id, "approve")
                            }
                            disabled={busyId === id}
                            className="rounded-md border border-emerald-200 px-3 py-1 text-sm font-medium text-emerald-700 hover:bg-emerald-50"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleReviewRequest(id, "deny")}
                            disabled={busyId === id}
                            className="rounded-md border border-rose-200 px-3 py-1 text-sm font-medium text-rose-700 hover:bg-rose-50"
                          >
                            Deny
                          </button>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setRequestsOpen(false)}
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(cancelRow)}
        onOpenChange={(open) => !open && setCancelRow(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Cancel Appointment?</DialogTitle>
            <DialogDescription>
              This will cancel your appointment scheduled on{" "}
              {cancelRow ? formatDate(cancelRow.appointment_date) : ""}.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter>
            <div className="grid lg:grid-cols-2 gap-2">
              <div className="w-full col-span-2">
                {cancelRow && cancelRow.payment_status !== "unpaid" ? (
                  <p className="mb-3 rounded-md border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
                    Warning: Your downpayment or partial payment is
                    non-refundable. Cancelling will forfeit payments according
                    to clinic policy.
                  </p>
                ) : null}
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCancelRow(null)}
                disabled={cancelRow ? busyId === cancelRow.id : false}
              >
                Keep Appointment
              </Button>
              <Button
                type="button"
                onClick={() => {
                  if (cancelRow) {
                    void cancelAppointment(cancelRow.id);
                  }
                }}
                disabled={cancelRow ? busyId === cancelRow.id : true}
                className="bg-rose-600 text-white hover:bg-rose-700"
              >
                {cancelRow && busyId === cancelRow.id
                  ? "Cancelling..."
                  : "Yes, Cancel"}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
