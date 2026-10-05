// One POST that waits as long as its own timeout allows. Cloudflare answers a partner model only when the media
// exists, and Node's fetch stops waiting for an answer after 300 s (undici's headersTimeout), whatever its
// AbortSignal says: on 5 Oct 2026 a Seedance clip (production #25) failed at exactly 300 s with "fetch failed",
// though the video allows 600 s. Earlier clips took about 2 minutes. Kept apart from provider.js so the engine's
// tests can load it without Hypit.
import http from "node:http";
import https from "node:https";

// Resolves with what run() reads from a fetch Response: ok, status and text(). A timeout rejects with a
// TimeoutError, as AbortSignal.timeout does; any other failure rejects with the socket's own error.
export function longPost(url, { headers = {}, body = "", timeoutMs }) {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const data = Buffer.from(body);
    const request = (target.protocol === "http:" ? http : https).request(target, {
      method: "POST", headers: { ...headers, "content-length": data.length },
    }, response => {
      const chunks = [];
      response.on("data", chunk => chunks.push(chunk));
      response.on("error", fail);
      response.on("end", () => {
        clearTimeout(timer);
        const text = Buffer.concat(chunks).toString("utf8");
        resolve({ ok: response.statusCode >= 200 && response.statusCode < 300, status: response.statusCode, text: async () => text });
      });
    });
    const timer = setTimeout(() => request.destroy(Object.assign(new Error(`timed out after ${Math.round(timeoutMs / 1000)} s`), { name: "TimeoutError" })), timeoutMs);
    // A quiet connection for minutes: keep-alive probes stop a router from dropping it.
    request.on("socket", socket => socket.setKeepAlive(true, 30_000));
    request.on("error", fail);
    request.end(data);
    function fail(e) { clearTimeout(timer); reject(e); }
  });
}
