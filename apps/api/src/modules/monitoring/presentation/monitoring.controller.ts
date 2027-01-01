import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  Inject,
  type MessageEvent,
  NotFoundException,
  Post,
  Sse,
  UseGuards,
} from '@nestjs/common';
import { CollectionDayOverError } from '@transcendence/core';
import {
  type AuthUser,
  type MonitoringRequest,
  type MyMonitoringRequest,
  newMonitoringRequestSchema,
} from '@transcendence/schemas';
import { endWith, interval, map, merge, type Observable, takeUntil, takeWhile, timer } from 'rxjs';

import { createZodDto } from '../../../common/zod-validation.pipe';
import { CurrentUser } from '../../auth/presentation/current-user.decorator';
import { SessionGuard } from '../../auth/presentation/session.guard';
import { ListMyMonitoring } from '../application/list-my-monitoring.use-case';
import { RequestMonitoring } from '../application/request-monitoring.use-case';
import { WatchMyMonitoring } from '../application/watch-my-monitoring.use-case';
import { CollectorFullError } from '../domain/collector-full.error';
import { LineVariantNotFoundError } from '../domain/line-variant-not-found.error';
import { OperatingDayTooFarError } from '../domain/operating-day-too-far.error';
import { TooManyOpenRequestsError } from '../domain/too-many-open-requests.error';

class NewMonitoringRequestDto extends createZodDto(newMonitoringRequestSchema) {}

const KEEP_ALIVE_MS = 25_000;
const STREAM_LIFETIME_MS = 5 * 60_000;

@Controller('monitoring-requests')
@UseGuards(SessionGuard)
export class MonitoringController {
  /**
   * Receives the use cases that request the monitoring of a line variant, list the person's requests and watch them.
   */
  constructor(
    @Inject(RequestMonitoring) private readonly requestMonitoring: RequestMonitoring,
    @Inject(ListMyMonitoring) private readonly listMyMonitoring: ListMyMonitoring,
    @Inject(WatchMyMonitoring) private readonly watchMyMonitoring: WatchMyMonitoring,
  ) {}

  /**
   * Lists the current user's latest requests with the status of each collection, newest operating day first.
   */
  @Get()
  async list(@CurrentUser() user: AuthUser): Promise<MyMonitoringRequest[]> {
    return this.listMyMonitoring.execute(user.id);
  }

  /**
   * Streams the current user's requests as server-sent events: the whole list when the stream opens and again on every change; a comment keeps idle proxies from closing it, and it ends after 5 minutes so the browser reconnects and the session is checked again.
   */
  @Sse('stream')
  stream(@CurrentUser() user: AuthUser): Observable<MessageEvent> {
    const updates = this.watchMyMonitoring.execute(user.id).pipe(
      map((requests): MessageEvent => ({ type: 'requests', data: requests })),
      endWith(null),
    );
    const keepAlive = interval(KEEP_ALIVE_MS).pipe(
      map((): MessageEvent => ({ comment: 'keep-alive' })),
    );
    return merge(updates, keepAlive).pipe(
      takeWhile((event) => event !== null),
      takeUntil(timer(STREAM_LIFETIME_MS)),
    );
  }

  /**
   * Requests the monitoring for the current user and returns it, with created false when it already existed; answers 400 operating_day_too_far, 404 line_variant_not_found, or 409 collection_day_over, too_many_open_requests or collector_full.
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
      if (error instanceof CollectorFullError) {
        throw new ConflictException({ message: 'collector_full' });
      }
      throw error;
    }
  }
}
