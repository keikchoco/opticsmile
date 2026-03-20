import { NextResponse } from "next/server";
import { branchesAll } from "@/lib/queries";

export async function GET() {
  const branches = await branchesAll();
  return NextResponse.json(branches);
}
