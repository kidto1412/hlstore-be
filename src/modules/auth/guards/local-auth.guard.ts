import {
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthService } from '../auth.service';

@Injectable()
export class LocalAuthGuard {
  constructor(private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const { email, password } = request.body;

    if (!email || !password) {
      throw new UnauthorizedException('Email dan password wajib diisi');
    }

    const user = await this.authService.validateByEmail(email, password);
    if (!user) {
      throw new UnauthorizedException('Email atau password salah');
    }

    request.user = user;
    return true;
  }
}
