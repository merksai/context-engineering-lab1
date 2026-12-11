import { Code } from '@core/common/code/Code';
import { Exception } from '@core/common/exception/Exception';
import { Optional } from '@core/common/type/CommonTypes';
import { User } from '@core/domain/user/entity/User';
import { UserRepositoryPort } from '@core/domain/user/port/persistence/UserRepositoryPort';
import { ChangeUserEmailPort } from '@core/domain/user/port/usecase/ChangeUserEmailPort';
import { ChangeUserEmailUseCase } from '@core/domain/user/usecase/ChangeUserEmailUseCase';
import { UserUseCaseDto } from '@core/domain/user/usecase/dto/UserUseCaseDto';

export class ChangeUserEmailService implements ChangeUserEmailUseCase {
  constructor(private readonly userRepository: UserRepositoryPort) {}

  public async execute(payload: ChangeUserEmailPort): Promise<UserUseCaseDto> {
    const user: Optional<User> = await this.userRepository.findUser({id: payload.userId});
    if (!user || !(await user.comparePassword(payload.currentPassword))) {
      throw Exception.new({code: Code.WRONG_CREDENTIALS_ERROR});
    }

    const newEmail: string = payload.newEmail.trim().toLowerCase();
    const existingUser: Optional<User> = await this.userRepository.findUser({email: newEmail}, {caseInsensitiveEmail: true});
    if (existingUser && existingUser.getId() !== user.getId()) {
      throw Exception.new({code: Code.ENTITY_ALREADY_EXISTS_ERROR});
    }

    await user.edit({email: newEmail});
    await this.userRepository.updateUser(user);
    return UserUseCaseDto.newFromUser(user);
  }
}
