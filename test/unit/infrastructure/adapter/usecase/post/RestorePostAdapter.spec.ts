import { Code } from '@core/common/code/Code';
import { RestorePostPort } from '@core/domain/post/port/usecase/RestorePostPort';
import { RestorePostAdapter } from '@infrastructure/adapter/usecase/post/RestorePostAdapter';
import { v4 } from 'uuid';

describe('RestorePostAdapter', () => {
  test('Expect valid identifiers to be accepted', async () => {
    const payload: RestorePostPort = {executorId: v4(), postId: v4()};

    await expect(RestorePostAdapter.new(payload)).resolves.toMatchObject(payload);
  });

  test.each(['not-uuid', ''])('Expect invalid post id "%s" to raise the existing validation error', async postId => {
    await expect(RestorePostAdapter.new({executorId: v4(), postId})).rejects.toMatchObject({
      code: Code.USE_CASE_PORT_VALIDATION_ERROR.code,
      message: Code.USE_CASE_PORT_VALIDATION_ERROR.message,
      data: {
        context: RestorePostAdapter.name,
        errors: [expect.objectContaining({property: 'postId'})],
      },
    });
  });

  test('Expect an invalid executor id to raise the existing validation error', async () => {
    await expect(RestorePostAdapter.new({executorId: 'not-uuid', postId: v4()})).rejects.toMatchObject({
      code: Code.USE_CASE_PORT_VALIDATION_ERROR.code,
      data: {
        context: RestorePostAdapter.name,
        errors: [expect.objectContaining({property: 'executorId'})],
      },
    });
  });
});
