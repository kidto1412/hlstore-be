import {
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Body,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AdminsService } from './admins.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Role } from '@prisma/client';

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN, Role.OWNER)
export class AdminsController {
  constructor(private readonly adminsService: AdminsService) {}

  @Get('transactions')
  findAll(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('gameId') gameId?: string,
  ) {
    return this.adminsService.findAllTransactions({ page, limit, search, status, gameId });
  }

  @Get('transactions/:id')
  findOne(@Param('id') id: string) {
    return this.adminsService.findOneTransaction(id);
  }

  @Patch('transactions/:id/status')
  updateStatus(
    @Param('id') id: string,
    @Body('status') status: string,
    @Body('adminId') adminId: string,
    @Body('failedReason') failedReason?: string,
  ) {
    return this.adminsService.updateTransactionStatus(id, status, adminId, failedReason);
  }

  @Get('customers')
  findAllCustomers(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
    @Query('isActive') isActive?: string,
  ) {
    return this.adminsService.findAllCustomers({ page, limit, search, isActive });
  }

  @Patch('customers/:id')
  updateCustomer(
    @Param('id') id: string,
    @Body() body: { name?: string; phone?: string; isActive?: boolean },
  ) {
    return this.adminsService.updateCustomer(id, body);
  }

  @Post('transactions/:id/complaint')
  handleComplaint(@Param('id') id: string, @Body('message') message: string, @Body('adminId') adminId: string) {
    return this.adminsService.handleComplaint(id, message, adminId);
  }

  @Public()
  @Post('complaints')
  submitComplaint(
    @Body() body: { orderNumber?: string; whatsapp?: string; message: string },
  ) {
    return this.adminsService.submitCustomerComplaint(body);
  }

  @Get('complaints')
  listComplaints(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.adminsService.listComplaints({ page, limit });
  }

  @Post('complaints/:id/reply')
  replyComplaint(
    @Param('id') id: string,
    @Body('reply') reply: string,
    @Body('status') status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | undefined,
    @Req() req: any,
  ) {
    return this.adminsService.replyComplaint(
      id,
      reply,
      req?.user?.id || req?.user?.sub,
      status,
    );
  }
}
