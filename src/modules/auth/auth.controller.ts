import {
  Controller,
  Post,
  Body,
  UseGuards,
  Request,
  Get,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { LocalAuthGuard } from './guards/local-auth.guard';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { Role } from '@prisma/client';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Public()
  @Post('login')
  async login(@Body() dto: LoginDto) {
    const user = await this.authService.validateByEmail(dto.email, dto.password);
    if (!user) {
      throw new UnauthorizedException('Email atau password salah');
    }
    return this.authService.generateTokens(user);
  }

  @Get('me')
  me(@Request() req: any) {
    return this.authService.validateUser(req.user.sub);
  }

  @Public()
  @Post('refresh')
  refresh(@Body() body: { refreshToken: string }) {
    // Placeholder — implement refresh token rotation if needed
    return { message: 'Refresh token endpoint — implementasi lanjutan diperlukan' };
  }
}
