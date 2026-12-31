import {
  Controller,
  Post,
  Get,
  Patch,
  Param,
  Body,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { TransactionsService } from './transactions.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { Role } from '@prisma/client';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { CreateTransactionSchema, CreateTokovoucherOrderSchema } from './transactions.service';
import { Public } from '../../common/decorators/public.decorator';

@Controller('transactions')
@UseGuards(JwtAuthGuard)
export class TransactionsController {
  constructor(private readonly transactionsService: TransactionsService) {}

  @Post()
  create(@Body(new ZodValidationPipe(CreateTransactionSchema)) dto: any, @Req() req: any, @Body('userId') bodyUserId?: string) {
    const currentUserId = req?.user?.id || req?.user?.sub;
    return this.transactionsService.create(currentUserId || bodyUserId, dto);
  }

  @Get()
  findAll(
    @Req() req: any,
    @Query('userId') userId?: string,
    @Query('role') role?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('gameId') gameId?: string,
  ) {
    const userRole = req?.user?.role;
    const currentUserId = req?.user?.id || req?.user?.sub;
    const query = { page, limit, search, status, gameId };
    if (userRole === Role.OWNER || userRole === Role.ADMIN) {
      return this.transactionsService.findAll(userId, role, query);
    }
    if (!currentUserId) {
      return page !== undefined || limit !== undefined
        ? { items: [], pagination: { page: 1, limit: Number(limit) || 20, total: 0, totalPages: 1 } }
        : [];
    }
    return this.transactionsService.findAll(currentUserId, 'CUSTOMER', query);
  }

  @Public()
  @Get('track/:orderNumber')
  trackByOrderNumber(@Param('orderNumber') orderNumber: string) {
    return this.transactionsService.trackByOrderNumber(orderNumber);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.transactionsService.findOne(id);
  }

  @Patch(':id/status')
  @UseGuards(RolesGuard)
  @Roles(Role.OWNER, Role.ADMIN)
  updateStatus(@Param('id') id: string, @Body('status') status: string, @Body('failedReason') failedReason?: string) {
    return this.transactionsService.updateStatus(id, status as any, failedReason);
  }

  @Public()
  @Post('tokovoucher')
  createTokovoucherOrder(
    @Body(new ZodValidationPipe(CreateTokovoucherOrderSchema)) dto: any,
    @Req() req: any,
  ) {
    const currentUserId = req?.user?.id || req?.user?.sub;
    return this.transactionsService.createTokovoucherOrder(currentUserId, dto);
  }

  @Post(':id/confirm-and-process')
  @UseGuards(RolesGuard)
  @Roles(Role.OWNER, Role.ADMIN)
  confirmAndProcess(@Param('id') id: string) {
    return this.transactionsService.confirmPaymentAndProcess(id);
  }

  @Post(':id/sync-supplier')
  @UseGuards(RolesGuard)
  @Roles(Role.OWNER, Role.ADMIN)
  syncSupplier(@Param('id') id: string) {
    return this.transactionsService.syncSupplierStatus(id);
  }

  @Post(':id/process')
  @UseGuards(RolesGuard)
  @Roles(Role.OWNER)
  processPayment(@Param('id') id: string, @Body('paymentId') paymentId: string) {
    return this.transactionsService.processPayment(id, paymentId);
  }
}
