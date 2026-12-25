import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, Res, UseGuards } from '@nestjs/common';
import { Request, Response } from 'express';
import { AllowPasswordChangePending, Public } from '../common/auth.decorators.js';
import { AuthRateLimit, AuthRateLimitGuard } from './auth-rate-limit.guard.js';
import {
  ChangePasswordDto,
  DemoLoginDto,
  ForgotPasswordDto,
  LoginDto,
  RegisterDto,
  ResendVerificationDto,
  ResetPasswordDto,
  VerifyEmailDto,
} from './auth.dto.js';
import { AuthService } from './auth.service.js';

@UseGuards(AuthRateLimitGuard)
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @AuthRateLimit({ action: 'registration', limit: 5, windowMs: 60_000 })
  @Post('register')
  async register(@Body() body: RegisterDto, @Res({ passthrough: true }) res: Response) {
    const session = await this.authService.register(body, res);
    return {
      data: session.user,
      accessToken: session.accessToken,
    };
  }

  @Public()
  @AuthRateLimit({ action: 'login', limit: 10, windowMs: 60_000, includeEmail: true })
  @Post('login')
  async login(@Body() body: LoginDto, @Res({ passthrough: true }) res: Response) {
    const session = await this.authService.login(body, res);
    return {
      data: session.user,
      accessToken: session.accessToken,
    };
  }

  @Public()
  @Get('demo-status')
  async demoStatus() {
    return this.authService.getDemoStatus();
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @AuthRateLimit({ action: 'demo login', limit: 15, windowMs: 60_000 })
  @Post('demo-login')
  async demoLogin(@Body() body: DemoLoginDto, @Res({ passthrough: true }) res: Response) {
    const session = await this.authService.demoLogin(body, res);
    return {
      data: session.user,
      accessToken: session.accessToken,
    };
  }

  @Public()
  @AuthRateLimit({ action: 'refresh', limit: 30, windowMs: 60_000 })
  @Post('refresh')
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const session = await this.authService.refresh(req, res);
    return {
      data: session.user,
      accessToken: session.accessToken,
    };
  }

  @Public()
  @Post('logout')
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.authService.logout(req, res);
    return { success: true };
  }

  @AllowPasswordChangePending()
  @HttpCode(HttpStatus.OK)
  @AuthRateLimit({ action: 'logout all sessions', limit: 10, windowMs: 60_000 })
  @Post('logout-all')
  async logoutAll(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const user = await this.authService.getUserFromRequest(req);
    return this.authService.logoutAll(user.id, res);
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @AuthRateLimit({ action: 'forgot password', limit: 5, windowMs: 60_000, includeEmail: true })
  @Post('forgot-password')
  async forgotPassword(@Body() body: ForgotPasswordDto) {
    return this.authService.forgotPassword(body);
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @AuthRateLimit({ action: 'password reset', limit: 5, windowMs: 60_000 })
  @Post('reset-password')
  async resetPassword(
    @Body() body: ResetPasswordDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.authService.resetPassword(body, res);
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @AuthRateLimit({ action: 'email verification', limit: 10, windowMs: 60_000 })
  @Post('verify-email')
  async verifyEmail(@Body() body: VerifyEmailDto) {
    return this.authService.verifyEmail(body);
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @AuthRateLimit({ action: 'resend verification', limit: 5, windowMs: 60_000, includeEmail: true })
  @Post('resend-verification')
  async resendVerification(@Body() body: ResendVerificationDto) {
    return this.authService.resendVerification(body);
  }

  @AllowPasswordChangePending()
  @AuthRateLimit({ action: 'password change', limit: 5, windowMs: 60_000 })
  @Post('change-password')
  async changePassword(
    @Req() req: Request,
    @Body() body: ChangePasswordDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const user = await this.authService.getUserFromRequest(req);
    return this.authService.changePassword(user.id, body, res);
  }

  @AllowPasswordChangePending()
  @Get('me')
  async me(@Req() req: Request) {
    const user = await this.authService.getUserFromRequest(req);
    return {
      data: this.authService.serializeUser(user),
    };
  }
}
