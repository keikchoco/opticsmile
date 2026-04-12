"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type ManagerMode = "admin" | "staff" | "dentist";

type DentistProfileRow = {
  dentistId: string;
  dentistName: string;
  branchId: string;
  branchName: string;
  position: string;
  biography: string;
};

type DentistProfilesManagerProps = {
  mode: ManagerMode;
};

export default function DentistProfilesManager({ mode }: DentistProfilesManagerProps) {
  const [rows, setRows] = useState<DentistProfileRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [branchFilter, setBranchFilter] = useState("all");
  const [savingId, setSavingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftPosition, setDraftPosition] = useState("");
  const [draftBiography, setDraftBiography] = useState("");

  const canEditPosition = mode === "admin";

  useEffect(() => {
    let mounted = true;

    async function load() {
      setLoading(true);
      try {
        const response = await fetch("/api/dentist-profiles", { cache: "no-store" });
        const body = (await response.json().catch(() => [])) as DentistProfileRow[] | { error?: string };
        if (!response.ok || !Array.isArray(body)) {
          const message = !Array.isArray(body) ? body.error : undefined;
          throw new Error(message ?? "Failed to load dentist profiles.");
        }

        if (mounted) {
          setRows(body);
        }
      } catch (error) {
        if (mounted) {
          setRows([]);
          toast.error(error instanceof Error ? error.message : "Failed to load dentist profiles.");
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    }

    void load();

    return () => {
      mounted = false;
    };
  }, []);

  const branchOptions = useMemo(() => {
    if (mode === "dentist") {
      return [];
    }
    return Array.from(new Set(rows.map((row) => row.branchName || "Unassigned Branch"))).sort((a, b) => a.localeCompare(b));
  }, [rows, mode]);

  const filteredRows = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return rows.filter((row) => {
      const branchName = row.branchName || "Unassigned Branch";
      if (mode !== "dentist" && branchFilter !== "all" && branchName !== branchFilter) {
        return false;
      }

      if (!normalizedQuery) {
        return true;
      }

      return row.dentistName.toLowerCase().includes(normalizedQuery);
    });
  }, [rows, query, mode, branchFilter]);

  const beginEdit = (row: DentistProfileRow) => {
    setEditingId(row.dentistId);
    setDraftPosition(row.position);
    setDraftBiography(row.biography);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setDraftPosition("");
    setDraftBiography("");
  };

  const applySavedRow = (dentistId: string, patch: Partial<DentistProfileRow>) => {
    setRows((current) => current.map((row) => (row.dentistId === dentistId ? { ...row, ...patch } : row)));
  };

  const editingRow = useMemo(() => {
    if (!editingId) {
      return null;
    }
    return rows.find((row) => row.dentistId === editingId) ?? null;
  }, [editingId, rows]);

  const isDentistMode = mode === "dentist";

  const saveRow = async (row: DentistProfileRow) => {
    setSavingId(row.dentistId);
    try {
      const nextPosition = canEditPosition ? draftPosition.trim() : row.position;
      const nextBiography = draftBiography.trim();

      const response = await fetch(`/api/dentist-profiles/${row.dentistId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          position: nextPosition,
          biography: nextBiography,
        }),
      });

      const body = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!response.ok || !body.ok) {
        throw new Error(body.error ?? "Failed to save dentist profile.");
      }

      applySavedRow(row.dentistId, {
        position: nextPosition,
        biography: nextBiography,
      });
      cancelEdit();
      toast.success("Dentist profile saved.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to save dentist profile.");
    } finally {
      setSavingId(null);
    }
  };

  if (loading) {
    return <p className="text-sm text-[#5f7390]">Loading dentist profiles...</p>;
  }

  if (rows.length === 0) {
    return <p className="text-sm text-[#5f7390]">No dentists found.</p>;
  }

  return (
    <div className="space-y-4">
      {mode !== "dentist" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <input
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by dentist name"
            className="h-10 rounded-lg border border-[#d6e3f4] bg-white px-3 text-sm text-[#243b57] outline-none ring-[#1a73e8] focus:ring-2"
          />

          <select
            value={branchFilter}
            onChange={(event) => setBranchFilter(event.target.value)}
            className="h-10 rounded-lg border border-[#d6e3f4] bg-white px-3 text-sm text-[#243b57] outline-none ring-[#1a73e8] focus:ring-2"
          >
            <option value="all">All branches</option>
            {branchOptions.map((branchName) => (
              <option key={branchName} value={branchName}>
                {branchName}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {filteredRows.length === 0 ? (
        <p className="rounded-xl border border-[#e7eef8] bg-[#f8fbff] p-4 text-sm text-[#5f7390]">
          No dentists matched your filters.
        </p>
      ) : null}

      {isDentistMode ? (
        <div className="space-y-4">
          {filteredRows.map((row) => {
            const isEditing = editingId === row.dentistId;
            const isSaving = savingId === row.dentistId;

            return (
              <article key={row.dentistId} className="rounded-2xl border border-[#e7eef8] bg-[#fbfdff] p-4 sm:p-5">
                <div className="mb-3">
                  <h3 className="text-lg font-semibold text-[#15345a]">{row.dentistName}</h3>
                </div>

                <div className="space-y-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-[#6f84a0]">Position</p>
                    <p className="mt-1 text-sm text-[#243b57]">{row.position || "Not specified"}</p>
                  </div>

                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-[#6f84a0]">Biography</p>
                    {isEditing ? (
                      <textarea
                        value={draftBiography}
                        onChange={(event) => setDraftBiography(event.target.value)}
                        disabled={isSaving}
                        rows={6}
                        placeholder="Write biography"
                        className="mt-1 w-full rounded-md border border-[#d6e3f4] bg-white px-3 py-2 text-sm text-[#243b57] disabled:bg-[#f1f5fb] disabled:text-[#8ea0b8]"
                      />
                    ) : (
                      <p className="mt-1 whitespace-pre-line text-sm text-[#243b57]">{row.biography || "No biography yet."}</p>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex justify-end gap-2">
                  {isEditing ? (
                    <>
                      <Button type="button" variant="outline" onClick={cancelEdit} disabled={isSaving} className="h-8">
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        onClick={() => void saveRow(row)}
                        disabled={isSaving}
                        className="h-8 bg-[#1a73e8] text-white hover:bg-[#1768d3]"
                      >
                        {isSaving ? "Saving..." : "Save"}
                      </Button>
                    </>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => beginEdit(row)}
                      disabled={savingId !== null}
                      className="h-8"
                    >
                      Edit
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-[#e7eef8] bg-white">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Dentist</TableHead>
                <TableHead>Branch</TableHead>
                <TableHead>Position</TableHead>
                <TableHead>Biography</TableHead>
                <TableHead className="w-45 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRows.map((row) => {
                return (
                  <TableRow key={row.dentistId}>
                    <TableCell className="font-medium text-[#15345a]">{row.dentistName}</TableCell>
                    <TableCell className="text-sm text-[#5f7390]">{row.branchName || "Unassigned Branch"}</TableCell>
                    <TableCell>
                      <span className="text-sm text-[#243b57]">{row.position || "Not specified"}</span>
                    </TableCell>
                    <TableCell>
                      <p className="max-w-140 whitespace-pre-line text-sm text-[#243b57]">{row.biography || "No biography yet."}</p>
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => beginEdit(row)}
                          disabled={savingId !== null}
                          className="h-8"
                        >
                          Edit
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={!isDentistMode && Boolean(editingRow)} onOpenChange={(open) => (open ? undefined : cancelEdit())}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Edit Dentist Profile</DialogTitle>
            <DialogDescription>
              Update the dentist profile details and save changes.
            </DialogDescription>
          </DialogHeader>

          {editingRow ? (
            <div className="space-y-4">
              <div>
                <p className="text-sm font-semibold text-[#15345a]">{editingRow.dentistName}</p>
                {mode !== "dentist" ? (
                  <p className="text-xs text-[#6f84a0]">{editingRow.branchName || "Unassigned Branch"}</p>
                ) : null}
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[#6f84a0]">Position</label>
                <input
                  type="text"
                  value={draftPosition}
                  onChange={(event) => setDraftPosition(event.target.value)}
                  disabled={!canEditPosition || savingId === editingRow.dentistId}
                  placeholder="Enter dentist position"
                  className="h-10 w-full rounded-md border border-[#d6e3f4] bg-white px-3 text-sm text-[#243b57] disabled:bg-[#f1f5fb] disabled:text-[#8ea0b8]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[#6f84a0]">Biography</label>
                <textarea
                  value={draftBiography}
                  onChange={(event) => setDraftBiography(event.target.value)}
                  disabled={savingId === editingRow.dentistId}
                  rows={6}
                  placeholder="Write biography"
                  className="w-full rounded-md border border-[#d6e3f4] bg-white px-3 py-2 text-sm text-[#243b57] disabled:bg-[#f1f5fb] disabled:text-[#8ea0b8]"
                />
              </div>
            </div>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={cancelEdit} disabled={savingId !== null}>
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => (editingRow ? void saveRow(editingRow) : undefined)}
              disabled={!editingRow || savingId === editingRow.dentistId}
              className="bg-[#1a73e8] text-white hover:bg-[#1768d3]"
            >
              {editingRow && savingId === editingRow.dentistId ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
