"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import BranchScheduleManager from "@/components/dashboard/BranchScheduleManager";
import { toast } from "sonner";

type BranchRow = {
  id: string;
  name: string;
  address: string;
  phone: string;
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
  initialBranches: BranchRow[];
};

async function parseJson<T>(response: Response): Promise<T> {
  const body = (await response.json().catch(() => ({}))) as T;
  return body;
}

export default function AdminBranchesManager({ initialBranches }: Props) {
  const [branches, setBranches] = useState(initialBranches);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isScheduleOpen, setIsScheduleOpen] = useState(false);

  const [selectedBranch, setSelectedBranch] = useState<BranchRow | null>(null);

  const [newBranchName, setNewBranchName] = useState("");
  const [newBranchAddress, setNewBranchAddress] = useState("");
  const [newBranchPhone, setNewBranchPhone] = useState("");

  const [editingBranchName, setEditingBranchName] = useState("");
  const [editingBranchAddress, setEditingBranchAddress] = useState("");
  const [editingBranchPhone, setEditingBranchPhone] = useState("");

  const [busyBranchId, setBusyBranchId] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);

  const openEdit = (branch: BranchRow) => {
    setSelectedBranch(branch);
    setEditingBranchName(branch.name);
    setEditingBranchAddress(branch.address);
    setEditingBranchPhone(branch.phone);
    setIsEditOpen(true);
  };

  const closeEdit = () => {
    setIsEditOpen(false);
    setSelectedBranch(null);
    setEditingBranchName("");
    setEditingBranchAddress("");
    setEditingBranchPhone("");
  };

  const openDelete = (branch: BranchRow) => {
    setSelectedBranch(branch);
    setIsDeleteOpen(true);
  };

  const closeDelete = () => {
    setIsDeleteOpen(false);
    setSelectedBranch(null);
  };

  const openSchedule = (branch: BranchRow) => {
    setSelectedBranch(branch);
    setIsScheduleOpen(true);
  };

  const closeSchedule = () => {
    setIsScheduleOpen(false);
    setSelectedBranch(null);
  };

  const resetAddForm = () => {
    setNewBranchName("");
    setNewBranchAddress("");
    setNewBranchPhone("");
  };

  const addBranch = async () => {
    const trimmedName = newBranchName.trim();
    const trimmedAddress = newBranchAddress.trim();
    const trimmedPhone = newBranchPhone.trim();

    if (!trimmedName) {
      toast.error("Branch name is required.");
      return;
    }

    if (!trimmedAddress) {
      toast.error("Branch address is required.");
      return;
    }

    if (!trimmedPhone) {
      toast.error("Branch phone is required.");
      return;
    }

    setIsAdding(true);
    try {
      const response = await fetch("/api/branches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          address: trimmedAddress,
          phone: trimmedPhone,
        }),
      });
      const body = await parseJson<{ ok?: boolean; id?: string; error?: string }>(response);

      if (!response.ok || !body.id) {
        throw new Error(body.error ?? "Failed to add branch.");
      }

      setBranches((current) =>
        [...current, { id: body.id as string, name: trimmedName, address: trimmedAddress, phone: trimmedPhone }].sort((a, b) =>
          a.name.localeCompare(b.name),
        ),
      );
      resetAddForm();
      setIsAddOpen(false);
      toast.success("Branch added.");
    } catch (caughtError) {
      const nextError = caughtError instanceof Error ? caughtError.message : "Failed to add branch.";
      toast.error(nextError);
    } finally {
      setIsAdding(false);
    }
  };

  const saveEdit = async () => {
    const branchId = selectedBranch?.id ?? "";
    if (!branchId) {
      toast.error("No branch selected.");
      return;
    }

    const trimmedName = editingBranchName.trim();
    const trimmedAddress = editingBranchAddress.trim();
    const trimmedPhone = editingBranchPhone.trim();

    if (!trimmedName) {
      toast.error("Branch name is required.");
      return;
    }

    if (!trimmedAddress) {
      toast.error("Branch address is required.");
      return;
    }

    if (!trimmedPhone) {
      toast.error("Branch phone is required.");
      return;
    }

    setBusyBranchId(branchId);
    try {
      const response = await fetch(`/api/branches/${branchId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          address: trimmedAddress,
          phone: trimmedPhone,
        }),
      });
      const body = await parseJson<{ ok?: boolean; error?: string }>(response);

      if (!response.ok || !body.ok) {
        throw new Error(body.error ?? "Failed to update branch.");
      }

      setBranches((current) =>
        current
          .map((branch) =>
            branch.id === branchId
              ? {
                  ...branch,
                  name: trimmedName,
                  address: trimmedAddress,
                  phone: trimmedPhone,
                }
              : branch,
          )
          .sort((a, b) => a.name.localeCompare(b.name)),
      );
      closeEdit();
      toast.success("Branch updated.");
    } catch (caughtError) {
      const nextError = caughtError instanceof Error ? caughtError.message : "Failed to update branch.";
      toast.error(nextError);
    } finally {
      setBusyBranchId(null);
    }
  };

  const removeBranch = async () => {
    const branch = selectedBranch;
    if (!branch) {
      toast.error("No branch selected.");
      return;
    }

    setBusyBranchId(branch.id);
    try {
      const response = await fetch(`/api/branches/${branch.id}`, {
        method: "DELETE",
      });
      const body = await parseJson<{ ok?: boolean; error?: string }>(response);

      if (!response.ok || !body.ok) {
        throw new Error(body.error ?? "Failed to delete branch.");
      }

      setBranches((current) => current.filter((row) => row.id !== branch.id));
      closeDelete();
      toast.success("Branch removed.");
    } catch (caughtError) {
      const nextError = caughtError instanceof Error ? caughtError.message : "Failed to delete branch.";
      toast.error(nextError);
    } finally {
      setBusyBranchId(null);
    }
  };

  return (
    <div className="space-y-4">
      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogTrigger asChild>
          <Button className="w-full sm:w-auto">Add Branch</Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Branch</DialogTitle>
            <DialogDescription>Enter the branch details below.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-2">
            <div className="grid gap-2">
              <Label htmlFor="add-branch-name">Name</Label>
              <Input
                id="add-branch-name"
                value={newBranchName}
                onChange={(event) => setNewBranchName(event.target.value)}
                placeholder="Main Branch"
                disabled={isAdding}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="add-branch-address">Address</Label>
              <Input
                id="add-branch-address"
                value={newBranchAddress}
                onChange={(event) => setNewBranchAddress(event.target.value)}
                placeholder="123 Smile Street"
                disabled={isAdding}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="add-branch-phone">Phone</Label>
              <Input
                id="add-branch-phone"
                value={newBranchPhone}
                onChange={(event) => setNewBranchPhone(event.target.value)}
                placeholder="0917-123-4567"
                disabled={isAdding}
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setIsAddOpen(false)} disabled={isAdding}>
              Cancel
            </Button>
            <Button type="button" onClick={addBranch} disabled={isAdding}>
              {isAdding ? "Adding..." : "Create Branch"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="space-y-3 md:hidden">
        {branches.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-4 text-center text-sm text-slate-500 shadow-sm">
            No branches yet.
          </div>
        ) : null}

        {branches.map((branch) => {
          const isBusy = busyBranchId === branch.id;

          return (
            <article key={branch.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-lg font-semibold text-slate-900">{branch.name}</p>
              <p className="mt-2 text-sm text-slate-600">{branch.address || "-"}</p>
              <p className="mt-1 text-sm text-slate-600">{branch.phone || "-"}</p>

              <div className="mt-4 grid grid-cols-2 gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => openEdit(branch)} disabled={isBusy}>
                  Edit
                </Button>
                <Button type="button" variant="secondary" size="sm" onClick={() => openSchedule(branch)} disabled={isBusy}>
                  Schedule
                </Button>
                <Button type="button" variant="destructive" size="sm" onClick={() => openDelete(branch)} disabled={isBusy}>
                  Delete
                </Button>
              </div>
            </article>
          );
        })}
      </div>

      <div className="hidden rounded-xl bg-white shadow md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Address</TableHead>
              <TableHead>Phone</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {branches.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="text-center text-slate-500">
                  No branches yet.
                </TableCell>
              </TableRow>
            ) : null}

            {branches.map((branch) => {
              const isBusy = busyBranchId === branch.id;

              return (
                <TableRow key={branch.id}>
                  <TableCell className="font-medium">{branch.name}</TableCell>
                  <TableCell>{branch.address || "-"}</TableCell>
                  <TableCell>{branch.phone || "-"}</TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-2">
                      <Button type="button" variant="outline" size="sm" onClick={() => openEdit(branch)} disabled={isBusy}>
                        Edit
                      </Button>
                      <Button type="button" variant="secondary" size="sm" onClick={() => openSchedule(branch)} disabled={isBusy}>
                        Schedule
                      </Button>
                      <Button type="button" variant="destructive" size="sm" onClick={() => openDelete(branch)} disabled={isBusy}>
                        Delete
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <Dialog open={isEditOpen} onOpenChange={(open) => (!open ? closeEdit() : setIsEditOpen(true))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Branch</DialogTitle>
            <DialogDescription>Update branch information.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-2">
            <div className="grid gap-2">
              <Label htmlFor="edit-branch-name">Name</Label>
              <Input
                id="edit-branch-name"
                value={editingBranchName}
                onChange={(event) => setEditingBranchName(event.target.value)}
                disabled={busyBranchId === selectedBranch?.id}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="edit-branch-address">Address</Label>
              <Input
                id="edit-branch-address"
                value={editingBranchAddress}
                onChange={(event) => setEditingBranchAddress(event.target.value)}
                disabled={busyBranchId === selectedBranch?.id}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="edit-branch-phone">Phone</Label>
              <Input
                id="edit-branch-phone"
                value={editingBranchPhone}
                onChange={(event) => setEditingBranchPhone(event.target.value)}
                disabled={busyBranchId === selectedBranch?.id}
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={closeEdit}
              disabled={busyBranchId === selectedBranch?.id}
            >
              Cancel
            </Button>
            <Button type="button" onClick={saveEdit} disabled={busyBranchId === selectedBranch?.id}>
              {busyBranchId === selectedBranch?.id ? "Saving..." : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isDeleteOpen} onOpenChange={(open) => (!open ? closeDelete() : setIsDeleteOpen(true))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Branch</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete {selectedBranch ? `\"${selectedBranch.name}\"` : "this branch"}?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={closeDelete}
              disabled={busyBranchId === selectedBranch?.id}
            >
              Cancel
            </Button>
            <Button type="button" variant="destructive" onClick={removeBranch} disabled={busyBranchId === selectedBranch?.id}>
              {busyBranchId === selectedBranch?.id ? "Deleting..." : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isScheduleOpen} onOpenChange={(open) => (!open ? closeSchedule() : setIsScheduleOpen(true))}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-6xl">
          <DialogHeader>
            <DialogTitle>Branch Schedule</DialogTitle>
            <DialogDescription>
              Configure schedule for {selectedBranch ? `"${selectedBranch.name}"` : "this branch"}.
            </DialogDescription>
          </DialogHeader>
          <BranchScheduleManager
            branches={selectedBranch ? [selectedBranch] : []}
            twoColumnCalendar
            onBranchScheduleSaved={(payload) => {
              setBranches((current) =>
                current.map((branch) =>
                  branch.id === payload.branchId
                    ? {
                        ...branch,
                        closedWeekdays: payload.closedWeekdays,
                        closedDates: payload.closedDates,
                        openDates: payload.openDates,
                        specificOverrides: payload.specificOverrides.map((item) => ({
                          date: item.date,
                          status: item.status,
                          openingTime: item.status === "open" ? item.openingTime : null,
                          closingTime: item.status === "open" ? item.closingTime : null,
                        })),
                        openingTime: payload.openingTime,
                        closingTime: payload.closingTime,
                      }
                    : branch,
                ),
              );
            }}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
