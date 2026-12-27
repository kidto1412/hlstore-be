import {
  Controller,
  Get,
  Param,
  Post,
  Body,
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
  findAll(@Body('transactionId') transactionId?: string) {
    return this.paymentsService.findAll(transactionId);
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
  @Post('webhook')
  webhook(@Body() payload: any) {
    return this.paymentsService.webhook(payload);
  }
}
