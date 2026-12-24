package demo;

import org.springframework.web.bind.annotation.*;
import java.security.MessageDigest;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

@RestController
class WeakPassword {
    @PostMapping("/password")
    String hash(@RequestBody String password) {
        return new BCryptPasswordEncoder().encode(password);
    }
}
