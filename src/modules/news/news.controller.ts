import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import {
  NewsService,
  CreateNewsSchema,
  UpdateNewsSchema,
  type CreateNewsDto,
  type UpdateNewsDto,
} from './news.service';

@Controller()
export class NewsController {
  constructor(private readonly newsService: NewsService) {}

  @Public()
  @Get('news')
  findPublic(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
    @Query('category') category?: string,
    @Query('featured') featured?: string,
  ) {
    return this.newsService.findPublic({
      page,
      limit,
      search,
      category,
      featured,
    });
  }

  @Public()
  @Get('news/:slugOrId')
  findPublicOne(@Param('slugOrId') slugOrId: string) {
    return this.newsService.findPublicOne(slugOrId);
  }

  @Get('admin/news')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.OWNER)
  findAllAdmin(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
    @Query('category') category?: string,
    @Query('status') status?: string,
  ) {
    return this.newsService.findAllAdmin({
      page,
      limit,
      search,
      category,
      status,
    });
  }

  @Get('admin/news/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.OWNER)
  findOneAdmin(@Param('id') id: string) {
    return this.newsService.findOneAdmin(id);
  }

  @Post('admin/news')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.OWNER)
  create(
    @Body(new ZodValidationPipe(CreateNewsSchema)) dto: CreateNewsDto,
    @Req() req: any,
  ) {
    const authorId = req?.user?.id || req?.user?.sub;
    return this.newsService.create(dto, authorId);
  }

  @Patch('admin/news/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.OWNER)
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateNewsSchema)) dto: UpdateNewsDto,
  ) {
    return this.newsService.update(id, dto);
  }

  @Delete('admin/news/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.OWNER)
  remove(@Param('id') id: string) {
    return this.newsService.remove(id);
  }
}
