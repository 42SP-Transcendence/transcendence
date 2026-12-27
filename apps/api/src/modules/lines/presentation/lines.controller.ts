import { Controller, Get, Inject, Query, UseGuards } from '@nestjs/common';
import { lineSearchQuerySchema, type LineSearchResult } from '@transcendence/schemas';

import { createZodDto } from '../../../common/zod-validation.pipe';
import { SessionGuard } from '../../auth/presentation/session.guard';
import { SearchLines } from '../application/search-lines.use-case';

class LineSearchQueryDto extends createZodDto(lineSearchQuerySchema) {}

@Controller('lines')
@UseGuards(SessionGuard)
export class LinesController {
  /**
   * Receives the use case that searches the lines.
   */
  constructor(@Inject(SearchLines) private readonly searchLines: SearchLines) {}

  /**
   * Searches the lines by code, name or terminal for the request screen; answers 400 validation_failed for a missing, short or long query.
   */
  @Get()
  async search(@Query() query: LineSearchQueryDto): Promise<LineSearchResult[]> {
    return this.searchLines.execute(query.q);
  }
}
