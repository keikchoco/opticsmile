"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

type Appointment = {
  id: string;
  patient: string;
  dentist: string | null;
  dentist_id: string | null;
  appointment_date: string;
  status: string;
  branch?: string | null;
};

type Dentist = { id: string; name: string };

const statusOptions = ["pending", "confirmed", "completed", "cancelled"] as const;

function statusChipClass(status: string) {
  if (status === "confirmed") return "bg-emerald-100 text-emerald-700";
  if (status === "completed") return "bg-blue-100 text-blue-700";
  if (status === "cancelled") return "bg-rose-100 text-rose-700";
  return "bg-amber-100 text-amber-700";
}

export default function StaffAppointmentsPage() {
  const [rows, setRows] = useState<Appointment[]>([]);
  const [dentists, setDentists] = useState<Dentist[]>([]);
  const [statusFilter, setStatusFilter] = useState<"all" | string>("all");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const [appointmentsRes, dentistsRes] = await Promise.all([fetch("/api/appointments"), fetch("/api/dentists")]);
      const appointmentsBody = (await appointmentsRes.json().catch(() => [])) as Appointment[] | { error?: string };
      const dentistsBody = (await dentistsRes.json().catch(() => [])) as Dentist[] | { error?: string };

      if (!appointmentsRes.ok || !Array.isArray(appointmentsBody)) {
        const message = !Array.isArray(appointmentsBody) ? appointmentsBody.error : undefined;
        throw new Error(message ?? "Failed to load appointments.");
      }

      if (!dentistsRes.ok || !Array.isArray(dentistsBody)) {
        const message = !Array.isArray(dentistsBody) ? dentistsBody.error : undefined;
        throw new Error(message ?? "Failed to load dentists.");
      }

      setRows(appointmentsBody);
      setDentists(dentistsBody);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to load data.";
      toast.error(message);
    } finally {
      setLoading(false);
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

  async function updateStatus(appointmentId: string, status: string) {
    try {
      const response = await fetch(`/api/appointments/${appointmentId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const body = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!response.ok || !body.ok) {
        throw new Error(body.error ?? "Failed to update status.");
      }
      toast.success("Appointment status updated.");
      await load();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to update status.";
      toast.error(message);
    }
  }

  const normalizedQuery = query.trim().toLowerCase();
  const filteredRows = rows.filter((row) => {
    if (statusFilter !== "all" && row.status !== statusFilter) {
      return false;
    }
    if (!normalizedQuery) {
      return true;
    }
    return [row.patient, row.dentist ?? "", row.branch ?? "", row.status].join(" ").toLowerCase().includes(normalizedQuery);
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
        <div className="grid gap-3 md:grid-cols-3">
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
          <div className="flex items-center justify-end">
            <Button variant="outline" onClick={() => void load()} disabled={loading}>
              {loading ? "Refreshing..." : "Refresh"}
            </Button>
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
                <select
                  className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm capitalize"
                  value={row.status}
                  onChange={(event) => void updateStatus(row.id, event.target.value)}
                >
                  {statusOptions.map((status) => (
                    <option key={status} value={status} className="capitalize">
                      {status}
                    </option>
                  ))}
                </select>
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
                <th className="px-3 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.length === 0 ? (
                <tr>
                  <td className="px-3 py-6 text-center text-slate-500" colSpan={5}>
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
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="outline" onClick={() => void updateStatus(row.id, "confirmed")}>Confirm</Button>
                      <Button size="sm" variant="outline" onClick={() => void updateStatus(row.id, "cancelled")}>Cancel</Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
