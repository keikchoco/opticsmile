"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

type ProfileResponse = {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: string;
  branchId: string | null;
  branchName: string | null;
};

type FormState = {
  name: string;
  email: string;
  phone: string;
  password: string;
};

const initialForm: FormState = {
  name: "",
  email: "",
  phone: "",
  password: "",
};

export default function DashboardProfilePage() {
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [form, setForm] = useState<FormState>(initialForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadProfile() {
      setLoading(true);
      try {
        const response = await fetch("/api/profile", { cache: "no-store" });
        const body = (await response.json().catch(() => null)) as
          | (Partial<ProfileResponse> & { error?: string })
          | null;

        if (!response.ok) {
          throw new Error(body?.error || "Unable to load profile.");
        }

        if (cancelled) {
          return;
        }

        const loaded: ProfileResponse = {
          id: String(body?.id ?? ""),
          name: String(body?.name ?? ""),
          email: String(body?.email ?? ""),
          phone: String(body?.phone ?? ""),
          role: String(body?.role ?? ""),
          branchId: typeof body?.branchId === "string" ? body.branchId : null,
          branchName: typeof body?.branchName === "string" ? body.branchName : null,
        };

        setProfile(loaded);
        setForm({
          name: loaded.name,
          email: loaded.email,
          phone: loaded.phone,
          password: "",
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unable to load profile.";
        toast.error(message);
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadProfile();
    return () => {
      cancelled = true;
    };
  }, []);

  const branchLabel = useMemo(() => {
    if (!profile?.branchId) {
      return "Not assigned";
    }
    return profile.branchName || profile.branchId;
  }, [profile?.branchId, profile?.branchName]);

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (!form.name.trim()) {
      toast.error("Name is required.");
      return;
    }

    if (form.password && form.password.length < 8) {
      toast.error("Password must be at least 8 characters.");
      return;
    }

    setSaving(true);
    try {
      const response = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name.trim(),
          phone: form.phone.trim(),
          password: form.password,
        }),
      });

      const body = (await response.json().catch(() => null)) as
        | { ok?: boolean; error?: string }
        | null;

      if (!response.ok) {
        throw new Error(body?.error || "Unable to update profile.");
      }

      setProfile((prev) =>
        prev
          ? {
              ...prev,
              name: form.name.trim(),
              phone: form.phone.trim(),
            }
          : prev,
      );
      setForm((prev) => ({ ...prev, password: "" }));
      toast.success("Profile updated.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to update profile.";
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <section className="rounded-3xl border border-[#cfe4ff] bg-[radial-gradient(circle_at_15%_20%,#ffffff_0%,#eaf4ff_55%,#d8eaff_100%)] p-6 shadow-sm sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#2f5f95]">Account</p>
        <h1 className="mt-3 text-3xl font-semibold text-[#123e70] sm:text-4xl">Edit Profile</h1>
        <p className="mt-2 text-sm text-[#4b6f94] sm:text-base">
          Update your personal information for your dashboard account.
        </p>
      </section>

      <section className="rounded-2xl border border-[#e7eef8] bg-white p-6 shadow-sm">
        {loading ? (
          <p className="text-sm text-[#6f84a0]">Loading profile...</p>
        ) : (
          <form className="space-y-5" onSubmit={onSubmit}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="name">Full Name</Label>
                <Input
                  id="name"
                  value={form.name}
                  onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="Your full name"
                  autoComplete="name"
                />
              </div>

              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  value={form.email}
                  disabled
                  readOnly
                  placeholder="you@example.com"
                  autoComplete="email"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="phone">Phone</Label>
                <Input
                  id="phone"
                  value={form.phone}
                  onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))}
                  placeholder="09xxxxxxxxx"
                  autoComplete="tel"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="role">Role</Label>
                <Input id="role" value={profile?.role ?? ""} disabled readOnly className="capitalize"/>
              </div>

              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="branch">Branch</Label>
                <Input id="branch" value={branchLabel} disabled readOnly />
              </div>

              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="password">New Password (optional)</Label>
                <Input
                  id="password"
                  type="password"
                  value={form.password}
                  onChange={(e) => setForm((prev) => ({ ...prev, password: e.target.value }))}
                  placeholder="Leave blank to keep current password"
                  autoComplete="new-password"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <Button type="submit" disabled={saving}>
                {saving ? "Saving..." : "Save changes"}
              </Button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
