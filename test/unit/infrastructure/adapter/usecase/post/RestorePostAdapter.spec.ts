import { Code } from '@core/common/code/Code';
import { RestorePostAdapter } from '@infrastructure/adapter/usecase/post/RestorePostAdapter';
import { v4 } from 'uuid';

describe('RestorePostAdapter', () => {

  test('Expect it accepts UUIDs and excludes fields outside the restore port', async () => {
    const executorId: string = v4();
    const postId: string = v4();
    const payload: {executorId: string, postId: string, title: string} = {executorId, postId, title: 'Changed title'};

    const adapter: RestorePostAdapter = await RestorePostAdapter.new(payload);

    expect(adapter).toBeInstanceOf(RestorePostAdapter);
    expect(adapter).toEqual({executorId, postId});
  });

  test.each(['', 'not-uuid'])('When postId is "%s", expect the existing validation error contract', async (postId: string) => {
    await expect(RestorePostAdapter.new({executorId: v4(), postId})).rejects.toMatchObject({
      code: Code.USE_CASE_PORT_VALIDATION_ERROR.code,
      message: Code.USE_CASE_PORT_VALIDATION_ERROR.message,
      data: {
        context: RestorePostAdapter.name,
        errors: [expect.objectContaining({property: 'postId'})]
      }
    });
  });

  test('When executorId is invalid, expect the existing validation error contract', async () => {
    await expect(RestorePostAdapter.new({executorId: 'not-uuid', postId: v4()})).rejects.toMatchObject({
      code: Code.USE_CASE_PORT_VALIDATION_ERROR.code,
      data: {
        context: RestorePostAdapter.name,
        errors: [expect.objectContaining({property: 'executorId'})]
      }
    });
  });

});
