"use client";

import { useEffect, useState } from "react";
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
import { toast } from "sonner";
import { Pencil, Trash2, Plus } from "lucide-react";

type BranchRow = { id: string; name: string };
type DentistRow = { id: string; name: string };
type ServiceRow = { id: string; name: string; durationMinutes: number; price: number };
type PatientRow = { id: string; name: string };
type SlotOption = { slot: string; status: "available" | "booked" | "overlap" | "unavailable" };

type AppointmentRow = {
  id: string;
  appointment_date: string;
  status: "pending" | "confirmed" | "completed" | "cancelled";
  patient: string | null;
  dentist: string | null;
  branch: string | null;
  payment_status?: "unpaid" | "partial" | "paid";
  payment_status_overridden?: boolean;
  paid_amount?: number;
  outstanding_amount?: number;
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

export default function AdminAppointmentsManager() {
  const [appointments, setAppointments] = useState<AppointmentRow[]>([]);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "confirmed" | "completed" | "cancelled">("all");
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<"all" | "unpaid" | "partial" | "paid">("all");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingStatus, setEditingStatus] = useState<string>("");
  const [editingPaymentStatus, setEditingPaymentStatus] = useState<"unpaid" | "partial" | "paid">("unpaid");
  const [isEditSaving, setIsEditSaving] = useState(false);

  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [isDeleteConfirming, setIsDeleteConfirming] = useState(false);

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [branches, setBranches] = useState<BranchRow[]>([]);
  const [dentists, setDentists] = useState<DentistRow[]>([]);
  const [services, setServices] = useState<ServiceRow[]>([]);
  const [patients, setPatients] = useState<PatientRow[]>([]);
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
    setEditingId(appointment.id);
    setEditingStatus(appointment.status);
    setEditingPaymentStatus(appointment.payment_status ?? "unpaid");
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

      const paymentResponse = await fetch(`/api/appointments/${editingId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentStatus: editingPaymentStatus }),
      });

      if (!paymentResponse.ok) {
        const data = await paymentResponse.json();
        throw new Error(data.error || "Failed to update payment status");
      }

      toast.success("Appointment updated successfully");
      setEditingId(null);
      setEditingStatus("");
      setEditingPaymentStatus("unpaid");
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
      await fetchAppointments();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to cancel appointment");
    } finally {
      setIsDeleteConfirming(false);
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
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-semibold text-slate-700">
            Showing <span className="text-[#1a73e8]">{filteredAppointments.length}</span> of {appointments.length} appointments
          </p>
          <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
          <DialogTrigger asChild>
            <Button className="bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-2">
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
                <label className="text-sm font-medium text-slate-700">Patient *</label>
                <ComboBox
                  options={createForm.branchId ? patients.map((p) => ({ value: p.id, label: p.name })) : []}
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
          <Button variant="outline" onClick={() => void fetchAppointments()} disabled={isLoading}>
            {isLoading ? "Refreshing..." : "Refresh"}
          </Button>
        </div>
      </div>

      {filteredAppointments.length === 0 ? (
        <div className="p-6 text-center">
          <p className="text-sm text-slate-500">No appointments match the selected filters.</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-32">Date & Time</TableHead>
                <TableHead className="w-32">Patient</TableHead>
                <TableHead className="w-32">Dentist</TableHead>
                <TableHead className="w-32">Branch</TableHead>
                <TableHead className="w-24">Status</TableHead>
                <TableHead className="w-24">Payment</TableHead>
                <TableHead className="w-24 text-right">Paid</TableHead>
                <TableHead className="w-24 text-right">To Pay</TableHead>
                <TableHead className="w-20">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredAppointments.map((appointment) => (
                <TableRow key={appointment.id} className="hover:bg-slate-50">
                  <TableCell className="text-sm text-slate-700">
                    {formatDateTime(appointment.appointment_date)}
                  </TableCell>
                  <TableCell className="text-sm text-slate-700">
                    {appointment.patient ?? "—"}
                  </TableCell>
                  <TableCell className="text-sm text-slate-700">
                    {appointment.dentist ?? "—"}
                  </TableCell>
                  <TableCell className="text-sm text-slate-700">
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
                  <TableCell className="text-right text-sm text-slate-700">
                    {formatPhpAmount(Number(appointment.paid_amount ?? 0))}
                  </TableCell>
                  <TableCell className="text-right text-sm font-medium text-slate-900">
                    {formatPhpAmount(Number(appointment.outstanding_amount ?? 0))}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Dialog open={editingId === appointment.id} onOpenChange={(open) => !open && setEditingId(null)}>
                        <DialogTrigger asChild>
                          <button
                            onClick={() => handleEditOpen(appointment)}
                            className="rounded p-1.5 text-slate-600 hover:bg-slate-100"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                        </DialogTrigger>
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

                      <Dialog open={deleteId === appointment.id} onOpenChange={(open) => !open && setDeleteId(null)}>
                        <DialogTrigger asChild>
                          <button
                            onClick={() => setDeleteId(appointment.id)}
                            className="rounded p-1.5 text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </DialogTrigger>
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
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
