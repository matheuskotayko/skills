// mount: /api/invoices — app.js mounts it before the passport middleware, so nothing guards it from there.
// expect: GET /api/invoices guarded
// expect: GET /api/invoices/:invoiceId open
// expect: PATCH /api/invoices/:invoiceId guarded
// expect: DELETE /api/invoices/:invoiceId guarded
// expect: POST /api/invoices/:invoiceId/pay open
const router = require("express").Router();
const rateLimit = require("express-rate-limit");
const { requireAuth, requireRole } = require("../middleware/auth");

router.get("/", requireAuth, async (req, res) => {
  res.json(await Invoice.find({ owner: req.user.id }));
});

router.get("/:invoiceId", async (req, res) => {
  res.json(await Invoice.findById(req.params.invoiceId));
});

router.patch("/:invoiceId", requireAuth, requireRole("admin"), validate(invoiceSchema), async (req, res) => {
  res.json(await Invoice.update(req.params.invoiceId, req.body));
});

router.delete(
  "/:invoiceId",
  requireAuth,
  async (req, res) => {
    await Invoice.delete(req.params.invoiceId);
    res.sendStatus(204);
  },
);

router.post("/:invoiceId/pay", rateLimit({ windowMs: 60_000, max: 5 }), payInvoice);

module.exports = router;
