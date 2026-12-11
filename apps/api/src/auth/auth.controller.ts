import { Body, Controller, Get, Post, Req, Res } from '@nestjs/common';
import { Response, Request } from 'express';
import { AuthService } from './auth.service';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  async register(@Body() body: any, @Res({ passthrough: true }) res: Response) {
    const result = await this.authService.register(body, res);
    return {
      data: result.user,
      accessToken: result.accessToken,
    };
  }

  @Post('login')
  async login(@Body() body: any, @Res({ passthrough: true }) res: Response) {
    const result = await this.authService.login(body, res);
    return {
      data: result.user,
      accessToken: result.accessToken,
    };
  }

  @Post('refresh')
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const result = await this.authService.refresh(req, res);
    return {
      data: result.user,
      accessToken: result.accessToken,
    };
  }

  @Post('logout')
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.authService.logout(req, res);
    return { success: true };
  }

  @Post('change-password')
  async changePassword(@Req() req: Request, @Body() body: any) {
    const user = await this.authService.getUserFromRequest(req);
    return this.authService.changePassword(user.id, body);
  }

  @Get('me')
  async getMe(@Req() req: Request) {
    const user = await this.authService.getUserFromRequest(req);
    return this.authService.serializeUser(user);
  }
}
