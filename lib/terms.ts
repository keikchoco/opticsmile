import { ObjectId } from "mongodb";
import { getDb } from "@/lib/db";

const TERMS_SETTINGS_KEY = "terms_and_conditions";

export const DEFAULT_TERMS_AND_CONDITIONS = `OpticSmile Terms and Conditions

By creating an account, you agree to provide accurate information and use the platform responsibly.

1. Eligibility
You confirm that you are legally allowed to use this service and that all profile and booking details are true and complete.

2. Appointments
Booking availability depends on branch, provider, and schedule constraints. Late arrivals and repeated no-shows may affect future bookings.

3. Payments
Some services may require a downpayment. Charges and final treatment costs may vary based on clinical assessment.

4. Communication
You agree to receive service-related notifications, including booking confirmations, reminders, and updates.

5. Data Handling
Your personal and medical information may be processed for scheduling, treatment coordination, billing, and compliance.

6. Acceptable Use
You agree not to submit fraudulent information, misuse the platform, or attempt unauthorized access.

7. Policy Updates
These terms may be updated. Continued use of the platform means you accept the latest version.`;

type TermsSettingRecord = {
  _id?: ObjectId;
  key: string;
  content?: string;
  updated_at?: string;
  updated_by?: string;
};

export async function getTermsAndConditions() {
  const db = await getDb();
  const row = await db.collection("settings").findOne({ key: TERMS_SETTINGS_KEY }) as TermsSettingRecord | null;

  const content = String(row?.content ?? "").trim() || DEFAULT_TERMS_AND_CONDITIONS;
  const updatedAt = row?.updated_at ? String(row.updated_at) : null;

  return {
    content,
    updatedAt,
  };
}

export async function saveTermsAndConditions(input: {
  content: string;
  updatedBy: string;
}) {
  const db = await getDb();
  const now = new Date().toISOString();

  await db.collection("settings").updateOne(
    { key: TERMS_SETTINGS_KEY },
    {
      $set: {
        key: TERMS_SETTINGS_KEY,
        content: input.content,
        updated_at: now,
        updated_by: input.updatedBy,
      },
    },
    { upsert: true },
  );

  return {
    content: input.content,
    updatedAt: now,
  };
}
