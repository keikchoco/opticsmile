"use client";

import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import PaymentReceiptModal from "@/components/dashboard/PaymentReceiptModal";

type Payment = {
  id: string;
  amount: number;
  status: string;
  provider: string;
  created_at: string;
  paid_at: string | null;
};

type Props = {
  appointmentId: string;
  label?: string;
  className?: string;
};

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    maximumFractionDigits: 2,
  }).format(value);
}

function formatDate(value: string | null) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "numeric" });
}

export default function AppointmentPaymentsModal({ appointmentId, label = "View Payments", className }: Props) {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;

    setLoading(true);
    fetch(`/api/appointments/${appointmentId}/payments`)
      .then((res) => res.json())
      .then((data) => {
        if (data.payments) {
          setPayments(data.payments);
        }
      })
      .catch(() => setPayments([]))
      .finally(() => setLoading(false));
  }, [appointmentId, open]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button type="button" className={className}>
          {label}
        </button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Linked Payments</DialogTitle>
          <DialogDescription>
            Payments and receipts associated with this appointment
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="py-6 text-center text-sm text-[#6f84a0]">Loading payments...</div>
        ) : payments.length === 0 ? (
          <div className="rounded-lg border border-[#e7eef8] bg-[#f7faff] p-4 text-sm text-[#6f84a0]">
            No payments linked to this appointment yet.
          </div>
        ) : (
          <div className="space-y-2">
            {payments.map((payment) => (
              <div
                key={payment.id}
                className="flex items-center justify-between rounded-lg border border-[#e7eef8] bg-white p-3"
              >
                <div className="space-y-1">
                  <p className="font-medium text-[#123e70]">{formatCurrency(payment.amount)}</p>
                  <div className="flex gap-2 text-xs text-[#6f84a0]">
                    <span>{formatDate(payment.created_at)}</span>
                    <span className="capitalize">{payment.provider}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 font-medium capitalize ${
                        payment.status?.toLowerCase() === "paid"
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-amber-100 text-amber-700"
                      }`}
                    >
                      {payment.status}
                    </span>
                  </div>
                </div>
                <PaymentReceiptModal
                  paymentId={payment.id}
                  label="Receipt"
                  className="inline-flex rounded-md border border-[#1a73e8] px-2.5 py-1.5 text-xs font-medium text-[#1a73e8] transition hover:bg-blue-50"
                />
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
