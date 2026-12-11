import { Code } from '@core/common/code/Code';
import { ChangeUserEmailAdapter } from '@infrastructure/adapter/usecase/user/ChangeUserEmailAdapter';

describe('ChangeUserEmailAdapter', () => {
  test('normalizes email', async () => {
    await expect(ChangeUserEmailAdapter.new({userId: 'id', currentPassword: 'password', newEmail: ' New@Example.com '})).resolves.toMatchObject({newEmail: 'new@example.com'});
  });

  test.each([
    {userId: '', currentPassword: 'password', newEmail: 'valid@example.com'},
    {userId: 'id', currentPassword: '', newEmail: 'valid@example.com'},
    {userId: 'id', currentPassword: 'password', newEmail: ''},
    {userId: 'id', currentPassword: 'password', newEmail: 'invalid'},
  ])('rejects invalid input %#', async payload => {
    await expect(ChangeUserEmailAdapter.new(payload)).rejects.toMatchObject({code: Code.USE_CASE_PORT_VALIDATION_ERROR.code});
  });
});
