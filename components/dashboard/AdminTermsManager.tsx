"use client";

import { useState } from "react";
import { toast } from "sonner";

type Props = {
  initialContent: string;
  initialUpdatedAt: string | null;
};

export default function AdminTermsManager({ initialContent, initialUpdatedAt }: Props) {
  const [content, setContent] = useState(initialContent);
  const [updatedAt, setUpdatedAt] = useState(initialUpdatedAt);
  const [isSaving, setIsSaving] = useState(false);

  const save = async () => {
    const trimmed = content.trim();
    if (!trimmed) {
      toast.error("Terms and Conditions cannot be empty.");
      return;
    }

    setIsSaving(true);
    try {
      const response = await fetch("/api/settings/terms", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: trimmed }),
      });

      const body = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        updatedAt?: string;
      };

      if (!response.ok) {
        throw new Error(body.error ?? "Failed to save terms and conditions.");
      }

      setContent(trimmed);
      setUpdatedAt(typeof body.updatedAt === "string" ? body.updatedAt : new Date().toISOString());
      toast.success("Terms and Conditions updated.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to save terms and conditions.";
      toast.error(message);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="terms-content" className="text-sm font-medium text-[#1d314d]">
          Terms and Conditions Content
        </label>
        <textarea
          id="terms-content"
          value={content}
          onChange={(event) => setContent(event.target.value)}
          rows={18}
          className="mt-2 w-full rounded-xl border border-[#d8e3f1] bg-white p-3 text-sm text-[#1d314d] focus:border-[#1a73e8] focus:outline-none focus:ring-2 focus:ring-[#dbe9ff]"
        />
        <p className="mt-2 text-xs text-[#6f84a0]">
          This text is shown on the registration page modal. Use plain text and line breaks to format sections.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#edf2fa] pt-4">
        <p className="text-xs text-[#6f84a0]">
          Last updated: {updatedAt ? new Date(updatedAt).toLocaleString() : "Never"}
        </p>
        <button
          type="button"
          onClick={save}
          disabled={isSaving}
          className="inline-flex h-10 items-center rounded-lg bg-[#1a73e8] px-4 text-sm font-medium text-white transition hover:bg-[#1767cf] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSaving ? "Saving..." : "Save Terms"}
        </button>
      </div>
    </div>
  );
}
