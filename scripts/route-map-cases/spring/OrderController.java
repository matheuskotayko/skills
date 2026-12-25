package shop.web;

// expect: GET /api/orders guarded
// expect: GET /api/orders/{orderId} open
// expect: DELETE /api/orders/{orderId} guarded
// expect: PUT /api/orders/{orderId}/status guarded
// expect: POST /api/orders/{orderId}/refund guarded
@RestController
@RequestMapping("/api/orders")
@RequiredArgsConstructor
public class OrderController {
    private final OrderService service;

    @GetMapping
    @PreAuthorize("hasRole('USER')")
    public List<OrderDto> list(@AuthenticationPrincipal User user) {
        return service.listFor(user);
    }

    @GetMapping("/{orderId}")
    public OrderDto get(@PathVariable Long orderId) {
        return service.get(orderId);
    }

    @Secured("ROLE_ADMIN")
    @DeleteMapping(value = "/{orderId}")
    public void delete(@PathVariable Long orderId) {
        service.delete(orderId);
    }

    @PutMapping(path = "/{orderId}/status", consumes = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("@orderSecurity.isOwner(#orderId, authentication)")
    public OrderDto status(@PathVariable Long orderId, @RequestBody @Valid StatusRequest body) {
        return service.status(orderId, body);
    }

    @RolesAllowed({"ADMIN", "SUPPORT"})
    @PostMapping("/{orderId}/refund")
    public OrderDto refund(@PathVariable Long orderId) {
        return service.refund(orderId);
    }
}
