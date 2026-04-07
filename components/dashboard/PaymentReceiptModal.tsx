"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

type Props = {
  paymentId: string;
  label?: string;
  className?: string;
};

export default function PaymentReceiptModal({ paymentId, label = "View", className }: Props) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" className={className}>
          {label}
        </button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] w-[calc(100%-1rem)] max-w-5xl p-3 sm:p-4">
        <DialogHeader>
          <DialogTitle>Payment Receipt</DialogTitle>
          <DialogDescription>You can print or save this receipt from the print dialog.</DialogDescription>
        </DialogHeader>
        <div className="mt-2 h-[75vh] overflow-hidden rounded-lg border border-[#dbe8f8] bg-white">
          <iframe
            src={`/receipt/${paymentId}?embedded=1`}
            title="Payment Receipt"
            className="h-full w-full"
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
