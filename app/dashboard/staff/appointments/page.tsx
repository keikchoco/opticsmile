"use client";

import { useEffect, useState } from "react";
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
import { Pencil, Plus } from "lucide-react";

type Appointment = {
  id: string;
  patient: string;
  dentist: string | null;
  dentist_id: string | null;
  appointment_date: string;
  status: string;
  payment_status?: "unpaid" | "partial" | "paid";
  payment_status_overridden?: boolean;
  paid_amount?: number;
  outstanding_amount?: number;
  branch?: string | null;
};

type Dentist = { id: string; name: string };
type Service = { id: string; name: string; durationMinutes: number };
type Patient = { id: string; name: string };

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

export default function StaffAppointmentsPage() {
  const [rows, setRows] = useState<Appointment[]>([]);
  const [dentists, setDentists] = useState<Dentist[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [statusFilter, setStatusFilter] = useState<"all" | string>("all");
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<"all" | "unpaid" | "partial" | "paid">("all");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingStatus, setEditingStatus] = useState<"pending" | "confirmed" | "completed" | "cancelled">("pending");
  const [editingPaymentStatus, setEditingPaymentStatus] = useState<"unpaid" | "partial" | "paid">("unpaid");
  const [isEditSaving, setIsEditSaving] = useState(false);
  const [createForm, setCreateForm] = useState({
    patientId: "",
    dentistId: "",
    serviceId: "",
    date: "",
    time: "09:00",
    notes: "",
  });

  async function load() {
    setLoading(true);
    try {
      const [appointmentsRes, dentistsRes, servicesRes, patientsRes] = await Promise.all([
        fetch("/api/appointments"),
        fetch("/api/dentists"),
        fetch("/api/services"),
        fetch("/api/patients"),
      ]);
      const appointmentsBody = (await appointmentsRes.json().catch(() => [])) as Appointment[] | { error?: string };
      const dentistsBody = (await dentistsRes.json().catch(() => [])) as Dentist[] | { error?: string };
      const servicesBody = (await servicesRes.json().catch(() => [])) as Service[] | { error?: string };
      const patientsBody = (await patientsRes.json().catch(() => [])) as Patient[] | { error?: string };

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
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to load data.";
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateWalkIn() {
    if (!createForm.patientId || !createForm.dentistId || !createForm.serviceId || !createForm.date || !createForm.time) {
      toast.error("Please fill in all required fields");
      return;
    }

    setIsCreating(true);
    try {
      const appointmentDateTime = `${createForm.date}T${createForm.time}`;
      // Need to get session/branchId  - for now use window or pass via props
      // This will be filled in by server action or from context
      const response = await fetch("/api/appointments/walkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId: createForm.patientId,
          branchId: "placeholder", // Will be replaced by server session
          dentistId: createForm.dentistId,
          serviceId: createForm.serviceId,
          date: appointmentDateTime,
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
        date: "",
        time: "09:00",
        notes: "",
      });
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
    setEditingPaymentStatus(row.payment_status ?? "unpaid");
  }

  async function saveEditModal() {
    if (!editingId) {
      return;
    }

    setIsEditSaving(true);
    try {
      const statusResponse = await fetch(`/api/appointments/${editingId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: editingStatus }),
      });
      const statusBody = (await statusResponse.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!statusResponse.ok || !statusBody.ok) {
        throw new Error(statusBody.error ?? "Failed to update appointment status.");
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

      toast.success("Appointment updated.");
      setEditingId(null);
      await load();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to update appointment.";
      toast.error(message);
    } finally {
      setIsEditSaving(false);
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
          <div className="flex items-center justify-between gap-2 md:col-span-2">
            <Button variant="outline" onClick={() => void load()} disabled={loading}>
              {loading ? "Refreshing..." : "Refresh"}
            </Button>
            <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
              <DialogTrigger asChild>
                <Button className="bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-2">
                  <Plus className="h-4 w-4" />
                  Walk-In
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-md">
                <DialogHeader>
                  <DialogTitle>Create Walk-In Appointment</DialogTitle>
                  <DialogDescription>Add a new appointment for a walk-in patient.</DialogDescription>
                </DialogHeader>

                <div className="space-y-4">
                  <div>
                    <label className="text-sm font-medium text-slate-700">Patient *</label>
                    <ComboBox
                      options={patients.map((p) => ({ value: p.id, label: p.name }))}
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
                          {service.name}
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

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-sm font-medium text-slate-700">Date *</label>
                      <input
                        type="date"
                        value={createForm.date}
                        onChange={(e) => setCreateForm({ ...createForm, date: e.target.value })}
                        className="mt-1 h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                      />
                    </div>
                    <div>
                      <label className="text-sm font-medium text-slate-700">Time *</label>
                      <input
                        type="time"
                        value={createForm.time}
                        onChange={(e) => setCreateForm({ ...createForm, time: e.target.value })}
                        className="mt-1 h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                      />
                    </div>
                  </div>

                  <div>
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

        <div className="mt-4 space-y-3 md:hidden">
          {filteredRows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500">
              No appointments found.
            </div>
          ) : null}
          {filteredRows.map((row) => (
            <article key={row.id} className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-base font-semibold text-slate-900">{row.patient}</p>
                  <p className="text-xs text-slate-500">{new Date(row.appointment_date).toLocaleString()}</p>
                </div>
                <span className={`rounded-full px-2 py-1 text-xs font-medium capitalize ${statusChipClass(row.status)}`}>
                  {row.status}
                </span>
              </div>
              <div className="mt-3 grid gap-2">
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
                <Button size="sm" variant="outline" onClick={() => openEditModal(row)}>
                  <Pencil className="mr-1 h-4 w-4" />
                  Edit Statuses
                </Button>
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
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Payment</th>
                <th className="px-3 py-3 text-right">Paid</th>
                <th className="px-3 py-3 text-right">To Pay</th>
                <th className="px-3 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.length === 0 ? (
                <tr>
                  <td className="px-3 py-6 text-center text-slate-500" colSpan={8}>
                    No appointments found.
                  </td>
                </tr>
              ) : null}
              {filteredRows.map((row) => (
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
                  <td className="px-3 py-3 text-right text-slate-600">{formatPhpAmount(Number(row.paid_amount ?? 0))}</td>
                  <td className="px-3 py-3 text-right font-medium text-slate-900">{formatPhpAmount(Number(row.outstanding_amount ?? 0))}</td>
                  <td className="px-3 py-3">
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="outline" onClick={() => openEditModal(row)}>
                        <Pencil className="mr-1 h-4 w-4" />
                        Edit
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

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
      </section>
    </div>
  );
}
