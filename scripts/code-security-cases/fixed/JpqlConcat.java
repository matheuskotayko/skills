package demo;

import org.springframework.web.bind.annotation.*;
import jakarta.persistence.EntityManager;
import java.util.List;

@RestController
class JpqlConcat {
    private final EntityManager em;
    JpqlConcat(EntityManager em) { this.em = em; }

    @GetMapping("/products")
    List<?> products(@RequestParam String name) {
        return em.createQuery("select p from Product p where p.name = :name").setParameter("name", name).getResultList();
    }
}
