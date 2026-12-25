import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Transporter } from 'nodemailer';
import { describe, expect, it, vi } from 'vitest';
import { MailerService } from './mailer.service.js';

class TestableMailerService extends MailerService {
  readonly transportCalls: Array<{
    host: string;
    port: number;
    secure: boolean;
    user: string;
    password: string;
  }> = [];

  constructor(
    config: ConfigService,
    private readonly mockTransporter?: Transporter,
  ) {
    super(config);
  }

  protected override createSmtpTransporter(options: {
    host: string;
    port: number;
    secure: boolean;
    user: string;
    password: string;
  }): Transporter {
    this.transportCalls.push(options);
    if (!this.mockTransporter) {
      throw new Error('Mock transporter not configured');
    }
    return this.mockTransporter;
  }
}

describe('MailerService (isolated)', () => {
  it('skips network delivery when MAILER_MODE=disabled', async () => {
    const config = new ConfigService({
      MAILER_MODE: 'disabled',
      APP_BASE_URL: 'https://dairylink.example.com/',
    });
    const service = new TestableMailerService(config);

    const result = await service.sendMail({
      to: 'buyer@example.test',
      subject: 'Password reset',
      text: 'Reset link',
      template: 'password_reset',
    });

    expect(result).toEqual({
      status: 'skipped',
      mode: 'disabled',
      reason: 'mailer_disabled',
    });
    expect(service.transportCalls).toHaveLength(0);
    expect(service.buildActionLink('/reset-password', 'tok-123')).toBe(
      'https://dairylink.example.com/reset-password?token=tok-123',
    );
  });

  it('redacts sensitive tokens and links in log mode', async () => {
    const config = new ConfigService({
      MAILER_MODE: 'log',
      APP_BASE_URL: 'https://dairylink.example.com',
    });
    const service = new TestableMailerService(config);
    const logSpy = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);

    const rawToken = 'super-sensitive-reset-token-987654';
    const actionLink = service.buildActionLink('/reset-password', rawToken);

    try {
      const result = await service.sendMail({
        to: 'alice@example.test',
        subject: 'Reset your DairyLink password',
        text: `Open ${actionLink}`,
        template: 'password_reset',
      });

      expect(result).toEqual({
        status: 'skipped',
        mode: 'log',
        reason: 'logged_only',
      });
      expect(service.transportCalls).toHaveLength(0);
      expect(logSpy).toHaveBeenCalledTimes(1);
      const loggedLine = String(logSpy.mock.calls[0]?.[0] ?? '');
      expect(loggedLine).not.toContain(rawToken);
      expect(loggedLine).not.toContain('?token=');
      expect(loggedLine).not.toContain('alice@example.test');
      expect(loggedLine).toContain('a***@example.test');
    } finally {
      logSpy.mockRestore();
    }
  });

  it('sends via mock SMTP transporter and handles SMTP errors safely', async () => {
    const sendMailMock = vi.fn().mockResolvedValue({ messageId: '<msg-1@example.test>' });
    const mockTransport = { sendMail: sendMailMock } as unknown as Transporter;
    const config = new ConfigService({
      MAILER_MODE: 'smtp',
      APP_BASE_URL: 'https://dairylink.example.com',
      EMAIL_FROM: 'DairyLink <noreply@dairylink.example.com>',
      SMTP_HOST: 'smtp.example.com',
      SMTP_PORT: '587',
      SMTP_SECURE: 'false',
      SMTP_USER: 'mailer-user',
      SMTP_PASSWORD: 'SyntheticSmtpPassValue1',
    });
    const service = new TestableMailerService(config, mockTransport);

    const okResult = await service.sendMail({
      to: 'buyer@example.test',
      subject: 'Verify email',
      text: 'Verify body',
      template: 'email_verification',
    });

    expect(okResult).toEqual({
      status: 'sent',
      mode: 'smtp',
      messageId: '<msg-1@example.test>',
    });
    expect(service.transportCalls).toHaveLength(1);
    expect(sendMailMock).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'DairyLink <noreply@dairylink.example.com>',
        to: 'buyer@example.test',
        subject: 'Verify email',
        text: 'Verify body',
      }),
    );

    const warnSpy = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    sendMailMock.mockRejectedValueOnce(Object.assign(new Error('auth failed with SyntheticSmtpPassValue1'), { code: 'ETIMEDOUT' }));
    try {
      const failResult = await service.sendMail({
        to: 'buyer@example.test',
        subject: 'Verify email',
        text: 'Verify body',
        template: 'email_verification',
      });

      expect(failResult).toEqual({
        status: 'failed',
        mode: 'smtp',
        reason: 'smtp_delivery_failed',
      });
      const warnMessage = String(warnSpy.mock.calls[0]?.[0] ?? '');
      expect(warnMessage).toContain('ETIMEDOUT');
      expect(warnMessage).not.toContain('SyntheticSmtpPassValue1');
    } finally {
      warnSpy.mockRestore();
    }
  });
});
