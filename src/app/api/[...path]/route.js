export const dynamic = "force-dynamic";

// Runtime same-origin API proxy to the FastAPI backend.
// Reading BACKEND_INTERNAL_URL at request time (instead of build-time rewrites)
// lets the same Docker image target http://127.0.0.1:8000 locally and
// http://backend:8000 inside Docker Compose without rebuilding.
async function proxyToBackend(request, context) {
  const backendBase = (
    process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:8000"
  ).replace(/\/$/, "");

  const resolvedParams = await context.params;
  const subPath = (resolvedParams?.path || []).join("/");
  const search = request.nextUrl.search || "";
  const targetUrl = `${backendBase}/api/${subPath}${search}`;

  const headers = new Headers();
  for (const key of [
    "content-type",
    "accept",
    "range",
    "if-none-match",
    "if-modified-since",
  ]) {
    const val = request.headers.get(key);
    if (val) headers.set(key, val);
  }

  const init = {
    method: request.method,
    headers,
    cache: "no-store",
  };

  if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = await request.arrayBuffer();
  }

  const upstream = await fetch(targetUrl, init);

  const isDecoded = Boolean(upstream.headers.get("content-encoding"));
  const resHeaders = new Headers();
  for (const key of [
    "content-type",
    "content-disposition",
    "cache-control",
    "content-length",
    "accept-ranges",
    "content-range",
    "etag",
    "last-modified",
  ]) {
    // Node fetch() transparently decompresses gzip/br bodies, so forwarding the
    // upstream compressed content-length would truncate the decompressed stream.
    if (key === "content-length" && isDecoded) continue;
    const val = upstream.headers.get(key);
    if (val) resHeaders.set(key, val);
  }

  return new Response(request.method === "HEAD" ? null : upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: resHeaders,
  });
}

export const GET = proxyToBackend;
export const HEAD = proxyToBackend;
export const POST = proxyToBackend;
