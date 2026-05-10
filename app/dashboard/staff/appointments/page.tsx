"use client";

import { useEffect, useState, type MouseEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ComboBox } from "@/components/ui/combobox";
import ExtendAppointmentDialog from "@/components/dashboard/ExtendAppointmentDialog";
import AppointmentPaymentsModal from "@/components/dashboard/AppointmentPaymentsModal";
import { HandCoins, Pencil, Plus, CalendarPlus, Bell, MoreHorizontal, RefreshCw } from "lucide-react";

type Appointment = {
  id: string;
  patient: string;
  patient_id?: string | null;
  dentist: string | null;
  dentist_id: string | null;
  branch_id?: string | null;
  appointment_date: string;
  created_at: string;
  status: string;
  payment_status?: "unpaid" | "partial" | "paid";
  payment_status_overridden?: boolean;
  paid_amount?: number;
  outstanding_amount?: number;
  service_price?: number;
  branch?: string | null;
  service_name?: string | null;
  original_service_price?: number;
  discount_type?: "percent" | "flat" | null;
  discount_value?: number;
  discount_amount?: number;
  discount_reason?: string;
};

type Dentist = { id: string; name: string };
type Service = { id: string; name: string; durationMinutes: number; price: number };
type Patient = { id: string; name: string; email?: string };
type SlotOption = { slot: string; status: "available" | "booked" | "overlap" | "unavailable" };

const statusOptions = ["pending", "confirmed", "completed", "cancelled"] as const;

function statusChipClass(status: string) {
  if (status === "confirmed") return "bg-emerald-100 text-emerald-700";
  if (status === "completed") return "bg-blue-100 text-blue-700";
  if (status === "cancelled") return "bg-rose-100 text-rose-700";
  return "bg-amber-100 text-amber-700";
}

function paymentChipClass(status: string) {
  if (status === "paid") return "bg-emerald-100 text-emerald-700";
  if (status === "partial") return "bg-amber-100 text-amber-700";
  return "bg-rose-100 text-rose-700";
}

function formatPhpAmount(amount: number) {
  return `PHP ${amount.toFixed(2)}`;
}

function toDisplaySlot(slot: string) {
  const date = new Date(slot);
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: true });
}

function addMinutesToSlot(slot: string, minutes: number): string {
  const date = new Date(slot);
  date.setMinutes(date.getMinutes() + minutes);
  return date.toISOString();
}

function getOccupiedSlots(startSlot: string, durationMinutes: number): Set<string> {
  const occupied = new Set<string>();
  for (let i = 0; i < durationMinutes / 30; i++) {
    occupied.add(addMinutesToSlot(startSlot, i * 30));
  }
  return occupied;
}

function getTodayIso() {
  const today = new Date();
  return today.toISOString().split("T")[0];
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
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: true });
}

function formatPatientOptionLabel(patient: Patient) {
  const name = String(patient.name ?? "").trim();
  const email = String(patient.email ?? "").trim();
  if (!email) {
    return name;
  }
  return `${name} (${email})`;
}

export default function StaffAppointmentsPage() {
  const [rows, setRows] = useState<Appointment[]>([]);
  const [dentists, setDentists] = useState<Dentist[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [isRefreshingPatients, setIsRefreshingPatients] = useState(false);
  const [slots, setSlots] = useState<SlotOption[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [staffBranchId, setStaffBranchId] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | string>("all");
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<"all" | "unpaid" | "partial" | "paid">("all");
  const [query, setQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingStatus, setEditingStatus] = useState<"pending" | "confirmed" | "completed" | "cancelled">("pending");
  const [editingDateTime, setEditingDateTime] = useState("");
  const [editingPaymentStatus, setEditingPaymentStatus] = useState<"unpaid" | "partial" | "paid">("unpaid");

  function toDateTimeLocalValue(value: string) {
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
      return value;
    }
    const date = new Date(value);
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
  const [editingDiscountType, setEditingDiscountType] = useState<"none" | "percent" | "flat">("none");
  const [editingDiscountValue, setEditingDiscountValue] = useState("");
  const [editingDiscountReason, setEditingDiscountReason] = useState("");
  const [isEditSaving, setIsEditSaving] = useState(false);
  const [onsitePaymentRow, setOnsitePaymentRow] = useState<Appointment | null>(null);
  const [onsitePaymentNote, setOnsitePaymentNote] = useState("");
  const [onsiteDiscountType, setOnsiteDiscountType] = useState<"none" | "percent" | "flat">("none");
  const [onsiteDiscountValue, setOnsiteDiscountValue] = useState("");
  const [onsiteDiscountReason, setOnsiteDiscountReason] = useState("");
  const [isOnsitePaymentSaving, setIsOnsitePaymentSaving] = useState(false);
  const [sendingReminderFor, setSendingReminderFor] = useState<string | null>(null);
  const [actionMenu, setActionMenu] = useState<{
    row: Appointment;
    top: number;
    left: number;
    openUp: boolean;
  } | null>(null);
  const [batchReminderOpen, setBatchReminderOpen] = useState(false);
  const [batchReminderScope, setBatchReminderScope] = useState<"today" | "tomorrow" | "both">("tomorrow");
  const [isSendingBatchReminder, setIsSendingBatchReminder] = useState(false);
  const [requestsOpen, setRequestsOpen] = useState(false);
  const [requestsLoading, setRequestsLoading] = useState(false);
  const [requests, setRequests] = useState<any[]>([]);
  const [extendAppointment, setExtendAppointment] = useState<Appointment | null>(null);
  const [createForm, setCreateForm] = useState({
    patientId: "",
    dentistId: "",
    serviceId: "",
    date: getTodayIso(),
    selectedSlot: "",
    notes: "",
  });

  const closeActionMenu = () => setActionMenu(null);
  const openActionMenu = (event: MouseEvent<HTMLButtonElement>, row: Appointment) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const viewportPadding = 8;
    const estimatedMenuHeight = 210;
    const openUp = rect.bottom + estimatedMenuHeight > window.innerHeight - viewportPadding;

    setActionMenu({
      row,
      left: Math.min(rect.right, window.innerWidth - viewportPadding),
      top: openUp ? Math.max(viewportPadding, rect.top - viewportPadding) : rect.bottom + viewportPadding,
      openUp,
    });
  };
  const pageSize = 10;

  async function load() {
    setLoading(true);
    try {
      const [appointmentsRes, dentistsRes, servicesRes, patientsRes] = await Promise.all([
        fetch("/api/appointments"),
        fetch("/api/dentists"),
        fetch("/api/services"),
        fetch("/api/patients"),
      ]);
      const profileRes = await fetch("/api/profile");
      const appointmentsBody = (await appointmentsRes.json().catch(() => [])) as Appointment[] | { error?: string };
      const dentistsBody = (await dentistsRes.json().catch(() => [])) as Dentist[] | { error?: string };
      const servicesBody = (await servicesRes.json().catch(() => [])) as Service[] | { error?: string };
      const patientsBody = (await patientsRes.json().catch(() => [])) as Patient[] | { error?: string };
      const profileBody = (await profileRes.json().catch(() => ({}))) as { branchId?: string | null };

      if (!appointmentsRes.ok || !Array.isArray(appointmentsBody)) {
        const message = !Array.isArray(appointmentsBody) ? appointmentsBody.error : undefined;
        throw new Error(message ?? "Failed to load appointments.");
      }

      if (!dentistsRes.ok || !Array.isArray(dentistsBody)) {
        const message = !Array.isArray(dentistsBody) ? dentistsBody.error : undefined;
        throw new Error(message ?? "Failed to load dentists.");
      }

      if (!servicesRes.ok || !Array.isArray(servicesBody)) {
        const message = !Array.isArray(servicesBody) ? servicesBody.error : undefined;
        throw new Error(message ?? "Failed to load services.");
      }

      setRows(appointmentsBody);
      setDentists(dentistsBody);
      setServices(servicesBody);
      setPatients(Array.isArray(patientsBody) ? patientsBody : []);
      setStaffBranchId(typeof profileBody.branchId === "string" ? profileBody.branchId : "");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to load data.";
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }

  async function fetchSlots() {
    if (!createForm.dentistId || !createForm.serviceId || !createForm.date || !staffBranchId) {
      setSlots([]);
      return;
    }

    setSlotsLoading(true);
    try {
      const response = await fetch(
        `/api/appointments/slots?dentistId=${encodeURIComponent(createForm.dentistId)}&branchId=${encodeURIComponent(staffBranchId)}&serviceId=${encodeURIComponent(createForm.serviceId)}&date=${encodeURIComponent(createForm.date)}`,
      );
      const data = await response.json();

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
      setCreateForm((prev) => ({ ...prev, selectedSlot: "" }));
    } catch (error) {
      console.error("Failed to fetch slots:", error);
      setSlots([]);
    } finally {
      setSlotsLoading(false);
    }
  }

  async function refreshPatients() {
    setIsRefreshingPatients(true);
    try {
      const response = await fetch("/api/patients");
      const body = (await response.json().catch(() => [])) as Patient[] | { error?: string };
      if (!response.ok || !Array.isArray(body)) {
        const message = !Array.isArray(body) ? body.error : undefined;
        throw new Error(message ?? "Failed to refresh patients.");
      }

      setPatients(body);
      toast.success("Patient list refreshed");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to refresh patients.";
      toast.error(message);
    } finally {
      setIsRefreshingPatients(false);
    }
  }

  async function handleCreateWalkIn() {
    if (!createForm.patientId || !createForm.dentistId || !createForm.serviceId || !createForm.date || !createForm.selectedSlot) {
      toast.error("Please fill in all required fields");
      return;
    }

    if (!staffBranchId) {
      toast.error("Unable to resolve assigned branch for this staff account.");
      return;
    }

    setIsCreating(true);
    try {
      const response = await fetch("/api/appointments/walkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId: createForm.patientId,
          branchId: staffBranchId,
          dentistId: createForm.dentistId,
          serviceId: createForm.serviceId,
          date: createForm.selectedSlot,
          notes: createForm.notes.trim(),
        }),
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Failed to create walk-in appointment");
      }

      toast.success("Walk-in appointment created successfully");
      setIsCreateOpen(false);
      setCreateForm({
        patientId: "",
        dentistId: "",
        serviceId: "",
        date: getTodayIso(),
        selectedSlot: "",
        notes: "",
      });
      setSlots([]);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create appointment");
    } finally {
      setIsCreating(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function assignDentist(appointmentId: string, dentistId: string) {
    try {
      const response = await fetch(`/api/appointments/${appointmentId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dentistId }),
      });
      const body = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!response.ok || !body.ok) {
        throw new Error(body.error ?? "Failed to assign dentist.");
      }
      toast.success("Dentist assigned.");
      await load();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to assign dentist.";
      toast.error(message);
    }
  }

  function openEditModal(row: Appointment) {
    setEditingId(row.id);
    setEditingStatus((row.status as "pending" | "confirmed" | "completed" | "cancelled") ?? "pending");
    setEditingDateTime(toDateTimeLocalValue(row.appointment_date));
    setEditingPaymentStatus(row.payment_status ?? "unpaid");
    const hasDiscount = Number(row.discount_amount ?? 0) > 0;
    setEditingDiscountType(hasDiscount ? (row.discount_type ?? "flat") : "none");
    setEditingDiscountValue(hasDiscount ? String(Number(row.discount_value ?? row.discount_amount ?? 0)) : "");
    setEditingDiscountReason(String(row.discount_reason ?? ""));
  }

  async function saveEditModal() {
    if (!editingId) {
      return;
    }

    setIsEditSaving(true);
    try {
      const currentAppointment = rows.find((row) => row.id === editingId) ?? null;
      const currentDateTime = currentAppointment ? toDateTimeLocalValue(currentAppointment.appointment_date) : "";
      const shouldRequestReschedule = Boolean(editingDateTime && editingDateTime !== currentDateTime);

      const statusResponse = await fetch(`/api/appointments/${editingId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: editingStatus }),
      });
      const statusBody = (await statusResponse.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!statusResponse.ok || !statusBody.ok) {
        throw new Error(statusBody.error ?? "Failed to update appointment status.");
      }

      if (shouldRequestReschedule) {
        const requestResponse = await fetch("/api/appointments/requests", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            appointmentId: editingId,
            type: "reschedule",
            requestedSlot: editingDateTime,
            reason: "Requested by staff from appointment edit.",
          }),
        });
        const requestBody = (await requestResponse.json().catch(() => ({}))) as { ok?: boolean; error?: string };
        if (!requestResponse.ok || !requestBody.ok) {
          throw new Error(requestBody.error ?? "Failed to submit reschedule request.");
        }
      }

      const paymentResponse = await fetch(`/api/appointments/${editingId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentStatus: editingPaymentStatus }),
      });
      const paymentBody = (await paymentResponse.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!paymentResponse.ok || !paymentBody.ok) {
        throw new Error(paymentBody.error ?? "Failed to update payment status.");
      }

      const parsedDiscountValue = Number(editingDiscountValue);
      const discountPayload =
        editingDiscountType === "none" || !Number.isFinite(parsedDiscountValue) || parsedDiscountValue <= 0
          ? null
          : {
              type: editingDiscountType,
              value: parsedDiscountValue,
              reason: editingDiscountReason.trim(),
            };

      const discountResponse = await fetch(`/api/appointments/${editingId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ billingDiscount: discountPayload }),
      });
      const discountBody = (await discountResponse.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!discountResponse.ok || !discountBody.ok) {
        throw new Error(discountBody.error ?? "Failed to update billing discount.");
      }

      toast.success(
        shouldRequestReschedule
          ? "Appointment updated. Reschedule request sent for patient approval."
          : "Appointment updated.",
      );
      setEditingId(null);
      setEditingDiscountType("none");
      setEditingDiscountValue("");
      setEditingDiscountReason("");
      await load();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to update appointment.";
      toast.error(message);
    } finally {
      setIsEditSaving(false);
    }
  }

  async function settleOnsitePayment() {
    if (!onsitePaymentRow) {
      return;
    }

    setIsOnsitePaymentSaving(true);
    try {
      const parsedDiscountValue = Number(onsiteDiscountValue);
      const onsiteBillingDiscount =
        onsiteDiscountType === "none" || !Number.isFinite(parsedDiscountValue) || parsedDiscountValue <= 0
          ? null
          : {
              type: onsiteDiscountType,
              value: parsedDiscountValue,
              reason: onsiteDiscountReason.trim(),
            };

      const response = await fetch(`/api/appointments/${onsitePaymentRow.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          settleOnsitePayment: true,
          onsitePaymentNote: onsitePaymentNote.trim(),
          onsiteBillingDiscount,
        }),
      });

      const body = (await response.json().catch(() => ({}))) as { error?: string; settledAmount?: number };
      if (!response.ok) {
        throw new Error(body.error ?? "Failed to settle onsite payment.");
      }

      toast.success(
        `Onsite payment recorded${typeof body.settledAmount === "number" ? `: ${formatPhpAmount(body.settledAmount)}` : ""}.`,
      );
      setOnsitePaymentRow(null);
      setOnsitePaymentNote("");
      setOnsiteDiscountType("none");
      setOnsiteDiscountValue("");
      setOnsiteDiscountReason("");
      await load();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to settle onsite payment.";
      toast.error(message);
    } finally {
      setIsOnsitePaymentSaving(false);
    }
  }

  async function handleSendReminder(appointmentId: string) {
    if (!appointmentId) return;

    setSendingReminderFor(appointmentId);
    try {
      const response = await fetch(`/api/appointments/${appointmentId}/remind`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "Failed to send reminder");
      }

      toast.success("Reminder email sent successfully");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to send reminder");
    } finally {
      setSendingReminderFor(null);
    }
  }

  async function handleSendBatchReminder() {
    setIsSendingBatchReminder(true);
    try {
      const response = await fetch("/api/appointments/remind-batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope: batchReminderScope }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "Failed to send batch reminders");
      }

      const result = (await response.json()) as { sent?: number; failed?: number };
      const message = result.sent === 0
        ? `No pending reminders for ${batchReminderScope}`
        : `Sent ${result.sent || 0} reminder${result.sent === 1 ? "" : "s"} (${result.failed || 0} failed)`;

      toast.success(message);
      setBatchReminderOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to send batch reminders");
    } finally {
      setIsSendingBatchReminder(false);
    }
  }

  async function fetchRequests() {
    setRequestsLoading(true);
    try {
      const res = await fetch("/api/appointments/requests");
      const data = await res.json().catch(() => []);
      if (!res.ok) {
        const message = data?.error || "Failed to load requests";
        throw new Error(message);
      }
      setRequests(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("Failed to fetch requests:", error);
      setRequests([]);
      toast.error(error instanceof Error ? error.message : "Failed to fetch requests");
    } finally {
      setRequestsLoading(false);
    }
  }

  async function handleReviewRequest(requestId: string, action: "approve" | "deny") {
    try {
      const res = await fetch(`/api/appointments/requests/${encodeURIComponent(requestId)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || "Failed to review request");
      }

      toast.success(`Request ${action}d`);
      await fetchRequests();
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to review request");
    }
  }

  const normalizedQuery = query.trim().toLowerCase();
  const filteredRows = rows.filter((row) => {
    if (statusFilter !== "all" && row.status !== statusFilter) {
      return false;
    }
    if (paymentStatusFilter !== "all" && (row.payment_status ?? "unpaid") !== paymentStatusFilter) {
      return false;
    }
    if (!normalizedQuery) {
      return true;
    }
    return [
      row.patient,
      row.dentist ?? "",
      row.branch ?? "",
      row.status,
      row.payment_status ?? "",
    ].join(" ").toLowerCase().includes(normalizedQuery);
  });
  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedRows = filteredRows.slice((safeCurrentPage - 1) * pageSize, safeCurrentPage * pageSize);
  const todayDateKey = toLocalDateKey(new Date().toISOString());
  const todayRows = filteredRows
    .filter((row) => toLocalDateKey(row.appointment_date) === todayDateKey)
    .sort((a, b) => new Date(a.appointment_date).getTime() - new Date(b.appointment_date).getTime());

  useEffect(() => {
    setCurrentPage(1);
  }, [query, statusFilter, paymentStatusFilter]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  useEffect(() => {
    if (!actionMenu) {
      return;
    }

    const handleViewportChange = () => setActionMenu(null);
    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scroll", handleViewportChange, true);

    return () => {
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scroll", handleViewportChange, true);
    };
  }, [actionMenu]);

  const menuRow = actionMenu?.row ?? null;
  const menuTop = actionMenu?.top ?? 0;
  const menuLeft = actionMenu?.left ?? 0;
  const menuOpenUp = actionMenu?.openUp ?? false;

  const pendingCount = rows.filter((row) => row.status === "pending").length;
  const confirmedCount = rows.filter((row) => row.status === "confirmed").length;

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[#dbe8f8] bg-white p-5 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.15em] text-[#5077a1]">Branch Operations</p>
        <h1 className="mt-2 text-2xl font-semibold text-[#123e70]">Appointments</h1>
        <p className="mt-1 text-sm text-[#607794]">Manage appointments for your assigned branch only.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <article className="rounded-xl border border-[#e6eef8] bg-[#f8fbff] p-3">
            <p className="text-xs uppercase tracking-[0.12em] text-[#5b7ea3]">Total</p>
            <p className="mt-1 text-2xl font-semibold text-[#123e70]">{rows.length}</p>
          </article>
          <article className="rounded-xl border border-[#e6eef8] bg-[#f8fbff] p-3">
            <p className="text-xs uppercase tracking-[0.12em] text-[#5b7ea3]">Pending</p>
            <p className="mt-1 text-2xl font-semibold text-amber-600">{pendingCount}</p>
          </article>
          <article className="rounded-xl border border-[#e6eef8] bg-[#f8fbff] p-3">
            <p className="text-xs uppercase tracking-[0.12em] text-[#5b7ea3]">Confirmed</p>
            <p className="mt-1 text-2xl font-semibold text-emerald-600">{confirmedCount}</p>
          </article>
        </div>
      </section>

      <section className="rounded-2xl border border-[#dbe8f8] bg-white p-4 shadow-sm sm:p-5">
        <div className="grid gap-3 md:grid-cols-5">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search patient, dentist, branch"
            className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
          />
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
          >
            <option value="all">All statuses</option>
            {statusOptions.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
          <select
            value={paymentStatusFilter}
            onChange={(event) => setPaymentStatusFilter(event.target.value as "all" | "unpaid" | "partial" | "paid")}
            className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
          >
            <option value="all">All payment statuses</option>
            <option value="unpaid">Unpaid</option>
            <option value="partial">Partial</option>
            <option value="paid">Paid</option>
          </select>
          <div className="flex flex-col gap-2 md:col-span-2 md:flex-row md:items-center md:justify-between">
            <Button variant="outline" onClick={() => void load()} disabled={loading} className="w-full md:w-auto">
              {loading ? "Refreshing..." : "Refresh"}
            </Button>
            <Dialog open={batchReminderOpen} onOpenChange={setBatchReminderOpen}>
              <DialogTrigger asChild>
                <Button className="w-full bg-blue-600 text-white hover:bg-blue-700 md:w-auto flex items-center gap-2">
                  <Bell className="h-4 w-4" />
                  Send Reminders
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Send Batch Reminders</DialogTitle>
                  <DialogDescription>
                    Send reminder emails to patients with appointments on selected dates.
                  </DialogDescription>
                </DialogHeader>

                <div className="space-y-4">
                  <div>
                    <label className="text-sm font-medium text-slate-700 mb-2 block">
                      Send reminders for:
                    </label>
                    <div className="space-y-2">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="radio"
                          name="staff-batch-scope"
                          value="today"
                          checked={batchReminderScope === "today"}
                          onChange={(event) => setBatchReminderScope(event.target.value as "today" | "tomorrow" | "both")}
                          className="rounded"
                        />
                        <span className="text-sm text-slate-700">Today&apos;s appointments</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="radio"
                          name="staff-batch-scope"
                          value="tomorrow"
                          checked={batchReminderScope === "tomorrow"}
                          onChange={(event) => setBatchReminderScope(event.target.value as "today" | "tomorrow" | "both")}
                          className="rounded"
                        />
                        <span className="text-sm text-slate-700">Tomorrow&apos;s appointments</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="radio"
                          name="staff-batch-scope"
                          value="both"
                          checked={batchReminderScope === "both"}
                          onChange={(event) => setBatchReminderScope(event.target.value as "today" | "tomorrow" | "both")}
                          className="rounded"
                        />
                        <span className="text-sm text-slate-700">Both today and tomorrow</span>
                      </label>
                    </div>
                  </div>

                  <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
                    This sends reminders only for appointments without a prior reminder timestamp.
                  </div>
                </div>

                <DialogFooter>
                  <Button
                    variant="outline"
                    onClick={() => setBatchReminderOpen(false)}
                    disabled={isSendingBatchReminder}
                  >
                    Cancel
                  </Button>
                  <Button
                    onClick={() => void handleSendBatchReminder()}
                    disabled={isSendingBatchReminder}
                    className="bg-blue-600 hover:bg-blue-700"
                  >
                    {isSendingBatchReminder ? "Sending..." : "Send Reminders"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
            <Dialog open={requestsOpen} onOpenChange={(open) => { setRequestsOpen(open); if (open) void fetchRequests(); }}>
              <DialogTrigger asChild>
                <Button className="w-full bg-yellow-600 text-white hover:bg-yellow-700 md:w-auto flex items-center gap-2">
                  <CalendarPlus className="h-4 w-4" />
                  Requests
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Appointment Change Requests</DialogTitle>
                  <DialogDescription>Review reschedule and cancellation requests from patients.</DialogDescription>
                </DialogHeader>

                <div className="space-y-3">
                  {requestsLoading ? (
                    <p className="text-sm text-slate-500">Loading requests...</p>
                  ) : requests.length === 0 ? (
                    <p className="text-sm text-slate-500">No pending requests.</p>
                  ) : (
                    <div className="space-y-2">
                      {requests.map((request) => (
                        <div key={String(request._id ?? Math.random())} className="rounded-md border p-3">
                          <p className="text-sm font-medium">Type: {String(request.type ?? "")}</p>
                          <p className="text-sm">Appointment: {String(request.appointment_doc?.appointment_date ?? "")}</p>
                          <p className="text-sm">Requested by: {String(request.requested_by ?? request.requested_by_name ?? "")}</p>
                          <p className="text-sm">Reason: {String(request.reason ?? "(none)")}</p>
                          {request.requested_slot ? <p className="text-sm">Requested slot: {String(request.requested_slot)}</p> : null}
                          <div className="mt-2 flex gap-2">
                            <Button onClick={() => void handleReviewRequest(String(request._id), "approve")} className="bg-emerald-600 text-white">Approve</Button>
                            <Button variant="outline" onClick={() => void handleReviewRequest(String(request._id), "deny")} className="border-rose-200 text-rose-700">Deny</Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <DialogFooter>
                  <Button variant="outline" onClick={() => setRequestsOpen(false)}>Close</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
            <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
              <DialogTrigger asChild>
                <Button className="w-full bg-emerald-600 text-white hover:bg-emerald-700 md:w-auto flex items-center gap-2">
                  <Plus className="h-4 w-4" />
                  Walk-In
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-4xl max-h-[90dvh] overflow-y-auto p-4 sm:p-6">
                <DialogHeader>
                  <DialogTitle>Create Walk-In Appointment</DialogTitle>
                  <DialogDescription>Add a new appointment for a walk-in patient.</DialogDescription>
                </DialogHeader>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="md:col-span-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-sm font-medium text-slate-700">Patient *</label>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void refreshPatients()}
                        disabled={isRefreshingPatients}
                        className="h-8"
                      >
                        <RefreshCw className={`mr-1 h-3.5 w-3.5 ${isRefreshingPatients ? "animate-spin" : ""}`} />
                        {isRefreshingPatients ? "Refreshing..." : "Refresh"}
                      </Button>
                    </div>
                    <ComboBox
                      options={patients.map((p) => ({ value: p.id, label: formatPatientOptionLabel(p) }))}
                      value={createForm.patientId}
                      onValueChange={(value) => setCreateForm({ ...createForm, patientId: value })}
                      placeholder="Select patient"
                    />
                  </div>

                  <div>
                    <label className="text-sm font-medium text-slate-700">Service *</label>
                    <select
                      value={createForm.serviceId}
                      onChange={(e) => setCreateForm({ ...createForm, serviceId: e.target.value })}
                      className="mt-1 h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                    >
                      <option value="">Select service</option>
                      {services.map((service) => (
                        <option key={service.id} value={service.id}>
                          {service.name} - {formatPhpAmount(Number(service.price ?? 0))} ({service.durationMinutes}min)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-sm font-medium text-slate-700">Dentist *</label>
                    <select
                      value={createForm.dentistId}
                      onChange={(e) => setCreateForm({ ...createForm, dentistId: e.target.value })}
                      className="mt-1 h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                    >
                      <option value="">Select dentist</option>
                      {dentists.map((dentist) => (
                        <option key={dentist.id} value={dentist.id}>
                          {dentist.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-sm font-medium text-slate-700">Date *</label>
                    <input
                      type="date"
                      min={getTodayIso()}
                      value={createForm.date}
                      onChange={(e) => {
                        setCreateForm({ ...createForm, date: e.target.value, selectedSlot: "" });
                        setSlots([]);
                      }}
                      className="mt-1 h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                    />
                  </div>

                  <div>
                    <label className="text-sm font-medium text-slate-700">Time *</label>
                    <button
                      type="button"
                      onClick={() => void fetchSlots()}
                      disabled={!createForm.dentistId || !createForm.serviceId || !createForm.date || !staffBranchId}
                      className="mt-1 h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm hover:border-slate-300 hover:bg-slate-50 disabled:bg-slate-100 disabled:text-slate-400"
                    >
                      {createForm.date ? "Load Available Times" : "Select date first"}
                    </button>
                  </div>

                  {slots.length > 0 ? (
                    <div className="md:col-span-2">
                      <p className="mb-2 text-sm font-medium text-slate-700">Available Slots (30-min intervals)</p>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {slots.map((slot) => {
                          const isSelected = createForm.selectedSlot === slot.slot;
                          const isDisabled = slot.status !== "available";
                          const occupiedBySelected =
                            createForm.serviceId && createForm.selectedSlot
                              ? getOccupiedSlots(
                                  createForm.selectedSlot,
                                  services.find((service) => service.id === createForm.serviceId)?.durationMinutes ?? 30,
                                ).has(slot.slot)
                              : false;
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
                              onClick={() => setCreateForm({ ...createForm, selectedSlot: slot.slot })}
                              className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${buttonClass}`}
                            >
                              {toDisplaySlot(slot.slot)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}

                  {slotsLoading ? (
                    <div className="md:col-span-2 text-center">
                      <p className="text-sm text-slate-500">Loading available slots...</p>
                    </div>
                  ) : null}

                  <div className="md:col-span-2">
                    <label className="text-sm font-medium text-slate-700">Notes</label>
                    <textarea
                      value={createForm.notes}
                      onChange={(e) => setCreateForm({ ...createForm, notes: e.target.value })}
                      placeholder="Optional notes"
                      className="mt-1 min-h-20 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <DialogFooter>
                  <Button
                    variant="outline"
                    onClick={() => setIsCreateOpen(false)}
                    disabled={isCreating}
                  >
                    Cancel
                  </Button>
                  <Button
                    onClick={handleCreateWalkIn}
                    disabled={isCreating}
                    className="bg-emerald-600 hover:bg-emerald-700"
                  >
                    {isCreating ? "Creating..." : "Create"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        </div>

        <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3 sm:p-4">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-base font-semibold text-slate-800">Today&apos;s Appointments</h2>
            <p className="text-sm text-slate-500">{todayRows.length} scheduled today</p>
          </div>

          {todayRows.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 px-4 py-5 text-sm text-slate-500">
              No appointments scheduled for today.
            </div>
          ) : (
            <>
              <div className="space-y-2 md:hidden">
                {todayRows.map((row) => (
                  <article key={`today-mobile-${row.id}`} className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-base font-semibold text-slate-900">{row.patient}</p>
                        <p className="text-xs text-slate-500">{formatTimeOnly(row.appointment_date)}</p>
                        <p className="text-xs text-slate-500">Dentist: {row.dentist ?? "Unassigned"}</p>
                      </div>
                      <span className={`rounded-full px-2 py-1 text-xs font-medium capitalize ${statusChipClass(row.status)}`}>
                        {row.status}
                      </span>
                    </div>
                  </article>
                ))}
              </div>

              <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white md:block">
                <table className="w-full min-w-140 text-left text-sm">
                  <thead className="bg-slate-100 text-slate-600">
                    <tr>
                      <th className="px-3 py-3">Time</th>
                      <th className="px-3 py-3">Patient</th>
                      <th className="px-3 py-3">Dentist</th>
                      <th className="px-3 py-3">Status</th>
                      <th className="px-3 py-3">Payment</th>
                    </tr>
                  </thead>
                  <tbody>
                    {todayRows.map((row) => (
                      <tr key={`today-${row.id}`} className="border-t border-slate-100">
                        <td className="px-3 py-3 text-slate-700">{formatTimeOnly(row.appointment_date)}</td>
                        <td className="px-3 py-3 font-medium text-slate-900">{row.patient}</td>
                        <td className="px-3 py-3 text-slate-700">{row.dentist ?? "Unassigned"}</td>
                        <td className="px-3 py-3">
                          <span className={`rounded-full px-2 py-1 text-xs font-medium capitalize ${statusChipClass(row.status)}`}>
                            {row.status}
                          </span>
                        </td>
                        <td className="px-3 py-3">
                          <span className={`rounded-full px-2 py-1 text-xs font-medium capitalize ${paymentChipClass(row.payment_status ?? "unpaid")}`}>
                            {row.payment_status ?? "unpaid"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        <div className="mt-4 space-y-3 md:hidden">
          {filteredRows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500">
              No appointments found.
            </div>
          ) : null}
          {paginatedRows.map((row) => (
            <article key={row.id} className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-base font-semibold text-slate-900">{row.patient}</p>
                  <p className="text-xs text-slate-500">{new Date(row.appointment_date).toLocaleString()}</p>
                  <p className="text-xs text-slate-500">Created: {new Date(row.created_at).toLocaleString()}</p>
                </div>
                <span className={`rounded-full px-2 py-1 text-xs font-medium capitalize ${statusChipClass(row.status)}`}>
                  {row.status}
                </span>
              </div>
              <div className="mt-3 grid gap-2">
                <p className="text-xs text-slate-600">Dentist: <span className="font-medium text-slate-800">{row.dentist ?? "Unassigned"}</span></p>
                <p className="text-xs text-slate-600">Service: <span className="font-medium text-slate-800">{row.service_name ?? "Dental Service"}</span></p>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2 py-1 text-xs font-medium capitalize ${paymentChipClass(row.payment_status ?? "unpaid")}`}>
                    {row.payment_status ?? "unpaid"}
                  </span>
                  {row.payment_status_overridden ? (
                    <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-indigo-700">
                      Override
                    </span>
                  ) : null}
                  <span className="text-xs text-slate-600">Paid: {formatPhpAmount(Number(row.paid_amount ?? 0))}</span>
                  <span className="text-xs text-slate-600">To Pay: {formatPhpAmount(Number(row.outstanding_amount ?? 0))}</span>
                  {Number(row.discount_amount ?? 0) > 0 ? (
                    <span className="text-xs text-indigo-700">
                      Discount: -{formatPhpAmount(Number(row.discount_amount ?? 0))}
                      {row.discount_reason ? ` (${row.discount_reason})` : ""}
                    </span>
                  ) : null}
                </div>
                <select
                  className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
                  value={row.dentist_id ?? ""}
                  onChange={(event) => void assignDentist(row.id, event.target.value)}
                >
                  <option value="">Select dentist</option>
                  {dentists.map((dentist) => (
                    <option key={dentist.id} value={dentist.id}>
                      {dentist.name}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => openEditModal(row)}
                  >
                    <Pencil className="mr-1 h-4 w-4" />
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void handleSendReminder(row.id)}
                    disabled={row.status === "cancelled" || sendingReminderFor === row.id}
                  >
                    <Bell className="mr-1 h-4 w-4" />
                    {sendingReminderFor === row.id ? "Sending..." : "Remind"}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      if (row.patient_id && row.branch_id && row.dentist_id && row.status !== "cancelled") {
                        setExtendAppointment(row);
                      }
                    }}
                    disabled={!row.patient_id || !row.branch_id || !row.dentist_id || row.status === "cancelled"}
                  >
                    <CalendarPlus className="mr-1 h-4 w-4" />
                    Follow-up
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      if (Number(row.outstanding_amount ?? 0) > 0) {
                        setOnsitePaymentRow(row);
                        setOnsitePaymentNote("");
                        const hasDiscount = Number(row.discount_amount ?? 0) > 0;
                        setOnsiteDiscountType(hasDiscount ? (row.discount_type ?? "flat") : "none");
                        setOnsiteDiscountValue(hasDiscount ? String(Number(row.discount_value ?? row.discount_amount ?? 0)) : "");
                        setOnsiteDiscountReason(String(row.discount_reason ?? ""));
                      }
                    }}
                    disabled={Number(row.outstanding_amount ?? 0) <= 0}
                  >
                    <HandCoins className="mr-1 h-4 w-4" />
                    Settle
                  </Button>
                </div>
                {row.payment_status !== "unpaid" ? (
                  <AppointmentPaymentsModal
                    appointmentId={row.id}
                    label="View receipts"
                    className="inline-flex w-full items-center justify-center rounded-md border border-[#1a73e8] px-3 py-2 text-sm font-medium text-[#1a73e8] transition hover:bg-blue-50"
                  />
                ) : null}
              </div>
            </article>
          ))}
        </div>

        <div className="mt-4 hidden overflow-x-auto rounded-xl border border-slate-200 md:block">
          <table className="w-full min-w-190 text-left text-sm">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3 py-3">Patient</th>
                <th className="px-3 py-3">Dentist</th>
                <th className="px-3 py-3">Date</th>
                <th className="px-3 py-3">Created At</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Payment</th>
                <th className="px-3 py-3">Discount</th>
                <th className="px-3 py-3 text-right">Paid</th>
                <th className="px-3 py-3 text-right">To Pay</th>
                <th className="px-3 py-3 text-right">Receipts</th>
                <th className="px-3 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.length === 0 ? (
                <tr>
                  <td className="px-3 py-6 text-center text-slate-500" colSpan={11}>
                    No appointments found.
                  </td>
                </tr>
              ) : null}
              {paginatedRows.map((row) => (
                <tr key={row.id} className="border-t border-slate-100">
                  <td className="px-3 py-3 font-medium text-slate-900">{row.patient}</td>
                  <td className="px-3 py-3">
                    <select
                      className="h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-sm"
                      value={row.dentist_id ?? ""}
                      onChange={(event) => void assignDentist(row.id, event.target.value)}
                    >
                      <option value="">Select dentist</option>
                      {dentists.map((dentist) => (
                        <option key={dentist.id} value={dentist.id}>
                          {dentist.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-3 py-3 text-slate-600">{new Date(row.appointment_date).toLocaleString()}</td>
                  <td className="px-3 py-3 text-slate-600">{new Date(row.created_at).toLocaleString()}</td>
                  <td className="px-3 py-3">
                    <span className={`rounded-full px-2 py-1 text-xs font-medium capitalize ${statusChipClass(row.status)}`}>
                      {row.status}
                    </span>
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-2">
                      <span className={`rounded-full px-2 py-1 text-xs font-medium capitalize ${paymentChipClass(row.payment_status ?? "unpaid")}`}>
                        {row.payment_status ?? "unpaid"}
                      </span>
                      {row.payment_status_overridden ? (
                        <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-indigo-700">
                          Override
                        </span>
                      ) : null}
                    </div>
                  </td>
                  <td className="px-3 py-3 text-slate-600">
                    {Number(row.discount_amount ?? 0) > 0
                      ? `-${formatPhpAmount(Number(row.discount_amount ?? 0))}${row.discount_reason ? ` (${row.discount_reason})` : ""}`
                      : "-"}
                  </td>
                  <td className="px-3 py-3 text-right text-slate-600">{formatPhpAmount(Number(row.paid_amount ?? 0))}</td>
                  <td className="px-3 py-3 text-right font-medium text-slate-900">{formatPhpAmount(Number(row.outstanding_amount ?? 0))}</td>
                  <td className="px-3 py-3">
                    {row.payment_status === "unpaid" ? (
                      <span className="text-xs text-slate-400">-</span>
                    ) : (
                      <AppointmentPaymentsModal
                        appointmentId={row.id}
                        label="View"
                        className="inline-flex rounded-md border border-[#1a73e8] px-2.5 py-1 text-xs font-medium text-[#1a73e8] transition hover:bg-blue-50"
                      />
                    )}
                  </td>
                  <td className="px-3 py-3">
                    <div className="relative flex items-center justify-end">
                      <button
                        type="button"
                        onClick={(event) => openActionMenu(event, row)}
                        className="rounded p-1 border border-black/40 hover:cursor-pointer text-slate-600 hover:bg-slate-100"
                        aria-label="Open appointment actions"
                        aria-expanded={actionMenu?.row.id === row.id}
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {menuRow ? (
          <>
            <button
              type="button"
              aria-hidden="true"
              tabIndex={-1}
              onClick={closeActionMenu}
              className="fixed inset-0 z-40 cursor-default bg-transparent"
            />
            <div
              className="fixed z-50 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg"
              style={{
                top: `${menuTop}px`,
                left: `${menuLeft}px`,
                transform: `translate(-100%, ${menuOpenUp ? "-100%" : "0"})`,
              }}
            >
              <button
                type="button"
                onClick={() => {
                  closeActionMenu();
                  openEditModal(menuRow);
                }}
                className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50"
              >
                <Pencil className="h-4 w-4" />
                Edit appointment
              </button>
              <button
                type="button"
                onClick={() => {
                  closeActionMenu();
                  void handleSendReminder(menuRow.id);
                }}
                disabled={menuRow.status === "cancelled" || sendingReminderFor === menuRow.id}
                className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-slate-400"
              >
                <Bell className="h-4 w-4" />
                {sendingReminderFor === menuRow.id ? "Sending..." : "Send reminder"}
              </button>
              <button
                type="button"
                onClick={() => {
                  closeActionMenu();
                  if (
                    menuRow.patient_id &&
                    menuRow.branch_id &&
                    menuRow.dentist_id &&
                    menuRow.status !== "cancelled"
                  ) {
                    setExtendAppointment(menuRow);
                  }
                }}
                disabled={!menuRow.patient_id || !menuRow.branch_id || !menuRow.dentist_id || menuRow.status === "cancelled"}
                className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-slate-400"
              >
                <CalendarPlus className="h-4 w-4" />
                Request follow-up
              </button>
              <button
                type="button"
                onClick={() => {
                  closeActionMenu();
                  if (Number(menuRow.outstanding_amount ?? 0) > 0) {
                    setOnsitePaymentRow(menuRow);
                    setOnsitePaymentNote("");
                    const hasDiscount = Number(menuRow.discount_amount ?? 0) > 0;
                    setOnsiteDiscountType(hasDiscount ? (menuRow.discount_type ?? "flat") : "none");
                    setOnsiteDiscountValue(hasDiscount ? String(Number(menuRow.discount_value ?? menuRow.discount_amount ?? 0)) : "");
                    setOnsiteDiscountReason(String(menuRow.discount_reason ?? ""));
                  }
                }}
                disabled={Number(menuRow.outstanding_amount ?? 0) <= 0}
                className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-slate-400"
              >
                <HandCoins className="h-4 w-4" />
                Settle onsite payment
              </button>
            </div>
          </>
        ) : null}

        {filteredRows.length > 0 ? (
          <div className="mt-3 flex flex-col gap-2 border-t border-slate-200 px-1 pt-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-slate-600">
              Page {safeCurrentPage} of {totalPages}
              <span className="ml-2 text-slate-500">
                Showing {(safeCurrentPage - 1) * pageSize + 1}-{Math.min(safeCurrentPage * pageSize, filteredRows.length)} of {filteredRows.length}
              </span>
            </p>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                disabled={safeCurrentPage <= 1}
              >
                Previous
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
                disabled={safeCurrentPage >= totalPages}
              >
                Next
              </Button>
            </div>
          </div>
        ) : null}

        <Dialog open={Boolean(editingId)} onOpenChange={(open) => !open && setEditingId(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Edit Appointment</DialogTitle>
              <DialogDescription>Update appointment status and billing payment status override.</DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <div>
                <label className="text-sm font-medium text-slate-700">Appointment Status</label>
                <select
                  className="mt-1 h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm capitalize"
                  value={editingStatus}
                  onChange={(event) => setEditingStatus(event.target.value as "pending" | "confirmed" | "completed" | "cancelled")}
                >
                  {statusOptions.map((status) => (
                    <option key={status} value={status} className="capitalize">
                      {status}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-sm font-medium text-slate-700">Appointment Date and Time</label>
                <input
                  type="datetime-local"
                  className="mt-1 h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                  value={editingDateTime}
                  onChange={(event) => setEditingDateTime(event.target.value)}
                />
              </div>

              <div>
                <label className="text-sm font-medium text-slate-700">Payment Status Override</label>
                <select
                  className="mt-1 h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm capitalize"
                  value={editingPaymentStatus}
                  onChange={(event) => setEditingPaymentStatus(event.target.value as "unpaid" | "partial" | "paid")}
                >
                  <option value="unpaid">unpaid</option>
                  <option value="partial">partial</option>
                  <option value="paid">paid</option>
                </select>
              </div>

              <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3">
                <label className="text-sm font-medium text-slate-700">Billing Discount</label>
                <div className="flex flex-wrap gap-2">
                  {[5, 10, 15, 20].map((percent) => (
                    <button
                      key={percent}
                      type="button"
                      onClick={() => {
                        setEditingDiscountType("percent");
                        setEditingDiscountValue(String(percent));
                      }}
                      className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      {percent}%
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setEditingDiscountType("none");
                      setEditingDiscountValue("");
                    }}
                    className="rounded border border-rose-300 bg-white px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                  >
                    Clear
                  </button>
                </div>
                <div className="grid gap-2 sm:grid-cols-[140px_1fr]">
                  <select
                    value={editingDiscountType}
                    onChange={(event) => setEditingDiscountType(event.target.value as "none" | "percent" | "flat")}
                    className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
                  >
                    <option value="none">No discount</option>
                    <option value="percent">Percent (%)</option>
                    <option value="flat">Flat amount (PHP)</option>
                  </select>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    disabled={editingDiscountType === "none"}
                    value={editingDiscountValue}
                    onChange={(event) => setEditingDiscountValue(event.target.value)}
                    placeholder={editingDiscountType === "percent" ? "Enter percent" : "Enter amount"}
                    className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm disabled:bg-slate-100"
                  />
                </div>
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-2">
                    {["PWD Discount", "Senior Discount"].map((presetReason) => (
                      <button
                        key={presetReason}
                        type="button"
                        onClick={() => setEditingDiscountReason(presetReason)}
                        className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        {presetReason}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={editingDiscountReason}
                    onChange={(event) => setEditingDiscountReason(event.target.value)}
                    placeholder="Reason for discount"
                    className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                  />
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setEditingId(null)} disabled={isEditSaving}>
                Cancel
              </Button>
              <Button onClick={() => void saveEditModal()} disabled={isEditSaving}>
                {isEditSaving ? "Saving..." : "Save"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <ExtendAppointmentDialog
          open={Boolean(extendAppointment)}
          onOpenChange={(open) => {
            if (!open) {
              setExtendAppointment(null);
            }
          }}
          appointment={
            extendAppointment && extendAppointment.patient_id && extendAppointment.branch_id && extendAppointment.dentist_id
              ? {
                  id: extendAppointment.id,
                  patientName: extendAppointment.patient,
                  patientId: extendAppointment.patient_id,
                  branchId: extendAppointment.branch_id,
                  dentistId: extendAppointment.dentist_id,
                }
              : null
          }
          onRequested={() => {
            toast.success("Follow-up booking request sent.");
            setExtendAppointment(null);
          }}
        />

        <Dialog open={Boolean(onsitePaymentRow)} onOpenChange={(open) => !open && setOnsitePaymentRow(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Settle Onsite Payment</DialogTitle>
              <DialogDescription>Record the remaining amount as paid onsite for this appointment.</DialogDescription>
            </DialogHeader>

            {onsitePaymentRow ? (
              <div className="space-y-3">
                {(() => {
                  const basePrice = Number(onsitePaymentRow.original_service_price ?? onsitePaymentRow.service_price ?? 0);
                  const paidAmount = Number(onsitePaymentRow.paid_amount ?? 0);
                  const enteredValue = Number(onsiteDiscountValue);
                  const normalizedValue = Number.isFinite(enteredValue) ? Math.max(0, enteredValue) : 0;
                  const discountAmount = onsiteDiscountType === "percent"
                    ? Math.min(basePrice, basePrice * (Math.min(100, normalizedValue) / 100))
                    : onsiteDiscountType === "flat"
                      ? Math.min(basePrice, normalizedValue)
                      : 0;
                  const previewRemaining = Math.max(0, basePrice - discountAmount - paidAmount);

                  return (
                    <>
                <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
                  <p>
                    Service: <span className="font-medium text-slate-900">{onsitePaymentRow.service_name ?? "Dental Service"}</span>
                  </p>
                  {discountAmount > 0 ? (
                    <>
                      <p>
                        Original Price: <span className="font-medium text-slate-900">{formatPhpAmount(basePrice)}</span>
                      </p>
                      <p>
                        Discount: <span className="font-medium text-slate-900">-{formatPhpAmount(discountAmount)}</span>
                        {onsiteDiscountReason.trim() ? ` (${onsiteDiscountReason.trim()})` : ""}
                      </p>
                    </>
                  ) : null}
                  <p>
                    Paid: <span className="font-medium text-slate-900">{formatPhpAmount(paidAmount)}</span>
                  </p>
                  <p>
                    Remaining Balance: <span className="font-semibold text-emerald-700">{formatPhpAmount(previewRemaining)}</span>
                  </p>
                </div>

                <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3">
                  <label className="text-sm font-medium text-slate-700">Billing Discount</label>
                  <div className="flex flex-wrap gap-2">
                    {[5, 10, 15, 20].map((percent) => (
                      <button
                        key={percent}
                        type="button"
                        onClick={() => {
                          setOnsiteDiscountType("percent");
                          setOnsiteDiscountValue(String(percent));
                        }}
                        className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        {percent}%
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        setOnsiteDiscountType("none");
                        setOnsiteDiscountValue("");
                      }}
                      className="rounded border border-rose-300 bg-white px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                    >
                      Clear
                    </button>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-[140px_1fr]">
                    <select
                      value={onsiteDiscountType}
                      onChange={(event) => setOnsiteDiscountType(event.target.value as "none" | "percent" | "flat")}
                      className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
                    >
                      <option value="none">No discount</option>
                      <option value="percent">Percent (%)</option>
                      <option value="flat">Flat amount (PHP)</option>
                    </select>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      disabled={onsiteDiscountType === "none"}
                      value={onsiteDiscountValue}
                      onChange={(event) => setOnsiteDiscountValue(event.target.value)}
                      placeholder={onsiteDiscountType === "percent" ? "Enter percent" : "Enter amount"}
                      className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm disabled:bg-slate-100"
                    />
                  </div>
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-2">
                      {["PWD Discount", "Senior Discount"].map((presetReason) => (
                        <button
                          key={presetReason}
                          type="button"
                          onClick={() => setOnsiteDiscountReason(presetReason)}
                          className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          {presetReason}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={onsiteDiscountReason}
                      onChange={(event) => setOnsiteDiscountReason(event.target.value)}
                      placeholder="Reason for discount"
                      className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-sm font-medium text-slate-700">Payment Note (optional)</label>
                  <textarea
                    value={onsitePaymentNote}
                    onChange={(event) => setOnsitePaymentNote(event.target.value)}
                    placeholder="Example: Paid cash at front desk"
                    className="mt-1 min-h-20 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
                  />
                </div>
                    </>
                  );
                })()}
              </div>
            ) : null}

            <DialogFooter>
              <Button variant="outline" onClick={() => setOnsitePaymentRow(null)} disabled={isOnsitePaymentSaving}>
                Cancel
              </Button>
              <Button
                onClick={() => void settleOnsitePayment()}
                disabled={isOnsitePaymentSaving || !onsitePaymentRow}
                className="bg-emerald-600 hover:bg-emerald-700"
              >
                {isOnsitePaymentSaving ? "Saving..." : "Mark Remaining as Paid"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </section>
    </div>
  );
}
