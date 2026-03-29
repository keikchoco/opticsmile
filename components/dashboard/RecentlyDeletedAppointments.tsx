"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

type DeletedAppointment = {
  id: string;
  appointment_date: string;
  deleted_at: string;
  patient: string;
  dentist: string;
  branch: string;
  previous_status: string;
  deleted_by: string;
  deleted_by_name: string;
};

type DeletedBranch = {
  id: string;
  name: string;
  address: string;
  phone: string;
  deleted_at: string;
  deleted_by: string;
  deleted_by_name: string;
};

type DeletedService = {
  id: string;
  name: string;
  branchId: string | null;
  branch: string;
  price: number;
  durationMinutes: number;
  deleted_at: string;
  deleted_by: string;
  deleted_by_name: string;
};

function deletedByLabel(name: string, id: string) {
  const trimmedName = name.trim();
  if (trimmedName) {
    return trimmedName;
  }

  const trimmedId = id.trim();
  if (trimmedId) {
    return trimmedId;
  }

  return "Unknown";
}

function formatDateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value || "N/A";
  }
  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function RecentlyDeletedAppointments() {
  const [appointmentRows, setAppointmentRows] = useState<DeletedAppointment[]>([]);
  const [branchRows, setBranchRows] = useState<DeletedBranch[]>([]);
  const [serviceRows, setServiceRows] = useState<DeletedService[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [canManageBranches, setCanManageBranches] = useState(true);
  const [canManageServices, setCanManageServices] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const [appointmentsRes, branchesRes, servicesRes] = await Promise.all([
        fetch("/api/appointments/recently-deleted", { cache: "no-store" }),
        fetch("/api/branches/recently-deleted", { cache: "no-store" }),
        fetch("/api/services/recently-deleted", { cache: "no-store" }),
      ]);

      const appointmentsBody = (await appointmentsRes.json().catch(() => [])) as
        | DeletedAppointment[]
        | { error?: string };

      if (!appointmentsRes.ok || !Array.isArray(appointmentsBody)) {
        const message = !Array.isArray(appointmentsBody) ? appointmentsBody.error : undefined;
        throw new Error(message ?? "Failed to load recently deleted appointments.");
      }

      setAppointmentRows(appointmentsBody);

      const branchesBody = (await branchesRes.json().catch(() => [])) as
        | DeletedBranch[]
        | { error?: string };
      if (branchesRes.status === 403) {
        setCanManageBranches(false);
        setBranchRows([]);
      } else if (branchesRes.ok && Array.isArray(branchesBody)) {
        setCanManageBranches(true);
        setBranchRows(branchesBody);
      } else {
        setCanManageBranches(false);
        setBranchRows([]);
      }

      const servicesBody = (await servicesRes.json().catch(() => [])) as
        | DeletedService[]
        | { error?: string };
      if (servicesRes.status === 403) {
        setCanManageServices(false);
        setServiceRows([]);
      } else if (servicesRes.ok && Array.isArray(servicesBody)) {
        setCanManageServices(true);
        setServiceRows(servicesBody);
      } else {
        setCanManageServices(false);
        setServiceRows([]);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to load recently deleted appointments.";
      toast.error(message);
      setAppointmentRows([]);
      setBranchRows([]);
      setServiceRows([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const filteredAppointments = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) {
      return appointmentRows;
    }

    return appointmentRows.filter((row) =>
      [row.patient, row.dentist, row.branch, row.previous_status].join(" ").toLowerCase().includes(normalizedQuery),
    );
  }, [appointmentRows, query]);

  const filteredBranches = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) {
      return branchRows;
    }

    return branchRows.filter((row) =>
      [row.name, row.address, row.phone].join(" ").toLowerCase().includes(normalizedQuery),
    );
  }, [branchRows, query]);

  const filteredServices = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) {
      return serviceRows;
    }

    return serviceRows.filter((row) =>
      [row.name, row.branch].join(" ").toLowerCase().includes(normalizedQuery),
    );
  }, [serviceRows, query]);

  const restoreAppointment = async (id: string) => {
    setBusyKey(`appointment:${id}`);
    try {
      const response = await fetch(`/api/appointments/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restore: true }),
      });
      const body = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!response.ok || !body.ok) {
        throw new Error(body.error ?? "Failed to restore appointment.");
      }

      toast.success("Appointment restored.");
      setAppointmentRows((current) => current.filter((row) => row.id !== id));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to restore appointment.";
      toast.error(message);
    } finally {
      setBusyKey(null);
    }
  };

  const permanentlyDeleteAppointment = async (id: string) => {
    setBusyKey(`appointment-permanent:${id}`);
    try {
      const response = await fetch(`/api/appointments/${id}/permanent`, { method: "POST" });
      const body = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!response.ok || !body.ok) {
        throw new Error(body.error ?? "Failed to permanently delete appointment.");
      }

      toast.success("Appointment permanently hidden.");
      setAppointmentRows((current) => current.filter((row) => row.id !== id));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to permanently delete appointment.";
      toast.error(message);
    } finally {
      setBusyKey(null);
    }
  };

  const restoreBranch = async (id: string) => {
    setBusyKey(`branch:${id}`);
    try {
      const response = await fetch(`/api/branches/${id}/restore`, { method: "POST" });
      const body = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!response.ok || !body.ok) {
        throw new Error(body.error ?? "Failed to restore branch.");
      }

      toast.success("Branch restored.");
      setBranchRows((current) => current.filter((row) => row.id !== id));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to restore branch.";
      toast.error(message);
    } finally {
      setBusyKey(null);
    }
  };

  const permanentlyDeleteBranch = async (id: string) => {
    setBusyKey(`branch-permanent:${id}`);
    try {
      const response = await fetch(`/api/branches/${id}/permanent`, { method: "POST" });
      const body = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!response.ok || !body.ok) {
        throw new Error(body.error ?? "Failed to permanently delete branch.");
      }

      toast.success("Branch permanently hidden.");
      setBranchRows((current) => current.filter((row) => row.id !== id));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to permanently delete branch.";
      toast.error(message);
    } finally {
      setBusyKey(null);
    }
  };

  const restoreService = async (id: string) => {
    setBusyKey(`service:${id}`);
    try {
      const response = await fetch(`/api/services/${id}/restore`, { method: "POST" });
      const body = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!response.ok || !body.ok) {
        throw new Error(body.error ?? "Failed to restore service.");
      }

      toast.success("Service restored.");
      setServiceRows((current) => current.filter((row) => row.id !== id));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to restore service.";
      toast.error(message);
    } finally {
      setBusyKey(null);
    }
  };

  const permanentlyDeleteService = async (id: string) => {
    setBusyKey(`service-permanent:${id}`);
    try {
      const response = await fetch(`/api/services/${id}/permanent`, { method: "POST" });
      const body = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!response.ok || !body.ok) {
        throw new Error(body.error ?? "Failed to permanently delete service.");
      }

      toast.success("Service permanently hidden.");
      setServiceRows((current) => current.filter((row) => row.id !== id));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to permanently delete service.";
      toast.error(message);
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[#dbe8f8] bg-white p-5 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.15em] text-[#5077a1]">Recycle Bin</p>
        <h1 className="mt-2 text-2xl font-semibold text-[#123e70]">Recently Deleted</h1>
        <p className="mt-1 text-sm text-[#607794]">Restore appointments, branches, and services when needed.</p>
      </section>

      <section className="rounded-2xl border border-[#dbe8f8] bg-white p-4 shadow-sm sm:p-5">
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search patient, dentist, branch"
            className="h-10 w-full max-w-sm rounded-md border border-slate-200 bg-white px-3 text-sm"
          />
          <Button variant="outline" onClick={() => void load()} disabled={loading}>
            {loading ? "Refreshing..." : "Refresh"}
          </Button>
          <p className="ml-auto text-xs text-slate-500">Search across deleted records</p>
        </div>

        {loading ? (
          <p className="py-4 text-sm text-slate-500">Loading recently deleted records...</p>
        ) : null}

        {!loading && filteredAppointments.length === 0 && filteredBranches.length === 0 && filteredServices.length === 0 ? (
          <p className="py-4 text-sm text-slate-500">No recently deleted records found.</p>
        ) : null}

        {!loading && filteredAppointments.length > 0 ? (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-700">
              Appointments ({filteredAppointments.length})
            </div>
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold text-slate-600">Patient</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-600">Dentist</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-600">Branch</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-600">Appointment</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-600">Deleted At</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-600">Deleted By</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-600">Restore To</th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-600">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredAppointments.map((row) => (
                  <tr key={row.id}>
                    <td className="px-3 py-2">{row.patient || "Unknown"}</td>
                    <td className="px-3 py-2">{row.dentist || "Unassigned"}</td>
                    <td className="px-3 py-2">{row.branch || "N/A"}</td>
                    <td className="px-3 py-2">{formatDateTime(row.appointment_date)}</td>
                    <td className="px-3 py-2">{formatDateTime(row.deleted_at)}</td>
                    <td className="px-3 py-2">{deletedByLabel(row.deleted_by_name, row.deleted_by)}</td>
                    <td className="px-3 py-2 capitalize">{row.previous_status || "pending"}</td>
                    <td className="px-3 py-2">
                      <div className="flex justify-end gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void restoreAppointment(row.id)}
                        disabled={busyKey === `appointment:${row.id}`}
                      >
                        {busyKey === `appointment:${row.id}` ? "Restoring..." : "Restore"}
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => void permanentlyDeleteAppointment(row.id)}
                        disabled={busyKey === `appointment-permanent:${row.id}`}
                      >
                        {busyKey === `appointment-permanent:${row.id}` ? "Deleting..." : "Delete Permanently"}
                      </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        {!loading && canManageBranches && filteredBranches.length > 0 ? (
          <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
            <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-700">
              Branches ({filteredBranches.length})
            </div>
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold text-slate-600">Name</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-600">Address</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-600">Phone</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-600">Deleted At</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-600">Deleted By</th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-600">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredBranches.map((row) => (
                  <tr key={row.id}>
                    <td className="px-3 py-2">{row.name || "Unnamed"}</td>
                    <td className="px-3 py-2">{row.address || "N/A"}</td>
                    <td className="px-3 py-2">{row.phone || "N/A"}</td>
                    <td className="px-3 py-2">{formatDateTime(row.deleted_at)}</td>
                    <td className="px-3 py-2">{deletedByLabel(row.deleted_by_name, row.deleted_by)}</td>
                    <td className="px-3 py-2">
                      <div className="flex justify-end gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void restoreBranch(row.id)}
                        disabled={busyKey === `branch:${row.id}`}
                      >
                        {busyKey === `branch:${row.id}` ? "Restoring..." : "Restore"}
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => void permanentlyDeleteBranch(row.id)}
                        disabled={busyKey === `branch-permanent:${row.id}`}
                      >
                        {busyKey === `branch-permanent:${row.id}` ? "Deleting..." : "Delete Permanently"}
                      </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        {!loading && canManageServices && filteredServices.length > 0 ? (
          <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
            <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-700">
              Services ({filteredServices.length})
            </div>
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold text-slate-600">Name</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-600">Branch</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-600">Price</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-600">Duration</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-600">Deleted At</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-600">Deleted By</th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-600">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredServices.map((row) => (
                  <tr key={row.id}>
                    <td className="px-3 py-2">{row.name || "Unnamed"}</td>
                    <td className="px-3 py-2">{row.branch || "N/A"}</td>
                    <td className="px-3 py-2">PHP {Number(row.price ?? 0).toFixed(2)}</td>
                    <td className="px-3 py-2">{row.durationMinutes} mins</td>
                    <td className="px-3 py-2">{formatDateTime(row.deleted_at)}</td>
                    <td className="px-3 py-2">{deletedByLabel(row.deleted_by_name, row.deleted_by)}</td>
                    <td className="px-3 py-2">
                      <div className="flex justify-end gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void restoreService(row.id)}
                        disabled={busyKey === `service:${row.id}`}
                      >
                        {busyKey === `service:${row.id}` ? "Restoring..." : "Restore"}
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => void permanentlyDeleteService(row.id)}
                        disabled={busyKey === `service-permanent:${row.id}`}
                      >
                        {busyKey === `service-permanent:${row.id}` ? "Deleting..." : "Delete Permanently"}
                      </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
    </div>
  );
}
