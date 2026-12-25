package shop.web;

// expect: GET /api/catalog guarded
// expect: GET /api/catalog/featured open
// expect: GET /api/catalog/{sku} guarded
@RestController
@RequestMapping(path = "/api/catalog")
@PreAuthorize("isAuthenticated()")
class CatalogController {
    @GetMapping
    List<Item> all() {
        return repo.findAll();
    }

    @PreAuthorize("permitAll")
    @GetMapping("/featured")
    List<Item> featured() {
        return repo.featured();
    }

    @GetMapping(value = {"/{sku}"})
    Item one(@PathVariable String sku) {
        return repo.bySku(sku);
    }
}
