import { MongoClient } from "mongodb";

const mongoUri = process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017";
const dbName = process.env.MONGODB_DB ?? "opticsmile_v2";

declare global {
  // eslint-disable-next-line no-var
  var _mongoClientPromise: Promise<MongoClient> | undefined;
}

let clientPromise = globalThis._mongoClientPromise;

function getClientPromise() {
  if (!clientPromise) {
    const client = new MongoClient(mongoUri);
    clientPromise = client.connect().catch((error) => {
      // Allow subsequent requests to retry connection after transient failures.
      clientPromise = undefined;
      if (process.env.NODE_ENV !== "production") {
        globalThis._mongoClientPromise = undefined;
      }
      throw error;
    });

    if (process.env.NODE_ENV !== "production") {
      globalThis._mongoClientPromise = clientPromise;
    }
  }

  return clientPromise;
}

export async function getDb() {
  const connectedClient = await getClientPromise();
  return connectedClient.db(dbName);
}
