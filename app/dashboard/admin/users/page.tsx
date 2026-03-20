import { getSessionOrRedirect } from "@/lib/auth";
import { getDb } from "@/lib/db";

type UserRow = {
  id: string;
  name: string;
  email: string;
  role: string;
  phone: string;
};

export default async function AdminUsersPage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "admin") {
    return <p className="text-red-600">Forbidden</p>;
  }

  const db = await getDb();
  const userDocs = await db.collection("users").find().sort({ _id: -1 }).limit(200).toArray();
  const users: UserRow[] = userDocs.map((user) => ({
    id: user._id.toHexString(),
    name: String(user.name ?? ""),
    email: String(user.email ?? ""),
    role: String(user.role ?? ""),
    phone: String(user.phone ?? ""),
  }));

  return (
    <div>
      <h1 className="text-2xl font-semibold mb-4">Users</h1>
      <div className="overflow-x-auto rounded-xl bg-white shadow">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-100">
            <tr>
              <th className="p-3">ID</th>
              <th className="p-3">Name</th>
              <th className="p-3">Email</th>
              <th className="p-3">Role</th>
              <th className="p-3">Phone</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-t">
                <td className="p-3">{u.id}</td>
                <td className="p-3">{u.name}</td>
                <td className="p-3">{u.email}</td>
                <td className="p-3">{u.role}</td>
                <td className="p-3">{u.phone}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
