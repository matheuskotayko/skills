package demo;

import org.springframework.web.bind.annotation.*;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

@RestController
class FileDownload {
    @GetMapping("/files")
    byte[] file(@RequestParam String name) throws IOException {
        return Files.readAllBytes(Path.of("/data/files/" + name));
    }
}
