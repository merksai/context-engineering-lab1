import { Code } from '@core/common/code/Code';
import { Exception } from '@core/common/exception/Exception';
import { UserRole } from '@core/common/enums/UserEnums';
import { User } from '@core/domain/user/entity/User';
import { UserRepositoryPort } from '@core/domain/user/port/persistence/UserRepositoryPort';
import { ChangeUserEmailPort } from '@core/domain/user/port/usecase/ChangeUserEmailPort';
import { ChangeUserEmailService } from '@core/service/user/usecase/ChangeUserEmailService';
import { v4 } from 'uuid';

describe('ChangeUserEmailService', () => {
  let repository: jest.Mocked<UserRepositoryPort>;
  let user: User;
  let service: ChangeUserEmailService;

  beforeEach(async () => {
    user = await User.new({firstName: 'First', lastName: 'Last', email: 'old@example.com', role: UserRole.GUEST, password: 'password'});
    repository = {
      findUser: jest.fn(async by => by.id === user.getId() ? user : undefined),
      countUsers: jest.fn(), addUser: jest.fn(), updateUser: jest.fn(),
    };
    service = new ChangeUserEmailService(repository);
  });

  test('changes and normalizes email while returning public data', async () => {
    const result = await service.execute({userId: user.getId(), currentPassword: 'password', newEmail: '  NEW@EXAMPLE.COM '});
    expect(result).toEqual(expect.objectContaining({id: user.getId(), email: 'new@example.com', role: UserRole.GUEST}));
    expect(result).not.toHaveProperty('password');
    expect(user.getEmail()).toBe('new@example.com');
    expect(repository.updateUser).toHaveBeenCalledWith(user);
  });

  test.each(['bad-password', 'missing-user'])('rejects invalid credentials without changing state (%s)', async password => {
    if (password === 'missing-user') repository.findUser.mockResolvedValue(undefined);
    await expect(service.execute({userId: user.getId(), currentPassword: password, newEmail: 'new@example.com'})).rejects.toMatchObject({code: Code.WRONG_CREDENTIALS_ERROR.code});
    expect(user.getEmail()).toBe('old@example.com');
    expect(repository.updateUser).not.toHaveBeenCalled();
  });

  test('rejects another active user email without changing state', async () => {
    const other = await User.new({id: v4(), firstName: 'Other', lastName: 'User', email: 'taken@example.com', role: UserRole.GUEST, password: 'password'});
    repository.findUser.mockImplementation(async by => by.email === 'taken@example.com' ? other : user);
    await expect(service.execute({userId: user.getId(), currentPassword: 'password', newEmail: 'taken@example.com'})).rejects.toMatchObject({code: Code.ENTITY_ALREADY_EXISTS_ERROR.code});
    expect(user.getEmail()).toBe('old@example.com');
    expect(repository.updateUser).not.toHaveBeenCalled();
  });

  test('allows repeating the current email', async () => {
    await expect(service.execute({userId: user.getId(), currentPassword: 'password', newEmail: 'OLD@example.com'})).resolves.toEqual(expect.objectContaining({email: 'old@example.com'}));
  });
});
