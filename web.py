"""Standalone H5 web entry. Only the site directory is public."""
import os
from pathlib import Path

from flask import Flask, abort, request, send_from_directory

SITE = Path(__file__).resolve().parent / "site"


def create_app(preview=None, turnstile=None):
    if preview is None:
        preview = os.getenv("APP_ENV", "local") != "production" and os.getenv("PAYMENT_MODE", "demo") == "demo"
    if turnstile is None:
        turnstile = bool(os.getenv("TURNSTILE_SITE_KEY"))
    app = Flask(__name__, static_folder=None)

    @app.get("/")
    def home():
        return send_from_directory(SITE, "index.html", max_age=0)

    @app.get("/preview/mobile")
    def mobile_preview():
        if not preview:
            abort(404)
        return send_from_directory(SITE, "mobile-preview.html", max_age=0)

    @app.get("/assets/<path:name>")
    def assets(name):
        return send_from_directory(SITE / "assets", name)

    @app.after_request
    def protect(response):
        turnstile_origin = " https://challenges.cloudflare.com" if turnstile else ""
        frame = "'self'" if preview else "'none'"
        http_media = " http:" if preview else ""
        response.headers.update({
            "Referrer-Policy": "strict-origin-when-cross-origin", "X-Content-Type-Options": "nosniff",
            "X-Frame-Options": "SAMEORIGIN" if preview else "DENY",
            "Content-Security-Policy": "default-src 'self'; base-uri 'self'; object-src 'none'; "
                "script-src 'self' https://connect.facebook.net" + turnstile_origin +
                "; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: https:; "
                "font-src 'self' data: https://fonts.gstatic.com; media-src 'self' blob: https:" + http_media +
                "; connect-src 'self' https:" + http_media + "; frame-src " +
                ("'self' " if preview and request.endpoint == "mobile_preview" else "") +
                "https://*.facebook.com" + turnstile_origin + "; frame-ancestors " + frame + "; form-action 'self'",
        })
        return response
    return app


if __name__ == "__main__":
    from waitress import serve
    serve(create_app(), host=os.getenv("HOST", "127.0.0.1"), port=int(os.getenv("PORT", "8781")))
