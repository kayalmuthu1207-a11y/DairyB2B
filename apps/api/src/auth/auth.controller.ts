import { Body, Controller, Get, Post, Req, Res, UseGuards } from '@nestjs/common';
import { Request, Response } from 'express';
import { AllowPasswordChangePending, Public } from '../common/auth.decorators';
import { AuthRateLimit, AuthRateLimitGuard } from './auth-rate-limit.guard';
import { ChangePasswordDto, LoginDto, RegisterDto } from './auth.dto';
import { AuthService } from './auth.service';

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
