"use client";

import { useEffect, useMemo, useState } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDownpaymentSummary } from "@/lib/downpayment";
import PaymentReceiptModal from "@/components/dashboard/PaymentReceiptModal";

type PaymentRow = {
  id: string;
  appointment_date: string;
  paid_at: string;
  booked_for_name: string;
  service_name: string;
  provider?: string;
  discount_type?: string | null;
  discount_value?: number;
  discount_reason?: string;
  discount_amount?: number;
  amount: number;
  status: string;
};

type PayableAppointment = {
  id: string;
  appointment_date: string;
  booking_hold_expires_at?: string;
  status: string;
  service_name: string;
  service_price: number;
  original_service_price?: number;
  discount_type?: "percent" | "flat" | null;
  discount_value?: number;
  discount_amount?: number;
  discount_reason?: string;
  downpaymentType: "percent" | "flat";
  downpaymentValue: number;
  paid_amount: number;
  outstanding_amount: number;
  required_downpayment: number;
  amount_still_due: number;
};

type Props = {
  balance: number;
  payments: PaymentRow[];
  payableAppointments: PayableAppointment[];
  initialAppointmentId?: string | null;
  paymentResult: "success" | "failure" | "cancelled" | null;
};

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    maximumFractionDigits: 2,
  }).format(value);
}

function formatAppointmentDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatPaidAtDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function getRemainingMs(expiresAtRaw: string | undefined, nowMs: number) {
  if (!expiresAtRaw) {
    return null;
  }

  const parsed = new Date(expiresAtRaw);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  return Math.max(0, parsed.getTime() - nowMs);
}

function formatRemaining(ms: number | null) {
  if (ms === null) {
    return "--";
  }

  if (ms <= 0) {
    return "Expired";
  }

  const totalSeconds = Math.ceil(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function PatientBillingManager({
  balance,
  payments,
  payableAppointments,
  initialAppointmentId,
  paymentResult,
}: Props) {
  const sortedPayments = useMemo(
    () =>
      [...payments].sort((a, b) => {
        const left = new Date(a.paid_at || a.appointment_date).getTime();
        const right = new Date(b.paid_at || b.appointment_date).getTime();
        return right - left;
      }),
    [payments],
  );

  const [selectedAppointmentId, setSelectedAppointmentId] = useState(() => {
    if (initialAppointmentId && payableAppointments.some((entry) => entry.id === initialAppointmentId)) {
      return initialAppointmentId;
    }
    return payableAppointments[0]?.id ?? "";
  });
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);

    return () => window.clearInterval(timer);
  }, []);

  const selectedAppointment = useMemo(
    () => payableAppointments.find((entry) => entry.id === selectedAppointmentId) ?? null,
    [payableAppointments, selectedAppointmentId],
  );

  const selectedRemainingMs = useMemo(
    () => getRemainingMs(selectedAppointment?.booking_hold_expires_at, nowMs),
    [selectedAppointment?.booking_hold_expires_at, nowMs],
  );

  async function onPayNow() {
    if (!selectedAppointmentId) {
      setMessage("Please select an appointment to pay.");
      return;
    }

    setSubmitting(true);
    setMessage("");

    try {
      const response = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appointmentId: selectedAppointmentId,
        }),
      });

      const payload = (await response.json().catch(() => null)) as
        | { redirectUrl?: string; error?: string }
        | null;

      if (!response.ok) {
        setMessage(payload?.error ?? "Unable to initialize payment.");
        return;
      }

      if (!payload?.redirectUrl) {
        setMessage("Payment initialized but no checkout URL was returned.");
        return;
      }

      window.location.href = payload.redirectUrl;
    } catch {
      setMessage("Unable to start payment checkout.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[#dbe8f8] bg-white p-5 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.15em] text-[#5077a1]">Billing</p>
        <h1 className="mt-2 text-2xl font-semibold text-[#123e70]">My Billing</h1>
        <p className="mt-1 text-sm text-[#607794]">Current balance: {formatCurrency(balance)}</p>
        <p className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Booking policy: unpaid appointment downpayments are forfeited after 15 minutes from booking.
        </p>
      </section>

      {paymentResult ? (
        <section className="rounded-xl border border-[#dbe8f8] bg-white p-4 shadow-sm">
          <p className="text-sm font-medium text-slate-800">
            {paymentResult === "success"
              ? "Payment succeeded. Your balance will refresh shortly."
              : paymentResult === "failure"
                ? "Payment failed. You can try again anytime."
                : "Payment was cancelled."}
          </p>
        </section>
      ) : null}

      <section className="rounded-xl border border-[#e7eef8] bg-white shadow-sm overflow-hidden">
        <div className="border-b border-[#e7eef8] p-5">
          <p className="text-sm font-semibold text-[#123e70]">Unpaid Appointments</p>
        </div>
        {payableAppointments.length === 0 ? (
          <div className="p-5 text-sm text-slate-500">No unpaid appointments available.</div>
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow className="bg-slate-50">
                  <TableHead>Date</TableHead>
                  <TableHead>Service</TableHead>
                  <TableHead className="text-center">Time Left</TableHead>
                  <TableHead className="text-right">Service Price</TableHead>
                  <TableHead className="text-right">Downpayment %</TableHead>
                  <TableHead className="text-right">Required</TableHead>
                  <TableHead className="text-right">Paid</TableHead>
                  <TableHead className="text-right">Still Due</TableHead>
                  <TableHead className="text-center">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payableAppointments.map((item) => {
                  const isSelected = selectedAppointmentId === item.id;
                  const remainingMs = getRemainingMs(item.booking_hold_expires_at, nowMs);
                  const expired = remainingMs !== null && remainingMs <= 0;
                  return (
                    <TableRow
                      key={item.id}
                      className={isSelected ? "bg-blue-50" : ""}
                    >
                      <TableCell className="font-medium text-slate-900">
                        {formatAppointmentDate(item.appointment_date)}
                      </TableCell>
                      <TableCell className="text-slate-700">
                        <div className="space-y-1">
                          <p>{item.service_name}</p>
                          {Number(item.discount_amount ?? 0) > 0 ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-indigo-700">
                                Discount Applied
                              </span>
                              {item.discount_reason ? (
                                <span className="text-xs text-slate-500">{item.discount_reason}</span>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="text-center">
                        <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                          expired
                            ? "bg-rose-100 text-rose-700"
                            : "bg-amber-100 text-amber-700"
                        }`}>
                          {formatRemaining(remainingMs)}
                        </span>
                      </TableCell>
                      <TableCell className="text-right text-slate-700">
                        {formatCurrency(item.service_price)}
                      </TableCell>
                      <TableCell className="text-right text-slate-700">
                        {formatDownpaymentSummary({ type: item.downpaymentType, value: item.downpaymentValue })}
                      </TableCell>
                      <TableCell className="text-right font-medium text-slate-900">
                        {formatCurrency(item.required_downpayment)}
                      </TableCell>
                      <TableCell className="text-right text-slate-700">
                        {formatCurrency(item.paid_amount)}
                      </TableCell>
                      <TableCell className="text-right font-semibold text-[#123e70]">
                        {formatCurrency(item.amount_still_due)}
                      </TableCell>
                      <TableCell className="text-center">
                        <button
                          type="button"
                          onClick={() => setSelectedAppointmentId(item.id)}
                          className={`rounded px-3 py-1.5 text-xs font-medium transition ${
                            isSelected
                              ? "bg-[#1a73e8] text-white"
                              : "border border-[#1a73e8] text-[#1a73e8] hover:bg-blue-50"
                          }`}
                        >
                          {isSelected ? "Selected" : "Select"}
                        </button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>

            {selectedAppointment ? (
              <div className="border-t border-[#e7eef8] p-5 space-y-3">
                <div className="rounded-lg border border-[#e4edf8] bg-[#f8fbff] p-3 text-sm text-[#4d6686]">
                  <p>Service: <span className="font-medium text-[#123e70]">{selectedAppointment.service_name}</span></p>
                  {Number(selectedAppointment.discount_amount ?? 0) > 0 ? (
                    <>
                      <p>Original Price: <span className="font-medium text-[#123e70]">{formatCurrency(Number(selectedAppointment.original_service_price ?? selectedAppointment.service_price))}</span></p>
                      <p>
                        Discount: <span className="font-medium text-[#123e70]">-{formatCurrency(Number(selectedAppointment.discount_amount ?? 0))}</span>
                        {selectedAppointment.discount_reason ? (
                          <span className="text-slate-600"> ({selectedAppointment.discount_reason})</span>
                        ) : null}
                      </p>
                    </>
                  ) : null}
                  <p>
                    Downpayment Required: <span className="font-medium text-[#123e70]">{formatDownpaymentSummary({ type: selectedAppointment.downpaymentType, value: selectedAppointment.downpaymentValue })} ({formatCurrency(selectedAppointment.required_downpayment)})</span>
                  </p>
                  <p>Paid: {formatCurrency(selectedAppointment.paid_amount)}</p>
                  <p>Still Due: <span className="font-medium text-[#123e70]">{formatCurrency(selectedAppointment.amount_still_due)}</span></p>
                  <p>
                    Time Remaining: <span className="font-medium text-[#123e70]">{formatRemaining(selectedRemainingMs)}</span>
                  </p>
                </div>

                <div className="rounded-md border border-[#dbe8f8] bg-[#f4f9ff] px-3 py-2 text-sm text-[#35608f]">
                  Payment method: Downpayment only ({formatDownpaymentSummary({ type: selectedAppointment.downpaymentType, value: selectedAppointment.downpaymentValue })})
                </div>

                <button
                  type="button"
                  onClick={onPayNow}
                  disabled={submitting || !selectedAppointmentId || (selectedRemainingMs !== null && selectedRemainingMs <= 0)}
                  className="rounded-lg bg-[#1a73e8] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#1666cd] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {selectedRemainingMs !== null && selectedRemainingMs <= 0
                    ? "Payment Window Expired"
                    : submitting
                      ? "Processing..."
                      : "Pay with Maya"}
                </button>

                {message ? <p className="text-sm text-rose-600">{message}</p> : null}
              </div>
            ) : null}
          </>
        )}
      </section>

      <section className="rounded-xl border border-[#e7eef8] bg-white shadow-sm overflow-hidden">
        <div className="border-b border-[#e7eef8] p-5">
          <p className="text-sm font-semibold text-[#123e70]">Payment History</p>
        </div>
        {payments.length === 0 ? (
          <div className="p-5 text-sm text-slate-500">No billing records yet.</div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50">
                <TableHead>Appointment Date & Time</TableHead>
                <TableHead>Paid At</TableHead>
                <TableHead>Service</TableHead>
                <TableHead>Booked For</TableHead>
                <TableHead>Provider</TableHead>
                <TableHead>Discount</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-center">Receipt</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sortedPayments.map((payment) => (
                <TableRow key={payment.id}>
                  <TableCell className="font-medium text-slate-900">
                    {formatAppointmentDate(payment.appointment_date)}
                  </TableCell>
                  <TableCell className="font-medium text-slate-900">
                    {formatPaidAtDate(payment.paid_at || payment.appointment_date)}
                  </TableCell>
                  <TableCell className="text-slate-700">
                    {payment.service_name || "Dental Service"}
                  </TableCell>
                  <TableCell className="text-slate-700">
                    {payment.booked_for_name || "Self"}
                  </TableCell>
                  <TableCell>
                    <span className={`inline-block rounded-full px-2 py-1 text-xs font-medium capitalize ${
                      payment.provider?.toLowerCase() === "onsite"
                        ? "bg-blue-100 text-blue-700"
                        : payment.provider?.toLowerCase() === "maya"
                          ? "bg-violet-100 text-violet-700"
                          : "bg-slate-100 text-slate-700"
                    }`}>
                      {payment.provider || "unknown"}
                    </span>
                  </TableCell>
                  <TableCell className="text-slate-700">
                    {Number(payment.discount_amount ?? 0) > 0 ? (
                      <div className="space-y-1">
                        <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-indigo-700">
                          Discount Applied
                        </span>
                        <p className="text-xs text-slate-600">
                          -{formatCurrency(Number(payment.discount_amount ?? 0))}
                          {payment.discount_reason ? ` (${payment.discount_reason})` : ""}
                        </p>
                      </div>
                    ) : (
                      "-"
                    )}
                  </TableCell>
                  <TableCell className="text-right font-medium text-slate-900">
                    {formatCurrency(Number(payment.amount))}
                  </TableCell>
                  <TableCell>
                    <span className={`inline-block rounded-full px-2 py-1 text-xs font-medium capitalize ${
                      payment.status?.toLowerCase() === "paid" || payment.status?.toLowerCase() === "success"
                        ? "bg-emerald-100 text-emerald-700"
                        : payment.status?.toLowerCase() === "pending"
                          ? "bg-yellow-100 text-yellow-700"
                          : "bg-slate-100 text-slate-700"
                    }`}>
                      {payment.status}
                    </span>
                  </TableCell>
                  <TableCell className="text-center">
                    <PaymentReceiptModal
                      paymentId={payment.id}
                      label="View"
                      className="inline-flex rounded-md border border-[#1a73e8] px-2.5 py-1 text-xs font-medium text-[#1a73e8] transition hover:bg-blue-50"
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}

export default PatientBillingManager;
