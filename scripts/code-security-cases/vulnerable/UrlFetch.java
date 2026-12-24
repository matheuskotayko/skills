package demo;

import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestTemplate;

@RestController
class UrlFetch {
    private final RestTemplate http = new RestTemplate();

    @GetMapping("/preview")
    String preview(@RequestParam String url) {
        return http.getForObject(url, String.class);
    }
}
