import {
  Controller,
  Post,
  Get,
  Param,
  Body,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ResellersService } from './resellers.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { Role } from '@prisma/client';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { RegisterResellerSchema } from './resellers.service';
import { Public } from '../../common/decorators/public.decorator';

@Controller('resellers')
export class ResellersController {
  constructor(private readonly resellersService: ResellersService) {}

  @Public()
  @Post('register')
  register(@Body(new ZodValidationPipe(RegisterResellerSchema)) dto: any) {
    return this.resellersService.register(dto);
  }

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.OWNER)
  findAll() {
    return this.resellersService.findAll();
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.OWNER)
  findOne(@Param('id') id: string) {
    return this.resellersService.findOne(id);
  }

  @Post(':id/deposit')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.OWNER)
  deposit(@Param('id') id: string, @Body('amount') amount: number) {
    return this.resellersService.deposit(id, amount);
  }

  @Get('me/dashboard')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.RESELLER, Role.OWNER)
  dashboard(@Req() req: any) {
    return this.resellersService.getDashboard(req?.user?.id || req?.user?.sub);
  }

  @Post('me/deposit')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.RESELLER, Role.OWNER)
  createSelfDeposit(
    @Req() req: any,
    @Body('amount') amount: number,
    @Body('paymentMethod') paymentMethod?: string,
  ) {
    return this.resellersService.createFintarDeposit(
      req?.user?.id || req?.user?.sub,
      amount,
      paymentMethod,
    );
  }

  @Post('me/deposit/:id/sync')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.RESELLER, Role.OWNER)
  syncSelfDeposit(@Param('id') id: string) {
    return this.resellersService.syncFintarDeposit(id);
  }
}
