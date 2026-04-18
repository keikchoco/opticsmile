"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus } from "lucide-react";
import ExtendAppointmentDialog from "@/components/dashboard/ExtendAppointmentDialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type Appointment = {
  id: string;
  patient: string | null;
  patient_id?: string | null;
  dentist_id?: string | null;
  branch_id?: string | null;
  appointment_date: string;
  created_at: string;
  status: string;
  branch: string | null;
};

type DateFilter = "all" | "today" | "upcoming" | "past";
type StatusFilter = "all" | "pending" | "confirmed" | "completed" | "cancelled";

function formatDateTime(value: string) {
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

function formatTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function statusClass(status: string) {
  const normalized = status.toLowerCase();
  if (normalized === "confirmed") return "bg-emerald-100 text-emerald-700";
  if (normalized === "completed") return "bg-blue-100 text-blue-700";
  if (normalized === "cancelled") return "bg-rose-100 text-rose-700";
  return "bg-amber-100 text-amber-700";
}

export default function DentistScheduleManager({ initialRows }: { initialRows: Appointment[] }) {
  const [rows, setRows] = useState(initialRows);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [extendAppointment, setExtendAppointment] = useState<Appointment | null>(null);
  const [query, setQuery] = useState("");
  const [dateFilter, setDateFilter] = useState<DateFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const router = useRouter();

  const sortedRows = useMemo(
    () => [...rows].sort((a, b) => new Date(a.appointment_date).getTime() - new Date(b.appointment_date).getTime()),
    [rows],
  );

  const todayRows = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

    return sortedRows.filter((row) => {
      const appointmentDate = new Date(row.appointment_date);
      return appointmentDate >= startOfToday && appointmentDate <= endOfToday;
    });
  }, [sortedRows]);

  const filteredRows = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    const normalizedQuery = query.trim().toLowerCase();

    return sortedRows.filter((row) => {
      const appointmentDate = new Date(row.appointment_date);
      const status = row.status.toLowerCase() as StatusFilter;

      if (dateFilter === "today" && !(appointmentDate >= startOfToday && appointmentDate <= endOfToday)) {
        return false;
      }

      if (dateFilter === "upcoming" && appointmentDate <= now) {
        return false;
      }

      if (dateFilter === "past" && appointmentDate >= startOfToday) {
        return false;
      }

      if (statusFilter !== "all" && status !== statusFilter) {
        return false;
      }

      if (!normalizedQuery) {
        return true;
      }

      const searchable = [
        String(row.patient ?? ""),
        row.status,
        formatDateTime(row.appointment_date),
      ]
        .join(" ")
        .toLowerCase();

      return searchable.includes(normalizedQuery);
    });
  }, [sortedRows, query, dateFilter, statusFilter]);

  async function updateStatus(id: string, status: string) {
    setBusyId(id);
    const res = await fetch(`/api/appointments/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });

    if (res.ok) {
      setRows((current) => current.map((row) => (row.id === id ? { ...row, status } : row)));
      router.refresh();
    }

    setBusyId(null);
  }

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-3xl font-semibold text-[#152a49] sm:text-4xl">My Schedule</h1>
        <p className="mt-2 text-sm text-[#6f84a0] sm:text-base">Appointments assigned specifically to your account.</p>
      </header>

      <section className="rounded-2xl border border-[#dbe8f8] bg-white p-4 shadow-sm">
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_auto]">
          <label className="grid gap-1 text-sm text-slate-700">
            <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#5a7ba2]">Search</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search patient, status, date"
              className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
            />
          </label>
          <label className="grid gap-1 text-sm text-slate-700">
            <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#5a7ba2]">Date</span>
            <select
              value={dateFilter}
              onChange={(event) => setDateFilter(event.target.value as DateFilter)}
              className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
            >
              <option value="all">All</option>
              <option value="today">Today</option>
              <option value="upcoming">Upcoming</option>
              <option value="past">Past</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm text-slate-700">
            <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#5a7ba2]">Status</span>
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
              className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
            >
              <option value="all">All</option>
              <option value="pending">Pending</option>
              <option value="confirmed">Confirmed</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </label>
          <div className="flex items-end md:col-span-2 lg:col-span-1">
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setDateFilter("all");
                setStatusFilter("all");
              }}
              className="h-10 w-full rounded-md border border-slate-200 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 lg:w-auto"
            >
              Reset
            </button>
          </div>
        </div>
        <p className="mt-3 text-sm text-slate-500">Showing {filteredRows.length} of {rows.length} appointments.</p>
      </section>

      <section className="rounded-2xl border border-[#dbe8f8] bg-white p-5 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-[#123e70]">Today&apos;s Appointments</h2>
          <span className="rounded-full bg-[#eff5ff] px-3 py-1 text-xs font-semibold text-[#1a73e8]">
            {todayRows.length} today
          </span>
        </div>

        {todayRows.length === 0 ? (
          <p className="text-sm text-slate-500">No appointments for today.</p>
        ) : (
          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {todayRows.map((row) => (
              <div key={`today-${row.id}`} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="font-medium text-slate-900">{row.patient ?? "Unknown patient"}</p>
                <p className="mt-1 text-sm text-slate-600">{formatTime(row.appointment_date)}</p>
                <span className={`mt-2 inline-flex rounded-full px-2.5 py-1 text-xs font-medium capitalize ${statusClass(row.status)}`}>
                  {row.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="overflow-hidden rounded-2xl border border-[#dbe8f8] bg-white shadow-sm">
        {filteredRows.length === 0 ? (
          <div className="p-5 text-sm text-slate-500">
            {rows.length === 0 ? "No appointments assigned yet." : "No appointments match the selected filters."}
          </div>
        ) : (
          <>
            <div className="space-y-3 p-4 md:hidden">
              {filteredRows.map((row) => (
                <article key={`mobile-${row.id}`} className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-medium text-slate-900">{row.patient ?? "Unknown patient"}</p>
                      <p className="mt-1 text-xs text-slate-500">{formatDateTime(row.appointment_date)}</p>
                      <p className="mt-1 text-xs text-slate-500">Created: {formatDateTime(row.created_at)}</p>
                    </div>
                    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium capitalize ${statusClass(row.status)}`}>
                      {row.status}
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      className="inline-flex items-center justify-center gap-1 rounded border border-indigo-300 px-3 py-2 text-xs font-medium text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
                      onClick={() => setExtendAppointment(row)}
                      disabled={!row.patient_id || !row.branch_id || !row.dentist_id || row.status === "cancelled"}
                    >
                      <CalendarPlus className="h-3.5 w-3.5" />
                      Follow-up
                    </button>
                    {(["confirmed", "completed", "cancelled"] as const).map((status) => (
                      <button
                        key={`${row.id}-${status}`}
                        className="rounded border px-2.5 py-2 text-xs font-medium capitalize hover:bg-slate-100 disabled:opacity-50"
                        onClick={() => updateStatus(row.id, status)}
                        disabled={busyId === row.id || row.status === status}
                      >
                        {busyId === row.id && row.status !== status ? "Updating..." : status}
                      </button>
                    ))}
                  </div>
                </article>
              ))}
            </div>

            <div className="hidden overflow-x-auto md:block">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50">
                    <TableHead>Patient</TableHead>
                    <TableHead>Date & Time</TableHead>
                    <TableHead>Created At</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredRows.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="font-medium text-slate-900">{row.patient ?? "Unknown patient"}</TableCell>
                      <TableCell>{formatDateTime(row.appointment_date)}</TableCell>
                      <TableCell>{formatDateTime(row.created_at)}</TableCell>
                      <TableCell>
                        <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium capitalize ${statusClass(row.status)}`}>
                          {row.status}
                        </span>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex flex-wrap justify-end gap-2">
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 rounded border border-indigo-300 px-3 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
                            onClick={() => setExtendAppointment(row)}
                            disabled={!row.patient_id || !row.branch_id || !row.dentist_id || row.status === "cancelled"}
                          >
                            <CalendarPlus className="h-3.5 w-3.5" />
                            Follow-up
                          </button>
                          {["confirmed", "completed", "cancelled"].map((status) => (
                            <button
                              key={status}
                              className="rounded border px-2.5 py-1 text-xs font-medium capitalize hover:bg-slate-100 disabled:opacity-50"
                              onClick={() => updateStatus(row.id, status)}
                              disabled={busyId === row.id || row.status === status}
                            >
                              {status}
                            </button>
                          ))}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </section>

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
                patientName: extendAppointment.patient ?? "Patient",
                patientId: extendAppointment.patient_id,
                branchId: extendAppointment.branch_id,
                dentistId: extendAppointment.dentist_id,
              }
            : null
        }
        onRequested={() => {
          setExtendAppointment(null);
          router.refresh();
        }}
      />
    </div>
  );
}
