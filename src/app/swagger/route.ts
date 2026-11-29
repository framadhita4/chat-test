const SWAGGER_HTML = `<!doctype html>
<html lang="id">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Swagger UI — Ken Konveksi AI Chat API</title>
    <link
      rel="stylesheet"
      href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css"
    />
    <style>
      html {
        box-sizing: border-box;
        overflow-y: scroll;
      }
      *,
      *:before,
      *:after {
        box-sizing: inherit;
      }
      body {
        margin: 0;
        background: #fafafa;
      }
      .swagger-fallback {
        display: none;
        max-width: 720px;
        margin: 40px auto;
        padding: 20px 24px;
        border: 1px solid #e2e8f0;
        border-radius: 12px;
        background: #ffffff;
        font-family: system-ui, -apple-system, sans-serif;
        color: #0f172a;
      }
    </style>
  </head>
  <body>
    <div id="swagger-ui"></div>
    <div id="swagger-fallback" class="swagger-fallback">
      <h2>Gagal memuat aset Swagger UI dari CDN</h2>
      <p>
        Pastikan koneksi internet tersedia untuk memuat
        <code>swagger-ui-dist</code>, atau unduh langsung spesifikasi OpenAPI
        JSON di <a href="/api/openapi.json">/api/openapi.json</a>.
      </p>
    </div>

    <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
    <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-standalone-preset.js"></script>
    <script>
      window.addEventListener("load", function () {
        if (typeof window.SwaggerUIBundle !== "function") {
          document.getElementById("swagger-fallback").style.display = "block";
          return;
        }
        window.ui = window.SwaggerUIBundle({
          url: "/api/openapi.json",
          dom_id: "#swagger-ui",
          deepLinking: true,
          presets: [
            window.SwaggerUIBundle.presets.apis,
            window.SwaggerUIStandalonePreset,
          ],
          layout: "BaseLayout",
        });
      });
    </script>
  </body>
</html>
`;

export async function GET() {
  return new Response(SWAGGER_HTML, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
    },
  });
}
