import { Body, Controller, Get, Headers, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { loginSchema, registerUserSchema } from '@mednexa/shared';
import { AuthenticatedUser, CurrentUser } from '../common/auth.decorators';
import { JwtAuthGuard } from '../common/auth.guards';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { AuthService } from './auth.service';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  register(@Body(new ZodValidationPipe(registerUserSchema)) body: any) {
    return this.authService.register(body);
  }

  @Post('login')
  login(
    @Body(new ZodValidationPipe(loginSchema)) body: { identifier: string; password: string },
    @Headers('user-agent') userAgent?: string,
  ) {
    return this.authService.login(body.identifier, body.password, userAgent);
  }

  @Post('otp/request')
  requestOtp(@Body() body: { target: string; channel: 'EMAIL' | 'SMS'; purpose: string }) {
    return this.authService.requestOtp(body.target, body.channel || 'EMAIL', body.purpose || 'VERIFY');
  }

  @Post('otp/verify')
  verifyOtp(@Body() body: { target: string; purpose: string; code: string }) {
    return this.authService.verifyOtp(body.target, body.purpose || 'VERIFY', body.code);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get('me')
  getMe(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.getMe(user.userId);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Patch('profile')
  updateProfile(@CurrentUser() user: AuthenticatedUser, @Body() body: any) {
    return this.authService.updateProfile(user.userId, body);
  }
}
