package demo;

import org.springframework.web.bind.annotation.*;
import java.io.InputStream;
import java.io.ObjectInputStream;
import java.io.DataInputStream;

@RestController
class ObjectRead {
    @PostMapping("/state")
    String state(InputStream body) throws Exception {
        return new ObjectInputStream(body).readObject().toString();
    }
}
