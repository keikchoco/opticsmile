"use client";

import { useEffect, useMemo, useState } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ComboBox } from "@/components/ui/combobox";
import ExtendAppointmentDialog from "@/components/dashboard/ExtendAppointmentDialog";
import AppointmentPaymentsModal from "@/components/dashboard/AppointmentPaymentsModal";
import { toast } from "sonner";
import { Pencil, Trash2, Plus, HandCoins, CalendarPlus, MoreVertical, MoreHorizontal, Bell, RefreshCw } from "lucide-react";

type BranchRow = { id: string; name: string };
type DentistRow = { id: string; name: string };
type ServiceRow = { id: string; name: string; durationMinutes: number; price: number };
type PatientRow = { id: string; name: string; email?: string };
type SlotOption = { slot: string; status: "available" | "booked" | "overlap" | "unavailable" };

type AppointmentRow = {
  id: string;
  appointment_date: string;
  created_at: string;
  status: "pending" | "confirmed" | "completed" | "cancelled";
  patient: string | null;
  patient_id?: string | null;
  dentist: string | null;
  dentist_id?: string | null;
  branch: string | null;
  branch_id?: string | null;
  payment_status?: "unpaid" | "partial" | "paid";
  payment_status_overridden?: boolean;
  paid_amount?: number;
  outstanding_amount?: number;
  service_price?: number;
  service_name?: string | null;
  original_service_price?: number;
  discount_type?: "percent" | "flat" | null;
  discount_value?: number;
  discount_amount?: number;
  discount_reason?: string;
};

function formatDateTime(dateStr: string) {
  const date = new Date(dateStr);
  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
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

function formatTimeOnly(dateStr: string) {
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) {
    return "-";
  }
  return date.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function getStatusColor(status: string) {
  switch (status) {
    case "completed":
      return "bg-emerald-100 text-emerald-800";
    case "confirmed":
      return "bg-blue-100 text-blue-800";
    case "pending":
      return "bg-amber-100 text-amber-800";
    case "cancelled":
      return "bg-slate-100 text-slate-800";
    default:
      return "bg-gray-100 text-gray-800";
  }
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

function formatPhpAmount(amount: number) {
  return `PHP ${amount.toFixed(2)}`;
}

function formatPatientOptionLabel(patient: PatientRow) {
  const name = String(patient.name ?? "").trim();
  const email = String(patient.email ?? "").trim();
  if (!email) {
    return name;
  }
  return `${name} (${email})`;
}

function getPaymentStatusColor(status: string) {
  switch (status) {
    case "paid":
      return "bg-emerald-100 text-emerald-800";
    case "partial":
      return "bg-amber-100 text-amber-800";
    default:
      return "bg-rose-100 text-rose-800";
  }
}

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

export default function AdminAppointmentsManager() {
  const [appointments, setAppointments] = useState<AppointmentRow[]>([]);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "confirmed" | "completed" | "cancelled">("all");
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<"all" | "unpaid" | "partial" | "paid">("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingStatus, setEditingStatus] = useState<string>("");
  const [editingDateTime, setEditingDateTime] = useState("");
  const [editingPaymentStatus, setEditingPaymentStatus] = useState<"unpaid" | "partial" | "paid">("unpaid");
  const [editingDiscountType, setEditingDiscountType] = useState<"none" | "percent" | "flat">("none");
  const [editingDiscountValue, setEditingDiscountValue] = useState<string>("");
  const [editingDiscountReason, setEditingDiscountReason] = useState<string>("");
  const [isEditSaving, setIsEditSaving] = useState(false);

  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [isDeleteConfirming, setIsDeleteConfirming] = useState(false);
  const [openActionMenuId, setOpenActionMenuId] = useState<string | null>(null);
  const [onsitePaymentAppointment, setOnsitePaymentAppointment] = useState<AppointmentRow | null>(null);
  const [onsitePaymentNote, setOnsitePaymentNote] = useState("");
  const [onsiteDiscountType, setOnsiteDiscountType] = useState<"none" | "percent" | "flat">("none");
  const [onsiteDiscountValue, setOnsiteDiscountValue] = useState("");
  const [onsiteDiscountReason, setOnsiteDiscountReason] = useState("");
  const [isOnsitePaymentSaving, setIsOnsitePaymentSaving] = useState(false);

  const [sendingReminderFor, setSendingReminderFor] = useState<string | null>(null);

  const [batchReminderOpen, setBatchReminderOpen] = useState(false);
  const [batchReminderScope, setBatchReminderScope] = useState<"today" | "tomorrow" | "both">("tomorrow");
  const [isSendingBatchReminder, setIsSendingBatchReminder] = useState(false);

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [requestsOpen, setRequestsOpen] = useState(false);
  const [requestsLoading, setRequestsLoading] = useState(false);
  const [requests, setRequests] = useState<any[]>([]);
  const [extendAppointment, setExtendAppointment] = useState<AppointmentRow | null>(null);
  const [branches, setBranches] = useState<BranchRow[]>([]);
  const [dentists, setDentists] = useState<DentistRow[]>([]);
  const [services, setServices] = useState<ServiceRow[]>([]);
  const [patients, setPatients] = useState<PatientRow[]>([]);
  const [isRefreshingPatients, setIsRefreshingPatients] = useState(false);
  const [slots, setSlots] = useState<SlotOption[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [isCreating, setIsCreating] = useState(false);

  const getTodayIso = () => {
    const today = new Date();
    return today.toISOString().split("T")[0];
  };

  const [createForm, setCreateForm] = useState({
    patientId: "",
    branchId: "",
    dentistId: "",
    serviceId: "",
    date: getTodayIso(),
    selectedSlot: "",
    notes: "",
  });

  const closeActionMenu = () => setOpenActionMenuId(null);
  const toggleActionMenu = (appointmentId: string) => {
    setOpenActionMenuId((current) => (current === appointmentId ? null : appointmentId));
  };

  const pageSize = 10;

  const fetchAppointments = async () => {
    try {
      setIsLoading(true);
      setError(null);
      const response = await fetch("/api/appointments");
      if (!response.ok) {
        throw new Error("Failed to load appointments");
      }
      const data = (await response.json()) as AppointmentRow[];
      setAppointments(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "An error occurred");
      setAppointments([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchAppointments();
    fetchFormData();
  }, []);

  const fetchFormData = async () => {
    try {
      const branchesRes = await fetch("/api/branches");
      const branchesData = (await branchesRes.json().catch(() => [])) as BranchRow[];
      setBranches(Array.isArray(branchesData) ? branchesData : []);
    } catch (err) {
      console.error("Failed to load branches:", err);
    }
  };

  const fetchDataForBranch = async (branchId: string) => {
    if (!branchId) {
      setPatients([]);
      setDentists([]);
      setServices([]);
      return;
    }

    try {
      const [patientsRes, dentistsRes, servicesRes] = await Promise.all([
        fetch(`/api/branches/${branchId}/patients`),
        fetch(`/api/dentists?branch=${branchId}`),
        fetch(`/api/branches/${branchId}/services`),
      ]);

      const patientsData = (await patientsRes.json().catch(() => [])) as PatientRow[];
      const dentistsData = (await dentistsRes.json().catch(() => [])) as DentistRow[];
      const servicesData = (await servicesRes.json().catch(() => [])) as ServiceRow[];

      if (Array.isArray(patientsData)) {
        const validPatients = patientsData.filter((p) => p && p.id && p.name);
        setPatients(validPatients);
        console.log(`Loaded ${validPatients.length} patients for branch ${branchId}`);
      } else {
        setPatients([]);
      }

      if (Array.isArray(dentistsData)) {
        const validDentists = dentistsData.filter((d) => d && d.id && d.name);
        setDentists(validDentists);
        console.log(`Loaded ${validDentists.length} dentists for branch ${branchId}`);
      } else {
        setDentists([]);
      }

      if (Array.isArray(servicesData)) {
        const validServices = servicesData.filter((s) => s && s.id && s.name);
        setServices(validServices);
        console.log(`Loaded ${validServices.length} services for branch ${branchId}`);
      } else {
        setServices([]);
      }
    } catch (err) {
      console.error(`Failed to load data for branch ${branchId}:`, err);
      setPatients([]);
      setDentists([]);
      setServices([]);
    }
  };

  const refreshPatients = async () => {
    if (!createForm.branchId) {
      return;
    }

    setIsRefreshingPatients(true);
    try {
      const patientsRes = await fetch(`/api/branches/${createForm.branchId}/patients`);
      const patientsData = (await patientsRes.json().catch(() => [])) as PatientRow[];
      const validPatients = Array.isArray(patientsData) ? patientsData.filter((p) => p && p.id && p.name) : [];
      setPatients(validPatients);
      toast.success("Patient list refreshed");
    } catch (err) {
      console.error("Failed to refresh patients:", err);
      toast.error("Failed to refresh patient list");
    } finally {
      setIsRefreshingPatients(false);
    }
  };

  const fetchSlots = async () => {
    if (!createForm.dentistId || !createForm.serviceId || !createForm.date) {
      setSlots([]);
      return;
    }

    setSlotsLoading(true);
    try {
      const response = await fetch(
        `/api/appointments/slots?dentistId=${encodeURIComponent(createForm.dentistId)}&branchId=${encodeURIComponent(createForm.branchId)}&serviceId=${encodeURIComponent(createForm.serviceId)}&date=${encodeURIComponent(createForm.date)}`,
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
    } catch (err) {
      console.error("Failed to fetch slots:", err);
      setSlots([]);
    } finally {
      setSlotsLoading(false);
    }
  };

  const handleCreateWalkIn = async () => {
    if (!createForm.patientId || !createForm.branchId || !createForm.dentistId || !createForm.serviceId || !createForm.date || !createForm.selectedSlot) {
      toast.error("Please fill in all required fields");
      return;
    }

    setIsCreating(true);
    try {
      const response = await fetch("/api/appointments/walkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId: createForm.patientId,
          branchId: createForm.branchId,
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
        branchId: "",
        dentistId: "",
        serviceId: "",
        date: getTodayIso(),
        selectedSlot: "",
        notes: "",
      });
      setSlots([]);
      await fetchAppointments();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create appointment");
    } finally {
      setIsCreating(false);
    }
  };

  const handleEditOpen = (appointment: AppointmentRow) => {
    closeActionMenu();
    setEditingId(appointment.id);
    setEditingStatus(appointment.status);
    setEditingDateTime(toDateTimeLocalValue(appointment.appointment_date));
    setEditingPaymentStatus(appointment.payment_status ?? "unpaid");
    const hasDiscount = Number(appointment.discount_amount ?? 0) > 0;
    setEditingDiscountType(hasDiscount ? (appointment.discount_type ?? "flat") : "none");
    setEditingDiscountValue(
      hasDiscount ? String(Number(appointment.discount_value ?? appointment.discount_amount ?? 0)) : "",
    );
    setEditingDiscountReason(String(appointment.discount_reason ?? ""));
  };

  const handleEditSave = async () => {
    if (!editingId || !editingStatus) return;

    setIsEditSaving(true);
    try {
      const response = await fetch(`/api/appointments/${editingId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: editingStatus }),
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Failed to update appointment");
      }

      if (editingDateTime) {
        const dateResponse = await fetch(`/api/appointments/${editingId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ appointmentDate: editingDateTime }),
        });
        if (!dateResponse.ok) {
          const data = await dateResponse.json();
          throw new Error(data.error || "Failed to update appointment date/time");
        }
      }

      const paymentResponse = await fetch(`/api/appointments/${editingId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentStatus: editingPaymentStatus }),
      });

      if (!paymentResponse.ok) {
        const data = await paymentResponse.json();
        throw new Error(data.error || "Failed to update payment status");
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

      if (!discountResponse.ok) {
        const data = await discountResponse.json();
        throw new Error(data.error || "Failed to update billing discount");
      }

      toast.success("Appointment updated successfully");
      setEditingId(null);
      setEditingStatus("");
      setEditingDateTime("");
      setEditingPaymentStatus("unpaid");
      setEditingDiscountType("none");
      setEditingDiscountValue("");
      setEditingDiscountReason("");
      await fetchAppointments();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update appointment");
    } finally {
      setIsEditSaving(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteId) return;

    setIsDeleteConfirming(true);
    try {
      const response = await fetch(`/api/appointments/${deleteId}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Failed to cancel appointment");
      }

      toast.success("Appointment cancelled successfully");
      setDeleteId(null);
      closeActionMenu();
      await fetchAppointments();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to cancel appointment");
    } finally {
      setIsDeleteConfirming(false);
    }
  };

  const handleSendReminder = async (appointmentId: string) => {
    if (!appointmentId) return;

    setSendingReminderFor(appointmentId);
    try {
      const response = await fetch(`/api/appointments/${appointmentId}/remind`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Failed to send reminder");
      }

      toast.success("Reminder email sent successfully");
      closeActionMenu();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send reminder");
    } finally {
      setSendingReminderFor(null);
    }
  };

  const handleSendBatchReminder = async () => {
    if (!batchReminderScope) return;

    setIsSendingBatchReminder(true);
    try {
      const response = await fetch(`/api/appointments/remind-batch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope: batchReminderScope }),
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Failed to send batch reminders");
      }

      const result = (await response.json()) as { sent?: number; total?: number; failed?: number };
      const message = result.sent === 0
        ? `No pending reminders for ${batchReminderScope}`
        : `Sent ${result.sent || 0} reminder${result.sent === 1 ? "" : "s"} (${result.failed || 0} failed)`;

      toast.success(message);
      setBatchReminderOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send batch reminders");
    } finally {
      setIsSendingBatchReminder(false);
    }
  };

  const fetchRequests = async () => {
    setRequestsLoading(true);
    try {
      const res = await fetch(`/api/appointments/requests`);
      if (!res.ok) throw new Error("Failed to load requests");
      const data = await res.json();
      setRequests(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error("Failed to fetch requests:", err);
      setRequests([]);
    } finally {
      setRequestsLoading(false);
    }
  };

  const handleReviewRequest = async (requestId: string, action: "approve" | "deny") => {
    try {
      const res = await fetch(`/api/appointments/requests/${encodeURIComponent(requestId)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to review request");
      }
      toast.success(`Request ${action}d`);
      await fetchRequests();
      await fetchAppointments();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to review request");
    }
  };

  const handleSettleOnsitePayment = async () => {
    if (!onsitePaymentAppointment) {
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

      const response = await fetch(`/api/appointments/${onsitePaymentAppointment.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          settleOnsitePayment: true,
          onsitePaymentNote: onsitePaymentNote.trim(),
          onsiteBillingDiscount,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as { error?: string; settledAmount?: number };
      if (!response.ok) {
        throw new Error(data.error || "Failed to settle onsite payment");
      }

      toast.success(
        `Onsite payment recorded${typeof data.settledAmount === "number" ? `: ${formatPhpAmount(data.settledAmount)}` : ""}.`,
      );
      setOnsitePaymentAppointment(null);
      closeActionMenu();
      setOnsitePaymentNote("");
      setOnsiteDiscountType("none");
      setOnsiteDiscountValue("");
      setOnsiteDiscountReason("");
      await fetchAppointments();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to settle onsite payment");
    } finally {
      setIsOnsitePaymentSaving(false);
    }
  };

  const normalizedQuery = query.trim().toLowerCase();
  const filteredAppointments = appointments.filter((appointment) => {
    if (statusFilter !== "all" && appointment.status !== statusFilter) {
      return false;
    }
    if (paymentStatusFilter !== "all" && (appointment.payment_status ?? "unpaid") !== paymentStatusFilter) {
      return false;
    }
    if (!normalizedQuery) {
      return true;
    }

    return [
      appointment.patient ?? "",
      appointment.dentist ?? "",
      appointment.branch ?? "",
      appointment.status,
      appointment.payment_status ?? "",
    ].join(" ").toLowerCase().includes(normalizedQuery);
  });

  const totalPages = Math.max(1, Math.ceil(filteredAppointments.length / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedAppointments = useMemo(
    () => filteredAppointments.slice((safeCurrentPage - 1) * pageSize, safeCurrentPage * pageSize),
    [filteredAppointments, pageSize, safeCurrentPage],
  );
  const todayDateKey = toLocalDateKey(new Date().toISOString());
  const todayAppointments = useMemo(
    () =>
      filteredAppointments
        .filter((appointment) => toLocalDateKey(appointment.appointment_date) === todayDateKey)
        .sort((a, b) => new Date(a.appointment_date).getTime() - new Date(b.appointment_date).getTime()),
    [filteredAppointments, todayDateKey],
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [query, statusFilter, paymentStatusFilter]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  if (isLoading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <p className="text-center text-sm text-slate-500">Loading appointments...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6">
        <p className="text-sm text-red-700">Error: {error}</p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      <div className="p-4 border-b border-slate-200 space-y-3">
        <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm font-semibold text-slate-700">
            Showing <span className="text-[#1a73e8]">{filteredAppointments.length}</span> of {appointments.length} appointments
          </p>
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            <Dialog open={batchReminderOpen} onOpenChange={setBatchReminderOpen}>
              <DialogTrigger asChild>
                <Button className="w-full bg-blue-600 text-white hover:bg-blue-700 sm:w-auto flex items-center justify-center gap-2">
                  <Bell className="h-4 w-4" />
                  Send Reminders
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Send Batch Reminders</DialogTitle>
                  <DialogDescription>
                    Send reminder emails to all patients with appointments on selected dates.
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
                          name="batch-scope"
                          value="today"
                          checked={batchReminderScope === "today"}
                          onChange={(e) => setBatchReminderScope(e.target.value as "today" | "tomorrow" | "both")}
                          className="rounded"
                        />
                        <span className="text-sm text-slate-700">Today's appointments</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="radio"
                          name="batch-scope"
                          value="tomorrow"
                          checked={batchReminderScope === "tomorrow"}
                          onChange={(e) => setBatchReminderScope(e.target.value as "today" | "tomorrow" | "both")}
                          className="rounded"
                        />
                        <span className="text-sm text-slate-700">Tomorrow's appointments</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="radio"
                          name="batch-scope"
                          value="both"
                          checked={batchReminderScope === "both"}
                          onChange={(e) => setBatchReminderScope(e.target.value as "today" | "tomorrow" | "both")}
                          className="rounded"
                        />
                        <span className="text-sm text-slate-700">Both today and tomorrow</span>
                      </label>
                    </div>
                  </div>

                  <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
                    <p>
                      This will send reminder emails to all patients with appointments in the selected timeframe who haven't already received a reminder.
                    </p>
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
                    onClick={handleSendBatchReminder}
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
                <Button className="w-full bg-yellow-600 text-white hover:bg-yellow-700 sm:w-auto flex items-center justify-center gap-2">
                  <CalendarPlus className="h-4 w-4" />
                  Requests
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Appointment Change Requests</DialogTitle>
                  <DialogDescription>Review reschedule and cancellation requests from patients and staff.</DialogDescription>
                </DialogHeader>
                <div className="space-y-3">
                  {requestsLoading ? (
                    <p className="text-sm text-slate-500">Loading requests...</p>
                  ) : requests.length === 0 ? (
                    <p className="text-sm text-slate-500">No pending requests.</p>
                  ) : (
                    <div className="space-y-2">
                      {requests.map((r) => (
                        <div key={String(r._id ?? Math.random())} className="rounded-md border p-3">
                          <p className="text-sm font-medium">Type: {String(r.type ?? "")}</p>
                          <p className="text-sm">Appointment: {String(r.appointment_doc?.appointment_date ?? "")}</p>
                          <p className="text-sm">Requested by: {String(r.requested_by ?? r.requested_by_name ?? "")}</p>
                          <p className="text-sm">Reason: {String(r.reason ?? "(none)")}</p>
                          {r.requested_slot ? <p className="text-sm">Requested slot: {String(r.requested_slot)}</p> : null}
                          <div className="mt-2 flex gap-2">
                            <Button onClick={() => void handleReviewRequest(String(r._id), "approve")} className="bg-emerald-600 text-white">Approve</Button>
                            <Button variant="outline" onClick={() => void handleReviewRequest(String(r._id), "deny")} className="border-rose-200 text-rose-700">Deny</Button>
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
                <Button className="w-full bg-emerald-600 text-white hover:bg-emerald-700 sm:w-auto flex items-center justify-center gap-2">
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
                <label className="text-sm font-medium text-slate-700">Branch *</label>
                <select
                  value={createForm.branchId}
                  onChange={(e) => {
                    const newBranchId = e.target.value;
                    setCreateForm({ ...createForm, branchId: newBranchId, patientId: "", dentistId: "", serviceId: "" });
                    fetchDataForBranch(newBranchId);
                  }}
                  className="mt-1 h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                >
                  <option value="">Select branch</option>
                  {branches.map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-sm font-medium text-slate-700">Patient *</label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void refreshPatients()}
                    disabled={!createForm.branchId || isRefreshingPatients}
                    className="h-8"
                  >
                    <RefreshCw className={`mr-1 h-3.5 w-3.5 ${isRefreshingPatients ? "animate-spin" : ""}`} />
                    {isRefreshingPatients ? "Refreshing..." : "Refresh"}
                  </Button>
                </div>
                <ComboBox
                  options={createForm.branchId ? patients.map((p) => ({ value: p.id, label: formatPatientOptionLabel(p) })) : []}
                  value={createForm.patientId}
                  onValueChange={(value) => setCreateForm({ ...createForm, patientId: value })}
                  placeholder={createForm.branchId ? "Select patient" : "Select branch first"}
                  disabled={!createForm.branchId}
                />
              </div>

              <div>
                <label className="text-sm font-medium text-slate-700">Service *</label>
                <select
                  disabled={!createForm.branchId}
                  value={createForm.serviceId}
                  onChange={(e) => setCreateForm({ ...createForm, serviceId: e.target.value })}
                  className="mt-1 h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm disabled:bg-slate-100 disabled:text-slate-400"
                >
                  <option value="">{createForm.branchId ? "Select service" : "Select branch first"}</option>
                  {services.map((service) => (
                    <option key={service.id} value={service.id}>
                      {service.name} - {formatPhpAmount(service.price)} ({service.durationMinutes}min)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-sm font-medium text-slate-700">Dentist *</label>
                <select
                  disabled={!createForm.branchId}
                  value={createForm.dentistId}
                  onChange={(e) => setCreateForm({ ...createForm, dentistId: e.target.value })}
                  className="mt-1 h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm disabled:bg-slate-100 disabled:text-slate-400"
                >
                  <option value="">{createForm.branchId ? "Select dentist" : "Select branch first"}</option>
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
                    setCreateForm({ ...createForm, date: e.target.value });
                    setSlots([]);
                  }}
                  className="mt-1 h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                />
              </div>

              <div>
                <label className="text-sm font-medium text-slate-700">Time *</label>
                <button
                  type="button"
                  onClick={() => fetchSlots()}
                  disabled={!createForm.dentistId || !createForm.serviceId || !createForm.date}
                  className="mt-1 h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm hover:border-slate-300 hover:bg-slate-50 disabled:bg-slate-100 disabled:text-slate-400"
                >
                  {createForm.date ? "Load Available Times" : "Select date first"}
                </button>
              </div>

              {slots.length > 0 && (
                <div className="md:col-span-2">
                  <p className="mb-2 text-sm font-medium text-slate-700">Available Slots (30-min intervals)</p>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {slots.map((slot) => {
                      const isSelected = createForm.selectedSlot === slot.slot;
                      const isDisabled = slot.status !== "available";
                      const occupiedBySelected = createForm.serviceId && createForm.selectedSlot
                        ? getOccupiedSlots(createForm.selectedSlot, services.find((s) => s.id === createForm.serviceId)?.durationMinutes ?? 30).has(slot.slot)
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
              )}

              {slotsLoading && (
                <div className="md:col-span-2 text-center">
                  <p className="text-sm text-slate-500">Loading available slots...</p>
                </div>
              )}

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

        <div className="grid gap-3 md:grid-cols-4">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search patient, dentist, branch"
            className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
          />
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as "all" | "pending" | "confirmed" | "completed" | "cancelled")}
            className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
          >
            <option value="all">All appointment statuses</option>
            <option value="pending">Pending</option>
            <option value="confirmed">Confirmed</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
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
          <Button variant="outline" onClick={() => void fetchAppointments()} disabled={isLoading} className="w-full md:w-auto">
            {isLoading ? "Refreshing..." : "Refresh"}
          </Button>
        </div>
      </div>

      <div className="space-y-3 border-b border-slate-200 px-4 py-4">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-base font-semibold text-slate-800">Today&apos;s Appointments</h2>
          <p className="text-sm text-slate-500">{todayAppointments.length} scheduled today</p>
        </div>

        {todayAppointments.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 px-4 py-5 text-sm text-slate-500">
            No appointments scheduled for today.
          </div>
        ) : (
          <>
            <div className="space-y-2 md:hidden">
              {todayAppointments.map((appointment) => (
                <article key={`today-mobile-${appointment.id}`} className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-medium text-slate-900">{appointment.patient ?? "Unknown patient"}</p>
                      <p className="mt-1 text-xs text-slate-500">{formatTimeOnly(appointment.appointment_date)}</p>
                      <p className="mt-1 text-xs text-slate-500">Dentist: {appointment.dentist ?? "Unassigned"}</p>
                    </div>
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${getStatusColor(
                        appointment.status,
                      )}`}
                    >
                      {appointment.status.charAt(0).toUpperCase() + appointment.status.slice(1)}
                    </span>
                  </div>
                </article>
              ))}
            </div>

            <div className="hidden overflow-x-auto rounded-xl border border-slate-200 md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-24">Time</TableHead>
                    <TableHead className="w-40">Patient</TableHead>
                    <TableHead className="w-40">Dentist</TableHead>
                    <TableHead className="w-24">Status</TableHead>
                    <TableHead className="w-24">Payment</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {todayAppointments.map((appointment) => (
                    <TableRow key={`today-${appointment.id}`} className="hover:bg-slate-50">
                      <TableCell className="text-sm text-slate-700 text-nowrap">{formatTimeOnly(appointment.appointment_date)}</TableCell>
                      <TableCell className="text-sm text-slate-700">{appointment.patient ?? "-"}</TableCell>
                      <TableCell className="text-sm text-slate-700">{appointment.dentist ?? "-"}</TableCell>
                      <TableCell>
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${getStatusColor(
                            appointment.status,
                          )}`}
                        >
                          {appointment.status.charAt(0).toUpperCase() + appointment.status.slice(1)}
                        </span>
                      </TableCell>
                      <TableCell>
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${getPaymentStatusColor(
                            appointment.payment_status ?? "unpaid",
                          )}`}
                        >
                          {appointment.payment_status ?? "unpaid"}
                        </span>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </div>

      {filteredAppointments.length === 0 ? (
        <div className="p-6 text-center">
          <p className="text-sm text-slate-500">No appointments match the selected filters.</p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="space-y-3 px-1 md:hidden">
            {paginatedAppointments.map((appointment) => (
              <article key={`mobile-${appointment.id}`} className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-medium text-slate-900">{appointment.patient ?? "Unknown patient"}</p>
                    <p className="mt-1 text-xs text-slate-500">{formatDateTime(appointment.appointment_date)}</p>
                    <p className="mt-1 text-xs text-slate-500">Created: {formatDateTime(appointment.created_at)}</p>
                    <p className="mt-1 text-xs text-slate-500">Dentist: {appointment.dentist ?? "Unassigned"}</p>
                    <p className="mt-1 text-xs text-slate-500">Branch: {appointment.branch ?? "-"}</p>
                  </div>
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${getStatusColor(
                      appointment.status,
                    )}`}
                  >
                    {appointment.status.charAt(0).toUpperCase() + appointment.status.slice(1)}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${getPaymentStatusColor(
                      appointment.payment_status ?? "unpaid",
                    )}`}
                  >
                    {appointment.payment_status ?? "unpaid"}
                  </span>
                  <span className="text-xs text-slate-600">Paid: {formatPhpAmount(Number(appointment.paid_amount ?? 0))}</span>
                  <span className="text-xs text-slate-600">To Pay: {formatPhpAmount(Number(appointment.outstanding_amount ?? 0))}</span>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Button size="sm" variant="outline" onClick={() => handleEditOpen(appointment)}>
                    <Pencil className="mr-1 h-4 w-4" />
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void handleSendReminder(appointment.id)}
                    disabled={appointment.status === "cancelled" || sendingReminderFor === appointment.id}
                  >
                    <Bell className="mr-1 h-4 w-4" />
                    {sendingReminderFor === appointment.id ? "Sending..." : "Remind"}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      if (
                        appointment.patient_id &&
                        appointment.branch_id &&
                        appointment.dentist_id &&
                        appointment.status !== "cancelled"
                      ) {
                        setExtendAppointment(appointment);
                      }
                    }}
                    disabled={!appointment.patient_id || !appointment.branch_id || !appointment.dentist_id || appointment.status === "cancelled"}
                  >
                    <CalendarPlus className="mr-1 h-4 w-4" />
                    Follow-up
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      if (Number(appointment.outstanding_amount ?? 0) > 0) {
                        setOnsitePaymentAppointment(appointment);
                        setOnsitePaymentNote("");
                        const hasDiscount = Number(appointment.discount_amount ?? 0) > 0;
                        setOnsiteDiscountType(hasDiscount ? (appointment.discount_type ?? "flat") : "none");
                        setOnsiteDiscountValue(
                          hasDiscount ? String(Number(appointment.discount_value ?? appointment.discount_amount ?? 0)) : "",
                        );
                        setOnsiteDiscountReason(String(appointment.discount_reason ?? ""));
                      }
                    }}
                    disabled={Number(appointment.outstanding_amount ?? 0) <= 0}
                  >
                    <HandCoins className="mr-1 h-4 w-4" />
                    Settle
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setDeleteId(appointment.id)}
                    className="col-span-2 border-rose-200 text-rose-700 hover:bg-rose-50"
                  >
                    <Trash2 className="mr-1 h-4 w-4" />
                    Cancel Appointment
                  </Button>
                </div>

                {appointment.payment_status === "unpaid" ? null : (
                  <AppointmentPaymentsModal
                    appointmentId={appointment.id}
                    label="View receipts"
                    className="mt-3 inline-flex w-full items-center justify-center rounded-md border border-[#1a73e8] px-3 py-2 text-sm font-medium text-[#1a73e8] transition hover:bg-blue-50"
                  />
                )}
              </article>
            ))}
          </div>

          <div className="hidden overflow-x-auto md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-32">Date & Time</TableHead>
                <TableHead className="w-32">Created At</TableHead>
                <TableHead className="w-32">Patient</TableHead>
                <TableHead className="w-32">Dentist</TableHead>
                <TableHead className="w-32">Branch</TableHead>
                <TableHead className="w-24">Status</TableHead>
                <TableHead className="w-24">Payment</TableHead>
                <TableHead className="w-32">Discount</TableHead>
                <TableHead className="w-24 text-right">Paid</TableHead>
                <TableHead className="w-24 text-right">To Pay</TableHead>
                <TableHead className="w-20">Receipts</TableHead>
                <TableHead className="w-20">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginatedAppointments.map((appointment) => (
                <TableRow key={appointment.id} className="hover:bg-slate-50">
                  <TableCell className="text-sm text-slate-700 text-nowrap">
                    {formatDateTime(appointment.appointment_date)}
                  </TableCell>
                  <TableCell className="text-sm text-slate-700 text-nowrap">
                    {formatDateTime(appointment.created_at)}
                  </TableCell>
                  <TableCell className="text-sm text-slate-700">
                    {appointment.patient ?? "—"}
                  </TableCell>
                  <TableCell className="text-sm text-slate-700">
                    {appointment.dentist ?? "—"}
                  </TableCell>
                  <TableCell className="text-sm text-slate-700 text-nowrap">
                    {appointment.branch ?? "—"}
                  </TableCell>
                  <TableCell>
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${getStatusColor(
                        appointment.status,
                      )}`}
                    >
                      {appointment.status.charAt(0).toUpperCase() + appointment.status.slice(1)}
                    </span>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${getPaymentStatusColor(
                          appointment.payment_status ?? "unpaid",
                        )}`}
                      >
                        {appointment.payment_status ?? "unpaid"}
                      </span>
                      {appointment.payment_status_overridden ? (
                        <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-indigo-700">
                          Override
                        </span>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="text-sm text-slate-700">
                    {Number(appointment.discount_amount ?? 0) > 0 ? (
                      <div className="leading-tight">
                        <p className="font-medium text-slate-900">-{formatPhpAmount(Number(appointment.discount_amount ?? 0))}</p>
                        <p className="text-xs text-slate-500">
                          {appointment.discount_type === "percent"
                            ? `${Number(appointment.discount_value ?? 0)}%`
                            : "Flat"}
                          {appointment.discount_reason ? ` • ${appointment.discount_reason}` : ""}
                        </p>
                      </div>
                    ) : (
                      "—"
                    )}
                  </TableCell>
                  <TableCell className="text-right text-sm text-slate-700">
                    {formatPhpAmount(Number(appointment.paid_amount ?? 0))}
                  </TableCell>
                  <TableCell className="text-right text-sm font-medium text-slate-900">
                    {formatPhpAmount(Number(appointment.outstanding_amount ?? 0))}
                  </TableCell>
                  <TableCell>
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
                  <TableCell>
                    <div className="relative flex items-center justify-end">
                      <button
                        type="button"
                        onClick={() => toggleActionMenu(appointment.id)}
                        className="rounded p-1 border border-black/40 hover:cursor-pointer text-slate-600 hover:bg-slate-100"
                        aria-label="Open appointment actions"
                        aria-expanded={openActionMenuId === appointment.id}
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>

                      {openActionMenuId === appointment.id ? (
                        <>
                          <button
                            type="button"
                            aria-hidden="true"
                            tabIndex={-1}
                            onClick={closeActionMenu}
                            className="fixed inset-0 z-20 cursor-default bg-transparent"
                          />
                          <div className="absolute right-0 top-full z-30 mt-2 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
                            <button
                              type="button"
                              onClick={() => {
                                closeActionMenu();
                                if (
                                  appointment.patient_id &&
                                  appointment.branch_id &&
                                  appointment.dentist_id &&
                                  appointment.status !== "cancelled"
                                ) {
                                  setExtendAppointment(appointment);
                                }
                              }}
                              disabled={
                                !appointment.patient_id ||
                                !appointment.branch_id ||
                                !appointment.dentist_id ||
                                appointment.status === "cancelled"
                              }
                              className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-slate-400"
                            >
                              <CalendarPlus className="h-4 w-4" />
                              Extend appointment
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                closeActionMenu();
                                if (Number(appointment.outstanding_amount ?? 0) > 0) {
                                  setOnsitePaymentAppointment(appointment);
                                  setOnsitePaymentNote("");
                                  const hasDiscount = Number(appointment.discount_amount ?? 0) > 0;
                                  setOnsiteDiscountType(hasDiscount ? (appointment.discount_type ?? "flat") : "none");
                                  setOnsiteDiscountValue(
                                    hasDiscount ? String(Number(appointment.discount_value ?? appointment.discount_amount ?? 0)) : "",
                                  );
                                  setOnsiteDiscountReason(String(appointment.discount_reason ?? ""));
                                }
                              }}
                              disabled={Number(appointment.outstanding_amount ?? 0) <= 0}
                              className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-slate-400"
                            >
                              <HandCoins className="h-4 w-4" />
                              Settle onsite payment
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                closeActionMenu();
                                handleEditOpen(appointment);
                              }}
                              className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50"
                            >
                              <Pencil className="h-4 w-4" />
                              Edit appointment
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSendReminder(appointment.id)}
                              disabled={appointment.status === "cancelled" || sendingReminderFor === appointment.id}
                              className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-slate-400"
                            >
                              <Bell className="h-4 w-4" />
                              {sendingReminderFor === appointment.id ? "Sending..." : "Send reminder"}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                closeActionMenu();
                                setDeleteId(appointment.id);
                              }}
                              className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm text-rose-700 hover:bg-rose-50"
                            >
                              <Trash2 className="h-4 w-4" />
                              Cancel appointment
                            </button>
                          </div>
                        </>
                      ) : null}

                      <Dialog open={editingId === appointment.id} onOpenChange={(open) => !open && setEditingId(null)}>
                        {/* <DialogTrigger asChild>
                          <button
                            onClick={() => handleEditOpen(appointment)}
                            className="rounded p-1.5 text-slate-600 hover:bg-slate-100"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                        </DialogTrigger> */}
                        <DialogContent>
                          <DialogHeader>
                            <DialogTitle>Edit Appointment</DialogTitle>
                            <DialogDescription>Update appointment status and billing payment status override.</DialogDescription>
                          </DialogHeader>

                          <div className="space-y-4">
                            <div>
                              <label className="text-sm font-medium text-slate-700">Status</label>
                              <select
                                value={editingStatus}
                                onChange={(e) => setEditingStatus(e.target.value)}
                                className="mt-1 h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                              >
                                <option value="pending">Pending</option>
                                <option value="confirmed">Confirmed</option>
                                <option value="completed">Completed</option>
                                <option value="cancelled">Cancelled</option>
                              </select>
                            </div>
                            <div>
                              <label className="text-sm font-medium text-slate-700">Appointment Date and Time</label>
                              <input
                                type="datetime-local"
                                value={editingDateTime}
                                onChange={(e) => setEditingDateTime(e.target.value)}
                                className="mt-1 h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                              />
                            </div>
                            <div>
                              <label className="text-sm font-medium text-slate-700">Payment Status Override</label>
                              <select
                                value={editingPaymentStatus}
                                onChange={(e) => setEditingPaymentStatus(e.target.value as "unpaid" | "partial" | "paid")}
                                className="mt-1 h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm capitalize"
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
                                  onChange={(e) => setEditingDiscountType(e.target.value as "none" | "percent" | "flat")}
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
                                  onChange={(e) => setEditingDiscountValue(e.target.value)}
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
                                  onChange={(e) => setEditingDiscountReason(e.target.value)}
                                  placeholder="Reason for discount"
                                  className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                                />
                              </div>
                            </div>
                          </div>

                          <DialogFooter>
                            <Button
                              variant="outline"
                              onClick={() => setEditingId(null)}
                              disabled={isEditSaving}
                            >
                              Cancel
                            </Button>
                            <Button
                              onClick={handleEditSave}
                              disabled={isEditSaving || !editingStatus}
                              className="bg-[#1a73e8] hover:bg-[#1666cd]"
                            >
                              {isEditSaving ? "Saving..." : "Save"}
                            </Button>
                          </DialogFooter>
                        </DialogContent>
                      </Dialog>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          </div>

          <div className="flex flex-col gap-2 border-t border-slate-200 px-4 pb-4 pt-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-slate-600">
              Page {safeCurrentPage} of {totalPages}
              {filteredAppointments.length > 0 ? (
                <span className="ml-2 text-slate-500">
                  Showing {(safeCurrentPage - 1) * pageSize + 1}-{Math.min(safeCurrentPage * pageSize, filteredAppointments.length)} of {filteredAppointments.length}
                </span>
              ) : null}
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
        </div>
      )}

      <Dialog open={Boolean(onsitePaymentAppointment)} onOpenChange={(open) => !open && setOnsitePaymentAppointment(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Settle Onsite Payment</DialogTitle>
            <DialogDescription>
              Record the remaining amount as paid onsite for this appointment.
            </DialogDescription>
          </DialogHeader>

          {onsitePaymentAppointment ? (
            <div className="space-y-3">
              {(() => {
                const basePrice = Number(onsitePaymentAppointment.original_service_price ?? onsitePaymentAppointment.service_price ?? 0);
                const paidAmount = Number(onsitePaymentAppointment.paid_amount ?? 0);
                const enteredValue = Number(onsiteDiscountValue);
                const normalizedValue = Number.isFinite(enteredValue) ? Math.max(0, enteredValue) : 0;
                const discountAmount = onsiteDiscountType === "percent"
                  ? Math.min(basePrice, basePrice * (Math.min(100, normalizedValue) / 100))
                  : onsiteDiscountType === "flat"
                    ? Math.min(basePrice, normalizedValue)
                    : 0;
                const effectivePrice = Math.max(0, basePrice - discountAmount);
                const previewRemaining = Math.max(0, effectivePrice - paidAmount);

                return (
                  <>
              <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
                <p>
                  Service: <span className="font-medium text-slate-900">{onsitePaymentAppointment.service_name ?? "Dental Service"}</span>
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
            <Button
              variant="outline"
              onClick={() => setOnsitePaymentAppointment(null)}
              disabled={isOnsitePaymentSaving}
            >
              Cancel
            </Button>
            <Button
              onClick={handleSettleOnsitePayment}
              disabled={isOnsitePaymentSaving || !onsitePaymentAppointment}
              className="bg-emerald-600 hover:bg-emerald-700"
            >
              {isOnsitePaymentSaving ? "Saving..." : "Mark Remaining as Paid"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteId !== null} onOpenChange={(open) => !open && setDeleteId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel Appointment</DialogTitle>
            <DialogDescription>
              Are you sure you want to cancel this appointment? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDeleteId(null)}
              disabled={isDeleteConfirming}
            >
              Keep
            </Button>
            <Button
              onClick={handleDeleteConfirm}
              disabled={isDeleteConfirming}
              className="bg-red-600 hover:bg-red-700"
            >
              {isDeleteConfirming ? "Cancelling..." : "Cancel Appointment"}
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
          extendAppointment &&
          extendAppointment.patient_id &&
          extendAppointment.branch_id &&
          extendAppointment.dentist_id
            ? {
                id: extendAppointment.id,
                patientName: extendAppointment.patient ?? "Patient",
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
    </div>
  );
}
