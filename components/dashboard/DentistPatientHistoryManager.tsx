"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type AppointmentHistoryRow = {
  id: string;
  appointment_date?: string;
  status?: string;
  branch?: string | null;
  booking_for_name?: string;
  dentist_note?: string;
};

type TreatmentHistoryRow = {
  id: string;
  booking_for_name?: string;
  appointment_date?: string;
  service?: string;
  diagnosis?: string;
  procedure_name?: string;
};

function formatDateTime(value: string | undefined) {
  if (!value) {
    return "N/A";
  }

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

function statusChipClass(status: string) {
  if (status === "completed") return "bg-blue-100 text-blue-700";
  if (status === "confirmed") return "bg-emerald-100 text-emerald-700";
  if (status === "cancelled") return "bg-rose-100 text-rose-700";
  return "bg-amber-100 text-amber-700";
}

export default function DentistPatientHistoryManager({
  patientId,
  patientName,
  initialAppointments,
  initialTreatments,
  initialGeneralNote,
  backHref = "/dashboard/dentist/patients",
  generalNoteEndpoint,
}: {
  patientId: string;
  patientName: string;
  initialAppointments: AppointmentHistoryRow[];
  initialTreatments: TreatmentHistoryRow[];
  initialGeneralNote: string;
  backHref?: string;
  generalNoteEndpoint: string;
}) {
  const [appointments, setAppointments] = useState(
    initialAppointments.map((row) => ({
      ...row,
      status: String(row.status ?? "pending").toLowerCase(),
      dentist_note: String(row.dentist_note ?? ""),
      saving: false,
    })),
  );
  const [generalNote, setGeneralNote] = useState(initialGeneralNote);
  const [savingGeneralNote, setSavingGeneralNote] = useState(false);
  const [viewingAppointmentId, setViewingAppointmentId] = useState<string | null>(null);
  const [editingAppointmentId, setEditingAppointmentId] = useState<string | null>(null);
  const [editingStatus, setEditingStatus] = useState("pending");
  const [editingNote, setEditingNote] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [selectedBookedFor, setSelectedBookedFor] = useState("all");

  useEffect(() => {
    let mounted = true;

    const loadGeneralNote = async () => {
      try {
        const response = await fetch(generalNoteEndpoint, {
          cache: "no-store",
        });

        if (!response.ok) {
          return;
        }

        const body = (await response.json().catch(() => ({}))) as { note?: string };
        if (mounted) {
          setGeneralNote(String(body.note ?? ""));
        }
      } catch {
        // Keep initial empty state if note loading fails.
      }
    };

    void loadGeneralNote();

    return () => {
      mounted = false;
    };
  }, [patientId, generalNoteEndpoint]);

  const sortedTreatments = useMemo(
    () => [...initialTreatments].sort((a, b) => new Date(b.appointment_date ?? "").getTime() - new Date(a.appointment_date ?? "").getTime()),
    [initialTreatments],
  );

  const sortedAppointments = useMemo(
    () => [...appointments].sort((a, b) => new Date(b.appointment_date ?? "").getTime() - new Date(a.appointment_date ?? "").getTime()),
    [appointments],
  );

  const bookedForNameForAppointment = (appointment: AppointmentHistoryRow) => {
    const name = String(appointment.booking_for_name ?? "").trim();
    return name || patientName;
  };

  const bookedForOptions = useMemo(() => {
    const names = new Set<string>();
    for (const appointment of sortedAppointments) {
      names.add(bookedForNameForAppointment(appointment));
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [sortedAppointments, patientName]);

  const hasMultipleBookedForNames = bookedForOptions.length > 1;

  const filteredAppointments = useMemo(() => {
    if (selectedBookedFor === "all") {
      return sortedAppointments;
    }

    return sortedAppointments.filter((appointment) => bookedForNameForAppointment(appointment) === selectedBookedFor);
  }, [sortedAppointments, selectedBookedFor, patientName]);

  const bookedForNameForTreatment = (treatment: TreatmentHistoryRow) => {
    const name = String(treatment.booking_for_name ?? "").trim();
    return name || patientName;
  };

  const filteredTreatments = useMemo(() => {
    if (selectedBookedFor === "all") {
      return sortedTreatments;
    }

    return sortedTreatments.filter((treatment) => bookedForNameForTreatment(treatment) === selectedBookedFor);
  }, [sortedTreatments, selectedBookedFor, patientName]);

  const viewingAppointment = useMemo(
    () => appointments.find((row) => row.id === viewingAppointmentId) ?? null,
    [appointments, viewingAppointmentId],
  );

  const editingAppointment = useMemo(
    () => appointments.find((row) => row.id === editingAppointmentId) ?? null,
    [appointments, editingAppointmentId],
  );

  const saveGeneralNote = async () => {
    setSavingGeneralNote(true);
    try {
      const response = await fetch(generalNoteEndpoint, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: generalNote }),
      });
      const body = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!response.ok || !body.ok) {
        throw new Error(body.error ?? "Failed to save patient note.");
      }

      toast.success("Patient note saved.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to save patient note.";
      toast.error(message);
    } finally {
      setSavingGeneralNote(false);
    }
  };

  const saveAppointment = async (appointmentId: string, nextStatus: string, nextNote: string) => {
    setAppointments((current) => current.map((row) => (row.id === appointmentId ? { ...row, saving: true } : row)));
    setSavingEdit(true);

    try {
      const statusResponse = await fetch(`/api/appointments/${appointmentId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const statusBody = (await statusResponse.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!statusResponse.ok || !statusBody.ok) {
        throw new Error(statusBody.error ?? "Failed to update appointment status.");
      }

      const noteResponse = await fetch(`/api/appointments/${appointmentId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dentistNote: nextNote }),
      });
      const noteBody = (await noteResponse.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!noteResponse.ok || !noteBody.ok) {
        throw new Error(noteBody.error ?? "Failed to update appointment note.");
      }

      setAppointments((current) => current.map((row) => (
        row.id === appointmentId
          ? { ...row, status: nextStatus, dentist_note: nextNote }
          : row
      )));
      setEditingAppointmentId(null);

      toast.success("Appointment updated.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to update appointment.";
      toast.error(message);
    } finally {
      setSavingEdit(false);
      setAppointments((current) => current.map((row) => (row.id === appointmentId ? { ...row, saving: false } : row)));
    }
  };

  const openEditModal = (appointmentId: string) => {
    const target = appointments.find((row) => row.id === appointmentId);
    if (!target) {
      return;
    }

    setEditingAppointmentId(appointmentId);
    setEditingStatus(String(target.status ?? "pending").toLowerCase());
    setEditingNote(String(target.dentist_note ?? ""));
  };

  return (
    <div className="space-y-5">
      <Link href={backHref} className="text-sm text-[#1a73e8] hover:underline">
        Back to Patients
      </Link>

      <section className="rounded-2xl border border-[#dbe8f8] bg-white p-5 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.15em] text-[#5077a1]">Patient History</p>
        <h1 className="mt-2 text-2xl font-semibold text-[#123e70]">{patientName}</h1>
        <p className="mt-1 text-sm text-[#607794]">
          {appointments.length} appointment{appointments.length === 1 ? "" : "s"} and {sortedTreatments.length} treatment{sortedTreatments.length === 1 ? "" : "s"} under your care.
        </p>
      </section>

      <section className="rounded-2xl border border-[#dbe8f8] bg-white p-4 shadow-sm">
        <h2 className="text-base font-semibold text-[#123e70]">General Patient Note</h2>
        <p className="mt-1 text-sm text-slate-600">This note is independent from appointment history and can be updated anytime.</p>
        <textarea
          value={generalNote}
          onChange={(event) => setGeneralNote(event.target.value)}
          placeholder="Add a general note for this patient"
          className="mt-3 min-h-28 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
        />
        <div className="mt-3 flex justify-end">
          <Button onClick={saveGeneralNote} disabled={savingGeneralNote}>
            {savingGeneralNote ? "Saving..." : "Save General Note"}
          </Button>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <article className="rounded-2xl border border-[#dbe8f8] bg-white p-4 shadow-sm">
          <h2 className="text-base font-semibold text-[#123e70]">Appointments</h2>
          {hasMultipleBookedForNames ? (
            <div className="mt-3 flex items-center justify-between gap-3">
              <p className="text-sm text-slate-600">Filter by booked-for name</p>
              <select
                value={selectedBookedFor}
                onChange={(event) => setSelectedBookedFor(event.target.value)}
                className="h-9 min-w-56 rounded-md border border-slate-300 bg-white px-2 text-sm"
              >
                <option value="all">All Names</option>
                {bookedForOptions.map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
            </div>
          ) : null}
          <div className="mt-3">
            {filteredAppointments.length === 0 ? (
              <p className="text-sm text-slate-500">No appointment history.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Booked For</TableHead>
                    <TableHead>Note</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredAppointments.map((appointment) => {
                    const status = String(appointment.status ?? "pending").toLowerCase();
                    const note = String(appointment.dentist_note ?? "").trim();
                    const bookedForName = bookedForNameForAppointment(appointment);

                    return (
                      <TableRow key={appointment.id}>
                        <TableCell className="font-medium text-slate-800">{formatDateTime(appointment.appointment_date)}</TableCell>
                        <TableCell>
                          <span className={["rounded-full px-2 py-0.5 text-xs capitalize", statusChipClass(status)].join(" ")}>
                            {status}
                          </span>
                        </TableCell>
                        <TableCell>{bookedForName}</TableCell>
                        <TableCell className="max-w-55 truncate text-slate-600">{note || "No note"}</TableCell>
                        <TableCell>
                          <div className="flex justify-end gap-2">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setViewingAppointmentId(appointment.id)}
                            >
                              View
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => openEditModal(appointment.id)}
                              disabled={appointment.saving}
                            >
                              {appointment.saving ? "Saving..." : "Edit"}
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </div>
        </article>

        <article className="rounded-2xl border border-[#dbe8f8] bg-white p-4 shadow-sm">
          <h2 className="text-base font-semibold text-[#123e70]">Treatments</h2>
          <div className="mt-3 space-y-2">
            {filteredTreatments.length === 0 ? (
              <p className="text-sm text-slate-500">No treatment history.</p>
            ) : (
              filteredTreatments.map((treatment) => (
                <div key={treatment.id} className="rounded-lg border border-slate-200 p-3">
                  <p className="text-sm font-medium text-slate-800">
                    {treatment.procedure_name || treatment.service || "Treatment record"}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">{formatDateTime(treatment.appointment_date)}</p>
                  {treatment.diagnosis ? (
                    <p className="mt-1 text-xs text-slate-600">Diagnosis: {treatment.diagnosis}</p>
                  ) : null}
                </div>
              ))
            )}
          </div>
        </article>
      </section>

      <Dialog open={Boolean(viewingAppointment)} onOpenChange={(open) => { if (!open) setViewingAppointmentId(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Appointment Details</DialogTitle>
            <DialogDescription>View appointment status and note.</DialogDescription>
          </DialogHeader>

          {viewingAppointment ? (
            <div className="space-y-3 text-sm mb-3">
              <p><span className="font-medium text-slate-700">Date:</span> {formatDateTime(viewingAppointment.appointment_date)}</p>
              <p className="capitalize"><span className="font-medium text-slate-700">Status:</span> {String(viewingAppointment.status ?? "pending")}</p>
              <p><span className="font-medium text-slate-700">Booked For:</span> {bookedForNameForAppointment(viewingAppointment)}</p>
              <div>
                <p className="font-medium text-slate-700">Appointment Note</p>
                <div className="mt-1 min-h-20 whitespace-pre-wrap rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-slate-700">
                  {String(viewingAppointment.dentist_note ?? "").trim() || "No note"}
                </div>
              </div>
            </div>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setViewingAppointmentId(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(editingAppointment)} onOpenChange={(open) => { if (!open && !savingEdit) setEditingAppointmentId(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Appointment</DialogTitle>
            <DialogDescription>Update appointment status and note.</DialogDescription>
          </DialogHeader>

          {editingAppointment ? (
            <div className="space-y-3 mb-3">
              <p className="text-sm text-slate-600">{formatDateTime(editingAppointment.appointment_date)} • {bookedForNameForAppointment(editingAppointment)}</p>

              <div className="space-y-2">
                <label className="text-xs font-medium text-slate-700">Status</label>
                <select
                  value={editingStatus}
                  onChange={(event) => setEditingStatus(event.target.value)}
                  className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                  disabled={savingEdit}
                >
                  <option value="pending">Pending</option>
                  <option value="confirmed">Confirmed</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-medium text-slate-700">Appointment Note</label>
                <textarea
                  value={editingNote}
                  onChange={(event) => setEditingNote(event.target.value)}
                  placeholder="Add note for this appointment"
                  className="min-h-28 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                  disabled={savingEdit}
                />
              </div>
            </div>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditingAppointmentId(null)}
              disabled={savingEdit}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => {
                if (!editingAppointment) {
                  return;
                }
                void saveAppointment(editingAppointment.id, editingStatus, editingNote);
              }}
              disabled={savingEdit}
            >
              {savingEdit ? "Saving..." : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
