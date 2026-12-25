// expect: ANY /api/admin/stats guarded
import { withAuth } from "@/lib/with-auth";

async function handler(req, res) {
  res.json(await stats());
}

export default withAuth(handler, { role: "admin" });
