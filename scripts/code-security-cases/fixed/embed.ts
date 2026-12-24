export function sendSession(frame: HTMLIFrameElement, session: string) {
  frame.contentWindow?.postMessage({ session }, "https://app.example.com");
}
