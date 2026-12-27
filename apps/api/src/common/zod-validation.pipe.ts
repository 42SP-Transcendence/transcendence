import { type ArgumentMetadata, BadRequestException, type PipeTransform } from '@nestjs/common';
import { z } from '@transcendence/schemas';

interface ValidationIssue {
  field: string;
  code: string;
}

/** Creates a DTO with runtime metadata for its shared schema. */
export function createZodDto<T extends z.ZodType<object>>(
  schema: T,
): {
  new (): z.output<T>;
  readonly schema: T;
} {
  return class {
    static readonly schema = schema;
  } as { new (): z.output<T>; readonly schema: T };
}

export class ZodValidationPipe implements PipeTransform<unknown, unknown> {
  /**
   * Returns the parsed value, or throws a 400 listing each invalid field with its error code.
   */
  transform(value: unknown, { metatype, type }: ArgumentMetadata): unknown {
    if (!metatype || !('schema' in metatype) || !(metatype.schema instanceof z.ZodType)) {
      return value;
    }
    const result = metatype.schema.safeParse(value);
    if (result.success) {
      return result.data;
    }
    const issues: ValidationIssue[] = result.error.issues.map((issue) => ({
      field: issue.path.join('.') || type,
      code: /^[a-z][a-z0-9_]*$/.test(issue.message) ? issue.message : issue.code,
    }));
    throw new BadRequestException({ message: 'validation_failed', issues });
  }
}
