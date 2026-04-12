"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ComboBox } from "@/components/ui/combobox";

type BranchOption = {
  id: string;
  name: string;
};

type PatientOption = {
  name: string;
};

type AppointmentsReportFiltersProps = {
  range: string;
  start: string;
  end: string;
  branch: string;
  patient: string;
  branchOptions: BranchOption[];
  patientOptions: PatientOption[];
};

function buildHref(params: {
  basePath: string;
  range: string;
  start: string;
  end: string;
  branch: string;
  patient: string;
}) {
  const qs = new URLSearchParams();
  if (params.range) {
    qs.set("range", params.range);
  }
  if (params.start) {
    qs.set("start", params.start);
  }
  if (params.end) {
    qs.set("end", params.end);
  }
  if (params.branch && params.branch !== "all") {
    qs.set("branch", params.branch);
  }
  if (params.patient && params.patient !== "all") {
    qs.set("patient", params.patient);
  }
  const suffix = qs.toString();
  return suffix ? `${params.basePath}?${suffix}` : params.basePath;
}

export default function AppointmentsReportFilters({
  range,
  start,
  end,
  branch,
  patient,
  branchOptions,
  patientOptions,
}: AppointmentsReportFiltersProps) {
  const router = useRouter();

  const [rangeValue, setRangeValue] = useState(range);
  const [startValue, setStartValue] = useState(start);
  const [endValue, setEndValue] = useState(end);
  const [branchValue, setBranchValue] = useState(branch);
  const [patientValue, setPatientValue] = useState(patient);
  const [availablePatients, setAvailablePatients] = useState(patientOptions);

  useEffect(() => {
    setRangeValue(range);
    setStartValue(start);
    setEndValue(end);
    setBranchValue(branch);
    setPatientValue(patient);
    setAvailablePatients(patientOptions);
  }, [range, start, end, branch, patient, patientOptions]);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    const qs = new URLSearchParams();
    if (rangeValue) {
      qs.set("range", rangeValue);
    }
    if (startValue) {
      qs.set("start", startValue);
    }
    if (endValue) {
      qs.set("end", endValue);
    }
    if (branchValue && branchValue !== "all") {
      qs.set("branch", branchValue);
    }

    const suffix = qs.toString();
    const url = suffix ? `/api/reports/appointments/patients?${suffix}` : "/api/reports/appointments/patients";

    void fetch(url, { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error("Failed to load patient options");
        }
        const payload = (await response.json()) as { patients?: string[] };
        const nextOptions = (payload.patients ?? [])
          .map((name) => String(name).trim())
          .filter((name) => name.length > 0)
          .map((name) => ({ name }));

        if (!cancelled) {
          setAvailablePatients(nextOptions);
          if (patientValue !== "all" && !nextOptions.some((option) => option.name === patientValue)) {
            setPatientValue("all");
          }
        }
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        if (error instanceof Error && error.name === "AbortError") {
          return;
        }
        setAvailablePatients([]);
        if (patientValue !== "all") {
          setPatientValue("all");
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [rangeValue, startValue, endValue, branchValue]);

  const handleReset = () => {
    setRangeValue("30d");
    setStartValue("");
    setEndValue("");
    setBranchValue("all");
    setPatientValue("all");
    router.push("/dashboard/admin/reports/appointments");
  };

  const reportHref = useMemo(
    () =>
      buildHref({
        basePath: "/dashboard/admin/reports/appointments",
        range: rangeValue,
        start: startValue,
        end: endValue,
        branch: branchValue,
        patient: patientValue,
      }),
    [rangeValue, startValue, endValue, branchValue, patientValue],
  );

  const exportHref = useMemo(
    () =>
      buildHref({
        basePath: "/api/reports/appointments/export",
        range: rangeValue,
        start: startValue,
        end: endValue,
        branch: branchValue,
        patient: patientValue,
      }),
    [rangeValue, startValue, endValue, branchValue, patientValue],
  );

  return (
    <section className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <div className="space-y-1 lg:col-span-2">
          <label htmlFor="range" className="text-sm font-medium text-[#1d314d]">
            Range
          </label>
          <select
            id="range"
            name="range"
            value={rangeValue}
            onChange={(event) => setRangeValue(event.target.value)}
            className="h-10 w-full rounded-lg border border-[#d8e3f1] bg-white px-3 text-sm text-[#1d314d]"
          >
            <option value="all">All time</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="90d">Last 90 days</option>
            <option value="month">This month</option>
            <option value="custom">Custom range</option>
          </select>
        </div>

        <div className="space-y-1">
          <label htmlFor="start" className="text-sm font-medium text-[#1d314d]">
            Start
          </label>
          <input
            id="start"
            name="start"
            type="date"
            value={startValue}
            onChange={(event) => setStartValue(event.target.value)}
            className="h-10 w-full rounded-lg border border-[#d8e3f1] bg-white px-3 text-sm text-[#1d314d]"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="end" className="text-sm font-medium text-[#1d314d]">
            End
          </label>
          <input
            id="end"
            name="end"
            type="date"
            value={endValue}
            onChange={(event) => setEndValue(event.target.value)}
            className="h-10 w-full rounded-lg border border-[#d8e3f1] bg-white px-3 text-sm text-[#1d314d]"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="branch" className="text-sm font-medium text-[#1d314d]">
            Branch
          </label>
          <select
            id="branch"
            name="branch"
            value={branchValue}
            onChange={(event) => setBranchValue(event.target.value)}
            className="h-10 w-full rounded-lg border border-[#d8e3f1] bg-white px-3 text-sm text-[#1d314d]"
          >
            <option value="all">All branches</option>
            {branchOptions.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label htmlFor="patient-combobox" className="text-sm font-medium text-[#1d314d]">
            Patient
          </label>
          <div id="patient-combobox">
            <ComboBox
              options={[
                { value: "all", label: "All patients" },
                ...availablePatients.map((item) => ({ value: item.name, label: item.name })),
              ]}
              value={patientValue}
              onValueChange={setPatientValue}
              placeholder="All patients"
            />
          </div>
        </div>

        <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-6">
          <button
            type="button"
            onClick={() => router.push(reportHref)}
            className="h-10 flex-1 rounded-lg bg-[#1a73e8] px-4 text-sm font-medium text-white transition hover:bg-[#1767cf]"
          >
            Apply
          </button>
          <Link
            href={exportHref}
            className="inline-flex h-10 items-center rounded-lg border border-[#d8e3f1] px-4 text-sm font-medium text-[#445a75]"
          >
            Export XLSX
          </Link>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex h-10 items-center rounded-lg border border-[#d8e3f1] px-4 text-sm font-medium text-[#445a75]"
          >
            Reset
          </button>
        </div>
      </div>
    </section>
  );
}
