import { getSessionOrRedirect } from "@/lib/auth";
import { getDb } from "@/lib/db";

type ServiceRow = {
  id: string;
  name: string;
  price: number;
};

export default async function AdminServicesPage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "admin") {
    return <p className="text-red-600">Forbidden</p>;
  }

  const db = await getDb();
  const serviceDocs = await db.collection("services").find().sort({ name: 1 }).toArray();
  const services: ServiceRow[] = serviceDocs.map((service) => ({
    id: service._id.toHexString(),
    name: String(service.name ?? ""),
    price: Number(service.price ?? 0),
  }));

  return (
    <div>
      <h1 className="text-2xl font-semibold mb-4">Services</h1>
      <div className="overflow-x-auto rounded-xl bg-white shadow">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-100">
            <tr>
              <th className="p-3">Service</th>
              <th className="p-3">Price</th>
            </tr>
          </thead>
          <tbody>
            {services.map((service) => (
              <tr key={service.id} className="border-t">
                <td className="p-3">{service.name}</td>
                <td className="p-3">PHP {Number(service.price).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
