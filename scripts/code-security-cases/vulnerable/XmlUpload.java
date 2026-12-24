package demo;

import org.springframework.web.bind.annotation.*;
import java.io.InputStream;
import javax.xml.parsers.DocumentBuilderFactory;
import org.w3c.dom.Document;

@RestController
class XmlUpload {
    @PostMapping("/xml")
    String xml(InputStream body) throws Exception {
        DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
        Document doc = factory.newDocumentBuilder().parse(body);
        return doc.getDocumentElement().getTagName();
    }
}
