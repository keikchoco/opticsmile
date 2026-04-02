"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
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
import { Switch } from "@/components/ui/switch";
import { canManageRole, type Role } from "@/lib/types";

type UserRow = {
  id: string;
  name: string;
  email: string;
  role: Role;
  phone: string;
  branchId: string | null;
  disabled: boolean;
};

type BranchRow = {
  id: string;
  name: string;
};

type Props = {
  initialUsers: UserRow[];
  branches: BranchRow[];
  allowedRoles?: Role[];
  fixedBranchId?: string | null;
  currentUserId?: string | null;
  currentUserRole: Role;
};

const roleOptions: Role[] = ["patient", "dentist", "staff", "admin"];

async function parseJson<T>(response: Response): Promise<T> {
  return (await response.json().catch(() => ({}))) as T;
}

export default function AdminUsersManager({
  initialUsers,
  branches,
  allowedRoles = roleOptions,
  fixedBranchId = null,
  currentUserId = null,
  currentUserRole,
}: Props) {
  const defaultRole = allowedRoles[0] ?? "patient";
  const isBranchLocked = Boolean(fixedBranchId);
  const manageableRoles = allowedRoles.filter((role) => canManageRole(currentUserRole, role));

  const [users, setUsers] = useState(initialUsers);
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | Role>("all");
  const [branchFilter, setBranchFilter] = useState<string>(fixedBranchId ?? "all");

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);

  const [selectedUser, setSelectedUser] = useState<UserRow | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newRole, setNewRole] = useState<Role>(defaultRole);
  const [newPhone, setNewPhone] = useState("");
  const [newBranchId, setNewBranchId] = useState(fixedBranchId ?? "");
  const [newPassword, setNewPassword] = useState("");

  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editRole, setEditRole] = useState<Role>(defaultRole);
  const [editPhone, setEditPhone] = useState("");
  const [editBranchId, setEditBranchId] = useState(fixedBranchId ?? "");
  const [editPassword, setEditPassword] = useState("");
  const [editDisabled, setEditDisabled] = useState(false);

  const isCurrentUser = (userId: string) => currentUserId !== null && userId === currentUserId;
  const canManageUser = (userRole: Role) => canManageRole(currentUserRole, userRole);

  const resetAddForm = () => {
    setNewName("");
    setNewEmail("");
    setNewRole(defaultRole);
    setNewPhone("");
    setNewBranchId(fixedBranchId ?? "");
    setNewPassword("");
  };

  const openEdit = (user: UserRow) => {
    if (!canManageUser(user.role)) {
      toast.error("You cannot edit accounts above your role.");
      return;
    }

    setSelectedUser(user);
    setEditName(user.name);
    setEditEmail(user.email);
    setEditRole(allowedRoles.includes(user.role) ? user.role : defaultRole);
    setEditPhone(user.phone);
    setEditBranchId(fixedBranchId ?? user.branchId ?? "");
    setEditPassword("");
    setEditDisabled(user.disabled);
    setIsEditOpen(true);
  };

  const closeEdit = () => {
    setIsEditOpen(false);
    setSelectedUser(null);
    setEditName("");
    setEditEmail("");
    setEditRole(defaultRole);
    setEditPhone("");
    setEditBranchId(fixedBranchId ?? "");
    setEditPassword("");
    setEditDisabled(false);
  };

  const openDelete = (user: UserRow) => {
    if (!canManageUser(user.role)) {
      toast.error("You cannot edit accounts above your role.");
      return;
    }

    setSelectedUser(user);
    setIsDeleteOpen(true);
  };

  const closeDelete = () => {
    setIsDeleteOpen(false);
    setSelectedUser(null);
  };

  const addUser = async () => {
    const name = newName.trim();
    const email = newEmail.trim();
    const password = newPassword.trim();
    const phone = newPhone.trim();
    const branchId = (fixedBranchId ?? newBranchId).trim();

    if (!name) {
      toast.error("Name is required.");
      return;
    }

    if (!email) {
      toast.error("Email is required.");
      return;
    }

    if (!password || password.length < 8) {
      toast.error("Password must be at least 8 characters.");
      return;
    }

    setBusyUserId("new");
    try {
      const response = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          role: newRole,
          phone,
          branchId: branchId || null,
          password,
        }),
      });
      const body = await parseJson<{ ok?: boolean; id?: string; error?: string }>(response);

      if (!response.ok || !body.id) {
        throw new Error(body.error ?? "Failed to create user.");
      }

      setUsers((current) =>
        [
          ...current,
          {
            id: body.id as string,
            name,
            email,
            role: newRole,
            phone,
            branchId: branchId || null,
            disabled: false,
          },
        ].sort((a, b) => a.name.localeCompare(b.name)),
      );
      resetAddForm();
      setIsAddOpen(false);
      toast.success("User created.");
    } catch (caughtError) {
      const message = caughtError instanceof Error ? caughtError.message : "Failed to create user.";
      toast.error(message);
    } finally {
      setBusyUserId(null);
    }
  };

  const saveEdit = async () => {
    const userId = selectedUser?.id ?? "";
    const name = editName.trim();
    const email = editEmail.trim();
    const phone = editPhone.trim();
    const branchId = (fixedBranchId ?? editBranchId).trim();

    if (!userId) {
      toast.error("No user selected.");
      return;
    }

    if (selectedUser && !canManageUser(selectedUser.role)) {
      toast.error("You cannot edit accounts above your role.");
      return;
    }

    if (!name) {
      toast.error("Name is required.");
      return;
    }

    if (!email) {
      toast.error("Email is required.");
      return;
    }

    setBusyUserId(userId);
    try {
      const response = await fetch(`/api/users/${userId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          role: editRole,
          phone,
          branchId: branchId || null,
          password: editPassword.trim() || undefined,
          disabled: editDisabled,
        }),
      });
      const body = await parseJson<{ ok?: boolean; error?: string }>(response);

      if (!response.ok || !body.ok) {
        throw new Error(body.error ?? "Failed to update user.");
      }

      setUsers((current) =>
        current
          .map((item) =>
            item.id === userId
              ? {
                  ...item,
                  name,
                  email,
                  role: editRole,
                  phone,
                  branchId: branchId || null,
                      disabled: editDisabled,
                }
              : item,
          )
          .sort((a, b) => a.name.localeCompare(b.name)),
      );
      closeEdit();
      toast.success("User updated.");
    } catch (caughtError) {
      const message = caughtError instanceof Error ? caughtError.message : "Failed to update user.";
      toast.error(message);
    } finally {
      setBusyUserId(null);
    }
  };

  const removeUser = async () => {
    const user = selectedUser;
    if (!user) {
      toast.error("No user selected.");
      return;
    }

    if (!canManageUser(user.role)) {
      toast.error("You cannot edit accounts above your role.");
      return;
    }

    setBusyUserId(user.id);
    try {
      const response = await fetch(`/api/users/${user.id}`, { method: "DELETE" });
      const body = await parseJson<{ ok?: boolean; error?: string }>(response);

      if (!response.ok || !body.ok) {
        throw new Error(body.error ?? "Failed to delete user.");
      }

      setUsers((current) => current.filter((item) => item.id !== user.id));
      closeDelete();
      toast.success("User deleted.");
    } catch (caughtError) {
      const message = caughtError instanceof Error ? caughtError.message : "Failed to delete user.";
      toast.error(message);
    } finally {
      setBusyUserId(null);
    }
  };

  const toggleUserDisabled = async (user: UserRow) => {
    if (!canManageUser(user.role)) {
      toast.error("You cannot edit accounts above your role.");
      return;
    }

    if (isCurrentUser(user.id)) {
      toast.error("You cannot disable your own account.");
      return;
    }

    const userId = user.id;
    setBusyUserId(userId);
    try {
      const response = await fetch(`/api/users/${userId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: user.name,
          email: user.email,
          role: user.role,
          phone: user.phone,
          branchId: user.branchId,
          disabled: !user.disabled,
        }),
      });
      const body = await parseJson<{ ok?: boolean; error?: string }>(response);

      if (!response.ok || !body.ok) {
        throw new Error(body.error ?? "Failed to update user status.");
      }

      setUsers((current) =>
        current
          .map((item) => (item.id === userId ? { ...item, disabled: !user.disabled } : item))
          .sort((a, b) => a.name.localeCompare(b.name)),
      );
      toast.success(user.disabled ? "User enabled." : "User disabled.");
    } catch (caughtError) {
      const message = caughtError instanceof Error ? caughtError.message : "Failed to update user status.";
      toast.error(message);
    } finally {
      setBusyUserId(null);
    }
  };

  const branchName = (branchId: string | null) => {
    if (!branchId) {
      return "Unassigned";
    }
    return branches.find((branch) => branch.id === branchId)?.name ?? "Unknown";
  };

  const normalizedQuery = query.trim().toLowerCase();
  const hasActiveFilters = normalizedQuery.length > 0 || roleFilter !== "all" || branchFilter !== "all";

  const filteredUsers = useMemo(() => {
    return users.filter((user) => {
      if (roleFilter !== "all" && user.role !== roleFilter) {
        return false;
      }

      if (branchFilter !== "all") {
        const branchKey = user.branchId ?? "unassigned";
        if (branchKey !== branchFilter) {
          return false;
        }
      }

      if (!normalizedQuery) {
        return true;
      }

      const searchable = [
        user.name,
        user.email,
        user.phone,
        user.role,
        user.disabled ? "disabled" : "active",
        branchName(user.branchId),
      ]
        .join(" ")
        .toLowerCase();

      return searchable.includes(normalizedQuery);
    });
  }, [users, roleFilter, branchFilter, normalizedQuery]);

  const clearFilters = () => {
    setQuery("");
    setRoleFilter("all");
    setBranchFilter(fixedBranchId ?? "all");
  };

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-xl border border-[#e7eef8] bg-[#f8fbff] p-3 sm:p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <Label htmlFor="user-search" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[#6f84a0]">
              Search
            </Label>
            <Input
              id="user-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Name, email, phone, role"
            />
          </div>

          <div>
            <Label htmlFor="user-role-filter" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[#6f84a0]">
              Role
            </Label>
            <select
              id="user-role-filter"
              value={roleFilter}
              onChange={(event) => setRoleFilter(event.target.value as "all" | Role)}
              className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
            >
              <option value="all">All roles</option>
              {manageableRoles.map((role) => (
                <option key={role} value={role} className="capitalize">
                  {role}
                </option>
              ))}
            </select>
          </div>

          {!isBranchLocked ? (
            <div>
            <Label htmlFor="user-branch-filter" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[#6f84a0]">
              Branch
            </Label>
            <select
              id="user-branch-filter"
              value={branchFilter}
              onChange={(event) => setBranchFilter(event.target.value)}
              className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
            >
              <option value="all">All branches</option>
              <option value="unassigned">Unassigned</option>
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </select>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-[#6f84a0]">
            Showing {filteredUsers.length} of {users.length} user{users.length === 1 ? "" : "s"}
          </p>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" onClick={clearFilters} disabled={!hasActiveFilters}>
              Clear Filters
            </Button>
            <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
              <DialogTrigger asChild>
                <Button>Add User</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Create User</DialogTitle>
                  <DialogDescription>Add a new account for your clinic team.</DialogDescription>
                </DialogHeader>
                <div className="grid gap-4 py-2">
                  <div className="grid gap-2">
                    <Label htmlFor="new-user-name">Name</Label>
                    <Input id="new-user-name" value={newName} onChange={(e) => setNewName(e.target.value)} />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="new-user-email">Email</Label>
                    <Input id="new-user-email" type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="new-user-password">Password</Label>
                    <Input
                      id="new-user-password"
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="At least 8 characters"
                    />
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div className="grid gap-2">
                      <Label htmlFor="new-user-role">Role</Label>
                      <select
                        id="new-user-role"
                        value={newRole}
                        onChange={(e) => setNewRole(e.target.value as Role)}
                        className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm capitalize"
                      >
                        {manageableRoles.map((role) => (
                          <option key={role} value={role} className="capitalize">
                            {role}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="new-user-phone">Phone</Label>
                      <Input id="new-user-phone" value={newPhone} onChange={(e) => setNewPhone(e.target.value)} />
                    </div>
                  </div>
                  {!isBranchLocked ? (
                    <div className="grid gap-2">
                    <Label htmlFor="new-user-branch">Branch (optional)</Label>
                    <select
                      id="new-user-branch"
                      value={newBranchId}
                      onChange={(e) => setNewBranchId(e.target.value)}
                      className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
                    >
                      <option value="">Unassigned</option>
                      {branches.map((branch) => (
                        <option key={branch.id} value={branch.id}>
                          {branch.name}
                        </option>
                      ))}
                    </select>
                    </div>
                  ) : null}
                </div>
                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => setIsAddOpen(false)} disabled={busyUserId === "new"}>
                    Cancel
                  </Button>
                  <Button type="button" onClick={addUser} disabled={busyUserId === "new"}>
                    {busyUserId === "new" ? "Creating..." : "Create User"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        </div>
      </div>

      <div className="space-y-3 md:hidden">
        {filteredUsers.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-4 text-center text-sm text-slate-500 shadow-sm">
            {users.length === 0 ? "No users found." : "No users match the selected filters."}
          </div>
        ) : null}

        {filteredUsers.map((user) => {
          const isBusy = busyUserId === user.id;
          return (
            <article key={user.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-base font-semibold text-slate-900">{user.name || "Unknown"}</p>
              <p className="mt-1 break-all text-sm text-slate-600">{user.email || "-"}</p>
              <p className="mt-1 text-sm text-slate-600">Role: {user.role || "-"}</p>
              <div className="mt-3 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs uppercase tracking-wide text-slate-500">Status</p>
                  <p className="text-sm text-slate-600">{user.disabled ? "Disabled" : "Active"}</p>
                </div>
                <Switch
                  checked={!user.disabled}
                  onCheckedChange={() => toggleUserDisabled(user)}
                  disabled={isBusy || isCurrentUser(user.id) || !canManageUser(user.role)}
                  aria-label={`${user.disabled ? "Enable" : "Disable"} ${user.name}`}
                />
              </div>
              <p className="mt-1 text-sm text-slate-600">Phone: {user.phone || "-"}</p>
              <p className="mt-1 text-sm text-slate-600">Branch: {branchName(user.branchId)}</p>
              <p className="mt-2 break-all text-xs text-slate-500">ID: {user.id}</p>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <Button variant="outline" size="sm" onClick={() => openEdit(user)} disabled={isBusy || !canManageUser(user.role)}>
                  Edit
                </Button>
                <Button variant="destructive" size="sm" onClick={() => openDelete(user)} disabled={isBusy || !canManageUser(user.role)}>
                  Delete
                </Button>
              </div>
            </article>
          );
        })}
      </div>

      <div className="hidden overflow-x-auto rounded-xl bg-white shadow md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Phone</TableHead>
              <TableHead>Branch</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredUsers.length === 0 ? (
              <TableRow>
                <TableCell className="text-center text-slate-500" colSpan={7}>
                  {users.length === 0 ? "No users found." : "No users match the selected filters."}
                </TableCell>
              </TableRow>
            ) : null}

            {filteredUsers.map((user) => {
              const isBusy = busyUserId === user.id;
              return (
                <TableRow key={user.id}>
                  <TableCell className="font-medium">{user.name}</TableCell>
                  <TableCell>{user.email}</TableCell>
                  <TableCell className="capitalize">{user.role}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <Switch
                        checked={!user.disabled}
                        onCheckedChange={() => toggleUserDisabled(user)}
                            disabled={isBusy || isCurrentUser(user.id) || !canManageUser(user.role)}
                        aria-label={`${user.disabled ? "Enable" : "Disable"} ${user.name}`}
                      />
                      <span className="text-sm text-slate-600">{user.disabled ? "Disabled" : "Active"}</span>
                    </div>
                  </TableCell>
                  <TableCell>{user.phone || "-"}</TableCell>
                  <TableCell>{branchName(user.branchId)}</TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-2">
                          <Button variant="outline" size="sm" onClick={() => openEdit(user)} disabled={isBusy || !canManageUser(user.role)}>
                        Edit
                      </Button>
                          <Button variant="destructive" size="sm" onClick={() => openDelete(user)} disabled={isBusy || !canManageUser(user.role)}>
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
            <DialogTitle>Edit User</DialogTitle>
            <DialogDescription>Update account details. Leave password blank to keep the current password.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-2">
            <div className="grid gap-2">
              <Label htmlFor="edit-user-name">Name</Label>
              <Input id="edit-user-name" value={editName} onChange={(e) => setEditName(e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="edit-user-email">Email</Label>
              <Input id="edit-user-email" type="email" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="edit-user-password">New Password (optional)</Label>
              <Input
                id="edit-user-password"
                type="password"
                value={editPassword}
                onChange={(e) => setEditPassword(e.target.value)}
                placeholder="Leave blank to keep current"
              />
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="edit-user-role">Role</Label>
                <select
                  id="edit-user-role"
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value as Role)}
                  className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm capitalize"
                >
                  {manageableRoles.map((role) => (
                    <option key={role} value={role} className="capitalize">
                      {role}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="edit-user-phone">Phone</Label>
                <Input id="edit-user-phone" value={editPhone} onChange={(e) => setEditPhone(e.target.value)} />
              </div>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-3">
              <div className="space-y-1">
                <Label htmlFor="edit-user-disabled">Account Status</Label>
                <p className="text-sm text-slate-500">Disable this account to block login access.</p>
              </div>
              <Switch
                id="edit-user-disabled"
                checked={!editDisabled}
                onCheckedChange={(checked) => setEditDisabled(!checked)}
                disabled={busyUserId === selectedUser?.id || isCurrentUser(selectedUser?.id ?? "") || !canManageUser(selectedUser?.role ?? "patient")}
                aria-label="Toggle account status"
              />
            </div>
            {isCurrentUser(selectedUser?.id ?? "") ? (
              <p className="text-sm text-amber-700">You cannot disable your own account.</p>
            ) : null}
            {!isBranchLocked ? (
              <div className="grid gap-2">
              <Label htmlFor="edit-user-branch">Branch (optional)</Label>
              <select
                id="edit-user-branch"
                value={editBranchId}
                onChange={(e) => setEditBranchId(e.target.value)}
                className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="">Unassigned</option>
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </select>
              </div>
            ) : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={closeEdit} disabled={busyUserId === selectedUser?.id}>
              Cancel
            </Button>
            <Button type="button" onClick={saveEdit} disabled={busyUserId === selectedUser?.id}>
              {busyUserId === selectedUser?.id ? "Saving..." : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isDeleteOpen} onOpenChange={(open) => (!open ? closeDelete() : setIsDeleteOpen(true))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete User</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete {selectedUser ? `"${selectedUser.name}"` : "this user"}?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={closeDelete} disabled={busyUserId === selectedUser?.id}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" onClick={removeUser} disabled={busyUserId === selectedUser?.id}>
              {busyUserId === selectedUser?.id ? "Deleting..." : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
