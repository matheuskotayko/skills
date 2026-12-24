export function sendSession(frame: HTMLIFrameElement, session: string) {
  frame.contentWindow?.postMessage({ session }, "*");
}
