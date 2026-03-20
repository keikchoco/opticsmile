"use client";

import { useEffect, useState } from "react";

type Branch = { id: string; name: string };
type Dentist = { id: string; name: string };

export default function PatientBookingPage() {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [dentists, setDentists] = useState<Dentist[]>([]);
  const [branchId, setBranchId] = useState("");
  const [dentistId, setDentistId] = useState("");
  const [date, setDate] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    fetch("/api/branches")
      .then((r) => r.json())
      .then((data) => setBranches(data));
  }, []);

  useEffect(() => {
    if (!branchId) {
      setDentists([]);
      return;
    }

    fetch(`/api/dentists?branch=${branchId}`)
      .then((r) => r.json())
      .then((data) => setDentists(data));
  }, [branchId]);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");

    const res = await fetch("/api/appointments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        branchId,
        dentistId,
        date,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      setMessage(data.error ?? "Booking failed.");
      return;
    }

    setMessage("Appointment booked successfully.");
    setDate("");
    setDentistId("");
  }

  return (
    <div className="max-w-xl">
      <h1 className="text-2xl font-semibold mb-4">Book Appointment</h1>
      <form onSubmit={onSubmit} className="space-y-4 rounded-xl bg-white p-6 shadow">
        <select
          value={branchId}
          onChange={(e) => setBranchId(e.target.value)}
          className="w-full border rounded px-3 py-2"
          required
        >
          <option value="">Select Branch</option>
          {branches.map((branch) => (
            <option key={branch.id} value={branch.id}>
              {branch.name}
            </option>
          ))}
        </select>

        <select
          value={dentistId}
          onChange={(e) => setDentistId(e.target.value)}
          className="w-full border rounded px-3 py-2"
          required
        >
          <option value="">Select Dentist</option>
          {dentists.map((dentist) => (
            <option key={dentist.id} value={dentist.id}>
              {dentist.name}
            </option>
          ))}
        </select>

        <input
          type="datetime-local"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="w-full border rounded px-3 py-2"
          required
        />

        <button className="rounded bg-[#20699a] text-white px-4 py-2">Book Appointment</button>
      </form>
      {message && <p className="mt-4 text-sm text-slate-700">{message}</p>}
    </div>
  );
}
