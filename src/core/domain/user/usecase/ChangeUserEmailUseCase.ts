import { UseCase } from '@core/common/usecase/UseCase';
import { ChangeUserEmailPort } from '@core/domain/user/port/usecase/ChangeUserEmailPort';
import { UserUseCaseDto } from '@core/domain/user/usecase/dto/UserUseCaseDto';

export interface ChangeUserEmailUseCase extends UseCase<ChangeUserEmailPort, UserUseCaseDto> {}
