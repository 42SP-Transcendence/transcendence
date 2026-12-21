import { Controller, Get, UseGuards } from '@nestjs/common';

import { Can } from '../../auth/presentation/can.decorator';
import { RolesGuard } from '../../auth/presentation/roles.guard';
import { SessionGuard } from '../../auth/presentation/session.guard';

export interface AdminPing {
  status: 'ok';
}

@Controller('admin')
@UseGuards(SessionGuard, RolesGuard)
@Can('admin.ping')
export class AdminController {
  /**
   * Answers only to admins, so a request straight to the api proves the role check; others get 403 forbidden.
   */
  @Get('ping')
  ping(): AdminPing {
    return { status: 'ok' };
  }
}
