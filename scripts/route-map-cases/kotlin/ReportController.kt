package shop.reports

// expect: GET /reports/{id} guarded
// expect: POST /reports guarded
// expect: GET /reports/{id}/pdf guarded
@RestController
@RequestMapping("/reports")
@PreAuthorize("isAuthenticated()")
class ReportController(private val service: ReportService) {
    @GetMapping("/{id}")
    fun get(@PathVariable id: UUID): ReportDto = service.get(id)

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    fun create(@RequestBody body: ReportRequest) = service.create(body)

    @GetMapping("/{id}/pdf", produces = [MediaType.APPLICATION_PDF_VALUE])
    fun pdf(@PathVariable id: UUID): ByteArray = service.pdf(id)
}
