import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import { isValidEmailFrom, type MailerMode } from '../config/env.validation.js';

export interface SendMailInput {
  to: string;
  subject: string;
  text: string;
  html?: string;
  template?: string;
}

export interface SendMailResult {
  status: 'sent' | 'skipped' | 'failed';
  mode: MailerMode;
  messageId?: string;
  reason?: string;
}

const SMTP_CONNECTION_TIMEOUT_MS = 10_000;
const SMTP_GREETING_TIMEOUT_MS = 10_000;
const SMTP_SOCKET_TIMEOUT_MS = 15_000;

function redactEmailAddress(email: string): string {
  const trimmed = email.trim();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0) return '***';
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  return `${local[0]}***@${domain}`;
}

@Injectable()
export class MailerService {
  private readonly logger = new Logger(MailerService.name);
  private transporter: Transporter | null = null;

  constructor(private readonly config: ConfigService) {}

  getMode(): MailerMode {
    const raw = this.config.get<string>('MAILER_MODE')?.trim().toLowerCase();
    if (raw === 'smtp' || raw === 'log' || raw === 'disabled') {
      return raw;
    }
    return 'disabled';
  }

  getAppBaseUrl(): string {
    const raw =
      this.config.get<string>('APP_BASE_URL')?.trim() ||
      this.config.get<string>('CORS_ORIGIN')?.trim() ||
      'http://localhost:5173';
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('APP_BASE_URL must use http:// or https://.');
    }
    return parsed.toString().replace(/\/+$/, '');
  }

  /**
   * Builds auth action URLs strictly from validated APP_BASE_URL (never request Host/Origin headers).
   */
  buildActionLink(pathname: string, token: string): string {
    const cleanPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
    const url = new URL(cleanPath, `${this.getAppBaseUrl()}/`);
    url.searchParams.set('token', token);
    return url.toString();
  }

  protected createSmtpTransporter(options: {
    host: string;
    port: number;
    secure: boolean;
    user: string;
    password: string;
  }): Transporter {
    return nodemailer.createTransport({
      host: options.host,
      port: options.port,
      secure: options.secure,
      ...(options.user
        ? {
            auth: {
              user: options.user,
              pass: options.password,
            },
          }
        : {}),
      connectionTimeout: SMTP_CONNECTION_TIMEOUT_MS,
      greetingTimeout: SMTP_GREETING_TIMEOUT_MS,
      socketTimeout: SMTP_SOCKET_TIMEOUT_MS,
    });
  }

  private getOrCreateTransporter(): Transporter | null {
    if (this.transporter) {
      return this.transporter;
    }

    const host = this.config.get<string>('SMTP_HOST')?.trim() ?? '';
    const portRaw = this.config.get<string | number>('SMTP_PORT');
    const port = Number(portRaw);
    const emailFrom = this.config.get<string>('EMAIL_FROM')?.trim() ?? '';
    const secureRaw = String(this.config.get<string | boolean>('SMTP_SECURE') ?? '')
      .trim()
      .toLowerCase();
    const secure = secureRaw === 'true' ? true : secureRaw === 'false' ? false : port === 465;
    const user = this.config.get<string>('SMTP_USER')?.trim() ?? '';
    const password = this.config.get<string>('SMTP_PASSWORD') ?? '';

    if (!host || !Number.isInteger(port) || port < 1 || port > 65535 || !isValidEmailFrom(emailFrom)) {
      return null;
    }

    this.transporter = this.createSmtpTransporter({
      host,
      port,
      secure,
      user,
      password,
    });
    return this.transporter;
  }

  async sendMail(input: SendMailInput): Promise<SendMailResult> {
    const mode = this.getMode();

    if (mode === 'disabled') {
      return {
        status: 'skipped',
        mode,
        reason: 'mailer_disabled',
      };
    }

    if (mode === 'log') {
      // Never log raw tokens, tokenized URLs, or full email body content.
      this.logger.log(
        `[Mailer:log] Skipped network send for template=${input.template ?? 'transactional'} to=${redactEmailAddress(input.to)} subject="${input.subject}"`,
      );
      return {
        status: 'skipped',
        mode,
        reason: 'logged_only',
      };
    }

    const from = this.config.get<string>('EMAIL_FROM')?.trim() ?? '';
    const transporter = this.getOrCreateTransporter();
    if (!transporter || !isValidEmailFrom(from)) {
      this.logger.warn('SMTP mailer is misconfigured; delivery aborted safely.');
      return {
        status: 'failed',
        mode,
        reason: 'smtp_misconfigured',
      };
    }

    try {
      const info = await transporter.sendMail({
        from,
        to: input.to.trim(),
        subject: input.subject,
        text: input.text,
        ...(input.html ? { html: input.html } : {}),
      });
      return {
        status: 'sent',
        mode,
        messageId: typeof info?.messageId === 'string' ? info.messageId : undefined,
      };
    } catch (error) {
      const safeCode =
        error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
          ? error.code
          : 'smtp_error';
      this.logger.warn(
        `SMTP delivery failed (${safeCode}) for template=${input.template ?? 'transactional'} to=${redactEmailAddress(input.to)}`,
      );
      return {
        status: 'failed',
        mode,
        reason: 'smtp_delivery_failed',
      };
    }
  }
}
