import { Code } from '@core/common/code/Code';
import { Exception } from '@core/common/exception/Exception';
import { ClassValidationDetails } from '@core/common/util/class-validator/ClassValidator';
import { RestorePostPort } from '@core/domain/post/port/usecase/RestorePostPort';
import { RestorePostAdapter } from '@infrastructure/adapter/usecase/post/RestorePostAdapter';
import { v4 } from 'uuid';

describe('RestorePostAdapter', () => {
  describe('new', () => {
    test('Expect it creates an adapter from valid UUIDs', async () => {
      const payload: RestorePostPort = {executorId: v4(), postId: v4()};

      const adapter: RestorePostAdapter = await RestorePostAdapter.new(payload);

      expect(adapter).toBeInstanceOf(RestorePostAdapter);
      expect(adapter).toEqual(payload);
    });

    test.each(['executorId', 'postId'] as const)(
      'When %s is not a UUID, expect a validation Exception with its context and errors',
      async (property: keyof RestorePostPort) => {
        const payload: RestorePostPort = {executorId: v4(), postId: v4(), [property]: 'not-a-uuid'};

        const result: Promise<RestorePostAdapter> = RestorePostAdapter.new(payload);

        await expect(result).rejects.toBeInstanceOf(Exception);
        await expect(result).rejects.toMatchObject({
          code: Code.USE_CASE_PORT_VALIDATION_ERROR.code,
          data: {
            context: 'RestorePostAdapter',
            errors: [{property, message: [`${property} must be a UUID`]}],
          } as ClassValidationDetails,
        });
      }
    );

    test('When both UUIDs are invalid, expect validation errors for both fields', async () => {
      const payload: RestorePostPort = {executorId: 'invalid-executor', postId: 'invalid-post'};

      await expect(RestorePostAdapter.new(payload)).rejects.toMatchObject({
        constructor: Exception,
        code: Code.USE_CASE_PORT_VALIDATION_ERROR.code,
        data: {
          context: 'RestorePostAdapter',
          errors: expect.arrayContaining([
            {property: 'executorId', message: ['executorId must be a UUID']},
            {property: 'postId', message: ['postId must be a UUID']},
          ]),
        },
      });
    });
  });
});
