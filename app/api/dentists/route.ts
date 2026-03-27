import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { allDentists, dentistsByBranch } from "@/lib/queries";

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const branchParam = searchParams.get("branch")?.trim() ?? "";

  if (session.role === "staff") {
    if (!session.branchId) {
      return NextResponse.json([]);
    }
    const dentists = await dentistsByBranch(session.branchId);
    return NextResponse.json(dentists);
  }

  if (!branchParam) {
    const dentists = await allDentists();
    return NextResponse.json(dentists);
  }

  const dentists = await dentistsByBranch(branchParam);
  return NextResponse.json(dentists);
}
