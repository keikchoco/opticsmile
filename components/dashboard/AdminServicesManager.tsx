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
import { ComboBox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Switch } from "@/components/ui/switch";
import { formatDownpaymentSummary } from "@/lib/downpayment";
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
  downpaymentType?: "percent" | "flat";
  downpaymentValue?: number;
  enabled: boolean;
  isPackage?: boolean;
  packageBasePrice?: number;
  priceOverridden?: boolean;
  packageItems?: Array<{ serviceId: string; intervalDays: number }>;
};

type PackageItemForm = {
  serviceId: string;
  intervalDays: string;
};

type PackageItemPayload = {
  serviceId: string;
  intervalDays: number;
};

type Props = {
  branches: BranchRow[];
  allowBranchChange?: boolean;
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

function toRelativePackageItems(items: Array<{ serviceId: string; intervalDays: number }>): PackageItemForm[] {
  return items.map((item, index) => {
    if (index === items.length - 1) {
      return { serviceId: item.serviceId, intervalDays: "" };
    }
    const nextValue = Number(items[index + 1]?.intervalDays ?? 0);
    const currentValue = Number(item.intervalDays ?? 0);
    const relativeValue = Math.max(0, nextValue - currentValue);
    return { serviceId: item.serviceId, intervalDays: String(relativeValue) };
  });
}

function buildPackageItemsPayload(items: PackageItemForm[]): PackageItemPayload[] {
  const filteredItems = items.filter((item) => item.serviceId);
  if (filteredItems.length < 2) {
    return [];
  }

  const result: PackageItemPayload[] = [];
  let cumulativeOffset = 0;

  for (let index = 0; index < filteredItems.length; index += 1) {
    if (index > 0) {
      const previousIntervalRaw = filteredItems[index - 1]?.intervalDays ?? "0";
      const previousInterval = Number(previousIntervalRaw);
      if (!Number.isInteger(previousInterval) || previousInterval < 0 || previousInterval > 365) {
        throw new Error("Each interval to the next session must be a whole number between 0 and 365.");
      }
      cumulativeOffset += previousInterval;
      if (cumulativeOffset > 365) {
        throw new Error("Total package schedule cannot exceed 365 days from the first session.");
      }
    }

    result.push({
      serviceId: filteredItems[index].serviceId,
      intervalDays: cumulativeOffset,
    });
  }

  return result;
}

export default function AdminServicesManager({ branches, allowBranchChange = true }: Props) {
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [services, setServices] = useState<ServiceRow[]>([]);
  const [isLoadingServices, setIsLoadingServices] = useState(false);

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isAddPackageOpen, setIsAddPackageOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);

  const [selectedService, setSelectedService] = useState<ServiceRow | null>(null);

  const [newServiceName, setNewServiceName] = useState("");
  const [newServicePrice, setNewServicePrice] = useState("");
  const [newServiceDuration, setNewServiceDuration] = useState("30");
  const [newServiceDownpaymentType, setNewServiceDownpaymentType] = useState<"percent" | "flat">("percent");
  const [newServiceDownpaymentValue, setNewServiceDownpaymentValue] = useState("50");
  const [newServiceIsPackage, setNewServiceIsPackage] = useState(false);
  const [newServicePackageItems, setNewServicePackageItems] = useState<PackageItemForm[]>([]);
  const [newServicePackageOverridePrice, setNewServicePackageOverridePrice] = useState("");

  const [editingServiceName, setEditingServiceName] = useState("");
  const [editingServicePrice, setEditingServicePrice] = useState("");
  const [editingServiceDuration, setEditingServiceDuration] = useState("30");
  const [editingServiceDownpaymentType, setEditingServiceDownpaymentType] = useState<"percent" | "flat">("percent");
  const [editingServiceDownpaymentValue, setEditingServiceDownpaymentValue] = useState("50");
  const [editingServiceEnabled, setEditingServiceEnabled] = useState(true);
  const [editingServiceIsPackage, setEditingServiceIsPackage] = useState(false);
  const [editingServicePackageItems, setEditingServicePackageItems] = useState<PackageItemForm[]>([]);
  const [editingServicePackageOverridePrice, setEditingServicePackageOverridePrice] = useState("");

  const [busyServiceId, setBusyServiceId] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);

  const selectedBranch = useMemo(
    () => branches.find((branch) => branch.id === selectedBranchId) ?? null,
    [branches, selectedBranchId],
  );

  const selectablePackageServices = useMemo(
    () => services.filter((service) => !service.isPackage),
    [services],
  );

  const newPackageBasePrice = useMemo(
    () =>
      newServicePackageItems.reduce((sum, item) => {
        const service = selectablePackageServices.find((row) => row.id === item.serviceId);
        return sum + Number(service?.price ?? 0);
      }, 0),
    [newServicePackageItems, selectablePackageServices],
  );

  const editPackageBasePrice = useMemo(
    () =>
      editingServicePackageItems.reduce((sum, item) => {
        const service = selectablePackageServices.find((row) => row.id === item.serviceId);
        return sum + Number(service?.price ?? 0);
      }, 0),
    [editingServicePackageItems, selectablePackageServices],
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
            downpaymentType: service.downpaymentType === "flat" ? "flat" : "percent",
            downpaymentValue: Number(service.downpaymentValue ?? 50),
            enabled: service.enabled !== false,
            isPackage: service.isPackage === true,
            packageBasePrice: Number(service.packageBasePrice ?? 0),
            priceOverridden: service.priceOverridden === true,
            packageItems: Array.isArray(service.packageItems)
              ? service.packageItems
                  .map((item) => ({
                    serviceId: String(item.serviceId ?? "").trim(),
                    intervalDays: Number(item.intervalDays ?? 0),
                  }))
                  .filter((item) => item.serviceId)
              : [],
          }) as ServiceRow)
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
    setIsAddPackageOpen(false);
    setIsEditOpen(false);
    setIsDeleteOpen(false);
  };

  const openEdit = (service: ServiceRow) => {
    setSelectedService(service);
    setEditingServiceName(service.name);
    setEditingServicePrice(String(service.price));
    setEditingServiceDuration(String(service.durationMinutes || 30));
    setEditingServiceDownpaymentType(service.downpaymentType ?? "percent");
    setEditingServiceDownpaymentValue(String(service.downpaymentValue ?? 50));
    setEditingServiceEnabled(service.enabled);
    setEditingServiceIsPackage(service.isPackage === true);
    setEditingServicePackageItems(
      Array.isArray(service.packageItems)
        ? toRelativePackageItems(service.packageItems)
        : [],
    );
    setEditingServicePackageOverridePrice(service.priceOverridden ? String(service.price) : "");
    setIsEditOpen(true);
  };

  const closeEdit = () => {
    setIsEditOpen(false);
    setSelectedService(null);
    setEditingServiceName("");
    setEditingServicePrice("");
    setEditingServiceDuration("30");
    setEditingServiceDownpaymentType("percent");
    setEditingServiceDownpaymentValue("50");
    setEditingServiceEnabled(true);
    setEditingServiceIsPackage(false);
    setEditingServicePackageItems([]);
    setEditingServicePackageOverridePrice("");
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
    setNewServiceDownpaymentType("percent");
    setNewServiceDownpaymentValue("50");
    setNewServiceIsPackage(false);
    setNewServicePackageItems([]);
    setNewServicePackageOverridePrice("");
  };

  const addNewPackageItem = () => {
    setNewServicePackageItems((current) => [...current, { serviceId: "", intervalDays: "0" }]);
  };

  const updateNewPackageItem = (index: number, key: "serviceId" | "intervalDays", value: string) => {
    setNewServicePackageItems((current) =>
      current.map((item, itemIndex) => (itemIndex === index ? { ...item, [key]: value } : item)),
    );
  };

  const removeNewPackageItem = (index: number) => {
    setNewServicePackageItems((current) => current.filter((_, itemIndex) => itemIndex !== index));
  };

  const addEditPackageItem = () => {
    setEditingServicePackageItems((current) => [...current, { serviceId: "", intervalDays: "0" }]);
  };

  const updateEditPackageItem = (index: number, key: "serviceId" | "intervalDays", value: string) => {
    setEditingServicePackageItems((current) =>
      current.map((item, itemIndex) => (itemIndex === index ? { ...item, [key]: value } : item)),
    );
  };

  const removeEditPackageItem = (index: number) => {
    setEditingServicePackageItems((current) => current.filter((_, itemIndex) => itemIndex !== index));
  };

  const addService = async () => {
    const branchId = selectedBranchId ?? "";
    const trimmedName = newServiceName.trim();
    const parsedPrice = Number(newServicePrice);
    const parsedDurationMinutes = Number(newServiceDuration);
    const parsedDownpaymentValue = Number(newServiceDownpaymentValue);
    const parsedPackageOverridePrice = Number(newServicePackageOverridePrice);
    let normalizedPackageItems: PackageItemPayload[] = [];

    if (!branchId) {
      toast.error("Select a branch first.");
      return;
    }

    if (!trimmedName) {
      toast.error("Service name is required.");
      return;
    }

    if (!newServiceIsPackage && (!Number.isFinite(parsedPrice) || parsedPrice <= 0)) {
      toast.error("Service price must be greater than 0.");
      return;
    }

    if (!Number.isInteger(parsedDurationMinutes) || parsedDurationMinutes <= 0 || parsedDurationMinutes % 30 !== 0) {
      toast.error("Procedure length must be in 30-minute intervals.");
      return;
    }

    if (!Number.isFinite(parsedDownpaymentValue) || parsedDownpaymentValue < 0) {
      toast.error("Downpayment value must be greater than or equal to 0.");
      return;
    }

    if (newServiceDownpaymentType === "percent" && parsedDownpaymentValue > 100) {
      toast.error("Downpayment percentage must be between 0 and 100.");
      return;
    }

    if (newServiceDownpaymentType === "flat" && parsedDownpaymentValue > (newServiceIsPackage ? newPackageBasePrice : parsedPrice)) {
      toast.error("Flat downpayment cannot exceed the service price.");
      return;
    }

    if (newServiceIsPackage) {
      try {
        normalizedPackageItems = buildPackageItemsPayload(newServicePackageItems);
      } catch (caughtError) {
        const message = caughtError instanceof Error ? caughtError.message : "Invalid package interval configuration.";
        toast.error(message);
        return;
      }

      if (normalizedPackageItems.length < 2) {
        toast.error("Package must include at least 2 services.");
        return;
      }
    }

    if (newServiceIsPackage && newServicePackageOverridePrice.trim()) {
      if (!Number.isFinite(parsedPackageOverridePrice) || parsedPackageOverridePrice <= 0) {
        toast.error("Package price override must be greater than 0.");
        return;
      }
    }

    setIsAdding(true);
    try {
      const response = await fetch("/api/services", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          branchId,
          name: trimmedName,
          price: newServiceIsPackage ? newPackageBasePrice : parsedPrice,
          durationMinutes: parsedDurationMinutes,
          downpaymentType: newServiceDownpaymentType,
          downpaymentValue: parsedDownpaymentValue,
          isPackage: newServiceIsPackage,
          packageItems: newServiceIsPackage ? normalizedPackageItems : [],
          packagePriceOverride:
            newServiceIsPackage && newServicePackageOverridePrice.trim() ? parsedPackageOverridePrice : null,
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
          price:
            newServiceIsPackage && newServicePackageOverridePrice.trim()
              ? parsedPackageOverridePrice
              : newServiceIsPackage
                ? newPackageBasePrice
                : parsedPrice,
          durationMinutes: parsedDurationMinutes,
          downpaymentType: newServiceDownpaymentType,
          downpaymentValue: parsedDownpaymentValue,
          enabled: true,
          isPackage: newServiceIsPackage,
          packageBasePrice: newServiceIsPackage ? newPackageBasePrice : 0,
          priceOverridden: newServiceIsPackage ? Boolean(newServicePackageOverridePrice.trim()) : false,
          packageItems: newServiceIsPackage ? normalizedPackageItems : [],
        }].sort((a, b) =>
          a.name.localeCompare(b.name),
        ),
      );
      resetAddForm();
      setIsAddOpen(false);
      setIsAddPackageOpen(false);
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
    const parsedDownpaymentValue = Number(editingServiceDownpaymentValue);
    const parsedPackageOverridePrice = Number(editingServicePackageOverridePrice);
    let normalizedPackageItems: PackageItemPayload[] = [];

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

    if (!editingServiceIsPackage && (!Number.isFinite(parsedPrice) || parsedPrice <= 0)) {
      toast.error("Service price must be greater than 0.");
      return;
    }

    if (!Number.isInteger(parsedDurationMinutes) || parsedDurationMinutes <= 0 || parsedDurationMinutes % 30 !== 0) {
      toast.error("Procedure length must be in 30-minute intervals.");
      return;
    }

    if (!Number.isFinite(parsedDownpaymentValue) || parsedDownpaymentValue < 0) {
      toast.error("Downpayment value must be greater than or equal to 0.");
      return;
    }

    if (editingServiceDownpaymentType === "percent" && parsedDownpaymentValue > 100) {
      toast.error("Downpayment percentage must be between 0 and 100.");
      return;
    }

    if (editingServiceDownpaymentType === "flat" && parsedDownpaymentValue > (editingServiceIsPackage ? editPackageBasePrice : parsedPrice)) {
      toast.error("Flat downpayment cannot exceed the service price.");
      return;
    }

    if (editingServiceIsPackage) {
      try {
        normalizedPackageItems = buildPackageItemsPayload(editingServicePackageItems);
      } catch (caughtError) {
        const message = caughtError instanceof Error ? caughtError.message : "Invalid package interval configuration.";
        toast.error(message);
        return;
      }

      if (normalizedPackageItems.length < 2) {
        toast.error("Package must include at least 2 services.");
        return;
      }
    }

    if (editingServiceIsPackage && editingServicePackageOverridePrice.trim()) {
      if (!Number.isFinite(parsedPackageOverridePrice) || parsedPackageOverridePrice <= 0) {
        toast.error("Package price override must be greater than 0.");
        return;
      }
    }

    setBusyServiceId(serviceId);
    try {
      const response = await fetch(`/api/services/${serviceId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          branchId,
          name: trimmedName,
          price: editingServiceIsPackage ? editPackageBasePrice : parsedPrice,
          durationMinutes: parsedDurationMinutes,
          downpaymentType: editingServiceDownpaymentType,
          downpaymentValue: parsedDownpaymentValue,
          enabled: editingServiceEnabled,
          isPackage: editingServiceIsPackage,
          packageItems: editingServiceIsPackage ? normalizedPackageItems : [],
          packagePriceOverride:
            editingServiceIsPackage && editingServicePackageOverridePrice.trim() ? parsedPackageOverridePrice : null,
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
              ? {
                  ...service,
                  name: trimmedName,
                  price:
                    editingServiceIsPackage && editingServicePackageOverridePrice.trim()
                      ? parsedPackageOverridePrice
                      : editingServiceIsPackage
                        ? editPackageBasePrice
                        : parsedPrice,
                  durationMinutes: parsedDurationMinutes,
                  downpaymentType: editingServiceDownpaymentType,
                  downpaymentValue: parsedDownpaymentValue,
                  enabled: editingServiceEnabled,
                  isPackage: editingServiceIsPackage,
                  packageBasePrice: editingServiceIsPackage ? editPackageBasePrice : 0,
                  priceOverridden: editingServiceIsPackage ? Boolean(editingServicePackageOverridePrice.trim()) : false,
                  packageItems: editingServiceIsPackage ? normalizedPackageItems : [],
                }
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
        {allowBranchChange ? (
          <Button variant="outline" onClick={changeBranch}>
            Change Branch
          </Button>
        ) : null}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <Dialog
          open={isAddOpen}
          onOpenChange={(open) => {
            setIsAddOpen(open);
            if (open) {
              setNewServiceDownpaymentType("percent");
              setNewServiceDownpaymentValue("50");
              setNewServiceIsPackage(false);
              setNewServicePackageItems([]);
              setNewServicePackageOverridePrice("");
            }
          }}
        >
          <DialogTrigger asChild>
            <Button className="w-full sm:w-auto">Add Service</Button>
          </DialogTrigger>
          <DialogContent className="max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Add Service</DialogTitle>
              <DialogDescription>Create a single service for {selectedBranch.name}.</DialogDescription>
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
              <div className="grid gap-2 sm:grid-cols-[160px_1fr] sm:items-end">
                <div className="grid gap-2">
                  <Label htmlFor="add-service-downpayment-type">Downpayment Type</Label>
                  <select
                    id="add-service-downpayment-type"
                    value={newServiceDownpaymentType}
                    onChange={(event) => setNewServiceDownpaymentType(event.target.value as "percent" | "flat")}
                    className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
                    disabled={isAdding}
                  >
                    <option value="percent">Percentage</option>
                    <option value="flat">Flat Rate</option>
                  </select>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="add-service-downpayment">Downpayment Value</Label>
                  <Input
                    id="add-service-downpayment"
                    type="number"
                    min="0"
                    max={newServiceDownpaymentType === "percent" ? "100" : undefined}
                    step="0.01"
                    value={newServiceDownpaymentValue}
                    onChange={(event) => setNewServiceDownpaymentValue(event.target.value)}
                    placeholder={newServiceDownpaymentType === "percent" ? "50" : "500.00"}
                    disabled={isAdding}
                  />
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsAddOpen(false)} disabled={isAdding}>
                Cancel
              </Button>
              <Button
                type="button"
                onClick={() => {
                  setNewServiceIsPackage(false);
                  void addService();
                }}
                disabled={isAdding}
              >
                {isAdding ? "Adding..." : "Create Service"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog
          open={isAddPackageOpen}
          onOpenChange={(open) => {
            setIsAddPackageOpen(open);
            if (open) {
              setNewServiceDownpaymentType("percent");
              setNewServiceDownpaymentValue("50");
              setNewServiceIsPackage(true);
              setNewServiceDuration("30");
            }
          }}
        >
          <DialogTrigger asChild>
            <Button className="w-full sm:w-auto" variant="outline">Add Package</Button>
          </DialogTrigger>
          <DialogContent className="max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Add Package</DialogTitle>
              <DialogDescription>Create a bundled package for {selectedBranch.name}.</DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-2">
              <div className="grid gap-2">
                <Label htmlFor="add-package-name">Package Name</Label>
                <Input
                  id="add-package-name"
                  value={newServiceName}
                  onChange={(event) => setNewServiceName(event.target.value)}
                  placeholder="Orthodontic Package"
                  disabled={isAdding}
                />
              </div>
              <div className="grid gap-2 sm:grid-cols-[160px_1fr] sm:items-end">
                <div className="grid gap-2">
                  <Label htmlFor="add-package-downpayment-type">Downpayment Type</Label>
                  <select
                    id="add-package-downpayment-type"
                    value={newServiceDownpaymentType}
                    onChange={(event) => setNewServiceDownpaymentType(event.target.value as "percent" | "flat")}
                    className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
                    disabled={isAdding}
                  >
                    <option value="percent">Percentage</option>
                    <option value="flat">Flat Rate</option>
                  </select>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="add-package-downpayment">Downpayment Value</Label>
                  <Input
                    id="add-package-downpayment"
                    type="number"
                    min="0"
                    max={newServiceDownpaymentType === "percent" ? "100" : undefined}
                    step="0.01"
                    value={newServiceDownpaymentValue}
                    onChange={(event) => setNewServiceDownpaymentValue(event.target.value)}
                    placeholder={newServiceDownpaymentType === "percent" ? "50" : "500.00"}
                    disabled={isAdding}
                  />
                </div>
              </div>
              <div className="space-y-3 rounded-lg border border-slate-200 p-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-slate-700">Package Services</p>
                  <Button type="button" variant="outline" size="sm" onClick={addNewPackageItem} disabled={isAdding}>
                    Add Item
                  </Button>
                </div>
                <p className="text-xs text-slate-500">
                  Select each service in order and set days until the next session (use 0 for same day).
                </p>
                {newServicePackageItems.length === 0 ? (
                  <p className="text-xs text-slate-500">Add at least 2 services for this package.</p>
                ) : null}
                {newServicePackageItems.length > 0 ? (
                  <div className="hidden gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500 sm:grid sm:grid-cols-[1fr_140px_auto]">
                    <p>Service</p>
                    <p>Days To Next</p>
                    <p>Action</p>
                  </div>
                ) : null}
                {newServicePackageItems.map((item, index) => (
                  <div key={`new-package-item-${index}`} className="grid gap-2 sm:grid-cols-[1fr_140px_auto]">
                    <ComboBox
                      options={selectablePackageServices.map((service) => ({
                        value: service.id,
                        label: `${service.name} - ${formatPrice(service.price)}`,
                      }))}
                      value={item.serviceId}
                      onValueChange={(value) => updateNewPackageItem(index, "serviceId", value)}
                      placeholder="Select service"
                      disabled={isAdding}
                    />
                    {index < newServicePackageItems.length - 1 ? (
                      <Input
                        type="number"
                        min="0"
                        max="365"
                        step="1"
                        value={item.intervalDays}
                        onChange={(event) => updateNewPackageItem(index, "intervalDays", event.target.value)}
                        placeholder="Days to next"
                        disabled={isAdding}
                      />
                    ) : (
                      <div className="flex h-10 items-center rounded-md border border-slate-200 bg-slate-50 px-3 text-xs text-slate-500">
                        Last session
                      </div>
                    )}
                    <Button type="button" variant="destructive" size="sm" onClick={() => removeNewPackageItem(index)} disabled={isAdding}>
                      Remove
                    </Button>
                  </div>
                ))}
                <div className="space-y-1 rounded-md bg-slate-50 p-2 text-sm text-slate-700">
                  <p>Auto Total: {formatPrice(newPackageBasePrice)}</p>
                  <Label htmlFor="add-package-override" className="text-xs font-medium text-slate-600">Override Package Price (optional)</Label>
                  <Input
                    id="add-package-override"
                    type="number"
                    min="0"
                    step="0.01"
                    value={newServicePackageOverridePrice}
                    onChange={(event) => setNewServicePackageOverridePrice(event.target.value)}
                    placeholder="Leave blank to use auto total"
                    disabled={isAdding}
                  />
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsAddPackageOpen(false)} disabled={isAdding}>
                Cancel
              </Button>
              <Button
                type="button"
                onClick={() => {
                  setNewServiceIsPackage(true);
                  void addService();
                }}
                disabled={isAdding}
              >
                {isAdding ? "Adding..." : "Create Package"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {/* legacy add modal removed in favor of separate Add Service/Add Package modals */}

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
                  <p className="mt-1 text-xs font-medium uppercase tracking-wide text-slate-500">
                    {service.isPackage ? `Package (${service.packageItems?.length ?? 0} services)` : "Single Service"}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">Downpayment: {formatDownpaymentSummary({ type: service.downpaymentType ?? "percent", value: service.downpaymentValue ?? 50 })}</p>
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
                  {service.isPackage ? (
                    <p className="mt-1 text-xs text-slate-500">Auto total: {formatPrice(Number(service.packageBasePrice ?? 0))}</p>
                  ) : null}
                  <p className="mt-1 text-sm text-slate-600">{service.isPackage ? "-" : formatDuration(service.durationMinutes)}</p>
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
              <TableHead>Type</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Price</TableHead>
              <TableHead>Length</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoadingServices ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-slate-500">
                  Loading services...
                </TableCell>
              </TableRow>
            ) : null}

            {!isLoadingServices && services.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-slate-500">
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
                      <TableCell className="text-sm text-slate-600">
                        <div className="space-y-1">
                          <p>{service.isPackage ? `Package (${service.packageItems?.length ?? 0})` : "Service"}</p>
                          <p className="text-xs text-slate-500">Downpayment: {formatDownpaymentSummary({ type: service.downpaymentType ?? "percent", value: service.downpaymentValue ?? 50 })}</p>
                        </div>
                      </TableCell>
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
                      <TableCell>
                        <div className="space-y-1">
                          <p>{formatPrice(service.price)}</p>
                          {service.isPackage ? (
                            <p className="text-xs text-slate-500">Auto total: {formatPrice(Number(service.packageBasePrice ?? 0))}</p>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell>{service.isPackage ? "-" : formatDuration(service.durationMinutes)}</TableCell>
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
        <DialogContent className="max-h-[90vh] overflow-y-auto">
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
                disabled={busyServiceId === selectedService?.id || editingServiceIsPackage}
              />
              {editingServiceIsPackage ? (
                <p className="text-xs text-slate-500">Package price is auto-computed from selected services below.</p>
              ) : null}
            </div>
            {!editingServiceIsPackage ? (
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
            ) : null}
            <div className="grid gap-2 sm:grid-cols-[160px_1fr] sm:items-end">
              <div className="grid gap-2">
                <Label htmlFor="edit-service-downpayment-type">Downpayment Type</Label>
                <select
                  id="edit-service-downpayment-type"
                  value={editingServiceDownpaymentType}
                  onChange={(event) => setEditingServiceDownpaymentType(event.target.value as "percent" | "flat")}
                  className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
                  disabled={busyServiceId === selectedService?.id}
                >
                  <option value="percent">Percentage</option>
                  <option value="flat">Flat Rate</option>
                </select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="edit-service-downpayment">Downpayment Value</Label>
                <Input
                  id="edit-service-downpayment"
                  type="number"
                  min="0"
                  max={editingServiceDownpaymentType === "percent" ? "100" : undefined}
                  step="0.01"
                  value={editingServiceDownpaymentValue}
                  onChange={(event) => setEditingServiceDownpaymentValue(event.target.value)}
                  disabled={busyServiceId === selectedService?.id}
                />
              </div>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-3">
              <div className="space-y-1">
                <Label htmlFor="edit-service-package">Service Type: Package</Label>
                <p className="text-sm text-slate-500">Bundle multiple services with interval days.</p>
              </div>
              <Switch
                id="edit-service-package"
                checked={editingServiceIsPackage}
                onCheckedChange={(checked) => {
                  setEditingServiceIsPackage(checked);
                  if (!checked) {
                    setEditingServicePackageItems([]);
                    setEditingServicePackageOverridePrice("");
                  }
                }}
                disabled={busyServiceId === selectedService?.id}
              />
            </div>
            {editingServiceIsPackage ? (
              <div className="space-y-3 rounded-lg border border-slate-200 p-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-slate-700">Package Services</p>
                  <Button type="button" variant="outline" size="sm" onClick={addEditPackageItem} disabled={busyServiceId === selectedService?.id}>
                    Add Item
                  </Button>
                </div>
                <p className="text-xs text-slate-500">
                  Select each service in order and set days until the next session (use 0 for same day).
                </p>
                {editingServicePackageItems.length === 0 ? (
                  <p className="text-xs text-slate-500">Add at least 2 services for this package.</p>
                ) : null}
                {editingServicePackageItems.length > 0 ? (
                  <div className="hidden gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500 sm:grid sm:grid-cols-[1fr_140px_auto]">
                    <p>Service</p>
                    <p>Days To Next</p>
                    <p>Action</p>
                  </div>
                ) : null}
                {editingServicePackageItems.map((item, index) => (
                  <div key={`edit-package-item-${index}`} className="grid gap-2 sm:grid-cols-[1fr_140px_auto]">
                    <ComboBox
                      options={selectablePackageServices
                        .filter((service) => service.id !== selectedService?.id)
                        .map((service) => ({
                          value: service.id,
                          label: `${service.name} - ${formatPrice(service.price)}`,
                        }))}
                      value={item.serviceId}
                      onValueChange={(value) => updateEditPackageItem(index, "serviceId", value)}
                      placeholder="Select service"
                      disabled={busyServiceId === selectedService?.id}
                    />
                    {index < editingServicePackageItems.length - 1 ? (
                      <Input
                        type="number"
                        min="0"
                        max="365"
                        step="1"
                        value={item.intervalDays}
                        onChange={(event) => updateEditPackageItem(index, "intervalDays", event.target.value)}
                        placeholder="Days to next"
                        disabled={busyServiceId === selectedService?.id}
                      />
                    ) : (
                      <div className="flex h-10 items-center rounded-md border border-slate-200 bg-slate-50 px-3 text-xs text-slate-500">
                        Last session
                      </div>
                    )}
                    <Button type="button" variant="destructive" size="sm" onClick={() => removeEditPackageItem(index)} disabled={busyServiceId === selectedService?.id}>
                      Remove
                    </Button>
                  </div>
                ))}
                <div className="space-y-1 rounded-md bg-slate-50 p-2 text-sm text-slate-700">
                  <p>Auto Total: {formatPrice(editPackageBasePrice)}</p>
                  <Label htmlFor="edit-package-override" className="text-xs font-medium text-slate-600">Override Package Price (optional)</Label>
                  <Input
                    id="edit-package-override"
                    type="number"
                    min="0"
                    step="0.01"
                    value={editingServicePackageOverridePrice}
                    onChange={(event) => setEditingServicePackageOverridePrice(event.target.value)}
                    placeholder="Leave blank to use auto total"
                    disabled={busyServiceId === selectedService?.id}
                  />
                </div>
              </div>
            ) : null}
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
        <DialogContent className="max-h-[90vh] overflow-y-auto">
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
