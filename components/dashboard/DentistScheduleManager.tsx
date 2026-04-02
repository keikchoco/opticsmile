"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus } from "lucide-react";
import ExtendAppointmentDialog from "@/components/dashboard/ExtendAppointmentDialog";

type Appointment = {
  id: string;
  patient: string | null;
  patient_id?: string | null;
  dentist_id?: string | null;
  branch_id?: string | null;
  appointment_date: string;
  status: string;
  branch: string | null;
};

type ScheduleFilter = "all" | "today" | "upcoming" | "completed" | "cancelled";

export default function DentistScheduleManager({ initialRows }: { initialRows: Appointment[] }) {
  const [rows, setRows] = useState(initialRows);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [extendAppointment, setExtendAppointment] = useState<Appointment | null>(null);
  const [activeFilter, setActiveFilter] = useState<ScheduleFilter>("all");
  const router = useRouter();

  const sortedRows = useMemo(
    () => [...rows].sort((a, b) => new Date(a.appointment_date).getTime() - new Date(b.appointment_date).getTime()),
    [rows],
  );

  const filteredRows = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

    return sortedRows.filter((row) => {
      const appointmentDate = new Date(row.appointment_date);
      const status = row.status.toLowerCase();

      if (activeFilter === "today") {
        return appointmentDate >= startOfToday && appointmentDate <= endOfToday;
      }

      if (activeFilter === "upcoming") {
        return appointmentDate > now && (status === "pending" || status === "confirmed");
      }

      if (activeFilter === "completed") {
        return status === "completed";
      }

      if (activeFilter === "cancelled") {
        return status === "cancelled";
      }

      return true;
    });
  }, [sortedRows, activeFilter]);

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
    <div className="space-y-4">
      <header>
        <h1 className="text-3xl font-semibold text-[#152a49] sm:text-4xl">My Schedule</h1>
        <p className="mt-2 text-sm text-[#6f84a0] sm:text-base">Appointments assigned specifically to your account.</p>
      </header>

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
        {([
          { key: "all", label: "All" },
          { key: "today", label: "Today" },
          { key: "upcoming", label: "Upcoming" },
          { key: "completed", label: "Completed" },
          { key: "cancelled", label: "Cancelled" },
        ] as Array<{ key: ScheduleFilter; label: string }>).map((option) => (
          <button
            key={option.key}
            type="button"
            onClick={() => setActiveFilter(option.key)}
            className={[
              "rounded-lg px-3 py-1.5 text-sm transition",
              activeFilter === option.key
                ? "bg-[#e8f1ff] font-medium text-[#1a73e8]"
                : "text-slate-600 hover:bg-slate-100",
            ].join(" ")}
          >
            {option.label}
          </button>
        ))}
        <p className="ml-auto text-xs text-slate-500">
          Showing {filteredRows.length} of {rows.length}
        </p>
      </div>

      {filteredRows.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500 shadow-sm">
          {rows.length === 0 ? "No appointments assigned yet." : "No appointments for this filter."}
        </div>
      ) : null}

      <div className="space-y-3">
        {filteredRows.map((row) => (
          <article key={row.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="font-medium text-slate-900">{row.patient ?? "Unknown patient"}</p>
            <p className="mt-1 text-sm text-slate-500">{new Date(row.appointment_date).toLocaleString()}</p>
            <p className="mt-1 text-sm text-slate-500">Branch: {row.branch ?? "N/A"}</p>
            <p className="mt-2 text-sm">Status: <span className="capitalize">{row.status}</span></p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded border border-indigo-300 px-3 py-1 text-sm text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
                onClick={() => setExtendAppointment(row)}
                disabled={!row.patient_id || !row.branch_id || !row.dentist_id || row.status === "cancelled"}
              >
                <CalendarPlus className="h-4 w-4" />
                Request Follow-up
              </button>
              {["confirmed", "completed", "cancelled"].map((status) => (
                <button
                  key={status}
                  className="rounded border px-3 py-1 text-sm capitalize hover:bg-slate-100 disabled:opacity-50"
                  onClick={() => updateStatus(row.id, status)}
                  disabled={busyId === row.id || row.status === status}
                >
                  {status}
                </button>
              ))}
            </div>
          </article>
        ))}
      </div>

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
