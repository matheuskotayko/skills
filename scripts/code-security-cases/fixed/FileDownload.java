package demo;

import org.springframework.web.bind.annotation.*;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

@RestController
class FileDownload {
    private static final Path ROOT = Path.of("/data/files");

    @GetMapping("/files")
    byte[] file(@RequestParam String name) throws IOException {
        Path path = ROOT.resolve(name).normalize();
        if (!path.startsWith(ROOT)) throw new IllegalArgumentException("invalid name");
        return Files.readAllBytes(path);
    }
}
