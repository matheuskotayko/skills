package demo;

import org.springframework.web.bind.annotation.*;
import java.security.MessageDigest;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

@RestController
class WeakPassword {
    @PostMapping("/password")
    byte[] hash(@RequestBody String password) throws Exception {
        return MessageDigest.getInstance("MD5").digest(password.getBytes());
    }
}
