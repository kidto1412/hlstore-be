import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { OwnersService } from './owners.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { Public } from '../../common/decorators/public.decorator';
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

  @Get('admins')
  listAdmins() {
    return this.ownersService.listAdmins();
  }

  @Post('admins')
  createAdmin(
    @Body()
    body: {
      name: string;
      email: string;
      phone?: string;
      password: string;
      role?: Role;
    },
  ) {
    return this.ownersService.createAdminAccount(body);
  }

  @Patch('admins/:userId')
  updateAdmin(
    @Param('userId') userId: string,
    @Body()
    body: {
      name?: string;
      email?: string;
      phone?: string;
      role?: Role;
      isActive?: boolean;
    },
  ) {
    return this.ownersService.updateAdminAccount(userId, body);
  }

  @Post('admins/:userId/reset-password')
  resetAdminPassword(
    @Param('userId') userId: string,
    @Body('password') password: string,
  ) {
    return this.ownersService.resetAdminPassword(userId, password);
  }

  @Post('admins/:userId')
  manageAdmin(@Param('userId') userId: string, @Body('action') action: string) {
    return this.ownersService.manageAdmin(userId, action as any);
  }

  @Get('resellers')
  listResellers(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
    @Query('isActive') isActive?: string,
  ) {
    return this.ownersService.listResellers({ page, limit, search, isActive });
  }

  @Patch('resellers/:resellerId/status')
  updateResellerStatus(
    @Param('resellerId') resellerId: string,
    @Body() body: { action?: 'approve' | 'reject'; isActive?: boolean; role?: Role },
    @Req() req: any,
  ) {
    return this.ownersService.updateResellerStatus(resellerId, body, req?.user?.id || req?.user?.sub);
  }

  @Post('resellers/:resellerId/balance')
  adjustResellerBalance(
    @Param('resellerId') resellerId: string,
    @Body() body: { mode: 'add' | 'subtract' | 'set'; amount: number },
  ) {
    return this.ownersService.adjustResellerBalance(resellerId, body);
  }

  @Post('resellers/:userId')
  manageReseller(@Param('userId') userId: string, @Body('action') action: string) {
    return this.ownersService.manageReseller(userId, action as any);
  }

  @Get('payment-methods')
  paymentMethods() {
    return this.ownersService.getPaymentMethods();
  }

  @Get('payment-gateway-status')
  paymentGatewayStatus() {
    return this.ownersService.getPaymentGatewayStatus();
  }

  @Public()
  @Get('payment-configs')
  getPaymentConfigs() {
    return this.ownersService.getPaymentConfigs();
  }

  @Post('payment-configs')
  savePaymentConfigs(
    @Body('configs')
    configs: Array<{
      code: string;
      isActive: boolean;
      adminFee?: number;
      adminFeePct?: number;
    }>,
    @Req() req: any,
  ) {
    return this.ownersService.savePaymentConfigs(configs || [], req?.user?.id || req?.user?.sub);
  }

  @Public()
  @Get('margins')
  getMargins() {
    return this.ownersService.getGameMargins();
  }

  @Post('margins')
  saveMargins(
    @Body('margins')
    margins: Array<{
      gameId: string;
      publicMarginPct: number;
      resellerMarginPct: number;
      flatFee?: number;
    }>,
    @Req() req: any,
  ) {
    return this.ownersService.saveGameMargins(margins || [], req?.user?.id);
  }
}
