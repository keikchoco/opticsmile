"use client";

import { useEffect, useState } from "react";

type Appointment = {
  id: string;
  patient: string;
  appointment_date: string;
  status: string;
};

export default function DentistSchedulePage() {
  const [rows, setRows] = useState<Appointment[]>([]);

  async function load() {
    const res = await fetch("/api/appointments");
    const data = await res.json();
    setRows(data);
  }

  useEffect(() => {
    load();
  }, []);

  async function updateStatus(id: string, status: string) {
    await fetch(`/api/appointments/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    await load();
  }

  return (
    <div>
      <h1 className="text-2xl font-semibold mb-4">My Appointments</h1>
      <div className="space-y-3">
        {rows.map((row) => (
          <div key={row.id} className="rounded-xl bg-white p-4 shadow">
            <p className="font-medium">{row.patient}</p>
            <p className="text-sm text-slate-500 mb-2">{new Date(row.appointment_date).toLocaleString()}</p>
            <p className="mb-2">Status: {row.status}</p>
            <div className="flex gap-2">
              {["confirmed", "completed", "cancelled"].map((status) => (
                <button
                  key={status}
                  className="rounded border px-3 py-1 text-sm hover:bg-slate-100"
                  onClick={() => updateStatus(row.id, status)}
                >
                  {status}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
