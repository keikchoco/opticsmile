import { NextResponse } from "next/server";
import { allDentists, dentistsByBranch } from "@/lib/queries";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const branchParam = searchParams.get("branch")?.trim() ?? "";

  if (!branchParam) {
    const dentists = await allDentists();
    return NextResponse.json(dentists);
  }

  const dentists = await dentistsByBranch(branchParam);
  return NextResponse.json(dentists);
}
