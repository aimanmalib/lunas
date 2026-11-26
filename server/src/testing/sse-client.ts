// Minimal server-sent events reader for tests over a real socket: waits for the next event of one kind.
export interface Sse {
  readonly next: (kind: string) => Promise<unknown>;
  readonly headers: Headers;
  readonly stop: () => void;
}

export async function openStream(url: string): Promise<Sse> {
  const ac = new AbortController();
  const res = await fetch(url, { signal: ac.signal });
  if (!res.body) throw new Error(`no stream: ${res.status}`);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  const next = async (kind: string): Promise<unknown> => {
    for (;;) {
      const end = buf.indexOf("\n\n");
      if (end >= 0) {
        const block = buf.slice(0, end);
        buf = buf.slice(end + 2);
        const ev = /^event: (.+)$/m.exec(block)?.[1];
        const data = /^data: (.+)$/m.exec(block)?.[1];
        if (ev === kind && data) return JSON.parse(data);
        continue;
      }
      const { value, done } = await reader.read();
      if (done) throw new Error(`stream ended before ${kind}`);
      buf += dec.decode(value, { stream: true });
    }
  };
  return { next, headers: res.headers, stop: () => ac.abort() };
}
