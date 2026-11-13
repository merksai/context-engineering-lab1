import { Code } from '@core/common/code/Code';
import { Exception } from '@core/common/exception/Exception';
import { RestorePostPort } from '@core/domain/post/port/usecase/RestorePostPort';
import { RestorePostAdapter } from '@infrastructure/adapter/usecase/post/RestorePostAdapter';
import { v4 } from 'uuid';

describe('RestorePostAdapter', () => {

  describe('new', () => {

    test('When executorId and postId are valid UUIDs, expect it creates the adapter', async () => {
      const payload: RestorePostPort = {executorId: v4(), postId: v4()};

      const adapter: RestorePostAdapter = await RestorePostAdapter.new(payload);

      expect(adapter).toBeInstanceOf(RestorePostAdapter);
      expect(adapter.executorId).toBe(payload.executorId);
      expect(adapter.postId).toBe(payload.postId);
    });

    test('Expect it excludes properties outside the restore port', async () => {
      const payload: RestorePostPort & {removedAt: Date, title: string} = {
        executorId: v4(),
        postId: v4(),
        removedAt: new Date(),
        title: 'Unexpected title'
      };

      const adapter: RestorePostAdapter = await RestorePostAdapter.new(payload);

      expect(Object.keys(adapter).sort()).toEqual(['executorId', 'postId']);
    });

    describe.each(['executorId', 'postId'] as const)('%s validation', (property) => {

      test.each(['not-a-uuid', '', null, undefined, 123])('When its value is %s, expect a port validation exception', async (invalidValue) => {
        const payload: RestorePostPort = {executorId: v4(), postId: v4()};
        const invalidPayload: RestorePostPort = {...payload, [property]: invalidValue} as RestorePostPort;

        await expect(RestorePostAdapter.new(invalidPayload)).rejects.toMatchObject({
          name: Exception.name,
          code: Code.USE_CASE_PORT_VALIDATION_ERROR.code,
          data: {
            context: RestorePostAdapter.name,
            errors: [
              {property: property, message: [property + ' must be a UUID']}
            ]
          }
        });
      });

    });

  });
});
