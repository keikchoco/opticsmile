"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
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
import { toast } from "sonner";

type BranchRow = {
  id: string;
  name: string;
  address: string;
  phone: string;
};

type ServiceRow = {
  id: string;
  name: string;
  price: number;
  durationMinutes: number;
  downpaymentPercentage?: number;
  enabled: boolean;
};

type Props = {
  branches: BranchRow[];
};

async function parseJson<T>(response: Response): Promise<T> {
  const body = (await response.json().catch(() => ({}))) as T;
  return body;
}

function formatPrice(value: number) {
  return `PHP ${Number(value).toFixed(2)}`;
}

function formatDuration(value: number) {
  return `${value} min`;
}

function formatStatus(enabled: boolean) {
  return enabled ? "Enabled" : "Disabled";
}

const durationOptions = Array.from({ length: 16 }, (_, index) => (index + 1) * 30);

export default function AdminServicesManager({ branches }: Props) {
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [services, setServices] = useState<ServiceRow[]>([]);
  const [isLoadingServices, setIsLoadingServices] = useState(false);

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);

  const [selectedService, setSelectedService] = useState<ServiceRow | null>(null);

  const [newServiceName, setNewServiceName] = useState("");
  const [newServicePrice, setNewServicePrice] = useState("");
  const [newServiceDuration, setNewServiceDuration] = useState("30");
  const [newServiceDownpayment, setNewServiceDownpayment] = useState("50");

  const [editingServiceName, setEditingServiceName] = useState("");
  const [editingServicePrice, setEditingServicePrice] = useState("");
  const [editingServiceDuration, setEditingServiceDuration] = useState("30");
  const [editingServiceDownpayment, setEditingServiceDownpayment] = useState("50");
  const [editingServiceEnabled, setEditingServiceEnabled] = useState(true);

  const [busyServiceId, setBusyServiceId] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);

  const selectedBranch = useMemo(
    () => branches.find((branch) => branch.id === selectedBranchId) ?? null,
    [branches, selectedBranchId],
  );

  const loadServices = useCallback(async (branchId: string) => {
    setIsLoadingServices(true);
    try {
      const response = await fetch(`/api/services?branchId=${encodeURIComponent(branchId)}&includeDisabled=true`);
      const body = await parseJson<Array<ServiceRow> | { error?: string }>(response);

      if (!response.ok || !Array.isArray(body)) {
        const message = !Array.isArray(body) ? body.error : undefined;
        throw new Error(message ?? "Failed to load services.");
      }

      setServices(
        body
          .map((service) => ({
            id: String(service.id ?? ""),
            name: String(service.name ?? ""),
            price: Number(service.price ?? 0),
            durationMinutes: Number(service.durationMinutes ?? 30),
            downpaymentPercentage: Number(service.downpaymentPercentage ?? 50),
            enabled: service.enabled !== false,
          }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      );
    } catch (caughtError) {
      const nextError = caughtError instanceof Error ? caughtError.message : "Failed to load services.";
      toast.error(nextError);
      setServices([]);
    } finally {
      setIsLoadingServices(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedBranchId && branches.length === 1) {
      setSelectedBranchId(branches[0].id);
      return;
    }

    if (!selectedBranchId) {
      setServices([]);
      return;
    }
    void loadServices(selectedBranchId);
  }, [branches, loadServices, selectedBranchId]);

  const selectBranch = (branchId: string) => {
    setSelectedBranchId(branchId);
    setSelectedService(null);
  };

  const changeBranch = () => {
    setSelectedBranchId(null);
    setServices([]);
    setSelectedService(null);
    setIsAddOpen(false);
    setIsEditOpen(false);
    setIsDeleteOpen(false);
  };

  const openEdit = (service: ServiceRow) => {
    setSelectedService(service);
    setEditingServiceName(service.name);
    setEditingServicePrice(String(service.price));
    setEditingServiceDuration(String(service.durationMinutes || 30));
    setEditingServiceDownpayment(String(service.downpaymentPercentage ?? 50));
    setEditingServiceEnabled(service.enabled);
    setIsEditOpen(true);
  };

  const closeEdit = () => {
    setIsEditOpen(false);
    setSelectedService(null);
    setEditingServiceName("");
    setEditingServicePrice("");
    setEditingServiceDuration("30");
    setEditingServiceDownpayment("50");
    setEditingServiceEnabled(true);
  };

  const openDelete = (service: ServiceRow) => {
    setSelectedService(service);
    setIsDeleteOpen(true);
  };

  const closeDelete = () => {
    setIsDeleteOpen(false);
    setSelectedService(null);
  };

  const resetAddForm = () => {
    setNewServiceName("");
    setNewServicePrice("");
    setNewServiceDuration("30");
    setNewServiceDownpayment("50");
  };

  const addService = async () => {
    const branchId = selectedBranchId ?? "";
    const trimmedName = newServiceName.trim();
    const parsedPrice = Number(newServicePrice);
    const parsedDurationMinutes = Number(newServiceDuration);
    const parsedDownpaymentPercentage = Number(newServiceDownpayment);

    if (!branchId) {
      toast.error("Select a branch first.");
      return;
    }

    if (!trimmedName) {
      toast.error("Service name is required.");
      return;
    }

    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      toast.error("Service price must be greater than 0.");
      return;
    }

    if (!Number.isInteger(parsedDurationMinutes) || parsedDurationMinutes <= 0 || parsedDurationMinutes % 30 !== 0) {
      toast.error("Procedure length must be in 30-minute intervals.");
      return;
    }

    if (!Number.isFinite(parsedDownpaymentPercentage) || parsedDownpaymentPercentage < 0 || parsedDownpaymentPercentage > 100) {
      toast.error("Downpayment percentage must be between 0 and 100.");
      return;
    }

    setIsAdding(true);
    try {
      const response = await fetch("/api/services", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          branchId,
          name: trimmedName,
          price: parsedPrice,
          durationMinutes: parsedDurationMinutes,
          downpaymentPercentage: parsedDownpaymentPercentage,
        }),
      });
      const body = await parseJson<{ ok?: boolean; id?: string; error?: string }>(response);

      if (!response.ok || !body.id) {
        throw new Error(body.error ?? "Failed to add service.");
      }

      setServices((current) =>
        [...current, {
          id: body.id as string,
          name: trimmedName,
          price: parsedPrice,
          durationMinutes: parsedDurationMinutes,
          downpaymentPercentage: parsedDownpaymentPercentage,
          enabled: true,
        }].sort((a, b) =>
          a.name.localeCompare(b.name),
        ),
      );
      resetAddForm();
      setIsAddOpen(false);
      toast.success("Service added.");
    } catch (caughtError) {
      const nextError = caughtError instanceof Error ? caughtError.message : "Failed to add service.";
      toast.error(nextError);
    } finally {
      setIsAdding(false);
    }
  };

  const saveEdit = async () => {
    const branchId = selectedBranchId ?? "";
    const serviceId = selectedService?.id ?? "";
    const trimmedName = editingServiceName.trim();
    const parsedPrice = Number(editingServicePrice);
    const parsedDurationMinutes = Number(editingServiceDuration);
    const parsedDownpaymentPercentage = Number(editingServiceDownpayment);

    if (!branchId) {
      toast.error("Select a branch first.");
      return;
    }

    if (!serviceId) {
      toast.error("No service selected.");
      return;
    }

    if (!trimmedName) {
      toast.error("Service name is required.");
      return;
    }

    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      toast.error("Service price must be greater than 0.");
      return;
    }

    if (!Number.isInteger(parsedDurationMinutes) || parsedDurationMinutes <= 0 || parsedDurationMinutes % 30 !== 0) {
      toast.error("Procedure length must be in 30-minute intervals.");
      return;
    }

    if (!Number.isFinite(parsedDownpaymentPercentage) || parsedDownpaymentPercentage < 0 || parsedDownpaymentPercentage > 100) {
      toast.error("Downpayment percentage must be between 0 and 100.");
      return;
    }

    setBusyServiceId(serviceId);
    try {
      const response = await fetch(`/api/services/${serviceId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          branchId,
          name: trimmedName,
          price: parsedPrice,
          durationMinutes: parsedDurationMinutes,
          downpaymentPercentage: parsedDownpaymentPercentage,
          enabled: editingServiceEnabled,
        }),
      });
      const body = await parseJson<{ ok?: boolean; error?: string }>(response);

      if (!response.ok || !body.ok) {
        throw new Error(body.error ?? "Failed to update service.");
      }

      setServices((current) =>
        current
          .map((service) =>
            service.id === serviceId
              ? { ...service, name: trimmedName, price: parsedPrice, durationMinutes: parsedDurationMinutes, downpaymentPercentage: parsedDownpaymentPercentage, enabled: editingServiceEnabled }
              : service,
          )
          .sort((a, b) => a.name.localeCompare(b.name)),
      );
      closeEdit();
      toast.success("Service updated.");
    } catch (caughtError) {
      const nextError = caughtError instanceof Error ? caughtError.message : "Failed to update service.";
      toast.error(nextError);
    } finally {
      setBusyServiceId(null);
    }
  };

  const toggleServiceEnabled = async (service: ServiceRow) => {
    const branchId = selectedBranchId ?? "";

    if (!branchId) {
      toast.error("Select a branch first.");
      return;
    }

    setBusyServiceId(service.id);
    try {
      const response = await fetch(`/api/services/${service.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ branchId, enabled: !service.enabled }),
      });
      const body = await parseJson<{ ok?: boolean; error?: string }>(response);

      if (!response.ok || !body.ok) {
        throw new Error(body.error ?? "Failed to update service availability.");
      }

      setServices((current) =>
        current
          .map((row) => (row.id === service.id ? { ...row, enabled: !service.enabled } : row))
          .sort((a, b) => a.name.localeCompare(b.name)),
      );
      toast.success(service.enabled ? "Service disabled." : "Service enabled.");
    } catch (caughtError) {
      const nextError = caughtError instanceof Error ? caughtError.message : "Failed to update service availability.";
      toast.error(nextError);
    } finally {
      setBusyServiceId(null);
    }
  };

  const removeService = async () => {
    const branchId = selectedBranchId ?? "";
    const service = selectedService;

    if (!branchId) {
      toast.error("Select a branch first.");
      return;
    }

    if (!service) {
      toast.error("No service selected.");
      return;
    }

    setBusyServiceId(service.id);
    try {
      const response = await fetch(
        `/api/services/${service.id}?branchId=${encodeURIComponent(branchId)}`,
        {
          method: "DELETE",
        },
      );
      const body = await parseJson<{ ok?: boolean; error?: string }>(response);

      if (!response.ok || !body.ok) {
        throw new Error(body.error ?? "Failed to delete service.");
      }

      setServices((current) => current.filter((row) => row.id !== service.id));
      closeDelete();
      toast.success("Service removed.");
    } catch (caughtError) {
      const nextError = caughtError instanceof Error ? caughtError.message : "Failed to delete service.";
      toast.error(nextError);
    } finally {
      setBusyServiceId(null);
    }
  };

  if (branches.length === 0) {
    return <p className="text-sm text-slate-600">Create a branch first before managing services.</p>;
  }

  if (!selectedBranch) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-slate-600">Select a branch first to manage services and pricing.</p>
        <div className="space-y-3 md:hidden">
          {branches.map((branch) => (
            <article key={branch.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-lg font-semibold text-slate-900">{branch.name}</p>
              <p className="mt-2 text-sm text-slate-600">{branch.address || "-"}</p>
              <p className="mt-1 text-sm text-slate-600">{branch.phone || "-"}</p>
              <Button className="mt-4 w-full" size="sm" onClick={() => selectBranch(branch.id)}>
                Manage Services
              </Button>
            </article>
          ))}
        </div>

        <div className="hidden rounded-xl bg-white shadow md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Branch</TableHead>
                <TableHead>Address</TableHead>
                <TableHead>Phone</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {branches.map((branch) => (
                <TableRow key={branch.id}>
                  <TableCell className="font-medium">{branch.name}</TableCell>
                  <TableCell>{branch.address || "-"}</TableCell>
                  <TableCell>{branch.phone || "-"}</TableCell>
                  <TableCell>
                    <div className="flex justify-end">
                      <Button size="sm" onClick={() => selectBranch(branch.id)}>
                        Manage Services
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm text-slate-500">Managing services for</p>
          <p className="text-lg font-semibold text-slate-900">{selectedBranch.name}</p>
          <p className="text-sm text-slate-500">{selectedBranch.address || "No address"}</p>
        </div>
        <Button variant="outline" onClick={changeBranch}>
          Change Branch
        </Button>
      </div>

      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogTrigger asChild>
          <Button className="w-full sm:w-auto">Add Service</Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Service</DialogTitle>
            <DialogDescription>Create a service for {selectedBranch.name}.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-2">
            <div className="grid gap-2">
              <Label htmlFor="add-service-name">Service Name</Label>
              <Input
                id="add-service-name"
                value={newServiceName}
                onChange={(event) => setNewServiceName(event.target.value)}
                placeholder="Teeth Cleaning"
                disabled={isAdding}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="add-service-price">Price</Label>
              <Input
                id="add-service-price"
                type="number"
                min="0"
                step="0.01"
                value={newServicePrice}
                onChange={(event) => setNewServicePrice(event.target.value)}
                placeholder="1500"
                disabled={isAdding}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="add-service-duration">Procedure Length</Label>
              <select
                id="add-service-duration"
                value={newServiceDuration}
                onChange={(event) => setNewServiceDuration(event.target.value)}
                className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
                disabled={isAdding}
              >
                {durationOptions.map((minutes) => (
                  <option key={minutes} value={minutes}>
                    {minutes} minutes
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="add-service-downpayment">Downpayment Required (%)</Label>
              <Input
                id="add-service-downpayment"
                type="number"
                min="0"
                max="100"
                step="1"
                value={newServiceDownpayment}
                onChange={(event) => setNewServiceDownpayment(event.target.value)}
                placeholder="50"
                disabled={isAdding}
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setIsAddOpen(false)} disabled={isAdding}>
              Cancel
            </Button>
            <Button type="button" onClick={addService} disabled={isAdding}>
              {isAdding ? "Adding..." : "Create Service"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="space-y-3 md:hidden">
        {isLoadingServices ? (
          <div className="rounded-xl border border-slate-200 bg-white p-4 text-center text-sm text-slate-500 shadow-sm">
            Loading services...
          </div>
        ) : null}

        {!isLoadingServices && services.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-4 text-center text-sm text-slate-500 shadow-sm">
            No services for this branch yet.
          </div>
        ) : null}

        {!isLoadingServices
          ? services.map((service) => {
              const isBusy = busyServiceId === service.id;
              return (
                <article key={service.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <p className="text-lg font-semibold text-slate-900">{service.name}</p>
                  <div className="mt-2 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs uppercase tracking-wide text-slate-500">Status</p>
                      <p className="text-sm text-slate-600">{formatStatus(service.enabled)}</p>
                    </div>
                    <Switch
                      checked={service.enabled}
                      onCheckedChange={() => toggleServiceEnabled(service)}
                      disabled={isBusy}
                      aria-label={`${service.enabled ? "Disable" : "Enable"} ${service.name}`}
                    />
                  </div>
                  <p className="mt-1 text-sm text-slate-600">{formatPrice(service.price)}</p>
                  <p className="mt-1 text-sm text-slate-600">{formatDuration(service.durationMinutes)}</p>
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <Button variant="outline" size="sm" onClick={() => openEdit(service)} disabled={isBusy}>
                      Edit
                    </Button>
                    <Button variant="destructive" size="sm" onClick={() => openDelete(service)} disabled={isBusy}>
                      Delete
                    </Button>
                  </div>
                </article>
              );
            })
          : null}
      </div>

      <div className="hidden rounded-xl bg-white shadow md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Service</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Price</TableHead>
              <TableHead>Length</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoadingServices ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-slate-500">
                  Loading services...
                </TableCell>
              </TableRow>
            ) : null}

            {!isLoadingServices && services.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-slate-500">
                  No services for this branch yet.
                </TableCell>
              </TableRow>
            ) : null}

            {!isLoadingServices
              ? services.map((service) => {
                  const isBusy = busyServiceId === service.id;
                  return (
                    <TableRow key={service.id}>
                      <TableCell className="font-medium">{service.name}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <Switch
                            checked={service.enabled}
                            onCheckedChange={() => toggleServiceEnabled(service)}
                            disabled={isBusy}
                            aria-label={`${service.enabled ? "Disable" : "Enable"} ${service.name}`}
                          />
                          <span className="text-sm text-slate-600">{formatStatus(service.enabled)}</span>
                        </div>
                      </TableCell>
                      <TableCell>{formatPrice(service.price)}</TableCell>
                      <TableCell>{formatDuration(service.durationMinutes)}</TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-2">
                          <Button variant="outline" size="sm" onClick={() => openEdit(service)} disabled={isBusy}>
                            Edit
                          </Button>
                          <Button variant="destructive" size="sm" onClick={() => openDelete(service)} disabled={isBusy}>
                            Delete
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              : null}
          </TableBody>
        </Table>
      </div>

      <Dialog open={isEditOpen} onOpenChange={(open) => (!open ? closeEdit() : setIsEditOpen(true))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Service</DialogTitle>
            <DialogDescription>Update service details and pricing.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-2">
            <div className="grid gap-2">
              <Label htmlFor="edit-service-name">Service Name</Label>
              <Input
                id="edit-service-name"
                value={editingServiceName}
                onChange={(event) => setEditingServiceName(event.target.value)}
                disabled={busyServiceId === selectedService?.id}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="edit-service-price">Price</Label>
              <Input
                id="edit-service-price"
                type="number"
                min="0"
                step="0.01"
                value={editingServicePrice}
                onChange={(event) => setEditingServicePrice(event.target.value)}
                disabled={busyServiceId === selectedService?.id}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="edit-service-duration">Procedure Length</Label>
              <select
                id="edit-service-duration"
                value={editingServiceDuration}
                onChange={(event) => setEditingServiceDuration(event.target.value)}
                className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
                disabled={busyServiceId === selectedService?.id}
              >
                {durationOptions.map((minutes) => (
                  <option key={minutes} value={minutes}>
                    {minutes} minutes
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="edit-service-downpayment">Downpayment Required (%)</Label>
              <Input
                id="edit-service-downpayment"
                type="number"
                min="0"
                max="100"
                step="1"
                value={editingServiceDownpayment}
                onChange={(event) => setEditingServiceDownpayment(event.target.value)}
                disabled={busyServiceId === selectedService?.id}
              />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-3">
              <div className="space-y-1">
                <Label htmlFor="edit-service-enabled">Service Status</Label>
                <p className="text-sm text-slate-500">Toggle whether this service can be booked.</p>
              </div>
              <Switch
                id="edit-service-enabled"
                checked={editingServiceEnabled}
                onCheckedChange={setEditingServiceEnabled}
                disabled={busyServiceId === selectedService?.id}
                aria-label="Toggle service availability"
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={closeEdit} disabled={busyServiceId === selectedService?.id}>
              Cancel
            </Button>
            <Button type="button" onClick={saveEdit} disabled={busyServiceId === selectedService?.id}>
              {busyServiceId === selectedService?.id ? "Saving..." : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isDeleteOpen} onOpenChange={(open) => (!open ? closeDelete() : setIsDeleteOpen(true))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Service</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete {selectedService ? `\"${selectedService.name}\"` : "this service"}?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={closeDelete}
              disabled={busyServiceId === selectedService?.id}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={removeService}
              disabled={busyServiceId === selectedService?.id}
            >
              {busyServiceId === selectedService?.id ? "Deleting..." : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
