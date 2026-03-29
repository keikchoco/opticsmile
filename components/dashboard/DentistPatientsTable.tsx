"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type DentistPatientSummary = {
  patientId: string;
  name: string;
  appointmentCount: number;
  treatmentCount: number;
  lastAppointmentDate: string | null;
  lastTreatmentDate: string | null;
};

type TreatmentFilter = "all" | "with-treatments" | "no-treatments";

function formatDateTime(value: string | null) {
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

export default function DentistPatientsTable({
  rows,
  historyBasePath = "/dashboard/dentist/patients",
}: {
  rows: DentistPatientSummary[];
  historyBasePath?: string;
}) {
  const [query, setQuery] = useState("");
  const [treatmentFilter, setTreatmentFilter] = useState<TreatmentFilter>("all");
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const filteredRows = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return rows.filter((row) => {
      if (treatmentFilter === "with-treatments" && row.treatmentCount === 0) {
        return false;
      }

      if (treatmentFilter === "no-treatments" && row.treatmentCount > 0) {
        return false;
      }

      if (!normalizedQuery) {
        return true;
      }

      return row.name.toLowerCase().includes(normalizedQuery);
    });
  }, [rows, query, treatmentFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const currentPage = Math.min(page, totalPages);

  const paginatedRows = useMemo(() => {
    const startIndex = (currentPage - 1) * pageSize;
    return filteredRows.slice(startIndex, startIndex + pageSize);
  }, [filteredRows, currentPage]);

  const onQueryChange = (value: string) => {
    setQuery(value);
    setPage(1);
  };

  const onTreatmentFilterChange = (value: TreatmentFilter) => {
    setTreatmentFilter(value);
    setPage(1);
  };

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-[#dbe8f8] bg-white p-4 shadow-sm sm:p-5">
        <div className="grid gap-3 md:grid-cols-3">
          <Input
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="Search patient name"
          />
          <select
            value={treatmentFilter}
            onChange={(event) => onTreatmentFilterChange(event.target.value as TreatmentFilter)}
            className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="all">All patients</option>
            <option value="with-treatments">With treatments</option>
            <option value="no-treatments">No treatments yet</option>
          </select>
          <div className="flex items-center justify-end text-xs text-slate-500">
            Showing {paginatedRows.length} of {filteredRows.length}
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-[#dbe8f8] bg-white p-3 shadow-sm sm:p-4">
        {paginatedRows.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">No patients found for the selected filter.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Patient</TableHead>
                <TableHead>Appointments</TableHead>
                <TableHead>Treatments</TableHead>
                <TableHead>Last Appointment</TableHead>
                <TableHead>Last Treatment</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginatedRows.map((row) => (
                <TableRow key={row.patientId}>
                  <TableCell className="font-medium text-slate-900">{row.name}</TableCell>
                  <TableCell>{row.appointmentCount}</TableCell>
                  <TableCell>{row.treatmentCount}</TableCell>
                  <TableCell>{formatDateTime(row.lastAppointmentDate)}</TableCell>
                  <TableCell>{formatDateTime(row.lastTreatmentDate)}</TableCell>
                  <TableCell className="text-right">
                    <Link href={`${historyBasePath}/${row.patientId}`}>
                      <Button size="sm" variant="outline">View History</Button>
                    </Link>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
          <p className="text-xs text-slate-500">
            Page {currentPage} of {totalPages}
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={currentPage <= 1}
              onClick={() => setPage((previous) => Math.max(1, previous - 1))}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={currentPage >= totalPages}
              onClick={() => setPage((previous) => Math.min(totalPages, previous + 1))}
            >
              Next
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
