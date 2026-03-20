"use client";

import { useEffect, useState } from "react";

type Appointment = {
  id: string;
  patient: string;
  dentist: string | null;
  dentist_id: string | null;
  appointment_date: string;
  status: string;
};

type Dentist = { id: string; name: string };

export default function StaffAppointmentsPage() {
  const [rows, setRows] = useState<Appointment[]>([]);
  const [dentists, setDentists] = useState<Dentist[]>([]);

  async function load() {
    const [appointmentsRes, dentistsRes] = await Promise.all([
      fetch("/api/appointments"),
      fetch("/api/dentists"),
    ]);

    setRows(await appointmentsRes.json());
    setDentists(await dentistsRes.json());
  }

  useEffect(() => {
    load();
  }, []);

  async function assignDentist(appointmentId: string, dentistId: string) {
    await fetch(`/api/appointments/${appointmentId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dentistId }),
    });
    await load();
  }

  async function updateStatus(appointmentId: string, status: string) {
    await fetch(`/api/appointments/${appointmentId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    await load();
  }

  return (
    <div>
      <h1 className="text-2xl font-semibold mb-4">All Appointments</h1>
      <div className="overflow-x-auto rounded-xl bg-white shadow">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-100">
            <tr>
              <th className="p-3">Patient</th>
              <th className="p-3">Dentist</th>
              <th className="p-3">Date</th>
              <th className="p-3">Status</th>
              <th className="p-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t">
                <td className="p-3">{row.patient}</td>
                <td className="p-3">
                  <select
                    className="border rounded px-2 py-1"
                    value={row.dentist_id ?? ""}
                    onChange={(e) => assignDentist(row.id, e.target.value)}
                  >
                    <option value="">-- Select --</option>
                    {dentists.map((dentist) => (
                      <option key={dentist.id} value={dentist.id}>
                        {dentist.name}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="p-3">{new Date(row.appointment_date).toLocaleString()}</td>
                <td className="p-3">{row.status}</td>
                <td className="p-3">
                  <div className="flex gap-2">
                    <button className="text-green-700" onClick={() => updateStatus(row.id, "confirmed")}>Confirm</button>
                    <button className="text-red-700" onClick={() => updateStatus(row.id, "cancelled")}>Cancel</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
