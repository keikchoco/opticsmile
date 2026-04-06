import { getSessionOrRedirect } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { ObjectId } from "mongodb";
import { branchesAll } from "@/lib/queries";
import type { Role } from "@/lib/types";
import AdminUsersManager from "@/components/dashboard/AdminUsersManager";

type UserRow = {
  id: string;
  name: string;
  email: string;
  role: Role;
  phone: string;
  branchId: string | null;
  disabled: boolean;
};

export default async function AdminUsersPage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "admin") {
    return <p className="text-red-600">Forbidden</p>;
  }

  const db = await getDb();
  const [userDocs, branches] = await Promise.all([
    db
      .collection("users")
      .find({ deleted_at: { $exists: false } })
      .sort({ _id: -1 })
      .limit(200)
      .toArray(),
    branchesAll(),
  ]);

  const users: UserRow[] = userDocs.map((user) => ({
    id: user._id.toHexString(),
    name: String(user.name ?? ""),
    email: String(user.email ?? ""),
    role: (String(user.role ?? "patient") as Role),
    phone: String(user.phone ?? ""),
    branchId: user.branch_id instanceof ObjectId ? user.branch_id.toHexString() : null,
    disabled: user.disabled === true,
  }));

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-semibold text-[#152a49] sm:text-4xl">Users</h1>
        <p className="mt-2 text-sm text-[#6f84a0] sm:text-base">
          Create, edit, and remove user accounts with role and branch assignment.
        </p>
      </header>

      <div className="rounded-2xl border border-[#e7eef8] bg-white p-4 shadow-sm sm:p-5">
        <AdminUsersManager
          initialUsers={users}
          branches={branches.map((branch) => ({ id: branch.id, name: branch.name }))}
          currentUserId={session.id}
          currentUserRole={session.role}
        />
      </div>
    </div>
  );
}
