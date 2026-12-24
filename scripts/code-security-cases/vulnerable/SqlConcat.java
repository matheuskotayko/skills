package demo;

import org.springframework.web.bind.annotation.*;
import org.springframework.jdbc.core.JdbcTemplate;
import java.util.List;

@RestController
class SqlConcat {
    private final JdbcTemplate jdbc;
    SqlConcat(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @GetMapping("/orders")
    List<String> orders(@RequestParam String customer) {
        return jdbc.queryForList("select id from orders where customer = '" + customer + "'", String.class);
    }
}
