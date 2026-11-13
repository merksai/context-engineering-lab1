import { TransactionalUseCase } from '@core/common/usecase/TransactionalUseCase';
import { RestorePostPort } from '@core/domain/post/port/usecase/RestorePostPort';
import { PostUseCaseDto } from '@core/domain/post/usecase/dto/PostUseCaseDto';

export interface RestorePostUseCase extends TransactionalUseCase<RestorePostPort, PostUseCaseDto> {}
