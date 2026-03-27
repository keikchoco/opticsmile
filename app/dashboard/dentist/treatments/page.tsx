import { redirect } from "next/navigation";

export default async function DentistTreatmentsPage() {
  redirect("/dashboard/dentist/patients");
}
