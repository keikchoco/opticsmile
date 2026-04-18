"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type SpecificOverrideForm = {
  date: string;
  status: "open" | "closed";
  openingTime: string;
  closingTime: string;
};

type DentistRow = {
  id: string;
  name: string;
  branchId: string | null;
  branchName: string;
  closedWeekdays?: number[];
  closedDates?: string[];
  openDates?: string[];
  specificOverrides?: Array<{
    date?: string;
    status?: "open" | "closed";
    openingTime?: string | null;
    closingTime?: string | null;
  }>;
  openingTime?: string;
  closingTime?: string;
};

type Props = {
  dentists: DentistRow[];
  allowBranchFilter?: boolean;
  restrictedDentistId?: string | null;
  twoColumnCalendar?: boolean;
};

const DEFAULT_OPENING_TIME = "09:00";
const DEFAULT_CLOSING_TIME = "17:00";

const WEEKDAY_OPTIONS = [
  { value: 0, label: "Sun" },
  { value: 1, label: "Mon" },
  { value: 2, label: "Tue" },
  { value: 3, label: "Wed" },
  { value: 4, label: "Thu" },
  { value: 5, label: "Fri" },
  { value: 6, label: "Sat" },
];

const WEEKDAY_HEADERS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function normalizeClosedWeekdays(value: number[] | undefined) {
  if (!Array.isArray(value)) {
    return [];
  }

  const normalized = Array.from(new Set(value.filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))).sort(
    (a, b) => a - b,
  );
  return normalized;
}

function normalizeDateList(value: string[] | undefined) {
  if (!Array.isArray(value)) {
    return [];
  }
  return Array.from(new Set(value.map((date) => String(date ?? "").trim()).filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date)))).sort();
}

function normalizeTime(value: string | undefined, fallback: string) {
  return /^\d{2}:\d{2}$/.test(String(value ?? "")) ? String(value) : fallback;
}

function parseTimeToMinutes(value: string) {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) {
    return null;
  }

  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour < 0 || hour > 23) {
    return null;
  }
  if (minute !== 0 && minute !== 30) {
    return null;
  }

  return hour * 60 + minute;
}

function formatDateIso(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDateIso(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return null;
  }
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return date;
}

function normalizeSpecificOverrides(
  value: DentistRow["specificOverrides"],
  legacyClosedDates: string[],
  legacyOpenDates: string[],
  fallbackOpeningTime: string,
  fallbackClosingTime: string,
): SpecificOverrideForm[] {
  const map = new Map<string, SpecificOverrideForm>();

  for (const date of legacyClosedDates) {
    map.set(date, {
      date,
      status: "closed",
      openingTime: fallbackOpeningTime,
      closingTime: fallbackClosingTime,
    });
  }

  for (const date of legacyOpenDates) {
    map.set(date, {
      date,
      status: "open",
      openingTime: fallbackOpeningTime,
      closingTime: fallbackClosingTime,
    });
  }

  if (Array.isArray(value)) {
    for (const rawItem of value) {
      const date = String(rawItem?.date ?? "").trim();
      const status = rawItem?.status === "closed" ? "closed" : "open";
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        continue;
      }

      const openingTime = normalizeTime(rawItem?.openingTime ?? undefined, fallbackOpeningTime);
      const closingTime = normalizeTime(rawItem?.closingTime ?? undefined, fallbackClosingTime);

      map.set(date, {
        date,
        status,
        openingTime,
        closingTime,
      });
    }
  }

  return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export default function DentistAvailabilityManager({
  dentists,
  allowBranchFilter = false,
  restrictedDentistId = null,
  twoColumnCalendar = true,
}: Props) {
  const [query, setQuery] = useState("");
  const [branchFilter, setBranchFilter] = useState("all");
  const [selectedDentistId, setSelectedDentistId] = useState<string>(restrictedDentistId ?? dentists[0]?.id ?? "");
  const [openingTime, setOpeningTime] = useState(DEFAULT_OPENING_TIME);
  const [closingTime, setClosingTime] = useState(DEFAULT_CLOSING_TIME);
  const [closedWeekdays, setClosedWeekdays] = useState<number[]>([]);
  const [specificOverrides, setSpecificOverrides] = useState<SpecificOverrideForm[]>([]);
  const [monthCursor, setMonthCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [activeOverrideDate, setActiveOverrideDate] = useState<string | null>(null);
  const [pendingOverride, setPendingOverride] = useState<SpecificOverrideForm | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const visibleDentists = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return dentists.filter((dentist) => {
      if (restrictedDentistId && dentist.id !== restrictedDentistId) {
        return false;
      }

      if (allowBranchFilter && branchFilter !== "all") {
        if ((dentist.branchId ?? "") !== branchFilter) {
          return false;
        }
      }

      if (!normalizedQuery) {
        return true;
      }

      return (
        dentist.name.toLowerCase().includes(normalizedQuery) ||
        String(dentist.branchName ?? "").toLowerCase().includes(normalizedQuery)
      );
    });
  }, [dentists, query, allowBranchFilter, branchFilter, restrictedDentistId]);

  useEffect(() => {
    if (!selectedDentistId && visibleDentists.length > 0) {
      setSelectedDentistId(visibleDentists[0].id);
      return;
    }

    if (selectedDentistId && !visibleDentists.some((row) => row.id === selectedDentistId)) {
      setSelectedDentistId(visibleDentists[0]?.id ?? "");
    }
  }, [selectedDentistId, visibleDentists]);

  const selectedDentist = useMemo(
    () => visibleDentists.find((dentist) => dentist.id === selectedDentistId) ?? null,
    [visibleDentists, selectedDentistId],
  );

  useEffect(() => {
    if (!selectedDentist) {
      setOpeningTime(DEFAULT_OPENING_TIME);
      setClosingTime(DEFAULT_CLOSING_TIME);
      setClosedWeekdays([]);
      setSpecificOverrides([]);
      return;
    }

    const nextOpeningTime = normalizeTime(selectedDentist.openingTime, DEFAULT_OPENING_TIME);
    const nextClosingTime = normalizeTime(selectedDentist.closingTime, DEFAULT_CLOSING_TIME);
    const nextClosedDates = normalizeDateList(selectedDentist.closedDates);
    const nextOpenDates = normalizeDateList(selectedDentist.openDates);

    setOpeningTime(nextOpeningTime);
    setClosingTime(nextClosingTime);
    setClosedWeekdays(normalizeClosedWeekdays(selectedDentist.closedWeekdays));
    setSpecificOverrides(
      normalizeSpecificOverrides(
        selectedDentist.specificOverrides,
        nextClosedDates,
        nextOpenDates,
        nextOpeningTime,
        nextClosingTime,
      ),
    );
  }, [selectedDentist]);

  const overrideMap = useMemo(() => {
    const map = new Map<string, SpecificOverrideForm>();
    for (const row of specificOverrides) {
      const date = row.date.trim();
      if (date) {
        map.set(date, row);
      }
    }
    return map;
  }, [specificOverrides]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(monthCursor.getFullYear(), monthCursor.getMonth(), 1);
    const gridStart = new Date(firstDay);
    gridStart.setDate(firstDay.getDate() - firstDay.getDay());

    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(gridStart);
      date.setDate(gridStart.getDate() + index);
      const iso = formatDateIso(date);
      const override = overrideMap.get(iso) ?? null;
      const isClosedByWeekday = closedWeekdays.includes(date.getDay());
      const status = override?.status ?? (isClosedByWeekday ? "closed" : "open");

      return {
        date,
        iso,
        day: date.getDate(),
        inCurrentMonth: date.getMonth() === monthCursor.getMonth(),
        status,
        hasOverride: Boolean(override),
      };
    });
  }, [monthCursor, closedWeekdays, overrideMap]);

  const branchOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const dentist of dentists) {
      if (dentist.branchId) {
        map.set(dentist.branchId, dentist.branchName || "Unassigned Branch");
      }
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [dentists]);

  const toggleWeekday = (day: number) => {
    setClosedWeekdays((current) =>
      current.includes(day) ? current.filter((entry) => entry !== day) : [...current, day].sort((a, b) => a - b),
    );
  };

  const addSpecificOverrideRow = () => {
    setSpecificOverrides((current) => [
      ...current,
      {
        date: "",
        status: "closed",
        openingTime,
        closingTime,
      },
    ]);
  };

  const updateSpecificOverrideRow = (
    index: number,
    key: keyof SpecificOverrideForm,
    value: string,
  ) => {
    setSpecificOverrides((current) =>
      current.map((row, rowIndex) => {
        if (rowIndex !== index) {
          return row;
        }
        if (key === "status") {
          return {
            ...row,
            status: value === "closed" ? "closed" : "open",
          };
        }
        return {
          ...row,
          [key]: value,
        };
      }),
    );
  };

  const removeSpecificOverrideRow = (index: number) => {
    setSpecificOverrides((current) => current.filter((_, rowIndex) => rowIndex !== index));
  };

  const goToPreviousMonth = () => {
    setMonthCursor((current) => new Date(current.getFullYear(), current.getMonth() - 1, 1));
  };

  const goToNextMonth = () => {
    setMonthCursor((current) => new Date(current.getFullYear(), current.getMonth() + 1, 1));
  };

  const selectCalendarDate = (iso: string) => {
    const parsed = parseDateIso(iso);
    if (!parsed) {
      return;
    }

    const existing = overrideMap.get(iso);
    if (existing) {
      setPendingOverride(null);
      setActiveOverrideDate(iso);
      return;
    }

    const isClosedByWeekday = closedWeekdays.includes(parsed.getDay());
    setPendingOverride({
      date: iso,
      status: isClosedByWeekday ? "closed" : "open",
      openingTime,
      closingTime,
    });
    setActiveOverrideDate(iso);
  };

  const applyPendingOverride = () => {
    if (!pendingOverride) {
      return;
    }

    setSpecificOverrides((current) => {
      const existingIndex = current.findIndex((row) => row.date === pendingOverride.date);
      if (existingIndex >= 0) {
        return current.map((row, index) => (index === existingIndex ? pendingOverride : row));
      }
      return [...current, pendingOverride].sort((a, b) => a.date.localeCompare(b.date));
    });
    setPendingOverride(null);
  };

  const saveSchedule = async () => {
    if (!selectedDentist) {
      toast.error("No dentist selected.");
      return;
    }

    const openMinutes = parseTimeToMinutes(openingTime);
    const closeMinutes = parseTimeToMinutes(closingTime);
    if (openMinutes === null || closeMinutes === null) {
      toast.error("Availability hours must be valid 30-minute time values.");
      return;
    }

    if (closeMinutes - openMinutes < 30) {
      toast.error("Closing time must be at least 30 minutes after opening time.");
      return;
    }

    const localOverrideMap = new Map<string, SpecificOverrideForm>();
    for (const row of specificOverrides) {
      const date = row.date.trim();
      if (!date) {
        continue;
      }

      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        toast.error("Each specific date override must use YYYY-MM-DD format.");
        return;
      }

      if (row.status === "open") {
        const rowOpenMinutes = parseTimeToMinutes(row.openingTime);
        const rowCloseMinutes = parseTimeToMinutes(row.closingTime);
        if (rowOpenMinutes === null || rowCloseMinutes === null) {
          toast.error("Override hours must be valid 30-minute time values.");
          return;
        }
        if (rowCloseMinutes - rowOpenMinutes < 30) {
          toast.error("Each override closing time must be at least 30 minutes after opening time.");
          return;
        }
      }

      if (row.status === "closed") {
        if ((row.openingTime && !row.closingTime) || (!row.openingTime && row.closingTime)) {
          toast.error("Closed overrides must include both blocked start and end times, or neither.");
          return;
        }

        if (row.openingTime && row.closingTime) {
          const rowOpenMinutes = parseTimeToMinutes(row.openingTime);
          const rowCloseMinutes = parseTimeToMinutes(row.closingTime);
          if (rowOpenMinutes === null || rowCloseMinutes === null) {
            toast.error("Blocked hours must be valid 30-minute time values.");
            return;
          }
          if (rowCloseMinutes - rowOpenMinutes < 30) {
            toast.error("Blocked end time must be at least 30 minutes after blocked start time.");
            return;
          }
        }
      }

      localOverrideMap.set(date, {
        ...row,
        date,
      });
    }

    const normalizedOverrides = Array.from(localOverrideMap.values()).sort((a, b) => a.date.localeCompare(b.date));
    const closedDates = normalizedOverrides
      .filter((row) => row.status === "closed" && !row.openingTime && !row.closingTime)
      .map((row) => row.date);
    const openDates = normalizedOverrides
      .filter((row) => row.status === "open" && !row.openingTime && !row.closingTime)
      .map((row) => row.date);

    setIsSaving(true);
    try {
      const response = await fetch(`/api/dentists/${selectedDentist.id}/availability`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          openingTime,
          closingTime,
          closedWeekdays,
          closedDates,
          openDates,
          specificOverrides: normalizedOverrides.map((row) => ({
            date: row.date,
            status: row.status,
            openingTime: row.openingTime,
            closingTime: row.closingTime,
          })),
        }),
      });

      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        throw new Error(body.error ?? "Failed to save availability.");
      }

      toast.success("Dentist availability updated.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to save availability.";
      toast.error(message);
    } finally {
      setIsSaving(false);
    }
  };

  if (dentists.length === 0) {
    return <p className="text-sm text-slate-500">No dentists available for schedule configuration.</p>;
  }

  return (
    <div className="space-y-4">
      {restrictedDentistId ? null : (
        <div className="grid gap-3 md:grid-cols-3">
          <div className="grid gap-2">
            <Label htmlFor="dentist-search">Search Dentist</Label>
            <Input
              id="dentist-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by dentist or branch"
              disabled={isSaving}
            />
          </div>
          {allowBranchFilter ? (
            <div className="grid gap-2">
              <Label htmlFor="dentist-branch-filter">Branch</Label>
              <select
                id="dentist-branch-filter"
                value={branchFilter}
                onChange={(event) => setBranchFilter(event.target.value)}
                className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
                disabled={isSaving}
              >
                <option value="all">All Branches</option>
                {branchOptions.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div />
          )}
          <div className="grid gap-2">
            <Label htmlFor="dentist-select">Dentist</Label>
            <select
              id="dentist-select"
              value={selectedDentistId}
              onChange={(event) => setSelectedDentistId(event.target.value)}
              className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
              disabled={isSaving || visibleDentists.length === 0}
            >
              {visibleDentists.map((dentist) => (
                <option key={dentist.id} value={dentist.id}>
                  {dentist.name} {dentist.branchName ? `(${dentist.branchName})` : ""}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {selectedDentist ? (
        <p className="text-sm text-slate-600">
          Editing availability for <span className="font-semibold text-slate-800">{selectedDentist.name}</span>
          {selectedDentist.branchName ? ` in ${selectedDentist.branchName}` : ""}.
        </p>
      ) : (
        <p className="text-sm text-slate-500">No dentist matches the current search/filter.</p>
      )}

      {selectedDentist ? (
        <div className={twoColumnCalendar ? "grid gap-4 lg:grid-cols-[1fr_1.4fr]" : "space-y-4"}>
          {twoColumnCalendar ? (
            <div className="space-y-3 rounded-lg border border-slate-200 p-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-slate-700">Availability Calendar</p>
                <div className="flex items-center gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={goToPreviousMonth} disabled={isSaving}>
                    Prev
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={goToNextMonth} disabled={isSaving}>
                    Next
                  </Button>
                </div>
              </div>
              <p className="text-sm font-medium text-slate-700">{MONTH_NAMES[monthCursor.getMonth()]} {monthCursor.getFullYear()}</p>
              <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold uppercase tracking-wide text-slate-500">
                {WEEKDAY_HEADERS.map((label) => (
                  <p key={label}>{label}</p>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {calendarCells.map((cell) => {
                  const isActive = activeOverrideDate === cell.iso;
                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onClick={() => selectCalendarDate(cell.iso)}
                      className={[
                        "min-h-16 rounded-md border px-1 py-1 text-left transition",
                        cell.inCurrentMonth ? "" : "opacity-50",
                        cell.status === "open"
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                          : "border-rose-200 bg-rose-50 text-rose-800",
                        isActive ? "ring-2 ring-[#1a73e8]" : "",
                      ].join(" ")}
                      disabled={isSaving}
                      title={`${cell.iso} (${cell.status})`}
                    >
                      <p className="text-xs font-semibold">{cell.day}</p>
                      <p className="mt-1 text-[10px] uppercase">{cell.status}</p>
                      {cell.hasOverride ? <p className="text-[10px] text-slate-600">override</p> : null}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-slate-500">Click any date to create or edit a specific day override.</p>
            </div>
          ) : null}

          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="dentist-opening-time">Opening Time</Label>
                <Input
                  id="dentist-opening-time"
                  type="time"
                  step="1800"
                  value={openingTime}
                  onChange={(event) => setOpeningTime(event.target.value)}
                  disabled={isSaving}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="dentist-closing-time">Closing Time</Label>
                <Input
                  id="dentist-closing-time"
                  type="time"
                  step="1800"
                  value={closingTime}
                  onChange={(event) => setClosingTime(event.target.value)}
                  disabled={isSaving}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Closed Weekdays</Label>
              <div className="flex flex-wrap gap-2">
                {WEEKDAY_OPTIONS.map((day) => {
                  const selected = closedWeekdays.includes(day.value);
                  return (
                    <button
                      key={day.value}
                      type="button"
                      onClick={() => toggleWeekday(day.value)}
                      className={[
                        "rounded-md border px-3 py-1.5 text-sm transition",
                        selected
                          ? "border-[#1a73e8] bg-[#eff5ff] text-[#1a73e8]"
                          : "border-slate-200 bg-white text-slate-700 hover:border-slate-300",
                      ].join(" ")}
                      disabled={isSaving}
                    >
                      {day.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3 rounded-lg border border-slate-200 p-3">
              <div className="flex items-center justify-between">
                <div>
                  <Label>Specific Date Overrides</Label>
                  <p className="mt-1 text-xs text-slate-500">Set a date and choose whether that date is open or closed.</p>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={addSpecificOverrideRow} disabled={isSaving}>
                  Add Date Override
                </Button>
              </div>

              {specificOverrides.length === 0 ? (
                <p className="text-xs text-slate-500">No specific date overrides yet.</p>
              ) : null}

              <div className="max-h-80 space-y-3 overflow-y-auto pr-1">
                {pendingOverride ? (
                  <div className="space-y-2 rounded-md border border-dashed border-[#9fc4f3] bg-[#f5faff] p-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-[#2f5f95]">
                      Selected Date: {pendingOverride.date}
                    </p>
                    <p className="text-xs text-slate-600">This date is selected but not yet applied as an override. Closed rows use the time window as the blocked period.</p>
                    <div className="grid gap-2 md:grid-cols-[1fr_120px_120px_110px_auto]">
                      <Input type="date" value={pendingOverride.date} disabled />
                      <Input
                        type="time"
                        step="1800"
                        value={pendingOverride.openingTime}
                        onChange={(event) =>
                          setPendingOverride((current) =>
                            current ? { ...current, openingTime: event.target.value } : current,
                          )
                        }
                        disabled={isSaving}
                      />
                      <Input
                        type="time"
                        step="1800"
                        value={pendingOverride.closingTime}
                        onChange={(event) =>
                          setPendingOverride((current) =>
                            current ? { ...current, closingTime: event.target.value } : current,
                          )
                        }
                        disabled={isSaving}
                      />
                      <select
                        value={pendingOverride.status}
                        onChange={(event) =>
                          setPendingOverride((current) =>
                            current
                              ? { ...current, status: event.target.value === "closed" ? "closed" : "open" }
                              : current,
                          )
                        }
                        className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
                        disabled={isSaving}
                      >
                        <option value="open">Open</option>
                        <option value="closed">Closed</option>
                      </select>
                      <Button type="button" size="sm" onClick={applyPendingOverride} disabled={isSaving}>
                        Apply
                      </Button>
                    </div>
                  </div>
                ) : null}

                {specificOverrides.length > 0 ? (
                  <div className="hidden gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500 md:grid md:grid-cols-[1fr_120px_120px_110px_auto]">
                    <p>Date</p>
                    <p>Opening</p>
                    <p>Closing</p>
                    <p>Status</p>
                    <p>Action</p>
                  </div>
                ) : null}

                {specificOverrides.map((row, index) => {
                  const isActive = activeOverrideDate !== null && row.date === activeOverrideDate;
                  return (
                    <div
                      key={`schedule-override-${index}`}
                      className={[
                        "grid gap-2 rounded-md p-1 md:grid-cols-[1fr_120px_120px_110px_auto]",
                        isActive ? "bg-[#eff5ff]" : "",
                      ].join(" ")}
                    >
                      <Input
                        type="date"
                        value={row.date}
                        onChange={(event) => updateSpecificOverrideRow(index, "date", event.target.value)}
                        disabled={isSaving}
                      />
                      <Input
                        type="time"
                        step="1800"
                        value={row.openingTime}
                        onChange={(event) => updateSpecificOverrideRow(index, "openingTime", event.target.value)}
                        disabled={isSaving}
                      />
                      <Input
                        type="time"
                        step="1800"
                        value={row.closingTime}
                        onChange={(event) => updateSpecificOverrideRow(index, "closingTime", event.target.value)}
                        disabled={isSaving}
                      />
                      <select
                        value={row.status}
                        onChange={(event) => updateSpecificOverrideRow(index, "status", event.target.value)}
                        className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
                        disabled={isSaving}
                      >
                        <option value="open">Open</option>
                        <option value="closed">Closed</option>
                      </select>
                      <Button type="button" variant="destructive" size="sm" onClick={() => removeSpecificOverrideRow(index)} disabled={isSaving}>
                        Remove
                      </Button>
                      <p className="text-[10px] text-slate-500 md:col-span-5">
                        Closed overrides block the selected time window. Leave the window blank for a full-day closure, or set the exact hours to block only part of the day.
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end">
              <Button type="button" onClick={saveSchedule} disabled={isSaving || !selectedDentist}>
                {isSaving ? "Saving..." : "Save Availability"}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
