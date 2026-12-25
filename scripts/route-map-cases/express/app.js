// expect: GET /health open
// expect: POST /login open
// expect: GET /me guarded
// expect: GET /admin/stats guarded
const express = require("express");
const passport = require("passport");
const invoices = require("./routes/invoices");
const { loginLimiter } = require("./middleware/rate-limit");
const { isAdmin } = require("./middleware/roles");

const app = express();
app.use(express.json());
app.get("/health", (req, res) => res.send("ok"));
app.post("/login", loginLimiter, async (req, res) => {
  const user = await users.verify(req.body.email, req.body.password);
  if (!user) return res.status(401).json({ error: "invalid" });
  res.json({ token: sign(user) });
});
app.use("/api/invoices", invoices);
app.use(passport.authenticate("jwt", { session: false }));
app.get("/me", (req, res) => res.json(req.user));
app.get("/admin/stats", isAdmin, async (req, res) => res.json(await stats()));

module.exports = app;
