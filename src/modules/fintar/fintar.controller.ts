import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { FintarService } from './fintar.service';
import { Public } from '../../common/decorators/public.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';

@Controller('fintar')
export class FintarController {
  constructor(private readonly fintarService: FintarService) {}

  @Public()
  @Get('payment-methods')
  getPaymentMethods() {
    return this.fintarService.getPaymentMethods();
  }

  @UseGuards(JwtAuthGuard)
  @Get('transactions/:id')
  getTransaction(@Param('id') id: string) {
    return this.fintarService.getTransaction(id);
  }
}
