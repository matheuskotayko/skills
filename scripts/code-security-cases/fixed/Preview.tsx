import { useEffect, useRef } from "react";

export function Preview({ content }: { content: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (box.current) box.current.textContent = content;
  }, [content]);
  return <div ref={box} />;
}
