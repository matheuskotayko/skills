package demo;

import org.springframework.web.bind.annotation.*;
import java.io.IOException;

@RestController
class CommandRun {
    @PostMapping("/ping")
    boolean ping(@RequestParam String host) throws IOException {
        return java.net.InetAddress.getByName(host).isReachable(1000);
    }
}
