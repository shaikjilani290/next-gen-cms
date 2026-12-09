import { Injectable, Logger } from "@nestjs/common";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { serverEnv, getBranding } from "@yourcms/config";

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/**
 * Email provider abstraction. The default "local" adapter persists messages to
 * `storage/mail/*.json` so development flows (verification, password reset,
 * invitations) are fully testable WITHOUT SMTP credentials. SMTP is used only
 * when explicitly configured; the app never pretends email was delivered.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger("Mail");
  private readonly cfg = serverEnv().mail;
  private readonly root = resolve(process.cwd(), "storage", "mail");

  get driver(): string {
    return this.cfg.smtp.host && this.cfg.driver === "smtp" ? "smtp" : "local";
  }

  async send(message: MailMessage): Promise<{ id: string; driver: string; stored: boolean }> {
    const id = randomUUID();
    const envelope = {
      id,
      to: message.to,
      from: this.cfg.from,
      subject: message.subject,
      text: message.text,
      html: message.html ?? null,
      createdAt: new Date().toISOString(),
    };
    if (this.driver === "smtp") {
      try {
        const nodemailer = await import("nodemailer");
        const transport = nodemailer.createTransport({
          host: this.cfg.smtp.host,
          port: this.cfg.smtp.port,
          secure: this.cfg.smtp.port === 465,
          auth: this.cfg.smtp.user ? { user: this.cfg.smtp.user, pass: this.cfg.smtp.password } : undefined,
        });
        await transport.sendMail({
          from: `${getBranding().name} <${this.cfg.from}>`,
          to: message.to,
          subject: message.subject,
          text: message.text,
          html: message.html,
        });
        return { id, driver: "smtp", stored: false };
      } catch (error) {
        this.logger.error(`SMTP delivery failed: ${(error as Error).message}`);
        throw error;
      }
    }
    await mkdir(this.root, { recursive: true });
    await writeFile(join(this.root, `${Date.now()}-${id}.json`), JSON.stringify(envelope, null, 2), "utf8");
    this.logger.log(`Mail stored by local adapter for ${message.to} (${message.subject})`);
    return { id, driver: "local", stored: true };
  }

  async sendEmailVerification(to: string, token: string): Promise<void> {
    const branding = getBranding();
    const url = `${serverEnv().api.appUrl}/verify-email?token=${encodeURIComponent(token)}`;
    await this.send({
      to,
      subject: `Verify your ${branding.name} email`,
      text: `Welcome to ${branding.name}. Confirm your email address: ${url}`,
      html: `<p>Welcome to ${branding.name}.</p><p><a href="${url}">Confirm your email address</a></p>`,
    });
  }

  async sendPasswordReset(to: string, token: string): Promise<void> {
    const branding = getBranding();
    const url = `${serverEnv().api.appUrl}/reset-password?token=${encodeURIComponent(token)}`;
    await this.send({
      to,
      subject: `Reset your ${branding.name} password`,
      text: `Reset your password: ${url} (expires in 1 hour)`,
    });
  }

  async sendInvitation(to: string, organizationName: string, token: string): Promise<void> {
    const branding = getBranding();
    const url = `${serverEnv().api.appUrl}/invite?token=${encodeURIComponent(token)}`;
    await this.send({
      to,
      subject: `You are invited to ${organizationName} on ${branding.name}`,
      text: `Accept your invitation: ${url}`,
    });
  }

  async sendFormNotification(to: string, formName: string, summary: string): Promise<void> {
    await this.send({ to, subject: `New submission: ${formName}`, text: summary });
  }
}

