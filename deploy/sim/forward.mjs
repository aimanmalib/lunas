// The simulator's automation server listens on 127.0.0.1 only. This forwards 0.0.0.0:<from> to 127.0.0.1:<to>
// so `docker run -p 127.0.0.1:<host>:<from>` can reach it. Usage: node forward.mjs <from> <to>
import { connect, createServer } from "node:net";

const [from = "9899", to = "9898"] = process.argv.slice(2);
createServer((client) => {
  const upstream = connect(Number(to), "127.0.0.1");
  client.pipe(upstream).pipe(client);
  const close = () => {
    client.destroy();
    upstream.destroy();
  };
  client.on("error", close);
  upstream.on("error", close);
}).listen(Number(from), "0.0.0.0");
