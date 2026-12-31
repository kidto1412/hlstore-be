import {
  Controller,
  Get,
  Param,
  Post,
  Body,
  Query,
  Headers,
  Req,
  UseGuards,
} from '@nestjs/common';
import { PaymentsService } from './payments.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { Role } from '@prisma/client';
import { Public } from '../../common/decorators/public.decorator';

@Controller('payments')
@UseGuards(JwtAuthGuard)
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Get()
  @UseGuards(RolesGuard)
  @Roles(Role.OWNER, Role.ADMIN)
  findAll(
    @Query('transactionId') queryTxId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('status') status?: string,
    @Body('transactionId') bodyTxId?: string,
  ) {
    return this.paymentsService.findAll(queryTxId || bodyTxId, { page, limit, status });
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.paymentsService.findOne(id);
  }

  @Post(':id/verify')
  @UseGuards(RolesGuard)
  @Roles(Role.OWNER, Role.ADMIN)
  verify(@Param('id') id: string, @Body('verifiedBy') verifiedBy: string) {
    return this.paymentsService.verify(id, verifiedBy);
  }

  @Public()
  @Post(':id/sync-fintar')
  syncFintar(@Param('id') id: string) {
    return this.paymentsService.syncFintarStatus(id);
  }

  @Public()
  @Post('webhook')
  webhook(
    @Body() payload: any,
    @Req() req: any,
    @Headers('fintar-signature-v1') fintarSignature?: string,
  ) {
    return this.paymentsService.webhook(payload, req?.rawBody, fintarSignature);
  }
}
