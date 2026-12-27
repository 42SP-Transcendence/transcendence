import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CollectionDayOverError } from '@transcendence/core';
import {
  type AuthUser,
  type MonitoringRequest,
  type MyMonitoringRequest,
  newMonitoringRequestSchema,
} from '@transcendence/schemas';

import { createZodDto } from '../../../common/zod-validation.pipe';
import { CurrentUser } from '../../auth/presentation/current-user.decorator';
import { SessionGuard } from '../../auth/presentation/session.guard';
import { ListMyMonitoring } from '../application/list-my-monitoring.use-case';
import { RequestMonitoring } from '../application/request-monitoring.use-case';
import { LineVariantNotFoundError } from '../domain/line-variant-not-found.error';
import { OperatingDayTooFarError } from '../domain/operating-day-too-far.error';
import { TooManyOpenRequestsError } from '../domain/too-many-open-requests.error';

class NewMonitoringRequestDto extends createZodDto(newMonitoringRequestSchema) {}

@Controller('monitoring-requests')
@UseGuards(SessionGuard)
export class MonitoringController {
  /**
   * Receives the use cases that request the monitoring of a line variant and list the person's requests.
   */
  constructor(
    @Inject(RequestMonitoring) private readonly requestMonitoring: RequestMonitoring,
    @Inject(ListMyMonitoring) private readonly listMyMonitoring: ListMyMonitoring,
  ) {}

  /**
   * Lists the current user's latest requests with the status of each collection, newest operating day first.
   */
  @Get()
  async list(@CurrentUser() user: AuthUser): Promise<MyMonitoringRequest[]> {
    return this.listMyMonitoring.execute(user.id);
  }

  /**
   * Requests the monitoring for the current user and returns it, with created false when it already existed; answers 400 operating_day_too_far, 404 line_variant_not_found, or 409 collection_day_over or too_many_open_requests.
   */
  @Post()
  @HttpCode(200)
  async request(
    @CurrentUser() user: AuthUser,
    @Body() body: NewMonitoringRequestDto,
  ): Promise<MonitoringRequest> {
    try {
      return await this.requestMonitoring.execute(user.id, body);
    } catch (error) {
      if (error instanceof LineVariantNotFoundError) {
        throw new NotFoundException({ message: 'line_variant_not_found' });
      }
      if (error instanceof CollectionDayOverError) {
        throw new ConflictException({ message: 'collection_day_over' });
      }
      if (error instanceof OperatingDayTooFarError) {
        throw new BadRequestException({ message: 'operating_day_too_far' });
      }
      if (error instanceof TooManyOpenRequestsError) {
        throw new ConflictException({ message: 'too_many_open_requests' });
      }
      throw error;
    }
  }
}
