package demo;

import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestTemplate;

@RestController
class UrlFetch {
    private final RestTemplate http = new RestTemplate();

    @GetMapping("/preview")
    String preview(@RequestParam int page) {
        return http.getForObject("https://news.internal/pages/{page}", String.class, page);
    }
}
