package demo;

import org.springframework.web.bind.annotation.*;
import java.io.IOException;

@RestController
class CommandRun {
    @PostMapping("/ping")
    void ping(@RequestParam String host) throws IOException {
        Runtime.getRuntime().exec("ping -c 1 " + host);
    }
}
