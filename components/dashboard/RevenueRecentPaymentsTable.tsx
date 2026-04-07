"use client";

import { Eye } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import PaymentReceiptModal from "@/components/dashboard/PaymentReceiptModal";

type RevenuePaymentRow = {
  id: string;
  amount: number;
  status: string;
  createdAt: string;
  paidAt: string | null;
  patientName: string | null;
  appointmentDate: string | null;
  bookedForName: string | null;
  provider: string;
  providerReference: string;
  note: string;
  discountType: "percent" | "flat" | null;
  discountValue: number;
  discountAmount: number;
  discountReason: string;
};

type Props = {
  payments: RevenuePaymentRow[];
};

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    maximumFractionDigits: 2,
  }).format(value);
}

function formatDiscount(row: RevenuePaymentRow) {
  if (!row.discountType || row.discountValue <= 0) {
    return "-";
  }

  if (row.discountType === "percent") {
    return `${row.discountValue}%`;
  }

  return formatCurrency(row.discountValue);
}

function providerLabel(provider: string) {
  if (!provider) {
    return "Unknown";
  }

  if (provider === "onsite") {
    return "Onsite";
  }

  if (provider === "maya") {
    return "Maya";
  }

  return provider.charAt(0).toUpperCase() + provider.slice(1);
}

function formatDate(value: string | null, withTime = false) {
  if (!value) {
    return "-";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  if (withTime) {
    return date.toLocaleString();
  }

  return date.toLocaleDateString();
}

function PaymentDetailsDialog({ payment }: { payment: RevenuePaymentRow }) {
  const patientLabel = payment.patientName ?? payment.bookedForName ?? "Unknown";

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label={`View transaction details for ${patientLabel}`}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#d8e3f1] text-[#1a73e8] transition hover:bg-[#f5f8fd]"
        >
          <Eye className="h-4 w-4" />
        </button>
      </DialogTrigger>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Transaction Details</DialogTitle>
          <DialogDescription>
            {patientLabel} • {providerLabel(payment.provider)}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 text-sm text-[#445a75] sm:grid-cols-2">
          <p>
            Transaction ID: <span className="font-medium text-[#0f2544]">{payment.id}</span>
          </p>
          <p>
            Reference: <span className="font-medium text-[#0f2544]">{payment.providerReference || "-"}</span>
          </p>
          <p>
            Amount: <span className="font-medium text-[#0f2544]">{formatCurrency(payment.amount)}</span>
          </p>
          <p>
            Status: <span className="font-medium capitalize text-[#0f2544]">{payment.status}</span>
          </p>
          <p>
            Date: <span className="font-medium text-[#0f2544]">{formatDate(payment.createdAt)}</span>
          </p>
          <p>
            Paid At: <span className="font-medium text-[#0f2544]">{formatDate(payment.paidAt, true)}</span>
          </p>
          <p>
            Appointment Date: <span className="font-medium text-[#0f2544]">{formatDate(payment.appointmentDate)}</span>
          </p>
          <p>
            Booked For: <span className="font-medium text-[#0f2544]">{payment.bookedForName || "-"}</span>
          </p>
          <p>
            Discount: <span className="font-medium text-[#0f2544]">{formatDiscount(payment)}</span>
          </p>
          <p>
            Discount Amount: <span className="font-medium text-[#0f2544]">{payment.discountAmount > 0 ? formatCurrency(payment.discountAmount) : "-"}</span>
          </p>
        </div>
        <div className="rounded-lg border border-[#e3ebf7] bg-[#fbfdff] p-3 text-sm text-[#536b87]">
          <p className="font-medium text-[#0f2544]">Discount Reason</p>
          <p className="mt-1">{payment.discountReason || "-"}</p>
        </div>
        <div className="rounded-lg border border-[#e3ebf7] bg-[#fbfdff] p-3 text-sm text-[#536b87]">
          <p className="font-medium text-[#0f2544]">Notes</p>
          <p className="mt-1">{payment.note || "-"}</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function RevenueRecentPaymentsTable({ payments }: Props) {
  return (
    <>
      <div className="space-y-3 md:hidden">
        {payments.map((payment) => (
          <article key={payment.id} className="rounded-xl border border-[#edf2fa] bg-[#fbfdff] p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-base font-semibold text-[#0f2544]">{formatCurrency(payment.amount)}</p>
                <p className="mt-1 text-sm text-[#5f7390]">Patient: {payment.patientName ?? payment.bookedForName ?? "Unknown"}</p>
                <p className="mt-1 text-sm text-[#5f7390]">Provider: {providerLabel(payment.provider)}</p>
                <p className="mt-1 text-sm text-[#5f7390]">Discount: {formatDiscount(payment)}</p>
                <p className="mt-1 text-sm text-[#5f7390]">Status: {payment.status}</p>
                <p className="mt-1 text-sm text-[#5f7390]">{formatDate(payment.createdAt)}</p>
                <PaymentReceiptModal
                  paymentId={payment.id}
                  label="View Receipt"
                  className="mt-2 inline-flex rounded-md border border-[#1a73e8] px-2.5 py-1 text-xs font-medium text-[#1a73e8] transition hover:bg-blue-50"
                />
              </div>
              <PaymentDetailsDialog payment={payment} />
            </div>
          </article>
        ))}
        {payments.length === 0 ? <p className="text-sm text-[#6f84a0]">No payments in this range.</p> : null}
      </div>

      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-[#edf2fa] text-[#7b90ab]">
            <tr>
              <th className="px-3 py-2 font-medium">Patient</th>
              <th className="px-3 py-2 font-medium">Provider</th>
              <th className="px-3 py-2 font-medium">Amount</th>
              <th className="px-3 py-2 font-medium">Discount</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium">Date</th>
              <th className="px-3 py-2 font-medium">Receipt</th>
              <th className="px-3 py-2 font-medium">Action</th>
            </tr>
          </thead>
          <tbody>
            {payments.map((payment) => (
              <tr key={payment.id} className="border-b border-[#f1f5fb]">
                <td className="px-3 py-3 text-[#445a75]">{payment.patientName ?? payment.bookedForName ?? "Unknown"}</td>
                <td className="px-3 py-3 text-[#445a75]">{providerLabel(payment.provider)}</td>
                <td className="px-3 py-3 font-medium text-[#0f2544]">{formatCurrency(payment.amount)}</td>
                <td className="px-3 py-3 text-[#445a75]">{formatDiscount(payment)}</td>
                <td className="px-3 py-3 text-[#445a75]">{payment.status}</td>
                <td className="px-3 py-3 text-[#445a75]">{formatDate(payment.createdAt)}</td>
                <td className="px-3 py-3">
                  <PaymentReceiptModal
                    paymentId={payment.id}
                    label="View"
                    className="inline-flex rounded-md border border-[#1a73e8] px-2.5 py-1 text-xs font-medium text-[#1a73e8] transition hover:bg-blue-50"
                  />
                </td>
                <td className="px-3 py-3">
                  <PaymentDetailsDialog payment={payment} />
                </td>
              </tr>
            ))}
            {payments.length === 0 ? (
              <tr>
                <td className="px-3 py-4 text-[#6f84a0]" colSpan={8}>
                  No payments in this range.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </>
  );
}
