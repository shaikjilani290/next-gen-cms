import { Body, Controller, HttpCode, HttpException, Param, Post, Req, Res } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Request, Response } from "express";
import { FormsService } from "./forms.service";

/**
 * Public form submission endpoint — UNAUTHENTICATED by design (visitors submit
 * from published sites). Protections, in order:
 *  1. unguessable per-form publicKey (404 for anything unpublished/archived —
 *     form existence never leaks);
 *  2. global ThrottlerGuard + a per (form, IP) in-memory limit (10/min);
 *  3. server-side validation against the PUBLISHED field definitions only —
 *     client-sent structure is never trusted;
 *  4. hidden honeypot field: a filled trap stores the row as spam and still
 *     answers success so bots learn nothing;
 *  5. sanitized, length-capped persistence; IPs are stored hashed, never raw.
 *
 * Accepts the trusted runtime's JSON ({data: {...}}) and the no-JS native
 * urlencoded POST fallback (flat body). JSON clients get {ok, successMessage,
 * redirect}; urlencoded clients get a 303 to the safe relative redirect or a
 * minimal thank-you page.
 */
@ApiTags("public-forms")
@Controller("public/forms")
export class PublicFormsController {
  constructor(private readonly forms: FormsService) {}

  @Post(":publicKey/submit")
  @HttpCode(200)
  @ApiOperation({ summary: "Submit a published form (public, rate-limited, honeypot-protected)" })
  async submit(
    @Param("publicKey") publicKey: string,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Body() body: unknown,
  ) {
    const form = await this.forms.resolveForSubmit(publicKey);
    const settings = (form.settings ?? {}) as { redirectUrl?: string; successMessage?: string };

    const rate = this.forms.checkRateLimit(publicKey, this.clientIp(request));
    if (!rate.allowed) {
      response.setHeader("retry-after", String(rate.retryAfterSeconds));
      throw new HttpException(
        {
          code: "RATE_LIMITED",
          message: "Too many submissions from this address — please try again in a minute.",
        },
        429,
      );
    }

    const wantsJson = this.prefersJson(request);
    const payload = this.extractPayload(body, wantsJson);

    // Hard size cap before validation work.
    const serialized = JSON.stringify(payload ?? {});
    if (serialized.length > 10_000) {
      throw new HttpException({ code: "PAYLOAD_TOO_LARGE", message: "Submission is too large." }, 413);
    }

    const { data, honeypotTripped } = this.forms.validateSubmission(form, payload);
    await this.forms.recordSubmission(form, data, {
      ip: this.clientIp(request),
      referrer: this.headerValue(request, "referrer"),
      userAgent: this.headerValue(request, "user-agent"),
      honeypotTripped,
    });

    const successMessage = settings.successMessage || "Thanks! Your message was sent.";

    if (wantsJson) {
      return { ok: true, successMessage, redirect: settings.redirectUrl || null };
    }

    // No-JS native form POST fallback.
    if (settings.redirectUrl && /^\/(?!\/)/.test(settings.redirectUrl)) {
      response.redirect(303, settings.redirectUrl);
      return "";
    }
    response.status(200).type("text/html").send(
      "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\" /><meta name=\"robots\" content=\"noindex,nofollow\" />" +
        "<title>Submitted</title></head><body style=\"font-family:system-ui,sans-serif;max-width:36rem;margin:12vh auto;padding:0 1.5rem;\">" +
        "<h1 style=\"font-size:1.4rem\">Thank you</h1><p>Your submission was received.</p>" +
        "<p><a href=\"/\" style=\"color:#2563eb\">Back to the site</a></p></body></html>",
    );
    return "";
  }

  private prefersJson(request: Request): boolean {
    const contentType = String(request.headers["content-type"] ?? "");
    if (contentType.includes("application/json")) return true;
    if (contentType.includes("application/x-www-form-urlencoded")) return false;
    const accept = String(request.headers["accept"] ?? "");
    return accept.includes("application/json") && !accept.includes("text/html");
  }

  private extractPayload(body: unknown, wantsJson: boolean): Record<string, unknown> {
    if (!body || typeof body !== "object" || Array.isArray(body)) return {};
    const record = body as Record<string, unknown>;
    if (wantsJson) {
      const data = record.data;
      if (data && typeof data === "object" && !Array.isArray(data)) return data as Record<string, unknown>;
      // Tolerate a flat JSON body too.
      return record;
    }
    return record;
  }

  private clientIp(request: Request): string {
    const forwarded = request.headers["x-forwarded-for"];
    if (typeof forwarded === "string" && forwarded.length > 0) {
      return forwarded.split(",")[0].trim().slice(0, 64);
    }
    return String(request.ip ?? "").slice(0, 64);
  }

  private headerValue(request: Request, name: string): string | null {
    const value = request.headers[name];
    if (typeof value === "string" && value.length > 0) return value.slice(0, 255);
    return null;
  }
}
