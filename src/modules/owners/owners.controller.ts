import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  UseGuards,
} from '@nestjs/common';
import { OwnersService } from './owners.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { Role } from '@prisma/client';

@Controller('owner')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.OWNER)
export class OwnersController {
  constructor(private readonly ownersService: OwnersService) {}

  @Get('dashboard')
  dashboard() {
    return this.ownersService.getDashboard();
  }

  @Get('sales-report')
  salesReport(@Body('startDate') startDate: string, @Body('endDate') endDate: string) {
    return this.ownersService.getSalesReport(new Date(startDate), new Date(endDate));
  }

  @Get('profit-report')
  profitReport() {
    return this.ownersService.getProfitReport();
  }

  @Post('admins/:userId')
  manageAdmin(@Param('userId') userId: string, @Body('action') action: string) {
    return this.ownersService.manageAdmin(userId, action as any);
  }

  @Post('resellers/:userId')
  manageReseller(@Param('userId') userId: string, @Body('action') action: string) {
    return this.ownersService.manageReseller(userId, action as any);
  }

  @Get('payment-methods')
  paymentMethods() {
    return this.ownersService.getPaymentMethods();
  }
}
